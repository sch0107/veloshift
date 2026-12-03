import type { ActiveShiftEngine, RiderConfig, ShiftEngine } from '../types';
import {
  AIR_DENSITY_KGM3,
  DEFAULT_CDA,
  DEFAULT_CRR,
  DEFAULT_PHYSICAL_GEAR_RATIO,
  GRAVITY_MPS2,
  computeRoadLoadWatts,
  computeRoadResistiveForceN,
  computeWheelSpeedKmh,
} from './drivetrain';

export const FTMS_SIM_MIN_GRADE_PCT = -10;
export const FTMS_SIM_MAX_GRADE_PCT = 16;
export const FTMS_ERG_CURVE_MIN_WATTS = 30;
export const FTMS_ERG_CURVE_MAX_WATTS = 1500;

export interface FtmsSimFallbackParams {
  virtualRatio: number;
  physicalRatio?: number;
  roadGradePct: number;
  cadenceRpm: number;
  riderConfig: RiderConfig;
  crr?: number;
  cda?: number;
  windSpeedMps?: number;
}

export interface FtmsErgCurveParams {
  virtualRatio: number;
  cadenceRpm: number;
  roadGradePct: number;
  riderConfig: RiderConfig;
  crr?: number;
  cda?: number;
  windSpeedMps?: number;
}

export interface SpiralGuardInput {
  enabled: boolean;
  inErgMode: boolean;
  cadenceRpm: number;
  requestedTargetWatts: number;
  nowMs: number;
}

export interface SpiralGuardOutput {
  active: boolean;
  effectiveTargetWatts: number;
  recovering: boolean;
}

export interface SpiralGuardOptions {
  lowCadenceThresholdRpm?: number;
  recoveryCadenceThresholdRpm?: number;
  minErgTargetWatts?: number;
  triggerDurationMs?: number;
  reductionFraction?: number;
  powerFloorWatts?: number;
  recoveryRampMs?: number;
}

/**
 * Resolves the concrete Virtual Shifting engine from user preference and
 * detected trainer ZVS capability.
 *
 * - `AUTO`: selects `NATIVE_ZVS` when trainer exposes Zwift Virtual Shifting
 *   (`0xFC82` / `00000001-19ca-...`), otherwise falls back to `FTMS_SIM`.
 * - `NATIVE_ZVS`: uses `NATIVE_ZVS` if supported, safely falling back to
 *   `FTMS_SIM` if the trainer does not advertise ZVS.
 * - `FTMS_SIM` / `FTMS_ERG_CURVE`: honored explicitly.
 */
export function resolveActiveShiftEngine(
  preference: ShiftEngine,
  trainerHasNativeZvs: boolean,
): ActiveShiftEngine {
  switch (preference) {
    case 'AUTO':
      return trainerHasNativeZvs ? 'NATIVE_ZVS' : 'FTMS_SIM';
    case 'NATIVE_ZVS':
      return trainerHasNativeZvs ? 'NATIVE_ZVS' : 'FTMS_SIM';
    case 'FTMS_SIM':
      return 'FTMS_SIM';
    case 'FTMS_ERG_CURVE':
      return 'FTMS_ERG_CURVE';
  }
}

/**
 * FTMS SIM Grade Fallback Engine (docs/ble-protocol-spec.md §6.3 Option 2A):
 *
 * Maps a desired virtual gear ratio (`virtualRatio`) against the bike's physical
 * drivetrain ratio on the Zwift Cog (`physicalRatio`, default 36/14 ≈ 2.571)
 * into an equivalent FTMS 0x11 Simulation grade (%) so trainers without native
 * ZVS still deliver crisp, inertia-preserving virtual shifting.
 *
 * Clamped safely to KICKR CORE 2's supported grade envelope: [-10%, +16%].
 */
