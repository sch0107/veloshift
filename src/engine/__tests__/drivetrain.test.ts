import { describe, expect, it } from 'vitest';
import type { DrivetrainProfileId, RiderConfig } from '../../types';
import {
  DRIVETRAIN_PROFILES,
  ZWIFT_24_RATIOS,
  computeRoadLoadWatts,
  computeWheelSpeedKmh,
  findBumplessGear,
  findClosestGearByRatio,
  getGearState,
} from '../drivetrain';

const BASE_RIDER: RiderConfig = {
  ftpWatts: 250,
  riderWeightKg: 72,
  bikeWeightKg: 8.5,
  wheelCircumferenceMm: 2105,
  ergStepWatts: 5,
  gradeStepPct: 0.5,
  bumplessGearMatch: true,
  spiralOfDeathGuard: true,
  drivetrainProfileId: 'zwift_24',
  physicalGearRatio: 36 / 14,
  ergResumePolicy: 'resume_target',
};

describe('drivetrain profiles & gear tables', () => {
  it('matches the exact 24-speed Zwift ratio table (0.75..5.49) from ble-protocol-spec §6.1', () => {
    const profile = DRIVETRAIN_PROFILES.zwift_24;
    expect(profile.maxGear).toBe(24);
    expect(profile.gears).toHaveLength(24);
    expect(ZWIFT_24_RATIOS).toEqual([
      0.75, 0.87, 0.99, 1.11, 1.23, 1.38, 1.53, 1.68,
      1.86, 2.04, 2.22, 2.40, 2.61, 2.82, 3.03, 3.24,
      3.49, 3.74, 3.99, 4.24, 4.54, 4.84, 5.14, 5.49,
    ]);
    expect(profile.gears[0].ratio).toBe(0.75);
    expect(profile.gears[11].ratio).toBe(2.4);
    expect(profile.gears[11].label).toBe('12 / 24');
    expect(profile.gears[23].ratio).toBe(5.49);
  });

  it('provides strictly ascending unique gears for all 4 profiles', () => {
    const ids: DrivetrainProfileId[] = [
      'zwift_24',
      'road_52_36',
      'climbing_50_34',
      'gravel_1x12',
    ];
    for (const id of ids) {
      const profile = DRIVETRAIN_PROFILES[id];
      expect(profile.gears.length).toBe(profile.maxGear);
      for (let i = 1; i < profile.gears.length; i++) {
        expect(profile.gears[i].ratio).toBeGreaterThan(profile.gears[i - 1].ratio);
        expect(profile.gears[i].gearIndex).toBe(i + 1);
      }
    }

    // Spot check realistic chainring×cog labels
    expect(DRIVETRAIN_PROFILES.road_52_36.gears.some((g) => g.label === '52×17')).toBe(true);
    expect(DRIVETRAIN_PROFILES.road_52_36.gears[0].label).toBe('36×30');
    expect(DRIVETRAIN_PROFILES.road_52_36.gears.at(-1)?.label).toBe('52×11');

    expect(DRIVETRAIN_PROFILES.climbing_50_34.gears[0].label).toBe('34×34');
    expect(DRIVETRAIN_PROFILES.climbing_50_34.gears.at(-1)?.label).toBe('50×11');

    expect(DRIVETRAIN_PROFILES.gravel_1x12.maxGear).toBe(12);
    expect(DRIVETRAIN_PROFILES.gravel_1x12.gears[0].label).toBe('42×44');
    expect(DRIVETRAIN_PROFILES.gravel_1x12.gears.at(-1)?.label).toBe('42×10');
  });

  it('clamps getGearState safely to [1..maxGear]', () => {
    expect(getGearState('zwift_24', 0).gearIndex).toBe(1);
    expect(getGearState('zwift_24', -5).gearIndex).toBe(1);
    expect(getGearState('zwift_24', 99).gearIndex).toBe(24);
    expect(getGearState('gravel_1x12', 20).gearIndex).toBe(12);
    expect(getGearState('road_52_36', 11).label).toBe('52×17');
  });

  it('maps gear ratios across drivetrain profiles via findClosestGearByRatio', () => {
    const idx = findClosestGearByRatio('gravel_1x12', 2.47);
    const gear = getGearState('gravel_1x12', idx);
    expect(gear.label).toBe('42×17');
  });
});

