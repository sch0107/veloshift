import { describe, expect, it } from 'vitest';
import { concatBytes, encodeVarintField } from '../protobuf';
import { bytesToHex, hexToBytes } from '../uuids';
import {
  RIDE_ON_BYTES,
  ZVS_OPCODE_RIDING_DATA,
  describeZvsPacket,
  encodeHubPhysicalParam,
  encodeHubPowerTarget,
  encodeHubSimulationParam,
  isRideOnAck,
  parseHubRidingData,
} from '../zvs';

describe('Native Zwift Virtual Shifting (ZVS 0xFC82) codec', () => {
  it('exposes exact ASCII RideOn handshake bytes (52 69 64 65 4F 6E)', () => {
    expect(bytesToHex(RIDE_ON_BYTES)).toBe('52 69 64 65 4F 6E');
    expect(isRideOnAck(RIDE_ON_BYTES)).toBe(true);
    expect(isRideOnAck(hexToBytes('52 69 64 65 4F 6E 01 03 00'))).toBe(true);
    expect(isRideOnAck(hexToBytes('52 69 64 65'))).toBe(false);
  });

  it('matches worked spec hex vector #1: Gear 12 (ratio 2.40, bike 8.5 kg, rider 72.0 kg)', () => {
    const encoded = encodeHubPhysicalParam({
      gearRatio: 2.4,
      bikeWeightKg: 8.5,
      riderWeightKg: 72.0,
    });
    expect(bytesToHex(encoded)).toBe('04 2A 0A 10 C0 BB 01 20 D2 06 28 A0 38');
    expect(describeZvsPacket(encoded)).toContain('GearRatio=2.40');
  });

  it('omits optional bike/rider weight fields in PhysicalParam when not provided', () => {
    const encoded = encodeHubPhysicalParam({ gearRatio: 2.4 });
    // 0x04, field 5 (0x2A), len 4, field 2 (0x10) varint(24000 = C0 BB 01)
    expect(bytesToHex(encoded)).toBe('04 2A 04 10 C0 BB 01');
  });

  it('matches worked spec hex vector #2: Road Simulation (+4.50% and -3.00% ZigZag)', () => {
    const climb = encodeHubSimulationParam({
      windSpeedMps: 0,
      gradePct: 4.5,
      cw: 0.51,
      crr: 0.004,
    });
    expect(bytesToHex(climb)).toBe('04 22 0B 08 00 10 84 07 18 EC 27 20 90 03');
    expect(describeZvsPacket(climb)).toContain('+4.50%');

    const descent = encodeHubSimulationParam({
      windSpeedMps: 0,
      gradePct: -3.0,
      cw: 0.51,
      crr: 0.004,
    });
    expect(bytesToHex(descent)).toBe('04 22 0B 08 00 10 D7 04 18 EC 27 20 90 03');
    expect(describeZvsPacket(descent)).toContain('-3.00%');
  });

  it('matches worked spec hex vector #3: ERG PowerTarget (220 W)', () => {
    const encoded = encodeHubPowerTarget(220);
    expect(bytesToHex(encoded)).toBe('04 18 DC 01');
    expect(describeZvsPacket(encoded)).toContain('ERG 220W');
  });

  it('parses HubRidingData (0x03) telemetry frames accurately', () => {
    const prefix = new Uint8Array([ZVS_OPCODE_RIDING_DATA]);
    const packet = concatBytes(
      prefix,
      encodeVarintField(1, 245), // Power = 245 W
      encodeVarintField(2, 92), // Cadence = 92 rpm
      encodeVarintField(3, 3425), // SpeedX100 = 34.25 km/h
      encodeVarintField(4, 155), // HR = 155 bpm
    );

    const parsed = parseHubRidingData(packet, 7777);
    expect(parsed).toEqual({
      timestampMs: 7777,
      powerWatts: 245,
      cadenceRpm: 92,
      speedKmh: 34.25,
      heartRateBpm: 155,
      source: 'zvs',
    });

    expect(parseHubRidingData(hexToBytes('04 18 DC 01'))).toBeNull();
  });
});
