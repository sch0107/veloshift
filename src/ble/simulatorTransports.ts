/**
 * Realistic Offline Physics Simulator Transports implementing:
 *   - `SimulatorTrainerTransport` (`ITrainerTransport`)
 *   - `SimulatorShifterTransport` (`IShifterTransport`)
 *   - `SimulatorHeartRateTransport` (`IHeartRateTransport`)
 *
 * All outgoing trainer control commands are encoded using the REAL `ftms.ts` and `zvs.ts`
 * wire codecs and emitted via `onPacket`, and simulated telemetry / shifter events emit
 * authentic binary `0x2AD2` / `0x23` / `0x37` / `0x2A37` frames so the Raw BLE Inspector
 * and full VeloShift stack can be verified end-to-end without physical hardware.
 */

import type {
  BleConnectOptions,
  DeviceSummary,
  HeartRateReading,
  IHeartRateTransport,
  IShifterTransport,
  ITrainerTransport,
  RawBlePacket,
  ShifterAction,
  ShifterBinding,
  ShifterButtonEvent,
  ShifterGesture,
  ShifterPresetId,
  TrainerSimParameters,
  TrainerTelemetryEvent,
  Unsubscribe,
} from '../types';
import {
  FTMS_OPCODE,
  FTMS_RESULT_CODE,
  encodeFtmsRequestControl,
  encodeFtmsSetResistance,
  encodeFtmsSetSimParams,
  encodeFtmsSetTargetPower,
  encodeFtmsStartResume,
  encodeHeartRate,
  encodeIndoorBikeData,
  parseHeartRate,
  parseIndoorBikeData,
} from './ftms';
import {
  FTMS_CONTROL_POINT,
  HR_MEASUREMENT,
  INDOOR_BIKE_DATA,
  ZVS_ASYNC_CHAR,
  ZVS_SYNC_RX_CHAR,
  ZVS_SYNC_TX_CHAR,
  bytesToDataView,
  bytesToHex,
  formatShortUuid,
} from './uuids';
import {
  RIDE_ON_BYTES,
  describeZvsPacket,
  encodeHubPhysicalParam,
  encodeHubPowerTarget,
  encodeHubSimulationParam,
} from './zvs';
import {
  ZWIFT_NOTIFY_OPCODE,
  ZwiftClickDecoder,
  encodeClickV1Packet,
  encodeRideKeyPadPacket,
  normalizeButtonKey,
  parseBitmaskKey,
} from './zwiftClick';

const GRAVITY = 9.80665;
const AIR_DENSITY = 1.225;
const WHEEL_CIRCUMFERENCE_M = 2.105;
const PHYSICAL_COG_RATIO = 36 / 14; // 2.571

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function makeFtmsAck(requestOpCode: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(3));
  out[0] = FTMS_OPCODE.RESPONSE_CODE;
  out[1] = requestOpCode;
  out[2] = FTMS_RESULT_CODE.SUCCESS;
  return out;
}

/**
 * Shared physics bridge linking SimulatorTrainerTransport effort -> SimulatorHeartRateTransport.
 */
export class SimulatorSharedState {
  currentPowerWatts = 165;
  trainerConnected = false;
}

type SimControlMode = 'ZVS' | 'ERG' | 'FTMS_SIM' | 'RESISTANCE';

export interface SimulatorTrainerOptions {
  tickIntervalMs?: number;
  sharedState?: SimulatorSharedState;
}

export class SimulatorTrainerTransport implements ITrainerTransport {
  private readonly tickIntervalMs: number;
  private readonly shared: SimulatorSharedState;

  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private simTimeSec = 0;

  // Trainer internal control state
  private controlMode: SimControlMode = 'ZVS';
  private targetWatts = 180;
  private zvsGearRatio = 2.4; // Zwift Gear 12 default
  private gradePct = 0;
  private windSpeedMps = 0;
  private crr = 0.004;
  private cw = 0.51;
  private resistancePct = 35;
  private riderWeightKg = 72;
  private bikeWeightKg = 8.5;