export function computeFtmsSimFallbackGrade(params: FtmsSimFallbackParams): number {
  const {
    virtualRatio,
    physicalRatio,
    roadGradePct,
    cadenceRpm,
    riderConfig,
    crr = DEFAULT_CRR,
    cda = DEFAULT_CDA,
    windSpeedMps = 0,
  } = params;

  const physRatio =
    physicalRatio && physicalRatio > 0
      ? physicalRatio
      : riderConfig.physicalGearRatio && riderConfig.physicalGearRatio > 0
        ? riderConfig.physicalGearRatio
        : DEFAULT_PHYSICAL_GEAR_RATIO;

  const vRatio = Math.max(0.25, virtualRatio);
  // Use a realistic 80 RPM reference while stopped/coasting so gear clicks
  // pre-position trainer resistance monotonically before pedaling resumes.
  const effectiveCadence =
    !Number.isFinite(cadenceRpm) || cadenceRpm < 30
      ? 80
      : Math.min(140, cadenceRpm);

  const vVirtual =
    computeWheelSpeedKmh(
      effectiveCadence,
      vRatio,
      riderConfig.wheelCircumferenceMm,
    ) / 3.6;
  const vPhysical = Math.max(
    1.5,
    computeWheelSpeedKmh(
      effectiveCadence,
      physRatio,
      riderConfig.wheelCircumferenceMm,
    ) / 3.6,
  );

  // Use signed resistive force so descents preserve negative slope accurately.
  const fVirtual = computeRoadResistiveForceN({
    speedMps: vVirtual,
    gradePct: roadGradePct,
    riderWeightKg: riderConfig.riderWeightKg,
    bikeWeightKg: riderConfig.bikeWeightKg,
    crr,
    cda,
    windSpeedMps,
  });
  const signedTargetPower = fVirtual * vVirtual;

  const totalMassKg = Math.max(20, riderConfig.riderWeightKg + riderConfig.bikeWeightKg);
  const airSpeedPhys = vPhysical + windSpeedMps;
  const fAeroPhys =
    0.5 * AIR_DENSITY_KGM3 * cda * airSpeedPhys * Math.abs(airSpeedPhys);

  const effectiveSlope =
    (signedTargetPower / vPhysical - fAeroPhys) / (totalMassKg * GRAVITY_MPS2) - crr;
  const effectiveGradePct = effectiveSlope * 100;

  const clamped = Math.max(
    FTMS_SIM_MIN_GRADE_PCT,
    Math.min(FTMS_SIM_MAX_GRADE_PCT, effectiveGradePct),
  );
  return Math.round(clamped * 100) / 100;
}

/**
 * FTMS ERG Power-Curve Fallback Engine (docs/ble-protocol-spec.md §6.3 Option 2B):
 *
 * Computes a smooth target wattage directly from cadence, virtual gear ratio,
 * and virtual road grade via road physics, clamped to [30, 1500] W.
 */
export function computeFtmsErgCurveWatts(params: FtmsErgCurveParams): number {
  const {
    virtualRatio,
    cadenceRpm,
    roadGradePct,
    riderConfig,
    crr = DEFAULT_CRR,
    cda = DEFAULT_CDA,
    windSpeedMps = 0,
  } = params;

  const speedMps =
    computeWheelSpeedKmh(
      Math.max(0, cadenceRpm),
      Math.max(0.25, virtualRatio),
      riderConfig.wheelCircumferenceMm,
    ) / 3.6;

  const rawWatts = computeRoadLoadWatts({
    speedMps,
    gradePct: roadGradePct,
    riderWeightKg: riderConfig.riderWeightKg,
    bikeWeightKg: riderConfig.bikeWeightKg,
    crr,
    cda,
    windSpeedMps,
  });

  const clamped = Math.max(
    FTMS_ERG_CURVE_MIN_WATTS,
    Math.min(FTMS_ERG_CURVE_MAX_WATTS, rawWatts),
  );
  return Math.round(clamped);
}

/**
 * ERG Spiral-of-Death Protection Guard:
 *
 * Detects sustained low cadence (> 0 and < 45 RPM) while ERG target > 100 W
 * for >= 3 seconds. When triggered, drops effective ERG power by 40% (with a
 * 60 W floor) so the rider can spin back up, then smoothly ramps back to the
 * full target once cadence reaches >= 65 RPM (or resets immediately when the
 * rider stops pedaling at 0 RPM or exits ERG mode).
 */
export class SpiralOfDeathGuard {
  private readonly lowCadenceThresholdRpm: number;
  private readonly recoveryCadenceThresholdRpm: number;
  private readonly minErgTargetWatts: number;
  private readonly triggerDurationMs: number;
  private readonly reductionFraction: number;
  private readonly powerFloorWatts: number;
  private readonly recoveryRampMs: number;

