/**
 * Zero-dependency minimal Protocol Buffers (proto2) wire encoder & decoder.
 *
 * Supports:
 *   - Unsigned LEB128 varints (safe up to 53-bit JS integers without signed 32-bit overflow)
 *   - ZigZag sint32 encoding & decoding
 *   - Field key encoding & decoding
 *   - Length-delimited bytes / nested submessages
 *   - Safe skipping & parsing of unknown fields (wire types 0, 1, 2, 5)
 */

export const WIRE_VARINT = 0 as const;
export const WIRE_64BIT = 1 as const;
export const WIRE_LENGTH_DELIMITED = 2 as const;
export const WIRE_32BIT = 5 as const;

export type ProtobufWireType =
  | typeof WIRE_VARINT
  | typeof WIRE_64BIT
  | typeof WIRE_LENGTH_DELIMITED
  | typeof WIRE_32BIT;

export interface VarintDecodeResult {
  value: number;
  nextOffset: number;
}

export interface FieldKeyDecodeResult {
  fieldNumber: number;
  wireType: number;
  nextOffset: number;
}

export interface ProtobufField {
  fieldNumber: number;
  wireType: number;
  varint?: number;
  bytes?: Uint8Array<ArrayBuffer>;
  fixed32?: number;
  fixed64?: Uint8Array<ArrayBuffer>;
}

/**
 * Concatenate zero or more byte arrays into a single Uint8Array<ArrayBuffer>.
 */
