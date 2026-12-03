import { describe, expect, it } from 'vitest';
import {
  BUILTIN_WORKOUTS,
  computeStepTargetWatts,
  parseMrcOrErgWorkout,
  parseWorkoutFile,
  parseZwoWorkout,
} from '../workouts';

describe('BUILTIN_WORKOUTS', () => {
  it('provides 5 curated workouts with consistent durations and metadata', () => {
    expect(BUILTIN_WORKOUTS).toHaveLength(5);

    const expectedDurations = [45 * 60, 50 * 60, 42 * 60, 25 * 60, 30 * 60];
    BUILTIN_WORKOUTS.forEach((workout, idx) => {
      const sum = workout.steps.reduce((acc, s) => acc + s.durationSec, 0);
      expect(workout.totalDurationSec).toBe(sum);
      expect(workout.totalDurationSec).toBe(expectedDurations[idx]);
      expect(workout.steps.length).toBeGreaterThanOrEqual(3);
    });

    // Verify FTP Ramp Test +6% FTP/min progression
    const ramp = BUILTIN_WORKOUTS[3];
    const rampIntervals = ramp.steps.filter((s) => s.type === 'interval');
    expect(rampIntervals).toHaveLength(15);
    for (let i = 1; i < rampIntervals.length; i++) {
      expect(rampIntervals[i].startFtpPct - rampIntervals[i - 1].startFtpPct).toBe(6);
      expect(rampIntervals[i].durationSec).toBe(60);
    }

    // Verify Hybrid ERG + Zwift Click Sprints has 20s forceFreeRide blocks
    const hybrid = BUILTIN_WORKOUTS[4];
    const freeSprints = hybrid.steps.filter((s) => s.forceFreeRide === true);
    expect(freeSprints).toHaveLength(6);
    for (const sprint of freeSprints) {
      expect(sprint.durationSec).toBe(20);
      expect(sprint.type).toBe('freeride');
      expect(computeStepTargetWatts(sprint, 10, 250, 100)).toBeNull();
    }
  });
});

describe('computeStepTargetWatts', () => {
  it('handles steady targets, linear ramps, intensity bias, and forceFreeRide', () => {
    const warmup = {
      id: 'w',
      name: 'Warmup',
      type: 'warmup' as const,
      durationSec: 300,
      startFtpPct: 50,
      endFtpPct: 80,
    };
    expect(computeStepTargetWatts(warmup, 0, 200, 100)).toBe(100);
    expect(computeStepTargetWatts(warmup, 150, 200, 100)).toBe(130);
    expect(computeStepTargetWatts(warmup, 300, 200, 100)).toBe(160);
    // +10% bias
    expect(computeStepTargetWatts(warmup, 150, 200, 110)).toBe(143);

    const free = {
      id: 'f',
      name: 'Sprint',
      type: 'freeride' as const,
      durationSec: 20,
      startFtpPct: 140,
      endFtpPct: 140,
      forceFreeRide: true,
    };
    expect(computeStepTargetWatts(free, 5, 250, 100)).toBeNull();
  });
});

describe('parseZwoWorkout', () => {
  const SAMPLE_ZWO = `<?xml version="1.0" encoding="UTF-8"?>
  <workout_file>
    <author>Coach Alex</author>
    <name>Threshold &amp; Click Sprints</name>
    <description>Test ZWO with all block types</description>
    <!-- XML comment ignored -->
    <workout>
      <Warmup Duration="300" PowerLow="0.50" PowerHigh="0.75" Cadence="88"/>
      <SteadyState Duration="600" Power="0.88" Cadence="90"/>
      <IntervalsT Repeat="2" OnDuration="120" OffDuration="60" OnPower="1.15" OffPower="0.55" Cadence="95" CadenceResting="82"/>
      <Ramp Duration="180" PowerLow="0.80" PowerHigh="1.05"/>
      <FreeRide Duration="30" FlatRoad="1"/>
      <Cooldown Duration="300" PowerLow="0.45" PowerHigh="0.70"/>
    </workout>
  </workout_file>`;

  it('parses metadata, decimal FTP ratios, IntervalsT repeats, FreeRide, and Cooldown ramp-down', () => {
    const workout = parseZwoWorkout(SAMPLE_ZWO);
    expect(workout.name).toBe('Threshold & Click Sprints');
    expect(workout.author).toBe('Coach Alex');
    expect(workout.description).toBe('Test ZWO with all block types');
    // 1 warmup + 1 steady + 4 intervals (2x on/off) + 1 ramp + 1 freeride + 1 cooldown = 9 steps
    expect(workout.steps).toHaveLength(9);

    expect(workout.steps[0]).toMatchObject({
      type: 'warmup',
      durationSec: 300,
      startFtpPct: 50,
      endFtpPct: 75,
      cadenceTargetRpm: 88,
    });
    expect(workout.steps[1]).toMatchObject({
      type: 'steady',
      durationSec: 600,
      startFtpPct: 88,
      endFtpPct: 88,
    });
    expect(workout.steps[2]).toMatchObject({
      type: 'interval',
      durationSec: 120,
      startFtpPct: 115,
      cadenceTargetRpm: 95,
    });
    expect(workout.steps[3]).toMatchObject({
      type: 'recovery',
      durationSec: 60,
      startFtpPct: 55,
      cadenceTargetRpm: 82,
    });
    expect(workout.steps[6]).toMatchObject({
      durationSec: 180,
      startFtpPct: 80,
      endFtpPct: 105,
    });
    expect(workout.steps[7]).toMatchObject({
      type: 'freeride',
      durationSec: 30,
      forceFreeRide: true,
    });
    // Cooldown always ramps down high -> low
    expect(workout.steps[8]).toMatchObject({
      type: 'cooldown',
      durationSec: 300,
      startFtpPct: 70,
      endFtpPct: 45,
    });

    expect(workout.totalDurationSec).toBe(300 + 600 + 360 + 180 + 30 + 300);
  });

  it('throws on XML with no valid workout blocks', () => {
    expect(() => parseZwoWorkout('<workout_file><workout></workout></workout_file>')).toThrow();
  });
});

