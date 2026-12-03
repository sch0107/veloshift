import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ShifterButtonEvent } from '../../types';
import { hexToBytes } from '../uuids';
import {
  CLICK_V2_BITMASKS,
  CLICK_V2_LOCKOUT_WARNING,
  SHIFTER_PRESETS,
  ZWIFT_RIDE_BITMASKS,
  ZwiftClickDecoder,
  encodeClickV1Packet,
  encodeRideKeyPadPacket,
} from '../zwiftClick';

afterEach(() => {
  vi.useRealTimers();
});

describe('SHIFTER_PRESETS verified bitmasks', () => {
  it('defines Right-Side-Only as default safe Click v2 preset bypassing 60s lockout', () => {
    const rightOnly = SHIFTER_PRESETS.click_v2_right_only;
    expect(rightOnly).toEqual([
      { rawBitmaskOrKey: '0x1000', label: '+ (Right)', gesture: 'press', action: 'SHIFT_UP' },
      { rawBitmaskOrKey: '0x0020', label: 'B (Right)', gesture: 'press', action: 'SHIFT_DOWN' },
      { rawBitmaskOrKey: '0x0080', label: 'Z (Right)', gesture: 'press', action: 'TOGGLE_ERG' },
      { rawBitmaskOrKey: '0x0040', label: 'Y (Right)', gesture: 'press', action: 'ERG_UP' },
      { rawBitmaskOrKey: '0x0010', label: 'A (Right)', gesture: 'press', action: 'ERG_DOWN' },
    ]);
  });

  it('includes click_v2_dual, click_v1, and zwift_ride presets', () => {
    expect(SHIFTER_PRESETS.click_v2_dual.length).toBeGreaterThanOrEqual(5);
    expect(SHIFTER_PRESETS.click_v1).toContainEqual(
      expect.objectContaining({ rawBitmaskOrKey: 'plus+minus', gesture: 'chord', action: 'TOGGLE_ERG' }),
    );
    expect(SHIFTER_PRESETS.click_v1).toContainEqual(
      expect.objectContaining({ rawBitmaskOrKey: 'plus', gesture: 'long_press', action: 'TOGGLE_ERG' }),
    );
    expect(SHIFTER_PRESETS.zwift_ride).toContainEqual(
      expect.objectContaining({ rawBitmaskOrKey: '0x2000', action: 'SHIFT_UP' }),
    );
    expect(SHIFTER_PRESETS.zwift_ride).toContainEqual(
      expect.objectContaining({ rawBitmaskOrKey: '0x4000', action: 'SHIFT_DOWN' }),
    );
  });
});

describe('ZwiftClickDecoder — Click v1 (0x37)', () => {
  it('decodes verified spec hex vectors including sparse updates, chords, and long-press', () => {
    vi.useFakeTimers();
    const events: ShifterButtonEvent[] = [];
    const decoder = new ZwiftClickDecoder({
      preset: 'click_v1',
      onButtonEvent: (e) => events.push(e),
    });

    // 1. Plus (+) quick tap: 37 08 00 10 01 -> release 37 08 01 10 01
    decoder.processPacket(hexToBytes('37 08 00 10 01'), 1000);
    expect(events).toHaveLength(0); // Deferred because '+' has long_press & chord bindings
    decoder.processPacket(hexToBytes('37 08 01 10 01'), 1080);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      protocol: 'click_v1',
      buttonKey: 'plus',
      gesture: 'press',
      action: 'SHIFT_UP',
    });

    // 2. Sparse Minus (-) tap: 37 10 00 -> release 37 10 01
    decoder.processPacket(hexToBytes('37 10 00'), 1300);
    decoder.processPacket(hexToBytes('37 10 01'), 1370);
    expect(events).toHaveLength(2);
    expect(events[1]).toMatchObject({
      buttonKey: 'minus',
      gesture: 'press',
      action: 'SHIFT_DOWN',
    });

    // 3. Simultaneous chord (+ & - together): 37 08 00 10 00 -> release 37 08 01 10 01
    decoder.processPacket(hexToBytes('37 08 00 10 00'), 2000);
    expect(events).toHaveLength(3);
    expect(events[2]).toMatchObject({
      buttonKey: 'plus+minus',
      gesture: 'chord',
      action: 'TOGGLE_ERG',
    });
    // Release after chord must NOT emit stray SHIFT_UP or SHIFT_DOWN
    decoder.processPacket(hexToBytes('37 08 01 10 01'), 2150);
    expect(events).toHaveLength(3);

    // 4. Staggered chord within 180ms window (+ at 3000, - at 3120)
    decoder.processPacket(encodeClickV1Packet(true, false), 3000);
    decoder.processPacket(encodeClickV1Packet(true, true), 3120);
    expect(events).toHaveLength(4);
    expect(events[3]).toMatchObject({
      buttonKey: 'plus+minus',
      gesture: 'chord',
      action: 'TOGGLE_ERG',
    });
    decoder.processPacket(encodeClickV1Packet(false, false), 3250);
    expect(events).toHaveLength(4);

    // 5. Long-press '+' held >= 600ms -> fires TOGGLE_ERG once and suppresses press on release
    decoder.processPacket(encodeClickV1Packet(true, false), 4000);
    vi.advanceTimersByTime(600);
    expect(events).toHaveLength(5);
    expect(events[4]).toMatchObject({
      buttonKey: 'plus',
      gesture: 'long_press',
      action: 'TOGGLE_ERG',
    });
    decoder.processPacket(encodeClickV1Packet(false, false), 4750);
    expect(events).toHaveLength(5);

    decoder.dispose();
  });
});