export function concatBytes(...chunks: Uint8Array[]): Uint8Array<ArrayBuffer> {
  let total = 0;
  for (const chunk of chunks) {
    total += chunk.byteLength;
  }
  const out = new Uint8Array(new ArrayBuffer(total));
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

/**
 * Encode a non-negative integer as an unsigned LEB128 protobuf varint.
 */
export function encodeVarint(value: number): Uint8Array<ArrayBuffer> {
  if (!Number.isFinite(value) || !Number.isInteger(value) || value < 0) {
    throw new RangeError(`Varint must be a non-negative integer, got: ${value}`);
  }
  if (value > Number.MAX_SAFE_INTEGER) {
    throw new RangeError(`Varint exceeds MAX_SAFE_INTEGER: ${value}`);
  }

  const out: number[] = [];
  let v = value;
  while (v >= 0x80) {
    out.push((v % 0x80) | 0x80);
    v = Math.floor(v / 0x80);
  }
  out.push(v);

  const buf = new Uint8Array(new ArrayBuffer(out.length));
  buf.set(out);
  return buf;
}

/**
 * Decode an unsigned LEB128 protobuf varint starting at `offset`.
 * Uses multiplication rather than 32-bit bit-shifts so uint32 values >= 2^31 remain positive.
 */
export function decodeVarint(
  bytes: Uint8Array,
  offset = 0,
): VarintDecodeResult {
  if (offset < 0 || offset >= bytes.length) {
    throw new RangeError(`Unexpected end of buffer decoding varint at offset ${offset}`);
  }

  let value = 0;
  let multiplier = 1;
  let pos = offset;
  let count = 0;

  while (pos < bytes.length) {
    const byte = bytes[pos++];
    count++;
    if (count > 10) {
      throw new RangeError('Malformed varint: exceeded maximum 10 bytes');
    }
    value += (byte & 0x7f) * multiplier;
    if ((byte & 0x80) === 0) {
      return { value, nextOffset: pos };
    }
    multiplier *= 128;
  }

  throw new RangeError(`Truncated varint starting at offset ${offset}`);
}

/**
 * ZigZag-encode a signed 32-bit integer (protobuf `sint32`) into an unsigned 32-bit integer.
 * Formula: ((n << 1) ^ (n >> 31)) >>> 0
 */
export function encodeZigZag32(n: number): number {
  const i32 = n | 0;
  return ((i32 << 1) ^ (i32 >> 31)) >>> 0;
}

/**
 * ZigZag-decode an unsigned 32-bit integer back into a signed 32-bit integer (protobuf `sint32`).
 */
export function decodeZigZag32(u: number): number {
  const u32 = u >>> 0;
  return ((u32 >>> 1) ^ -(u32 & 1)) | 0;
}

/**
 * Encode a protobuf field key (tag = (fieldNumber << 3) | wireType).
 */
export function encodeFieldKey(
  fieldNumber: number,
  wireType: number,
): Uint8Array<ArrayBuffer> {
  if (!Number.isInteger(fieldNumber) || fieldNumber <= 0) {
    throw new RangeError(`Invalid protobuf field number: ${fieldNumber}`);
  }
  if (!Number.isInteger(wireType) || wireType < 0 || wireType > 7) {
    throw new RangeError(`Invalid protobuf wire type: ${wireType}`);
  }
  return encodeVarint(fieldNumber * 8 + (wireType & 0x07));
}

/**
 * Decode a protobuf field key into `{ fieldNumber, wireType, nextOffset }`.
 */
export function decodeFieldKey(
  bytes: Uint8Array,
  offset = 0,
): FieldKeyDecodeResult {
  const { value: tag, nextOffset } = decodeVarint(bytes, offset);
  const wireType = tag & 0x07;
  const fieldNumber = Math.floor(tag / 8);
  if (fieldNumber <= 0) {
    throw new RangeError(`Invalid protobuf field number 0 at offset ${offset}`);
  }
  return { fieldNumber, wireType, nextOffset };
}

/**
 * Encode an unsigned varint field (wire type 0).
 */
export function encodeVarintField(
  fieldNumber: number,
  value: number,
): Uint8Array<ArrayBuffer> {
  return concatBytes(encodeFieldKey(fieldNumber, WIRE_VARINT), encodeVarint(value));
}

/**
 * Encode a ZigZag-encoded signed 32-bit integer field (`sint32`, wire type 0).
 */
export function encodeSint32Field(
  fieldNumber: number,
  value: number,
): Uint8Array<ArrayBuffer> {
  return concatBytes(
    encodeFieldKey(fieldNumber, WIRE_VARINT),
    encodeVarint(encodeZigZag32(value)),
  );
}

/**
 * Encode a length-delimited bytes / nested submessage field (wire type 2).
 */
export function encodeBytesField(
  fieldNumber: number,
  payload: Uint8Array,
): Uint8Array<ArrayBuffer> {
  return concatBytes(
    encodeFieldKey(fieldNumber, WIRE_LENGTH_DELIMITED),
    encodeVarint(payload.byteLength),
    payload,
  );
}

/**
 * Advance past an unknown field of the given wireType, returning the next byte offset.
 */
export function skipProtobufField(
  bytes: Uint8Array,
  wireType: number,
  offset: number,
  endOffset = bytes.length,
): number {
  switch (wireType) {
    case WIRE_VARINT: {
      const { nextOffset } = decodeVarint(bytes, offset);
      if (nextOffset > endOffset) {
        throw new RangeError('Varint extends past endOffset');
      }
      return nextOffset;
    }
    case WIRE_64BIT: {
      if (offset + 8 > endOffset) {
        throw new RangeError(`Truncated 64-bit field at offset ${offset}`);
      }
      return offset + 8;
    }
    case WIRE_LENGTH_DELIMITED: {
      const { value: len, nextOffset } = decodeVarint(bytes, offset);
      if (nextOffset + len > endOffset) {
        throw new RangeError(
          `Truncated length-delimited field at offset ${offset} (declared len=${len})`,
        );
      }
      return nextOffset + len;
    }
    case WIRE_32BIT: {
      if (offset + 4 > endOffset) {
        throw new RangeError(`Truncated 32-bit field at offset ${offset}`);
      }
      return offset + 4;
    }
    default:
      throw new RangeError(`Unsupported protobuf wire type ${wireType} at offset ${offset}`);
  }
}

/**
 * Decode all protobuf fields in `bytes[startOffset..endOffset]` sequentially.
 * Unknown or unhandled fields with valid wire types (0, 1, 2, 5) are parsed safely.
 */
export function decodeProtobufFields(
  bytes: Uint8Array,
  startOffset = 0,
  endOffset = bytes.length,
): ProtobufField[] {
  const fields: ProtobufField[] = [];
  const limit = Math.min(endOffset, bytes.length);
  let pos = startOffset;

  while (pos < limit) {
    const { fieldNumber, wireType, nextOffset } = decodeFieldKey(bytes, pos);
    pos = nextOffset;

    switch (wireType) {
      case WIRE_VARINT: {
        const res = decodeVarint(bytes, pos);
        if (res.nextOffset > limit) {
          throw new RangeError('Varint field exceeds message bounds');
        }
        fields.push({ fieldNumber, wireType, varint: res.value });
        pos = res.nextOffset;
        break;
      }
      case WIRE_64BIT: {
        if (pos + 8 > limit) {
          throw new RangeError(`Truncated 64-bit field #${fieldNumber}`);
        }
        const fixed64 = new Uint8Array(new ArrayBuffer(8));
        fixed64.set(bytes.subarray(pos, pos + 8));
        fields.push({ fieldNumber, wireType, fixed64 });
        pos += 8;
        break;
      }
      case WIRE_LENGTH_DELIMITED: {
        const lenRes = decodeVarint(bytes, pos);
        const dataStart = lenRes.nextOffset;
        const dataEnd = dataStart + lenRes.value;
        if (dataEnd > limit) {
          throw new RangeError(
            `Truncated length-delimited field #${fieldNumber} (len=${lenRes.value})`,
          );
        }
        const slice = new Uint8Array(new ArrayBuffer(lenRes.value));
        slice.set(bytes.subarray(dataStart, dataEnd));
        fields.push({ fieldNumber, wireType, bytes: slice });
        pos = dataEnd;
        break;
      }
      case WIRE_32BIT: {
        if (pos + 4 > limit) {
          throw new RangeError(`Truncated 32-bit field #${fieldNumber}`);
        }
        const view = new DataView(bytes.buffer, bytes.byteOffset + pos, 4);
        fields.push({ fieldNumber, wireType, fixed32: view.getUint32(0, true) });
        pos += 4;
        break;
      }
      default:
        throw new RangeError(
          `Unsupported protobuf wire type ${wireType} on field #${fieldNumber}`,
        );
    }
  }

  return fields;
}
