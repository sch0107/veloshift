/**
 * Zwift Click (v1 & v2) and Zwift Ride BLE Protocol Decoder, Presets, Learn Mode,
 * and 60-Second Left-Pod Lockout Watchdog.
 *
 * Verified against docs/ble-protocol-spec.md (§3.5–§3.6):
 *   - 0x37: ClickKeyPadStatus (Zwift Click v1, active-low proto2 fields 1 & 2)
 *   - 0x23: RideKeyPadStatus (Zwift Click v2 & Zwift Ride, active-low uint32 ButtonMap varint)
 *   - 0x15 / 0x19: Idle / Keepalive frames
 */

import type {
  ShifterAction,
  ShifterBinding,
  ShifterButtonEvent,
  ShifterGesture,
  ShifterPresetId,
  ShifterProtocol,
} from '../types';
import {
  WIRE_VARINT,
  concatBytes,
  decodeProtobufFields,
  encodeVarintField,
} from './protobuf';
import { bytesToHex } from './uuids';

// ---------------------------------------------------------------------------
// Notification Opcodes & Verified Bitmasks
// ---------------------------------------------------------------------------

export const ZWIFT_NOTIFY_OPCODE = {
  PLAY_KEYPAD: 0x07,
  KEEPALIVE_IDLE_15: 0x15,
  KEEPALIVE_IDLE_19: 0x19,
  RIDE_KEYPAD: 0x23,
  CLICK_V1_KEYPAD: 0x37,
} as const;

/** Valid 18-bit button mask covering Bits 0..17 (docs/ble-protocol-spec.md §3.5B). */
export const VALID_BUTTON_BITS = 0x0003ffff as const;

/** Verified Click v2 button bitmasks. */
export const CLICK_V2_BITMASKS = {
  DPAD_LEFT: 0x0001,
  DPAD_UP: 0x0002,
  DPAD_RIGHT: 0x0004,
  DPAD_DOWN: 0x0008,
  A: 0x0010,
  B: 0x0020,
  Y: 0x0040,
  Z: 0x0080,
  MINUS: 0x0100,
  PLUS: 0x1000,
} as const;

/** Verified Zwift Ride button bitmasks (makinolo.com RideButtonMask). */
export const ZWIFT_RIDE_BITMASKS = {
  LEFT_BTN: 0x0001,
  UP_BTN: 0x0002,
  RIGHT_BTN: 0x0004,
  DOWN_BTN: 0x0008,
  A_BTN: 0x0010,
  B_BTN: 0x0020,
  Y_BTN: 0x0040,
  Z_BTN: 0x0100,
  SHFT_UP_L_BTN: 0x0200,
  SHFT_DN_L_BTN: 0x0400,
  POWERUP_L_BTN: 0x0800,
  ONOFF_L_BTN: 0x1000,
  SHFT_UP_R_BTN: 0x2000,
  SHFT_DN_R_BTN: 0x4000,
  POWERUP_R_BTN: 0x10000,
  ONOFF_R_BTN: 0x20000,
} as const;

const CLICK_V2_LABELS: Record<string, string> = {
  '0x0001': '← (Left)',
  '0x0002': '↑ (Left)',
  '0x0004': '→ (Left)',
  '0x0008': '↓ (Left)',
  '0x0010': 'A (Right)',
  '0x0020': 'B (Right)',
  '0x0040': 'Y (Right)',
  '0x0080': 'Z (Right)',
  '0x0100': '- (Left)',
  '0x1000': '+ (Right)',
  '0x2000': 'Shift Up (R)',
  '0x4000': 'Shift Down (R)',
  plus: '+ (Click v1)',
  minus: '- (Click v1)',
  'plus+minus': '+ & - Chord',
};

const ZWIFT_RIDE_LABELS: Record<string, string> = {
  '0x0001': '← (Ride)',
  '0x0002': '↑ (Ride)',
  '0x0004': '→ (Ride)',
  '0x0008': '↓ (Ride)',
  '0x0010': 'A (Ride)',
  '0x0020': 'B (Ride)',
  '0x0040': 'Y (Ride)',
  '0x0100': 'Z (Ride)',
  '0x0200': 'Shift Up (L)',
  '0x0400': 'Shift Down (L)',
  '0x0800': 'PowerUp (L)',
  '0x1000': 'On/Off (L)',
  '0x2000': 'Shift Up (R)',
  '0x4000': 'Shift Down (R)',
  '0x10000': 'PowerUp (R)',
  '0x20000': 'On/Off (R)',
};

