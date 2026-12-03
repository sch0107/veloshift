import { describe, expect, it } from 'vitest';
import type { RiderConfig } from '../../types';
import { ZWIFT_24_RATIOS } from '../drivetrain';
import {
  SpiralOfDeathGuard,
  computeFtmsErgCurveWatts,
  computeFtmsSimFallbackGrade,
  resolveActiveShiftEngine,
} from '../virtualShiftPhysics';

const RIDER: RiderConfig = {
  ftpWatts: 250,
  riderWeightKg: 72,
  bikeWeightKg: 8.5,
  wheelCircumferenceMm: 2105,
  ergStepWatts: 5,
  gradeStepPct: 0.5,
  bumplessGearMatch: true,
  spiralOfDeathGuard: true,
  drivetrainProfileId: 'zwift_24',
  physicalGearRatio: 36 / 14,
  ergResumePolicy: 'resume_target',
};

describe('resolveActiveShiftEngine', () => {
  it('selects NATIVE_ZVS on AUTO when trainer supports ZVS, and FTMS_SIM otherwise', () => {
    expect(resolveActiveShiftEngine('AUTO', true)).toBe('NATIVE_ZVS');
    expect(resolveActiveShiftEngine('AUTO', false)).toBe('FTMS_SIM');
  });

  it('safely falls back to FTMS_SIM when NATIVE_ZVS is requested on a non-ZVS trainer', () => {
    expect(resolveActiveShiftEngine('NATIVE_ZVS', true)).toBe('NATIVE_ZVS');
    expect(resolveActiveShiftEngine('NATIVE_ZVS', false)).toBe('FTMS_SIM');
  });

  it('honors explicit FTMS_SIM and FTMS_ERG_CURVE overrides regardless of ZVS support', () => {
    expect(resolveActiveShiftEngine('FTMS_SIM', true)).toBe('FTMS_SIM');
    expect(resolveActiveShiftEngine('FTMS_SIM', false)).toBe('FTMS_SIM');
    expect(resolveActiveShiftEngine('FTMS_ERG_CURVE', true)).toBe('FTMS_ERG_CURVE');
    expect(resolveActiveShiftEngine('FTMS_ERG_CURVE', false)).toBe('FTMS_ERG_CURVE');
  });
});

describe('computeFtmsSimFallbackGrade', () => {
  it('recovers roadGradePct accurately when virtualRatio equals physicalRatio', () => {
    const phys = 36 / 14;
    const flatGrade = computeFtmsSimFallbackGrade({
      virtualRatio: phys,
      physicalRatio: phys,
      roadGradePct: 0,
      cadenceRpm: 88,
      riderConfig: RIDER,
    });
    expect(flatGrade).toBeCloseTo(0, 1);

    const climbGrade = computeFtmsSimFallbackGrade({
      virtualRatio: phys,
      physicalRatio: phys,
      roadGradePct: 5,
      cadenceRpm: 80,
      riderConfig: RIDER,
    });
    expect(climbGrade).toBeCloseTo(5, 1);

    const descentGrade = computeFtmsSimFallbackGrade({
      virtualRatio: phys,
      physicalRatio: phys,
      roadGradePct: -4,
      cadenceRpm: 90,
      riderConfig: RIDER,
    });
    expect(descentGrade).toBeCloseTo(-4, 1);
  });

  it('increases monotonically across the 24 Zwift gears and clamps to [-10, +16]', () => {
    let prevGrade = -Infinity;
    for (const ratio of ZWIFT_24_RATIOS) {
      const grade = computeFtmsSimFallbackGrade({
        virtualRatio: ratio,
        physicalRatio: 36 / 14,
        roadGradePct: 0,
        cadenceRpm: 85,
        riderConfig: RIDER,
      });
      expect(grade).toBeGreaterThanOrEqual(-10);
      expect(grade).toBeLessThanOrEqual(16);
      expect(grade).toBeGreaterThanOrEqual(prevGrade);
      prevGrade = grade;
    }

    // Extreme uphill + top gear clamps cleanly at +16%
    const maxClamped = computeFtmsSimFallbackGrade({
      virtualRatio: 5.49,
      physicalRatio: 36 / 14,
      roadGradePct: 12,
      cadenceRpm: 95,
      riderConfig: RIDER,
    });
    expect(maxClamped).toBe(16);

    // Steep downhill clamps cleanly at -10%
    const minClamped = computeFtmsSimFallbackGrade({
      virtualRatio: 3.5,
      physicalRatio: 36 / 14,
      roadGradePct: -15,
      cadenceRpm: 95,
      riderConfig: RIDER,
    });
    expect(minClamped).toBe(-10);
  });
});

