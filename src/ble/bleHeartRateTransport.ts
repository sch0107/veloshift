/**
 * Real Web Bluetooth Heart Rate Monitor Transport implementing `IHeartRateTransport`
 * for standard BLE Heart Rate Service (0x180D / 0x2A37).
 */

import type {
  BleConnectOptions,
  DeviceSummary,
  HeartRateReading,
  IHeartRateTransport,
  RawBlePacket,
  Unsubscribe,
} from '../types';
import { isWebBluetoothSupported } from './bleTrainerTransport';
import { parseHeartRate } from './ftms';
import { GattQueue } from './gattQueue';
import {
  BATTERY_LEVEL,
  BATTERY_SERVICE,
  BLE_OPTIONAL_SERVICES,
  DEVICE_INFO,
  FIRMWARE_REVISION,
  HRS,
  HR_MEASUREMENT,
  MANUFACTURER_NAME,
  bytesToHex,
  dataViewToBytes,
  formatShortUuid,
} from './uuids';

const TEXT_DECODER = new TextDecoder('utf-8');

/**
 * Build Web Bluetooth `requestDevice()` options for BLE Heart Rate Monitors.
 * Never uses `manufacturerData` filters.
 */
export function buildHrmRequestOptions(
  options?: BleConnectOptions,
): RequestDeviceOptions {
  if (options?.acceptAllDevices) {
    return {
      acceptAllDevices: true,
      optionalServices: [...BLE_OPTIONAL_SERVICES],
    };
  }
  return {
    filters: [{ services: [HRS] }],
    optionalServices: [...BLE_OPTIONAL_SERVICES],
  };
}

export class BleHeartRateTransport implements IHeartRateTransport {
  private readonly gattQueue = new GattQueue({
    timeoutMs: 5000,
    maxRetries: 3,
    retryBaseDelayMs: 60,
  });

  private device: BluetoothDevice | null = null;
  private server: BluetoothRemoteGATTServer | null = null;
  private hrChar: BluetoothRemoteGATTCharacteristic | null = null;

  private userInitiatedDisconnect = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempt = 0;

  private summary: DeviceSummary = {
    id: '',
    name: 'Heart Rate Monitor',
    status: 'disconnected',
  };

  private readonly hrListeners = new Set<(reading: HeartRateReading) => void>();
  private readonly statusListeners = new Set<(summary: DeviceSummary) => void>();
  private readonly packetListeners = new Set<(packet: RawBlePacket) => void>();

  private readonly handleDisconnected = (): void => {
    this.gattQueue.clear(new Error('HRM BLE disconnected'));
    this.detachCharacteristicListeners();

    if (this.userInitiatedDisconnect) {
      this.updateSummary({ status: 'disconnected', warning: undefined });
      return;
    }

    this.scheduleReconnect();
  };

  private readonly handleHrMeasurement = (ev: Event): void => {
    const char = ev.target as BluetoothRemoteGATTCharacteristic | null;
    const value = char?.value;
    if (!value) return;

    const now = Date.now();
    const bytes = dataViewToBytes(value);
    const reading = parseHeartRate(value, now);

    this.emitPacket({
      timestampMs: now,
      device: 'hrm',
      direction: 'rx',
      characteristic: formatShortUuid(HR_MEASUREMENT),
      hex: bytesToHex(bytes),
      decoded: `HR: ${reading.bpm} bpm`,
    });

    this.summary.lastSeenMs = now;
    for (const cb of this.hrListeners) {
      cb(reading);
    }
  };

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
      const requestOptions = buildHrmRequestOptions(options);
      const device = await navigator.bluetooth.requestDevice(requestOptions);

      if (this.device && this.device !== device) {
        this.device.removeEventListener('gattserverdisconnected', this.handleDisconnected);
      }

      this.device = device;
      this.device.addEventListener('gattserverdisconnected', this.handleDisconnected);

