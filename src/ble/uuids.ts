/**
 * Verified BLE Service & Characteristic UUID constants and byte-hex utilities
 * for Wahoo KICKR CORE 2, Zwift Click (v1/v2), Zwift Ride, and BLE Heart Rate Monitors.
 *
 * Source of truth: docs/ble-protocol-spec.md
 */

// ---------------------------------------------------------------------------
// Service UUIDs
// ---------------------------------------------------------------------------

/** Fitness Machine Service (FTMS v1.0) — 0x1826 */
export const FTMS = 0x1826 as const;
export const FTMS_SERVICE = FTMS;

/** Cycling Power Service (CPS v1.1) — 0x1818 */
export const CPS = 0x1818 as const;
export const CPS_SERVICE = CPS;

/** Heart Rate Service (HRS) — 0x180D */
export const HRS = 0x180d as const;
export const HRS_SERVICE = HRS;

/** Zwift Accessory / Virtual Shifting Service (Modern 16-bit SIG UUID) — 0xFC82 */
export const ZVS_SERVICE_SHORT = 0xfc82 as const;

/** Zwift Race Controller / Virtual Shifting Service (Legacy 128-bit UUID) */
export const ZVS_SERVICE_LEGACY = '00000001-19ca-4651-86e5-fa29dcdd09d1' as const;

/** Battery Service — 0x180F */
export const BATTERY_SERVICE = 0x180f as const;

/** Device Information Service — 0x180A */
export const DEVICE_INFO = 0x180a as const;
export const DEVICE_INFO_SERVICE = DEVICE_INFO;

// ---------------------------------------------------------------------------
// Characteristic UUIDs
// ---------------------------------------------------------------------------

/** FTMS Fitness Machine Feature (Read, 8 bytes) — 0x2ACC */
export const FTMS_FEATURE = 0x2acc as const;

/** FTMS Indoor Bike Data (Notify) — 0x2AD2 */
export const INDOOR_BIKE_DATA = 0x2ad2 as const;

/** FTMS Supported Resistance Level Range (Read, 6 bytes) — 0x2AD6 */
export const FTMS_SUPPORTED_RESISTANCE_RANGE = 0x2ad6 as const;

/** FTMS Supported Power Range (Read, 6 bytes) — 0x2AD8 */
export const FTMS_SUPPORTED_POWER_RANGE = 0x2ad8 as const;

/** FTMS Fitness Machine Control Point (Write, Indicate) — 0x2AD9 */
export const FTMS_CONTROL_POINT = 0x2ad9 as const;

/** FTMS Fitness Machine Status (Notify) — 0x2ADA */
export const FTMS_STATUS = 0x2ada as const;

/** CPS Cycling Power Measurement (Notify) — 0x2A63 */
export const CPS_MEASUREMENT = 0x2a63 as const;

/**
 * Wahoo Legacy Custom Trainer Control Point (Write, Indicate)
 * Nested inside Cycling Power Service (0x1818).
 * Web Bluetooth strictly requires canonical lowercase UUID strings.
 */
export const WAHOO_CUSTOM_CONTROL = 'a026e005-0a7d-4ab3-97fa-f1500f9feb8b' as const;

/** HRS Heart Rate Measurement (Notify) — 0x2A37 */
export const HR_MEASUREMENT = 0x2a37 as const;

/** Zwift Async Characteristic (Device -> Host Notify: 0x37, 0x23, 0x15/0x19, 0x03) */
export const ZVS_ASYNC_CHAR = '00000002-19ca-4651-86e5-fa29dcdd09d1' as const;

/** Zwift Sync RX / Control Point (Host -> Device Write: "RideOn", HubCommand 0x04) */
export const ZVS_SYNC_RX_CHAR = '00000003-19ca-4651-86e5-fa29dcdd09d1' as const;

/** Zwift Sync TX / Response (Device -> Host Indicate/Read: "RideOn" ack) */
export const ZVS_SYNC_TX_CHAR = '00000004-19ca-4651-86e5-fa29dcdd09d1' as const;

/** Battery Level (Read, Notify: uint8 0..100) — 0x2A19 */
export const BATTERY_LEVEL = 0x2a19 as const;

/** DIS Model Number String (Read) — 0x2A24 */
export const MODEL_NUMBER = 0x2a24 as const;

/** DIS Firmware Revision String (Read) — 0x2A26 */
export const FIRMWARE_REVISION = 0x2a26 as const;