// ---------------------------------------------------------------------------
// Built-in Verified Shifter Presets
// ---------------------------------------------------------------------------

export const SHIFTER_PRESETS: Record<
  Exclude<ShifterPresetId, 'custom'>,
  ShifterBinding[]
> = {
  /**
   * DEFAULT — Right-Side-Only mode completely bypasses Click v2's 60-second Left-pod lockout
   * with zero Zwift app required!
   */
  click_v2_right_only: [
    { rawBitmaskOrKey: '0x1000', label: '+ (Right)', gesture: 'press', action: 'SHIFT_UP' },
    { rawBitmaskOrKey: '0x0020', label: 'B (Right)', gesture: 'press', action: 'SHIFT_DOWN' },
    { rawBitmaskOrKey: '0x0080', label: 'Z (Right)', gesture: 'press', action: 'TOGGLE_ERG' },
    { rawBitmaskOrKey: '0x0040', label: 'Y (Right)', gesture: 'press', action: 'ERG_UP' },
    { rawBitmaskOrKey: '0x0010', label: 'A (Right)', gesture: 'press', action: 'ERG_DOWN' },
  ],
  click_v2_dual: [
    { rawBitmaskOrKey: '0x1000', label: '+ (Right)', gesture: 'press', action: 'SHIFT_UP' },
    { rawBitmaskOrKey: '0x0100', label: '- (Left)', gesture: 'press', action: 'SHIFT_DOWN' },
    { rawBitmaskOrKey: '0x0080', label: 'Z (Right)', gesture: 'press', action: 'TOGGLE_ERG' },
    { rawBitmaskOrKey: '0x0040', label: 'Y (Right)', gesture: 'press', action: 'ERG_UP' },
    { rawBitmaskOrKey: '0x0010', label: 'A (Right)', gesture: 'press', action: 'ERG_DOWN' },
    { rawBitmaskOrKey: '0x0002', label: '↑ (Left)', gesture: 'press', action: 'GRADE_UP' },
    { rawBitmaskOrKey: '0x0008', label: '↓ (Left)', gesture: 'press', action: 'GRADE_DOWN' },
    { rawBitmaskOrKey: '0x0020', label: 'B (Right)', gesture: 'press', action: 'WORKOUT_SKIP' },
  ],
  click_v1: [
    { rawBitmaskOrKey: 'plus', label: '+ (Click v1)', gesture: 'press', action: 'SHIFT_UP' },
    { rawBitmaskOrKey: 'minus', label: '- (Click v1)', gesture: 'press', action: 'SHIFT_DOWN' },
    { rawBitmaskOrKey: 'plus+minus', label: '+ & - Chord', gesture: 'chord', action: 'TOGGLE_ERG' },
    { rawBitmaskOrKey: 'plus', label: '+ (Hold)', gesture: 'long_press', action: 'TOGGLE_ERG' },
  ],
  zwift_ride: [
    { rawBitmaskOrKey: '0x2000', label: 'Shift Up (R)', gesture: 'press', action: 'SHIFT_UP' },
    { rawBitmaskOrKey: '0x4000', label: 'Shift Down (R)', gesture: 'press', action: 'SHIFT_DOWN' },
    { rawBitmaskOrKey: '0x0200', label: 'Shift Up (L)', gesture: 'press', action: 'SHIFT_UP' },
    { rawBitmaskOrKey: '0x0400', label: 'Shift Down (L)', gesture: 'press', action: 'SHIFT_DOWN' },
    { rawBitmaskOrKey: '0x0100', label: 'Z (Ride)', gesture: 'press', action: 'TOGGLE_ERG' },
    { rawBitmaskOrKey: '0x0040', label: 'Y (Ride)', gesture: 'press', action: 'ERG_UP' },
    { rawBitmaskOrKey: '0x0010', label: 'A (Ride)', gesture: 'press', action: 'ERG_DOWN' },
    { rawBitmaskOrKey: '0x0002', label: '↑ (Ride)', gesture: 'press', action: 'GRADE_UP' },
    { rawBitmaskOrKey: '0x0008', label: '↓ (Ride)', gesture: 'press', action: 'GRADE_DOWN' },
    { rawBitmaskOrKey: '0x0020', label: 'B (Ride)', gesture: 'press', action: 'WORKOUT_SKIP' },
  ],
};

