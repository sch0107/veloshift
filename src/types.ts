/**
 * VeloShift — Shared TypeScript Contract
 *
 * Single source of truth consumed concurrently by:
 *   - src/ble/    (Web Bluetooth + Simulator transports & protocol codecs)
 *   - src/engine/ (Virtual shifting physics, controller, workouts, recorder, FIT/TCX export)
 *   - src/ui/     (React cockpit, workouts, Garmin guide, settings, raw BLE inspector)
 *
 * Hardware & protocol reference: docs/ble-protocol-spec.md & docs/garmin-edge-guide.md
 */

// ---------------------------------------------------------------------------
// Core Enums & Unions
// ---------------------------------------------------------------------------

/** Supported UI language locales. */
export type Language = 'zh-CN' | 'en';

/** Active trainer control mode. */
export type ControlMode = 'ERG' | 'VIRTUAL_SHIFT' | 'SIM_GRADE' | 'RESISTANCE';

/** User preference for Virtual Shifting transport engine. */
export type ShiftEngine = 'AUTO' | 'NATIVE_ZVS' | 'FTMS_SIM' | 'FTMS_ERG_CURVE';

/** Concrete Virtual Shifting engine currently driving the trainer. */
export type ActiveShiftEngine = 'NATIVE_ZVS' | 'FTMS_SIM' | 'FTMS_ERG_CURVE';

/** BLE / simulator device connection lifecycle status. */
export type ConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error';

/** Whether the controller drives real Web Bluetooth hardware or the built-in physics simulator. */
export type TransportMode = 'ble' | 'simulator';

/** Origin characteristic/source of a telemetry sample. */
export type TelemetrySource = 'ftms' | 'cps' | 'zvs' | 'hrm' | 'merged' | 'simulator';

/** Built-in Zwift Click / Ride button mapping presets. */
export type ShifterPresetId =
  | 'click_v2_right_only'
  | 'click_v2_dual'
  | 'click_v1'
  | 'zwift_ride'
  | 'custom';

/** High-level actions triggerable from Zwift Click / Ride buttons or virtual shifter controls. */
export type ShifterAction =
  | 'SHIFT_UP'
  | 'SHIFT_DOWN'
  | 'TOGGLE_ERG'
  | 'ERG_UP'
  | 'ERG_DOWN'
  | 'GRADE_UP'
  | 'GRADE_DOWN'
  | 'WORKOUT_SKIP'
  | 'NONE';

/** Physical button gesture classification. */
export type ShifterGesture = 'press' | 'long_press' | 'chord';

/** Detected shifter BLE notification protocol family. */
export type ShifterProtocol = 'click_v1' | 'click_v2_ride' | 'simulator';

/** Role of a peripheral in the Raw BLE Packet Inspector. */
export type BleDeviceRole = 'trainer' | 'shifter' | 'hrm';

/** Direction of a logged BLE packet. */
export type PacketDirection = 'rx' | 'tx';

/** Selectable virtual drivetrain gear tables. */
export type DrivetrainProfileId =
  | 'zwift_24'
  | 'road_52_36'
  | 'climbing_50_34'
  | 'gravel_1x12';

/** Structured workout segment kind. */
export type WorkoutStepType =
  | 'warmup'
  | 'steady'
  | 'interval'
  | 'recovery'
  | 'cooldown'
  | 'freeride';

/** Structured workout playback state. */
export type WorkoutStatus = 'idle' | 'running' | 'paused' | 'completed';

/** Supported ride recording export formats. */
export type ExportFormat = 'fit' | 'tcx' | 'csv' | 'json';

/** Policy applied when transitioning from Virtual Shift / Free Ride into ERG mode. */
export type ErgResumePolicy = 'resume_target' | 'lock_current_power';

/** Generic subscription teardown handle. */
export type Unsubscribe = () => void;

// ---------------------------------------------------------------------------
// Device & Telemetry Models
// ---------------------------------------------------------------------------

