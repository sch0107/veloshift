/**
 * Real Web Bluetooth Smart Trainer Transport implementing `ITrainerTransport`.
 *
 * Supports:
 *   - Primary FTMS (0x1826): Indoor Bike Data (0x2AD2), Control Point (0x2AD9),
 *     Status (0x2ADA), Feature (0x2ACC), Power/Resistance Ranges (0x2AD8/0x2AD6)
 *   - Native Zwift Virtual Shifting (0xFC82 / 00000001-19ca-4651-86e5-fa29dcdd09d1):
 *     "RideOn" handshake, HubCommand (0x04) PhysicalParam/SimulationParam/PowerTarget,
 *     and HubRidingData (0x03) telemetry
 *   - Cycling Power Service (0x1818): 0x2A63 telemetry fallback + Wahoo Legacy
 *     Custom Control Point (A026E005) fallback when FTMS 0x2AD9 is absent
 *
 * All GATT operations are strictly serialized via `GattQueue`.
 */

import type {
  BleConnectOptions,
  DeviceSummary,
  ITrainerTransport,
  RawBlePacket,
  TrainerSimParameters,
  TrainerTelemetryEvent,
  Unsubscribe,
} from '../types';
import {
  type CpsCrankState,
  FTMS_OPCODE,
  type FtmsControlResponse,
  type FtmsPowerRange,
  type FtmsResistanceRange,
  encodeFtmsRequestControl,
  encodeFtmsSetResistance,
  encodeFtmsSetSimParams,
  encodeFtmsSetTargetPower,
  encodeFtmsStartResume,
  encodeWahooSetErgPower,
  encodeWahooSetResistance,
  encodeWahooSetSimGrade,
  encodeWahooSetSimParams,
  encodeWahooUnlock,
  parseCyclingPower,
  parseFtmsControlResponse,
  parseFtmsFeature,
  parseFtmsPowerRange,
  parseFtmsResistanceRange,
  parseIndoorBikeData,
} from './ftms';
import { GattQueue } from './gattQueue';
import {
  BATTERY_LEVEL,
  BATTERY_SERVICE,
  BLE_OPTIONAL_SERVICES,
  CPS,
  CPS_MEASUREMENT,
  DEVICE_INFO,
  FIRMWARE_REVISION,
  FTMS,
  FTMS_CONTROL_POINT,
  FTMS_FEATURE,
  FTMS_STATUS,
  FTMS_SUPPORTED_POWER_RANGE,
  FTMS_SUPPORTED_RESISTANCE_RANGE,
  INDOOR_BIKE_DATA,
  MANUFACTURER_NAME,
  WAHOO_CUSTOM_CONTROL,
  ZVS_ASYNC_CHAR,
  ZVS_SERVICE_LEGACY,
  ZVS_SERVICE_SHORT,
  ZVS_SYNC_RX_CHAR,
  ZVS_SYNC_TX_CHAR,
  bytesToHex,
  dataViewToBytes,
  formatShortUuid,
  toBufferSource,
} from './uuids';
import {
  RIDE_ON_BYTES,
  describeZvsPacket,
  encodeHubPhysicalParam,
  encodeHubPowerTarget,
  encodeHubSimulationParam,
  isRideOnAck,
  parseHubRidingData,
} from './zvs';

/**
 * Check whether the current runtime exposes the Web Bluetooth API.
 */
export function isWebBluetoothSupported(): boolean {
  return typeof navigator !== 'undefined' && Boolean(navigator.bluetooth);
}

/**
 * Build Web Bluetooth `requestDevice()` options for Smart Trainers.
 * Never uses `manufacturerData` filters (breaks Bluefy / older BlueZ).
 */
export function buildTrainerRequestOptions(
  options?: BleConnectOptions,
): RequestDeviceOptions {
  if (options?.acceptAllDevices) {
    return {
      acceptAllDevices: true,
      optionalServices: [...BLE_OPTIONAL_SERVICES],
    };
  }
  return {
    filters: [
      { services: [FTMS] },
      { services: [CPS] },
      { namePrefix: 'KICKR' },
      { namePrefix: 'WAHOO' },
    ],
    optionalServices: [...BLE_OPTIONAL_SERVICES],
  };
}

const TEXT_DECODER = new TextDecoder('utf-8');

interface PendingFtmsAck {
  requestOpCode: number;
  resolve: (response: FtmsControlResponse | null) => void;
  timer: ReturnType<typeof setTimeout>;
}

export class BleTrainerTransport implements ITrainerTransport {
  private readonly gattQueue = new GattQueue({
    timeoutMs: 5000,
    maxRetries: 3,
    retryBaseDelayMs: 60,
  });

