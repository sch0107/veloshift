/**
 * Bluetooth SIG FTMS (0x1826), Cycling Power Service (0x1818), Heart Rate Service (0x180D),
 * and Wahoo Legacy Custom Control Point (A026E005) binary encoders and parsers.
 *
 * All multi-byte values are Little-Endian per Bluetooth SIG specifications and
 * docs/ble-protocol-spec.md (§4–§5).
 */

import type {
  HeartRateReading,
  TrainerSimParameters,
  TrainerTelemetryEvent,
} from '../types';

// ---------------------------------------------------------------------------
// FTMS Opcodes & Result Codes
// ---------------------------------------------------------------------------

export const FTMS_OPCODE = {
  REQUEST_CONTROL: 0x00,
  RESET: 0x01,
  SET_TARGET_RESISTANCE: 0x04,
  SET_TARGET_POWER: 0x05,
  START_OR_RESUME: 0x07,
  STOP_OR_PAUSE: 0x08,
  SET_INDOOR_BIKE_SIMULATION: 0x11,
  RESPONSE_CODE: 0x80,
} as const;

export const FTMS_RESULT_CODE = {
  SUCCESS: 0x01,
  OP_CODE_NOT_SUPPORTED: 0x02,
  INVALID_PARAMETER: 0x03,
  OPERATION_FAILED: 0x04,
  CONTROL_NOT_PERMITTED: 0x05,
} as const;

export type FtmsResultName =
  | 'SUCCESS'
  | 'OP_CODE_NOT_SUPPORTED'
  | 'INVALID_PARAMETER'
  | 'OPERATION_FAILED'
  | 'CONTROL_NOT_PERMITTED'
  | 'UNKNOWN';

export interface FtmsControlResponse {
  opCode: number;
  requestOpCode: number;
  resultCode: number;
  resultName: FtmsResultName;
  ok: boolean;
  extraBytes: Uint8Array<ArrayBuffer>;
}

export interface FtmsFeatureCapabilities {
  machineFeatures: number;
  targetSettingFeatures: number;
  supportsCadence: boolean;
  supportsResistanceLevel: boolean;
  supportsPowerMeasurement: boolean;
  supportsResistanceTarget: boolean;
  supportsPowerTarget: boolean;
  supportsIndoorBikeSimulation: boolean;
}

export interface FtmsPowerRange {
  minWatts: number;
  maxWatts: number;
  incrementWatts: number;
}

export interface FtmsResistanceRange {
  minLevel: number;
  maxLevel: number;
  increment: number;
}

export interface CpsCrankState {
  cumulativeCrankRevs: number;
  lastCrankEventTime: number;
  lastCrankChangeAtMs: number;
  lastCadenceRpm?: number;
}

