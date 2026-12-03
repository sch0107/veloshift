import type { RideMetrics, RideSample } from '../types';

/** Unix epoch offset (seconds) for Garmin FIT timestamps: 1989-12-31T00:00:00Z. */
export const FIT_EPOCH_UNIX_SEC = 631065600;

export const FIT_HEADER_SIZE = 14;
export const FIT_PROTOCOL_VERSION = 0x20; // Protocol 2.0
export const FIT_PROFILE_VERSION = 2140; // Profile 21.40

// Official Garmin FIT Base Type Identifiers (FIT SDK Table 4-6)
const FIT_BASE_ENUM = 0x00;
const FIT_BASE_UINT8 = 0x02;
const FIT_BASE_SINT16 = 0x83;
const FIT_BASE_UINT16 = 0x84;
const FIT_BASE_UINT32 = 0x86;
const FIT_BASE_UINT32Z = 0x8c;

// Invalid sentinel values per FIT SDK
const FIT_INVALID_UINT8 = 0xff;
const FIT_INVALID_UINT16 = 0xffff;
const FIT_INVALID_SINT16 = 0x7fff;

// Global FIT Message Numbers
export const FIT_MESG_FILE_ID = 0;
export const FIT_MESG_SESSION = 18;
export const FIT_MESG_LAP = 19;
export const FIT_MESG_RECORD = 20;
export const FIT_MESG_EVENT = 21;
export const FIT_MESG_ACTIVITY = 34;

// Official Garmin FIT SDK CRC-16 nibble lookup table
const FIT_CRC_TABLE: readonly number[] = [
  0x0000, 0xcc01, 0xd801, 0x1400,
  0xf001, 0x3c00, 0x2800, 0xe401,
  0xa001, 0x6c00, 0x7800, 0xb401,
  0x5000, 0x9c01, 0x8801, 0x4400,
];

export interface FitEncodeOptions {
  /** Ride start timestamp in Unix ms (falls back to first sample or Date.now()). */
  startTimeMs?: number;
  /** Non-zero device serial number written to file_id (default 0x56530001). */
  serialNumber?: number;
  /** Product ID written to file_id (default 1). */
  productId?: number;
  /** Manufacturer ID written to file_id (default 255 = development). */
  manufacturerId?: number;
}

interface FitFieldDef {
  readonly num: number;
  readonly size: number;
  readonly baseType: number;
}

/**
 * Computes the official Garmin FIT CRC-16 checksum over `bytes[start..end)`.
 * Uses the Garmin FIT SDK nibble lookup table (LSB-first, poly 0xA001, init 0x0000).
 */
export function computeFitCrc16(
  bytes: Uint8Array,
  start = 0,
  end = bytes.length,
): number {
  let crc = 0;
  const clampedStart = Math.max(0, start);
  const clampedEnd = Math.min(bytes.length, end);

  for (let i = clampedStart; i < clampedEnd; i++) {
    const byte = bytes[i];
    let tmp = FIT_CRC_TABLE[crc & 0x0f];
    crc = (crc >> 4) & 0x0fff;
    crc = crc ^ tmp ^ FIT_CRC_TABLE[byte & 0x0f];

    tmp = FIT_CRC_TABLE[crc & 0x0f];
    crc = (crc >> 4) & 0x0fff;
    crc = crc ^ tmp ^ FIT_CRC_TABLE[(byte >> 4) & 0x0f];
  }

  return crc & 0xffff;
}

/**
 * Converts a JavaScript epoch millisecond timestamp to Garmin FIT epoch seconds
 * (seconds since 1989-12-31T00:00:00Z).
 */
export function toFitTimestamp(timestampMs: number): number {
  const unixSec = Math.floor(timestampMs / 1000);
  const fitSec = unixSec - FIT_EPOCH_UNIX_SEC;
  if (!Number.isFinite(fitSec) || fitSec < 0) return 0;
  return Math.min(0xfffffffe, fitSec) >>> 0;
}

class FitBinaryWriter {
  private buf: Uint8Array;
  private view: DataView;
  private offset = 0;

  constructor(initialCapacity = 4096) {
    this.buf = new Uint8Array(initialCapacity);
    this.view = new DataView(this.buf.buffer);
  }