/** Summary status for Trainer, Shifter, or Heart Rate Monitor. */
export interface DeviceSummary {
  id: string;
  name: string;
  status: ConnectionStatus;
  /** Battery percentage (0..100) when exposed via Battery Service 0x180F. */
  batteryLevel?: number;
  /** Firmware revision string (0x2A26). */
  firmware?: string;
  /** Manufacturer name string (0x2A29). */
  manufacturer?: string;
  /** Detected active protocol description (e.g. 'FTMS + Native ZVS', 'Click v2 (Right-Only)'). */
  protocol?: string;
  /** Epoch milliseconds when last telemetry/keepalive packet was received. */
  lastSeenMs?: number;
  /** Non-fatal device warning (e.g. battery low or reconnect notice). */
  warning?: string;
}

/** Complete merged real-time telemetry snapshot displayed in the Cockpit HUD. */
export interface TelemetrySnapshot {
  timestampMs: number;
  powerWatts: number;
  power3sWatts: number;
  cadenceRpm: number;
  speedKmh: number;
  /** Heart rate in BPM, or null when no HRM / KICKR Bridge HR is available. */
  heartRateBpm: number | null;
  resistanceLevel: number;
  trainerTargetWatts?: number;
  source: TelemetrySource;
}

/**
 * Partial telemetry packet emitted by ITrainerTransport.onTelemetry.
 * Absent fields must NOT overwrite existing merged state (handles FTMS More Data == 1 split packets).
 */
export interface TrainerTelemetryEvent {
  timestampMs: number;
  powerWatts?: number;
  cadenceRpm?: number;
  speedKmh?: number;
  heartRateBpm?: number;
  resistanceLevel?: number;
  trainerTargetWatts?: number;
  distanceMeters?: number;
  source: TelemetrySource;
}

/** Heart rate notification emitted by IHeartRateTransport.onHeartRate. */
export interface HeartRateReading {
  timestampMs: number;
  bpm: number;
  contactDetected?: boolean;
  rrIntervalsMs?: number[];
}

// ---------------------------------------------------------------------------
// Shifter & BLE Inspector Models
// ---------------------------------------------------------------------------

/** Maps a raw button bitmask/key + gesture to a VeloShift action. */
export interface ShifterBinding {
  /** Hex bitmask string (e.g. '0x1000', '0x0020') or symbolic key (e.g. 'plus', 'minus', 'plus+minus'). */
  rawBitmaskOrKey: string;
  /** Human-readable physical button label (e.g. '+ (Right)', 'B', 'Z', 'A'). */
  label: string;
  gesture: ShifterGesture;
  action: ShifterAction;
}

/** Normalized shifter button event emitted on press, long-press, or chord. */
export interface ShifterButtonEvent {
  timestampMs: number;
  protocol: ShifterProtocol;
  rawHex: string;
  buttonKey: string;
  buttonLabel: string;
  gesture: ShifterGesture;
  action: ShifterAction;
}

/** Raw RX/TX BLE frame captured for the built-in Hex Protocol Inspector. */
export interface RawBlePacket {
  timestampMs: number;
  device: BleDeviceRole;
  direction: PacketDirection;
  characteristic: string;
  hex: string;
  decoded?: string;
}

// ---------------------------------------------------------------------------
// Drivetrain & Rider Configuration
// ---------------------------------------------------------------------------

/** Current virtual gear state. */
export interface GearState {
  /** 1-based gear index in range [1..maxGear]. */
  gearIndex: number;
  maxGear: number;
  /** Virtual gear ratio (e.g. 0.75..5.49; encoded as GearRatioX10000 in ZVS HubCommand). */
  ratio: number;
  virtualChainring?: number;
  virtualCog?: number;
  /** Formatted gear display label (e.g. '12 / 24' or '52×17'). */
  label: string;
  profileId: DrivetrainProfileId;
}