      this.updateSummary({
        id: device.id,
        name: device.name || 'Heart Rate Monitor',
        status: 'connecting',
      });

      await this.connectGattAndSubscribe(device);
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
    this.gattQueue.clear(new Error('HRM disconnected by user'));

    if (this.hrChar && this.server?.connected) {
      try {
        await this.hrChar.stopNotifications();
      } catch {
        // Ignore teardown errors
      }
    }

    this.detachCharacteristicListeners();

    if (this.device) {
      this.device.removeEventListener('gattserverdisconnected', this.handleDisconnected);
      if (this.device.gatt?.connected) {
        this.device.gatt.disconnect();
      }
    }

    this.server = null;
    this.updateSummary({
      status: 'disconnected',
      warning: undefined,
    });
  }

  getDeviceSummary(): DeviceSummary {
    return { ...this.summary };
  }

  onHeartRate(cb: (reading: HeartRateReading) => void): Unsubscribe {
    this.hrListeners.add(cb);
    return () => {
      this.hrListeners.delete(cb);
    };
  }

  onStatusChange(cb: (summary: DeviceSummary) => void): Unsubscribe {
    this.statusListeners.add(cb);
    return () => {
      this.statusListeners.delete(cb);
    };
  }

  onPacket(cb: (packet: RawBlePacket) => void): Unsubscribe {
    this.packetListeners.add(cb);
    return () => {
      this.packetListeners.delete(cb);
    };
  }

  private async connectGattAndSubscribe(device: BluetoothDevice): Promise<void> {
    if (!device.gatt) {
      throw new Error('Selected BLE HRM does not expose a GATT server.');
    }

    this.detachCharacteristicListeners();
    this.server = await device.gatt.connect();

    const hrsService = await this.server.getPrimaryService(HRS);
    this.hrChar = await hrsService.getCharacteristic(HR_MEASUREMENT);
    this.hrChar.addEventListener(
      'characteristicvaluechanged',
      this.handleHrMeasurement,
    );
    await this.gattQueue.enqueue(() => this.hrChar!.startNotifications(), {
      label: 'startNotifications(0x2A37)',
    });

    await this.readOptionalMetadata(this.server);

    this.updateSummary({
      id: device.id,
      name: device.name || this.summary.name,
      status: 'connected',
      protocol: 'BLE HRS (0x180D)',
      lastSeenMs: Date.now(),
      warning: undefined,
    });
  }

  private async readOptionalMetadata(
    server: BluetoothRemoteGATTServer,
  ): Promise<void> {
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
      // Optional
    }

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
      // Optional
    }
  }

  private scheduleReconnect(): void {
    const device = this.device;
    if (!device || this.reconnectAttempt >= 3) {
      this.updateSummary({
        status: 'disconnected',
        warning: 'Heart rate monitor disconnected.',
      });
      return;
    }

    this.reconnectAttempt++;
    const backoffMs = 1000 * Math.pow(2, this.reconnectAttempt - 1);
    this.updateSummary({
      status: 'reconnecting',
      warning: `HRM disconnected — reconnecting (${this.reconnectAttempt}/3)...`,
    });

    this.reconnectTimer = setTimeout(async () => {
      this.reconnectTimer = null;
      if (this.userInitiatedDisconnect || !this.device) return;
      try {
        await this.connectGattAndSubscribe(this.device);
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

  private detachCharacteristicListeners(): void {
    this.hrChar?.removeEventListener(
      'characteristicvaluechanged',
      this.handleHrMeasurement,
    );
    this.hrChar = null;
  }

  private updateSummary(patch: Partial<DeviceSummary>): void {
    this.summary = { ...this.summary, ...patch };
    const snapshot = this.getDeviceSummary();
    for (const cb of this.statusListeners) {
      cb(snapshot);
    }
  }

  private emitPacket(packet: RawBlePacket): void {
    for (const cb of this.packetListeners) {
      cb(packet);
    }
  }
}
