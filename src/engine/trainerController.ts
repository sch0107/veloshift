import type {
  ActiveShiftEngine,
  AppState,
  BleConnectOptions,
  ControlMode,
  DrivetrainProfileId,
  ExportFormat,
  ExportedRideFile,
  HeartRateReading,
  IHeartRateTransport,
  IShifterTransport,
  ITrainerController,
  ITrainerTransport,
  RawBlePacket,
  RiderConfig,
  ShiftEngine,
  ShifterAction,
  ShifterBinding,
  ShifterButtonEvent,
  ShifterGesture,
  ShifterPresetId,
  TelemetrySnapshot,
  TrainerTelemetryEvent,
  TransportMode,
  Unsubscribe,
  WorkoutDefinition,
  WorkoutState,
} from '../types';
import {
  DEFAULT_PHYSICAL_GEAR_RATIO,
  DEFAULT_WHEEL_CIRCUMFERENCE_MM,
  computeWheelSpeedKmh,
  findBumplessGear,
  findClosestGearByRatio,
  getDrivetrainProfile,
  getGearState,
} from './drivetrain';
import {
  FTMS_ERG_CURVE_MAX_WATTS,
  FTMS_ERG_CURVE_MIN_WATTS,
  FTMS_SIM_MAX_GRADE_PCT,
  FTMS_SIM_MIN_GRADE_PCT,
  SpiralOfDeathGuard,
  computeFtmsErgCurveWatts,
  computeFtmsSimFallbackGrade,
  resolveActiveShiftEngine,
} from './virtualShiftPhysics';
import {
  RideRecorder,
  RollingPowerAverage,
  createEmptyRideMetrics,
} from './rideRecorder';
import { exportRideFile } from './tcxEncoder';
import { computeStepTargetWatts, parseWorkoutFile } from './workouts';

export interface TransportBundle {
  trainer: ITrainerTransport;
  shifter: IShifterTransport;
  hrm: IHeartRateTransport;
}

export interface TrainerControllerDeps {
  createBleTransports: () => TransportBundle;
  createSimulatorTransports: () => TransportBundle;
  defaultShifterPresets?: Record<
    Exclude<ShifterPresetId, 'custom'>,
    ShifterBinding[]
  >;
  /** Optional clock provider for deterministic tests (default: Date.now). */
  now?: () => number;
  /** Optional 1 Hz loop interval in ms (default: 1000). */
  tickIntervalMs?: number;
  /** Optional storage override (defaults to globalThis.localStorage when available). */
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
}

const STORAGE_KEYS = {
  riderConfig: 'veloshift.riderConfig',
  shifterPreset: 'veloshift.shifterPreset',
  shifterBindings: 'veloshift.shifterBindings',
  shiftEnginePreference: 'veloshift.shiftEnginePreference',
} as const;

const MAX_TELEMETRY_HISTORY = 180;
const MAX_RAW_PACKETS = 200;
const FTMS_SIM_GRADE_DEADBAND_PCT = 0.15;
const FTMS_ERG_CURVE_DEADBAND_WATTS = 2;

export const DEFAULT_RIDER_CONFIG: RiderConfig = {
  ftpWatts: 220,
  riderWeightKg: 72,
  bikeWeightKg: 8.5,
  wheelCircumferenceMm: DEFAULT_WHEEL_CIRCUMFERENCE_MM,
  ergStepWatts: 5,
  gradeStepPct: 0.5,
  bumplessGearMatch: true,
  spiralOfDeathGuard: true,
  drivetrainProfileId: 'zwift_24',
  physicalGearRatio: DEFAULT_PHYSICAL_GEAR_RATIO,
  ergResumePolicy: 'resume_target',
};

/**
 * Fallback button mapping presets matching docs/ble-protocol-spec.md §3.5–3.6.
 * Used when `deps.defaultShifterPresets` is not provided so src/engine/ has zero
 * import dependency on src/ble/.
 */
export const FALLBACK_SHIFTER_PRESETS: Record<
  Exclude<ShifterPresetId, 'custom'>,
  ShifterBinding[]
> = {
  click_v2_right_only: [
    { rawBitmaskOrKey: '0x1000', label: '+ (Right)', gesture: 'press', action: 'SHIFT_UP' },
    { rawBitmaskOrKey: '0x0020', label: 'B', gesture: 'press', action: 'SHIFT_DOWN' },
    { rawBitmaskOrKey: '0x0080', label: 'Z', gesture: 'press', action: 'TOGGLE_ERG' },
    { rawBitmaskOrKey: '0x0010', label: 'A', gesture: 'long_press', action: 'TOGGLE_ERG' },
    { rawBitmaskOrKey: '0x0040', label: 'Y', gesture: 'press', action: 'ERG_UP' },
    { rawBitmaskOrKey: '0x0010', label: 'A', gesture: 'press', action: 'ERG_DOWN' },
  ],
  click_v2_dual: [
    { rawBitmaskOrKey: '0x1000', label: '+ (Right)', gesture: 'press', action: 'SHIFT_UP' },
    { rawBitmaskOrKey: '0x0100', label: '- (Left)', gesture: 'press', action: 'SHIFT_DOWN' },
    { rawBitmaskOrKey: '0x0080', label: 'Z', gesture: 'press', action: 'TOGGLE_ERG' },
    { rawBitmaskOrKey: '0x0002', label: 'D-Pad ↑', gesture: 'press', action: 'ERG_UP' },
    { rawBitmaskOrKey: '0x0008', label: 'D-Pad ↓', gesture: 'press', action: 'ERG_DOWN' },
    { rawBitmaskOrKey: '0x0004', label: 'D-Pad →', gesture: 'press', action: 'GRADE_UP' },
    { rawBitmaskOrKey: '0x0001', label: 'D-Pad ←', gesture: 'press', action: 'GRADE_DOWN' },
    { rawBitmaskOrKey: '0x0040', label: 'Y', gesture: 'press', action: 'WORKOUT_SKIP' },
  ],
  click_v1: [
    { rawBitmaskOrKey: 'plus', label: '+', gesture: 'press', action: 'SHIFT_UP' },
    { rawBitmaskOrKey: 'minus', label: '-', gesture: 'press', action: 'SHIFT_DOWN' },
    { rawBitmaskOrKey: 'plus+minus', label: '+ & -', gesture: 'chord', action: 'TOGGLE_ERG' },
    { rawBitmaskOrKey: 'plus', label: '+', gesture: 'long_press', action: 'TOGGLE_ERG' },
  ],
  zwift_ride: [
    { rawBitmaskOrKey: '0x2000', label: 'Shift Up R', gesture: 'press', action: 'SHIFT_UP' },
    { rawBitmaskOrKey: '0x4000', label: 'Shift Down R', gesture: 'press', action: 'SHIFT_DOWN' },
    { rawBitmaskOrKey: '0x0200', label: 'Shift Up L', gesture: 'press', action: 'SHIFT_UP' },
    { rawBitmaskOrKey: '0x0400', label: 'Shift Down L', gesture: 'press', action: 'SHIFT_DOWN' },
    { rawBitmaskOrKey: '0x0100', label: 'Z', gesture: 'press', action: 'TOGGLE_ERG' },
    { rawBitmaskOrKey: '0x0002', label: 'Up', gesture: 'press', action: 'ERG_UP' },
    { rawBitmaskOrKey: '0x0008', label: 'Down', gesture: 'press', action: 'ERG_DOWN' },
    { rawBitmaskOrKey: '0x0040', label: 'Y', gesture: 'press', action: 'WORKOUT_SKIP' },
  ],
};