// ---------------------------------------------------------------------------
// Formatting & Packet Encoding Helpers
// ---------------------------------------------------------------------------

/** Format a bitmask integer into canonical hex key (e.g. '0x0020', '0x1000', '0x10000'). */
export function formatBitmaskKey(mask: number): string {
  const unsigned = mask >>> 0;
  const minDigits = unsigned > 0xffff ? 5 : 4;
  return `0x${unsigned.toString(16).toUpperCase().padStart(minDigits, '0')}`;
}

/**
 * Normalize a button key or chord key canonically so `'0x20'` matches `'0x0020'`
 * and `'minus+plus'` matches `'plus+minus'`.
 */
export function normalizeButtonKey(rawKey: string): string {
  const trimmed = rawKey.trim();
  if (trimmed.includes('+')) {
    const parts = trimmed
      .split('+')
      .map((part) => normalizeSingleKey(part))
      .filter((p) => p.length > 0);
    // Keep canonical 'plus+minus' ordering if those two appear; otherwise sort deterministically
    if (parts.length === 2 && parts.includes('plus') && parts.includes('minus')) {
      return 'plus+minus';
    }
    return [...parts].sort().join('+');
  }
  return normalizeSingleKey(trimmed);
}

function normalizeSingleKey(key: string): string {
  const trimmed = key.trim();
  if (/^0x[0-9a-f]+$/i.test(trimmed)) {
    return formatBitmaskKey(parseInt(trimmed, 16));
  }
  return trimmed.toLowerCase();
}

/** Parse a hex bitmask key like `'0x1000'` into its numeric value, or null if symbolic. */
export function parseBitmaskKey(key: string): number | null {
  const trimmed = key.trim();
  if (/^0x[0-9a-f]+$/i.test(trimmed)) {
    return parseInt(trimmed, 16) >>> 0;
  }
  return null;
}

/**
 * Encode a Zwift Click v1 (`0x37`) `ClickKeyPadStatus` notification packet.
 * Active-low: 0 = PRESSED, 1 = RELEASED.
 */
export function encodeClickV1Packet(
  plusPressed: boolean,
  minusPressed: boolean,
): Uint8Array<ArrayBuffer> {
  const prefix = new Uint8Array(new ArrayBuffer(1));
  prefix[0] = ZWIFT_NOTIFY_OPCODE.CLICK_V1_KEYPAD;
  return concatBytes(
    prefix,
    encodeVarintField(1, plusPressed ? 0 : 1),
    encodeVarintField(2, minusPressed ? 0 : 1),
  );
}

/**
 * Encode a Zwift Click v2 / Zwift Ride (`0x23`) `RideKeyPadStatus` notification packet.
 * Active-low: bit = 0 when pressed, 1 when released.
 */
export function encodeRideKeyPadPacket(
  pressedMask: number,
  use32BitIdleMask = false,
): Uint8Array<ArrayBuffer> {
  const base = use32BitIdleMask ? 0xffffffff : VALID_BUTTON_BITS;
  const buttonMap = (base & ~pressedMask) >>> 0;
  const prefix = new Uint8Array(new ArrayBuffer(1));
  prefix[0] = ZWIFT_NOTIFY_OPCODE.RIDE_KEYPAD;
  return concatBytes(prefix, encodeVarintField(1, buttonMap));
}

// ---------------------------------------------------------------------------
// Lockout Warning Copy
// ---------------------------------------------------------------------------

export const CLICK_V2_LOCKOUT_WARNING =
  'Zwift Click v2 Left-pod 60s lockout detected (notifications ceased). ' +
  'Switch to Right-Side-Only mode (wake only the Right pod — never expires, zero Zwift app needed) ' +
  'or briefly pair in the official Zwift app to refresh the Left pod.';

// ---------------------------------------------------------------------------
// Stateful ZwiftClickDecoder
// ---------------------------------------------------------------------------

