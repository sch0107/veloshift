import type { DrivetrainProfileId, GearState, RiderConfig } from '../types';

export const GRAVITY_MPS2 = 9.80665;
export const AIR_DENSITY_KGM3 = 1.225;
export const DEFAULT_CRR = 0.004;
export const DEFAULT_CDA = 0.38;
export const DEFAULT_WHEEL_CIRCUMFERENCE_MM = 2105;
/** Physical ratio for a 36T front chainring on a 14T Zwift Cog v2. */
export const DEFAULT_PHYSICAL_GEAR_RATIO = 36 / 14;

export interface DrivetrainGear {
  /** 1-based gear index. */
  readonly gearIndex: number;
  /** Virtual gear ratio (chainring / cog). */
  readonly ratio: number;
  readonly virtualChainring?: number;
  readonly virtualCog?: number;
  /** Formatted display label (e.g. '12 / 24' or '52×17'). */
  readonly label: string;
}

export interface DrivetrainProfile {
  readonly id: DrivetrainProfileId;
  readonly name: string;
  readonly description: string;
  readonly defaultGearIndex: number;
  readonly maxGear: number;
  readonly gears: readonly DrivetrainGear[];
}

export interface RoadLoadParams {
  speedMps: number;
  gradePct: number;
  riderWeightKg: number;
  bikeWeightKg: number;
  crr?: number;
  cda?: number;
  windSpeedMps?: number;
}

export interface BumplessGearParams {
  currentPowerWatts: number;
  cadenceRpm: number;
  gradePct: number;
  riderConfig: RiderConfig;
  crr?: number;
  cda?: number;
  windSpeedMps?: number;
}

/**
 * Exact 24-speed Zwift mixed-terrain virtual gear ratio table
 * verified in docs/ble-protocol-spec.md §6.1.
 */
export const ZWIFT_24_RATIOS: readonly number[] = [
  0.75, 0.87, 0.99, 1.11, 1.23, 1.38, 1.53, 1.68,
  1.86, 2.04, 2.22, 2.40, 2.61, 2.82, 3.03, 3.24,
  3.49, 3.74, 3.99, 4.24, 4.54, 4.84, 5.14, 5.49,
] as const;

function buildIndexedGears(ratios: readonly number[]): readonly DrivetrainGear[] {
  const maxGear = ratios.length;
  return ratios.map((ratio, idx) => ({
    gearIndex: idx + 1,
    ratio,
    label: `${idx + 1} / ${maxGear}`,
  }));
}

function buildChainringCogGears(
  pairs: ReadonlyArray<readonly [chainring: number, cog: number]>,
): readonly DrivetrainGear[] {
  return pairs.map(([chainring, cog], idx) => ({
    gearIndex: idx + 1,
    ratio: Math.round((chainring / cog) * 10000) / 10000,
    virtualChainring: chainring,
    virtualCog: cog,
    label: `${chainring}×${cog}`,
  }));
}

/**
 * Sequential 2×12 Mid-Compact Road drivetrain (52/36T × 11-30T).
 * Eliminates cross-chaining and overlapping duplicates into 17 clean,
 * strictly ascending sequential shifts spanning 1.20 (36×30) to 4.73 (52×11).
 */
const ROAD_52_36_GEARS = buildChainringCogGears([
  [36, 30],
  [36, 27],
  [36, 24],
  [36, 21],
  [36, 19],
  [36, 17],
  [36, 16],
  [36, 15],
  [36, 14],
  [52, 19],
  [52, 17],
  [52, 16],
  [52, 15],
  [52, 14],
  [52, 13],
  [52, 12],
  [52, 11],
]);

/**
 * Sequential 2×12 Compact Climbing drivetrain (50/34T × 11-34T).
 * 16 strictly ascending non-cross-chained gears spanning 1.00 (34×34) to 4.55 (50×11).
 */
const CLIMBING_50_34_GEARS = buildChainringCogGears([
  [34, 34],
  [34, 30],
  [34, 27],
  [34, 24],
  [34, 21],
  [34, 19],
  [34, 17],
  [34, 15],
  [34, 14],
  [50, 19],
  [50, 17],
  [50, 15],
  [50, 14],
  [50, 13],
  [50, 12],
  [50, 11],
]);

