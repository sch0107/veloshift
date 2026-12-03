import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  HeartRateReading,
  RawBlePacket,
  ShifterButtonEvent,
  TrainerTelemetryEvent,
} from '../../types';
import {
  BLE_OPTIONAL_SERVICES,
  CPS,
  DEVICE_INFO,
  FTMS,
  HRS,
  BATTERY_SERVICE,
  ZVS_SERVICE_LEGACY,
  ZVS_SERVICE_SHORT,
  buildHrmRequestOptions,
  buildShifterRequestOptions,
  buildTrainerRequestOptions,
  createSimulatorTransports,
} from '../index';

afterEach(() => {
  vi.useRealTimers();
});

describe('Web Bluetooth requestDevice() rules compliance', () => {
  it('never includes manufacturerData and always whitelists all required optionalServices', () => {
    const configs = [
      buildTrainerRequestOptions(),
      buildShifterRequestOptions(),
      buildHrmRequestOptions(),
      buildTrainerRequestOptions({ acceptAllDevices: true }),
    ];

    const requiredOptional = [
      ZVS_SERVICE_SHORT,
      ZVS_SERVICE_LEGACY,
      FTMS,
      CPS,
      HRS,
      BATTERY_SERVICE,
      DEVICE_INFO,
    ];

    for (const cfg of configs) {
      if ('filters' in cfg && cfg.filters) {
        for (const f of cfg.filters) {
          expect(f.manufacturerData).toBeUndefined();
        }
      }
      for (const svc of requiredOptional) {
        expect(cfg.optionalServices).toContain(svc);
      }
    }
    expect(BLE_OPTIONAL_SERVICES).toEqual(expect.arrayContaining(requiredOptional));
  });
});