export interface ZwiftClickDecoderOptions {
  preset?: ShifterPresetId;
  bindings?: ShifterBinding[];
  debounceMs?: number;
  longPressMs?: number;
  chordWindowMs?: number;
  lockoutAfterTrafficSilenceMs?: number;
  lockoutInitialSilenceMs?: number;
  onButtonEvent?: (event: ShifterButtonEvent) => void;
  onLockoutWarning?: (warning: string | null) => void;
  now?: () => number;
}

export interface ZwiftClickPacketInfo {
  kind: 'click_v1' | 'click_v2_ride' | 'keepalive' | 'unknown';
  opcode: number;
  protocol?: ShifterProtocol;
  pressedKeys: string[];
  summary: string;
}

interface ActiveKeyState {
  pressedAtMs: number;
  rawHex: string;
  protocol: ShifterProtocol;
  consumed: boolean;
  longPressTimer?: ReturnType<typeof setTimeout>;
  chordGraceTimer?: ReturnType<typeof setTimeout>;
}

export class ZwiftClickDecoder {
  private preset: ShifterPresetId;
  private bindings: ShifterBinding[];
  private readonly debounceMs: number;
  private readonly longPressMs: number;
  private readonly chordWindowMs: number;
  private readonly lockoutAfterTrafficSilenceMs: number;
  private readonly lockoutInitialSilenceMs: number;
  private readonly now: () => number;

  private readonly onButtonEventCb?: (event: ShifterButtonEvent) => void;
  private readonly onLockoutWarningCb?: (warning: string | null) => void;

  private detectedProtocol: ShifterProtocol | null = null;
  private learnTargetAction: ShifterAction | null = null;

  // Stateful active-low v1 flags (handles sparse proto2 frames omitting unchanged fields)
  private v1PlusPressed = false;
  private v1MinusPressed = false;

  // Pressed key tracking for edge detection, debounce, chords & long-presses
  private readonly activeKeys = new Map<string, ActiveKeyState>();
  private readonly lastPressEdgeMs = new Map<string, number>();

  // 60-second Left-Pod Lockout Watchdog state
  private connected = false;
  private connectedAtMs: number | null = null;
  private lastTrafficAtMs: number | null = null;
  private lockoutWarning: string | null = null;

  constructor(options: ZwiftClickDecoderOptions = {}) {
    this.preset = options.preset ?? 'click_v2_right_only';
    this.bindings = options.bindings
      ? options.bindings.map((b) => ({ ...b }))
      : this.preset !== 'custom'
        ? SHIFTER_PRESETS[this.preset].map((b) => ({ ...b }))
        : [];
    this.debounceMs = options.debounceMs ?? 40;
    this.longPressMs = options.longPressMs ?? 600;
    this.chordWindowMs = options.chordWindowMs ?? 180;
    this.lockoutAfterTrafficSilenceMs = options.lockoutAfterTrafficSilenceMs ?? 10_000;
    this.lockoutInitialSilenceMs = options.lockoutInitialSilenceMs ?? 55_000;
    this.onButtonEventCb = options.onButtonEvent;
    this.onLockoutWarningCb = options.onLockoutWarning;
    this.now = options.now ?? (() => Date.now());
  }

  getPreset(): ShifterPresetId {
    return this.preset;
  }

  setPreset(preset: ShifterPresetId): void {
    this.preset = preset;
    if (preset !== 'custom') {
      this.bindings = SHIFTER_PRESETS[preset].map((b) => ({ ...b }));
    }
    // Switching away from dual-pod clears any active dual-pod lockout alert
    if (preset !== 'click_v2_dual' && this.lockoutWarning !== null) {
      this.setLockoutWarning(null);
    }
  }

  getBindings(): ShifterBinding[] {
    return this.bindings.map((b) => ({ ...b }));
  }

  setBindings(bindings: ShifterBinding[]): void {
    this.bindings = bindings.map((b) => ({ ...b }));
  }

  getDetectedProtocol(): ShifterProtocol | null {
    return this.detectedProtocol;
  }

  getLearnTargetAction(): ShifterAction | null {
    return this.learnTargetAction;
  }

  startLearnAction(action: ShifterAction): void {
    this.learnTargetAction = action;
  }

  cancelLearnAction(): void {
    this.learnTargetAction = null;
  }

  getLockoutWarning(): string | null {
    return this.lockoutWarning;
  }

