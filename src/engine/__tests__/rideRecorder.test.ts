import { describe, expect, it } from 'vitest';
import {
  RideRecorder,
  RollingPowerAverage,
  computeNormalizedPower,
} from '../rideRecorder';

describe('RollingPowerAverage (3-second power)', () => {
  it('computes rolling 3-sample average accurately', () => {
    const rolling = new RollingPowerAverage(3);
    expect(rolling.getAverage()).toBe(0);
    expect(rolling.push(180)).toBe(180);
    expect(rolling.push(210)).toBe(195);
    expect(rolling.push(240)).toBe(210);
    expect(rolling.push(300)).toBe(250); // (210 + 240 + 300) / 3
    rolling.reset();
    expect(rolling.getAverage()).toBe(0);
  });
});

describe('RideRecorder & Coggan NP / IF / TSS metrics', () => {
  it('yields IF = 1.0 and TSS = 100.0 for a steady 1-hour effort at FTP', () => {
    const recorder = new RideRecorder();
    const ftp = 250;
    const baseMs = Date.UTC(2026, 5, 1, 10, 0, 0);

    for (let i = 0; i < 3600; i++) {
      recorder.recordSample({
        timestampMs: baseMs + i * 1000,
        powerWatts: ftp,
        cadenceRpm: 90,
        speedKmh: 36, // 10 m/s -> 36,000 m in 3600s
        heartRateBpm: 165,
        gradePct: 0,
        virtualGear: 14,
        mode: 'ERG',
      });
    }

    const metrics = recorder.getMetrics(ftp);
    expect(metrics.elapsedSec).toBe(3600);
    expect(metrics.movingSec).toBe(3600);
    expect(metrics.distanceMeters).toBeCloseTo(36000, 0);
    expect(metrics.avgPowerWatts).toBe(250);
    expect(metrics.maxPowerWatts).toBe(250);
    expect(metrics.normalizedPowerWatts).toBe(250);
    expect(metrics.intensityFactor).toBeCloseTo(1.0, 3);
    expect(metrics.tss).toBeCloseTo(100.0, 1);
    expect(metrics.workKj).toBeCloseTo(900.0, 1); // 250 W * 3600 s / 1000
    expect(metrics.avgCadenceRpm).toBe(90);
    expect(metrics.avgHeartRateBpm).toBe(165);
    expect(metrics.maxHeartRateBpm).toBe(165);
  });

  it('computes NP strictly greater than average power for variable intervals (matching computeNormalizedPower)', () => {
    const recorder = new RideRecorder();
    const powers: number[] = [];
    const baseMs = Date.UTC(2026, 5, 1, 12, 0, 0);

    // 4 blocks alternating 60s @ 350 W and 60s @ 150 W -> avg = 250 W
    for (let i = 0; i < 480; i++) {
      const watts = Math.floor(i / 60) % 2 === 0 ? 350 : 150;
      powers.push(watts);
      recorder.recordSample({
        timestampMs: baseMs + i * 1000,
        powerWatts: watts,
        cadenceRpm: watts > 200 ? 95 : 85,
        speedKmh: 32,
        heartRateBpm: watts > 200 ? 172 : 148,
        gradePct: 1,
        virtualGear: 15,
        mode: 'VIRTUAL_SHIFT',
      });
    }

    const metrics = recorder.getMetrics(250);
    expect(metrics.avgPowerWatts).toBe(250);
    expect(metrics.normalizedPowerWatts).toBeGreaterThan(metrics.avgPowerWatts);
    expect(metrics.normalizedPowerWatts).toBe(computeNormalizedPower(powers));
    expect(metrics.maxPowerWatts).toBe(350);
    expect(metrics.avgHeartRateBpm).toBe(160);
    expect(metrics.maxHeartRateBpm).toBe(172);
  });

  it('tracks moving time, ignores 0 RPM in avg cadence, and handles null HR cleanly', () => {
    const recorder = new RideRecorder();
    const baseMs = Date.UTC(2026, 5, 1, 14, 0, 0);

    // 5 seconds pedaling
    for (let i = 0; i < 5; i++) {
      recorder.recordSample({
        timestampMs: baseMs + i * 1000,
        powerWatts: 200,
        cadenceRpm: 90,
        speedKmh: 30,
        heartRateBpm: null,
        gradePct: 0,
        virtualGear: 12,
        mode: 'VIRTUAL_SHIFT',
      });
    }
    // 5 seconds stopped
    for (let i = 5; i < 10; i++) {
      recorder.recordSample({
        timestampMs: baseMs + i * 1000,
        powerWatts: 0,
        cadenceRpm: 0,
        speedKmh: 0,
        heartRateBpm: null,
        gradePct: 0,
        virtualGear: 12,
        mode: 'VIRTUAL_SHIFT',
      });
    }

    const metrics = recorder.getMetrics(220);
    expect(metrics.elapsedSec).toBe(10);
    expect(metrics.movingSec).toBe(5);
    expect(metrics.avgCadenceRpm).toBe(90);
    expect(metrics.avgHeartRateBpm).toBeNull();
    expect(metrics.maxHeartRateBpm).toBeNull();
    expect(metrics.avgPowerWatts).toBe(100);
    expect(metrics.workKj).toBe(1);

    recorder.reset();
    expect(recorder.getSamples()).toHaveLength(0);
    expect(recorder.getMetrics(220).elapsedSec).toBe(0);
  });
});