  private device: BluetoothDevice | null = null;
  private server: BluetoothRemoteGATTServer | null = null;

  // Discovered characteristics
  private indoorBikeDataChar: BluetoothRemoteGATTCharacteristic | null = null;
  private ftmsControlChar: BluetoothRemoteGATTCharacteristic | null = null;
  private ftmsStatusChar: BluetoothRemoteGATTCharacteristic | null = null;
  private cpsMeasurementChar: BluetoothRemoteGATTCharacteristic | null = null;
  private wahooControlChar: BluetoothRemoteGATTCharacteristic | null = null;
  private zvsAsyncChar: BluetoothRemoteGATTCharacteristic | null = null;
  private zvsSyncRxChar: BluetoothRemoteGATTCharacteristic | null = null;
  private zvsSyncTxChar: BluetoothRemoteGATTCharacteristic | null = null;

  private powerRange: FtmsPowerRange = {
    minWatts: 0,
    maxWatts: 2000,
    incrementWatts: 1,
  };
  private resistanceRange: FtmsResistanceRange = {
    minLevel: 0,
    maxLevel: 100,
    increment: 1,
  };

  private zvsAvailable = false;
  private cpsCrankState: CpsCrankState | null = null;
  private pendingFtmsAck: PendingFtmsAck | null = null;
  private pendingRideOnResolve: ((acked: boolean) => void) | null = null;

  private userInitiatedDisconnect = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempt = 0;

  private summary: DeviceSummary = {
    id: '',
    name: 'Smart Trainer',
    status: 'disconnected',
  };

  private readonly telemetryListeners = new Set<(event: TrainerTelemetryEvent) => void>();
  private readonly packetListeners = new Set<(packet: RawBlePacket) => void>();
  private readonly statusListeners = new Set<(summary: DeviceSummary) => void>();

  // Bound DOM listeners for clean teardown
  private readonly handleDisconnected = (): void => {
    this.gattQueue.clear(new Error('Trainer BLE disconnected'));
    this.clearPendingAcks();
    this.detachCharacteristicListeners();

    if (this.userInitiatedDisconnect) {
      this.updateSummary({ status: 'disconnected', warning: undefined });
      return;
    }

    this.scheduleReconnect();
  };

  private readonly handleIndoorBikeData = (ev: Event): void => {
    const char = ev.target as BluetoothRemoteGATTCharacteristic | null;
    const value = char?.value;
    if (!value) return;

    const now = Date.now();
    const bytes = dataViewToBytes(value);
    const parsed = parseIndoorBikeData(value, now);

    const decodedParts: string[] = [];
    if (parsed.powerWatts !== undefined) decodedParts.push(`${parsed.powerWatts}W`);
    if (parsed.cadenceRpm !== undefined) decodedParts.push(`${parsed.cadenceRpm.toFixed(1)}rpm`);
    if (parsed.speedKmh !== undefined) decodedParts.push(`${parsed.speedKmh.toFixed(1)}km/h`);
    if (parsed.heartRateBpm !== undefined) decodedParts.push(`${parsed.heartRateBpm}bpm`);

    this.emitPacket({
      timestampMs: now,
      device: 'trainer',
      direction: 'rx',
      characteristic: formatShortUuid(INDOOR_BIKE_DATA),
      hex: bytesToHex(bytes),
      decoded: `IndoorBikeData: ${decodedParts.join(' ') || 'partial'}`,
    });

    this.summary.lastSeenMs = now;
    this.emitTelemetry(parsed);
  };

  private readonly handleFtmsControlIndication = (ev: Event): void => {
    const char = ev.target as BluetoothRemoteGATTCharacteristic | null;
    const value = char?.value;
    if (!value) return;

    const now = Date.now();
    const bytes = dataViewToBytes(value);
    const parsed = parseFtmsControlResponse(value);

    this.emitPacket({
      timestampMs: now,
      device: 'trainer',
      direction: 'rx',
      characteristic: formatShortUuid(FTMS_CONTROL_POINT),
      hex: bytesToHex(bytes),
      decoded: parsed
        ? `FTMS Ack op=0x${parsed.requestOpCode.toString(16).toUpperCase().padStart(2, '0')} -> ${parsed.resultName}`
        : 'FTMS Control Indication',
    });

    if (
      parsed &&
      this.pendingFtmsAck &&
      this.pendingFtmsAck.requestOpCode === parsed.requestOpCode
    ) {
      const pending = this.pendingFtmsAck;
      this.pendingFtmsAck = null;
      clearTimeout(pending.timer);
      pending.resolve(parsed);
    }
  };

