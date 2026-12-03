/**
 * Native Zwift Virtual Shifting (ZVS) Trainer Protocol Codec
 * Service: 0xFC82 / 00000001-19ca-4651-86e5-fa29dcdd09d1
 * Control Characteristic: 00000003-19ca-4651-86e5-fa29dcdd09d1
 *
 * Verified against docs/ble-protocol-spec.md (§4.2 worked hex vectors).
 */

import type { TrainerSimParameters, TrainerTelemetryEvent } from '../types';
import {
  WIRE_LENGTH_DELIMITED,
  WIRE_VARINT,
  concatBytes,
  decodeProtobufFields,
  decodeZigZag32,
  encodeBytesField,
  encodeSint32Field,
  encodeVarintField,
} from './protobuf';

/** Exact 6-byte ASCII `"RideOn"` handshake (`52 69 64 65 4F 6E`). */
export const RIDE_ON_BYTES: Uint8Array<ArrayBuffer> = (() => {
  const buf = new Uint8Array(new ArrayBuffer(6));
  buf.set([0x52, 0x69, 0x64, 0x65, 0x4f, 0x6e]);
  return buf;
})();

/** Notification opcode for HubRidingData on 00000002-19ca-... */
export const ZVS_OPCODE_RIDING_DATA = 0x03 as const;

/** Control command prefix byte for HubCommand on 00000003-19ca-... */
export const ZVS_OPCODE_HUB_COMMAND = 0x04 as const;

export interface ZvsPhysicalParamInput {
  /** Virtual gear ratio (e.g. 2.40 -> encoded as GearRatioX10000 = 24000). */
  gearRatio: number;
  /** Optional bike mass in kg (e.g. 8.5 -> encoded as BikeWeightx100 = 850). */
  bikeWeightKg?: number;
  /** Optional rider mass in kg (e.g. 72.0 -> encoded as RiderWeightx100 = 7200). */
  riderWeightKg?: number;
}

/**
 * Returns true if `bytes` begins with the 6-byte ASCII `"RideOn"` acknowledgment.
 */
export function isRideOnAck(bytes: Uint8Array): boolean {
  if (bytes.byteLength < RIDE_ON_BYTES.byteLength) return false;
  for (let i = 0; i < RIDE_ON_BYTES.byteLength; i++) {
    if (bytes[i] !== RIDE_ON_BYTES[i]) return false;
  }
  return true;
}

function prefixByte(opcode: number): Uint8Array<ArrayBuffer> {
  const b = new Uint8Array(new ArrayBuffer(1));
  b[0] = opcode & 0xff;
  return b;
}

/**
 * Encode `HubCommand` (`0x04`) containing field 5 `PhysicalParam`:
 *   - field 2: `GearRatioX10000` (uint32 varint)
 *   - field 4: `BikeWeightx100`  (uint32 varint, optional)
 *   - field 5: `RiderWeightx100` (uint32 varint, optional)
 *
 * Verified hex vector (`gearRatio: 2.40, bikeWeightKg: 8.5, riderWeightKg: 72.0`):
 *   `04 2A 0A 10 C0 BB 01 20 D2 06 28 A0 38`
 */
export function encodeHubPhysicalParam(
  input: ZvsPhysicalParamInput,
): Uint8Array<ArrayBuffer> {
  const parts: Uint8Array[] = [];

  const gearRatioX10000 = Math.max(0, Math.round(input.gearRatio * 10000));
  parts.push(encodeVarintField(2, gearRatioX10000));

  if (input.bikeWeightKg !== undefined) {
    const bikeWeightX100 = Math.max(0, Math.round(input.bikeWeightKg * 100));
    parts.push(encodeVarintField(4, bikeWeightX100));
  }

  if (input.riderWeightKg !== undefined) {
    const riderWeightX100 = Math.max(0, Math.round(input.riderWeightKg * 100));
    parts.push(encodeVarintField(5, riderWeightX100));
  }

  const physicalPayload = concatBytes(...parts);
  return concatBytes(
    prefixByte(ZVS_OPCODE_HUB_COMMAND),
    encodeBytesField(5, physicalPayload),
  );
}

/**
 * Encode `HubCommand` (`0x04`) containing field 4 `SimulationParam`:
 *   - field 1: `Wind`        (sint32 ZigZag varint, m/s * 100)
 *   - field 2: `InclineX100` (sint32 ZigZag varint, grade% * 100)
 *   - field 3: `CWa`         (uint32 varint, CdA * 10000; default 5100)
 *   - field 4: `Crr`         (uint32 varint, Crr * 100000; default 400)
 *
 * Verified hex vector (`wind: 0, gradePct: 4.5, cw: 0.51, crr: 0.0040`):
 *   `04 22 0B 08 00 10 84 07 18 EC 27 20 90 03`
 */
