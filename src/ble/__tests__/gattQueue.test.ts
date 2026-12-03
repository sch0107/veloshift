import { describe, expect, it } from 'vitest';
import { GattQueue, isTransientGattBusyError } from '../gattQueue';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe('GattQueue', () => {
  it('serializes overlapping async operations strictly in FIFO order', async () => {
    const queue = new GattQueue();
    let activeCount = 0;
    let maxConcurrent = 0;
    const order: string[] = [];

    const makeOp = (id: string, ms: number) => () =>
      queue.enqueue(async () => {
        activeCount++;
        maxConcurrent = Math.max(maxConcurrent, activeCount);
        order.push(`start:${id}`);
        await sleep(ms);
        order.push(`end:${id}`);
        activeCount--;
        return id;
      });

    const results = await Promise.all([
      makeOp('A', 25)(),
      makeOp('B', 15)(),
      makeOp('C', 10)(),
    ]);

    expect(results).toEqual(['A', 'B', 'C']);
    expect(maxConcurrent).toBe(1);
    expect(order).toEqual([
      'start:A',
      'end:A',
      'start:B',
      'end:B',
      'start:C',
      'end:C',
    ]);
  });

  it('retries transient "GATT operation already in progress" errors and succeeds', async () => {
    const queue = new GattQueue({ maxRetries: 3, retryBaseDelayMs: 10 });
    let attempts = 0;

    const result = await queue.enqueue(async () => {
      attempts++;
      if (attempts < 3) {
        throw new Error('NetworkError: GATT operation already in progress.');
      }
      return 'ok';
    });

    expect(result).toBe('ok');
    expect(attempts).toBe(3);
    expect(isTransientGattBusyError(new Error('GATT operation already in progress'))).toBe(true);
    expect(isTransientGattBusyError(new Error('GATT Server is disconnected'))).toBe(false);
  });

  it('does not retry non-transient errors', async () => {
    const queue = new GattQueue({ maxRetries: 3, retryBaseDelayMs: 5 });
    let attempts = 0;

    await expect(
      queue.enqueue(async () => {
        attempts++;
        throw new Error('GATT Server is disconnected');
      }),
    ).rejects.toThrow('GATT Server is disconnected');

    expect(attempts).toBe(1);
  });

  it('coalesces rapid pending writes sharing the same coalesceKey without dropping other keys', async () => {
    const queue = new GattQueue();
    const executed: string[] = [];

    // Occupy the queue with an in-flight operation
    const first = queue.enqueue(async () => {
      await sleep(30);
      executed.push('init');
      return 'init';
    });

    // Queue rapid gear writes + distinct ERG write + unkeyed write while first is in-flight
    const g1 = queue.enqueue(
      async () => {
        executed.push('gear:11');
        return 11;
      },
      { coalesceKey: 'zvs_gear' },
    );
    const erg = queue.enqueue(
      async () => {
        executed.push('erg:220');
        return 220;
      },
      { coalesceKey: 'ftms_erg' },
    );
    const g2 = queue.enqueue(
      async () => {
        executed.push('gear:12');
        return 12;
      },
      { coalesceKey: 'zvs_gear' },
    );
    const g3 = queue.enqueue(
      async () => {
        executed.push('gear:13');
        return 13;
      },
      { coalesceKey: 'zvs_gear' },
    );
    const unkeyed = queue.enqueue(async () => {
      executed.push('unkeyed');
      return 'u';
    });

    const values = await Promise.all([first, g1, erg, g2, g3, unkeyed]);

    // Only gear:13 ran for zvs_gear; erg:220 and unkeyed were preserved!
    expect(executed).toEqual(['init', 'erg:220', 'gear:13', 'unkeyed']);
    // Coalesced gear promises all resolve cleanly with the latest result
    expect(values).toEqual(['init', 13, 220, 13, 13, 'u']);
  });

  it('rejects stalled operations after configured timeoutMs', async () => {
    const queue = new GattQueue({ timeoutMs: 30, maxRetries: 0 });
    await expect(
      queue.enqueue(() => new Promise<void>(() => {}), { label: 'stalled-write' }),
    ).rejects.toThrow(/timed out after 30ms \(stalled-write\)/);
  });

  it('rejects pending queued operations when clear() is called', async () => {
    const queue = new GattQueue();
    const inFlight = queue.enqueue(async () => {
      await sleep(25);
      return 'done';
    });
    const pending = queue.enqueue(async () => 'never');
    const pendingAssertion = expect(pending).rejects.toThrow('Disconnected');

    queue.clear(new Error('Disconnected'));

    await expect(inFlight).resolves.toBe('done');
    await pendingAssertion;
  });
});