  // Smooth flywheel dynamic state
  private currentPowerWatts = 165;
  private currentCadenceRpm = 90;
  private currentSpeedKmh = 30.5;
  private totalDistanceMeters = 0;

  private summary: DeviceSummary = {
    id: 'sim-kickr-core-2',
    name: 'KICKR CORE 2 (Simulator)',
    status: 'disconnected',
    firmware: 'v2.1.4-sim',
    manufacturer: 'Wahoo Fitness (Sim)',
    protocol: 'FTMS + Native ZVS (Sim)',
  };

  private readonly telemetryListeners = new Set<(event: TrainerTelemetryEvent) => void>();
  private readonly packetListeners = new Set<(packet: RawBlePacket) => void>();
  private readonly statusListeners = new Set<(summary: DeviceSummary) => void>();

  constructor(options: SimulatorTrainerOptions = {}) {
    this.tickIntervalMs = options.tickIntervalMs ?? 500;
    this.shared = options.sharedState ?? new SimulatorSharedState();
  }

  async connect(_options?: BleConnectOptions): Promise<void> {
    if (this.summary.status === 'connected') return;

    this.updateSummary({ status: 'connecting', warning: undefined });

    const now = Date.now();
    // Emit realistic FTMS + ZVS initialization frames for the Raw BLE Inspector
    const reqCtrl = encodeFtmsRequestControl();
    this.emitPacket({
      timestampMs: now,
      device: 'trainer',
      direction: 'tx',
      characteristic: formatShortUuid(FTMS_CONTROL_POINT),
      hex: bytesToHex(reqCtrl),
      decoded: 'FTMS Request Control (0x00)',
    });
    const reqAck = makeFtmsAck(FTMS_OPCODE.REQUEST_CONTROL);
    this.emitPacket({
      timestampMs: now,
      device: 'trainer',
      direction: 'rx',
      characteristic: formatShortUuid(FTMS_CONTROL_POINT),
      hex: bytesToHex(reqAck),
      decoded: 'FTMS Ack op=0x00 -> SUCCESS',
    });

    const startCmd = encodeFtmsStartResume();
    this.emitPacket({
      timestampMs: now,
      device: 'trainer',
      direction: 'tx',
      characteristic: formatShortUuid(FTMS_CONTROL_POINT),
      hex: bytesToHex(startCmd),
      decoded: 'FTMS Start/Resume (0x07)',
    });
    const startAck = makeFtmsAck(FTMS_OPCODE.START_OR_RESUME);
    this.emitPacket({
      timestampMs: now,
      device: 'trainer',
      direction: 'rx',
      characteristic: formatShortUuid(FTMS_CONTROL_POINT),
      hex: bytesToHex(startAck),
      decoded: 'FTMS Ack op=0x07 -> SUCCESS',
    });

    this.emitPacket({
      timestampMs: now,
      device: 'trainer',
      direction: 'tx',
      characteristic: formatShortUuid(ZVS_SYNC_RX_CHAR),
      hex: bytesToHex(RIDE_ON_BYTES),
      decoded: 'RideOn handshake',
    });
    this.emitPacket({
      timestampMs: now,
      device: 'trainer',
      direction: 'rx',
      characteristic: formatShortUuid(ZVS_SYNC_TX_CHAR),
      hex: bytesToHex(RIDE_ON_BYTES),
      decoded: 'RideOn ACK',
    });

    this.shared.trainerConnected = true;
    this.updateSummary({
      status: 'connected',
      lastSeenMs: now,
      warning: undefined,
    });

    // Emit an immediate telemetry sample, then continue on the physics interval
    this.stepPhysics(this.tickIntervalMs / 1000);
    this.startLoop();
  }

  async disconnect(): Promise<void> {
    this.stopLoop();
    this.shared.trainerConnected = false;
    this.updateSummary({ status: 'disconnected', warning: undefined });
  }

  getDeviceSummary(): DeviceSummary {
    return { ...this.summary };
  }

  hasNativeZvs(): boolean {
    return true;
  }

