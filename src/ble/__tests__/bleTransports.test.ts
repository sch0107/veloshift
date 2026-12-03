import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  HeartRateReading,
  RawBlePacket,
  ShifterButtonEvent,
  TrainerTelemetryEvent,
} from '../../types';
import {
  BATTERY_LEVEL,
  BATTERY_SERVICE,
  FTMS,
  FTMS_CONTROL_POINT,
  HRS,
  HR_MEASUREMENT,
  INDOOR_BIKE_DATA,
  RIDE_ON_BYTES,
  ZVS_ASYNC_CHAR,
  ZVS_SERVICE_LEGACY,
  ZVS_SERVICE_SHORT,
  ZVS_SYNC_RX_CHAR,
  ZVS_SYNC_TX_CHAR,
  bytesToDataView,
  bytesToHex,
  createBleTransports,
  encodeHeartRate,
  encodeRideKeyPadPacket,
  hexToBytes,
  CLICK_V2_BITMASKS,
} from '../index';

class FakeGattCharacteristic extends EventTarget {
  readonly uuid: string;
  readonly service: BluetoothRemoteGATTService;
  readonly properties: BluetoothCharacteristicProperties;
  value?: DataView;

  readonly operations: string[] = [];
  readonly writtenHex: string[] = [];
  private onWriteCb?: (bytes: Uint8Array) => void;
  private readBytes?: Uint8Array;

  constructor(
    uuid: string,
    opts: {
      writeWithoutResponse?: boolean;
      write?: boolean;
      readBytes?: Uint8Array;
      onWrite?: (bytes: Uint8Array) => void;
    } = {},
  ) {
    super();
    this.uuid = uuid;
    this.service = {} as BluetoothRemoteGATTService;
    this.properties = {
      broadcast: false,
      read: Boolean(opts.readBytes),
      writeWithoutResponse: opts.writeWithoutResponse ?? false,
      write: opts.write ?? true,
      notify: true,
      indicate: true,
      authenticatedSignedWrites: false,
      reliableWrite: false,
      writableAuxiliaries: false,
    };
    this.readBytes = opts.readBytes;
    this.onWriteCb = opts.onWrite;
  }

  async startNotifications(): Promise<BluetoothRemoteGATTCharacteristic> {
    this.operations.push(`startNotifications:${this.uuid}`);
    return this as unknown as BluetoothRemoteGATTCharacteristic;
  }

  async stopNotifications(): Promise<BluetoothRemoteGATTCharacteristic> {
    this.operations.push(`stopNotifications:${this.uuid}`);
    return this as unknown as BluetoothRemoteGATTCharacteristic;
  }

  async readValue(): Promise<DataView> {
    this.operations.push(`readValue:${this.uuid}`);
    return bytesToDataView(this.readBytes ?? new Uint8Array([95]));
  }

  async writeValueWithResponse(buf: BufferSource): Promise<void> {
    this.handleWrite('writeWithResponse', buf);
  }

  async writeValueWithoutResponse(buf: BufferSource): Promise<void> {
    this.handleWrite('writeWithoutResponse', buf);
  }

  async writeValue(buf: BufferSource): Promise<void> {
    this.handleWrite('writeValue', buf);
  }

  emitValue(bytes: Uint8Array): void {
    this.value = bytesToDataView(bytes);
    this.dispatchEvent(new Event('characteristicvaluechanged'));
  }

  private handleWrite(kind: string, buf: BufferSource): void {
    const bytes =
      buf instanceof ArrayBuffer
        ? new Uint8Array(buf)
        : new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
    this.operations.push(`${kind}:${this.uuid}`);
    this.writtenHex.push(bytesToHex(bytes));
    this.onWriteCb?.(bytes);
  }
}

class FakeGattService extends EventTarget {
  readonly uuid: string;
  readonly isPrimary = true;
  readonly device: BluetoothDevice;
  private readonly chars = new Map<string, FakeGattCharacteristic>();

  constructor(uuid: string, device: BluetoothDevice) {
    super();
    this.uuid = uuid;
    this.device = device;
  }

  addChar(id: number | string, char: FakeGattCharacteristic): void {
    this.chars.set(String(id).toLowerCase(), char);
  }

  async getCharacteristic(
    id: BluetoothCharacteristicUUID,
  ): Promise<BluetoothRemoteGATTCharacteristic> {
    const found = this.chars.get(String(id).toLowerCase());
    if (!found) {
      throw new Error(`NotFoundError: characteristic ${String(id)}`);
    }
    return found as unknown as BluetoothRemoteGATTCharacteristic;
  }
}

class FakeBluetoothDevice extends EventTarget {
  readonly id: string;
  readonly name: string;
  readonly gatt: BluetoothRemoteGATTServer;
  private connected = false;
  private readonly services = new Map<string, FakeGattService>();

