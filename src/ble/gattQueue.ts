/**
 * Per-device serialized async FIFO GATT operation queue.
 *
 * Web Bluetooth rejects overlapping GATT operations on the same peripheral with:
 *   `NetworkError: GATT operation already in progress.`
 *
 * Features:
 *   - Strict single-in-flight FIFO serialization
 *   - Configurable per-operation timeout (prevents hung GATT promises)
 *   - Bounded retry with backoff on transient "GATT operation already in progress" errors
 *   - Command coalescing by `coalesceKey`: rapid repeated commands (e.g. zvs_gear,
 *     ftms_erg, ftms_sim) collapse pending queued entries to the latest payload while
 *     never dropping different command types or unkeyed operations.
 */

export interface GattQueueOptions {
  timeoutMs?: number;
  maxRetries?: number;
  retryBaseDelayMs?: number;
  isRetryableError?: (err: unknown) => boolean;
}

export interface GattEnqueueOptions {
  /** Coalesce pending queued commands sharing this key to the latest operation. */
  coalesceKey?: string;
  /** Override default operation timeout in ms. */
  timeoutMs?: number;
  /** Override default retry count for transient GATT busy errors. */
  maxRetries?: number;
  /** Optional diagnostic label included in timeout errors. */
  label?: string;
}

interface Waiter<T> {
  resolve: (value: T) => void;
  reject: (reason: unknown) => void;
}

interface QueueEntry<T = unknown> {
  operation: () => Promise<T>;
  coalesceKey?: string;
  timeoutMs: number;
  maxRetries: number;
  label: string;
  waiters: Waiter<T>[];
}

export function isTransientGattBusyError(err: unknown): boolean {
  if (!err) return false;
  const message =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && 'message' in err
        ? String((err as { message: unknown }).message)
        : String(err);

  return /gatt operation already in progress|operation already in progress|gatt.*busy|operation.*pending/i.test(
    message,
  );
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  label: string,
): Promise<T> {
  if (timeoutMs <= 0) {
    return promise;
  }

  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error(`GATT operation timed out after ${timeoutMs}ms (${label})`));
      }
    }, timeoutMs);

    promise.then(
      (value) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(value);
        }
      },
      (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(err);
        }
      },
    );
  });
}

export class GattQueue {
  private readonly defaultTimeoutMs: number;
  private readonly defaultMaxRetries: number;
  private readonly retryBaseDelayMs: number;
  private readonly isRetryableError: (err: unknown) => boolean;

  private readonly pending: QueueEntry[] = [];
  private processing = false;

  constructor(options: GattQueueOptions = {}) {
    this.defaultTimeoutMs = options.timeoutMs ?? 5000;
    this.defaultMaxRetries = options.maxRetries ?? 3;
    this.retryBaseDelayMs = options.retryBaseDelayMs ?? 60;
    this.isRetryableError = options.isRetryableError ?? isTransientGattBusyError;
  }

  /** Number of pending (not yet started) operations waiting in the queue. */
  get size(): number {
    return this.pending.length;
  }

  /** True while an operation is actively running or pending. */
  get isBusy(): boolean {
    return this.processing || this.pending.length > 0;
  }

  /**
   * Enqueue an async GATT operation.
   *
   * If `coalesceKey` is set and another pending (not yet in-flight) operation with the
   * same `coalesceKey` is already queued, the older queued operation is replaced by this
   * newer one (moved to the tail to preserve causal order with other keys), and all
   * coalesced callers settle together with the latest operation's result.
   */
  enqueue<T>(
    operation: () => Promise<T>,
    options: GattEnqueueOptions = {},
  ): Promise<T> {
    const timeoutMs = options.timeoutMs ?? this.defaultTimeoutMs;
    const maxRetries = options.maxRetries ?? this.defaultMaxRetries;
    const label = options.label ?? options.coalesceKey ?? 'gatt-op';
    const coalesceKey = options.coalesceKey;

    return new Promise<T>((resolve, reject) => {
      const waiter: Waiter<T> = { resolve, reject };

      if (coalesceKey !== undefined) {
        const existingIdx = this.pending.findIndex(
          (entry) => entry.coalesceKey === coalesceKey,
        );
        if (existingIdx !== -1) {
          const [existing] = this.pending.splice(existingIdx, 1);
          const mergedWaiters = [
            ...(existing.waiters as Waiter<T>[]),
            waiter,
          ];
          const updated: QueueEntry<T> = {
            operation,
            coalesceKey,
            timeoutMs,
            maxRetries,
            label,
            waiters: mergedWaiters,
          };
          this.pending.push(updated as QueueEntry);
          this.pump();
          return;
        }
      }

      const entry: QueueEntry<T> = {
        operation,
        coalesceKey,
        timeoutMs,
        maxRetries,
        label,
        waiters: [waiter],
      };
      this.pending.push(entry as QueueEntry);
      this.pump();
    });
  }

  /**
   * Clear all pending (not yet started) operations, rejecting their promises.
   */
  clear(reason: Error = new Error('GATT queue cleared')): void {
    while (this.pending.length > 0) {
      const entry = this.pending.shift()!;
      for (const waiter of entry.waiters) {
        waiter.reject(reason);
      }
    }
  }

  private pump(): void {
    if (this.processing) return;
    const next = this.pending.shift();
    if (!next) return;

    this.processing = true;
    void this.runEntry(next).finally(() => {
      this.processing = false;
      this.pump();
    });
  }

  private async runEntry(entry: QueueEntry): Promise<void> {
    let attempt = 0;
    while (true) {
      try {
        const result = await withTimeout(
          Promise.resolve().then(() => entry.operation()),
          entry.timeoutMs,
          entry.label,
        );
        for (const waiter of entry.waiters) {
          waiter.resolve(result);
        }
        return;
      } catch (err) {
        if (attempt < entry.maxRetries && this.isRetryableError(err)) {
          attempt++;
          const backoffMs = this.retryBaseDelayMs * attempt;
          await delay(backoffMs);
          continue;
        }
        for (const waiter of entry.waiters) {
          waiter.reject(err);
        }
        return;
      }
    }
  }
}