export interface CpsParseResult {
  telemetry: TrainerTelemetryEvent;
  crankState: CpsCrankState | null;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

// ---------------------------------------------------------------------------
// 5.1 FTMS Indoor Bike Data (0x2AD2)
// ---------------------------------------------------------------------------

/**
 * Parse FTMS Indoor Bike Data (0x2AD2) notification payload.
 *
 * Critical FTMS v1.0 rule:
 *   Bit 0 (0x0001) is INVERTED ("More Data"):
 *     - Bit 0 === 0 -> Instantaneous Speed (uint16, 0.01 km/h) IS present.
 *     - Bit 0 === 1 -> Instantaneous Speed is OMITTED (split packet).
 *
 * Returns ONLY fields present in this packet so split notifications never
 * clobber previously merged telemetry state.
 */
export function parseIndoorBikeData(
  view: DataView,
  timestampMs = Date.now(),
): TrainerTelemetryEvent {
  const event: TrainerTelemetryEvent = {
    timestampMs,
    source: 'ftms',
  };

  if (view.byteLength < 2) {
    return event;
  }

  const flags = view.getUint16(0, true);
  let offset = 2;

  // Bit 0 (INVERTED): More Data == 0 -> Instantaneous Speed present (uint16, 0.01 km/h)
  if ((flags & 0x0001) === 0) {
    if (offset + 2 > view.byteLength) return event;
    event.speedKmh = view.getUint16(offset, true) / 100;
    offset += 2;
  }

  // Bit 1: Average Speed present (uint16, 0.01 km/h)
  if ((flags & 0x0002) !== 0) {
    if (offset + 2 > view.byteLength) return event;
    offset += 2;
  }

  // Bit 2: Instantaneous Cadence present (uint16, 0.5 rpm)
  if ((flags & 0x0004) !== 0) {
    if (offset + 2 > view.byteLength) return event;
    event.cadenceRpm = view.getUint16(offset, true) / 2;
    offset += 2;
  }

  // Bit 3: Average Cadence present (uint16, 0.5 rpm)
  if ((flags & 0x0008) !== 0) {
    if (offset + 2 > view.byteLength) return event;
    offset += 2;
  }

  // Bit 4: Total Distance present (uint24 LE, 1 m)
  if ((flags & 0x0010) !== 0) {
    if (offset + 3 > view.byteLength) return event;
    const b0 = view.getUint8(offset);
    const b1 = view.getUint8(offset + 1);
    const b2 = view.getUint8(offset + 2);
    event.distanceMeters = b0 | (b1 << 8) | (b2 << 16);
    offset += 3;
  }

  // Bit 5: Resistance Level present (sint16)
  if ((flags & 0x0020) !== 0) {
    if (offset + 2 > view.byteLength) return event;
    event.resistanceLevel = view.getInt16(offset, true);
    offset += 2;
  }

  // Bit 6: Instantaneous Power present (sint16, 1 W)
  if ((flags & 0x0040) !== 0) {
    if (offset + 2 > view.byteLength) return event;
    event.powerWatts = view.getInt16(offset, true);
    offset += 2;
  }

  // Bit 7: Average Power present (sint16, 1 W)
  if ((flags & 0x0080) !== 0) {
    if (offset + 2 > view.byteLength) return event;
    offset += 2;
  }

  // Bit 8: Expended Energy present (uint16 Total + uint16 Per Hour + uint8 Per Min = 5 bytes)
  if ((flags & 0x0100) !== 0) {
    if (offset + 5 > view.byteLength) return event;
    offset += 5;
  }

  // Bit 9: Heart Rate present (uint8, 1 bpm — e.g. KICKR Bridge relayed HR)
  if ((flags & 0x0200) !== 0) {
    if (offset + 1 > view.byteLength) return event;
    const hr = view.getUint8(offset);
    if (hr > 0) {
      event.heartRateBpm = hr;
    }
    offset += 1;
  }

  // Bit 10: Metabolic Equivalent present (uint8, 0.1 MET)
  if ((flags & 0x0400) !== 0) {
    if (offset + 1 > view.byteLength) return event;
    offset += 1;
  }

  // Bit 11: Elapsed Time present (uint16, 1 s)
  if ((flags & 0x0800) !== 0) {
    if (offset + 2 > view.byteLength) return event;
    offset += 2;
  }

  // Bit 12: Remaining Time present (uint16, 1 s)
  if ((flags & 0x1000) !== 0) {
    if (offset + 2 > view.byteLength) return event;
    offset += 2;
  }

  return event;
}

/**
 * Encode an FTMS Indoor Bike Data (0x2AD2) binary notification packet.
 * Used by SimulatorTrainerTransport and round-trip codec tests.
 */
export function encodeIndoorBikeData(fields: {
  speedKmh?: number;
  cadenceRpm?: number;
  distanceMeters?: number;
  resistanceLevel?: number;
  powerWatts?: number;
  heartRateBpm?: number;
}): Uint8Array<ArrayBuffer> {
  let flags = 0;
  let size = 2;

  const hasSpeed = fields.speedKmh !== undefined;
  if (hasSpeed) {
    // Bit 0 == 0 means Instantaneous Speed is present
    size += 2;
  } else {
    flags |= 0x0001; // More Data = 1 (speed omitted)
  }

  if (fields.cadenceRpm !== undefined) {
    flags |= 0x0004;
    size += 2;
  }
  if (fields.distanceMeters !== undefined) {
    flags |= 0x0010;
    size += 3;
  }
  if (fields.resistanceLevel !== undefined) {
    flags |= 0x0020;
    size += 2;
  }
  if (fields.powerWatts !== undefined) {
    flags |= 0x0040;
    size += 2;
  }
  if (fields.heartRateBpm !== undefined) {
    flags |= 0x0200;
    size += 1;
  }

  const buf = new ArrayBuffer(size);
  const view = new DataView(buf);
  view.setUint16(0, flags, true);
  let offset = 2;

  if (fields.speedKmh !== undefined) {
    view.setUint16(offset, clamp(Math.round(fields.speedKmh * 100), 0, 0xffff), true);
    offset += 2;
  }
  if (fields.cadenceRpm !== undefined) {
    view.setUint16(offset, clamp(Math.round(fields.cadenceRpm * 2), 0, 0xffff), true);
    offset += 2;
  }
  if (fields.distanceMeters !== undefined) {
    const dist = clamp(Math.round(fields.distanceMeters), 0, 0xffffff);
    view.setUint8(offset, dist & 0xff);
    view.setUint8(offset + 1, (dist >> 8) & 0xff);
    view.setUint8(offset + 2, (dist >> 16) & 0xff);
    offset += 3;
  }
  if (fields.resistanceLevel !== undefined) {
    view.setInt16(offset, clamp(Math.round(fields.resistanceLevel), -32768, 32767), true);
    offset += 2;
  }
  if (fields.powerWatts !== undefined) {
    view.setInt16(offset, clamp(Math.round(fields.powerWatts), -32768, 32767), true);
    offset += 2;
  }
  if (fields.heartRateBpm !== undefined) {
    view.setUint8(offset, clamp(Math.round(fields.heartRateBpm), 0, 255));
  }

  return new Uint8Array(buf);
}

// ---------------------------------------------------------------------------
// 5.2 Cycling Power Measurement (0x2A63 under 0x1818 — CPS v1.1)
// ---------------------------------------------------------------------------

/**
 * Parse Bluetooth SIG Cycling Power Measurement (0x2A63).
 * Computes rollover-safe cadence from uint16 cumulative crank revolutions and
 * uint16 1/1024 s crank event time, with 2.5 s coasting timeout to 0 RPM.
 */
export function parseCyclingPower(
  view: DataView,
  prevState: CpsCrankState | null,
  timestampMs = Date.now(),
): CpsParseResult {
  const telemetry: TrainerTelemetryEvent = {
    timestampMs,
    source: 'cps',
  };

  if (view.byteLength < 4) {
    return { telemetry, crankState: prevState };
  }

  const flags = view.getUint16(0, true);
  telemetry.powerWatts = view.getInt16(2, true);
  let offset = 4;

  // Bit 0: Pedal Power Balance Present (uint8, 1 B); Bit 1 is reference flag only (0 B)
  if ((flags & 0x0001) !== 0) {
    if (offset + 1 > view.byteLength) return { telemetry, crankState: prevState };
    offset += 1;
  }

  // Bit 2: Accumulated Torque Present (uint16, 2 B); Bit 3 is source flag only (0 B)
  if ((flags & 0x0004) !== 0) {
    if (offset + 2 > view.byteLength) return { telemetry, crankState: prevState };
    offset += 2;
  }

  // Bit 4: Wheel Revolution Data Present (uint32 + uint16 = 6 B)
  if ((flags & 0x0010) !== 0) {
    if (offset + 6 > view.byteLength) return { telemetry, crankState: prevState };
    offset += 6;
  }

  // Bit 5: Crank Revolution Data Present (uint16 crankRevs + uint16 lastCrankEventTime 1/1024s = 4 B)
  let nextCrankState: CpsCrankState | null = prevState;
  if ((flags & 0x0020) !== 0 && offset + 4 <= view.byteLength) {
    const crankRevs = view.getUint16(offset, true);
    const crankTime = view.getUint16(offset + 2, true);

    if (prevState === null) {
      nextCrankState = {
        cumulativeCrankRevs: crankRevs,
        lastCrankEventTime: crankTime,
        lastCrankChangeAtMs: timestampMs,
      };
    } else {
      const dRevs = (crankRevs - prevState.cumulativeCrankRevs) & 0xffff;
      const dTimeTicks = (crankTime - prevState.lastCrankEventTime) & 0xffff;

      if (dTimeTicks > 0 && dRevs > 0) {
        const cadenceRpm = (dRevs / (dTimeTicks / 1024)) * 60;
        telemetry.cadenceRpm = cadenceRpm;
        nextCrankState = {
          cumulativeCrankRevs: crankRevs,
          lastCrankEventTime: crankTime,
          lastCrankChangeAtMs: timestampMs,
          lastCadenceRpm: cadenceRpm,
        };
      } else if (timestampMs - prevState.lastCrankChangeAtMs > 2500) {
        telemetry.cadenceRpm = 0;
        nextCrankState = {
          cumulativeCrankRevs: crankRevs,
          lastCrankEventTime: crankTime,
          lastCrankChangeAtMs: prevState.lastCrankChangeAtMs,
          lastCadenceRpm: 0,
        };
      } else {
        nextCrankState = {
          cumulativeCrankRevs: crankRevs,
          lastCrankEventTime: crankTime,
          lastCrankChangeAtMs: prevState.lastCrankChangeAtMs,
          lastCadenceRpm: prevState.lastCadenceRpm,
        };
      }
    }
  }

  return { telemetry, crankState: nextCrankState };
}

// ---------------------------------------------------------------------------
// 5.3 Heart Rate Measurement (0x2A37 under 0x180D)
// ---------------------------------------------------------------------------

/**
 * Parse Bluetooth SIG Heart Rate Measurement (0x2A37) payload.
 * Supports 8-bit & 16-bit BPM, sensor contact bits, energy expended skip, and RR-intervals (1/1024 s -> ms).
 */
export function parseHeartRate(
  view: DataView,
  timestampMs = Date.now(),
): HeartRateReading {
  if (view.byteLength < 2) {
    return { timestampMs, bpm: 0 };
  }

  const flags = view.getUint8(0);
  const is16Bit = (flags & 0x01) !== 0;
  let offset = 1;
  let bpm = 0;

  if (is16Bit) {
    if (offset + 2 <= view.byteLength) {
      bpm = view.getUint16(offset, true);
      offset += 2;
    }
  } else {
    bpm = view.getUint8(offset);
    offset += 1;
  }

  const reading: HeartRateReading = { timestampMs, bpm };

  // Bits 1..2: Sensor Contact Status (0b10 = no contact, 0b11 = contact detected)
  const contactBits = (flags & 0x06) >> 1;
  if (contactBits === 0b10) {
    reading.contactDetected = false;
  } else if (contactBits === 0b11) {
    reading.contactDetected = true;
  }

  // Bit 3: Energy Expended present (uint16 LE, 2 B)
  if ((flags & 0x08) !== 0) {
    offset += 2;
  }

  // Bit 4: RR-Interval values present (N * uint16 LE, units of 1/1024 s)
  if ((flags & 0x10) !== 0 && offset + 2 <= view.byteLength) {
    const rrIntervalsMs: number[] = [];
    while (offset + 2 <= view.byteLength) {
      const rawTicks = view.getUint16(offset, true);
      rrIntervalsMs.push((rawTicks / 1024) * 1000);
      offset += 2;
    }
    if (rrIntervalsMs.length > 0) {
      reading.rrIntervalsMs = rrIntervalsMs;
    }
  }

  return reading;
}

/**
 * Encode a Bluetooth SIG Heart Rate Measurement (0x2A37) binary packet.
 */
export function encodeHeartRate(
  bpm: number,
  options: { contactDetected?: boolean; rrIntervalsMs?: number[] } = {},
): Uint8Array<ArrayBuffer> {
  const roundedBpm = clamp(Math.round(bpm), 0, 65535);
  const use16Bit = roundedBpm > 255;
  const rr = options.rrIntervalsMs ?? [];

  let flags = use16Bit ? 0x01 : 0x00;
  if (options.contactDetected !== undefined) {
    flags |= options.contactDetected ? 0x06 : 0x04;
  }
  if (rr.length > 0) {
    flags |= 0x10;
  }

  const size = 1 + (use16Bit ? 2 : 1) + rr.length * 2;
  const buf = new ArrayBuffer(size);
  const view = new DataView(buf);
  view.setUint8(0, flags);
  let offset = 1;

  if (use16Bit) {
    view.setUint16(offset, roundedBpm, true);
    offset += 2;
  } else {
    view.setUint8(offset, roundedBpm);
    offset += 1;
  }

  for (const intervalMs of rr) {
    const ticks = clamp(Math.round((intervalMs / 1000) * 1024), 0, 0xffff);
    view.setUint16(offset, ticks, true);
    offset += 2;
  }

  return new Uint8Array(buf);
}

// ---------------------------------------------------------------------------
// 4.1 FTMS Control Point (0x2AD9) Encoders & 0x80 Response Parser
// ---------------------------------------------------------------------------

/** OpCode 0x00: Request Control (1 byte) */
export function encodeFtmsRequestControl(): Uint8Array<ArrayBuffer> {
  return new Uint8Array(new ArrayBuffer(1)).fill(FTMS_OPCODE.REQUEST_CONTROL);
}

/** OpCode 0x01: Reset (1 byte) */
export function encodeFtmsReset(): Uint8Array<ArrayBuffer> {
  return new Uint8Array(new ArrayBuffer(1)).fill(FTMS_OPCODE.RESET);
}

/** OpCode 0x07: Start or Resume (1 byte) */
export function encodeFtmsStartResume(): Uint8Array<ArrayBuffer> {
  return new Uint8Array(new ArrayBuffer(1)).fill(FTMS_OPCODE.START_OR_RESUME);
}

/** OpCode 0x08: Stop (0x01) or Pause (0x02) (2 bytes) */
export function encodeFtmsStopPause(
  action: 'stop' | 'pause',
): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(2));
  out[0] = FTMS_OPCODE.STOP_OR_PAUSE;
  out[1] = action === 'stop' ? 0x01 : 0x02;
  return out;
}