  constructor(id: string, name: string) {
    super();
    this.id = id;
    this.name = name;
    this.gatt = {
      device: this as unknown as BluetoothDevice,
      get connected() {
        return false;
      },
      connect: async () => {
        this.connected = true;
        return this.gatt;
      },
      disconnect: () => {
        if (this.connected) {
          this.connected = false;
          this.dispatchEvent(new Event('gattserverdisconnected'));
        }
      },
      getPrimaryService: async (uuid: BluetoothServiceUUID) => {
        const found = this.services.get(String(uuid).toLowerCase());
        if (!found) {
          throw new Error(`NotFoundError: service ${String(uuid)}`);
        }
        return found as unknown as BluetoothRemoteGATTService;
      },
      getPrimaryServices: async () =>
        [...this.services.values()] as unknown as BluetoothRemoteGATTService[],
    };
    Object.defineProperty(this.gatt, 'connected', {
      get: () => this.connected,
    });
  }

  addService(id: number | string): FakeGattService {
    const svc = new FakeGattService(String(id), this as unknown as BluetoothDevice);
    this.services.set(String(id).toLowerCase(), svc);
    return svc;
  }
}

const originalBluetoothDescriptor = Object.getOwnPropertyDescriptor(
  navigator,
  'bluetooth',
);

function installMockBluetooth(
  requestDeviceImpl: (opts?: RequestDeviceOptions) => Promise<BluetoothDevice>,
): void {
  Object.defineProperty(navigator, 'bluetooth', {
    configurable: true,
    value: {
      getAvailability: async () => true,
      requestDevice: requestDeviceImpl,
    } satisfies Partial<Bluetooth>,
  });
}

afterEach(() => {
  if (originalBluetoothDescriptor) {
    Object.defineProperty(navigator, 'bluetooth', originalBluetoothDescriptor);
  } else {
    delete (navigator as unknown as Record<string, unknown>).bluetooth;
  }
  vi.restoreAllMocks();
});