/** Persistent rider, bike, shifting, and safety configuration. */
export interface RiderConfig {
  ftpWatts: number;
  riderWeightKg: number;
  bikeWeightKg: number;
  wheelCircumferenceMm: number;
  ergStepWatts: number;
  gradeStepPct: number;
  bumplessGearMatch: boolean;
  spiralOfDeathGuard: boolean;
  drivetrainProfileId: DrivetrainProfileId;
  /** Optional physical drivetrain ratio (front chainring / 14T Zwift Cog, default ~2.571 for 36/14). */
  physicalGearRatio?: number;
  /** Optional policy when entering ERG mode from Virtual Shift (default 'resume_target'). */
  ergResumePolicy?: ErgResumePolicy;
}

// ---------------------------------------------------------------------------
// Structured Workouts
// ---------------------------------------------------------------------------

/** Single step/segment inside a structured workout. */
export interface WorkoutStep {
  id: string;
  name: string;
  type: WorkoutStepType;
  durationSec: number;
  /** Start target intensity as percentage of FTP (e.g. 55 = 55% FTP, 105 = 105% FTP). */
  startFtpPct: number;
  /** End target intensity as percentage of FTP (equals startFtpPct for steady blocks; ramps linearly otherwise). */
  endFtpPct: number;
  cadenceTargetRpm?: number;
  /** When true, switches step into Virtual Shift / Free Ride instead of ERG. */
  forceFreeRide?: boolean;
}

/** Complete structured workout definition (built-in or imported from .zwo / .erg / .mrc / .json). */
export interface WorkoutDefinition {
  id: string;
  name: string;
  description: string;
  author?: string;
  totalDurationSec: number;
  steps: WorkoutStep[];
}

/** Live execution state of the active workout runner. */
export interface WorkoutState {
  workout: WorkoutDefinition | null;
  status: WorkoutStatus;
  currentStepIndex: number;
  stepElapsedSec: number;
  totalElapsedSec: number;
  /** Intensity bias in percent (default 100, e.g. 95 = 95%, 105 = 105%). */
  biasPct: number;
  /** True when the rider toggled out of ERG via Zwift Click during a workout step. */
  ergPausedByShifter: boolean;
  /** Computed ERG target power in Watts for the current second, or null if idle/freeride. */
  targetWatts: number | null;
}

// ---------------------------------------------------------------------------
// Ride Recording, Metrics & Export
// ---------------------------------------------------------------------------

/** Single 1 Hz recorded sample for ride metrics and .FIT/.TCX/.CSV export. */
export interface RideSample {
  timestampMs: number;
  elapsedSec: number;
  powerWatts: number;
  cadenceRpm: number;
  speedKmh: number;
  heartRateBpm: number | null;
  distanceMeters: number;
  gradePct: number;
  virtualGear: number;
  mode: ControlMode;
}

/** Real-time aggregate ride summary metrics. */
export interface RideMetrics {
  elapsedSec: number;
  movingSec: number;
  distanceMeters: number;
  avgPowerWatts: number;
  maxPowerWatts: number;
  normalizedPowerWatts: number;
  intensityFactor: number;
  tss: number;
  workKj: number;
  avgCadenceRpm: number;
  avgHeartRateBpm: number | null;
  maxHeartRateBpm: number | null;
}

/** Encoded ride file returned by finishAndExport() for download or test verification. */
export interface ExportedRideFile {
  filename: string;
  mimeType: string;
  format: ExportFormat;
  data: Uint8Array;
  sampleCount: number;
  metrics: RideMetrics;
}

// ---------------------------------------------------------------------------
// Immutable Application State Snapshot
// ---------------------------------------------------------------------------