describe('ZwiftClickDecoder — Click v2 & Ride (0x23)', () => {
  it('decodes active-low uint32 ButtonMap varints for all Click v2 Right-Only buttons (both 18-bit & 32-bit idle masks)', () => {
    const events: ShifterButtonEvent[] = [];
    const decoder = new ZwiftClickDecoder({
      preset: 'click_v2_right_only',
      onButtonEvent: (e) => events.push(e),
    });

    const sequence: Array<[number, string, boolean]> = [
      [CLICK_V2_BITMASKS.PLUS, 'SHIFT_UP', false],
      [CLICK_V2_BITMASKS.B, 'SHIFT_DOWN', true], // 32-bit 0xFFFFFFFF ^ 0x0020 varint!
      [CLICK_V2_BITMASKS.Z, 'TOGGLE_ERG', false],
      [CLICK_V2_BITMASKS.Y, 'ERG_UP', true],
      [CLICK_V2_BITMASKS.A, 'ERG_DOWN', false],
    ];

    let t = 1000;
    for (const [mask, expectedAction, use32Bit] of sequence) {
      decoder.processPacket(encodeRideKeyPadPacket(mask, use32Bit), t);
      decoder.processPacket(encodeRideKeyPadPacket(0, use32Bit), t + 50);
      expect(events[events.length - 1]).toMatchObject({
        protocol: 'click_v2_ride',
        gesture: 'press',
        action: expectedAction,
      });
      t += 200;
    }

    expect(events).toHaveLength(5);
    decoder.dispose();
  });

  it('decodes Zwift Ride bitmasks correctly under zwift_ride preset', () => {
    const events: ShifterButtonEvent[] = [];
    const decoder = new ZwiftClickDecoder({
      preset: 'zwift_ride',
      onButtonEvent: (e) => events.push(e),
    });

    decoder.processPacket(encodeRideKeyPadPacket(ZWIFT_RIDE_BITMASKS.SHFT_UP_R_BTN), 1000);
    decoder.processPacket(encodeRideKeyPadPacket(0), 1050);
    decoder.processPacket(encodeRideKeyPadPacket(ZWIFT_RIDE_BITMASKS.SHFT_DN_R_BTN), 1200);
    decoder.processPacket(encodeRideKeyPadPacket(0), 1250);
    decoder.processPacket(encodeRideKeyPadPacket(ZWIFT_RIDE_BITMASKS.Z_BTN), 1400);
    decoder.processPacket(encodeRideKeyPadPacket(0), 1450);

    expect(events.map((e) => e.action)).toEqual(['SHIFT_UP', 'SHIFT_DOWN', 'TOGGLE_ERG']);
    decoder.dispose();
  });

  it('debounces rapid contact chatter under debounceMs', () => {
    const events: ShifterButtonEvent[] = [];
    const decoder = new ZwiftClickDecoder({
      preset: 'click_v2_right_only',
      debounceMs: 40,
      onButtonEvent: (e) => events.push(e),
    });

    decoder.processPacket(encodeRideKeyPadPacket(CLICK_V2_BITMASKS.PLUS), 1000);
    decoder.processPacket(encodeRideKeyPadPacket(0), 1010);
    // Bounce 20ms after first rising edge -> suppressed
    decoder.processPacket(encodeRideKeyPadPacket(CLICK_V2_BITMASKS.PLUS), 1020);
    decoder.processPacket(encodeRideKeyPadPacket(0), 1030);
    // Deliberate second shift 80ms later -> accepted
    decoder.processPacket(encodeRideKeyPadPacket(CLICK_V2_BITMASKS.PLUS), 1080);
    decoder.processPacket(encodeRideKeyPadPacket(0), 1120);

    expect(events).toHaveLength(2);
    decoder.dispose();
  });

  it('captures raw bitmask & gesture in Learn Mode and supports cancelLearnAction', () => {
    vi.useFakeTimers();
    const events: ShifterButtonEvent[] = [];
    const decoder = new ZwiftClickDecoder({
      preset: 'click_v2_right_only',
      onButtonEvent: (e) => events.push(e),
    });

    // Cancel check
    decoder.startLearnAction('GRADE_UP');
    decoder.cancelLearnAction();
    expect(decoder.getLearnTargetAction()).toBeNull();

    // Learn short press of D-Pad Up (0x0002) -> GRADE_UP
    decoder.startLearnAction('GRADE_UP');
    decoder.processPacket(encodeRideKeyPadPacket(CLICK_V2_BITMASKS.DPAD_UP), 1000);
    decoder.processPacket(encodeRideKeyPadPacket(0), 1100);
    expect(events[0]).toMatchObject({
      buttonKey: '0x0002',
      gesture: 'press',
      action: 'GRADE_UP',
    });
    expect(decoder.getLearnTargetAction()).toBeNull();

    // Learn long press of A (0x0010) -> TOGGLE_ERG
    decoder.startLearnAction('TOGGLE_ERG');
    decoder.processPacket(encodeRideKeyPadPacket(CLICK_V2_BITMASKS.A), 2000);
    vi.advanceTimersByTime(600);
    expect(events[1]).toMatchObject({
      buttonKey: '0x0010',
      gesture: 'long_press',
      action: 'TOGGLE_ERG',
    });
    decoder.processPacket(encodeRideKeyPadPacket(0), 2700);
    expect(events).toHaveLength(2);

    decoder.dispose();
  });
});