  private ensure(extraBytes: number): void {
    const needed = this.offset + extraBytes;
    if (needed <= this.buf.length) return;
    let nextCapacity = this.buf.length * 2;
    while (nextCapacity < needed) {
      nextCapacity *= 2;
    }
    const nextBuf = new Uint8Array(nextCapacity);
    nextBuf.set(this.buf.subarray(0, this.offset));
    this.buf = nextBuf;
    this.view = new DataView(this.buf.buffer);
  }

  public writeUint8(val: number): void {
    this.ensure(1);
    this.view.setUint8(this.offset, val & 0xff);
    this.offset += 1;
  }

  public writeUint16LE(val: number): void {
    this.ensure(2);
    this.view.setUint16(this.offset, val & 0xffff, true);
    this.offset += 2;
  }

  public writeSint16LE(val: number): void {
    this.ensure(2);
    const clamped = Math.max(-32768, Math.min(32767, Math.round(val)));
    this.view.setInt16(this.offset, clamped, true);
    this.offset += 2;
  }

  public writeUint32LE(val: number): void {
    this.ensure(4);
    this.view.setUint32(this.offset, val >>> 0, true);
    this.offset += 4;
  }

  public writeDefinition(
    localMesgNum: number,
    globalMesgNum: number,
    fields: readonly FitFieldDef[],
  ): void {
    // Definition record header: bit 6 set (0x40), little-endian architecture (0x00)
    this.writeUint8(0x40 | (localMesgNum & 0x0f));
    this.writeUint8(0x00); // reserved
    this.writeUint8(0x00); // architecture: little-endian
    this.writeUint16LE(globalMesgNum);
    this.writeUint8(fields.length);
    for (const f of fields) {
      this.writeUint8(f.num);
      this.writeUint8(f.size);
      this.writeUint8(f.baseType);
    }
  }

  public writeDataHeader(localMesgNum: number): void {
    this.writeUint8(localMesgNum & 0x0f);
  }

  public toUint8Array(): Uint8Array {
    return this.buf.slice(0, this.offset);
  }
}

function clampUint8(value: number | null, fallback = FIT_INVALID_UINT8): number {
  if (value === null || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(254, Math.round(value)));
}

function clampUint16(value: number | null, fallback = FIT_INVALID_UINT16): number {
  if (value === null || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(65534, Math.round(value)));
}

function clampSint16(value: number | null, fallback = FIT_INVALID_SINT16): number {
  if (value === null || !Number.isFinite(value)) return fallback;
  return Math.max(-32767, Math.min(32766, Math.round(value)));
}

function clampUint32(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.min(0xfffffffe, Math.round(value)) >>> 0;
}

// Local Message Slot Assignments
const LOCAL_FILE_ID = 0;
const LOCAL_EVENT = 1;
const LOCAL_RECORD = 2;
const LOCAL_LAP = 3;
const LOCAL_SESSION = 4;
const LOCAL_ACTIVITY = 5;

const FILE_ID_FIELDS: readonly FitFieldDef[] = [
  { num: 0, size: 1, baseType: FIT_BASE_ENUM }, // type = 4 (activity)
  { num: 1, size: 2, baseType: FIT_BASE_UINT16 }, // manufacturer
  { num: 2, size: 2, baseType: FIT_BASE_UINT16 }, // product
  { num: 3, size: 4, baseType: FIT_BASE_UINT32Z }, // serial_number
  { num: 4, size: 4, baseType: FIT_BASE_UINT32 }, // time_created
];

const EVENT_FIELDS: readonly FitFieldDef[] = [
  { num: 253, size: 4, baseType: FIT_BASE_UINT32 }, // timestamp
  { num: 0, size: 1, baseType: FIT_BASE_ENUM }, // event (0 = timer)
  { num: 1, size: 1, baseType: FIT_BASE_ENUM }, // event_type (0 = start, 4 = stop_all)
  { num: 4, size: 1, baseType: FIT_BASE_UINT8 }, // event_group
];

const RECORD_FIELDS: readonly FitFieldDef[] = [
  { num: 253, size: 4, baseType: FIT_BASE_UINT32 }, // timestamp
  { num: 5, size: 4, baseType: FIT_BASE_UINT32 }, // distance (scale 100 -> cm)
  { num: 6, size: 2, baseType: FIT_BASE_UINT16 }, // speed (scale 1000 -> mm/s)
  { num: 3, size: 1, baseType: FIT_BASE_UINT8 }, // heart_rate (bpm)
  { num: 4, size: 1, baseType: FIT_BASE_UINT8 }, // cadence (rpm)
  { num: 7, size: 2, baseType: FIT_BASE_UINT16 }, // power (watts)
  { num: 9, size: 2, baseType: FIT_BASE_SINT16 }, // grade (scale 100 -> 0.01%)
];

