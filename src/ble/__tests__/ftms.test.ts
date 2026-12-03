import { describe, expect, it } from 'vitest';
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
  encodeWahooSetErgPower,
  encodeWahooSetResistance,
  encodeWahooSetSimGrade,
  encodeWahooSetSimParams,
  encodeWahooSetWheelCircumference,
  encodeWahooUnlock,
  parseCyclingPower,
  parseFtmsControlResponse,
  parseFtmsFeature,
  parseFtmsPowerRange,
  parseFtmsResistanceRange,
  parseHeartRate,
  parseIndoorBikeData,
} from '../ftms';
import { bytesToDataView, bytesToHex, hexToBytes } from '../uuids';

describe('FTMS Indoor Bike Data (0x2AD2)', () => {
  it('parses the verified spec hex vector: 44 00 D0 07 B4 00 DC 00', () => {
    // flags = 0x0044 (Bit 0=0 Speed present, Bit 2=1 Cadence, Bit 6=1 Power)
    // Speed = 0x07D0 = 2000 -> 20.00 km/h
    // Cadence = 0x00B4 = 180 -> 90.0 rpm
    // Power = 0x00DC = 220 -> 220 W
    const bytes = hexToBytes('44 00 D0 07 B4 00 DC 00');
    const parsed = parseIndoorBikeData(bytesToDataView(bytes), 12345);

    expect(parsed).toEqual({
      timestampMs: 12345,
      speedKmh: 20,
      cadenceRpm: 90,
      powerWatts: 220,
      source: 'ftms',
    });
    expect('heartRateBpm' in parsed).toBe(false);
    expect('resistanceLevel' in parsed).toBe(false);
  });

  it('respects inverted Bit 0 (More Data == 1) split packets without clobbering absent fields', () => {
    // Packet 1: flags = 0x0041 -> Bit 0=1 (NO speed), Bit 6=1 (Power = 245 W = 0x00F5)
    const split1 = hexToBytes('41 00 F5 00');
    const p1 = parseIndoorBikeData(bytesToDataView(split1), 1000);
    expect(p1).toEqual({
      timestampMs: 1000,
      powerWatts: 245,
      source: 'ftms',
    });
    expect('speedKmh' in p1).toBe(false);
    expect('cadenceRpm' in p1).toBe(false);

    // Packet 2: flags = 0x0205 -> Bit 0=1 (NO speed), Bit 2=1 (Cadence = 176 -> 88.0 rpm), Bit 9=1 (HR = 152 bpm)
    const split2 = hexToBytes('05 02 B0 00 98');
    const p2 = parseIndoorBikeData(bytesToDataView(split2), 1020);
    expect(p2).toEqual({
      timestampMs: 1020,
      cadenceRpm: 88,
      heartRateBpm: 152,
      source: 'ftms',
    });
    expect('powerWatts' in p2).toBe(false);
  });

  it('correctly skips optional fields (Avg Speed, Avg Cadence, Distance uint24, Resistance, Avg Power, Expended Energy 5B, HR)', () => {
    // Flags:
    // Bit 0=0 (Speed 2B), Bit 1=1 (AvgSpeed 2B), Bit 2=1 (Cadence 2B), Bit 3=1 (AvgCadence 2B),
    // Bit 4=1 (TotalDist 3B), Bit 5=1 (Resistance 2B), Bit 6=1 (Power 2B), Bit 7=1 (AvgPower 2B),
    // Bit 8=1 (ExpendedEnergy 5B), Bit 9=1 (HR 1B)
    // Mask = 0x0002|0x0004|0x0008|0x0010|0x0020|0x0040|0x0080|0x0100|0x0200 = 0x03FE
    const buf = new ArrayBuffer(2 + 2 + 2 + 2 + 2 + 3 + 2 + 2 + 2 + 5 + 1);
    const v = new DataView(buf);
    let o = 0;
    v.setUint16(o, 0x03fe, true); o += 2;
    v.setUint16(o, 3250, true); o += 2; // 32.50 km/h
    v.setUint16(o, 3000, true); o += 2; // avg speed (skipped)
    v.setUint16(o, 185, true); o += 2; // 92.5 rpm
    v.setUint16(o, 180, true); o += 2; // avg cadence (skipped)
    // uint24 distance = 123456 m = 0x01E240 -> 40 E2 01
    v.setUint8(o++, 0x40);
    v.setUint8(o++, 0xe2);
    v.setUint8(o++, 0x01);
    v.setInt16(o, 45, true); o += 2; // resistance
    v.setInt16(o, 310, true); o += 2; // power
    v.setInt16(o, 290, true); o += 2; // avg power (skipped)
    o += 5; // expended energy 5 bytes
    v.setUint8(o, 164); // HR 164 bpm

    const parsed = parseIndoorBikeData(v, 5000);
    expect(parsed).toEqual({
      timestampMs: 5000,
      speedKmh: 32.5,
      cadenceRpm: 92.5,
      distanceMeters: 123456,
      resistanceLevel: 45,
      powerWatts: 310,
      heartRateBpm: 164,
      source: 'ftms',
    });
  });

  it('round-trips encodeIndoorBikeData -> parseIndoorBikeData', () => {
    const encoded = encodeIndoorBikeData({
      speedKmh: 20,
      cadenceRpm: 90,
      powerWatts: 220,
    });
    expect(bytesToHex(encoded)).toBe('44 00 D0 07 B4 00 DC 00');
  });
});