/**
 * OpCode 0x05: Set Target Power (ERG) — 3 bytes: `[0x05, watts_sint16_le]`.
 * Example: 220 W -> `[0x05, 0xDC, 0x00]`.
 */
export function encodeFtmsSetTargetPower(
  watts: number,
  minWatts = 0,
  maxWatts = 2000,
): Uint8Array<ArrayBuffer> {
  const clamped = clamp(Math.round(watts), Math.max(-32768, minWatts), Math.min(32767, maxWatts));
  const buf = new ArrayBuffer(3);
  const view = new DataView(buf);
  view.setUint8(0, FTMS_OPCODE.SET_TARGET_POWER);
  view.setInt16(1, clamped, true);
  return new Uint8Array(buf);
}

/**
 * OpCode 0x11: Set Indoor Bike Simulation Parameters — strictly 7 bytes LE:
 *   - Byte 0:     0x11
 *   - Bytes 1..2: windSpeed: sint16 (0.001 m/s)
 *   - Bytes 3..4: grade: sint16 (0.01 %)
 *   - Byte 5:     crr: uint8 (0.0001)
 *   - Byte 6:     cw: uint8 (0.01 kg/m)
 */
export function encodeFtmsSetSimParams(
  params: TrainerSimParameters,
): Uint8Array<ArrayBuffer> {
  const windRaw = clamp(Math.round((params.windSpeedMps ?? 0) * 1000), -32768, 32767);
  const gradeRaw = clamp(Math.round(params.gradePct * 100), -32768, 32767);
  const crrRaw = clamp(Math.round((params.crr ?? 0.004) * 10000), 0, 255);
  const cwRaw = clamp(Math.round((params.cw ?? 0.51) * 100), 0, 255);

  const buf = new ArrayBuffer(7);
  const view = new DataView(buf);
  view.setUint8(0, FTMS_OPCODE.SET_INDOOR_BIKE_SIMULATION);
  view.setInt16(1, windRaw, true);
  view.setInt16(3, gradeRaw, true);
  view.setUint8(5, crrRaw);
  view.setUint8(6, cwRaw);
  return new Uint8Array(buf);
}

