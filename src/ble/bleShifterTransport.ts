/**
 * Real Web Bluetooth Shifter Transport implementing `IShifterTransport`
 * for Zwift Click v1 (`0x37`), Zwift Click v2 (`0x23`), and Zwift Ride (`0x23`).
 *
 * Follows docs/ble-protocol-spec.md (§3.2–§3.6 & §7.2):
 *   - Discovers 0xFC82 first, falling back to legacy 00000001-19ca-4651-86e5-fa29dcdd09d1
 *   - Subscribes to 00000002 (Async Notify) & 00000004 (Sync TX Indicate) BEFORE writing "RideOn"
 *   - Serializes all GATT calls through `GattQueue`
 *   - Runs the 60-second Left-Pod Lockout Watchdog in `click_v2_dual` mode
 *   - Supports Learn Mode, presets, custom bindings, and virtual `simulateButton()`
 */

import type {
  BleConnectOptions,
  DeviceSummary,
  IShifterTransport,
  RawBlePacket,
  ShifterAction,
  ShifterBinding,
  ShifterButtonEvent,
  ShifterGesture,
  ShifterPresetId,
  Unsubscribe,
} from '../types';
import { isWebBluetoothSupported } from './bleTrainerTransport';
import { GattQueue } from './gattQueue';
import {
  BATTERY_LEVEL,
  BATTERY_SERVICE,
  BLE_OPTIONAL_SERVICES,
  DEVICE_INFO,
  FIRMWARE_REVISION,
  MANUFACTURER_NAME,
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
import { RIDE_ON_BYTES, isRideOnAck } from './zvs';
import {
  CLICK_V2_LOCKOUT_WARNING,
  ZwiftClickDecoder,
} from './zwiftClick';

const TEXT_DECODER = new TextDecoder('utf-8');

/**
 * Build Web Bluetooth `requestDevice()` options for Zwift Click v1/v2 & Zwift Ride.
 * Never uses `manufacturerData` filters (breaks Bluefy / older BlueZ).
 */
export function buildShifterRequestOptions(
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
      { services: [ZVS_SERVICE_SHORT] },
      { services: [ZVS_SERVICE_LEGACY] },
      { namePrefix: 'Zwift' },
    ],
    optionalServices: [...BLE_OPTIONAL_SERVICES],
  };
}

export class BleShifterTransport implements IShifterTransport {
  private readonly gattQueue = new GattQueue({
    timeoutMs: 5000,
    maxRetries: 3,
    retryBaseDelayMs: 60,
  });

  private readonly decoder: ZwiftClickDecoder;

  private device: BluetoothDevice | null = null;
  private server: BluetoothRemoteGATTServer | null = null;
  private asyncChar: BluetoothRemoteGATTCharacteristic | null = null;
  private syncRxChar: BluetoothRemoteGATTCharacteristic | null = null;
  private syncTxChar: BluetoothRemoteGATTCharacteristic | null = null;

  private connectedAtMs: number | null = null;
  private pendingRideOnResolve: ((acked: boolean) => void) | null = null;
  private watchdogTimer: ReturnType<typeof setInterval> | null = null;
  private userInitiatedDisconnect = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempt = 0;

  private summary: DeviceSummary = {
    id: '',
    name: 'Zwift Click',
    status: 'disconnected',
  };

  private readonly buttonListeners = new Set<(event: ShifterButtonEvent) => void>();
  private readonly packetListeners = new Set<(packet: RawBlePacket) => void>();
  private readonly statusListeners = new Set<(summary: DeviceSummary) => void>();
  private readonly lockoutListeners = new Set<(warning: string | null) => void>();

  constructor(initialPreset: ShifterPresetId = 'click_v2_right_only') {
    this.decoder = new ZwiftClickDecoder({
      preset: initialPreset,
      onButtonEvent: (event) => {
        for (const cb of this.buttonListeners) {
          cb(event);
        }
      },
      onLockoutWarning: (warning) => {
        this.updateSummary({ warning: warning ?? undefined });
        for (const cb of this.lockoutListeners) {
          cb(warning);
        }
      },
    });
  }

  private readonly handleDisconnected = (): void => {
    this.gattQueue.clear(new Error('Shifter BLE disconnected'));
    this.stopWatchdog();
    this.clearPendingRideOn();
    this.detachCharacteristicListeners();

    const elapsedMs =
      this.connectedAtMs !== null ? Date.now() - this.connectedAtMs : null;
    this.decoder.setConnected(false);

    if (this.userInitiatedDisconnect) {
      this.updateSummary({ status: 'disconnected', warning: undefined });
      return;
    }

    // If disconnected near the 50–70s Click v2 Left-pod lockout window in dual mode, surface guidance
    if (
      this.decoder.getPreset() === 'click_v2_dual' &&
      elapsedMs !== null &&
      elapsedMs >= 45_000 &&
      elapsedMs <= 80_000
    ) {
      for (const cb of this.lockoutListeners) {
        cb(CLICK_V2_LOCKOUT_WARNING);
      }
      this.updateSummary({
        status: 'disconnected',
        warning: CLICK_V2_LOCKOUT_WARNING,
      });
      return;
    }

    this.scheduleReconnect();
  };