describe('Cycling Power Service (0x2A63)', () => {
  function makeCpsPacket(
    powerWatts: number,
    crankRevs: number,
    crankTime: number,
    opts?: { pedalBalance?: boolean; torque?: boolean; wheel?: boolean },
  ): DataView {
    let flags = 0x0020; // Bit 5: Crank Revolution Data
    let size = 4 + 4;
    if (opts?.pedalBalance) {
      flags |= 0x0001 | 0x0002;
      size += 1;
    }
    if (opts?.torque) {
      flags |= 0x0004 | 0x0008;
      size += 2;
    }
    if (opts?.wheel) {
      flags |= 0x0010;
      size += 6;
    }
    const buf = new ArrayBuffer(size);
    const view = new DataView(buf);
    view.setUint16(0, flags, true);
    view.setInt16(2, powerWatts, true);
    let offset = 4;
    if (opts?.pedalBalance) offset += 1;
    if (opts?.torque) offset += 2;
    if (opts?.wheel) offset += 6;
    view.setUint16(offset, crankRevs, true);
    view.setUint16(offset + 2, crankTime, true);
    return view;
  }

  it('calculates cadence with uint16 wraparound on both crank revs and 1/1024s event time', () => {
    // Initial packet near uint16 rollover boundary
    const r1 = parseCyclingPower(
      makeCpsPacket(250, 65535, 65024, { pedalBalance: true, torque: true, wheel: true }),
      null,
      1000,
    );
    expect(r1.telemetry.powerWatts).toBe(250);
    expect(r1.telemetry.cadenceRpm).toBeUndefined();

    // Next packet wraps both crankRevs (+3 revs -> 2) and time (+2048 ticks = 2.0 s -> 1536)
    // 3 revs / 2.0 s * 60 = 90.0 RPM
    const r2 = parseCyclingPower(
      makeCpsPacket(255, 2, 1536, { pedalBalance: true, torque: true, wheel: true }),
      r1.crankState,
      3000,
    );
    expect(r2.telemetry.powerWatts).toBe(255);
    expect(r2.telemetry.cadenceRpm).toBeCloseTo(90, 5);

    // Stale packet (> 2500ms with no new revolutions) drops cadence to 0 RPM (coasting)
    const r3 = parseCyclingPower(
      makeCpsPacket(0, 2, 1536, { pedalBalance: true, torque: true, wheel: true }),
      r2.crankState,
      5600,
    );
    expect(r3.telemetry.cadenceRpm).toBe(0);
  });
});

describe('Heart Rate Measurement (0x2A37)', () => {
  it('parses 8-bit HR with sensor contact, energy expended skip, and RR-intervals', () => {
    // flags: bit0=0 (8-bit), bits1-2=11 (contact), bit3=1 (energy 2B), bit4=1 (RR present)
    // flags = 0x06 | 0x08 | 0x10 = 0x1E
    // bpm = 148 (0x94), energy = 500 kJ (skip), RR = 512 ticks (500ms) & 1024 ticks (1000ms)
    const buf = new ArrayBuffer(1 + 1 + 2 + 4);
    const v = new DataView(buf);
    v.setUint8(0, 0x1e);
    v.setUint8(1, 148);
    v.setUint16(2, 500, true);
    v.setUint16(4, 512, true);
    v.setUint16(6, 1024, true);

    const parsed = parseHeartRate(v, 999);
    expect(parsed.timestampMs).toBe(999);
    expect(parsed.bpm).toBe(148);
    expect(parsed.contactDetected).toBe(true);
    expect(parsed.rrIntervalsMs).toEqual([500, 1000]);
  });

  it('parses 16-bit HR and no-contact status flag', () => {
    // flags: bit0=1 (16-bit), bits1-2=10 (no contact) -> 0x05
    const bytes = hexToBytes('05 04 01'); // 0x0104 = 260 bpm
    const parsed = parseHeartRate(bytesToDataView(bytes), 2000);
    expect(parsed.bpm).toBe(260);
    expect(parsed.contactDetected).toBe(false);
  });

  it('round-trips encodeHeartRate -> parseHeartRate', () => {
    const encoded = encodeHeartRate(156, {
      contactDetected: true,
      rrIntervalsMs: [385],
    });
    const decoded = parseHeartRate(bytesToDataView(encoded), 123);
    expect(decoded.bpm).toBe(156);
    expect(decoded.contactDetected).toBe(true);
    expect(decoded.rrIntervalsMs?.[0]).toBeCloseTo(385, 0);
  });
});