describe('computeFtmsErgCurveWatts', () => {
  it('increases with virtual gear ratio, cadence, and grade, and clamps to [30, 1500]', () => {
    const lowGear = computeFtmsErgCurveWatts({
      virtualRatio: 1.53,
      cadenceRpm: 90,
      roadGradePct: 0,
      riderConfig: RIDER,
    });
    const highGear = computeFtmsErgCurveWatts({
      virtualRatio: 3.49,
      cadenceRpm: 90,
      roadGradePct: 0,
      riderConfig: RIDER,
    });
    const higherCadence = computeFtmsErgCurveWatts({
      virtualRatio: 3.49,
      cadenceRpm: 105,
      roadGradePct: 0,
      riderConfig: RIDER,
    });
    const stopped = computeFtmsErgCurveWatts({
      virtualRatio: 2.4,
      cadenceRpm: 0,
      roadGradePct: 0,
      riderConfig: RIDER,
    });
    const extremeSprint = computeFtmsErgCurveWatts({
      virtualRatio: 5.49,
      cadenceRpm: 130,
      roadGradePct: 12,
      riderConfig: RIDER,
    });

    expect(highGear).toBeGreaterThan(lowGear);
    expect(higherCadence).toBeGreaterThan(highGear);
    expect(stopped).toBe(30);
    expect(extremeSprint).toBe(1500);
  });
});