/**
 * OpCode 0x04: Set Target Resistance Level — strictly 2 bytes (`[0x04, uint8]`)
 * per FTMS v1.0 Table 4.15 & Wahoo KICKR firmware (2-byte parameter causes 0x03 Invalid Parameter).
 */
export function encodeFtmsSetResistance(
  pct: number,
  minRaw = 0,
  maxRaw = 100,
): Uint8Array<ArrayBuffer> {
  const normalized = clamp(pct, 0, 100) / 100;
  const scaled = Math.round(minRaw + normalized * (maxRaw - minRaw));
  const clamped = clamp(scaled, 0, 255);

  const out = new Uint8Array(new ArrayBuffer(2));
  out[0] = FTMS_OPCODE.SET_TARGET_RESISTANCE;
  out[1] = clamped;
  return out;
}

const FTMS_RESULT_NAMES: Record<number, FtmsResultName> = {
  [FTMS_RESULT_CODE.SUCCESS]: 'SUCCESS',
  [FTMS_RESULT_CODE.OP_CODE_NOT_SUPPORTED]: 'OP_CODE_NOT_SUPPORTED',
  [FTMS_RESULT_CODE.INVALID_PARAMETER]: 'INVALID_PARAMETER',
  [FTMS_RESULT_CODE.OPERATION_FAILED]: 'OPERATION_FAILED',
  [FTMS_RESULT_CODE.CONTROL_NOT_PERMITTED]: 'CONTROL_NOT_PERMITTED',
};