function resolveStorage(
  override: Pick<Storage, 'getItem' | 'setItem'> | null | undefined,
): Pick<Storage, 'getItem' | 'setItem'> | null {
  if (override !== undefined) return override;
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // Restricted storage environment (private mode / sandbox)
  }
  return null;
}

function readJsonStorage<T>(
  storage: Pick<Storage, 'getItem' | 'setItem'> | null,
  key: string,
): T | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeJsonStorage(
  storage: Pick<Storage, 'getItem' | 'setItem'> | null,
  key: string,
  value: unknown,
): void {
  if (!storage) return;
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    // Quota exceeded or private browsing — fail silently
  }
}

function clampWatts(watts: number): number {
  if (!Number.isFinite(watts)) return 150;
  return Math.max(FTMS_ERG_CURVE_MIN_WATTS, Math.min(FTMS_ERG_CURVE_MAX_WATTS, Math.round(watts)));
}

function clampGrade(gradePct: number): number {
  if (!Number.isFinite(gradePct)) return 0;
  const clamped = Math.max(FTMS_SIM_MIN_GRADE_PCT, Math.min(FTMS_SIM_MAX_GRADE_PCT, gradePct));
  return Math.round(clamped * 100) / 100;
}

function clampResistance(pct: number): number {
  if (!Number.isFinite(pct)) return 0;
  return Math.max(0, Math.min(100, Math.round(pct)));
}

function isValidDrivetrainProfileId(id: unknown): id is DrivetrainProfileId {
  return (
    id === 'zwift_24' ||
    id === 'road_52_36' ||
    id === 'climbing_50_34' ||
    id === 'gravel_1x12'
  );
}

function isValidShiftEngine(engine: unknown): engine is ShiftEngine {
  return (
    engine === 'AUTO' ||
    engine === 'NATIVE_ZVS' ||
    engine === 'FTMS_SIM' ||
    engine === 'FTMS_ERG_CURVE'
  );
}

function isValidShifterPresetId(preset: unknown): preset is ShifterPresetId {
  return (
    preset === 'click_v2_right_only' ||
    preset === 'click_v2_dual' ||
    preset === 'click_v1' ||
    preset === 'zwift_ride' ||
    preset === 'custom'
  );
}

function createInitialWorkoutState(): WorkoutState {
  return {
    workout: null,
    status: 'idle',
    currentStepIndex: 0,
    stepElapsedSec: 0,
    totalElapsedSec: 0,
    biasPct: 100,
    ergPausedByShifter: false,
    targetWatts: null,
  };
}

function createInitialTelemetry(nowMs: number): TelemetrySnapshot {
  return {
    timestampMs: nowMs,
    powerWatts: 0,
    power3sWatts: 0,
    cadenceRpm: 0,
    speedKmh: 0,
    heartRateBpm: null,
    resistanceLevel: 0,
    source: 'merged',
  };
}

function detectWebBluetoothSupport(): boolean {
  try {
    return (
      typeof navigator !== 'undefined' &&
      typeof navigator.bluetooth !== 'undefined' &&
      typeof navigator.bluetooth.requestDevice === 'function'
    );
  } catch {
    return false;
  }
}

function cloneBindings(bindings: readonly ShifterBinding[]): ShifterBinding[] {
  return bindings.map((b) => ({ ...b }));
}

function normalizeSingleKey(key: string): string {
  const trimmed = key.trim();
  if (/^0x[0-9a-f]+$/i.test(trimmed)) {
    const unsigned = parseInt(trimmed, 16) >>> 0;
    const minDigits = unsigned > 0xffff ? 5 : 4;
    return `0x${unsigned.toString(16).toUpperCase().padStart(minDigits, '0')}`;
  }
  return trimmed.toLowerCase();
}

function normalizeButtonKey(rawKey: string): string {
  const trimmed = rawKey.trim();
  if (trimmed.includes('+')) {
    const parts = trimmed
      .split('+')
      .map((part) => normalizeSingleKey(part))
      .filter((p) => p.length > 0);
    if (parts.length === 2 && parts.includes('plus') && parts.includes('minus')) {
      return 'plus+minus';
    }
    return [...parts].sort().join('+');
  }
  return normalizeSingleKey(trimmed);
}

function sumElapsedBeforeStep(workout: WorkoutDefinition, stepIndex: number): number {
  let sum = 0;
  const limit = Math.min(stepIndex, workout.steps.length);
  for (let i = 0; i < limit; i++) {
    sum += workout.steps[i].durationSec;
  }
  return sum;
}

/**
 * Creates the top-level VeloShift `ITrainerController` coordinating BLE/Simulator
 * transports, Virtual Shifting + ERG physics, Zwift Click Learn Mode, structured
 * workouts, Spiral-of-Death protection, Wake Lock, and 1 Hz ride recording / export.
 */