/** Complete immutable state snapshot emitted by ITrainerController to React UI subscribers. */
export interface AppState {
  transportMode: TransportMode;
  trainer: DeviceSummary;
  shifter: DeviceSummary;
  hrm: DeviceSummary;
  telemetry: TelemetrySnapshot;
  telemetryHistory: TelemetrySnapshot[];
  mode: ControlMode;
  shiftEnginePreference: ShiftEngine;
  activeShiftEngine: ActiveShiftEngine;
  targetWatts: number;
  gradePct: number;
  resistancePct: number;
  gear: GearState;
  riderConfig: RiderConfig;
  shifterPreset: ShifterPresetId;
  shifterBindings: ShifterBinding[];
  learnTargetAction: ShifterAction | null;
  lockoutWarning: string | null;
  spiralGuardActive: boolean;
  workoutState: WorkoutState;
  rideMetrics: RideMetrics;
  isRecording: boolean;
  rawPackets: RawBlePacket[];
  lastShifterEvent: ShifterButtonEvent | null;
  webBluetoothSupported: boolean;
}

// ---------------------------------------------------------------------------
// Transport & Controller Interfaces
// ---------------------------------------------------------------------------

/** Optional flags passed to Web Bluetooth connect() calls. */
export interface BleConnectOptions {
  /** Fallback to acceptAllDevices: true when device name/service filters miss a peripheral. */
  acceptAllDevices?: boolean;
}

/** Road simulation parameters for FTMS 0x11 and Native ZVS SimulationParam. */
export interface TrainerSimParameters {
  /** Road grade in percent (e.g. 4.5 for +4.5%, -3.0 for -3.0%). */
  gradePct: number;
  /** Headwind (+)/tailwind (-) speed in m/s (default 0). */
  windSpeedMps?: number;
  /** Rolling resistance coefficient Crr (default 0.0040). */
  crr?: number;
  /** Aerodynamic drag factor Cw / CdA (default 0.51). */
  cw?: number;
}

/**
 * Low-level Smart Trainer transport abstraction implemented by both:
 *   - Web Bluetooth FTMS + Native ZVS (`0xFC82` / `0x1826`) transport
 *   - Local Simulator transport (for offline/desktop testing without BLE hardware)
 */
export interface ITrainerTransport {
  connect(options?: BleConnectOptions): Promise<void>;
  disconnect(): Promise<void>;
  getDeviceSummary(): DeviceSummary;
  /** Returns true when trainer exposes native Zwift Virtual Shifting service (0xFC82 or 00000001-19ca-...). */
  hasNativeZvs(): boolean;
  /** Standard FTMS 0x2AD9 OpCode 0x05 Set Target Power (Watts). */
  setErgPower(watts: number): Promise<void>;
  /** Standard FTMS 0x2AD9 OpCode 0x11 Set Indoor Bike Simulation Parameters. */
  setSimParameters(params: TrainerSimParameters): Promise<void>;
  /** Standard FTMS 0x2AD9 OpCode 0x04 Set Target Resistance Level (0..100%). */
  setResistanceLevel(pct: number): Promise<void>;
  /** Native ZVS 0x04 HubCommand PhysicalParam (GearRatioX10000 + optional bike/rider kg). */
  setZvsGearRatio(
    ratio: number,
    bikeWeightKg?: number,
    riderWeightKg?: number,
  ): Promise<void>;
  /** Native ZVS 0x04 HubCommand SimulationParam (Wind, InclineX100, CWa, Crr). */
  setZvsSimulation(params: TrainerSimParameters): Promise<void>;
  /** Native ZVS 0x04 HubCommand PowerTarget (Watts). */
  setZvsPowerTarget(watts: number): Promise<void>;
  onTelemetry(cb: (telemetry: TrainerTelemetryEvent) => void): Unsubscribe;
  onPacket(cb: (packet: RawBlePacket) => void): Unsubscribe;
  onStatusChange(cb: (summary: DeviceSummary) => void): Unsubscribe;
}

/**
 * Low-level Shifter transport abstraction implemented by both:
 *   - Web Bluetooth Zwift Click v1 (`0x37`), Click v2 / Ride (`0x23`) transport
 *   - Local Simulator shifter transport
 *
 * Learn Mode contract:
 *   When `startLearnAction(action)` is active, the next physical or simulated button
 *   event emits on `onButtonEvent` with the raw `buttonKey` / `buttonLabel` / `gesture`
 *   and `action` set to the learned target action (or controller captures `buttonKey`
 *   while `state.learnTargetAction !== null` and updates bindings via `setBindings`).
 */