  /**
   * Notify watchdog of connection lifecycle changes.
   */
  setConnected(connected: boolean, nowMs = this.now()): void {
    this.connected = connected;
    if (connected) {
      this.connectedAtMs = nowMs;
      this.lastTrafficAtMs = null;
      this.setLockoutWarning(null);
    } else {
      this.connectedAtMs = null;
      this.lastTrafficAtMs = null;
      this.resetKeyStates();
      this.setLockoutWarning(null);
    }
  }

  /**
   * Evaluate the 60-second Left-Pod Lockout Watchdog.
   * Active only when connected in `click_v2_dual` mode:
   *   - If initial traffic was seen and notifications/keepalives cease for > 10 s, emit warning.
   *   - If no traffic was seen for > 55 s after connecting, emit warning.
   */
  checkLockoutWatchdog(nowMs = this.now()): string | null {
    if (!this.connected || this.preset !== 'click_v2_dual') {
      if (this.lockoutWarning !== null) {
        this.setLockoutWarning(null);
      }
      return null;
    }

    let triggered = false;
    if (this.lastTrafficAtMs !== null) {
      if (nowMs - this.lastTrafficAtMs > this.lockoutAfterTrafficSilenceMs) {
        triggered = true;
      }
    } else if (this.connectedAtMs !== null) {
      if (nowMs - this.connectedAtMs > this.lockoutInitialSilenceMs) {
        triggered = true;
      }
    }

    const nextWarning = triggered ? CLICK_V2_LOCKOUT_WARNING : null;
    if (nextWarning !== this.lockoutWarning) {
      this.setLockoutWarning(nextWarning);
    }
    return this.lockoutWarning;
  }

  /**
   * Decode a raw notification received on `00000002-19ca-4651-86e5-fa29dcdd09d1`.
   */
  processPacket(
    bytes: Uint8Array,
    timestampMs = this.now(),
  ): ZwiftClickPacketInfo {
    if (bytes.byteLength === 0) {
      return { kind: 'unknown', opcode: 0, pressedKeys: [], summary: 'Empty packet' };
    }

    const opcode = bytes[0];
    const rawHex = bytesToHex(bytes);

    // 0x15 / 0x19: Keepalive / Idle heartbeat
    if (
      opcode === ZWIFT_NOTIFY_OPCODE.KEEPALIVE_IDLE_15 ||
      opcode === ZWIFT_NOTIFY_OPCODE.KEEPALIVE_IDLE_19
    ) {
      this.recordTraffic(timestampMs);
      return {
        kind: 'keepalive',
        opcode,
        pressedKeys: [],
        summary: `Keepalive (0x${opcode.toString(16).toUpperCase()})`,
      };
    }

    // 0x37: ClickKeyPadStatus (Zwift Click v1, active-low proto2 fields 1 & 2)
    if (opcode === ZWIFT_NOTIFY_OPCODE.CLICK_V1_KEYPAD) {
      this.recordTraffic(timestampMs);
      this.detectedProtocol = 'click_v1';

      try {
        const fields = decodeProtobufFields(bytes, 1);
        for (const field of fields) {
          if (field.wireType !== WIRE_VARINT || field.varint === undefined) continue;
          if (field.fieldNumber === 1) {
            this.v1PlusPressed = field.varint === 0;
          } else if (field.fieldNumber === 2) {
            this.v1MinusPressed = field.varint === 0;
          }
        }
      } catch {
        return {
          kind: 'unknown',
          opcode,
          pressedKeys: [],
          summary: 'Malformed Click v1 packet',
        };
      }

      const pressedKeys: string[] = [];
      if (this.v1PlusPressed) pressedKeys.push('plus');
      if (this.v1MinusPressed) pressedKeys.push('minus');

      this.reconcilePressedKeys(pressedKeys, 'click_v1', rawHex, timestampMs);

      return {
        kind: 'click_v1',
        opcode,
        protocol: 'click_v1',
        pressedKeys,
        summary:
          pressedKeys.length > 0
            ? `Click v1 pressed: ${pressedKeys.join(' + ')}`
            : 'Click v1 released',
      };
    }

    // 0x23: RideKeyPadStatus (Zwift Click v2 & Zwift Ride, active-low uint32 ButtonMap)
    if (opcode === ZWIFT_NOTIFY_OPCODE.RIDE_KEYPAD) {
      this.recordTraffic(timestampMs);
      this.detectedProtocol = 'click_v2_ride';

      let buttonMap: number | undefined;
      try {
        const fields = decodeProtobufFields(bytes, 1);
        for (const field of fields) {
          if (field.fieldNumber === 1 && field.wireType === WIRE_VARINT) {
            buttonMap = field.varint;
            break;
          }
        }
      } catch {
        return {
          kind: 'unknown',
          opcode,
          pressedKeys: [],
          summary: 'Malformed RideKeyPadStatus packet',
        };
      }

      if (buttonMap === undefined) {
        return {
          kind: 'click_v2_ride',
          opcode,
          protocol: 'click_v2_ride',
          pressedKeys: [],
          summary: 'RideKeyPadStatus (no ButtonMap)',
        };
      }

      const pressedMask = (~(buttonMap >>> 0)) & VALID_BUTTON_BITS;
      const pressedKeys = this.extractBitmaskKeys(pressedMask);

      this.reconcilePressedKeys(pressedKeys, 'click_v2_ride', rawHex, timestampMs);

      return {
        kind: 'click_v2_ride',
        opcode,
        protocol: 'click_v2_ride',
        pressedKeys,
        summary:
          pressedKeys.length > 0
            ? `Click v2/Ride pressed: ${pressedKeys.map((k) => this.resolveLabel(k)).join(' + ')}`
            : 'Click v2/Ride released',
      };
    }

    return {
      kind: 'unknown',
      opcode,
      pressedKeys: [],
      summary: `Shifter opcode 0x${opcode.toString(16).toUpperCase().padStart(2, '0')}`,
    };
  }