/** DIS Hardware Revision String (Read) — 0x2A27 */
export const HARDWARE_REVISION = 0x2a27 as const;

/** DIS Manufacturer Name String (Read) — 0x2A29 */
export const MANUFACTURER_NAME = 0x2a29 as const;

// ---------------------------------------------------------------------------
// Manufacturer IDs & Device Types (Informational; never use in requestDevice filters)
// ---------------------------------------------------------------------------

/** Bluetooth SIG Company Identifier for Zwift, Inc. (0x094A LE = 4A 09) */
export const ZWIFT_COMPANY_ID = 0x094a as const;

export const ZWIFT_DEVICE_TYPES = {
  HUB_TRAINER: 0x01,
  PLAY_RIGHT: 0x02,
  PLAY_LEFT: 0x03,
  RIDE_RIGHT: 0x07,
  RIDE_LEFT: 0x08,
  CLICK_V1: 0x09,
  CLICK_V2_RIGHT: 0x0a,
  CLICK_V2_LEFT: 0x0b,
} as const;

// ---------------------------------------------------------------------------
// Web Bluetooth Optional Services Whitelist
// ---------------------------------------------------------------------------

/**
 * Full whitelist of optional services included in Web Bluetooth requestDevice() calls.
 * Never place manufacturerData in requestDevice() filters (breaks Bluefy / older BlueZ).
 */
export const BLE_OPTIONAL_SERVICES: BluetoothServiceUUID[] = [
  ZVS_SERVICE_SHORT,
  ZVS_SERVICE_LEGACY,
  FTMS,
  CPS,
  HRS,
  BATTERY_SERVICE,
  DEVICE_INFO,
];

// ---------------------------------------------------------------------------
// Byte & Hex Helpers
// ---------------------------------------------------------------------------

/**
 * Convert a byte buffer (Uint8Array, ArrayBuffer, or DataView) into uppercase hex string.
 */
export function bytesToHex(
  input: Uint8Array | ArrayBuffer | DataView,
  separator = ' ',
): string {
  const bytes =
    input instanceof Uint8Array
      ? input
      : input instanceof DataView
        ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
        : new Uint8Array(input);

  const parts: string[] = new Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) {
    parts[i] = bytes[i].toString(16).toUpperCase().padStart(2, '0');
  }
  return parts.join(separator);
}

/**
 * Parse a hex string (spaces, dashes, colons, or 0x prefixes tolerated) into a Uint8Array.
 */
export function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  const cleaned = hex
    .replace(/0x/gi, '')
    .replace(/[\s,:-]/g, '');

  if (cleaned.length === 0) {
    return new Uint8Array(new ArrayBuffer(0));
  }
  if (cleaned.length % 2 !== 0) {
    throw new RangeError(`Invalid hex string length (odd number of hex digits): "${hex}"`);
  }
  if (!/^[0-9a-fA-F]+$/.test(cleaned)) {
    throw new RangeError(`Invalid hex characters in string: "${hex}"`);
  }

  const out = new Uint8Array(new ArrayBuffer(cleaned.length / 2));
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(cleaned.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

/**
 * Copy a DataView slice into a standalone Uint8Array backed by a fresh ArrayBuffer.
 */
export function dataViewToBytes(view: DataView): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(view.byteLength));
  for (let i = 0; i < view.byteLength; i++) {
    out[i] = view.getUint8(i);
  }
  return out;
}

/**
 * Ensure a Uint8Array is backed by a standard ArrayBuffer (BufferSource compatible in strict TS 5.9+).
 */
export function toBufferSource(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(bytes.byteLength));
  out.set(bytes);
  return out;
}

/**
 * Create a DataView over a Uint8Array slice.
 */
export function bytesToDataView(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

/**
 * Format a numeric 16-bit or 128-bit BLE UUID into a compact label for the Raw BLE Inspector.
 */
export function formatShortUuid(uuid: number | string): string {
  if (typeof uuid === 'number') {
    return `0x${uuid.toString(16).toUpperCase().padStart(4, '0')}`;
  }
  const lower = uuid.toLowerCase();
  if (lower.endsWith('-0000-1000-8000-00805f9b34fb') && lower.startsWith('0000')) {
    return `0x${lower.slice(4, 8).toUpperCase()}`;
  }
  return lower.slice(0, 8).toUpperCase();
}