describe('ZwiftClickDecoder — 60-second Left-Pod Lockout Watchdog', () => {
  it('emits actionable lockout warning in click_v2_dual mode when notifications cease >10s after traffic', () => {
    const warnings: Array<string | null> = [];
    const decoder = new ZwiftClickDecoder({
      preset: 'click_v2_dual',
      onLockoutWarning: (w) => warnings.push(w),
    });

    decoder.setConnected(true, 1000);
    // Keepalive 0x15 arrives at t=2000
    const info = decoder.processPacket(hexToBytes('15'), 2000);
    expect(info.kind).toBe('keepalive');

    // 9 seconds later -> still OK
    expect(decoder.checkLockoutWatchdog(11_000)).toBeNull();

    // 11 seconds after last keepalive -> lockout detected!
    const warn = decoder.checkLockoutWatchdog(13_000);
    expect(warn).toBe(CLICK_V2_LOCKOUT_WARNING);
    expect(warn).toMatch(/Right-Side-Only/i);
    expect(warnings[warnings.length - 1]).toBe(CLICK_V2_LOCKOUT_WARNING);

    // Resuming keepalive 0x19 clears warning
    decoder.processPacket(hexToBytes('19'), 14_000);
    expect(decoder.getLockoutWarning()).toBeNull();

    decoder.dispose();
  });

  it('triggers after >55s initial silence in click_v2_dual and clears when switching to click_v2_right_only', () => {
    const decoder = new ZwiftClickDecoder({ preset: 'click_v2_dual' });
    decoder.setConnected(true, 0);

    expect(decoder.checkLockoutWatchdog(50_000)).toBeNull();
    expect(decoder.checkLockoutWatchdog(56_000)).toBe(CLICK_V2_LOCKOUT_WARNING);

    // Switching to Right-Side-Only immediately clears the warning & disables watchdog
    decoder.setPreset('click_v2_right_only');
    expect(decoder.getLockoutWarning()).toBeNull();
    expect(decoder.checkLockoutWatchdog(120_000)).toBeNull();

    decoder.dispose();
  });
});
