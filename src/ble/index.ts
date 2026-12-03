/**
 * VeloShift BLE Core Barrel Exports
 *
 * Provides real Web Bluetooth and offline Simulator transport bundles plus all
 * verified BLE UUID constants, proto2 codec, FTMS/CPS/HRS/Wahoo encoders & parsers,
 * Native ZVS HubCommand codec, Zwift Click v1/v2/Ride decoder, and GATT queue.
 */

import type {
  IHeartRateTransport,
  IShifterTransport,
  ITrainerTransport,
} from '../types';
import { BleHeartRateTransport } from './bleHeartRateTransport';
import { BleShifterTransport } from './bleShifterTransport';
import { BleTrainerTransport } from './bleTrainerTransport';
import {
  SimulatorHeartRateTransport,
  SimulatorSharedState,
  SimulatorShifterTransport,
  SimulatorTrainerTransport,
} from './simulatorTransports';

export interface BleTransportBundle {
  trainer: ITrainerTransport;
  shifter: IShifterTransport;
  hrm: IHeartRateTransport;
}

/**
 * Create a live Web Bluetooth transport bundle for physical trainer, Zwift Click, and BLE HRM.
 */
export function createBleTransports(): BleTransportBundle {
  return {
    trainer: new BleTrainerTransport(),
    shifter: new BleShifterTransport(),
    hrm: new BleHeartRateTransport(),
  };
}

/**
 * Create a linked offline physics Simulator transport bundle (trainer effort feeds HRM lag).
 */
export function createSimulatorTransports(): BleTransportBundle {
  const sharedState = new SimulatorSharedState();
  return {
    trainer: new SimulatorTrainerTransport({ sharedState }),
    shifter: new SimulatorShifterTransport(),
    hrm: new SimulatorHeartRateTransport({ sharedState }),
  };
}

export * from './uuids';
export * from './protobuf';
export * from './gattQueue';
export * from './ftms';
export * from './zvs';
export * from './zwiftClick';
export * from './bleTrainerTransport';
export * from './bleShifterTransport';
export * from './bleHeartRateTransport';
export * from './simulatorTransports';
