import { describe, expect, it } from 'vitest';
import type { RideMetrics, RideSample } from '../../types';
import {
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
} from '../fitEncoder';
import {
  buildCsvString,
  buildTcxXml,
  exportRideFile,
} from '../tcxEncoder';

interface DecodedFitMessage {
  globalMesgNum: number;
  fields: Record<number, number>;
}

/**
 * Independent little-endian FIT binary decoder used to verify strict
 * byte-for-byte compliance of encodeFitFile() output.
 */
function decodeFitBinary(bytes: Uint8Array): {
  headerSize: number;
  protocolVersion: number;
  profileVersion: number;
  dataSize: number;
  signature: string;
  headerCrc: number;
  trailerCrc: number;
  messages: DecodedFitMessage[];
} {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const headerSize = view.getUint8(0);
  const protocolVersion = view.getUint8(1);
  const profileVersion = view.getUint16(2, true);
  const dataSize = view.getUint32(4, true);
  const signature = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
  const headerCrc = view.getUint16(12, true);
  const trailerCrc = view.getUint16(headerSize + dataSize, true);

  interface LocalDef {
    globalMesgNum: number;
    fields: Array<{ num: number; size: number; baseType: number }>;
  }

  const localDefs = new Map<number, LocalDef>();
  const messages: DecodedFitMessage[] = [];
  let offset = headerSize;
  const dataEnd = headerSize + dataSize;

  while (offset < dataEnd) {
    const header = view.getUint8(offset++);
    const isDefinition = (header & 0x40) !== 0;
    const localNum = header & 0x0f;

    if (isDefinition) {
      offset += 1; // reserved
      const arch = view.getUint8(offset++);
      expect(arch).toBe(0); // little-endian
      const globalMesgNum = view.getUint16(offset, true);
      offset += 2;
      const numFields = view.getUint8(offset++);
      const fields: Array<{ num: number; size: number; baseType: number }> = [];
      for (let i = 0; i < numFields; i++) {
        const num = view.getUint8(offset++);
        const size = view.getUint8(offset++);
        const baseType = view.getUint8(offset++);
        fields.push({ num, size, baseType });
      }
      localDefs.set(localNum, { globalMesgNum, fields });
    } else {
      const def = localDefs.get(localNum);
      if (!def) {
        throw new Error(`Encountered data message for undefined local slot ${localNum}`);
      }
      const fields: Record<number, number> = {};
      for (const f of def.fields) {
        if (f.size === 1) {
          fields[f.num] = view.getUint8(offset);
        } else if (f.size === 2) {
          fields[f.num] =
            f.baseType === 0x83
              ? view.getInt16(offset, true)
              : view.getUint16(offset, true);
        } else if (f.size === 4) {
          fields[f.num] = view.getUint32(offset, true);
        }
        offset += f.size;
      }
      messages.push({ globalMesgNum: def.globalMesgNum, fields });
    }
  }

  expect(offset).toBe(dataEnd);

  return {
    headerSize,
    protocolVersion,
    profileVersion,
    dataSize,
    signature,
    headerCrc,
    trailerCrc,
    messages,
  };
}

const BASE_MS = Date.UTC(2026, 6, 15, 8, 30, 0);

const SAMPLE_RIDE: RideSample[] = [
  {
    timestampMs: BASE_MS,
    elapsedSec: 1,
    powerWatts: 210,
    cadenceRpm: 88,
    speedKmh: 32.4, // 9.000 m/s -> 9000 mm/s
    heartRateBpm: 148,
    distanceMeters: 9.0,
    gradePct: 4.5, // +450
    virtualGear: 12,
    mode: 'VIRTUAL_SHIFT',
  },
  {
    timestampMs: BASE_MS + 1000,
    elapsedSec: 2,
    powerWatts: 260,
    cadenceRpm: 92,
    speedKmh: 36.0, // 10.000 m/s -> 10000 mm/s
    heartRateBpm: null, // tests FIT 0xFF invalid sentinel
    distanceMeters: 19.0,
    gradePct: -2.25, // -225 (signed sint16!)
    virtualGear: 14,
    mode: 'ERG',
  },
];

const SAMPLE_METRICS: RideMetrics = {
  elapsedSec: 2,
  movingSec: 2,
  distanceMeters: 19.0,
  avgPowerWatts: 235,
  maxPowerWatts: 260,
  normalizedPowerWatts: 240,
  intensityFactor: 0.96,
  tss: 0.1,
  workKj: 0.5,
  avgCadenceRpm: 90,
  avgHeartRateBpm: 148,
  maxHeartRateBpm: 148,
};