export interface IShifterTransport {
  connect(options?: BleConnectOptions): Promise<void>;
  disconnect(): Promise<void>;
  getDeviceSummary(): DeviceSummary;
  setPreset(preset: ShifterPresetId): void;
  setBindings(bindings: ShifterBinding[]): void;
  startLearnAction(action: ShifterAction): void;
  cancelLearnAction(): void;
  simulateButton(buttonKey: string, gesture?: ShifterGesture): void;
  onButtonEvent(cb: (event: ShifterButtonEvent) => void): Unsubscribe;
  onPacket(cb: (packet: RawBlePacket) => void): Unsubscribe;
  onStatusChange(cb: (summary: DeviceSummary) => void): Unsubscribe;
  onLockoutWarning(cb: (warning: string | null) => void): Unsubscribe;
}

/**
 * Low-level Heart Rate Monitor transport abstraction (BLE HRS 0x180D / 0x2A37 or Simulator).
 */
export interface IHeartRateTransport {
  connect(options?: BleConnectOptions): Promise<void>;
  disconnect(): Promise<void>;
  getDeviceSummary(): DeviceSummary;
  onHeartRate(cb: (reading: HeartRateReading) => void): Unsubscribe;
  onStatusChange(cb: (summary: DeviceSummary) => void): Unsubscribe;
  onPacket?(cb: (packet: RawBlePacket) => void): Unsubscribe;
}

/**
 * Top-level application controller owned by src/engine/ and consumed by src/ui/.
 * Emits immutable AppState snapshots to subscribers on every state transition.
 */
export interface ITrainerController {
  getState(): AppState;
  subscribe(listener: (state: AppState) => void): Unsubscribe;

  // Transport & Device Lifecycle
  setTransportMode(mode: TransportMode): Promise<void>;
  connectTrainer(options?: BleConnectOptions): Promise<void>;
  disconnectTrainer(): Promise<void>;
  connectShifter(options?: BleConnectOptions): Promise<void>;
  disconnectShifter(): Promise<void>;
  connectHrm(options?: BleConnectOptions): Promise<void>;
  disconnectHrm(): Promise<void>;

  // Control Modes & Direct Targets
  setMode(mode: ControlMode): void;
  toggleErgMode(): void;
  setTargetWatts(watts: number): void;
  adjustTargetWatts(deltaWatts: number): void;
  setGradePct(gradePct: number): void;
  adjustGradePct(deltaPct: number): void;
  setResistancePct(pct: number): void;

  // Virtual Shifting
  shiftUp(): void;
  shiftDown(): void;
  setGear(gearIndex: number): void;
  setShiftEngine(engine: ShiftEngine): void;

  // Rider & Shifter Configuration
  updateRiderConfig(patch: Partial<RiderConfig>): void;
  setShifterPreset(preset: ShifterPresetId): void;
  setShifterBinding(binding: ShifterBinding): void;
  startLearnShifterAction(action: ShifterAction): void;
  cancelLearnShifterAction(): void;
  triggerVirtualButton(buttonKey: string, gesture?: ShifterGesture): void;

  // Structured Workouts
  loadWorkout(workout: WorkoutDefinition): void;
  importWorkoutFile(filename: string, content: string): WorkoutDefinition;
  startWorkout(): void;
  pauseWorkout(): void;
  resumeWorkout(): void;
  stopWorkout(): void;
  nextWorkoutStep(): void;
  prevWorkoutStep(): void;
  adjustWorkoutBias(deltaPct: number): void;

  // Ride Recording, Export & Diagnostics
  startRecording(): void;
  pauseRecording(): void;
  finishAndExport(format?: ExportFormat): ExportedRideFile;
  resetRide(): void;
  clearRawPackets(): void;
  destroy(): void;
}