  async setErgPower(watts: number): Promise<void> {
    this.controlMode = 'ERG';
    this.targetWatts = clamp(Math.round(watts), 30, 1800);

    const payload = encodeFtmsSetTargetPower(this.targetWatts);
    const now = Date.now();
    this.emitPacket({
      timestampMs: now,
      device: 'trainer',
      direction: 'tx',
      characteristic: formatShortUuid(FTMS_CONTROL_POINT),
      hex: bytesToHex(payload),
      decoded: `FTMS ERG ${this.targetWatts}W`,
    });
    const ack = makeFtmsAck(FTMS_OPCODE.SET_TARGET_POWER);
    this.emitPacket({
      timestampMs: now,
      device: 'trainer',
      direction: 'rx',
      characteristic: formatShortUuid(FTMS_CONTROL_POINT),
      hex: bytesToHex(ack),
      decoded: 'FTMS Ack op=0x05 -> SUCCESS',
    });
  }

  async setSimParameters(params: TrainerSimParameters): Promise<void> {
    this.controlMode = 'FTMS_SIM';
    this.gradePct = clamp(params.gradePct, -10, 16);
    if (params.windSpeedMps !== undefined) this.windSpeedMps = params.windSpeedMps;
    if (params.crr !== undefined) this.crr = params.crr;
    if (params.cw !== undefined) this.cw = params.cw;

    const payload = encodeFtmsSetSimParams({
      gradePct: this.gradePct,
      windSpeedMps: this.windSpeedMps,
      crr: this.crr,
      cw: this.cw,
    });
    const now = Date.now();
    this.emitPacket({
      timestampMs: now,
      device: 'trainer',
      direction: 'tx',
      characteristic: formatShortUuid(FTMS_CONTROL_POINT),
      hex: bytesToHex(payload),
      decoded: `FTMS SIM grade=${this.gradePct.toFixed(2)}%`,
    });
    const ack = makeFtmsAck(FTMS_OPCODE.SET_INDOOR_BIKE_SIMULATION);
    this.emitPacket({
      timestampMs: now,
      device: 'trainer',
      direction: 'rx',
      characteristic: formatShortUuid(FTMS_CONTROL_POINT),
      hex: bytesToHex(ack),
      decoded: 'FTMS Ack op=0x11 -> SUCCESS',
    });
  }

  async setResistanceLevel(pct: number): Promise<void> {
    this.controlMode = 'RESISTANCE';
    this.resistancePct = clamp(pct, 0, 100);

    const payload = encodeFtmsSetResistance(this.resistancePct);
    const now = Date.now();
    this.emitPacket({
      timestampMs: now,
      device: 'trainer',
      direction: 'tx',
      characteristic: formatShortUuid(FTMS_CONTROL_POINT),
      hex: bytesToHex(payload),
      decoded: `FTMS Resistance ${Math.round(this.resistancePct)}%`,
    });
    const ack = makeFtmsAck(FTMS_OPCODE.SET_TARGET_RESISTANCE);
    this.emitPacket({
      timestampMs: now,
      device: 'trainer',
      direction: 'rx',
      characteristic: formatShortUuid(FTMS_CONTROL_POINT),
      hex: bytesToHex(ack),
      decoded: 'FTMS Ack op=0x04 -> SUCCESS',
    });
  }

  async setZvsGearRatio(
    ratio: number,
    bikeWeightKg?: number,
    riderWeightKg?: number,
  ): Promise<void> {
    this.controlMode = 'ZVS';
    this.zvsGearRatio = clamp(ratio, 0.5, 6.5);
    if (bikeWeightKg !== undefined) this.bikeWeightKg = bikeWeightKg;
    if (riderWeightKg !== undefined) this.riderWeightKg = riderWeightKg;

    const payload = encodeHubPhysicalParam({
      gearRatio: this.zvsGearRatio,
      bikeWeightKg,
      riderWeightKg,
    });
    this.emitPacket({
      timestampMs: Date.now(),
      device: 'trainer',
      direction: 'tx',
      characteristic: formatShortUuid(ZVS_SYNC_RX_CHAR),
      hex: bytesToHex(payload),
      decoded: describeZvsPacket(payload),
    });
  }