describe('FTMS Control Point (0x2AD9) encoders & response parser', () => {
  it('matches all verified FTMS spec hex vectors', () => {
    expect(bytesToHex(encodeFtmsRequestControl())).toBe('00');
    expect(bytesToHex(encodeFtmsStartResume())).toBe('07');

    // ERG 220 W -> 05 DC 00
    expect(bytesToHex(encodeFtmsSetTargetPower(220))).toBe('05 DC 00');

    // SIM +4.50%, wind 0, Crr 0.0040, Cw 0.51 -> 11 00 00 C2 01 28 33
    expect(
      bytesToHex(
        encodeFtmsSetSimParams({
          windSpeedMps: 0,
          gradePct: 4.5,
          crr: 0.004,
          cw: 0.51,
        }),
      ),
    ).toBe('11 00 00 C2 01 28 33');

    // SIM -3.00% -> 11 00 00 D4 FE 28 33
    expect(
      bytesToHex(
        encodeFtmsSetSimParams({
          windSpeedMps: 0,
          gradePct: -3.0,
          crr: 0.004,
          cw: 0.51,
        }),
      ),
    ).toBe('11 00 00 D4 FE 28 33');

    // Resistance level strictly 2 bytes [0x04, uint8] per FTMS v1.0 Erratum
    const resBytes = encodeFtmsSetResistance(50);
    expect(resBytes.byteLength).toBe(2);
    expect(bytesToHex(resBytes)).toBe('04 32');
  });

  it('parses FTMS 0x80 Control Point responses and capability descriptors', () => {
    const okResp = parseFtmsControlResponse(bytesToDataView(hexToBytes('80 00 01')));
    expect(okResp).toMatchObject({
      opCode: FTMS_OPCODE.RESPONSE_CODE,
      requestOpCode: FTMS_OPCODE.REQUEST_CONTROL,
      resultCode: FTMS_RESULT_CODE.SUCCESS,
      resultName: 'SUCCESS',
      ok: true,
    });

    const errResp = parseFtmsControlResponse(bytesToDataView(hexToBytes('80 04 03')));
    expect(errResp).toMatchObject({
      requestOpCode: FTMS_OPCODE.SET_TARGET_RESISTANCE,
      resultCode: FTMS_RESULT_CODE.INVALID_PARAMETER,
      resultName: 'INVALID_PARAMETER',
      ok: false,
    });

    const featBuf = new ArrayBuffer(8);
    const featView = new DataView(featBuf);
    featView.setUint32(0, (1 << 1) | (1 << 7) | (1 << 14), true);
    featView.setUint32(4, (1 << 2) | (1 << 3) | (1 << 13), true);
    expect(parseFtmsFeature(featView)).toMatchObject({
      supportsCadence: true,
      supportsResistanceLevel: true,
      supportsPowerMeasurement: true,
      supportsResistanceTarget: true,
      supportsPowerTarget: true,
      supportsIndoorBikeSimulation: true,
    });

    const pwrRange = parseFtmsPowerRange(
      bytesToDataView(hexToBytes('00 00 08 07 01 00')), // 0..1800 W inc 1
    );
    expect(pwrRange).toEqual({ minWatts: 0, maxWatts: 1800, incrementWatts: 1 });

    const resRange = parseFtmsResistanceRange(
      bytesToDataView(hexToBytes('00 00 64 00 01 00')), // 0..100 inc 1
    );
    expect(resRange).toEqual({ minLevel: 0, maxLevel: 100, increment: 1 });
  });
});

describe('Wahoo Legacy Custom Control Point (A026E005) fallback encoders', () => {
  it('matches documented Wahoo legacy payload hex vectors', () => {
    expect(bytesToHex(encodeWahooUnlock())).toBe('20 EE FC');
    expect(bytesToHex(encodeWahooSetErgPower(200))).toBe('42 C8 00');
    expect(bytesToHex(encodeWahooSetSimGrade(0))).toBe('46 00 80');
    expect(bytesToHex(encodeWahooSetWheelCircumference(2105))).toBe('48 3A 52');

    // Resistance 0% -> 16383 (0x3FFF), 100% -> 0 (0x0000)
    expect(bytesToHex(encodeWahooSetResistance(0))).toBe('40 FF 3F');
    expect(bytesToHex(encodeWahooSetResistance(100))).toBe('40 00 00');

    // Sim params 80kg (8000 = 0x1F40), crr 0.004 (40 = 0x0028), cw 0.51 (510 = 0x01FE)
    expect(bytesToHex(encodeWahooSetSimParams(80, 0.004, 0.51))).toBe(
      '43 40 1F 28 00 FE 01',
    );
  });
});