  /**
   * Immediately trigger a synthetic or UI-pad button event (honoring Learn Mode & active bindings).
   */
  simulateButton(
    buttonKey: string,
    gesture: ShifterGesture = 'press',
    rawHex?: string,
    timestampMs = this.now(),
  ): ShifterButtonEvent {
    const normalizedKey = normalizeButtonKey(buttonKey);
    const protocol: ShifterProtocol =
      normalizedKey === 'plus' ||
      normalizedKey === 'minus' ||
      normalizedKey === 'plus+minus'
        ? 'click_v1'
        : normalizedKey.startsWith('0x')
          ? 'click_v2_ride'
          : 'simulator';

    const hex = rawHex ?? this.buildSyntheticHex(normalizedKey);
    const event = this.buildAndEmitEvent(normalizedKey, gesture, protocol, hex, timestampMs);
    return event;
  }

  /** Clear all active key states & pending timers without altering preset/bindings. */
  reset(): void {
    this.resetKeyStates();
    this.v1PlusPressed = false;
    this.v1MinusPressed = false;
    this.lastPressEdgeMs.clear();
  }

  /** Dispose all pending timers. */
  dispose(): void {
    this.reset();
    this.connected = false;
  }

  // -------------------------------------------------------------------------
  // Internal State Machine (Debounce, Chord, Long-Press, Learn Mode)
  // -------------------------------------------------------------------------

  private recordTraffic(timestampMs: number): void {
    this.lastTrafficAtMs = timestampMs;
    if (this.lockoutWarning !== null) {
      this.setLockoutWarning(null);
    }
  }

  private setLockoutWarning(warning: string | null): void {
    this.lockoutWarning = warning;
    this.onLockoutWarningCb?.(warning);
  }

  private extractBitmaskKeys(pressedMask: number): string[] {
    const keys: string[] = [];
    for (let bit = 0; bit < 18; bit++) {
      const bitMask = 1 << bit;
      if ((pressedMask & bitMask) !== 0) {
        keys.push(formatBitmaskKey(bitMask));
      }
    }
    return keys;
  }

