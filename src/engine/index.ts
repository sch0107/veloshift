// Barrel exports for src/engine/

export {
  AIR_DENSITY_KGM3,
  DEFAULT_CDA,
  DEFAULT_CRR,
  DEFAULT_PHYSICAL_GEAR_RATIO,
  DEFAULT_WHEEL_CIRCUMFERENCE_MM,
  DRIVETRAIN_PROFILES,
  GRAVITY_MPS2,
  ZWIFT_24_RATIOS,
  computeRoadLoadWatts,
  computeRoadResistiveForceN,
  computeWheelSpeedKmh,
  findBumplessGear,
  findClosestGearByRatio,
  getDrivetrainProfile,
  getGearState,
} from './drivetrain';
export type {
  BumplessGearParams,
  DrivetrainGear,
  DrivetrainProfile,
  RoadLoadParams,
} from './drivetrain';

export {
  FTMS_ERG_CURVE_MAX_WATTS,
  FTMS_ERG_CURVE_MIN_WATTS,
  FTMS_SIM_MAX_GRADE_PCT,
  FTMS_SIM_MIN_GRADE_PCT,
  SpiralOfDeathGuard,
  computeFtmsErgCurveWatts,
  computeFtmsSimFallbackGrade,
  resolveActiveShiftEngine,
} from './virtualShiftPhysics';
export type {
  FtmsErgCurveParams,
  FtmsSimFallbackParams,
  SpiralGuardInput,
  SpiralGuardOptions,
  SpiralGuardOutput,
} from './virtualShiftPhysics';

export {
  BUILTIN_WORKOUTS,
  computeStepTargetWatts,
  parseMrcOrErgWorkout,
  parseWorkoutFile,
  parseZwoWorkout,
} from './workouts';

export {
  RideRecorder,
  RollingPowerAverage,
  computeNormalizedPower,
  createEmptyRideMetrics,
} from './rideRecorder';
export type { RideSampleInput } from './rideRecorder';

export {
  FIT_EPOCH_UNIX_SEC,
  FIT_HEADER_SIZE,
  FIT_MESG_ACTIVITY,
  FIT_MESG_EVENT,
  FIT_MESG_FILE_ID,
  FIT_MESG_LAP,
  FIT_MESG_RECORD,
  FIT_MESG_SESSION,
  FIT_PROFILE_VERSION,
  FIT_PROTOCOL_VERSION,
  computeFitCrc16,
  encodeFitFile,
  toFitTimestamp,
} from './fitEncoder';
export type { FitEncodeOptions } from './fitEncoder';

export {
  buildCsvString,
  buildTcxXml,
  encodeCsvFile,
  encodeJsonFile,
  encodeTcxFile,
  exportRideFile,
} from './tcxEncoder';
export type { RideExportOptions } from './tcxEncoder';

export {
  DEFAULT_RIDER_CONFIG,
  FALLBACK_SHIFTER_PRESETS,
  createTrainerController,
} from './trainerController';
export type {
  TrainerControllerDeps,
  TransportBundle,
} from './trainerController';