describe('parseMrcOrErgWorkout & parseWorkoutFile', () => {
  const SAMPLE_MRC = `[COURSE HEADER]
VERSION = 2
UNITS = ENGLISH
DESCRIPTION = Tempo cruise
FILE NAME = Tempo_20m.mrc
MINUTES PERCENTAGE
[END COURSE HEADER]
[COURSE DATA]
0.00	50
5.00	70
5.00	85
15.00	85
15.00	65
20.00	45
[END COURSE DATA]`;

  const SAMPLE_ERG = `[COURSE HEADER]
VERSION = 2
DESCRIPTION = Threshold watts test
FILE NAME = Threshold.erg
FTP = 200
MINUTES WATTS
[END COURSE HEADER]
[COURSE DATA]
0.00 100
5.00 150
5.00 200
15.00 200
[END COURSE DATA]`;

  it('parses .mrc percentage blocks while skipping zero-duration transitions', () => {
    const workout = parseMrcOrErgWorkout(SAMPLE_MRC, 'Tempo_20m.mrc');
    expect(workout.name).toBe('Tempo_20m.mrc');
    expect(workout.description).toBe('Tempo cruise');
    expect(workout.steps).toHaveLength(3);
    expect(workout.steps[0]).toMatchObject({
      type: 'warmup',
      durationSec: 300,
      startFtpPct: 50,
      endFtpPct: 70,
    });
    expect(workout.steps[1]).toMatchObject({
      type: 'steady',
      durationSec: 600,
      startFtpPct: 85,
      endFtpPct: 85,
    });
    expect(workout.steps[2]).toMatchObject({
      type: 'cooldown',
      durationSec: 300,
      startFtpPct: 65,
      endFtpPct: 45,
    });
    expect(workout.totalDurationSec).toBe(1200);
  });

  it('parses .erg absolute watts and converts to % FTP using header or provided FTP', () => {
    const workout = parseMrcOrErgWorkout(SAMPLE_ERG, 'Threshold.erg', 250);
    // Header FTP=200 overrides fallback 250
    expect(workout.steps).toHaveLength(2);
    expect(workout.steps[0]).toMatchObject({
      durationSec: 300,
      startFtpPct: 50,
      endFtpPct: 75,
    });
    expect(workout.steps[1]).toMatchObject({
      durationSec: 600,
      startFtpPct: 100,
      endFtpPct: 100,
    });
  });

  it('dispatches .zwo, .mrc, .erg, and .json via parseWorkoutFile', () => {
    const zwo = parseWorkoutFile(
      'custom.zwo',
      '<workout_file><name>Quick</name><workout><SteadyState Duration="120" Power="0.75"/></workout></workout_file>',
    );
    expect(zwo.name).toBe('Quick');
    expect(zwo.steps[0].startFtpPct).toBe(75);

    const mrc = parseWorkoutFile('tempo.mrc', SAMPLE_MRC);
    expect(mrc.totalDurationSec).toBe(1200);

    const erg = parseWorkoutFile('th.erg', SAMPLE_ERG, 200);
    expect(erg.steps[1].startFtpPct).toBe(100);

    const json = parseWorkoutFile(
      'custom.json',
      JSON.stringify({
        name: 'JSON Ride',
        steps: [
          {
            id: 's1',
            name: 'Cruise',
            type: 'steady',
            durationSec: 600,
            startFtpPct: 72,
            endFtpPct: 72,
          },
        ],
      }),
    );
    expect(json.name).toBe('JSON Ride');
    expect(json.totalDurationSec).toBe(600);

    expect(() => parseWorkoutFile('notes.txt', 'not a workout')).toThrow();
  });
});