/**
 * 1×12 Gravel drivetrain (42T × 10-44T XPLR cassette).
 * 12 strictly ascending gears spanning 0.95 (42×44) to 4.20 (42×10).
 */
const GRAVEL_1X12_GEARS = buildChainringCogGears([
  [42, 44],
  [42, 38],
  [42, 33],
  [42, 28],
  [42, 24],
  [42, 21],
  [42, 19],
  [42, 17],
  [42, 15],
  [42, 13],
  [42, 11],
  [42, 10],
]);

const ZWIFT_24_GEARS = buildIndexedGears(ZWIFT_24_RATIOS);

export const DRIVETRAIN_PROFILES: Record<DrivetrainProfileId, DrivetrainProfile> = {
  zwift_24: {
    id: 'zwift_24',
    name: 'Zwift 24-Speed',
    description: 'Sequential 1×24 mixed-terrain virtual cassette (0.75–5.49)',
    defaultGearIndex: 12,
    maxGear: ZWIFT_24_GEARS.length,
    gears: ZWIFT_24_GEARS,
  },
  road_52_36: {
    id: 'road_52_36',
    name: 'Road 52/36 × 11-30',
    description: '2×12 mid-compact sequential road gearing (1.20–4.73)',
    defaultGearIndex: 8,
    maxGear: ROAD_52_36_GEARS.length,
    gears: ROAD_52_36_GEARS,
  },
  climbing_50_34: {
    id: 'climbing_50_34',
    name: 'Climbing 50/34 × 11-34',
    description: '2×12 compact climbing sequential gearing (1.00–4.55)',
    defaultGearIndex: 8,
    maxGear: CLIMBING_50_34_GEARS.length,
    gears: CLIMBING_50_34_GEARS,
  },
  gravel_1x12: {
    id: 'gravel_1x12',
    name: 'Gravel 42T × 10-44',
    description: '1×12 wide-range gravel cassette (0.95–4.20)',
    defaultGearIndex: 7,
    maxGear: GRAVEL_1X12_GEARS.length,
    gears: GRAVEL_1X12_GEARS,
  },
};

export function getDrivetrainProfile(profileId: DrivetrainProfileId): DrivetrainProfile {
  return DRIVETRAIN_PROFILES[profileId] ?? DRIVETRAIN_PROFILES.zwift_24;
}

/**
 * Resolves a 1-based gear index within a drivetrain profile (clamped safely to [1..maxGear]).
 */
export function getGearState(
  profileId: DrivetrainProfileId,
  gearIndex: number,
): GearState {
  const profile = getDrivetrainProfile(profileId);
  const clamped = Math.max(
    1,
    Math.min(profile.maxGear, Number.isFinite(gearIndex) ? Math.round(gearIndex) : profile.defaultGearIndex),
  );
  const gear = profile.gears[clamped - 1];
  return {
    gearIndex: gear.gearIndex,
    maxGear: profile.maxGear,
    ratio: gear.ratio,
    virtualChainring: gear.virtualChainring,
    virtualCog: gear.virtualCog,
    label: gear.label,
    profileId: profile.id,
  };
}

/**
 * Finds the gear index in a target profile whose ratio is closest to `targetRatio`.
 */
export function findClosestGearByRatio(
  profileId: DrivetrainProfileId,
  targetRatio: number,
): number {
  const profile = getDrivetrainProfile(profileId);
  let bestIdx = profile.defaultGearIndex;
  let bestDiff = Number.POSITIVE_INFINITY;
  for (const gear of profile.gears) {
    const diff = Math.abs(gear.ratio - targetRatio);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestIdx = gear.gearIndex;
    }
  }
  return bestIdx;
}

/**
 * Computes wheel / virtual road speed in km/h from cadence (RPM), gear ratio,
 * and wheel circumference (mm).
 */