/**
 * Parse FTMS Control Point Server Indication (0x80).
 */
export function parseFtmsControlResponse(
  view: DataView,
): FtmsControlResponse | null {
  if (view.byteLength < 3) return null;
  const opCode = view.getUint8(0);
  if (opCode !== FTMS_OPCODE.RESPONSE_CODE) return null;

  const requestOpCode = view.getUint8(1);
  const resultCode = view.getUint8(2);
  const extraLen = view.byteLength - 3;
  const extraBytes = new Uint8Array(new ArrayBuffer(extraLen));
  for (let i = 0; i < extraLen; i++) {
    extraBytes[i] = view.getUint8(3 + i);
  }

  return {
    opCode,
    requestOpCode,
    resultCode,
    resultName: FTMS_RESULT_NAMES[resultCode] ?? 'UNKNOWN',
    ok: resultCode === FTMS_RESULT_CODE.SUCCESS,
    extraBytes,
  };
}

// ---------------------------------------------------------------------------
// FTMS Capability Characteristics (0x2ACC, 0x2AD6, 0x2AD8)
// ---------------------------------------------------------------------------

/** Parse Fitness Machine Feature (0x2ACC, 8 bytes). */
export function parseFtmsFeature(view: DataView): FtmsFeatureCapabilities | null {
  if (view.byteLength < 8) return null;
  const machineFeatures = view.getUint32(0, true);
  const targetSettingFeatures = view.getUint32(4, true);
  return {
    machineFeatures,
    targetSettingFeatures,
    supportsCadence: (machineFeatures & (1 << 1)) !== 0,
    supportsResistanceLevel: (machineFeatures & (1 << 7)) !== 0,
    supportsPowerMeasurement: (machineFeatures & (1 << 14)) !== 0,
    supportsResistanceTarget: (targetSettingFeatures & (1 << 2)) !== 0,
    supportsPowerTarget: (targetSettingFeatures & (1 << 3)) !== 0,
    supportsIndoorBikeSimulation: (targetSettingFeatures & (1 << 13)) !== 0,
  };
}