  async setZvsSimulation(params: TrainerSimParameters): Promise<void> {
    this.controlMode = 'ZVS';
    this.gradePct = clamp(params.gradePct, -10, 16);
    if (params.windSpeedMps !== undefined) this.windSpeedMps = params.windSpeedMps;
    if (params.crr !== undefined) this.crr = params.crr;
    if (params.cw !== undefined) this.cw = params.cw;

    const payload = encodeHubSimulationParam({
      gradePct: this.gradePct,
      windSpeedMps: this.windSpeedMps,
      crr: this.crr,
      cw: this.cw,
    });
    this.emitPacket({
      timestampMs: Date.now(),
      device: 'trainer',
      direction: 'tx',
      characteristic: formatShortUuid(ZVS_SYNC_RX_CHAR),
      hex: bytesToHex(payload),
      decoded: describeZvsPacket(payload),
    });
  }

  async setZvsPowerTarget(watts: number): Promise<void> {
    this.controlMode = 'ERG';
    this.targetWatts = clamp(Math.round(watts), 30, 1800);

    const payload = encodeHubPowerTarget(this.targetWatts);
    this.emitPacket({
      timestampMs: Date.now(),
      device: 'trainer',
      direction: 'tx',
      characteristic: formatShortUuid(ZVS_SYNC_RX_CHAR),
      hex: bytesToHex(payload),
      decoded: describeZvsPacket(payload),
    });
  }

  onTelemetry(cb: (telemetry: TrainerTelemetryEvent) => void): Unsubscribe {
    this.telemetryListeners.add(cb);
    return () => {
      this.telemetryListeners.delete(cb);
    };
  }

  onPacket(cb: (packet: RawBlePacket) => void): Unsubscribe {
    this.packetListeners.add(cb);
    return () => {
      this.packetListeners.delete(cb);
    };
  }

  onStatusChange(cb: (summary: DeviceSummary) => void): Unsubscribe {
    this.statusListeners.add(cb);
    return () => {
      this.statusListeners.delete(cb);
    };
  }

  // -------------------------------------------------------------------------
  // Flywheel & Road Load Physics Loop
  // -------------------------------------------------------------------------

  private startLoop(): void {
    this.stopLoop();
    this.tickTimer = setInterval(() => {
      this.stepPhysics(this.tickIntervalMs / 1000);
    }, this.tickIntervalMs);
  }

  private stopLoop(): void {
    if (this.tickTimer !== null) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
  }