  private lowCadenceStartMs: number | null = null;
  private active = false;
  private recoveryStartMs: number | null = null;
  private recoveryStartWatts: number | null = null;

  constructor(options: SpiralGuardOptions = {}) {
    this.lowCadenceThresholdRpm = options.lowCadenceThresholdRpm ?? 45;
    this.recoveryCadenceThresholdRpm = options.recoveryCadenceThresholdRpm ?? 65;
    this.minErgTargetWatts = options.minErgTargetWatts ?? 100;
    this.triggerDurationMs = options.triggerDurationMs ?? 3000;
    this.reductionFraction = options.reductionFraction ?? 0.4;
    this.powerFloorWatts = options.powerFloorWatts ?? 60;
    this.recoveryRampMs = options.recoveryRampMs ?? 3000;
  }

  public isActive(): boolean {
    return this.active;
  }

  public reset(): void {
    this.lowCadenceStartMs = null;
    this.active = false;
    this.recoveryStartMs = null;
    this.recoveryStartWatts = null;
  }

  public evaluate(input: SpiralGuardInput): SpiralGuardOutput {
    const { enabled, inErgMode, cadenceRpm, requestedTargetWatts, nowMs } = input;
    const safeTarget = Math.max(0, Math.round(requestedTargetWatts));

    if (!enabled || !inErgMode) {
      this.reset();
      return {
        active: false,
        effectiveTargetWatts: safeTarget,
        recovering: false,
      };
    }

    // Rider stopped pedaling completely (0 RPM) -> reset guard cleanly.
    if (!Number.isFinite(cadenceRpm) || cadenceRpm <= 0) {
      this.reset();
      return {
        active: false,
        effectiveTargetWatts: safeTarget,
        recovering: false,
      };
    }

    const computeReducedWatts = (target: number): number => {
      const reduced = Math.round(target * (1 - this.reductionFraction));
      return Math.min(target, Math.max(this.powerFloorWatts, reduced));
    };

    if (!this.active) {
      const isGrinding =
        cadenceRpm > 0 &&
        cadenceRpm < this.lowCadenceThresholdRpm &&
        safeTarget > this.minErgTargetWatts;

      if (!isGrinding) {
        this.lowCadenceStartMs = null;
        return {
          active: false,
          effectiveTargetWatts: safeTarget,
          recovering: false,
        };
      }

      if (this.lowCadenceStartMs === null) {
        this.lowCadenceStartMs = nowMs;
      }

      if (nowMs - this.lowCadenceStartMs >= this.triggerDurationMs) {
        this.active = true;
        this.recoveryStartMs = null;
        this.recoveryStartWatts = null;
        return {
          active: true,
          effectiveTargetWatts: computeReducedWatts(safeTarget),
          recovering: false,
        };
      }

      return {
        active: false,
        effectiveTargetWatts: safeTarget,
        recovering: false,
      };
    }

    // Guard is currently active.
    const reducedWatts = computeReducedWatts(safeTarget);

    if (cadenceRpm >= this.recoveryCadenceThresholdRpm) {
      if (this.recoveryStartMs === null) {
        this.recoveryStartMs = nowMs;
        this.recoveryStartWatts = reducedWatts;
      }

      const elapsed = Math.max(0, nowMs - this.recoveryStartMs);
      const progress =
        this.recoveryRampMs <= 0 ? 1 : Math.min(1, elapsed / this.recoveryRampMs);

      if (progress >= 1) {
        this.reset();
        return {
          active: false,
          effectiveTargetWatts: safeTarget,
          recovering: false,
        };
      }

      const startW = this.recoveryStartWatts ?? reducedWatts;
      const rampedWatts = Math.round(startW + (safeTarget - startW) * progress);
      return {
        active: true,
        effectiveTargetWatts: rampedWatts,
        recovering: true,
      };
    }

    // Cadence dropped below recovery threshold again -> hold reduced wattage.
    this.recoveryStartMs = null;
    this.recoveryStartWatts = null;
    return {
      active: true,
      effectiveTargetWatts: reducedWatts,
      recovering: false,
    };
  }
}