  private readonly handleFtmsStatus = (ev: Event): void => {
    const char = ev.target as BluetoothRemoteGATTCharacteristic | null;
    const value = char?.value;
    if (!value) return;

    const now = Date.now();
    const bytes = dataViewToBytes(value);
    this.emitPacket({
      timestampMs: now,
      device: 'trainer',
      direction: 'rx',
      characteristic: formatShortUuid(FTMS_STATUS),
      hex: bytesToHex(bytes),
      decoded: `FTMS Status 0x${bytes[0]?.toString(16).toUpperCase().padStart(2, '0') ?? '00'}`,
    });
  };

  private readonly handleCpsMeasurement = (ev: Event): void => {
    const char = ev.target as BluetoothRemoteGATTCharacteristic | null;
    const value = char?.value;
    if (!value) return;

    const now = Date.now();
    const bytes = dataViewToBytes(value);
    const { telemetry, crankState } = parseCyclingPower(value, this.cpsCrankState, now);
    this.cpsCrankState = crankState;

    const parts: string[] = [];
    if (telemetry.powerWatts !== undefined) parts.push(`${telemetry.powerWatts}W`);
    if (telemetry.cadenceRpm !== undefined) parts.push(`${telemetry.cadenceRpm.toFixed(1)}rpm`);

    this.emitPacket({
      timestampMs: now,
      device: 'trainer',
      direction: 'rx',
      characteristic: formatShortUuid(CPS_MEASUREMENT),
      hex: bytesToHex(bytes),
      decoded: `CPS: ${parts.join(' ')}`,
    });

    this.summary.lastSeenMs = now;
    this.emitTelemetry(telemetry);
  };

  private readonly handleZvsAsyncNotification = (ev: Event): void => {
    const char = ev.target as BluetoothRemoteGATTCharacteristic | null;
    const value = char?.value;
    if (!value) return;

    const now = Date.now();
    const bytes = dataViewToBytes(value);

    this.emitPacket({
      timestampMs: now,
      device: 'trainer',
      direction: 'rx',
      characteristic: formatShortUuid(ZVS_ASYNC_CHAR),
      hex: bytesToHex(bytes),
      decoded: describeZvsPacket(bytes),
    });

    const parsed = parseHubRidingData(bytes, now);
    if (parsed && !this.indoorBikeDataChar) {
      this.summary.lastSeenMs = now;
      this.emitTelemetry(parsed);
    }
  };

  private readonly handleZvsSyncTxIndication = (ev: Event): void => {
    const char = ev.target as BluetoothRemoteGATTCharacteristic | null;
    const value = char?.value;
    if (!value) return;

    const now = Date.now();
    const bytes = dataViewToBytes(value);
    const acked = isRideOnAck(bytes);

    this.emitPacket({
      timestampMs: now,
      device: 'trainer',
      direction: 'rx',
      characteristic: formatShortUuid(ZVS_SYNC_TX_CHAR),
      hex: bytesToHex(bytes),
      decoded: acked ? 'RideOn ACK' : describeZvsPacket(bytes),
    });

    if (acked && this.pendingRideOnResolve) {
      const resolve = this.pendingRideOnResolve;
      this.pendingRideOnResolve = null;
      resolve(true);
    }
  };

  // -------------------------------------------------------------------------
  // ITrainerTransport Public API
  // -------------------------------------------------------------------------

  async connect(options?: BleConnectOptions): Promise<void> {
    if (!isWebBluetoothSupported() || !navigator.bluetooth) {
      const err = new Error('Web Bluetooth is not supported in this browser.');
      this.updateSummary({ status: 'error', warning: err.message });
      throw err;
    }

    this.cancelReconnect();
    this.userInitiatedDisconnect = false;
    this.reconnectAttempt = 0;

    this.updateSummary({ status: 'connecting', warning: undefined });

    try {
      const requestOptions = buildTrainerRequestOptions(options);
      const device = await navigator.bluetooth.requestDevice(requestOptions);

      if (this.device && this.device !== device) {
        this.device.removeEventListener('gattserverdisconnected', this.handleDisconnected);
      }

      this.device = device;
      this.device.addEventListener('gattserverdisconnected', this.handleDisconnected);

      this.updateSummary({
        id: device.id,
        name: device.name || 'Smart Trainer',
        status: 'connecting',
      });

      await this.connectGattAndDiscover(device);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const isCancelled = /cancelled|canceled/i.test(message);
      this.updateSummary({
        status: isCancelled ? 'disconnected' : 'error',
        warning: isCancelled ? undefined : message,
      });
      throw err;
    }
  }

