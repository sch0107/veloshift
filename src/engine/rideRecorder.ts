import type { ControlMode, RideMetrics, RideSample } from '../types';

export interface RideSampleInput {
  timestampMs: number;
  powerWatts: number;
  cadenceRpm: number;
  speedKmh: number;
  heartRateBpm: number | null;
  gradePct: number;
  virtualGear: number;
  mode: ControlMode;
  /** Elapsed duration represented by this sample in seconds (defaults to 1s). */
  dtSec?: number;
}

export function createEmptyRideMetrics(): RideMetrics {
  return {
    elapsedSec: 0,
    movingSec: 0,
    distanceMeters: 0,
    avgPowerWatts: 0,
    maxPowerWatts: 0,
    normalizedPowerWatts: 0,
    intensityFactor: 0,
    tss: 0,
    workKj: 0,
    avgCadenceRpm: 0,
    avgHeartRateBpm: null,
    maxHeartRateBpm: null,
  };
}

/**
 * Computes Coggan Normalized Power (NP) from a 1 Hz power series:
 * 4th-root of the mean of the 4th powers of 30-second rolling averages.
 * Falls back gracefully to simple average power when fewer than 30 samples exist.
 */
export function computeNormalizedPower(powers: readonly number[]): number {
  const n = powers.length;
  if (n === 0) return 0;

  if (n < 30) {
    let sum = 0;
    for (let i = 0; i < n; i++) {
      sum += Math.max(0, powers[i]);
    }
    return Math.round(sum / n);
  }

  let windowSum = 0;
  let fourthPowerSum = 0;
  let fourthPowerCount = 0;

  for (let i = 0; i < n; i++) {
    const p = Math.max(0, powers[i]);
    windowSum += p;
    if (i >= 30) {
      windowSum -= Math.max(0, powers[i - 30]);
    }
    if (i >= 29) {
      const avg30 = windowSum / 30;
      fourthPowerSum += avg30 ** 4;
      fourthPowerCount += 1;
    }
  }

  if (fourthPowerCount === 0) return 0;
  return Math.round((fourthPowerSum / fourthPowerCount) ** 0.25);
}

/**
 * Small rolling power helper for live 3-second average power (`power3sWatts`).
 */
export class RollingPowerAverage {
  private readonly capacity: number;
  private readonly values: number[] = [];
  private sum = 0;

  constructor(windowSize = 3) {
    this.capacity = Math.max(1, windowSize);
  }

  public push(powerWatts: number): number {
    const p = Number.isFinite(powerWatts) ? Math.max(0, powerWatts) : 0;
    this.values.push(p);
    this.sum += p;
    if (this.values.length > this.capacity) {
      const removed = this.values.shift() ?? 0;
      this.sum -= removed;
    }
    return this.getAverage();
  }

  public getAverage(): number {
    if (this.values.length === 0) return 0;
    return Math.round(this.sum / this.values.length);
  }

  public reset(): void {
    this.values.length = 0;
    this.sum = 0;
  }
}

/**
 * Streaming 1 Hz Ride Recorder & Coggan Metrics Engine.
 *
 * Maintains all recorded `RideSample` rows for `.fit`/`.tcx`/`.csv`/`.json`
 * export while computing live O(1)-per-second aggregates:
 *   - 30-second rolling Normalized Power (NP)
 *   - Intensity Factor (IF = NP / FTP)
 *   - Training Stress Score (TSS = (sec * NP * IF) / (FTP * 3600) * 100)
 *   - Work (kJ), Distance (m), Moving Time (s), Avg/Max Power, Avg Cadence, Avg/Max HR
 */
export class RideRecorder {
  private samples: RideSample[] = [];
  private startTimeMs: number | null = null;
  private elapsedSec = 0;
  private movingSec = 0;
  private distanceMeters = 0;
  private totalWorkJoules = 0;

  private powerSum = 0;
  private maxPowerWatts = 0;

  private cadenceSum = 0;
  private cadenceCount = 0;

  private hrSum = 0;
  private hrCount = 0;
  private maxHeartRateBpm: number | null = null;

  // O(1) 30-second rolling window for Normalized Power
  private readonly npWindow = new Float64Array(30);
  private npWindowIndex = 0;
  private npWindowFilled = 0;
  private npWindowSum = 0;
  private npFourthPowerSum = 0;
  private npFourthPowerCount = 0;

  // O(1) 3-second rolling power
  private readonly power3s = new RollingPowerAverage(3);