  private reconcilePressedKeys(
    pressedKeys: string[],
    protocol: ShifterProtocol,
    rawHex: string,
    timestampMs: number,
  ): void {
    const nextSet = new Set(pressedKeys.map((k) => normalizeButtonKey(k)));

    // 1. Check already-held keys for long-press threshold reached via packet timestamps
    for (const [key, state] of this.activeKeys.entries()) {
      if (nextSet.has(key) && !state.consumed) {
        state.rawHex = rawHex;
        if (
          this.shouldWaitForLongPress(key) &&
          timestampMs - state.pressedAtMs >= this.longPressMs
        ) {
          this.triggerLongPress(key, state, timestampMs);
        }
      }
    }

    // 2. Process newly pressed keys (rising edge + debounce)
    const newlyPressed: string[] = [];
    for (const key of nextSet) {
      if (this.activeKeys.has(key)) continue;

      const lastEdge = this.lastPressEdgeMs.get(key);
      if (lastEdge !== undefined && timestampMs - lastEdge < this.debounceMs) {
        continue;
      }
      this.lastPressEdgeMs.set(key, timestampMs);

      const state: ActiveKeyState = {
        pressedAtMs: timestampMs,
        rawHex,
        protocol,
        consumed: false,
      };
      this.activeKeys.set(key, state);
      newlyPressed.push(key);
    }

    // 3. Check for simultaneous chords among currently unconsumed held keys
    const unconsumedHeld = [...this.activeKeys.entries()].filter(
      ([, st]) => !st.consumed,
    );
    if (unconsumedHeld.length >= 2) {
      const chordTriggered = this.tryTriggerChord(unconsumedHeld, protocol, rawHex, timestampMs);
      if (chordTriggered) {
        // Chord consumed involved keys
      }
    }

    // 4. For each newly pressed key not consumed by a chord: either fire immediately or schedule timers
    for (const key of newlyPressed) {
      const state = this.activeKeys.get(key);
      if (!state || state.consumed) continue;

      const inLearnMode = this.learnTargetAction !== null;
      const hasLongPress = inLearnMode || this.hasLongPressBinding(key);
      const inChord = inLearnMode || this.isKeyInChordBinding(key);

      if (!hasLongPress && !inChord) {
        // Zero-latency instant fire on rising edge (ideal for shifting!)
        state.consumed = true;
        this.buildAndEmitEvent(key, 'press', protocol, rawHex, timestampMs);
      } else {
        if (hasLongPress) {
          state.longPressTimer = setTimeout(() => {
            const current = this.activeKeys.get(key);
            if (current && !current.consumed) {
              this.triggerLongPress(key, current, this.now());
            }
          }, this.longPressMs);
        } else if (inChord) {
          // Participates in chord but has no long-press: fire press after chord window if still held solo
          state.chordGraceTimer = setTimeout(() => {
            const current = this.activeKeys.get(key);
            if (current && !current.consumed) {
              current.consumed = true;
              this.clearKeyTimers(current);
              this.buildAndEmitEvent(key, 'press', current.protocol, current.rawHex, this.now());
            }
          }, this.chordWindowMs);
        }
      }
    }

    // 5. Process newly released keys (falling edge)
    for (const [key, state] of [...this.activeKeys.entries()]) {
      if (nextSet.has(key)) continue;

      this.clearKeyTimers(state);
      this.activeKeys.delete(key);

      if (!state.consumed) {
        this.buildAndEmitEvent(key, 'press', state.protocol, state.rawHex, timestampMs);
      }
    }
  }

  private tryTriggerChord(
    unconsumedHeld: [string, ActiveKeyState][],
    protocol: ShifterProtocol,
    rawHex: string,
    timestampMs: number,
  ): boolean {
    const inLearnMode = this.learnTargetAction !== null;

    // Check pairs within chordWindowMs
    for (let i = 0; i < unconsumedHeld.length; i++) {
      for (let j = i + 1; j < unconsumedHeld.length; j++) {
        const [keyA, stateA] = unconsumedHeld[i];
        const [keyB, stateB] = unconsumedHeld[j];
        if (Math.abs(stateA.pressedAtMs - stateB.pressedAtMs) > this.chordWindowMs) {
          continue;
        }

        const chordKey = normalizeButtonKey(`${keyA}+${keyB}`);
        const hasChordBinding = this.findBinding(chordKey, 'chord') !== undefined;

        if (inLearnMode || hasChordBinding) {
          stateA.consumed = true;
          stateB.consumed = true;
          this.clearKeyTimers(stateA);
          this.clearKeyTimers(stateB);
          this.buildAndEmitEvent(chordKey, 'chord', protocol, rawHex, timestampMs);
          return true;
        }
      }
    }
    return false;
  }