  private stepPhysics(dtSec: number): void {
    this.simTimeSec += dtSec;

    // Realistic organic cadence in 85..95 RPM band with subtle load response
    const naturalOsc =
      Math.sin(this.simTimeSec * 0.45) * 2.6 +
      Math.sin(this.simTimeSec * 1.15) * 1.2;
    let baseCadence = 90 + naturalOsc;
    if (this.controlMode === 'ZVS' || this.controlMode === 'FTMS_SIM') {
      // Slightly lower cadence on steep climbs, slightly higher on descents
      baseCadence -= clamp(this.gradePct * 0.45, -3.5, 4.5);
    }
    const targetCadence = clamp(baseCadence, 85, 95);
    this.currentCadenceRpm += (targetCadence - this.currentCadenceRpm) * 0.35;

    const totalMassKg = this.riderWeightKg + this.bikeWeightKg;
    const slope = this.gradePct / 100;
    const pedalJitterW = Math.sin(this.simTimeSec * 2.3) * 2.2;

    let desiredPowerW: number;
    let speedMps: number;
    let resistanceLevel: number;

    if (this.controlMode === 'ERG') {
      desiredPowerW = this.targetWatts + pedalJitterW;
      // Solve approximate flat-road speed corresponding to ERG power for display realism
      speedMps = Math.cbrt(Math.max(desiredPowerW, 25) / (0.5 * AIR_DENSITY * 0.38));
      speedMps = clamp(speedMps, 4.5, 16.5);
      resistanceLevel = Math.round(clamp((desiredPowerW / 500) * 100, 5, 100));
    } else if (this.controlMode === 'ZVS') {
      speedMps = (this.currentCadenceRpm / 60) * this.zvsGearRatio * WHEEL_CIRCUMFERENCE_M;
      const vAir = Math.max(0, speedMps + this.windSpeedMps);
      const roadForce =
        totalMassKg * GRAVITY * (slope + this.crr) +
        0.5 * AIR_DENSITY * this.cw * vAir * vAir;
      desiredPowerW = Math.max(25, roadForce * speedMps) + pedalJitterW;
      resistanceLevel = Math.round(clamp((this.zvsGearRatio / 5.49) * 100, 5, 100));
    } else if (this.controlMode === 'FTMS_SIM') {
      speedMps = (this.currentCadenceRpm / 60) * PHYSICAL_COG_RATIO * WHEEL_CIRCUMFERENCE_M;
      const vAir = Math.max(0, speedMps + this.windSpeedMps);
      const roadForce =
        totalMassKg * GRAVITY * (slope + this.crr) +
        0.5 * AIR_DENSITY * this.cw * vAir * vAir;
      desiredPowerW = Math.max(25, roadForce * speedMps) + pedalJitterW;
      resistanceLevel = Math.round(clamp(((this.gradePct + 10) / 26) * 100, 0, 100));
    } else {
      // RESISTANCE mode
      const cadenceFactor = Math.pow(this.currentCadenceRpm / 90, 1.35);
      desiredPowerW = Math.max(25, 35 + (this.resistancePct / 100) * 440 * cadenceFactor) + pedalJitterW;
      speedMps = clamp(Math.cbrt(desiredPowerW / (0.5 * AIR_DENSITY * 0.42)), 4.0, 15.0);
      resistanceLevel = Math.round(this.resistancePct);
    }

    // Smooth flywheel inertia response (tau ~ 0.9 s)
    const alpha = clamp(dtSec / 0.9, 0.15, 0.75);
    this.currentPowerWatts = clamp(
      this.currentPowerWatts + (desiredPowerW - this.currentPowerWatts) * alpha,
      0,
      1800,
    );
    this.currentSpeedKmh = speedMps * 3.6;
    this.totalDistanceMeters += speedMps * dtSec;
    this.shared.currentPowerWatts = this.currentPowerWatts;

    const now = Date.now();
    const roundedPower = Math.round(this.currentPowerWatts);
    const roundedCadence = Math.round(this.currentCadenceRpm * 2) / 2;
    const roundedSpeed = Math.round(this.currentSpeedKmh * 100) / 100;

    // Encode genuine FTMS 0x2AD2 binary notification and round-trip parse it
    const raw2ad2 = encodeIndoorBikeData({
      speedKmh: roundedSpeed,
      cadenceRpm: roundedCadence,
      distanceMeters: Math.round(this.totalDistanceMeters),
      resistanceLevel,
      powerWatts: roundedPower,
    });
    const decoded = parseIndoorBikeData(bytesToDataView(raw2ad2), now);

    this.emitPacket({
      timestampMs: now,
      device: 'trainer',
      direction: 'rx',
      characteristic: formatShortUuid(INDOOR_BIKE_DATA),
      hex: bytesToHex(raw2ad2),
      decoded: `IndoorBikeData: ${roundedPower}W ${roundedCadence.toFixed(1)}rpm ${roundedSpeed.toFixed(1)}km/h`,
    });

    this.summary.lastSeenMs = now;
    const telemetryEvent: TrainerTelemetryEvent = {
      ...decoded,
      trainerTargetWatts: this.controlMode === 'ERG' ? this.targetWatts : undefined,
      source: 'simulator',
    };

    for (const cb of this.telemetryListeners) {
      cb(telemetryEvent);
    }
  }

  private updateSummary(patch: Partial<DeviceSummary>): void {
    this.summary = { ...this.summary, ...patch };
    const snapshot = this.getDeviceSummary();
    for (const cb of this.statusListeners) {
      cb(snapshot);
    }
  }

  private emitPacket(packet: RawBlePacket): void {
    for (const cb of this.packetListeners) {
      cb(packet);
    }
  }
}