export function createTrainerController(
  deps: TrainerControllerDeps,
): ITrainerController {
  const now = deps.now ?? (() => Date.now());
  const tickIntervalMs = deps.tickIntervalMs ?? 1000;
  const storage = resolveStorage(deps.storage);
  const shifterPresets = deps.defaultShifterPresets ?? FALLBACK_SHIFTER_PRESETS;

  // Hydrate persisted user settings safely
  const storedConfig = readJsonStorage<Partial<RiderConfig>>(
    storage,
    STORAGE_KEYS.riderConfig,
  );
  const initialRiderConfig: RiderConfig = {
    ...DEFAULT_RIDER_CONFIG,
    ...(storedConfig ?? {}),
    drivetrainProfileId: isValidDrivetrainProfileId(storedConfig?.drivetrainProfileId)
      ? storedConfig.drivetrainProfileId
      : DEFAULT_RIDER_CONFIG.drivetrainProfileId,
  };

  const storedPreset = readJsonStorage<unknown>(storage, STORAGE_KEYS.shifterPreset);
  const initialShifterPreset: ShifterPresetId = isValidShifterPresetId(storedPreset)
    ? storedPreset
    : 'click_v2_right_only';

  const storedBindings = readJsonStorage<ShifterBinding[]>(
    storage,
    STORAGE_KEYS.shifterBindings,
  );
  const initialShifterBindings: ShifterBinding[] =
    Array.isArray(storedBindings) && storedBindings.length > 0
      ? cloneBindings(storedBindings)
      : cloneBindings(
          shifterPresets[
            initialShifterPreset === 'custom'
              ? 'click_v2_right_only'
              : initialShifterPreset
          ],
        );

  const storedShiftEngine = readJsonStorage<unknown>(
    storage,
    STORAGE_KEYS.shiftEnginePreference,
  );
  const initialShiftEnginePref: ShiftEngine = isValidShiftEngine(storedShiftEngine)
    ? storedShiftEngine
    : 'AUTO';

  const initialProfile = getDrivetrainProfile(initialRiderConfig.drivetrainProfileId);

  const listeners = new Set<(state: AppState) => void>();
  const power3s = new RollingPowerAverage(3);
  const rideRecorder = new RideRecorder();
  const spiralGuard = new SpiralOfDeathGuard();

  let transports: TransportBundle = deps.createBleTransports();
  let transportUnsubs: Unsubscribe[] = [];
  let destroyed = false;
  let wakeLockSentinel: WakeLockSentinel | null = null;
  let lastHistoryTimestampMs = 0;

  // Track last dispatched values to prevent redundant BLE chatter on 1 Hz ticks
  let lastDispatchedErgWatts: number | null = null;
  let lastDispatchedSimGrade: number | null = null;
  let lastDispatchedCurveWatts: number | null = null;

  let state: AppState = {
    transportMode: 'ble',
    trainer: transports.trainer.getDeviceSummary(),
    shifter: transports.shifter.getDeviceSummary(),
    hrm: transports.hrm.getDeviceSummary(),
    telemetry: createInitialTelemetry(now()),
    telemetryHistory: [],
    mode: 'VIRTUAL_SHIFT',
    shiftEnginePreference: initialShiftEnginePref,
    activeShiftEngine: resolveActiveShiftEngine(
      initialShiftEnginePref,
      transports.trainer.hasNativeZvs(),
    ),
    targetWatts: clampWatts(Math.round(initialRiderConfig.ftpWatts * 0.75)),
    gradePct: 0,
    resistancePct: 30,
    gear: getGearState(initialProfile.id, initialProfile.defaultGearIndex),
    riderConfig: initialRiderConfig,
    shifterPreset: initialShifterPreset,
    shifterBindings: initialShifterBindings,
    learnTargetAction: null,
    lockoutWarning: null,
    spiralGuardActive: false,
    workoutState: createInitialWorkoutState(),
    rideMetrics: createEmptyRideMetrics(),
    isRecording: false,
    rawPackets: [],
    lastShifterEvent: null,
    webBluetoothSupported: detectWebBluetoothSupport(),
  };

  function emit(): void {
    if (destroyed) return;
    const snapshot: AppState = { ...state };
    for (const listener of listeners) {
      listener(snapshot);
    }
  }

  function appendPacket(packet: RawBlePacket): void {
    const next =
      state.rawPackets.length >= MAX_RAW_PACKETS
        ? [...state.rawPackets.slice(state.rawPackets.length - MAX_RAW_PACKETS + 1), packet]
        : [...state.rawPackets, packet];
    state = { ...state, rawPackets: next };
    emit();
  }

  function acquireWakeLock(): void {
    if (destroyed || wakeLockSentinel !== null) return;
    try {
      if (
        typeof navigator !== 'undefined' &&
        navigator.wakeLock &&
        typeof navigator.wakeLock.request === 'function'
      ) {
        void navigator.wakeLock
          .request('screen')
          .then((sentinel) => {
            if (destroyed) {
              void sentinel.release().catch(() => undefined);
              return;
            }
            wakeLockSentinel = sentinel;
            sentinel.onrelease = () => {
              if (wakeLockSentinel === sentinel) {
                wakeLockSentinel = null;
              }
            };
          })
          .catch(() => {
            // Wake Lock can be denied in background tabs or unsupported contexts
          });
      }
    } catch {
      // Ignore environments without Wake Lock support
    }
  }

  function releaseWakeLock(): void {
    const sentinel = wakeLockSentinel;
    wakeLockSentinel = null;
    if (sentinel) {
      void sentinel.release().catch(() => undefined);
    }
  }

  function maybeReleaseWakeLock(): void {
    if (state.trainer.status !== 'connected' && !state.isRecording) {
      releaseWakeLock();
    }
  }

  function safeTrainerCall(promise: Promise<void>): void {
    void promise.catch(() => {
      // Transport errors are surfaced via onStatusChange / packet logs;
      // prevent unhandled rejection noise from fire-and-forget commands.
    });
  }

  function isTrainerConnected(): boolean {
    return (
      state.trainer.status === 'connected' ||
      transports.trainer.getDeviceSummary().status === 'connected'
    );
  }

  function computeEffectiveErgWatts(): number {
    const requested = state.targetWatts;
    if (state.mode !== 'ERG') return requested;
    const guardOut = spiralGuard.evaluate({
      enabled: state.riderConfig.spiralOfDeathGuard,
      inErgMode: true,
      cadenceRpm: state.telemetry.cadenceRpm,
      requestedTargetWatts: requested,
      nowMs: now(),
    });
    state = { ...state, spiralGuardActive: guardOut.active };
    return guardOut.effectiveTargetWatts;
  }

  function sendErgWattsToTrainer(watts: number): void {
    if (!isTrainerConnected()) return;
    const clamped = clampWatts(watts);
    lastDispatchedErgWatts = clamped;
    if (
      state.activeShiftEngine === 'NATIVE_ZVS' &&
      transports.trainer.hasNativeZvs()
    ) {
      safeTrainerCall(transports.trainer.setZvsPowerTarget(clamped));
    } else {
      safeTrainerCall(transports.trainer.setErgPower(clamped));
    }
  }

  function dispatchVirtualShiftCommands(options: {
    includeSimulation?: boolean;
    force?: boolean;
  } = {}): void {
    if (!isTrainerConnected()) return;
    const { includeSimulation = true, force = true } = options;
    const engine: ActiveShiftEngine = state.activeShiftEngine;

    if (engine === 'NATIVE_ZVS' && transports.trainer.hasNativeZvs()) {
      safeTrainerCall(
        transports.trainer.setZvsGearRatio(
          state.gear.ratio,
          state.riderConfig.bikeWeightKg,
          state.riderConfig.riderWeightKg,
        ),
      );
      if (includeSimulation) {
        safeTrainerCall(
          transports.trainer.setZvsSimulation({ gradePct: state.gradePct }),
        );
      }
      return;
    }

    if (engine === 'FTMS_ERG_CURVE') {
      const curveWatts = computeFtmsErgCurveWatts({
        virtualRatio: state.gear.ratio,
        cadenceRpm: state.telemetry.cadenceRpm,
        roadGradePct: state.gradePct,
        riderConfig: state.riderConfig,
      });
      if (
        force ||
        lastDispatchedCurveWatts === null ||
        Math.abs(curveWatts - lastDispatchedCurveWatts) >= FTMS_ERG_CURVE_DEADBAND_WATTS
      ) {
        lastDispatchedCurveWatts = curveWatts;
        safeTrainerCall(transports.trainer.setErgPower(curveWatts));
      }
      return;
    }

    // Default fallback: FTMS_SIM grade modulation
    const effGrade = computeFtmsSimFallbackGrade({
      virtualRatio: state.gear.ratio,
      physicalRatio: state.riderConfig.physicalGearRatio,
      roadGradePct: state.gradePct,
      cadenceRpm: state.telemetry.cadenceRpm,
      riderConfig: state.riderConfig,
    });
    if (
      force ||
      lastDispatchedSimGrade === null ||
      Math.abs(effGrade - lastDispatchedSimGrade) >= FTMS_SIM_GRADE_DEADBAND_PCT
    ) {
      lastDispatchedSimGrade = effGrade;
      safeTrainerCall(transports.trainer.setSimParameters({ gradePct: effGrade }));
    }
  }

  function dispatchActiveModeToTrainer(force = true): void {
    if (!isTrainerConnected()) return;
    switch (state.mode) {
      case 'ERG': {
        const effWatts = computeEffectiveErgWatts();
        sendErgWattsToTrainer(effWatts);
        break;
      }
      case 'VIRTUAL_SHIFT': {
        dispatchVirtualShiftCommands({ includeSimulation: true, force });
        break;
      }
      case 'SIM_GRADE': {
        if (
          state.activeShiftEngine === 'NATIVE_ZVS' &&
          transports.trainer.hasNativeZvs()
        ) {
          safeTrainerCall(
            transports.trainer.setZvsSimulation({ gradePct: state.gradePct }),
          );
        } else {
          safeTrainerCall(
            transports.trainer.setSimParameters({ gradePct: state.gradePct }),
          );
        }
        break;
      }
      case 'RESISTANCE': {
        safeTrainerCall(transports.trainer.setResistanceLevel(state.resistancePct));
        break;
      }
    }
  }

  function handleTrainerTelemetry(event: TrainerTelemetryEvent): void {
    const prev = state.telemetry;
    const nextPower =
      event.powerWatts !== undefined ? Math.max(0, Math.round(event.powerWatts)) : prev.powerWatts;
    const nextPower3s =
      event.powerWatts !== undefined ? power3s.push(nextPower) : prev.power3sWatts;
    const nextCadence =
      event.cadenceRpm !== undefined
        ? Math.max(0, Math.round(event.cadenceRpm))
        : prev.cadenceRpm;

    let nextSpeed: number;
    if (event.speedKmh !== undefined) {
      nextSpeed = Math.max(0, Math.round(event.speedKmh * 100) / 100);
    } else if (prev.speedKmh === 0 && nextCadence > 0 && state.mode === 'VIRTUAL_SHIFT') {
      nextSpeed =
        Math.round(
          computeWheelSpeedKmh(
            nextCadence,
            state.gear.ratio,
            state.riderConfig.wheelCircumferenceMm,
          ) * 100,
        ) / 100;
    } else {
      nextSpeed = prev.speedKmh;
    }

    // Dedicated HRM takes precedence when connected; otherwise accept trainer/KICKR Bridge HR.
    const nextHr =
      event.heartRateBpm !== undefined && state.hrm.status !== 'connected'
        ? Math.round(event.heartRateBpm)
        : prev.heartRateBpm;

    const nextResistance =
      event.resistanceLevel !== undefined
        ? event.resistanceLevel
        : prev.resistanceLevel;
    const nextTrainerTarget =
      event.trainerTargetWatts !== undefined
        ? event.trainerTargetWatts
        : prev.trainerTargetWatts;

    const merged: TelemetrySnapshot = {
      timestampMs: event.timestampMs,
      powerWatts: nextPower,
      power3sWatts: nextPower3s,
      cadenceRpm: nextCadence,
      speedKmh: nextSpeed,
      heartRateBpm: nextHr,
      resistanceLevel: nextResistance,
      trainerTargetWatts: nextTrainerTarget,
      source: event.source,
    };

    let nextHistory = state.telemetryHistory;
    if (
      nextHistory.length === 0 ||
      event.timestampMs - lastHistoryTimestampMs >= 900 ||
      event.timestampMs < lastHistoryTimestampMs
    ) {
      lastHistoryTimestampMs = event.timestampMs;
      nextHistory =
        nextHistory.length >= MAX_TELEMETRY_HISTORY
          ? [...nextHistory.slice(nextHistory.length - MAX_TELEMETRY_HISTORY + 1), merged]
          : [...nextHistory, merged];
    }

    state = {
      ...state,
      telemetry: merged,
      telemetryHistory: nextHistory,
      trainer: {
        ...state.trainer,
        lastSeenMs: event.timestampMs,
      },
    };
    emit();
  }

  function handleHeartRate(reading: HeartRateReading): void {
    const merged: TelemetrySnapshot = {
      ...state.telemetry,
      timestampMs: Math.max(state.telemetry.timestampMs, reading.timestampMs),
      heartRateBpm: Math.round(reading.bpm),
    };
    state = {
      ...state,
      telemetry: merged,
      hrm: {
        ...state.hrm,
        lastSeenMs: reading.timestampMs,
      },
    };
    emit();
  }

  function resolveBindingAction(event: ShifterButtonEvent): ShifterAction {
    const keyNorm = normalizeButtonKey(event.buttonKey);
    const match = state.shifterBindings.find(
      (b) =>
        normalizeButtonKey(b.rawBitmaskOrKey) === keyNorm &&
        b.gesture === event.gesture,
    );
    if (match) return match.action;
    return event.action;
  }

  function handleShifterButtonEvent(event: ShifterButtonEvent): void {
    // 1. Interactive "Press to Bind" Learn Mode
    if (state.learnTargetAction !== null) {
      const learnedAction = state.learnTargetAction;
      const newBinding: ShifterBinding = {
        rawBitmaskOrKey: event.buttonKey,
        label: event.buttonLabel,
        gesture: event.gesture,
        action: learnedAction,
      };
      const keyNorm = normalizeButtonKey(newBinding.rawBitmaskOrKey);
      const filtered = state.shifterBindings.filter(
        (b) =>
          !(
            normalizeButtonKey(b.rawBitmaskOrKey) === keyNorm &&
            b.gesture === newBinding.gesture
          ),
      );
      const updatedBindings = [...filtered, newBinding];

      state = {
        ...state,
        shifterPreset: 'custom',
        shifterBindings: updatedBindings,
        learnTargetAction: null,
        lastShifterEvent: { ...event, action: learnedAction },
      };

      transports.shifter.cancelLearnAction();
      transports.shifter.setPreset('custom');
      transports.shifter.setBindings(cloneBindings(updatedBindings));
      writeJsonStorage(storage, STORAGE_KEYS.shifterPreset, 'custom');
      writeJsonStorage(storage, STORAGE_KEYS.shifterBindings, updatedBindings);
      emit();
      return;
    }

    // 2. Normal Shifter Action Dispatch
    const action = resolveBindingAction(event);
    state = {
      ...state,
      lastShifterEvent: { ...event, action },
    };

    switch (action) {
      case 'SHIFT_UP':
        if (state.mode === 'ERG') {
          controller.adjustTargetWatts(state.riderConfig.ergStepWatts);
        } else if (state.mode === 'SIM_GRADE') {
          controller.adjustGradePct(state.riderConfig.gradeStepPct);
        } else if (state.mode === 'RESISTANCE') {
          controller.setResistancePct(state.resistancePct + 5);
        } else {
          controller.shiftUp();
        }
        break;
      case 'SHIFT_DOWN':
        if (state.mode === 'ERG') {
          controller.adjustTargetWatts(-state.riderConfig.ergStepWatts);
        } else if (state.mode === 'SIM_GRADE') {
          controller.adjustGradePct(-state.riderConfig.gradeStepPct);
        } else if (state.mode === 'RESISTANCE') {
          controller.setResistancePct(state.resistancePct - 5);
        } else {
          controller.shiftDown();
        }
        break;
      case 'TOGGLE_ERG':
        controller.toggleErgMode();
        break;
      case 'ERG_UP':
        controller.adjustTargetWatts(state.riderConfig.ergStepWatts);
        break;
      case 'ERG_DOWN':
        controller.adjustTargetWatts(-state.riderConfig.ergStepWatts);
        break;
      case 'GRADE_UP':
        controller.adjustGradePct(state.riderConfig.gradeStepPct);
        break;
      case 'GRADE_DOWN':
        controller.adjustGradePct(-state.riderConfig.gradeStepPct);
        break;
      case 'WORKOUT_SKIP':
        controller.nextWorkoutStep();
        break;
      case 'NONE':
        emit();
        break;
    }
  }

  function applyWorkoutStep(stepIndex: number, stepElapsedSec: number): void {
    const workout = state.workoutState.workout;
    if (!workout || stepIndex < 0 || stepIndex >= workout.steps.length) {
      return;
    }

    const step = workout.steps[stepIndex];
    const stepTarget = computeStepTargetWatts(
      step,
      stepElapsedSec,
      state.riderConfig.ftpWatts,
      state.workoutState.biasPct,
    );

    const nextWorkoutState: WorkoutState = {
      ...state.workoutState,
      currentStepIndex: stepIndex,
      stepElapsedSec,
      targetWatts: stepTarget,
    };

    if (step.forceFreeRide || step.type === 'freeride') {
      spiralGuard.reset();
      state = {
        ...state,
        mode: 'VIRTUAL_SHIFT',
        spiralGuardActive: false,
        workoutState: nextWorkoutState,
      };
      dispatchVirtualShiftCommands({ includeSimulation: true, force: true });
      return;
    }

    if (!nextWorkoutState.ergPausedByShifter && stepTarget !== null) {
      const clampedTarget = clampWatts(stepTarget);
      state = {
        ...state,
        mode: 'ERG',
        targetWatts: clampedTarget,
        workoutState: nextWorkoutState,
      };
      dispatchActiveModeToTrainer(true);
      return;
    }

    state = {
      ...state,
      workoutState: nextWorkoutState,
    };
  }

  function runTick(): void {
    if (destroyed) return;
    let dirty = false;

    // 1. Structured workout progression
    const ws = state.workoutState;
    if (ws.status === 'running' && ws.workout && ws.workout.steps.length > 0) {
      const currentStep = ws.workout.steps[ws.currentStepIndex];
      if (currentStep) {
        const nextStepElapsed = ws.stepElapsedSec + 1;
        const nextTotalElapsed = ws.totalElapsedSec + 1;

        if (nextStepElapsed >= currentStep.durationSec) {
          const nextIdx = ws.currentStepIndex + 1;
          if (nextIdx >= ws.workout.steps.length) {
            state = {
              ...state,
              workoutState: {
                ...ws,
                status: 'completed',
                stepElapsedSec: currentStep.durationSec,
                totalElapsedSec: ws.workout.totalDurationSec,
                targetWatts: null,
              },
            };
            dirty = true;
          } else {
            state = {
              ...state,
              workoutState: {
                ...ws,
                totalElapsedSec: nextTotalElapsed,
              },
            };
            applyWorkoutStep(nextIdx, 0);
            dirty = true;
          }
        } else {
          const stepTarget = computeStepTargetWatts(
            currentStep,
            nextStepElapsed,
            state.riderConfig.ftpWatts,
            ws.biasPct,
          );
          const prevStepTarget =
            ws.targetWatts !== null ? clampWatts(ws.targetWatts) : null;
          const nextStepTarget =
            stepTarget !== null ? clampWatts(stepTarget) : null;
          const stepTargetChanged =
            nextStepTarget !== null &&
            !currentStep.forceFreeRide &&
            !ws.ergPausedByShifter &&
            state.mode === 'ERG' &&
            nextStepTarget !== prevStepTarget;

          const nextErgWatts = stepTargetChanged
            ? prevStepTarget !== null
              ? clampWatts(state.targetWatts + (nextStepTarget - prevStepTarget))
              : nextStepTarget
            : state.targetWatts;

          state = {
            ...state,
            targetWatts: nextErgWatts,
            workoutState: {
              ...ws,
              stepElapsedSec: nextStepElapsed,
              totalElapsedSec: nextTotalElapsed,
              targetWatts: stepTarget,
            },
          };

          if (stepTargetChanged) {
            dispatchActiveModeToTrainer(true);
          }
          dirty = true;
        }
      }
    }

    // 2. ERG Spiral-of-Death guard evaluation
    if (state.mode === 'ERG') {
      const prevGuardActive = state.spiralGuardActive;
      const guardOut = spiralGuard.evaluate({
        enabled: state.riderConfig.spiralOfDeathGuard,
        inErgMode: true,
        cadenceRpm: state.telemetry.cadenceRpm,
        requestedTargetWatts: state.targetWatts,
        nowMs: now(),
      });
      if (guardOut.active !== prevGuardActive) {
        state = { ...state, spiralGuardActive: guardOut.active };
        dirty = true;
      }
      if (
        isTrainerConnected() &&
        (guardOut.active !== prevGuardActive ||
          (lastDispatchedErgWatts !== null &&
            guardOut.effectiveTargetWatts !== lastDispatchedErgWatts))
      ) {
        sendErgWattsToTrainer(guardOut.effectiveTargetWatts);
      }
    } else if (state.spiralGuardActive) {
      spiralGuard.reset();
      state = { ...state, spiralGuardActive: false };
      dirty = true;
    }

    // 3. Continuous cadence-driven updates for FTMS fallback shift engines
    if (
      state.mode === 'VIRTUAL_SHIFT' &&
      isTrainerConnected() &&
      (state.activeShiftEngine === 'FTMS_ERG_CURVE' ||
        state.activeShiftEngine === 'FTMS_SIM')
    ) {
      dispatchVirtualShiftCommands({ includeSimulation: true, force: false });
    }

    // 4. 1 Hz Ride Recording
    if (state.isRecording) {
      rideRecorder.recordSample({
        timestampMs: now(),
        powerWatts: state.telemetry.powerWatts,
        cadenceRpm: state.telemetry.cadenceRpm,
        speedKmh: state.telemetry.speedKmh,
        heartRateBpm: state.telemetry.heartRateBpm,
        gradePct: state.gradePct,
        virtualGear: state.gear.gearIndex,
        mode: state.mode,
        dtSec: 1,
      });
      state = {
        ...state,
        rideMetrics: rideRecorder.getMetrics(state.riderConfig.ftpWatts),
      };
      dirty = true;
    }

    if (dirty) {
      emit();
    }
  }

  function bindTransports(bundle: TransportBundle): void {
    for (const unsub of transportUnsubs) {
      unsub();
    }
    transportUnsubs = [];
    transports = bundle;

    lastDispatchedErgWatts = null;
    lastDispatchedSimGrade = null;
    lastDispatchedCurveWatts = null;

    // Push persisted shifter preset & bindings onto the transport immediately
    transports.shifter.setPreset(state.shifterPreset);
    transports.shifter.setBindings(cloneBindings(state.shifterBindings));

    transportUnsubs.push(
      transports.trainer.onTelemetry(handleTrainerTelemetry),
      transports.trainer.onPacket(appendPacket),
      transports.trainer.onStatusChange((summary) => {
        const wasConnected = state.trainer.status === 'connected';
        const nextActiveEngine = resolveActiveShiftEngine(
          state.shiftEnginePreference,
          transports.trainer.hasNativeZvs(),
        );
        state = {
          ...state,
          trainer: summary,
          activeShiftEngine: nextActiveEngine,
        };
        if (summary.status === 'connected') {
          acquireWakeLock();
          if (!wasConnected) {
            dispatchActiveModeToTrainer(true);
          }
        } else if (summary.status === 'disconnected') {
          spiralGuard.reset();
          state = { ...state, spiralGuardActive: false };
          maybeReleaseWakeLock();
        }
        emit();
      }),
      transports.shifter.onButtonEvent(handleShifterButtonEvent),
      transports.shifter.onPacket(appendPacket),
      transports.shifter.onStatusChange((summary) => {
        state = { ...state, shifter: summary };
        emit();
      }),
      transports.shifter.onLockoutWarning((warning) => {
        state = { ...state, lockoutWarning: warning };
        emit();
      }),
      transports.hrm.onHeartRate(handleHeartRate),
      transports.hrm.onStatusChange((summary) => {
        state = { ...state, hrm: summary };
        emit();
      }),
    );

    if (typeof transports.hrm.onPacket === 'function') {
      transportUnsubs.push(transports.hrm.onPacket(appendPacket));
    }

    state = {
      ...state,
      trainer: transports.trainer.getDeviceSummary(),
      shifter: transports.shifter.getDeviceSummary(),
      hrm: transports.hrm.getDeviceSummary(),
      activeShiftEngine: resolveActiveShiftEngine(
        state.shiftEnginePreference,
        transports.trainer.hasNativeZvs(),
      ),
    };
  }

  async function disconnectCurrentTransports(): Promise<void> {
    await Promise.allSettled([
      transports.trainer.disconnect(),
      transports.shifter.disconnect(),
      transports.hrm.disconnect(),
    ]);
  }

  const controller: ITrainerController = {
    getState(): AppState {
      return state;
    },

    subscribe(listener: (nextState: AppState) => void): Unsubscribe {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    async setTransportMode(mode: TransportMode): Promise<void> {
      const modeChanged = mode !== state.transportMode;
      if (modeChanged) {
        await disconnectCurrentTransports();
        const nextBundle =
          mode === 'simulator'
            ? deps.createSimulatorTransports()
            : deps.createBleTransports();
        state = {
          ...state,
          transportMode: mode,
          lockoutWarning: null,
          learnTargetAction: null,
          spiralGuardActive: false,
        };
        spiralGuard.reset();
        bindTransports(nextBundle);
        emit();
      }

      // Auto-connect simulator transports for instant 1-click demo & testing
      if (mode === 'simulator') {
        await Promise.all([
          controller.connectTrainer(),
          controller.connectShifter(),
          controller.connectHrm(),
        ]);
      }
    },

    async connectTrainer(options?: BleConnectOptions): Promise<void> {
      try {
        await transports.trainer.connect(options);
      } finally {
        const wasAlreadyConnected = state.trainer.status === 'connected';
        const summary = transports.trainer.getDeviceSummary();
        state = {
          ...state,
          trainer: summary,
          activeShiftEngine: resolveActiveShiftEngine(
            state.shiftEnginePreference,
            transports.trainer.hasNativeZvs(),
          ),
        };
        if (summary.status === 'connected' && !wasAlreadyConnected) {
          acquireWakeLock();
          dispatchActiveModeToTrainer(true);
        }
        emit();
      }
    },

    async disconnectTrainer(): Promise<void> {
      await transports.trainer.disconnect();
      spiralGuard.reset();
      state = {
        ...state,
        trainer: transports.trainer.getDeviceSummary(),
        spiralGuardActive: false,
      };
      maybeReleaseWakeLock();
      emit();
    },

    async connectShifter(options?: BleConnectOptions): Promise<void> {
      try {
        await transports.shifter.connect(options);
      } finally {
        transports.shifter.setPreset(state.shifterPreset);
        transports.shifter.setBindings(cloneBindings(state.shifterBindings));
        state = {
          ...state,
          shifter: transports.shifter.getDeviceSummary(),
        };
        emit();
      }
    },

    async disconnectShifter(): Promise<void> {
      await transports.shifter.disconnect();
      state = {
        ...state,
        shifter: transports.shifter.getDeviceSummary(),
        lockoutWarning: null,
      };
      emit();
    },

    async connectHrm(options?: BleConnectOptions): Promise<void> {
      try {
        await transports.hrm.connect(options);
      } finally {
        state = {
          ...state,
          hrm: transports.hrm.getDeviceSummary(),
        };
        emit();
      }
    },

    async disconnectHrm(): Promise<void> {
      await transports.hrm.disconnect();
      state = {
        ...state,
        hrm: transports.hrm.getDeviceSummary(),
      };
      emit();
    },

    setMode(mode: ControlMode): void {
      if (mode !== 'ERG') {
        spiralGuard.reset();
      }
      const nextWorkoutState =
        mode === 'ERG' && state.workoutState.ergPausedByShifter
          ? { ...state.workoutState, ergPausedByShifter: false }
          : state.workoutState;

      state = {
        ...state,
        mode,
        spiralGuardActive: mode === 'ERG' ? state.spiralGuardActive : false,
        workoutState: nextWorkoutState,
      };
      dispatchActiveModeToTrainer(true);
      emit();
    },

    toggleErgMode(): void {
      if (state.mode === 'ERG') {
        spiralGuard.reset();
        let nextGear = state.gear;

        if (state.riderConfig.bumplessGearMatch) {
          const refPower =
            state.telemetry.power3sWatts > 0
              ? state.telemetry.power3sWatts
              : state.telemetry.powerWatts > 0
                ? state.telemetry.powerWatts
                : state.targetWatts;
          const matchedIndex = findBumplessGear({
            currentPowerWatts: refPower,
            cadenceRpm: state.telemetry.cadenceRpm,
            gradePct: state.gradePct,
            riderConfig: state.riderConfig,
          });
          nextGear = getGearState(
            state.riderConfig.drivetrainProfileId,
            matchedIndex,
          );
        }

        const nextWorkoutState =
          state.workoutState.status === 'running'
            ? { ...state.workoutState, ergPausedByShifter: true }
            : state.workoutState;

        state = {
          ...state,
          mode: 'VIRTUAL_SHIFT',
          gear: nextGear,
          spiralGuardActive: false,
          workoutState: nextWorkoutState,
        };
        dispatchVirtualShiftCommands({ includeSimulation: true, force: true });
        emit();
        return;
      }

      // Transitioning from VIRTUAL_SHIFT / SIM_GRADE / RESISTANCE -> ERG
      let nextTarget = state.targetWatts;
      const ws = state.workoutState;

      if (ws.status === 'running' && ws.targetWatts !== null) {
        nextTarget = clampWatts(ws.targetWatts);
      } else if (state.riderConfig.ergResumePolicy === 'lock_current_power') {
        const liveWatts =
          state.telemetry.power3sWatts > 0
            ? state.telemetry.power3sWatts
            : state.telemetry.powerWatts;
        if (liveWatts > 0) {
          nextTarget = clampWatts(Math.round(liveWatts / 5) * 5);
        }
      }

      state = {
        ...state,
        mode: 'ERG',
        targetWatts: nextTarget,
        workoutState: {
          ...ws,
          ergPausedByShifter: false,
        },
      };
      dispatchActiveModeToTrainer(true);
      emit();
    },

    setTargetWatts(watts: number): void {
      const next = clampWatts(watts);
      state = { ...state, targetWatts: next };
      if (state.mode === 'ERG') {
        dispatchActiveModeToTrainer(true);
      }
      emit();
    },

    adjustTargetWatts(deltaWatts: number): void {
      controller.setTargetWatts(state.targetWatts + deltaWatts);
    },

    setGradePct(gradePct: number): void {
      const next = clampGrade(gradePct);
      state = { ...state, gradePct: next };
      if (state.mode === 'SIM_GRADE' || state.mode === 'VIRTUAL_SHIFT') {
        dispatchActiveModeToTrainer(true);
      }
      emit();
    },

    adjustGradePct(deltaPct: number): void {
      controller.setGradePct(state.gradePct + deltaPct);
    },

    setResistancePct(pct: number): void {
      const next = clampResistance(pct);
      state = { ...state, resistancePct: next };
      if (state.mode === 'RESISTANCE') {
        dispatchActiveModeToTrainer(true);
      }
      emit();
    },

    shiftUp(): void {
      controller.setGear(state.gear.gearIndex + 1);
    },

    shiftDown(): void {
      controller.setGear(state.gear.gearIndex - 1);
    },

    setGear(gearIndex: number): void {
      const nextGear = getGearState(state.riderConfig.drivetrainProfileId, gearIndex);
      state = { ...state, gear: nextGear };
      if (state.mode === 'VIRTUAL_SHIFT') {
        dispatchVirtualShiftCommands({ includeSimulation: false, force: true });
      }
      emit();
    },

    setShiftEngine(engine: ShiftEngine): void {
      const active = resolveActiveShiftEngine(
        engine,
        transports.trainer.hasNativeZvs(),
      );
      lastDispatchedSimGrade = null;
      lastDispatchedCurveWatts = null;
      state = {
        ...state,
        shiftEnginePreference: engine,
        activeShiftEngine: active,
      };
      writeJsonStorage(storage, STORAGE_KEYS.shiftEnginePreference, engine);
      dispatchActiveModeToTrainer(true);
      emit();
    },

    updateRiderConfig(patch: Partial<RiderConfig>): void {
      const prevConfig = state.riderConfig;
      const nextConfig: RiderConfig = {
        ...prevConfig,
        ...patch,
        ftpWatts:
          patch.ftpWatts !== undefined
            ? Math.max(50, Math.min(600, Math.round(patch.ftpWatts)))
            : prevConfig.ftpWatts,
        riderWeightKg:
          patch.riderWeightKg !== undefined
            ? Math.max(30, Math.min(180, patch.riderWeightKg))
            : prevConfig.riderWeightKg,
        bikeWeightKg:
          patch.bikeWeightKg !== undefined
            ? Math.max(4, Math.min(30, patch.bikeWeightKg))
            : prevConfig.bikeWeightKg,
        wheelCircumferenceMm:
          patch.wheelCircumferenceMm !== undefined
            ? Math.max(1500, Math.min(2500, Math.round(patch.wheelCircumferenceMm)))
            : prevConfig.wheelCircumferenceMm,
        drivetrainProfileId: isValidDrivetrainProfileId(patch.drivetrainProfileId)
          ? patch.drivetrainProfileId
          : prevConfig.drivetrainProfileId,
      };

      let nextGear = state.gear;
      if (nextConfig.drivetrainProfileId !== prevConfig.drivetrainProfileId) {
        const mappedIndex = findClosestGearByRatio(
          nextConfig.drivetrainProfileId,
          state.gear.ratio,
        );
        nextGear = getGearState(nextConfig.drivetrainProfileId, mappedIndex);
      }

      if (!nextConfig.spiralOfDeathGuard) {
        spiralGuard.reset();
      }

      // Recompute active workout step wattage if FTP changed
      let nextWorkoutState = state.workoutState;
      let nextTargetWatts = state.targetWatts;
      if (
        patch.ftpWatts !== undefined &&
        nextWorkoutState.workout &&
        nextWorkoutState.status === 'running'
      ) {
        const step = nextWorkoutState.workout.steps[nextWorkoutState.currentStepIndex];
        if (step) {
          const recomputed = computeStepTargetWatts(
            step,
            nextWorkoutState.stepElapsedSec,
            nextConfig.ftpWatts,
            nextWorkoutState.biasPct,
          );
          nextWorkoutState = { ...nextWorkoutState, targetWatts: recomputed };
          if (
            recomputed !== null &&
            !nextWorkoutState.ergPausedByShifter &&
            state.mode === 'ERG'
          ) {
            nextTargetWatts = clampWatts(recomputed);
          }
        }
      }

      state = {
        ...state,
        riderConfig: nextConfig,
        gear: nextGear,
        targetWatts: nextTargetWatts,
        workoutState: nextWorkoutState,
        spiralGuardActive: nextConfig.spiralOfDeathGuard
          ? state.spiralGuardActive
          : false,
        rideMetrics: rideRecorder.getMetrics(nextConfig.ftpWatts),
      };

      writeJsonStorage(storage, STORAGE_KEYS.riderConfig, nextConfig);
      dispatchActiveModeToTrainer(true);
      emit();
    },

    setShifterPreset(preset: ShifterPresetId): void {
      const nextBindings =
        preset === 'custom'
          ? state.shifterBindings
          : cloneBindings(shifterPresets[preset]);

      state = {
        ...state,
        shifterPreset: preset,
        shifterBindings: nextBindings,
        lockoutWarning:
          preset !== 'click_v2_dual' ? null : state.lockoutWarning,
      };

      transports.shifter.setPreset(preset);
      transports.shifter.setBindings(cloneBindings(nextBindings));
      writeJsonStorage(storage, STORAGE_KEYS.shifterPreset, preset);
      writeJsonStorage(storage, STORAGE_KEYS.shifterBindings, nextBindings);
      emit();
    },

    setShifterBinding(binding: ShifterBinding): void {
      const keyNorm = normalizeButtonKey(binding.rawBitmaskOrKey);
      const filtered = state.shifterBindings.filter(
        (b) =>
          !(
            normalizeButtonKey(b.rawBitmaskOrKey) === keyNorm &&
            b.gesture === binding.gesture
          ),
      );
      const nextBindings = [...filtered, { ...binding }];

      state = {
        ...state,
        shifterPreset: 'custom',
        shifterBindings: nextBindings,
      };
      transports.shifter.setPreset('custom');
      transports.shifter.setBindings(cloneBindings(nextBindings));
      writeJsonStorage(storage, STORAGE_KEYS.shifterPreset, 'custom');
      writeJsonStorage(storage, STORAGE_KEYS.shifterBindings, nextBindings);
      emit();
    },

    startLearnShifterAction(action: ShifterAction): void {
      state = { ...state, learnTargetAction: action };
      transports.shifter.startLearnAction(action);
      emit();
    },

    cancelLearnShifterAction(): void {
      state = { ...state, learnTargetAction: null };
      transports.shifter.cancelLearnAction();
      emit();
    },

    triggerVirtualButton(buttonKey: string, gesture: ShifterGesture = 'press'): void {
      transports.shifter.simulateButton(buttonKey, gesture);
    },

    loadWorkout(workout: WorkoutDefinition): void {
      const firstStep = workout.steps[0];
      const initialTarget = firstStep
        ? computeStepTargetWatts(
            firstStep,
            0,
            state.riderConfig.ftpWatts,
            100,
          )
        : null;

      state = {
        ...state,
        workoutState: {
          workout,
          status: 'idle',
          currentStepIndex: 0,
          stepElapsedSec: 0,
          totalElapsedSec: 0,
          biasPct: 100,
          ergPausedByShifter: false,
          targetWatts: initialTarget,
        },
      };
      emit();
    },

    importWorkoutFile(filename: string, content: string): WorkoutDefinition {
      const workout = parseWorkoutFile(
        filename,
        content,
        state.riderConfig.ftpWatts,
      );
      controller.loadWorkout(workout);
      return workout;
    },

    startWorkout(): void {
      const workout = state.workoutState.workout;
      if (!workout || workout.steps.length === 0) return;

      state = {
        ...state,
        workoutState: {
          ...state.workoutState,
          status: 'running',
          currentStepIndex: 0,
          stepElapsedSec: 0,
          totalElapsedSec: 0,
          ergPausedByShifter: false,
        },
      };
      applyWorkoutStep(0, 0);
      emit();
    },

    pauseWorkout(): void {
      if (state.workoutState.status !== 'running') return;
      state = {
        ...state,
        workoutState: {
          ...state.workoutState,
          status: 'paused',
        },
      };
      emit();
    },

    resumeWorkout(): void {
      if (state.workoutState.status !== 'paused') return;
      state = {
        ...state,
        workoutState: {
          ...state.workoutState,
          status: 'running',
        },
      };
      applyWorkoutStep(
        state.workoutState.currentStepIndex,
        state.workoutState.stepElapsedSec,
      );
      emit();
    },

    stopWorkout(): void {
      const workout = state.workoutState.workout;
      state = {
        ...state,
        workoutState: {
          workout,
          status: 'idle',
          currentStepIndex: 0,
          stepElapsedSec: 0,
          totalElapsedSec: 0,
          biasPct: state.workoutState.biasPct,
          ergPausedByShifter: false,
          targetWatts: null,
        },
      };
      emit();
    },

    nextWorkoutStep(): void {
      const ws = state.workoutState;
      const workout = ws.workout;
      if (!workout || workout.steps.length === 0 || ws.status === 'idle') return;

      const nextIdx = ws.currentStepIndex + 1;
      if (nextIdx >= workout.steps.length) {
        state = {
          ...state,
          workoutState: {
            ...ws,
            status: 'completed',
            currentStepIndex: workout.steps.length - 1,
            stepElapsedSec: workout.steps[workout.steps.length - 1].durationSec,
            totalElapsedSec: workout.totalDurationSec,
            targetWatts: null,
          },
        };
        emit();
        return;
      }

      state = {
        ...state,
        workoutState: {
          ...ws,
          totalElapsedSec: sumElapsedBeforeStep(workout, nextIdx),
        },
      };
      applyWorkoutStep(nextIdx, 0);
      emit();
    },

    prevWorkoutStep(): void {
      const ws = state.workoutState;
      const workout = ws.workout;
      if (!workout || workout.steps.length === 0 || ws.status === 'idle') return;

      const targetIdx =
        ws.stepElapsedSec > 3
          ? ws.currentStepIndex
          : Math.max(0, ws.currentStepIndex - 1);

      state = {
        ...state,
        workoutState: {
          ...ws,
          status: ws.status === 'completed' ? 'running' : ws.status,
          totalElapsedSec: sumElapsedBeforeStep(workout, targetIdx),
        },
      };
      applyWorkoutStep(targetIdx, 0);
      emit();
    },

    adjustWorkoutBias(deltaPct: number): void {
      const ws = state.workoutState;
      const nextBias = Math.max(50, Math.min(150, Math.round(ws.biasPct + deltaPct)));
      let nextTarget = ws.targetWatts;
      let nextErgTarget = state.targetWatts;

      if (ws.workout) {
        const step = ws.workout.steps[ws.currentStepIndex];
        if (step) {
          nextTarget = computeStepTargetWatts(
            step,
            ws.stepElapsedSec,
            state.riderConfig.ftpWatts,
            nextBias,
          );
          if (
            ws.status === 'running' &&
            !ws.ergPausedByShifter &&
            state.mode === 'ERG' &&
            nextTarget !== null
          ) {
            nextErgTarget = clampWatts(nextTarget);
          }
        }
      }

      state = {
        ...state,
        targetWatts: nextErgTarget,
        workoutState: {
          ...ws,
          biasPct: nextBias,
          targetWatts: nextTarget,
        },
      };

      if (
        ws.status === 'running' &&
        !ws.ergPausedByShifter &&
        state.mode === 'ERG'
      ) {
        dispatchActiveModeToTrainer(true);
      }
      emit();
    },

    startRecording(): void {
      if (state.isRecording) return;
      state = { ...state, isRecording: true };
      acquireWakeLock();
      emit();
    },

    pauseRecording(): void {
      if (!state.isRecording) return;
      state = { ...state, isRecording: false };
      maybeReleaseWakeLock();
      emit();
    },

    finishAndExport(format: ExportFormat = 'fit'): ExportedRideFile {
      if (state.isRecording) {
        state = { ...state, isRecording: false };
        maybeReleaseWakeLock();
      }
      const samples = rideRecorder.getSamples();
      const metrics = rideRecorder.getMetrics(state.riderConfig.ftpWatts);
      state = { ...state, rideMetrics: metrics };
      emit();

      return exportRideFile(format, samples, metrics, {
        startTimeMs: rideRecorder.getStartTimeMs() ?? now(),
        workoutName: state.workoutState.workout?.name,
      });
    },

    resetRide(): void {
      rideRecorder.reset();
      state = {
        ...state,
        isRecording: false,
        rideMetrics: createEmptyRideMetrics(),
      };
      maybeReleaseWakeLock();
      emit();
    },

    clearRawPackets(): void {
      if (state.rawPackets.length === 0) return;
      state = { ...state, rawPackets: [] };
      emit();
    },

    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      globalThis.clearInterval(tickTimer);
      for (const unsub of transportUnsubs) {
        unsub();
      }
      transportUnsubs = [];
      releaseWakeLock();
      void disconnectCurrentTransports();
      listeners.clear();
    },
  };

  bindTransports(transports);
  const tickTimer = globalThis.setInterval(runTick, tickIntervalMs);

  return controller;
}