  public recordSample(input: RideSampleInput): RideSample {
    const dtSec = input.dtSec && input.dtSec > 0 ? input.dtSec : 1;
    const power = Number.isFinite(input.powerWatts) ? Math.max(0, Math.round(input.powerWatts)) : 0;
    const cadence = Number.isFinite(input.cadenceRpm) ? Math.max(0, Math.round(input.cadenceRpm)) : 0;
    const speedKmh = Number.isFinite(input.speedKmh) ? Math.max(0, input.speedKmh) : 0;
    const hr =
      input.heartRateBpm !== null &&
      Number.isFinite(input.heartRateBpm) &&
      input.heartRateBpm > 0
        ? Math.round(input.heartRateBpm)
        : null;

    if (this.startTimeMs === null) {
      this.startTimeMs = input.timestampMs;
    }

    this.elapsedSec += dtSec;
    if (cadence > 0 || power > 0) {
      this.movingSec += dtSec;
    }

    this.distanceMeters += (speedKmh / 3.6) * dtSec;
    this.totalWorkJoules += power * dtSec;

    this.powerSum += power;
    if (power > this.maxPowerWatts) {
      this.maxPowerWatts = power;
    }

    if (cadence > 0) {
      this.cadenceSum += cadence;
      this.cadenceCount += 1;
    }

    if (hr !== null) {
      this.hrSum += hr;
      this.hrCount += 1;
      if (this.maxHeartRateBpm === null || hr > this.maxHeartRateBpm) {
        this.maxHeartRateBpm = hr;
      }
    }

    // Update 3-second rolling power
    this.power3s.push(power);

    // Update 30-second rolling window for NP
    if (this.npWindowFilled < 30) {
      this.npWindow[this.npWindowIndex] = power;
      this.npWindowSum += power;
      this.npWindowIndex = (this.npWindowIndex + 1) % 30;
      this.npWindowFilled += 1;
      if (this.npWindowFilled === 30) {
        const avg30 = this.npWindowSum / 30;
        this.npFourthPowerSum += avg30 ** 4;
        this.npFourthPowerCount += 1;
      }
    } else {
      const evicted = this.npWindow[this.npWindowIndex];
      this.npWindow[this.npWindowIndex] = power;
      this.npWindowSum += power - evicted;
      this.npWindowIndex = (this.npWindowIndex + 1) % 30;
      const avg30 = this.npWindowSum / 30;
      this.npFourthPowerSum += avg30 ** 4;
      this.npFourthPowerCount += 1;
    }

    const sample: RideSample = {
      timestampMs: input.timestampMs,
      elapsedSec: Math.round(this.elapsedSec),
      powerWatts: power,
      cadenceRpm: cadence,
      speedKmh: Math.round(speedKmh * 100) / 100,
      heartRateBpm: hr,
      distanceMeters: Math.round(this.distanceMeters * 100) / 100,
      gradePct: Math.round(input.gradePct * 100) / 100,
      virtualGear: input.virtualGear,
      mode: input.mode,
    };

    this.samples.push(sample);
    return sample;
  }

  public getPower3sWatts(): number {
    return this.power3s.getAverage();
  }

  public getSamples(): readonly RideSample[] {
    return this.samples;
  }

  public getStartTimeMs(): number | null {
    return this.startTimeMs;
  }

  public getMetrics(ftpWatts: number): RideMetrics {
    const count = this.samples.length;
    if (count === 0) {
      return createEmptyRideMetrics();
    }

    const exactAvgPower = this.powerSum / count;
    const exactNp =
      this.npFourthPowerCount > 0
        ? (this.npFourthPowerSum / this.npFourthPowerCount) ** 0.25
        : exactAvgPower;

    const safeFtp = ftpWatts > 0 ? ftpWatts : 0;
    const exactIf = safeFtp > 0 ? exactNp / safeFtp : 0;
    const exactTss =
      safeFtp > 0
        ? ((this.elapsedSec * exactNp * exactIf) / (safeFtp * 3600)) * 100
        : 0;

    return {
      elapsedSec: Math.round(this.elapsedSec),
      movingSec: Math.round(this.movingSec),
      distanceMeters: Math.round(this.distanceMeters * 10) / 10,
      avgPowerWatts: Math.round(exactAvgPower),
      maxPowerWatts: this.maxPowerWatts,
      normalizedPowerWatts: Math.round(exactNp),
      intensityFactor: Math.round(exactIf * 1000) / 1000,
      tss: Math.round(exactTss * 10) / 10,
      workKj: Math.round((this.totalWorkJoules / 1000) * 10) / 10,
      avgCadenceRpm:
        this.cadenceCount > 0 ? Math.round(this.cadenceSum / this.cadenceCount) : 0,
      avgHeartRateBpm:
        this.hrCount > 0 ? Math.round(this.hrSum / this.hrCount) : null,
      maxHeartRateBpm: this.maxHeartRateBpm,
    };
  }

  public reset(): void {
    this.samples = [];
    this.startTimeMs = null;
    this.elapsedSec = 0;
    this.movingSec = 0;
    this.distanceMeters = 0;
    this.totalWorkJoules = 0;
    this.powerSum = 0;
    this.maxPowerWatts = 0;
    this.cadenceSum = 0;
    this.cadenceCount = 0;
    this.hrSum = 0;
    this.hrCount = 0;
    this.maxHeartRateBpm = null;
    this.npWindow.fill(0);
    this.npWindowIndex = 0;
    this.npWindowFilled = 0;
    this.npWindowSum = 0;
    this.npFourthPowerSum = 0;
    this.npFourthPowerCount = 0;
    this.power3s.reset();
  }
}