describe('wheel speed & Martin et al. road load physics', () => {
  it('computes accurate wheel speed in km/h', () => {
    // 90 RPM, 2.40 ratio, 2105 mm circumference: (90/60) * 2.40 * 2.105 * 3.6 = 27.2808 km/h
    const speed = computeWheelSpeedKmh(90, 2.4, 2105);
    expect(speed).toBeCloseTo(27.2808, 3);
    expect(computeWheelSpeedKmh(0, 2.4, 2105)).toBe(0);
    expect(computeWheelSpeedKmh(-10, 2.4, 2105)).toBe(0);
  });

  it('increases power with speed, steeper climb, and headwind, and clamps downhill coasting at 0 W', () => {
    const flat = computeRoadLoadWatts({
      speedMps: 9,
      gradePct: 0,
      riderWeightKg: 72,
      bikeWeightKg: 8.5,
    });
    const climb = computeRoadLoadWatts({
      speedMps: 9,
      gradePct: 5,
      riderWeightKg: 72,
      bikeWeightKg: 8.5,
    });
    const headwind = computeRoadLoadWatts({
      speedMps: 9,
      gradePct: 0,
      riderWeightKg: 72,
      bikeWeightKg: 8.5,
      windSpeedMps: 4,
    });
    const steepDescent = computeRoadLoadWatts({
      speedMps: 8,
      gradePct: -8,
      riderWeightKg: 72,
      bikeWeightKg: 8.5,
    });

    expect(flat).toBeGreaterThan(150);
    expect(flat).toBeLessThan(240);
    expect(climb).toBeGreaterThan(flat + 300);
    expect(headwind).toBeGreaterThan(flat + 100);
    expect(steepDescent).toBe(0);
    expect(
      computeRoadLoadWatts({
        speedMps: 0,
        gradePct: 5,
        riderWeightKg: 72,
        bikeWeightKg: 8.5,
      }),
    ).toBe(0);
  });
});

describe('findBumplessGear', () => {
  it('selects the gear whose road-load power is closest to current ERG watts', () => {
    const matchedIdx = findBumplessGear({
      currentPowerWatts: 220,
      cadenceRpm: 90,
      gradePct: 0,
      riderConfig: BASE_RIDER,
    });
    const gear = getGearState('zwift_24', matchedIdx);
    const speedMps = computeWheelSpeedKmh(90, gear.ratio, BASE_RIDER.wheelCircumferenceMm) / 3.6;
    const matchedWatts = computeRoadLoadWatts({
      speedMps,
      gradePct: 0,
      riderWeightKg: BASE_RIDER.riderWeightKg,
      bikeWeightKg: BASE_RIDER.bikeWeightKg,
    });
    // Should be within one gear step (~25 W) of 220 W
    expect(Math.abs(matchedWatts - 220)).toBeLessThan(25);
  });

  it('picks an easier (lower) gear on steep climbs and a harder (higher) gear at higher power', () => {
    const easyFlat = findBumplessGear({
      currentPowerWatts: 130,
      cadenceRpm: 90,
      gradePct: 0,
      riderConfig: BASE_RIDER,
    });
    const hardFlat = findBumplessGear({
      currentPowerWatts: 340,
      cadenceRpm: 90,
      gradePct: 0,
      riderConfig: BASE_RIDER,
    });
    const climbSamePower = findBumplessGear({
      currentPowerWatts: 220,
      cadenceRpm: 90,
      gradePct: 6,
      riderConfig: BASE_RIDER,
    });
    const flatSamePower = findBumplessGear({
      currentPowerWatts: 220,
      cadenceRpm: 90,
      gradePct: 0,
      riderConfig: BASE_RIDER,
    });

    expect(hardFlat).toBeGreaterThan(easyFlat);
    expect(climbSamePower).toBeLessThan(flatSamePower);
  });

  it('handles 0 RPM coasting gracefully without picking gear 24', () => {
    const idx = findBumplessGear({
      currentPowerWatts: 180,
      cadenceRpm: 0,
      gradePct: 0,
      riderConfig: BASE_RIDER,
    });
    expect(idx).toBeGreaterThanOrEqual(8);
    expect(idx).toBeLessThanOrEqual(18);
  });
});