// ---------------------------------------------------------------------------
// Simulator Shifter Transport
// ---------------------------------------------------------------------------

export interface SimulatorShifterOptions {
  initialPreset?: ShifterPresetId;
  keepaliveIntervalMs?: number;
}

export class SimulatorShifterTransport implements IShifterTransport {
  private readonly decoder: ZwiftClickDecoder;
  private readonly keepaliveIntervalMs: number;
  private keepaliveTimer: ReturnType<typeof setInterval> | null = null;

  private summary: DeviceSummary = {
    id: 'sim-zwift-click-v2',
    name: 'Zwift Click v2 Right (Simulator)',
    status: 'disconnected',
    batteryLevel: 94,
    firmware: 'v1.1.0-sim',
    manufacturer: 'Zwift (Sim)',
    protocol: 'Click v2 Right-Only (Sim)',
  };

  private readonly buttonListeners = new Set<(event: ShifterButtonEvent) => void>();
  private readonly packetListeners = new Set<(packet: RawBlePacket) => void>();
  private readonly statusListeners = new Set<(summary: DeviceSummary) => void>();
  private readonly lockoutListeners = new Set<(warning: string | null) => void>();

  constructor(options: SimulatorShifterOptions = {}) {
    this.keepaliveIntervalMs = options.keepaliveIntervalMs ?? 5000;
    this.decoder = new ZwiftClickDecoder({
      preset: options.initialPreset ?? 'click_v2_right_only',
      onButtonEvent: (event) => {
        for (const cb of this.buttonListeners) {
          cb(event);
        }
      },
      onLockoutWarning: (warning) => {
        this.updateSummary({ warning: warning ?? undefined });
        for (const cb of this.lockoutListeners) {
          cb(warning);
        }
      },
    });
  }

  async connect(_options?: BleConnectOptions): Promise<void> {
    if (this.summary.status === 'connected') return;

    const now = Date.now();
    this.emitPacket({
      timestampMs: now,
      device: 'shifter',
      direction: 'tx',
      characteristic: formatShortUuid(ZVS_SYNC_RX_CHAR),
      hex: bytesToHex(RIDE_ON_BYTES),
      decoded: 'RideOn handshake',
    });
    this.emitPacket({
      timestampMs: now,
      device: 'shifter',
      direction: 'rx',
      characteristic: formatShortUuid(ZVS_SYNC_TX_CHAR),
      hex: bytesToHex(RIDE_ON_BYTES),
      decoded: 'RideOn ACK (unencrypted)',
    });

    this.decoder.setConnected(true, now);
    this.updateSummary({
      status: 'connected',
      lastSeenMs: now,
      protocol: this.formatProtocol(),
      warning: undefined,
    });

    this.startKeepalive();
  }

  async disconnect(): Promise<void> {
    this.stopKeepalive();
    this.decoder.setConnected(false);
    this.updateSummary({ status: 'disconnected', warning: undefined });
  }

  getDeviceSummary(): DeviceSummary {
    return { ...this.summary };
  }

  setPreset(preset: ShifterPresetId): void {
    this.decoder.setPreset(preset);
    this.updateSummary({ protocol: this.formatProtocol() });
  }

  setBindings(bindings: ShifterBinding[]): void {
    this.decoder.setBindings(bindings);
  }

  startLearnAction(action: ShifterAction): void {
    this.decoder.startLearnAction(action);
  }

  cancelLearnAction(): void {
    this.decoder.cancelLearnAction();
  }

  simulateButton(buttonKey: string, gesture: ShifterGesture = 'press'): void {
    const now = Date.now();
    const normalized = normalizeButtonKey(buttonKey);
    const packetBytes = this.encodeSyntheticPacket(normalized);
    const rawHex = bytesToHex(packetBytes);

    const event = this.decoder.simulateButton(normalized, gesture, rawHex, now);

    this.summary.lastSeenMs = now;
    this.emitPacket({
      timestampMs: now,
      device: 'shifter',
      direction: 'rx',
      characteristic: formatShortUuid(ZVS_ASYNC_CHAR),
      hex: rawHex,
      decoded: `${event.buttonLabel} (${event.gesture}) -> ${event.action}`,
    });
  }