const LAP_FIELDS: readonly FitFieldDef[] = [
  { num: 253, size: 4, baseType: FIT_BASE_UINT32 }, // timestamp
  { num: 0, size: 1, baseType: FIT_BASE_ENUM }, // event (9 = lap)
  { num: 1, size: 1, baseType: FIT_BASE_ENUM }, // event_type (1 = stop)
  { num: 2, size: 4, baseType: FIT_BASE_UINT32 }, // start_time
  { num: 7, size: 4, baseType: FIT_BASE_UINT32 }, // total_elapsed_time (ms)
  { num: 8, size: 4, baseType: FIT_BASE_UINT32 }, // total_timer_time (ms)
  { num: 9, size: 4, baseType: FIT_BASE_UINT32 }, // total_distance (cm)
  { num: 15, size: 1, baseType: FIT_BASE_UINT8 }, // avg_heart_rate
  { num: 16, size: 1, baseType: FIT_BASE_UINT8 }, // max_heart_rate
  { num: 17, size: 1, baseType: FIT_BASE_UINT8 }, // avg_cadence
  { num: 19, size: 2, baseType: FIT_BASE_UINT16 }, // avg_power
  { num: 20, size: 2, baseType: FIT_BASE_UINT16 }, // max_power
  { num: 24, size: 1, baseType: FIT_BASE_ENUM }, // lap_trigger (7 = session_end)
  { num: 25, size: 1, baseType: FIT_BASE_ENUM }, // sport (2 = cycling)
];

const SESSION_FIELDS: readonly FitFieldDef[] = [
  { num: 253, size: 4, baseType: FIT_BASE_UINT32 }, // timestamp
  { num: 0, size: 1, baseType: FIT_BASE_ENUM }, // event (9 = lap)
  { num: 1, size: 1, baseType: FIT_BASE_ENUM }, // event_type (1 = stop)
  { num: 2, size: 4, baseType: FIT_BASE_UINT32 }, // start_time
  { num: 5, size: 1, baseType: FIT_BASE_ENUM }, // sport (2 = cycling)
  { num: 6, size: 1, baseType: FIT_BASE_ENUM }, // sub_sport (6 = indoor_cycling)
  { num: 7, size: 4, baseType: FIT_BASE_UINT32 }, // total_elapsed_time (ms)
  { num: 8, size: 4, baseType: FIT_BASE_UINT32 }, // total_timer_time (ms)
  { num: 9, size: 4, baseType: FIT_BASE_UINT32 }, // total_distance (cm)
  { num: 16, size: 1, baseType: FIT_BASE_UINT8 }, // avg_heart_rate
  { num: 17, size: 1, baseType: FIT_BASE_UINT8 }, // max_heart_rate
  { num: 18, size: 1, baseType: FIT_BASE_UINT8 }, // avg_cadence
  { num: 20, size: 2, baseType: FIT_BASE_UINT16 }, // avg_power
  { num: 21, size: 2, baseType: FIT_BASE_UINT16 }, // max_power
  { num: 25, size: 2, baseType: FIT_BASE_UINT16 }, // first_lap_index (0)
  { num: 26, size: 2, baseType: FIT_BASE_UINT16 }, // num_laps (1)
  { num: 34, size: 2, baseType: FIT_BASE_UINT16 }, // normalized_power (W)
  { num: 35, size: 2, baseType: FIT_BASE_UINT16 }, // training_stress_score (0.1 TSS)
  { num: 36, size: 2, baseType: FIT_BASE_UINT16 }, // intensity_factor (0.001 IF)
  { num: 48, size: 4, baseType: FIT_BASE_UINT32 }, // total_work (J)
];

const ACTIVITY_FIELDS: readonly FitFieldDef[] = [
  { num: 253, size: 4, baseType: FIT_BASE_UINT32 }, // timestamp
  { num: 0, size: 4, baseType: FIT_BASE_UINT32 }, // total_timer_time (ms)
  { num: 1, size: 2, baseType: FIT_BASE_UINT16 }, // num_sessions (1)
  { num: 2, size: 1, baseType: FIT_BASE_ENUM }, // type (0 = manual)
  { num: 3, size: 1, baseType: FIT_BASE_ENUM }, // event (26 = activity)
  { num: 4, size: 1, baseType: FIT_BASE_ENUM }, // event_type (1 = stop)
];