  private readonly handleAsyncNotification = (ev: Event): void => {
    const char = ev.target as BluetoothRemoteGATTCharacteristic | null;
    const value = char?.value;
    if (!value) return;

    const now = Date.now();
    const bytes = dataViewToBytes(value);
    const info = this.decoder.processPacket(bytes, now);

    this.emitPacket({
      timestampMs: now,
      device: 'shifter',
      direction: 'rx',
      characteristic: formatShortUuid(ZVS_ASYNC_CHAR),
      hex: bytesToHex(bytes),
      decoded: info.summary,
    });

    this.summary.lastSeenMs = now;
    if (info.protocol && this.summary.protocol !== this.formatProtocolLabel(info.protocol)) {
      this.updateSummary({ protocol: this.formatProtocolLabel(info.protocol) });
    }
  };

  private readonly handleSyncTxIndication = (ev: Event): void => {
    const char = ev.target as BluetoothRemoteGATTCharacteristic | null;
    const value = char?.value;
    if (!value) return;

    const now = Date.now();
    const bytes = dataViewToBytes(value);
    const acked = isRideOnAck(bytes);

    this.emitPacket({
      timestampMs: now,
      device: 'shifter',
      direction: 'rx',
      characteristic: formatShortUuid(ZVS_SYNC_TX_CHAR),
      hex: bytesToHex(bytes),
      decoded: acked ? 'RideOn ACK (unencrypted)' : `Sync TX (${bytes.length}B)`,
    });

    if (acked && this.pendingRideOnResolve) {
      const resolve = this.pendingRideOnResolve;
      this.pendingRideOnResolve = null;
      resolve(true);
    }
  };

  // -------------------------------------------------------------------------
  // IShifterTransport Public API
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
      const requestOptions = buildShifterRequestOptions(options);
      const device = await navigator.bluetooth.requestDevice(requestOptions);

      if (this.device && this.device !== device) {
        this.device.removeEventListener('gattserverdisconnected', this.handleDisconnected);
      }

      this.device = device;
      this.device.addEventListener('gattserverdisconnected', this.handleDisconnected);

      this.updateSummary({
        id: device.id,
        name: device.name || 'Zwift Click',
        status: 'connecting',
      });

      await this.connectGattAndHandshake(device);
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
    this.stopWatchdog();
    this.gattQueue.clear(new Error('Shifter disconnected by user'));
    this.clearPendingRideOn();

    await this.stopNotificationsBestEffort();
    this.detachCharacteristicListeners();

    if (this.device) {
      this.device.removeEventListener('gattserverdisconnected', this.handleDisconnected);
      if (this.device.gatt?.connected) {
        this.device.gatt.disconnect();
      }
    }

    this.server = null;
    this.connectedAtMs = null;
    this.decoder.setConnected(false);