  onButtonEvent(cb: (event: ShifterButtonEvent) => void): Unsubscribe {
    this.buttonListeners.add(cb);
    return () => {
      this.buttonListeners.delete(cb);
    };
  }

  onPacket(cb: (packet: RawBlePacket) => void): Unsubscribe {
    this.packetListeners.add(cb);
    return () => {
      this.packetListeners.delete(cb);
    };
  }

  onStatusChange(cb: (summary: DeviceSummary) => void): Unsubscribe {
    this.statusListeners.add(cb);
    return () => {
      this.statusListeners.delete(cb);
    };
  }

  onLockoutWarning(cb: (warning: string | null) => void): Unsubscribe {
    this.lockoutListeners.add(cb);
    return () => {
      this.lockoutListeners.delete(cb);
    };
  }

  private encodeSyntheticPacket(normalizedKey: string): Uint8Array<ArrayBuffer> {
    if (normalizedKey === 'plus') {
      return encodeClickV1Packet(true, false);
    }
    if (normalizedKey === 'minus') {
      return encodeClickV1Packet(false, true);
    }
    if (normalizedKey === 'plus+minus') {
      return encodeClickV1Packet(true, true);
    }

    if (normalizedKey.includes('+')) {
      let mask = 0;
      for (const part of normalizedKey.split('+')) {
        const parsed = parseBitmaskKey(part);
        if (parsed !== null) mask |= parsed;
      }
      if (mask > 0) {
        return encodeRideKeyPadPacket(mask);
      }
    }

    const mask = parseBitmaskKey(normalizedKey);
    if (mask !== null) {
      return encodeRideKeyPadPacket(mask);
    }

    // Fallback Click v2 idle packet
    return encodeRideKeyPadPacket(0);
  }

  private startKeepalive(): void {
    this.stopKeepalive();
    if (this.keepaliveIntervalMs <= 0) return;

    this.keepaliveTimer = setInterval(() => {
      const now = Date.now();
      const frame = new Uint8Array(new ArrayBuffer(1));
      frame[0] = ZWIFT_NOTIFY_OPCODE.KEEPALIVE_IDLE_15;
      this.decoder.processPacket(frame, now);
      this.summary.lastSeenMs = now;
      this.emitPacket({
        timestampMs: now,
        device: 'shifter',
        direction: 'rx',
        characteristic: formatShortUuid(ZVS_ASYNC_CHAR),
        hex: bytesToHex(frame),
        decoded: 'Keepalive (0x15)',
      });
    }, this.keepaliveIntervalMs);
  }

  private stopKeepalive(): void {
    if (this.keepaliveTimer !== null) {
      clearInterval(this.keepaliveTimer);
      this.keepaliveTimer = null;
    }
  }

  private formatProtocol(): string {
    const preset = this.decoder.getPreset();
    if (preset === 'click_v1') return 'Click v1 (0x37 Sim)';
    if (preset === 'click_v2_dual') return 'Click v2 Dual (Sim)';
    if (preset === 'zwift_ride') return 'Zwift Ride (0x23 Sim)';
    return 'Click v2 Right-Only (Sim)';
  }

  private updateSummary(patch: Partial<DeviceSummary>): void {
    this.summary = { ...this.summary, ...patch };
    const snapshot = this.getDeviceSummary();
    for (const cb of this.statusListeners) {
      cb(snapshot);
    }
  }

  private emitPacket(packet: RawBlePacket): void {
    for (const cb of this.packetListeners) {
      cb(packet);
    }
  }
}

// ---------------------------------------------------------------------------
// Simulator Heart Rate Monitor Transport
// ---------------------------------------------------------------------------

export interface SimulatorHrmOptions {
  tickIntervalMs?: number;
  sharedState?: SimulatorSharedState;
}

export class SimulatorHeartRateTransport implements IHeartRateTransport {
  private readonly tickIntervalMs: number;
  private readonly shared: SimulatorSharedState;

  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private simTimeSec = 0;
  private currentBpm = 128;