describe('Simulator Transports (Trainer + Shifter + HRM)', () => {
  it('encodes real ZVS & FTMS wire frames via onPacket and simulates responsive flywheel physics', async () => {
    vi.useFakeTimers();
    const { trainer, shifter, hrm } = createSimulatorTransports();

    const trainerPackets: RawBlePacket[] = [];
    const trainerTelemetry: TrainerTelemetryEvent[] = [];
    const shifterPackets: RawBlePacket[] = [];
    const shifterEvents: ShifterButtonEvent[] = [];
    const hrmReadings: HeartRateReading[] = [];
    const hrmPackets: RawBlePacket[] = [];

    trainer.onPacket((p) => trainerPackets.push(p));
    trainer.onTelemetry((t) => trainerTelemetry.push(t));
    shifter.onPacket((p) => shifterPackets.push(p));
    shifter.onButtonEvent((e) => shifterEvents.push(e));
    hrm.onHeartRate((r) => hrmReadings.push(r));
    hrm.onPacket?.((p) => hrmPackets.push(p));

    expect(trainer.hasNativeZvs()).toBe(true);

    await trainer.connect();
    await shifter.connect();
    await hrm.connect();

    expect(trainer.getDeviceSummary().status).toBe('connected');
    expect(shifter.getDeviceSummary().status).toBe('connected');
    expect(hrm.getDeviceSummary().status).toBe('connected');

    // Connect emitted real FTMS RequestControl/StartResume + RideOn handshake + initial 0x2AD2 packet
    expect(trainerPackets.some((p) => p.direction === 'tx' && p.hex === '00')).toBe(true);
    expect(trainerPackets.some((p) => p.direction === 'tx' && p.hex === '52 69 64 65 4F 6E')).toBe(true);
    expect(trainerPackets.some((p) => p.direction === 'rx' && p.characteristic === '0x2AD2')).toBe(true);
    expect(trainerTelemetry.length).toBeGreaterThanOrEqual(1);

    // 1. Test ZVS Gear Ratio encoding & physics response
    await trainer.setZvsSimulation({ gradePct: 4.5, windSpeedMps: 0, cw: 0.51, crr: 0.004 });
    expect(
      trainerPackets.some(
        (p) => p.direction === 'tx' && p.hex === '04 22 0B 08 00 10 84 07 18 EC 27 20 90 03',
      ),
    ).toBe(true);

    await trainer.setZvsGearRatio(1.23, 8.5, 72.0); // Easy climbing gear (Gear 5)
    vi.advanceTimersByTime(4000);
    const easyPower = trainerTelemetry[trainerTelemetry.length - 1].powerWatts!;

    await trainer.setZvsGearRatio(2.4, 8.5, 72.0); // Verified Gear 12 hex vector
    expect(
      trainerPackets.some(
        (p) => p.direction === 'tx' && p.hex === '04 2A 0A 10 C0 BB 01 20 D2 06 28 A0 38',
      ),
    ).toBe(true);
    vi.advanceTimersByTime(4000);
    const harderPower = trainerTelemetry[trainerTelemetry.length - 1].powerWatts!;
    expect(harderPower).toBeGreaterThan(easyPower + 50);

    // 2. Test FTMS ERG mode encoding & smooth power convergence
    await trainer.setErgPower(220);
    expect(
      trainerPackets.some((p) => p.direction === 'tx' && p.hex === '05 DC 00'),
    ).toBe(true);
    vi.advanceTimersByTime(5000);
    const ergSample = trainerTelemetry[trainerTelemetry.length - 1];
    expect(ergSample.powerWatts).toBeGreaterThan(205);
    expect(ergSample.powerWatts).toBeLessThan(235);
    expect(ergSample.cadenceRpm).toBeGreaterThanOrEqual(85);
    expect(ergSample.cadenceRpm).toBeLessThanOrEqual(95);

    // 3. Test ZVS PowerTarget, FTMS SIM & FTMS Resistance encodings
    await trainer.setZvsPowerTarget(220);
    expect(trainerPackets.some((p) => p.direction === 'tx' && p.hex === '04 18 DC 01')).toBe(true);

    await trainer.setSimParameters({ gradePct: -3.0 });
    expect(
      trainerPackets.some((p) => p.direction === 'tx' && p.hex === '11 00 00 D4 FE 28 33'),
    ).toBe(true);

    await trainer.setResistanceLevel(50);
    expect(trainerPackets.some((p) => p.direction === 'tx' && p.hex === '04 32')).toBe(true);

    // 4. Test SimulatorShifterTransport real 0x23 / 0x37 packets + Learn Mode
    shifter.simulateButton('0x1000', 'press'); // Click v2 Right '+' -> SHIFT_UP
    expect(shifterEvents[0]).toMatchObject({
      protocol: 'click_v2_ride',
      buttonKey: '0x1000',
      action: 'SHIFT_UP',
    });
    expect(shifterPackets.some((p) => p.direction === 'rx' && p.hex.startsWith('23 '))).toBe(true);

    shifter.setPreset('click_v1');
    shifter.simulateButton('plus+minus', 'chord');
    expect(shifterEvents[1]).toMatchObject({
      protocol: 'click_v1',
      buttonKey: 'plus+minus',
      gesture: 'chord',
      action: 'TOGGLE_ERG',
    });
    expect(shifterPackets.some((p) => p.direction === 'rx' && p.hex === '37 08 00 10 00')).toBe(true);

    shifter.startLearnAction('GRADE_DOWN');
    shifter.simulateButton('0x0008', 'press');
    expect(shifterEvents[2]).toMatchObject({
      buttonKey: '0x0008',
      action: 'GRADE_DOWN',
    });

    // 5. Test HRM realistically tracks high ERG effort over time and emits valid 0x2A37 packets
    await trainer.setErgPower(320);
    const hrBefore = hrmReadings[hrmReadings.length - 1].bpm;
    vi.advanceTimersByTime(30_000);
    const hrAfter = hrmReadings[hrmReadings.length - 1].bpm;
    expect(hrAfter).toBeGreaterThan(hrBefore);
    expect(hrmPackets.some((p) => p.characteristic === '0x2A37' && p.direction === 'rx')).toBe(true);

    await trainer.disconnect();
    await shifter.disconnect();
    await hrm.disconnect();
    expect(trainer.getDeviceSummary().status).toBe('disconnected');
    expect(shifter.getDeviceSummary().status).toBe('disconnected');
    expect(hrm.getDeviceSummary().status).toBe('disconnected');
  });
});