  private triggerLongPress(
    key: string,
    state: ActiveKeyState,
    timestampMs: number,
  ): void {
    state.consumed = true;
    this.clearKeyTimers(state);
    this.buildAndEmitEvent(key, 'long_press', state.protocol, state.rawHex, timestampMs);
  }

  private buildAndEmitEvent(
    normalizedKey: string,
    gesture: ShifterGesture,
    protocol: ShifterProtocol,
    rawHex: string,
    timestampMs: number,
  ): ShifterButtonEvent {
    let action: ShifterAction = 'NONE';
    let label = this.resolveLabel(normalizedKey);

    if (this.learnTargetAction !== null) {
      action = this.learnTargetAction;
      this.learnTargetAction = null;
    } else {
      const binding = this.findBinding(normalizedKey, gesture);
      if (binding) {
        action = binding.action;
        label = binding.label || label;
      }
    }

    const event: ShifterButtonEvent = {
      timestampMs,
      protocol,
      rawHex,
      buttonKey: normalizedKey,
      buttonLabel: label,
      gesture,
      action,
    };

    this.onButtonEventCb?.(event);
    return event;
  }

  private findBinding(
    normalizedKey: string,
    gesture: ShifterGesture,
  ): ShifterBinding | undefined {
    return this.bindings.find(
      (b) =>
        normalizeButtonKey(b.rawBitmaskOrKey) === normalizedKey &&
        b.gesture === gesture,
    );
  }

  private hasLongPressBinding(normalizedKey: string): boolean {
    return this.bindings.some(
      (b) =>
        normalizeButtonKey(b.rawBitmaskOrKey) === normalizedKey &&
        b.gesture === 'long_press',
    );
  }

  private isKeyInChordBinding(normalizedKey: string): boolean {
    return this.bindings.some((b) => {
      if (b.gesture !== 'chord') return false;
      const parts = normalizeButtonKey(b.rawBitmaskOrKey).split('+');
      return parts.includes(normalizedKey);
    });
  }

  private shouldWaitForLongPress(normalizedKey: string): boolean {
    return this.learnTargetAction !== null || this.hasLongPressBinding(normalizedKey);
  }

  private resolveLabel(normalizedKey: string): string {
    const binding = this.bindings.find(
      (b) => normalizeButtonKey(b.rawBitmaskOrKey) === normalizedKey,
    );
    if (binding?.label) return binding.label;

    if (this.preset === 'zwift_ride' && ZWIFT_RIDE_LABELS[normalizedKey]) {
      return ZWIFT_RIDE_LABELS[normalizedKey];
    }
    if (CLICK_V2_LABELS[normalizedKey]) {
      return CLICK_V2_LABELS[normalizedKey];
    }
    if (normalizedKey.includes('+')) {
      return normalizedKey
        .split('+')
        .map((k) => CLICK_V2_LABELS[k] ?? k)
        .join(' + ');
    }
    return normalizedKey;
  }

  private buildSyntheticHex(normalizedKey: string): string {
    if (normalizedKey === 'plus') {
      return bytesToHex(encodeClickV1Packet(true, false));
    }
    if (normalizedKey === 'minus') {
      return bytesToHex(encodeClickV1Packet(false, true));
    }
    if (normalizedKey === 'plus+minus') {
      return bytesToHex(encodeClickV1Packet(true, true));
    }
    if (normalizedKey.includes('+')) {
      let mask = 0;
      for (const part of normalizedKey.split('+')) {
        const parsed = parseBitmaskKey(part);
        if (parsed !== null) mask |= parsed;
      }
      if (mask > 0) {
        return bytesToHex(encodeRideKeyPadPacket(mask));
      }
    }
    const singleMask = parseBitmaskKey(normalizedKey);
    if (singleMask !== null) {
      return bytesToHex(encodeRideKeyPadPacket(singleMask));
    }
    return '';
  }

  private clearKeyTimers(state: ActiveKeyState): void {
    if (state.longPressTimer !== undefined) {
      clearTimeout(state.longPressTimer);
      state.longPressTimer = undefined;
    }
    if (state.chordGraceTimer !== undefined) {
      clearTimeout(state.chordGraceTimer);
      state.chordGraceTimer = undefined;
    }
  }

  private resetKeyStates(): void {
    for (const state of this.activeKeys.values()) {
      this.clearKeyTimers(state);
    }
    this.activeKeys.clear();
  }
}