describe('Real Web Bluetooth transports (mocked GATT)', () => {
  it('connects BleTrainerTransport with FTMS + Native ZVS, completes handshakes, streams telemetry, and sends ZVS/FTMS commands', async () => {
    const opLog: string[] = [];
    const device = new FakeBluetoothDevice('kickr-1', 'KICKR CORE 2 4F2A');

    // FTMS service
    const ftmsSvc = device.addService(FTMS);
    const bikeDataChar = new FakeGattCharacteristic('0x2AD2');
    const cpChar = new FakeGattCharacteristic('0x2AD9', {
      onWrite: (bytes) => {
        opLog.push(`ftms_tx:${bytesToHex(bytes)}`);
        // Echo FTMS 0x80 SUCCESS indication immediately
        queueMicrotask(() => {
          cpChar.emitValue(new Uint8Array([0x80, bytes[0], 0x01]));
        });
      },
    });
    ftmsSvc.addChar(INDOOR_BIKE_DATA, bikeDataChar);
    ftmsSvc.addChar(FTMS_CONTROL_POINT, cpChar);

    // ZVS 0xFC82 service
    const zvsSvc = device.addService(ZVS_SERVICE_SHORT);
    const zvsAsync = new FakeGattCharacteristic(ZVS_ASYNC_CHAR);
    const zvsSyncTx = new FakeGattCharacteristic(ZVS_SYNC_TX_CHAR);
    const origAsyncStart = zvsAsync.startNotifications.bind(zvsAsync);
    zvsAsync.startNotifications = async () => {
      opLog.push('sub:00000002');
      return origAsyncStart();
    };
    const origTxStart = zvsSyncTx.startNotifications.bind(zvsSyncTx);
    zvsSyncTx.startNotifications = async () => {
      opLog.push('sub:00000004');
      return origTxStart();
    };
    const zvsSyncRx = new FakeGattCharacteristic(ZVS_SYNC_RX_CHAR, {
      writeWithoutResponse: true,
      onWrite: (bytes) => {
        opLog.push(`zvs_tx:${bytesToHex(bytes)}`);
        if (bytesToHex(bytes) === '52 69 64 65 4F 6E') {
          queueMicrotask(() => zvsSyncTx.emitValue(RIDE_ON_BYTES));
        }
      },
    });
    zvsSvc.addChar(ZVS_ASYNC_CHAR, zvsAsync);
    zvsSvc.addChar(ZVS_SYNC_RX_CHAR, zvsSyncRx);
    zvsSvc.addChar(ZVS_SYNC_TX_CHAR, zvsSyncTx);

    installMockBluetooth(async () => device as unknown as BluetoothDevice);

    const { trainer } = createBleTransports();
    const telemetry: TrainerTelemetryEvent[] = [];
    const packets: RawBlePacket[] = [];
    trainer.onTelemetry((t) => telemetry.push(t));
    trainer.onPacket((p) => packets.push(p));

    await trainer.connect();

    expect(trainer.getDeviceSummary()).toMatchObject({
      id: 'kickr-1',
      name: 'KICKR CORE 2 4F2A',
      status: 'connected',
      protocol: 'FTMS + Native ZVS',
    });
    expect(trainer.hasNativeZvs()).toBe(true);

    // Verify subscription order: 00000002 & 00000004 subscribed BEFORE RideOn write
    const sub2Idx = opLog.indexOf('sub:00000002');
    const sub4Idx = opLog.indexOf('sub:00000004');
    const rideOnIdx = opLog.indexOf('zvs_tx:52 69 64 65 4F 6E');
    expect(sub2Idx).toBeGreaterThanOrEqual(0);
    expect(sub4Idx).toBeGreaterThan(sub2Idx);
    expect(rideOnIdx).toBeGreaterThan(sub4Idx);

    // Verify FTMS RequestControl + StartResume ran
    expect(cpChar.writtenHex).toContain('00');
    expect(cpChar.writtenHex).toContain('07');

    // Emit FTMS Indoor Bike Data worked vector
    bikeDataChar.emitValue(hexToBytes('44 00 D0 07 B4 00 DC 00'));
    expect(telemetry[0]).toMatchObject({
      speedKmh: 20,
      cadenceRpm: 90,
      powerWatts: 220,
      source: 'ftms',
    });

    // Write ZVS Gear 12 & FTMS ERG 220W
    await trainer.setZvsGearRatio(2.4, 8.5, 72.0);
    expect(zvsSyncRx.writtenHex).toContain('04 2A 0A 10 C0 BB 01 20 D2 06 28 A0 38');

    await trainer.setErgPower(220);
    expect(cpChar.writtenHex).toContain('05 DC 00');
    expect(packets.length).toBeGreaterThan(4);

    await trainer.disconnect();
    expect(trainer.getDeviceSummary().status).toBe('disconnected');
  });

  it('connects BleShifterTransport with legacy 00000001 fallback, RideOn handshake, battery read, and 0x23 button decode', async () => {
    const opLog: string[] = [];
    const device = new FakeBluetoothDevice('click-1', 'Zwift Click');

    // Only expose legacy 128-bit service (no 0xFC82) to verify fallback
    const svc = device.addService(ZVS_SERVICE_LEGACY);
    const asyncChar = new FakeGattCharacteristic(ZVS_ASYNC_CHAR);
    const syncTx = new FakeGattCharacteristic(ZVS_SYNC_TX_CHAR);

    const origAsync = asyncChar.startNotifications.bind(asyncChar);
    asyncChar.startNotifications = async () => {
      opLog.push('sub:async');
      return origAsync();
    };
    const origTx = syncTx.startNotifications.bind(syncTx);
    syncTx.startNotifications = async () => {
      opLog.push('sub:tx');
      return origTx();
    };

    const syncRx = new FakeGattCharacteristic(ZVS_SYNC_RX_CHAR, {
      writeWithoutResponse: true,
      onWrite: (bytes) => {
        opLog.push(`write:${bytesToHex(bytes)}`);
        queueMicrotask(() => syncTx.emitValue(RIDE_ON_BYTES));
      },
    });

    svc.addChar(ZVS_ASYNC_CHAR, asyncChar);
    svc.addChar(ZVS_SYNC_RX_CHAR, syncRx);
    svc.addChar(ZVS_SYNC_TX_CHAR, syncTx);

    const bas = device.addService(BATTERY_SERVICE);
    bas.addChar(
      BATTERY_LEVEL,
      new FakeGattCharacteristic('0x2A19', { readBytes: new Uint8Array([87]) }),
    );

    installMockBluetooth(async () => device as unknown as BluetoothDevice);

    const { shifter } = createBleTransports();
    const events: ShifterButtonEvent[] = [];
    shifter.onButtonEvent((e) => events.push(e));

    await shifter.connect();

    expect(shifter.getDeviceSummary()).toMatchObject({
      status: 'connected',
      batteryLevel: 87,
    });
    expect(opLog).toEqual(['sub:async', 'sub:tx', 'write:52 69 64 65 4F 6E']);

    // Emit Click v2 Right '+' (0x1000) notification
    asyncChar.emitValue(encodeRideKeyPadPacket(CLICK_V2_BITMASKS.PLUS));
    asyncChar.emitValue(encodeRideKeyPadPacket(0));

    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      protocol: 'click_v2_ride',
      buttonKey: '0x1000',
      action: 'SHIFT_UP',
    });

    await shifter.disconnect();
    expect(shifter.getDeviceSummary().status).toBe('disconnected');
  });

  it('connects BleHeartRateTransport and decodes 0x2A37 HR notifications', async () => {
    const device = new FakeBluetoothDevice('hrm-1', 'Garmin HRM-Pro');
    const hrs = device.addService(HRS);
    const hrChar = new FakeGattCharacteristic('0x2A37');
    hrs.addChar(HR_MEASUREMENT, hrChar);

    installMockBluetooth(async () => device as unknown as BluetoothDevice);

    const { hrm } = createBleTransports();
    const readings: HeartRateReading[] = [];
    hrm.onHeartRate((r) => readings.push(r));

    await hrm.connect();
    expect(hrm.getDeviceSummary().status).toBe('connected');

    hrChar.emitValue(encodeHeartRate(152, { contactDetected: true, rrIntervalsMs: [395] }));
    expect(readings).toHaveLength(1);
    expect(readings[0].bpm).toBe(152);
    expect(readings[0].contactDetected).toBe(true);

    await hrm.disconnect();
    expect(hrm.getDeviceSummary().status).toBe('disconnected');
  });
});