describe('fitEncoder (Garmin Binary .FIT Activity)', () => {
  it('computes exact FIT CRC-16 and detects any single-bit corruption', () => {
    // Known CRC-16/ARC nibble-table test vectors
    expect(computeFitCrc16(new Uint8Array([0x00]))).toBe(0x0000);
    expect(computeFitCrc16(new Uint8Array([0x01]))).toBe(0xc0c1);

    const ascii123456789 = new TextEncoder().encode('123456789');
    // Standard CRC-16/ARC ("123456789") = 0xBB3D
    expect(computeFitCrc16(ascii123456789)).toBe(0xbb3d);
  });

  it('produces a strictly spec-compliant binary .fit file with valid header, trailer CRCs, and decoded messages', () => {
    const bytes = encodeFitFile(SAMPLE_RIDE, SAMPLE_METRICS, { startTimeMs: BASE_MS });
    const parsed = decodeFitBinary(bytes);

    // 1. Verify 14-byte FIT header
    expect(parsed.headerSize).toBe(FIT_HEADER_SIZE);
    expect(parsed.protocolVersion).toBe(FIT_PROTOCOL_VERSION);
    expect(parsed.profileVersion).toBe(FIT_PROFILE_VERSION);
    expect(parsed.signature).toBe('.FIT');
    expect(bytes.length).toBe(FIT_HEADER_SIZE + parsed.dataSize + 2);

    // 2. Verify header CRC-16 (bytes 0..11) and file trailer CRC-16
    expect(parsed.headerCrc).toBe(computeFitCrc16(bytes, 0, 12));
    // Whole-file CRC up to trailer equals data-only CRC (mathematical FIT identity)
    expect(parsed.trailerCrc).toBe(computeFitCrc16(bytes, 0, FIT_HEADER_SIZE + parsed.dataSize));
    expect(parsed.trailerCrc).toBe(
      computeFitCrc16(bytes, FIT_HEADER_SIZE, FIT_HEADER_SIZE + parsed.dataSize),
    );
    // Running CRC over the entire file including trailer yields 0x0000
    expect(computeFitCrc16(bytes, 0, bytes.length)).toBe(0x0000);

    // Flipping a single bit inside data section breaks file CRC
    const corrupted = bytes.slice();
    corrupted[FIT_HEADER_SIZE + 5] ^= 0x01;
    expect(computeFitCrc16(corrupted, 0, corrupted.length)).not.toBe(0x0000);

    // 3. Verify every required Garmin Activity message & field scaling
    const fileId = parsed.messages.find((m) => m.globalMesgNum === FIT_MESG_FILE_ID);
    expect(fileId?.fields[0]).toBe(4); // type = Activity
    expect(fileId?.fields[1]).toBe(255); // manufacturer = development
    expect(fileId?.fields[4]).toBe(toFitTimestamp(BASE_MS));

    const events = parsed.messages.filter((m) => m.globalMesgNum === FIT_MESG_EVENT);
    expect(events).toHaveLength(2);
    expect(events[0].fields[0]).toBe(0); // timer
    expect(events[0].fields[1]).toBe(0); // start
    expect(events[1].fields[1]).toBe(4); // stop_all

    const records = parsed.messages.filter((m) => m.globalMesgNum === FIT_MESG_RECORD);
    expect(records).toHaveLength(2);
    expect(records[0].fields[253]).toBe(toFitTimestamp(BASE_MS));
    expect(records[0].fields[5]).toBe(900); // 9.00 m -> 900 cm
    expect(records[0].fields[6]).toBe(9000); // 9.0 m/s -> 9000 mm/s
    expect(records[0].fields[3]).toBe(148); // HR
    expect(records[0].fields[4]).toBe(88); // Cadence
    expect(records[0].fields[7]).toBe(210); // Power
    expect(records[0].fields[9]).toBe(450); // +4.50% grade

    expect(records[1].fields[3]).toBe(0xff); // null HR -> FIT invalid uint8
    expect(records[1].fields[7]).toBe(260);
    expect(records[1].fields[9]).toBe(-225); // negative sint16 grade (-2.25%)

    const lap = parsed.messages.find((m) => m.globalMesgNum === FIT_MESG_LAP);
    expect(lap?.fields[7]).toBe(2000); // elapsed ms
    expect(lap?.fields[9]).toBe(1900); // distance cm
    expect(lap?.fields[19]).toBe(235); // avg power
    expect(lap?.fields[20]).toBe(260); // max power
    expect(lap?.fields[25]).toBe(2); // sport = cycling

    const session = parsed.messages.find((m) => m.globalMesgNum === FIT_MESG_SESSION);
    expect(session?.fields[5]).toBe(2); // sport = cycling
    expect(session?.fields[6]).toBe(6); // sub_sport = indoor_cycling
    expect(session?.fields[34]).toBe(240); // NP
    expect(session?.fields[36]).toBe(960); // IF * 1000
    expect(session?.fields[48]).toBe(500); // total_work Joules

    const activity = parsed.messages.find((m) => m.globalMesgNum === FIT_MESG_ACTIVITY);
    expect(activity?.fields[1]).toBe(1); // num_sessions = 1
    expect(activity?.fields[2]).toBe(0); // manual
    expect(activity?.fields[3]).toBe(26); // activity event
    expect(activity?.fields[4]).toBe(1); // stop
  });

  it('produces a valid minimal .fit file even with zero samples', () => {
    const emptyMetrics: RideMetrics = {
      elapsedSec: 0,
      movingSec: 0,
      distanceMeters: 0,
      avgPowerWatts: 0,
      maxPowerWatts: 0,
      normalizedPowerWatts: 0,
      intensityFactor: 0,
      tss: 0,
      workKj: 0,
      avgCadenceRpm: 0,
      avgHeartRateBpm: null,
      maxHeartRateBpm: null,
    };
    const bytes = encodeFitFile([], emptyMetrics, { startTimeMs: BASE_MS });
    expect(computeFitCrc16(bytes)).toBe(0x0000);
    const parsed = decodeFitBinary(bytes);
    expect(parsed.signature).toBe('.FIT');
    expect(parsed.messages.filter((m) => m.globalMesgNum === FIT_MESG_RECORD)).toHaveLength(0);
    expect(parsed.messages.some((m) => m.globalMesgNum === FIT_MESG_ACTIVITY)).toBe(true);
  });
});