/** Parse Supported Resistance Level Range (0x2AD6, 6 bytes: sint16 min, sint16 max, uint16 inc, 0.1 res). */
export function parseFtmsResistanceRange(
  view: DataView,
): FtmsResistanceRange | null {
  if (view.byteLength < 6) return null;
  return {
    minLevel: view.getInt16(0, true),
    maxLevel: view.getInt16(2, true),
    increment: view.getUint16(4, true),
  };
}

/** Parse Supported Power Range (0x2AD8, 6 bytes: sint16 min, sint16 max, uint16 inc, 1 W res). */
export function parseFtmsPowerRange(view: DataView): FtmsPowerRange | null {
  if (view.byteLength < 6) return null;
  return {
    minWatts: view.getInt16(0, true),
    maxWatts: view.getInt16(2, true),
    incrementWatts: view.getUint16(4, true),
  };
}

// ---------------------------------------------------------------------------
// 4.3 Wahoo Legacy Custom Control Point (A026E005 under 0x1818)
// ---------------------------------------------------------------------------

/** Wahoo Legacy 0x20: Unlock / Request Control (`[0x20, 0xEE, 0xFC]`). */
export function encodeWahooUnlock(): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(3));
  out[0] = 0x20;
  out[1] = 0xee;
  out[2] = 0xfc;
  return out;
}

