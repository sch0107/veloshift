import { describe, expect, it } from 'vitest';
import {
  WIRE_32BIT,
  WIRE_64BIT,
  WIRE_LENGTH_DELIMITED,
  WIRE_VARINT,
  concatBytes,
  decodeFieldKey,
  decodeProtobufFields,
  decodeVarint,
  decodeZigZag32,
  encodeBytesField,
  encodeFieldKey,
  encodeSint32Field,
  encodeVarint,
  encodeVarintField,
  encodeZigZag32,
  skipProtobufField,
} from '../protobuf';
import { bytesToHex, hexToBytes } from '../uuids';

describe('protobuf wire codec', () => {
  it('encodes and decodes unsigned LEB128 varints across boundary values', () => {
    const cases: Array<[number, string]> = [
      [0, '00'],
      [1, '01'],
      [127, '7F'],
      [128, '80 01'],
      [220, 'DC 01'],
      [400, '90 03'],
      [599, 'D7 04'],
      [850, 'D2 06'],
      [900, '84 07'],
      [5100, 'EC 27'],
      [7200, 'A0 38'],
      [24000, 'C0 BB 01'],
      [0x0003ffff, 'FF FF 0F'],
      [0xffffffff, 'FF FF FF FF 0F'], // Must remain positive unsigned uint32
    ];

    for (const [value, expectedHex] of cases) {
      const encoded = encodeVarint(value);
      expect(bytesToHex(encoded)).toBe(expectedHex);
      const decoded = decodeVarint(encoded, 0);
      expect(decoded.value).toBe(value);
      expect(decoded.nextOffset).toBe(encoded.length);
    }
  });

  it('encodes and decodes ZigZag sint32 values accurately', () => {
    const pairs: Array<[number, number]> = [
      [0, 0],
      [-1, 1],
      [1, 2],
      [-2, 3],
      [2, 4],
      [450, 900],
      [-300, 599],
      [2147483647, 4294967294],
      [-2147483648, 4294967295],
    ];

    for (const [signed, unsigned] of pairs) {
      expect(encodeZigZag32(signed)).toBe(unsigned);
      expect(decodeZigZag32(unsigned)).toBe(signed);
    }
  });

  it('encodes and decodes protobuf field keys', () => {
    expect(bytesToHex(encodeFieldKey(1, WIRE_VARINT))).toBe('08');
    expect(bytesToHex(encodeFieldKey(2, WIRE_VARINT))).toBe('10');
    expect(bytesToHex(encodeFieldKey(3, WIRE_VARINT))).toBe('18');
    expect(bytesToHex(encodeFieldKey(4, WIRE_LENGTH_DELIMITED))).toBe('22');
    expect(bytesToHex(encodeFieldKey(5, WIRE_LENGTH_DELIMITED))).toBe('2A');

    const decoded = decodeFieldKey(hexToBytes('2A'), 0);
    expect(decoded).toEqual({
      fieldNumber: 5,
      wireType: WIRE_LENGTH_DELIMITED,
      nextOffset: 1,
    });
  });

  it('decodes nested length-delimited submessages and skips unknown wire types safely', () => {
    const submsg = concatBytes(encodeVarintField(1, 42), encodeSint32Field(2, -300));
    // Construct a message with varint (f1), 64-bit unknown (f2), submsg (f3), 32-bit unknown (f4)
    const fixed64Payload = hexToBytes('11 22 33 44 55 66 77 88');
    const fixed32Payload = hexToBytes('78 56 34 12');

    const wire = concatBytes(
      encodeVarintField(1, 999),
      encodeFieldKey(2, WIRE_64BIT),
      fixed64Payload,
      encodeBytesField(3, submsg),
      encodeFieldKey(4, WIRE_32BIT),
      fixed32Payload,
    );

    const fields = decodeProtobufFields(wire);
    expect(fields).toHaveLength(4);
    expect(fields[0]).toMatchObject({ fieldNumber: 1, wireType: WIRE_VARINT, varint: 999 });
    expect(fields[1].fieldNumber).toBe(2);
    expect(fields[1].wireType).toBe(WIRE_64BIT);
    expect(bytesToHex(fields[1].fixed64!)).toBe('11 22 33 44 55 66 77 88');

    expect(fields[2].fieldNumber).toBe(3);
    expect(fields[2].wireType).toBe(WIRE_LENGTH_DELIMITED);
    const inner = decodeProtobufFields(fields[2].bytes!);
    expect(inner[0].varint).toBe(42);
    expect(decodeZigZag32(inner[1].varint!)).toBe(-300);

    expect(fields[3]).toMatchObject({
      fieldNumber: 4,
      wireType: WIRE_32BIT,
      fixed32: 0x12345678,
    });

    // Directly test skipProtobufField across wire types 0, 1, 2, 5
    let offset = 0;
    for (let i = 0; i < 4; i++) {
      const key = decodeFieldKey(wire, offset);
      offset = skipProtobufField(wire, key.wireType, key.nextOffset);
    }
    expect(offset).toBe(wire.length);
  });

  it('throws cleanly on negative varints, truncated payloads, and unsupported wire types', () => {
    expect(() => encodeVarint(-1)).toThrow(RangeError);
    expect(() => decodeVarint(hexToBytes('80'), 0)).toThrow(RangeError);
    expect(() => decodeProtobufFields(hexToBytes('12 05 AA BB'))).toThrow(RangeError); // len 5, only 2 bytes
    expect(() => decodeProtobufFields(hexToBytes('0B 00'))).toThrow(RangeError); // wire type 3 (deprecated group)
  });

  it('converts bytes <-> hex with tolerant parsing', () => {
    const raw = hexToBytes('0x04, 2a:0a-10 c0 bb 01');
    expect(bytesToHex(raw)).toBe('04 2A 0A 10 C0 BB 01');
    expect(() => hexToBytes('ABC')).toThrow(RangeError);
    expect(() => hexToBytes('ZZZZ')).toThrow(RangeError);
  });
});