/**
 * Encodes a VeloShift indoor cycling ride into a spec-compliant binary Garmin `.fit`
 * Activity file (Protocol 2.0, Profile 21.40, 14-byte header with CRC-16,
 * little-endian messages, and trailing 2-byte FIT CRC-16).
 */
export function encodeFitFile(
  samples: readonly RideSample[],
  metrics: RideMetrics,
  options: FitEncodeOptions = {},
): Uint8Array {
  const startTimeMs =
    options.startTimeMs ??
    (samples.length > 0 ? samples[0].timestampMs : Date.now());
  const endTimeMs =
    samples.length > 0
      ? Math.max(startTimeMs, samples[samples.length - 1].timestampMs)
      : startTimeMs + Math.round(metrics.elapsedSec * 1000);

  const startFitTs = toFitTimestamp(startTimeMs);
  const endFitTs = Math.max(startFitTs, toFitTimestamp(endTimeMs));
  const serialNumber = options.serialNumber ?? 0x56530001;
  const manufacturerId = options.manufacturerId ?? 255; // development
  const productId = options.productId ?? 1;

  const elapsedMs = clampUint32(metrics.elapsedSec * 1000);
  const timerMs = clampUint32(
    (metrics.movingSec > 0 ? metrics.movingSec : metrics.elapsedSec) * 1000,
  );
  const totalDistanceCm = clampUint32(metrics.distanceMeters * 100);
  const totalWorkJ = clampUint32(metrics.workKj * 1000);

  const dataWriter = new FitBinaryWriter(Math.max(512, samples.length * 20 + 256));

  // 1. file_id (Global Mesg 0)
  dataWriter.writeDefinition(LOCAL_FILE_ID, FIT_MESG_FILE_ID, FILE_ID_FIELDS);
  dataWriter.writeDataHeader(LOCAL_FILE_ID);
  dataWriter.writeUint8(4); // type = 4 (Activity)
  dataWriter.writeUint16LE(manufacturerId);
  dataWriter.writeUint16LE(productId);
  dataWriter.writeUint32LE(serialNumber);
  dataWriter.writeUint32LE(startFitTs);

  // 2. event: timer start (Global Mesg 21)
  dataWriter.writeDefinition(LOCAL_EVENT, FIT_MESG_EVENT, EVENT_FIELDS);
  dataWriter.writeDataHeader(LOCAL_EVENT);
  dataWriter.writeUint32LE(startFitTs);
  dataWriter.writeUint8(0); // event = timer
  dataWriter.writeUint8(0); // event_type = start
  dataWriter.writeUint8(0); // event_group = 0

  // 3. record stream (Global Mesg 20)
  if (samples.length > 0) {
    dataWriter.writeDefinition(LOCAL_RECORD, FIT_MESG_RECORD, RECORD_FIELDS);
    for (const s of samples) {
      dataWriter.writeDataHeader(LOCAL_RECORD);
      dataWriter.writeUint32LE(toFitTimestamp(s.timestampMs));
      dataWriter.writeUint32LE(clampUint32(s.distanceMeters * 100));
      dataWriter.writeUint16LE(clampUint16((s.speedKmh / 3.6) * 1000));
      dataWriter.writeUint8(clampUint8(s.heartRateBpm));
      dataWriter.writeUint8(clampUint8(s.cadenceRpm, 0));
      dataWriter.writeUint16LE(clampUint16(s.powerWatts, 0));
      dataWriter.writeSint16LE(clampSint16(s.gradePct * 100, 0));
    }
  }

  // 4. event: timer stop_all (Global Mesg 21)
  dataWriter.writeDataHeader(LOCAL_EVENT);
  dataWriter.writeUint32LE(endFitTs);
  dataWriter.writeUint8(0); // event = timer
  dataWriter.writeUint8(4); // event_type = stop_all
  dataWriter.writeUint8(0); // event_group = 0

  // 5. lap (Global Mesg 19)
  dataWriter.writeDefinition(LOCAL_LAP, FIT_MESG_LAP, LAP_FIELDS);
  dataWriter.writeDataHeader(LOCAL_LAP);
  dataWriter.writeUint32LE(endFitTs);
  dataWriter.writeUint8(9); // event = lap
  dataWriter.writeUint8(1); // event_type = stop
  dataWriter.writeUint32LE(startFitTs);
  dataWriter.writeUint32LE(elapsedMs);
  dataWriter.writeUint32LE(timerMs);
  dataWriter.writeUint32LE(totalDistanceCm);
  dataWriter.writeUint8(clampUint8(metrics.avgHeartRateBpm));
  dataWriter.writeUint8(clampUint8(metrics.maxHeartRateBpm));
  dataWriter.writeUint8(clampUint8(metrics.avgCadenceRpm, 0));
  dataWriter.writeUint16LE(clampUint16(metrics.avgPowerWatts, 0));
  dataWriter.writeUint16LE(clampUint16(metrics.maxPowerWatts, 0));
  dataWriter.writeUint8(7); // lap_trigger = session_end
  dataWriter.writeUint8(2); // sport = cycling

  // 6. session (Global Mesg 18)
  dataWriter.writeDefinition(LOCAL_SESSION, FIT_MESG_SESSION, SESSION_FIELDS);
  dataWriter.writeDataHeader(LOCAL_SESSION);
  dataWriter.writeUint32LE(endFitTs);
  dataWriter.writeUint8(9); // event = lap
  dataWriter.writeUint8(1); // event_type = stop
  dataWriter.writeUint32LE(startFitTs);
  dataWriter.writeUint8(2); // sport = cycling
  dataWriter.writeUint8(6); // sub_sport = indoor_cycling
  dataWriter.writeUint32LE(elapsedMs);
  dataWriter.writeUint32LE(timerMs);
  dataWriter.writeUint32LE(totalDistanceCm);
  dataWriter.writeUint8(clampUint8(metrics.avgHeartRateBpm));
  dataWriter.writeUint8(clampUint8(metrics.maxHeartRateBpm));
  dataWriter.writeUint8(clampUint8(metrics.avgCadenceRpm, 0));
  dataWriter.writeUint16LE(clampUint16(metrics.avgPowerWatts, 0));
  dataWriter.writeUint16LE(clampUint16(metrics.maxPowerWatts, 0));
  dataWriter.writeUint16LE(0); // first_lap_index
  dataWriter.writeUint16LE(1); // num_laps
  dataWriter.writeUint16LE(clampUint16(metrics.normalizedPowerWatts, 0));
  dataWriter.writeUint16LE(clampUint16(metrics.tss * 10, 0));
  dataWriter.writeUint16LE(clampUint16(metrics.intensityFactor * 1000, 0));
  dataWriter.writeUint32LE(totalWorkJ);

  // 7. activity (Global Mesg 34)
  dataWriter.writeDefinition(LOCAL_ACTIVITY, FIT_MESG_ACTIVITY, ACTIVITY_FIELDS);
  dataWriter.writeDataHeader(LOCAL_ACTIVITY);
  dataWriter.writeUint32LE(endFitTs);
  dataWriter.writeUint32LE(timerMs);
  dataWriter.writeUint16LE(1); // num_sessions
  dataWriter.writeUint8(0); // type = manual
  dataWriter.writeUint8(26); // event = activity
  dataWriter.writeUint8(1); // event_type = stop

  const dataBytes = dataWriter.toUint8Array();
  const dataSize = dataBytes.length;

  // Assemble complete FIT file: 14-byte header + data section + 2-byte trailer CRC
  const totalBytes = FIT_HEADER_SIZE + dataSize + 2;
  const output = new Uint8Array(totalBytes);
  const headerView = new DataView(output.buffer);

  output[0] = FIT_HEADER_SIZE;
  output[1] = FIT_PROTOCOL_VERSION;
  headerView.setUint16(2, FIT_PROFILE_VERSION, true);
  headerView.setUint32(4, dataSize, true);
  // ASCII ".FIT"
  output[8] = 0x2e;
  output[9] = 0x46;
  output[10] = 0x49;
  output[11] = 0x54;

  // Header CRC covers bytes 0..11
  const headerCrc = computeFitCrc16(output, 0, 12);
  headerView.setUint16(12, headerCrc, true);

  // Copy record data payload
  output.set(dataBytes, FIT_HEADER_SIZE);

  // File trailer CRC covers bytes 0..(14 + dataSize - 1)
  // (Equivalently bytes 14..(14 + dataSize - 1) since CRC over 0..13 == 0)
  const fileCrc = computeFitCrc16(output, 0, FIT_HEADER_SIZE + dataSize);
  headerView.setUint16(FIT_HEADER_SIZE + dataSize, fileCrc, true);

  return output;
}