/** Wahoo Legacy 0x40: Resistance Mode (`[0x40, val_lsb, val_msb]`, inverted `(1 - pct/100) * 16383`). */
export function encodeWahooSetResistance(pct: number): Uint8Array<ArrayBuffer> {
  const frac = clamp(pct, 0, 100) / 100;
  const raw = clamp(Math.round((1 - frac) * 16383), 0, 16383);
  const buf = new ArrayBuffer(3);
  const view = new DataView(buf);
  view.setUint8(0, 0x40);
  view.setUint16(1, raw, true);
  return new Uint8Array(buf);
}

/** Wahoo Legacy 0x41: Standard (Level) Mode (`[0x41, level 0..9]`). */
export function encodeWahooSetStandardLevel(level: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(2));
  out[0] = 0x41;
  out[1] = clamp(Math.round(level), 0, 9);
  return out;
}

/** Wahoo Legacy 0x42: ERG Target Power (`[0x42, watts_lsb, watts_msb]`, uint16 LE, 1 W). */
export function encodeWahooSetErgPower(watts: number): Uint8Array<ArrayBuffer> {
  const clamped = clamp(Math.round(watts), 0, 2000);
  const buf = new ArrayBuffer(3);
  const view = new DataView(buf);
  view.setUint8(0, 0x42);
  view.setUint16(1, clamped, true);
  return new Uint8Array(buf);
}

/**
 * Wahoo Legacy 0x43: Set Sim Parameters (`[0x43, weight_u16, crr_u16, cw_u16]`).
 * Uses weight * 100 (0.01 kg), crr * 10000, cw * 1000.
 */
export function encodeWahooSetSimParams(
  totalWeightKg: number,
  crr = 0.004,
  cw = 0.51,
): Uint8Array<ArrayBuffer> {
  const buf = new ArrayBuffer(7);
  const view = new DataView(buf);
  view.setUint8(0, 0x43);
  view.setUint16(1, clamp(Math.round(totalWeightKg * 100), 0, 65535), true);
  view.setUint16(3, clamp(Math.round(crr * 10000), 0, 65535), true);
  view.setUint16(5, clamp(Math.round(cw * 1000), 0, 65535), true);
  return new Uint8Array(buf);
}

/**
 * Wahoo Legacy 0x46: Set Sim Grade (`[0x46, grade_lsb, grade_msb]`).
 * Legacy KICKR encoding: `(gradeFraction + 1.0) * 32768`, where gradeFraction = gradePct / 100.
 */
export function encodeWahooSetSimGrade(gradePct: number): Uint8Array<ArrayBuffer> {
  const gradeFrac = clamp(gradePct / 100, -1, 1);
  const raw = clamp(Math.round((gradeFrac + 1.0) * 32768), 0, 65535);
  const buf = new ArrayBuffer(3);
  const view = new DataView(buf);
  view.setUint8(0, 0x46);
  view.setUint16(1, raw, true);
  return new Uint8Array(buf);
}

/**
 * Wahoo Legacy 0x48: Set Wheel Circumference (`[0x48, circ_lsb, circ_msb]`, uint16 LE, 0.1 mm).
 * Example: 2105 mm -> 21050 (0x523A) -> `[0x48, 0x3A, 0x52]`.
 */
export function encodeWahooSetWheelCircumference(
  circumferenceMm: number,
): Uint8Array<ArrayBuffer> {
  const raw = clamp(Math.round(circumferenceMm * 10), 0, 65535);
  const buf = new ArrayBuffer(3);
  const view = new DataView(buf);
  view.setUint8(0, 0x48);
  view.setUint16(1, raw, true);
  return new Uint8Array(buf);
}