    this.updateSummary({
      status: 'disconnected',
      warning: undefined,
    });
  }

  getDeviceSummary(): DeviceSummary {
    return { ...this.summary };
  }

  setPreset(preset: ShifterPresetId): void {
    this.decoder.setPreset(preset);
    if (this.summary.status === 'connected') {
      this.updateSummary({
        protocol: this.formatProtocolLabel(this.decoder.getDetectedProtocol()),
      });
    }
  }

  setBindings(bindings: ShifterBinding[]): void {
    this.decoder.setBindings(bindings);
  }

  startLearnAction(action: ShifterAction): void {
    this.decoder.startLearnAction(action);
  }

  cancelLearnAction(): void {
    this.decoder.cancelLearnAction();
  }

  simulateButton(buttonKey: string, gesture: ShifterGesture = 'press'): void {
    const event = this.decoder.simulateButton(buttonKey, gesture);
    if (event.rawHex) {
      this.emitPacket({
        timestampMs: event.timestampMs,
        device: 'shifter',
        direction: 'rx',
        characteristic: formatShortUuid(ZVS_ASYNC_CHAR),
        hex: event.rawHex,
        decoded: `Virtual ${event.buttonLabel} (${event.gesture}) -> ${event.action}`,
      });
    }
  }

  onButtonEvent(cb: (event: ShifterButtonEvent) => void): Unsubscribe {
    this.buttonListeners.add(cb);
    return () => {
      this.buttonListeners.delete(cb);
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

  onLockoutWarning(cb: (warning: string | null) => void): Unsubscribe {
    this.lockoutListeners.add(cb);
    return () => {
      this.lockoutListeners.delete(cb);
    };
  }

  // -------------------------------------------------------------------------
  // GATT Discovery & "RideOn" Handshake
  // -------------------------------------------------------------------------

  private async connectGattAndHandshake(device: BluetoothDevice): Promise<void> {
    if (!device.gatt) {
      throw new Error('Selected BLE shifter does not expose a GATT server.');
    }

    this.detachCharacteristicListeners();
    this.server = await device.gatt.connect();

    // Look up 0xFC82 first, fall back to legacy 00000001-19ca-4651-86e5-fa29dcdd09d1
    let service: BluetoothRemoteGATTService;
    try {
      service = await this.server.getPrimaryService(ZVS_SERVICE_SHORT);
    } catch {
      service = await this.server.getPrimaryService(ZVS_SERVICE_LEGACY);
    }

    this.asyncChar = await service.getCharacteristic(ZVS_ASYNC_CHAR);
    this.syncRxChar = await service.getCharacteristic(ZVS_SYNC_RX_CHAR);
    this.syncTxChar = await service.getCharacteristic(ZVS_SYNC_TX_CHAR);

    // Subscribe BEFORE writing "RideOn" (strictly serialized via GattQueue)
    this.asyncChar.addEventListener(
      'characteristicvaluechanged',
      this.handleAsyncNotification,
    );
    await this.gattQueue.enqueue(() => this.asyncChar!.startNotifications(), {
      label: 'startNotifications(Shifter 00000002)',
    });

    this.syncTxChar.addEventListener(
      'characteristicvaluechanged',
      this.handleSyncTxIndication,
    );
    await this.gattQueue.enqueue(() => this.syncTxChar!.startNotifications(), {
      label: 'startNotifications(Shifter 00000004)',
    });

    // Send 6-byte ASCII "RideOn" handshake and await acknowledgment up to 3 s
    const ackPromise = new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => {
        this.pendingRideOnResolve = null;
        resolve(false);
      }, 3000);
      this.pendingRideOnResolve = (acked) => {
        clearTimeout(timer);
        resolve(acked);
      };
    });

    await this.gattQueue.enqueue(
      async () => {
        const char = this.syncRxChar!;
        this.emitPacket({
          timestampMs: Date.now(),
          device: 'shifter',
          direction: 'tx',
          characteristic: formatShortUuid(ZVS_SYNC_RX_CHAR),
          hex: bytesToHex(RIDE_ON_BYTES),
          decoded: 'RideOn handshake',
        });

        const buf = toBufferSource(RIDE_ON_BYTES);
        if (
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
      { label: 'write(RideOn)' },
    );

    const acked = await ackPromise;

    // Optional Battery (0x180F) & Device Info (0x180A)
    await this.readOptionalMetadata(this.server);

    const now = Date.now();
    this.connectedAtMs = now;
    this.decoder.setConnected(true, now);
    this.startWatchdog();

    this.updateSummary({
      id: device.id,
      name: device.name || this.summary.name,
      status: 'connected',
      protocol: this.formatProtocolLabel(this.decoder.getDetectedProtocol()),
      lastSeenMs: now,
      warning: acked
        ? undefined
        : 'Connected without RideOn echo — press a button on the shifter to confirm traffic.',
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

  private startWatchdog(): void {
    this.stopWatchdog();
    this.watchdogTimer = setInterval(() => {
      this.decoder.checkLockoutWatchdog(Date.now());
    }, 1000);
  }

  private stopWatchdog(): void {
    if (this.watchdogTimer !== null) {
      clearInterval(this.watchdogTimer);
      this.watchdogTimer = null;
    }
  }

  private scheduleReconnect(): void {
    const device = this.device;
    if (!device || this.reconnectAttempt >= 3) {
      this.updateSummary({
        status: 'disconnected',
        warning: 'Shifter connection lost. Press a button to wake and reconnect.',
      });
      return;
    }

    this.reconnectAttempt++;
    const backoffMs = 1000 * Math.pow(2, this.reconnectAttempt - 1);
    this.updateSummary({
      status: 'reconnecting',
      warning: `Shifter disconnected — reconnecting (${this.reconnectAttempt}/3)...`,
    });

    this.reconnectTimer = setTimeout(async () => {
      this.reconnectTimer = null;
      if (this.userInitiatedDisconnect || !this.device) return;
      try {
        await this.connectGattAndHandshake(this.device);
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

  private clearPendingRideOn(): void {
    if (this.pendingRideOnResolve) {
      this.pendingRideOnResolve(false);
      this.pendingRideOnResolve = null;
    }
  }

  private async stopNotificationsBestEffort(): Promise<void> {
    for (const c of [this.asyncChar, this.syncTxChar]) {
      if (!c) continue;
      try {
        if (this.server?.connected) {
          await c.stopNotifications();
        }
      } catch {
        // Ignore teardown errors
      }
    }
  }

  private detachCharacteristicListeners(): void {
    this.asyncChar?.removeEventListener(
      'characteristicvaluechanged',
      this.handleAsyncNotification,
    );
    this.syncTxChar?.removeEventListener(
      'characteristicvaluechanged',
      this.handleSyncTxIndication,
    );
    this.asyncChar = null;
    this.syncRxChar = null;
    this.syncTxChar = null;
  }

  private formatProtocolLabel(protocol: string | null): string {
    const preset = this.decoder.getPreset();
    if (protocol === 'click_v1') return 'Click v1 (0x37)';
    if (preset === 'click_v2_right_only') return 'Click v2 (Right-Only)';
    if (preset === 'click_v2_dual') return 'Click v2 (Dual-Pod)';
    if (preset === 'zwift_ride') return 'Zwift Ride (0x23)';
    return 'Zwift Click (0xFC82)';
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
