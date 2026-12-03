/**
 * Minimal, strict-TypeScript-compatible ambient declarations for the
 * W3C Web Bluetooth API and Screen Wake Lock API.
 *
 * Ensures strict `tsc --noEmit` compiles cleanly without requiring heavy
 * external @types packages or missing DOM declarations.
 */

type BluetoothServiceUUID = number | string;
type BluetoothCharacteristicUUID = number | string;
type BluetoothDescriptorUUID = number | string;

interface BluetoothDataFilterInit {
  dataPrefix?: BufferSource;
  mask?: BufferSource;
}

interface BluetoothManufacturerDataFilterInit extends BluetoothDataFilterInit {
  companyIdentifier: number;
}

interface BluetoothServiceDataFilterInit extends BluetoothDataFilterInit {
  service: BluetoothServiceUUID;
}

interface BluetoothLEScanFilter {
  services?: BluetoothServiceUUID[];
  name?: string;
  namePrefix?: string;
  manufacturerData?: BluetoothManufacturerDataFilterInit[];
  serviceData?: BluetoothServiceDataFilterInit[];
}

type RequestDeviceOptions =
  | {
      filters: BluetoothLEScanFilter[];
      exclusionFilters?: BluetoothLEScanFilter[];
      optionalServices?: BluetoothServiceUUID[];
      optionalManufacturerData?: number[];
      acceptAllDevices?: false;
    }
  | {
      acceptAllDevices: true;
      optionalServices?: BluetoothServiceUUID[];
      optionalManufacturerData?: number[];
    };

interface BluetoothCharacteristicProperties {
  readonly broadcast: boolean;
  readonly read: boolean;
  readonly writeWithoutResponse: boolean;
  readonly write: boolean;
  readonly notify: boolean;
  readonly indicate: boolean;
  readonly authenticatedSignedWrites: boolean;
  readonly reliableWrite: boolean;
  readonly writableAuxiliaries: boolean;
}

interface BluetoothRemoteGATTDescriptor {
  readonly characteristic: BluetoothRemoteGATTCharacteristic;
  readonly uuid: string;
  readonly value?: DataView;
  readValue(): Promise<DataView>;
  writeValue(value: BufferSource): Promise<void>;
}

interface BluetoothRemoteGATTCharacteristicEventMap {
  characteristicvaluechanged: Event;
}

interface BluetoothRemoteGATTCharacteristic extends EventTarget {
  readonly service: BluetoothRemoteGATTService;
  readonly uuid: string;
  readonly properties: BluetoothCharacteristicProperties;
  readonly value?: DataView;
  getDescriptor(
    descriptor: BluetoothDescriptorUUID,
  ): Promise<BluetoothRemoteGATTDescriptor>;
  getDescriptors(
    descriptor?: BluetoothDescriptorUUID,
  ): Promise<BluetoothRemoteGATTDescriptor[]>;
  readValue(): Promise<DataView>;
  writeValue(value: BufferSource): Promise<void>;
  writeValueWithResponse(value: BufferSource): Promise<void>;
  writeValueWithoutResponse(value: BufferSource): Promise<void>;
  startNotifications(): Promise<BluetoothRemoteGATTCharacteristic>;
  stopNotifications(): Promise<BluetoothRemoteGATTCharacteristic>;
  oncharacteristicvaluechanged:
    | ((this: BluetoothRemoteGATTCharacteristic, ev: Event) => unknown)
    | null;
  addEventListener<K extends keyof BluetoothRemoteGATTCharacteristicEventMap>(
    type: K,
    listener: (
      this: BluetoothRemoteGATTCharacteristic,
      ev: BluetoothRemoteGATTCharacteristicEventMap[K],
    ) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void;
  addEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions,
  ): void;
  removeEventListener<
    K extends keyof BluetoothRemoteGATTCharacteristicEventMap,
  >(
    type: K,
    listener: (
      this: BluetoothRemoteGATTCharacteristic,
      ev: BluetoothRemoteGATTCharacteristicEventMap[K],
    ) => unknown,
    options?: boolean | EventListenerOptions,
  ): void;
  removeEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | EventListenerOptions,
  ): void;
}

interface BluetoothRemoteGATTService extends EventTarget {
  readonly device: BluetoothDevice;
  readonly uuid: string;
  readonly isPrimary: boolean;
  getCharacteristic(
    characteristic: BluetoothCharacteristicUUID,
  ): Promise<BluetoothRemoteGATTCharacteristic>;
  getCharacteristics(
    characteristic?: BluetoothCharacteristicUUID,
  ): Promise<BluetoothRemoteGATTCharacteristic[]>;
  getIncludedService(
    service: BluetoothServiceUUID,
  ): Promise<BluetoothRemoteGATTService>;
  getIncludedServices(
    service?: BluetoothServiceUUID,
  ): Promise<BluetoothRemoteGATTService[]>;
}

interface BluetoothRemoteGATTServer {
  readonly device: BluetoothDevice;
  readonly connected: boolean;
  connect(): Promise<BluetoothRemoteGATTServer>;
  disconnect(): void;
  getPrimaryService(
    service: BluetoothServiceUUID,
  ): Promise<BluetoothRemoteGATTService>;
  getPrimaryServices(
    service?: BluetoothServiceUUID,
  ): Promise<BluetoothRemoteGATTService[]>;
}

interface BluetoothDeviceEventMap {
  gattserverdisconnected: Event;
  advertisementreceived: Event;
}

interface BluetoothDevice extends EventTarget {
  readonly id: string;
  readonly name?: string;
  readonly gatt?: BluetoothRemoteGATTServer;
  readonly watchingAdvertisements?: boolean;
  watchAdvertisements?(options?: { signal?: AbortSignal }): Promise<void>;
  forget?(): Promise<void>;
  ongattserverdisconnected:
    | ((this: BluetoothDevice, ev: Event) => unknown)
    | null;
  addEventListener<K extends keyof BluetoothDeviceEventMap>(
    type: K,
    listener: (
      this: BluetoothDevice,
      ev: BluetoothDeviceEventMap[K],
    ) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void;
  addEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions,
  ): void;
  removeEventListener<K extends keyof BluetoothDeviceEventMap>(
    type: K,
    listener: (
      this: BluetoothDevice,
      ev: BluetoothDeviceEventMap[K],
    ) => unknown,
    options?: boolean | EventListenerOptions,
  ): void;
  removeEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | EventListenerOptions,
  ): void;
}

interface Bluetooth extends EventTarget {
  getAvailability(): Promise<boolean>;
  getDevices?(): Promise<BluetoothDevice[]>;
  requestDevice(options?: RequestDeviceOptions): Promise<BluetoothDevice>;
}

interface WakeLockSentinel extends EventTarget {
  readonly released: boolean;
  readonly type: 'screen';
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onrelease: ((this: WakeLockSentinel, ev: Event) => any) | null;
  release(): Promise<void>;
}

interface WakeLock {
  request(type?: 'screen'): Promise<WakeLockSentinel>;
}

interface Navigator {
  readonly bluetooth?: Bluetooth;
  readonly wakeLock: WakeLock;
}