describe('SpiralOfDeathGuard', () => {
  it('triggers after >= 3s of low cadence (>0 and <45 RPM) with ERG target > 100 W, reducing by 40% (floor 60 W)', () => {
    const guard = new SpiralOfDeathGuard();

    // T=0s, T=1s, T=2s: not triggered yet
    expect(
      guard.evaluate({
        enabled: true,
        inErgMode: true,
        cadenceRpm: 40,
        requestedTargetWatts: 250,
        nowMs: 1000,
      }),
    ).toEqual({ active: false, effectiveTargetWatts: 250, recovering: false });

    expect(
      guard.evaluate({
        enabled: true,
        inErgMode: true,
        cadenceRpm: 38,
        requestedTargetWatts: 250,
        nowMs: 3000,
      }),
    ).toEqual({ active: false, effectiveTargetWatts: 250, recovering: false });

    // T=3s (elapsed = 3000ms): triggers! 250 * 0.6 = 150 W
    const triggered = guard.evaluate({
      enabled: true,
      inErgMode: true,
      cadenceRpm: 38,
      requestedTargetWatts: 250,
      nowMs: 4000,
    });
    expect(triggered).toEqual({ active: true, effectiveTargetWatts: 150, recovering: false });
    expect(guard.isActive()).toBe(true);

    // Floor check: target 105 W -> 105 * 0.6 = 63 W; target 90 W while active -> floor 60 W
    const floorCheck = guard.evaluate({
      enabled: true,
      inErgMode: true,
      cadenceRpm: 40,
      requestedTargetWatts: 95,
      nowMs: 5000,
    });
    expect(floorCheck.effectiveTargetWatts).toBe(60);
  });

  it('does not trigger when ERG target <= 100 W or when disabled', () => {
    const guard = new SpiralOfDeathGuard();
    guard.evaluate({
      enabled: true,
      inErgMode: true,
      cadenceRpm: 35,
      requestedTargetWatts: 100,
      nowMs: 0,
    });
    const res = guard.evaluate({
      enabled: true,
      inErgMode: true,
      cadenceRpm: 35,
      requestedTargetWatts: 100,
      nowMs: 5000,
    });
    expect(res.active).toBe(false);
    expect(res.effectiveTargetWatts).toBe(100);

    const disabled = guard.evaluate({
      enabled: false,
      inErgMode: true,
      cadenceRpm: 35,
      requestedTargetWatts: 300,
      nowMs: 10000,
    });
    expect(disabled.active).toBe(false);
    expect(disabled.effectiveTargetWatts).toBe(300);
  });

  it('smoothly ramps back to full target once cadence reaches >= 65 RPM', () => {
    const guard = new SpiralOfDeathGuard();
    guard.evaluate({
      enabled: true,
      inErgMode: true,
      cadenceRpm: 38,
      requestedTargetWatts: 250,
      nowMs: 0,
    });
    const active = guard.evaluate({
      enabled: true,
      inErgMode: true,
      cadenceRpm: 38,
      requestedTargetWatts: 250,
      nowMs: 3000,
    });
    expect(active.active).toBe(true);
    expect(active.effectiveTargetWatts).toBe(150);

    // Cadence at 55 RPM (< 65) stays reduced
    const holding = guard.evaluate({
      enabled: true,
      inErgMode: true,
      cadenceRpm: 55,
      requestedTargetWatts: 250,
      nowMs: 4000,
    });
    expect(holding.active).toBe(true);
    expect(holding.recovering).toBe(false);
    expect(holding.effectiveTargetWatts).toBe(150);

    // Cadence hits 70 RPM -> starts recovery ramp
    const r0 = guard.evaluate({
      enabled: true,
      inErgMode: true,
      cadenceRpm: 70,
      requestedTargetWatts: 250,
      nowMs: 5000,
    });
    expect(r0.active).toBe(true);
    expect(r0.recovering).toBe(true);
    expect(r0.effectiveTargetWatts).toBe(150);

    // Mid-ramp (+1500ms) -> 200 W
    const rMid = guard.evaluate({
      enabled: true,
      inErgMode: true,
      cadenceRpm: 72,
      requestedTargetWatts: 250,
      nowMs: 6500,
    });
    expect(rMid.active).toBe(true);
    expect(rMid.recovering).toBe(true);
    expect(rMid.effectiveTargetWatts).toBe(200);

    // Ramp complete (+3000ms) -> full 250 W & deactivated
    const rDone = guard.evaluate({
      enabled: true,
      inErgMode: true,
      cadenceRpm: 75,
      requestedTargetWatts: 250,
      nowMs: 8000,
    });
    expect(rDone).toEqual({ active: false, effectiveTargetWatts: 250, recovering: false });
    expect(guard.isActive()).toBe(false);
  });

  it('resets immediately when rider stops pedaling (0 RPM) or leaves ERG mode', () => {
    const guard = new SpiralOfDeathGuard();
    guard.evaluate({
      enabled: true,
      inErgMode: true,
      cadenceRpm: 35,
      requestedTargetWatts: 240,
      nowMs: 0,
    });
    guard.evaluate({
      enabled: true,
      inErgMode: true,
      cadenceRpm: 35,
      requestedTargetWatts: 240,
      nowMs: 3500,
    });
    expect(guard.isActive()).toBe(true);

    const stopped = guard.evaluate({
      enabled: true,
      inErgMode: true,
      cadenceRpm: 0,
      requestedTargetWatts: 240,
      nowMs: 4000,
    });
    expect(stopped.active).toBe(false);
    expect(stopped.effectiveTargetWatts).toBe(240);

    // Trigger again and exit ERG mode
    guard.evaluate({
      enabled: true,
      inErgMode: true,
      cadenceRpm: 35,
      requestedTargetWatts: 240,
      nowMs: 5000,
    });
    guard.evaluate({
      enabled: true,
      inErgMode: true,
      cadenceRpm: 35,
      requestedTargetWatts: 240,
      nowMs: 8500,
    });
    expect(guard.isActive()).toBe(true);

    const leftErg = guard.evaluate({
      enabled: true,
      inErgMode: false,
      cadenceRpm: 35,
      requestedTargetWatts: 240,
      nowMs: 9000,
    });
    expect(leftErg.active).toBe(false);
  });
});