  private summary: DeviceSummary = {
    id: 'sim-hrm-pro',
    name: 'Garmin HRM-Pro Plus (Simulator)',
    status: 'disconnected',
    batteryLevel: 88,
    firmware: 'v8.10-sim',
    manufacturer: 'Garmin (Sim)',
    protocol: 'BLE HRS 0x180D (Sim)',
  };

  private readonly hrListeners = new Set<(reading: HeartRateReading) => void>();
  private readonly statusListeners = new Set<(summary: DeviceSummary) => void>();
  private readonly packetListeners = new Set<(packet: RawBlePacket) => void>();

  constructor(options: SimulatorHrmOptions = {}) {
    this.tickIntervalMs = options.tickIntervalMs ?? 1000;
    this.shared = options.sharedState ?? new SimulatorSharedState();
  }

  async connect(_options?: BleConnectOptions): Promise<void> {
    if (this.summary.status === 'connected') return;

    this.updateSummary({
      status: 'connected',
      lastSeenMs: Date.now(),
      warning: undefined,
    });

    this.stepHeartRate(this.tickIntervalMs / 1000);
    this.startLoop();
  }

  async disconnect(): Promise<void> {
    this.stopLoop();
    this.updateSummary({ status: 'disconnected', warning: undefined });
  }

  getDeviceSummary(): DeviceSummary {
    return { ...this.summary };
  }

  onHeartRate(cb: (reading: HeartRateReading) => void): Unsubscribe {
    this.hrListeners.add(cb);
    return () => {
      this.hrListeners.delete(cb);
    };
  }

  onStatusChange(cb: (summary: DeviceSummary) => void): Unsubscribe {
    this.statusListeners.add(cb);
    return () => {
      this.statusListeners.delete(cb);
    };
  }

  onPacket(cb: (packet: RawBlePacket) => void): Unsubscribe {
    this.packetListeners.add(cb);
    return () => {
      this.packetListeners.delete(cb);
    };
  }

  private startLoop(): void {
    this.stopLoop();
    this.tickTimer = setInterval(() => {
      this.stepHeartRate(this.tickIntervalMs / 1000);
    }, this.tickIntervalMs);
  }

  private stopLoop(): void {
    if (this.tickTimer !== null) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
  }

  private stepHeartRate(dtSec: number): void {
    this.simTimeSec += dtSec;

    // Physiological HR lag tracking trainer power (tau ~ 22s)
    const effortPower = this.shared.trainerConnected
      ? this.shared.currentPowerWatts
      : 160;
    const steadyStateBpm = clamp(68 + effortPower * 0.41, 60, 190);
    const alpha = clamp(dtSec / 22, 0.03, 0.4);
    this.currentBpm += (steadyStateBpm - this.currentBpm) * alpha;

    const jitter = Math.sin(this.simTimeSec * 0.7) * 0.8;
    const bpm = clamp(Math.round(this.currentBpm + jitter), 55, 195);
    const rrMs = Math.round(60_000 / bpm);

    const now = Date.now();
    const raw2a37 = encodeHeartRate(bpm, {
      contactDetected: true,
      rrIntervalsMs: [rrMs],
    });
    const reading = parseHeartRate(bytesToDataView(raw2a37), now);

    this.summary.lastSeenMs = now;
    this.emitPacket({
      timestampMs: now,
      device: 'hrm',
      direction: 'rx',
      characteristic: formatShortUuid(HR_MEASUREMENT),
      hex: bytesToHex(raw2a37),
      decoded: `HR: ${reading.bpm} bpm`,
    });

    for (const cb of this.hrListeners) {
      cb(reading);
    }
  }

  private updateSummary(patch: Partial<DeviceSummary>): void {
    this.summary = { ...this.summary, ...patch };
    const snapshot = this.getDeviceSummary();
    for (const cb of this.statusListeners) {
      cb(snapshot);
    }
  }

  private emitPacket(packet: RawBlePacket): void {
    for (const cb of this.packetListeners) {
      cb(packet);
    }
  }
}