export function encodeHubSimulationParam(
  params: TrainerSimParameters,
): Uint8Array<ArrayBuffer> {
  const windX100 = Math.round((params.windSpeedMps ?? 0) * 100);
  const inclineX100 = Math.round(params.gradePct * 100);
  const cwa = Math.max(0, Math.round((params.cw ?? 0.51) * 10000));
  const crr = Math.max(0, Math.round((params.crr ?? 0.004) * 100000));

  const simPayload = concatBytes(
    encodeSint32Field(1, windX100),
    encodeSint32Field(2, inclineX100),
    encodeVarintField(3, cwa),
    encodeVarintField(4, crr),
  );

  return concatBytes(
    prefixByte(ZVS_OPCODE_HUB_COMMAND),
    encodeBytesField(4, simPayload),
  );
}

/**
 * Encode `HubCommand` (`0x04`) containing field 3 `PowerTarget` (Watts, uint32 varint).
 *
 * Verified hex vector (`220 W`):
 *   `04 18 DC 01`
 */
export function encodeHubPowerTarget(watts: number): Uint8Array<ArrayBuffer> {
  const clampedWatts = Math.max(0, Math.round(watts));
  return concatBytes(
    prefixByte(ZVS_OPCODE_HUB_COMMAND),
    encodeVarintField(3, clampedWatts),
  );
}

/**
 * Parse `HubRidingData` (`0x03`) trainer telemetry notification received on 00000002-19ca-...
 *   - field 1: Power (W)
 *   - field 2: Cadence (RPM)
 *   - field 3: SpeedX100 (km/h * 100)
 *   - field 4: HR (BPM)
 */
export function parseHubRidingData(
  bytes: Uint8Array,
  timestampMs = Date.now(),
): TrainerTelemetryEvent | null {
  if (bytes.byteLength < 2 || bytes[0] !== ZVS_OPCODE_RIDING_DATA) {
    return null;
  }

  let fields;
  try {
    fields = decodeProtobufFields(bytes, 1);
  } catch {
    return null;
  }

  const event: TrainerTelemetryEvent = {
    timestampMs,
    source: 'zvs',
  };

  for (const field of fields) {
    if (field.wireType !== WIRE_VARINT || field.varint === undefined) continue;
    switch (field.fieldNumber) {
      case 1:
        event.powerWatts = field.varint;
        break;
      case 2:
        event.cadenceRpm = field.varint;
        break;
      case 3:
        event.speedKmh = field.varint / 100;
        break;
      case 4:
        if (field.varint > 0) {
          event.heartRateBpm = field.varint;
        }
        break;
      default:
        break;
    }
  }

  return event;
}

/**
 * Produce a concise human-readable summary of a ZVS `HubCommand` (`0x04`) or `"RideOn"` frame
 * for the Raw BLE Hex Inspector.
 */
export function describeZvsPacket(bytes: Uint8Array): string {
  if (isRideOnAck(bytes)) {
    return 'RideOn handshake';
  }
  if (bytes.byteLength < 2) {
    return `ZVS frame (${bytes.byteLength}B)`;
  }

  if (bytes[0] === ZVS_OPCODE_HUB_COMMAND) {
    try {
      const topFields = decodeProtobufFields(bytes, 1);
      const parts: string[] = [];
      for (const f of topFields) {
        if (f.fieldNumber === 3 && f.wireType === WIRE_VARINT && f.varint !== undefined) {
          parts.push(`ERG ${f.varint}W`);
        } else if (f.fieldNumber === 4 && f.wireType === WIRE_LENGTH_DELIMITED && f.bytes) {
          const simFields = decodeProtobufFields(f.bytes);
          let gradeStr = '';
          let windStr = '';
          for (const sf of simFields) {
            if (sf.fieldNumber === 2 && sf.varint !== undefined) {
              const g = decodeZigZag32(sf.varint) / 100;
              gradeStr = `grade=${g >= 0 ? '+' : ''}${g.toFixed(2)}%`;
            } else if (sf.fieldNumber === 1 && sf.varint !== undefined) {
              const w = decodeZigZag32(sf.varint) / 100;
              if (w !== 0) windStr = ` wind=${w.toFixed(1)}m/s`;
            }
          }
          parts.push(`Sim(${gradeStr}${windStr})`);
        } else if (f.fieldNumber === 5 && f.wireType === WIRE_LENGTH_DELIMITED && f.bytes) {
          const physFields = decodeProtobufFields(f.bytes);
          for (const pf of physFields) {
            if (pf.fieldNumber === 2 && pf.varint !== undefined) {
              parts.push(`GearRatio=${(pf.varint / 10000).toFixed(2)}`);
            }
          }
        }
      }
      if (parts.length > 0) {
        return `HubCommand: ${parts.join(', ')}`;
      }
    } catch {
      return 'HubCommand (0x04)';
    }
  }

  if (bytes[0] === ZVS_OPCODE_RIDING_DATA) {
    const parsed = parseHubRidingData(bytes);
    if (parsed) {
      const segs: string[] = [];
      if (parsed.powerWatts !== undefined) segs.push(`${parsed.powerWatts}W`);
      if (parsed.cadenceRpm !== undefined) segs.push(`${parsed.cadenceRpm}rpm`);
      if (parsed.speedKmh !== undefined) segs.push(`${parsed.speedKmh.toFixed(1)}km/h`);
      return `HubRidingData: ${segs.join(' ')}`;
    }
  }

  return `ZVS opcode 0x${bytes[0].toString(16).toUpperCase().padStart(2, '0')}`;
}