describe('tcxEncoder (.tcx, .csv, .json, and exportRideFile)', () => {
  it('generates valid Garmin Training Center XML with ns3:TPX Watts/Speed and optional HR', () => {
    const xml = buildTcxXml(SAMPLE_RIDE, SAMPLE_METRICS, {
      startTimeMs: BASE_MS,
      workoutName: 'Sweet Spot & Sprints <2026>',
    });

    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain('<Activity Sport="Biking">');
    expect(xml).toContain('<Notes>Sweet Spot &amp; Sprints &lt;2026&gt;</Notes>');
    // Garmin TrainingCenterDatabasev2.xsd requires <Notes> after </Lap> and before <Creator>
    const lapCloseIdx = xml.indexOf('</Lap>');
    const notesIdx = xml.indexOf('<Notes>');
    const creatorIdx = xml.indexOf('<Creator xsi:type="Device_t">');
    expect(lapCloseIdx).toBeGreaterThan(-1);
    expect(notesIdx).toBeGreaterThan(lapCloseIdx);
    expect(creatorIdx).toBeGreaterThan(notesIdx);
    expect(xml).toContain('<UnitId>0</UnitId>');
    expect(xml).toContain('<ProductID>0</ProductID>');
    expect(xml).toContain('<VersionMajor>1</VersionMajor>');
    expect(xml).toContain('<VersionMinor>0</VersionMinor>');
    expect(xml).toContain('<ns3:Watts>210</ns3:Watts>');
    expect(xml).toContain('<ns3:Speed>9.000</ns3:Speed>');
    expect(xml).toContain('<ns3:Watts>260</ns3:Watts>');
    expect(xml).toContain('<ns3:AvgWatts>235</ns3:AvgWatts>');
    // First trackpoint has HR 148, second has null -> only 1 Trackpoint HeartRateBpm block
    expect(xml.match(/<HeartRateBpm>/g)).toHaveLength(1);
    expect(xml).toContain('<Name>VeloShift</Name>');
  });

  it('generates clean CSV rows and exports all 4 formats cleanly via exportRideFile', () => {
    const csv = buildCsvString(SAMPLE_RIDE);
    const lines = csv.trim().split('\n');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain('power_watts,cadence_rpm,speed_kmh,heart_rate_bpm');
    expect(lines[1]).toContain(',210,88,32.40,148,');
    expect(lines[2]).toContain(',260,92,36.00,,');

    const fit = exportRideFile('fit', SAMPLE_RIDE, SAMPLE_METRICS, { startTimeMs: BASE_MS });
    expect(fit.filename).toMatch(/^veloshift-\d{8}-\d{6}\.fit$/);
    expect(fit.format).toBe('fit');
    expect(computeFitCrc16(fit.data)).toBe(0x0000);

    const tcx = exportRideFile('tcx', SAMPLE_RIDE, SAMPLE_METRICS, { startTimeMs: BASE_MS });
    expect(tcx.filename).toMatch(/\.tcx$/);
    expect(new TextDecoder().decode(tcx.data)).toContain('<TrainingCenterDatabase');

    const csvFile = exportRideFile('csv', SAMPLE_RIDE, SAMPLE_METRICS, { startTimeMs: BASE_MS });
    expect(csvFile.filename).toMatch(/\.csv$/);
    expect(csvFile.sampleCount).toBe(2);

    const jsonFile = exportRideFile('json', SAMPLE_RIDE, SAMPLE_METRICS, { startTimeMs: BASE_MS });
    expect(jsonFile.filename).toMatch(/\.json$/);
    const parsed = JSON.parse(new TextDecoder().decode(jsonFile.data)) as {
      generator: string;
      samples: RideSample[];
    };
    expect(parsed.generator).toBe('VeloShift');
    expect(parsed.samples).toHaveLength(2);
  });
});