  async disconnect(): Promise<void> {
    this.userInitiatedDisconnect = true;
    this.cancelReconnect();
    this.gattQueue.clear(new Error('Trainer disconnected by user'));
    this.clearPendingAcks();

    await this.stopNotificationsBestEffort();
    this.detachCharacteristicListeners();

    if (this.device) {
      this.device.removeEventListener('gattserverdisconnected', this.handleDisconnected);
      if (this.device.gatt?.connected) {
        this.device.gatt.disconnect();
      }
    }

    this.server = null;
    this.zvsAvailable = false;
    this.cpsCrankState = null;

    this.updateSummary({
      status: 'disconnected',
      warning: undefined,
    });
  }

  getDeviceSummary(): DeviceSummary {
    return { ...this.summary };
  }

  hasNativeZvs(): boolean {
    return this.zvsAvailable && this.zvsSyncRxChar !== null;
  }

  async setErgPower(watts: number): Promise<void> {
    if (this.ftmsControlChar) {
      const payload = encodeFtmsSetTargetPower(
        watts,
        this.powerRange.minWatts,
        this.powerRange.maxWatts,
      );
      await this.writeFtmsCommand(
        payload,
        FTMS_OPCODE.SET_TARGET_POWER,
        `FTMS ERG ${Math.round(watts)}W`,
        'ftms_erg',
      );
      return;
    }

    if (this.wahooControlChar) {
      const payload = encodeWahooSetErgPower(watts);
      await this.writeCharacteristic(
        this.wahooControlChar,
        payload,
        { preferWithoutResponse: false, coalesceKey: 'ftms_erg' },
        formatShortUuid(WAHOO_CUSTOM_CONTROL),
        `Wahoo Legacy ERG ${Math.round(watts)}W`,
      );
    }
  }

  async setSimParameters(params: TrainerSimParameters): Promise<void> {
    if (this.ftmsControlChar) {
      const payload = encodeFtmsSetSimParams(params);
      await this.writeFtmsCommand(
        payload,
        FTMS_OPCODE.SET_INDOOR_BIKE_SIMULATION,
        `FTMS SIM grade=${params.gradePct.toFixed(2)}%`,
        'ftms_sim',
      );
      return;
    }

    if (this.wahooControlChar) {
      const gradePayload = encodeWahooSetSimGrade(params.gradePct);
      await this.writeCharacteristic(
        this.wahooControlChar,
        gradePayload,
        { preferWithoutResponse: false, coalesceKey: 'ftms_sim' },
        formatShortUuid(WAHOO_CUSTOM_CONTROL),
        `Wahoo Legacy Grade ${params.gradePct.toFixed(2)}%`,
      );
    }
  }

  async setResistanceLevel(pct: number): Promise<void> {
    if (this.ftmsControlChar) {
      const payload = encodeFtmsSetResistance(
        pct,
        Math.max(0, this.resistanceRange.minLevel),
        Math.min(255, Math.max(1, this.resistanceRange.maxLevel)),
      );
      await this.writeFtmsCommand(
        payload,
        FTMS_OPCODE.SET_TARGET_RESISTANCE,
        `FTMS Resistance ${Math.round(pct)}%`,
        'ftms_res',
      );
      return;
    }

    if (this.wahooControlChar) {
      const payload = encodeWahooSetResistance(pct);
      await this.writeCharacteristic(
        this.wahooControlChar,
        payload,
        { preferWithoutResponse: false, coalesceKey: 'ftms_res' },
        formatShortUuid(WAHOO_CUSTOM_CONTROL),
        `Wahoo Legacy Resistance ${Math.round(pct)}%`,
      );
    }
  }

  async setZvsGearRatio(
    ratio: number,
    bikeWeightKg?: number,
    riderWeightKg?: number,
  ): Promise<void> {
    if (!this.zvsSyncRxChar) return;
    const payload = encodeHubPhysicalParam({
      gearRatio: ratio,
      bikeWeightKg,
      riderWeightKg,
    });
    await this.writeCharacteristic(
      this.zvsSyncRxChar,
      payload,
      { preferWithoutResponse: true, coalesceKey: 'zvs_gear' },
      formatShortUuid(ZVS_SYNC_RX_CHAR),
      describeZvsPacket(payload),
    );
  }