export function computeWheelSpeedKmh(
  cadenceRpm: number,
  gearRatio: number,
  wheelCircumferenceMm = DEFAULT_WHEEL_CIRCUMFERENCE_MM,
): number {
  if (
    !Number.isFinite(cadenceRpm) ||
    !Number.isFinite(gearRatio) ||
    !Number.isFinite(wheelCircumferenceMm) ||
    cadenceRpm <= 0 ||
    gearRatio <= 0 ||
    wheelCircumferenceMm <= 0
  ) {
    return 0;
  }
  const speedMps = (cadenceRpm / 60) * gearRatio * (wheelCircumferenceMm / 1000);
  return speedMps * 3.6;
}

/**
 * Computes net resistive cycling force (N) using the Martin et al. (1998) model:
 * gravity + rolling resistance + aerodynamic drag.
 * Positive values resist forward motion; negative values indicate gravity-assisted descent.
 */
export function computeRoadResistiveForceN(params: RoadLoadParams): number {
  const {
    speedMps,
    gradePct,
    riderWeightKg,
    bikeWeightKg,
    crr = DEFAULT_CRR,
    cda = DEFAULT_CDA,
    windSpeedMps = 0,
  } = params;

  if (!Number.isFinite(speedMps) || speedMps <= 0) {
    return 0;
  }

  const totalMassKg = Math.max(20, riderWeightKg + bikeWeightKg);
  const slope = gradePct / 100;
  const theta = Math.atan(slope);

  const fGravity = totalMassKg * GRAVITY_MPS2 * Math.sin(theta);
  const fRolling = totalMassKg * GRAVITY_MPS2 * crr * Math.cos(theta);
  const airSpeed = speedMps + windSpeedMps;
  const fAero = 0.5 * AIR_DENSITY_KGM3 * cda * airSpeed * Math.abs(airSpeed);

  return fGravity + fRolling + fAero;
}

/**
 * Computes road load power in Watts (gravity + rolling + aerodynamic drag).
 * Clamped at >= 0 W (freewheeling down steep descents requires 0 pedal power).
 */
export function computeRoadLoadWatts(params: RoadLoadParams): number {
  if (!Number.isFinite(params.speedMps) || params.speedMps <= 0) {
    return 0;
  }
  const forceN = computeRoadResistiveForceN(params);
  return Math.max(0, forceN * params.speedMps);
}

/**
 * Bumpless Gear Matching (docs/ble-protocol-spec.md §6.4):
 * Selects the 1-based gear index whose road-load power at the rider's current
 * cadence and virtual grade most closely matches `currentPowerWatts`.
 */
export function findBumplessGear(params: BumplessGearParams): number {
  const {
    currentPowerWatts,
    cadenceRpm,
    gradePct,
    riderConfig,
    crr = DEFAULT_CRR,
    cda = DEFAULT_CDA,
    windSpeedMps = 0,
  } = params;

  const profile = getDrivetrainProfile(riderConfig.drivetrainProfileId);
  const targetPower = Math.max(0, Number.isFinite(currentPowerWatts) ? currentPowerWatts : 0);

  // If the rider is momentarily coasting or stopped, assume a neutral 85 RPM
  // cruising cadence so we never match into an extreme gear.
  const effectiveCadence =
    !Number.isFinite(cadenceRpm) || cadenceRpm <= 20
      ? 85
      : Math.max(50, Math.min(120, cadenceRpm));

  let bestGearIndex = profile.defaultGearIndex;
  let bestError = Number.POSITIVE_INFINITY;

  for (const gear of profile.gears) {
    const speedMps =
      computeWheelSpeedKmh(
        effectiveCadence,
        gear.ratio,
        riderConfig.wheelCircumferenceMm,
      ) / 3.6;

    const predictedWatts = computeRoadLoadWatts({
      speedMps,
      gradePct,
      riderWeightKg: riderConfig.riderWeightKg,
      bikeWeightKg: riderConfig.bikeWeightKg,
      crr,
      cda,
      windSpeedMps,
    });

    const err = Math.abs(predictedWatts - targetPower);
    if (err < bestError) {
      bestError = err;
      bestGearIndex = gear.gearIndex;
    }
  }

  return bestGearIndex;
}