  async setZvsSimulation(params: TrainerSimParameters): Promise<void> {
    if (!this.zvsSyncRxChar) return;
    const payload = encodeHubSimulationParam(params);
    await this.writeCharacteristic(
      this.zvsSyncRxChar,
      payload,
      { preferWithoutResponse: true, coalesceKey: 'zvs_sim' },
      formatShortUuid(ZVS_SYNC_RX_CHAR),
      describeZvsPacket(payload),
    );
  }

  async setZvsPowerTarget(watts: number): Promise<void> {
    if (!this.zvsSyncRxChar) return;
    const payload = encodeHubPowerTarget(watts);
    await this.writeCharacteristic(
      this.zvsSyncRxChar,
      payload,
      { preferWithoutResponse: true, coalesceKey: 'zvs_erg' },
      formatShortUuid(ZVS_SYNC_RX_CHAR),
      describeZvsPacket(payload),
    );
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
  // GATT Discovery & Handshake Sequence
  // -------------------------------------------------------------------------

  private async connectGattAndDiscover(device: BluetoothDevice): Promise<void> {
    if (!device.gatt) {
      throw new Error('Selected BLE trainer does not expose a GATT server.');
    }

    this.detachCharacteristicListeners();
    this.zvsAvailable = false;
    this.cpsCrankState = null;

    this.server = await device.gatt.connect();

    // 1. Discover & initialize FTMS (0x1826)
    const hasFtms = await this.initFtmsService(this.server);

    // 2. Discover & initialize Native Zwift Virtual Shifting (0xFC82 -> legacy fallback)
    const hasZvs = await this.initZvsService(this.server);
    this.zvsAvailable = hasZvs;

    // 3. Discover CPS (0x1818) for telemetry fallback and/or Wahoo legacy control fallback
    const hasWahooLegacy = await this.initCpsAndWahooFallback(this.server, hasFtms);

    // 4. Optional Device Information (0x180A) & Battery (0x180F)
    await this.readDeviceMetadata(this.server);

    const protocolParts: string[] = [];
    if (hasFtms) protocolParts.push('FTMS');
    if (hasZvs) protocolParts.push('Native ZVS');
    if (!hasFtms && hasWahooLegacy) protocolParts.push('Wahoo Legacy');
    if (protocolParts.length === 0) protocolParts.push('BLE');

    this.updateSummary({
      id: device.id,
      name: device.name || this.summary.name,
      status: 'connected',
      protocol: protocolParts.join(' + '),
      lastSeenMs: Date.now(),
      warning: undefined,
    });
  }

  private async initFtmsService(
    server: BluetoothRemoteGATTServer,
  ): Promise<boolean> {
    let ftmsService: BluetoothRemoteGATTService;
    try {
      ftmsService = await server.getPrimaryService(FTMS);
    } catch {
      return false;
    }

    // Read capability characteristics (best effort)
    await this.readOptionalFtmsCapabilities(ftmsService);

    // Subscribe to Indoor Bike Data (0x2AD2)
    try {
      const bikeData = await ftmsService.getCharacteristic(INDOOR_BIKE_DATA);
      this.indoorBikeDataChar = bikeData;
      bikeData.addEventListener('characteristicvaluechanged', this.handleIndoorBikeData);
      await this.gattQueue.enqueue(() => bikeData.startNotifications(), {
        label: 'startNotifications(0x2AD2)',
      });
    } catch {
      this.indoorBikeDataChar = null;
    }

    // Subscribe to FTMS Status (0x2ADA) optionally
    try {
      const statusChar = await ftmsService.getCharacteristic(FTMS_STATUS);
      this.ftmsStatusChar = statusChar;
      statusChar.addEventListener('characteristicvaluechanged', this.handleFtmsStatus);
      await this.gattQueue.enqueue(() => statusChar.startNotifications(), {
        label: 'startNotifications(0x2ADA)',
      });
    } catch {
      this.ftmsStatusChar = null;
    }

    // Subscribe to FTMS Control Point (0x2AD9, Indicate via startNotifications) and request control
    try {
      const cp = await ftmsService.getCharacteristic(FTMS_CONTROL_POINT);
      this.ftmsControlChar = cp;
      cp.addEventListener(
        'characteristicvaluechanged',
        this.handleFtmsControlIndication,
      );
      await this.gattQueue.enqueue(() => cp.startNotifications(), {
        label: 'startNotifications(0x2AD9)',
      });

      await this.writeFtmsCommand(
        encodeFtmsRequestControl(),
        FTMS_OPCODE.REQUEST_CONTROL,
        'FTMS Request Control (0x00)',
      );
      await this.writeFtmsCommand(
        encodeFtmsStartResume(),
        FTMS_OPCODE.START_OR_RESUME,
        'FTMS Start/Resume (0x07)',
      );
    } catch {
      this.ftmsControlChar = null;
    }

    return this.indoorBikeDataChar !== null || this.ftmsControlChar !== null;
  }

  private async readOptionalFtmsCapabilities(
    ftmsService: BluetoothRemoteGATTService,
  ): Promise<void> {
    try {
      const featChar = await ftmsService.getCharacteristic(FTMS_FEATURE);
      const val = await this.gattQueue.enqueue(() => featChar.readValue(), {
        label: 'readValue(0x2ACC)',
      });
      parseFtmsFeature(val);
    } catch {
      // Optional
    }

    try {
      const resRangeChar = await ftmsService.getCharacteristic(
        FTMS_SUPPORTED_RESISTANCE_RANGE,
      );
      const val = await this.gattQueue.enqueue(() => resRangeChar.readValue(), {
        label: 'readValue(0x2AD6)',
      });
      const parsed = parseFtmsResistanceRange(val);
      if (parsed) this.resistanceRange = parsed;
    } catch {
      // Optional
    }

    try {
      const powerRangeChar = await ftmsService.getCharacteristic(
        FTMS_SUPPORTED_POWER_RANGE,
      );
      const val = await this.gattQueue.enqueue(() => powerRangeChar.readValue(), {
        label: 'readValue(0x2AD8)',
      });
      const parsed = parseFtmsPowerRange(val);
      if (parsed) this.powerRange = parsed;
    } catch {
      // Optional
    }
  }

  private async initZvsService(
    server: BluetoothRemoteGATTServer,
  ): Promise<boolean> {
    let zvsService: BluetoothRemoteGATTService | null = null;
    try {
      zvsService = await server.getPrimaryService(ZVS_SERVICE_SHORT);
    } catch {
      try {
        zvsService = await server.getPrimaryService(ZVS_SERVICE_LEGACY);
      } catch {
        return false;
      }
    }

    try {
      const syncRx = await zvsService.getCharacteristic(ZVS_SYNC_RX_CHAR);
      this.zvsSyncRxChar = syncRx;
    } catch {
      return false;
    }

    // Subscribe to 00000002 (Async Notify) and 00000004 (Sync TX Indicate) BEFORE writing "RideOn"
    try {
      const asyncChar = await zvsService.getCharacteristic(ZVS_ASYNC_CHAR);
      this.zvsAsyncChar = asyncChar;
      asyncChar.addEventListener(
        'characteristicvaluechanged',
        this.handleZvsAsyncNotification,
      );
      await this.gattQueue.enqueue(() => asyncChar.startNotifications(), {
        label: 'startNotifications(ZVS 00000002)',
      });
    } catch {
      this.zvsAsyncChar = null;
    }

    try {
      const syncTx = await zvsService.getCharacteristic(ZVS_SYNC_TX_CHAR);
      this.zvsSyncTxChar = syncTx;
      syncTx.addEventListener(
        'characteristicvaluechanged',
        this.handleZvsSyncTxIndication,
      );
      await this.gattQueue.enqueue(() => syncTx.startNotifications(), {
        label: 'startNotifications(ZVS 00000004)',
      });
    } catch {
      this.zvsSyncTxChar = null;
    }

    // Send "RideOn" handshake and gracefully await optional ack (1500ms timeout)
    const ackPromise = this.zvsSyncTxChar
      ? new Promise<boolean>((resolve) => {
          const timer = setTimeout(() => {
            this.pendingRideOnResolve = null;
            resolve(false);
          }, 1500);
          this.pendingRideOnResolve = (acked) => {
            clearTimeout(timer);
            resolve(acked);
          };
        })
      : Promise.resolve(false);

    try {
      await this.writeCharacteristic(
        this.zvsSyncRxChar,
        RIDE_ON_BYTES,
        { preferWithoutResponse: true },
        formatShortUuid(ZVS_SYNC_RX_CHAR),
        'RideOn handshake',
      );
      await ackPromise;
    } catch {
      // Some trainers accept HubCommand 0x04 without echoing RideOn
    }

    return true;
  }

  private async initCpsAndWahooFallback(
    server: BluetoothRemoteGATTServer,
    hasFtms: boolean,
  ): Promise<boolean> {
    let cpsService: BluetoothRemoteGATTService;
    try {
      cpsService = await server.getPrimaryService(CPS);
    } catch {
      return false;
    }

    // Subscribe to CPS 0x2A63 if FTMS Indoor Bike Data is unavailable
    if (!this.indoorBikeDataChar) {
      try {
        const cpsChar = await cpsService.getCharacteristic(CPS_MEASUREMENT);
        this.cpsMeasurementChar = cpsChar;
        cpsChar.addEventListener(
          'characteristicvaluechanged',
          this.handleCpsMeasurement,
        );
        await this.gattQueue.enqueue(() => cpsChar.startNotifications(), {
          label: 'startNotifications(0x2A63)',
        });
      } catch {
        this.cpsMeasurementChar = null;
      }
    }

    // Check Wahoo Legacy Custom Control Point (A026E005) if FTMS 0x2AD9 is unavailable
    if (!hasFtms || !this.ftmsControlChar) {
      try {
        const wahooChar = await cpsService.getCharacteristic(WAHOO_CUSTOM_CONTROL);
        this.wahooControlChar = wahooChar;
        await this.writeCharacteristic(
          wahooChar,
          encodeWahooUnlock(),
          { preferWithoutResponse: false },
          formatShortUuid(WAHOO_CUSTOM_CONTROL),
          'Wahoo Legacy Unlock (0x20)',
        );
        await this.writeCharacteristic(
          wahooChar,
          encodeWahooSetSimParams(80, 0.004, 0.51),
          { preferWithoutResponse: false },
          formatShortUuid(WAHOO_CUSTOM_CONTROL),
          'Wahoo Legacy Init Sim Params',
        );
        return true;
      } catch {
        this.wahooControlChar = null;
      }
    }

    return false;
  }

  private async readDeviceMetadata(
    server: BluetoothRemoteGATTServer,
  ): Promise<void> {
    try {
      const dis = await server.getPrimaryService(DEVICE_INFO);
      try {
        const mfrChar = await dis.getCharacteristic(MANUFACTURER_NAME);
        const val = await this.gattQueue.enqueue(() => mfrChar.readValue(), {
          label: 'readValue(0x2A29)',
        });
        this.summary.manufacturer = TEXT_DECODER.decode(dataViewToBytes(val)).replace(
          /\0/g,
          '',
        );
      } catch {
        // Optional
      }
      try {
        const fwChar = await dis.getCharacteristic(FIRMWARE_REVISION);
        const val = await this.gattQueue.enqueue(() => fwChar.readValue(), {
          label: 'readValue(0x2A26)',
        });
        this.summary.firmware = TEXT_DECODER.decode(dataViewToBytes(val)).replace(
          /\0/g,
          '',
        );
      } catch {
        // Optional
      }
    } catch {
      // DIS optional
    }

    try {
      const bas = await server.getPrimaryService(BATTERY_SERVICE);
      const battChar = await bas.getCharacteristic(BATTERY_LEVEL);
      const val = await this.gattQueue.enqueue(() => battChar.readValue(), {
        label: 'readValue(0x2A19)',
      });
      if (val.byteLength >= 1) {
        this.summary.batteryLevel = val.getUint8(0);
      }
    } catch {
      // Mains-powered trainers usually omit Battery Service
    }
  }

  // -------------------------------------------------------------------------
  // Serialized Write Helpers
  // -------------------------------------------------------------------------

  private async writeFtmsCommand(
    payload: Uint8Array,
    requestOpCode: number,
    decoded: string,
    coalesceKey?: string,
  ): Promise<FtmsControlResponse | null> {
    const cp = this.ftmsControlChar;
    if (!cp) return null;

    return this.gattQueue.enqueue(
      async () => {
        const ackPromise = new Promise<FtmsControlResponse | null>((resolve) => {
          this.clearPendingFtmsAck();
          const timer = setTimeout(() => {
            this.pendingFtmsAck = null;
            resolve(null);
          }, 1500);
          this.pendingFtmsAck = { requestOpCode, resolve, timer };
        });

        this.emitPacket({
          timestampMs: Date.now(),
          device: 'trainer',
          direction: 'tx',
          characteristic: formatShortUuid(FTMS_CONTROL_POINT),
          hex: bytesToHex(payload),
          decoded,
        });

        const buf = toBufferSource(payload);
        if (typeof cp.writeValueWithResponse === 'function') {
          await cp.writeValueWithResponse(buf);
        } else {
          await cp.writeValue(buf);
        }

        return ackPromise;
      },
      { coalesceKey, label: decoded },
    );
  }

  private async writeCharacteristic(
    char: BluetoothRemoteGATTCharacteristic,
    payload: Uint8Array,
    opts: { preferWithoutResponse: boolean; coalesceKey?: string },
    shortUuid: string,
    decoded: string,
  ): Promise<void> {
    await this.gattQueue.enqueue(
      async () => {
        this.emitPacket({
          timestampMs: Date.now(),
          device: 'trainer',
          direction: 'tx',
          characteristic: shortUuid,
          hex: bytesToHex(payload),
          decoded,
        });

        const buf = toBufferSource(payload);
        if (
          opts.preferWithoutResponse &&
          char.properties.writeWithoutResponse &&
          typeof char.writeValueWithoutResponse === 'function'
        ) {
          await char.writeValueWithoutResponse(buf);
        } else if (typeof char.writeValueWithResponse === 'function') {
          await char.writeValueWithResponse(buf);
        } else {
          await char.writeValue(buf);
        }
      },
      { coalesceKey: opts.coalesceKey, label: decoded },
    );
  }

  // -------------------------------------------------------------------------
  // Reconnect & Cleanup
  // -------------------------------------------------------------------------

  private scheduleReconnect(): void {
    const device = this.device;
    if (!device || this.reconnectAttempt >= 3) {
      this.updateSummary({
        status: 'disconnected',
        warning: 'Trainer connection lost. Reconnect to resume control.',
      });
      return;
    }

    this.reconnectAttempt++;
    const backoffMs = 1000 * Math.pow(2, this.reconnectAttempt - 1);
    this.updateSummary({
      status: 'reconnecting',
      warning: `Trainer disconnected — reconnecting (${this.reconnectAttempt}/3)...`,
    });

    this.reconnectTimer = setTimeout(async () => {
      this.reconnectTimer = null;
      if (this.userInitiatedDisconnect || !this.device) return;
      try {
        await this.connectGattAndDiscover(this.device);
        this.reconnectAttempt = 0;
      } catch {
        this.scheduleReconnect();
      }
    }, backoffMs);
  }

  private cancelReconnect(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private clearPendingFtmsAck(): void {
    if (this.pendingFtmsAck) {
      clearTimeout(this.pendingFtmsAck.timer);
      this.pendingFtmsAck.resolve(null);
      this.pendingFtmsAck = null;
    }
  }

  private clearPendingAcks(): void {
    this.clearPendingFtmsAck();
    if (this.pendingRideOnResolve) {
      this.pendingRideOnResolve(false);
      this.pendingRideOnResolve = null;
    }
  }

  private async stopNotificationsBestEffort(): Promise<void> {
    const chars = [
      this.indoorBikeDataChar,
      this.ftmsControlChar,
      this.ftmsStatusChar,
      this.cpsMeasurementChar,
      this.zvsAsyncChar,
      this.zvsSyncTxChar,
    ];
    for (const c of chars) {
      if (!c) continue;
      try {
        if (this.server?.connected) {
          await c.stopNotifications();
        }
      } catch {
        // Ignore teardown errors on dropped links
      }
    }
  }

  private detachCharacteristicListeners(): void {
    this.indoorBikeDataChar?.removeEventListener(
      'characteristicvaluechanged',
      this.handleIndoorBikeData,
    );
    this.ftmsControlChar?.removeEventListener(
      'characteristicvaluechanged',
      this.handleFtmsControlIndication,
    );
    this.ftmsStatusChar?.removeEventListener(
      'characteristicvaluechanged',
      this.handleFtmsStatus,
    );
    this.cpsMeasurementChar?.removeEventListener(
      'characteristicvaluechanged',
      this.handleCpsMeasurement,
    );
    this.zvsAsyncChar?.removeEventListener(
      'characteristicvaluechanged',
      this.handleZvsAsyncNotification,
    );
    this.zvsSyncTxChar?.removeEventListener(
      'characteristicvaluechanged',
      this.handleZvsSyncTxIndication,
    );

    this.indoorBikeDataChar = null;
    this.ftmsControlChar = null;
    this.ftmsStatusChar = null;
    this.cpsMeasurementChar = null;
    this.wahooControlChar = null;
    this.zvsAsyncChar = null;
    this.zvsSyncRxChar = null;
    this.zvsSyncTxChar = null;
  }

  private updateSummary(patch: Partial<DeviceSummary>): void {
    this.summary = { ...this.summary, ...patch };
    const snapshot = this.getDeviceSummary();
    for (const cb of this.statusListeners) {
      cb(snapshot);
    }
  }

  private emitTelemetry(event: TrainerTelemetryEvent): void {
    for (const cb of this.telemetryListeners) {
      cb(event);
    }
  }

  private emitPacket(packet: RawBlePacket): void {
    for (const cb of this.packetListeners) {
      cb(packet);
    }
  }
}
