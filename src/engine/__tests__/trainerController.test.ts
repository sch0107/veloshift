import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  BleConnectOptions,
  DeviceSummary,
  HeartRateReading,
  IHeartRateTransport,
  IShifterTransport,
  ITrainerTransport,
  RawBlePacket,
  ShifterAction,
  ShifterBinding,
  ShifterButtonEvent,
  ShifterGesture,
  ShifterPresetId,
  TrainerSimParameters,
  TrainerTelemetryEvent,
  Unsubscribe,
  WorkoutDefinition,
} from '../../types';
import { computeFitCrc16 } from '../fitEncoder';
import {
  createTrainerController,
  type TransportBundle,
} from '../trainerController';

class MockTrainerTransport implements ITrainerTransport {
  public summary: DeviceSummary;
  public nativeZvs: boolean;
  public ergCalls: number[] = [];
  public zvsPowerCalls: number[] = [];
  public zvsGearCalls: Array<{ ratio: number; bikeKg?: number; riderKg?: number }> = [];
  public zvsSimCalls: TrainerSimParameters[] = [];
  public ftmsSimCalls: TrainerSimParameters[] = [];
  public resistanceCalls: number[] = [];

  private telemetryCbs = new Set<(e: TrainerTelemetryEvent) => void>();
  private packetCbs = new Set<(p: RawBlePacket) => void>();
  private statusCbs = new Set<(s: DeviceSummary) => void>();

  constructor(id: string, name: string, nativeZvs = true) {
    this.nativeZvs = nativeZvs;
    this.summary = { id, name, status: 'disconnected' };
  }

  async connect(_options?: BleConnectOptions): Promise<void> {
    this.summary = {
      ...this.summary,
      status: 'connected',
      protocol: this.nativeZvs ? 'FTMS + Native ZVS' : 'FTMS Only',
    };
    this.statusCbs.forEach((cb) => cb(this.summary));
  }

  async disconnect(): Promise<void> {
    this.summary = { ...this.summary, status: 'disconnected' };
    this.statusCbs.forEach((cb) => cb(this.summary));
  }

  getDeviceSummary(): DeviceSummary {
    return this.summary;
  }

  hasNativeZvs(): boolean {
    return this.nativeZvs;
  }

  async setErgPower(watts: number): Promise<void> {
    this.ergCalls.push(watts);
  }

  async setSimParameters(params: TrainerSimParameters): Promise<void> {
    this.ftmsSimCalls.push(params);
  }

  async setResistanceLevel(pct: number): Promise<void> {
    this.resistanceCalls.push(pct);
  }

  async setZvsGearRatio(
    ratio: number,
    bikeWeightKg?: number,
    riderWeightKg?: number,
  ): Promise<void> {
    this.zvsGearCalls.push({ ratio, bikeKg: bikeWeightKg, riderKg: riderWeightKg });
  }

  async setZvsSimulation(params: TrainerSimParameters): Promise<void> {
    this.zvsSimCalls.push(params);
  }

  async setZvsPowerTarget(watts: number): Promise<void> {
    this.zvsPowerCalls.push(watts);
  }

  onTelemetry(cb: (telemetry: TrainerTelemetryEvent) => void): Unsubscribe {
    this.telemetryCbs.add(cb);
    return () => this.telemetryCbs.delete(cb);
  }

  onPacket(cb: (packet: RawBlePacket) => void): Unsubscribe {
    this.packetCbs.add(cb);
    return () => this.packetCbs.delete(cb);
  }

  onStatusChange(cb: (summary: DeviceSummary) => void): Unsubscribe {
    this.statusCbs.add(cb);
    return () => this.statusCbs.delete(cb);
  }

  emitTelemetry(e: TrainerTelemetryEvent): void {
    this.telemetryCbs.forEach((cb) => cb(e));
  }

  emitPacket(p: RawBlePacket): void {
    this.packetCbs.forEach((cb) => cb(p));
  }
}

class MockShifterTransport implements IShifterTransport {
  public summary: DeviceSummary;
  public preset: ShifterPresetId = 'click_v2_right_only';
  public bindings: ShifterBinding[] = [];
  public learnAction: ShifterAction | null = null;

  private buttonCbs = new Set<(e: ShifterButtonEvent) => void>();
  private packetCbs = new Set<(p: RawBlePacket) => void>();
  private statusCbs = new Set<(s: DeviceSummary) => void>();
  private lockoutCbs = new Set<(w: string | null) => void>();

  constructor(id: string, name: string) {
    this.summary = { id, name, status: 'disconnected', batteryLevel: 92 };
  }

  async connect(_options?: BleConnectOptions): Promise<void> {
    this.summary = { ...this.summary, status: 'connected' };
    this.statusCbs.forEach((cb) => cb(this.summary));
  }

  async disconnect(): Promise<void> {
    this.summary = { ...this.summary, status: 'disconnected' };
    this.statusCbs.forEach((cb) => cb(this.summary));
  }

  getDeviceSummary(): DeviceSummary {
    return this.summary;
  }

  setPreset(preset: ShifterPresetId): void {
    this.preset = preset;
  }

  setBindings(bindings: ShifterBinding[]): void {
    this.bindings = bindings;
  }

  startLearnAction(action: ShifterAction): void {
    this.learnAction = action;
  }

  cancelLearnAction(): void {
    this.learnAction = null;
  }

  simulateButton(buttonKey: string, gesture: ShifterGesture = 'press'): void {
    const match = this.bindings.find(
      (b) => b.rawBitmaskOrKey.toLowerCase() === buttonKey.toLowerCase() && b.gesture === gesture,
    );
    this.emitButton({
      timestampMs: Date.now(),
      protocol: 'click_v2_ride',
      rawHex: '23 08 00',
      buttonKey,
      buttonLabel: match?.label ?? buttonKey,
      gesture,
      action: this.learnAction ?? match?.action ?? 'NONE',
    });
  }

  onButtonEvent(cb: (event: ShifterButtonEvent) => void): Unsubscribe {
    this.buttonCbs.add(cb);
    return () => this.buttonCbs.delete(cb);
  }

  onPacket(cb: (packet: RawBlePacket) => void): Unsubscribe {
    this.packetCbs.add(cb);
    return () => this.packetCbs.delete(cb);
  }

  onStatusChange(cb: (summary: DeviceSummary) => void): Unsubscribe {
    this.statusCbs.add(cb);
    return () => this.statusCbs.delete(cb);
  }

  onLockoutWarning(cb: (warning: string | null) => void): Unsubscribe {
    this.lockoutCbs.add(cb);
    return () => this.lockoutCbs.delete(cb);
  }

  emitButton(event: ShifterButtonEvent): void {
    this.buttonCbs.forEach((cb) => cb(event));
  }

  emitLockoutWarning(warning: string | null): void {
    this.lockoutCbs.forEach((cb) => cb(warning));
  }
}

class MockHrmTransport implements IHeartRateTransport {
  public summary: DeviceSummary;
  private hrCbs = new Set<(r: HeartRateReading) => void>();
  private statusCbs = new Set<(s: DeviceSummary) => void>();

  constructor(id: string, name: string) {
    this.summary = { id, name, status: 'disconnected' };
  }

  async connect(_options?: BleConnectOptions): Promise<void> {
    this.summary = { ...this.summary, status: 'connected' };
    this.statusCbs.forEach((cb) => cb(this.summary));
  }

  async disconnect(): Promise<void> {
    this.summary = { ...this.summary, status: 'disconnected' };
    this.statusCbs.forEach((cb) => cb(this.summary));
  }

  getDeviceSummary(): DeviceSummary {
    return this.summary;
  }

  onHeartRate(cb: (reading: HeartRateReading) => void): Unsubscribe {
    this.hrCbs.add(cb);
    return () => this.hrCbs.delete(cb);
  }

  onStatusChange(cb: (summary: DeviceSummary) => void): Unsubscribe {
    this.statusCbs.add(cb);
    return () => this.statusCbs.delete(cb);
  }

  emitHr(bpm: number, timestampMs = Date.now()): void {
    this.hrCbs.forEach((cb) => cb({ bpm, timestampMs }));
  }
}

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    dump: () => Object.fromEntries(map.entries()),
  };
}

function makeHarness(options?: { bleHasZvs?: boolean; simHasZvs?: boolean }) {
  let clockMs = Date.UTC(2026, 7, 1, 9, 0, 0);
  const storage = createMemoryStorage();

  let latestBle!: {
    trainer: MockTrainerTransport;
    shifter: MockShifterTransport;
    hrm: MockHrmTransport;
  };
  let latestSim!: {
    trainer: MockTrainerTransport;
    shifter: MockShifterTransport;
    hrm: MockHrmTransport;
  };

  const createBleTransports = (): TransportBundle => {
    latestBle = {
      trainer: new MockTrainerTransport('ble-t', 'KICKR CORE 2', options?.bleHasZvs ?? true),
      shifter: new MockShifterTransport('ble-s', 'Zwift Click v2'),
      hrm: new MockHrmTransport('ble-h', 'Garmin HRM-Pro'),
    };
    return latestBle;
  };

  const createSimulatorTransports = (): TransportBundle => {
    latestSim = {
      trainer: new MockTrainerTransport('sim-t', 'Sim KICKR CORE 2', options?.simHasZvs ?? true),
      shifter: new MockShifterTransport('sim-s', 'Sim Click v2'),
      hrm: new MockHrmTransport('sim-h', 'Sim HRM'),
    };
    return latestSim;
  };

  const controller = createTrainerController({
    createBleTransports,
    createSimulatorTransports,
    now: () => clockMs,
    tickIntervalMs: 1000,
    storage,
  });

  return {
    controller,
    storage,
    get ble() {
      return latestBle;
    },
    get sim() {
      return latestSim;
    },
    advanceSec(sec: number) {
      for (let i = 0; i < sec; i++) {
        clockMs += 1000;
        vi.advanceTimersByTime(1000);
      }
    },
    getClockMs: () => clockMs,
  };
}

describe('createTrainerController', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('auto-connects all simulator transports on setTransportMode("simulator") and merges split telemetry', async () => {
    const h = makeHarness();

    await h.controller.setTransportMode('simulator');
    expect(h.controller.getState().transportMode).toBe('simulator');
    expect(h.controller.getState().trainer.status).toBe('connected');
    expect(h.controller.getState().shifter.status).toBe('connected');
    expect(h.controller.getState().hrm.status).toBe('connected');
    expect(h.controller.getState().activeShiftEngine).toBe('NATIVE_ZVS');

    // Emit partial FTMS split packets (packet 1 has speed + power; packet 2 omits speed!)
    h.sim.trainer.emitTelemetry({
      timestampMs: h.getClockMs(),
      speedKmh: 31.5,
      powerWatts: 200,
      source: 'ftms',
    });
    h.sim.trainer.emitTelemetry({
      timestampMs: h.getClockMs() + 200,
      cadenceRpm: 90,
      powerWatts: 230,
      source: 'ftms',
    });
    h.sim.hrm.emitHr(154, h.getClockMs() + 300);

    const snap = h.controller.getState().telemetry;
    expect(snap.speedKmh).toBe(31.5); // preserved across partial packet!
    expect(snap.cadenceRpm).toBe(90);
    expect(snap.powerWatts).toBe(230);
    expect(snap.power3sWatts).toBe(215); // avg(200, 230)
    expect(snap.heartRateBpm).toBe(154);

    h.controller.destroy();
  });

  it('performs bumpless gear matching on ERG -> VIRTUAL_SHIFT toggle and restores ERG target on toggle back', async () => {
    const h = makeHarness();
    await h.controller.setTransportMode('simulator');

    h.controller.setMode('ERG');
    h.controller.setTargetWatts(280);
    h.sim.trainer.emitTelemetry({
      timestampMs: h.getClockMs(),
      powerWatts: 280,
      cadenceRpm: 90,
      speedKmh: 36,
      source: 'simulator',
    });

    // Toggle ERG OFF -> VIRTUAL_SHIFT (bumpless matching picks a higher gear matching ~280 W)
    h.controller.toggleErgMode();
    expect(h.controller.getState().mode).toBe('VIRTUAL_SHIFT');
    expect(h.controller.getState().gear.gearIndex).toBeGreaterThan(12);
    expect(h.sim.trainer.zvsGearCalls.length).toBeGreaterThan(0);
    expect(h.sim.trainer.zvsSimCalls.length).toBeGreaterThan(0);

    // Toggle back to ERG with lock_current_power policy
    h.controller.updateRiderConfig({ ergResumePolicy: 'lock_current_power' });
    h.sim.trainer.emitTelemetry({
      timestampMs: h.getClockMs() + 1000,
      powerWatts: 212,
      cadenceRpm: 88,
      speedKmh: 32,
      source: 'simulator',
    });
    h.sim.trainer.emitTelemetry({
      timestampMs: h.getClockMs() + 2000,
      powerWatts: 214,
      cadenceRpm: 88,
      speedKmh: 32,
      source: 'simulator',
    });
    h.sim.trainer.emitTelemetry({
      timestampMs: h.getClockMs() + 3000,
      powerWatts: 216,
      cadenceRpm: 88,
      speedKmh: 32,
      source: 'simulator',
    });

    h.controller.toggleErgMode();
    expect(h.controller.getState().mode).toBe('ERG');
    // 3s avg is 214 -> rounded to nearest 5 W = 215 W
    expect(h.controller.getState().targetWatts).toBe(215);
    expect(h.sim.trainer.zvsPowerCalls.at(-1)).toBe(215);

    h.controller.destroy();
  });

  it('handles Zwift Click buttons, Interactive Learn Mode, and persists custom bindings to localStorage', async () => {
    const h = makeHarness();
    await h.controller.setTransportMode('simulator');

    const startGear = h.controller.getState().gear.gearIndex;
    h.controller.triggerVirtualButton('0x1000', 'press'); // + Shift Up
    expect(h.controller.getState().gear.gearIndex).toBe(startGear + 1);

    h.controller.triggerVirtualButton('0x0080', 'press'); // Z Toggle ERG
    expect(h.controller.getState().mode).toBe('ERG');

    // In ERG mode, '+' adjusts ERG target watts up by ergStepWatts (5 W)
    const ergBefore = h.controller.getState().targetWatts;
    h.controller.triggerVirtualButton('0x1000', 'press');
    expect(h.controller.getState().targetWatts).toBe(ergBefore + 5);

    // Interactive Learn Mode: bind raw key '0x9999' to GRADE_UP
    h.controller.startLearnShifterAction('GRADE_UP');
    expect(h.controller.getState().learnTargetAction).toBe('GRADE_UP');

    h.sim.shifter.emitButton({
      timestampMs: h.getClockMs(),
      protocol: 'click_v2_ride',
      rawHex: '23 08 FF',
      buttonKey: '0x9999',
      buttonLabel: 'Custom Aux',
      gesture: 'press',
      action: 'NONE',
    });

    // Learn completed without firing action, preset switched to 'custom', persisted!
    expect(h.controller.getState().learnTargetAction).toBeNull();
    expect(h.controller.getState().shifterPreset).toBe('custom');
    expect(h.controller.getState().gradePct).toBe(0);
    expect(
      h.controller
        .getState()
        .shifterBindings.some(
          (b) => b.rawBitmaskOrKey === '0x9999' && b.action === 'GRADE_UP',
        ),
    ).toBe(true);

    // Pressing '0x9999' now executes GRADE_UP
    h.sim.shifter.emitButton({
      timestampMs: h.getClockMs() + 500,
      protocol: 'click_v2_ride',
      rawHex: '23 08 FF',
      buttonKey: '0x9999',
      buttonLabel: 'Custom Aux',
      gesture: 'press',
      action: 'NONE',
    });
    expect(h.controller.getState().gradePct).toBe(0.5);

    // Verify persistence hydration in a brand-new controller instance
    const hydrated = createTrainerController({
      createBleTransports: () => ({
        trainer: new MockTrainerTransport('t2', 'KICKR'),
        shifter: new MockShifterTransport('s2', 'Click'),
        hrm: new MockHrmTransport('h2', 'HRM'),
      }),
      createSimulatorTransports: () => ({
        trainer: new MockTrainerTransport('t3', 'Sim'),
        shifter: new MockShifterTransport('s3', 'SimClick'),
        hrm: new MockHrmTransport('h3', 'SimHRM'),
      }),
      storage: h.storage,
    });
    expect(hydrated.getState().shifterPreset).toBe('custom');
    expect(
      hydrated
        .getState()
        .shifterBindings.some(
          (b) => b.rawBitmaskOrKey === '0x9999' && b.action === 'GRADE_UP',
        ),
    ).toBe(true);

    hydrated.destroy();
    h.controller.destroy();
  });

  it('runs structured workouts with ramps, forceFreeRide Zwift Click sprint blocks, and ergPausedByShifter', async () => {
    const h = makeHarness();
    await h.controller.setTransportMode('simulator');
    h.controller.updateRiderConfig({ ftpWatts: 200 });

    const miniWorkout: WorkoutDefinition = {
      id: 'mini',
      name: 'Mini Hybrid',
      description: 'Test ramp + freeride + steady',
      totalDurationSec: 10,
      steps: [
        {
          id: 's1',
          name: 'Ramp',
          type: 'warmup',
          durationSec: 4,
          startFtpPct: 50, // 100 W
          endFtpPct: 90, // 180 W
        },
        {
          id: 's2',
          name: 'Click Sprint',
          type: 'freeride',
          durationSec: 3,
          startFtpPct: 140,
          endFtpPct: 140,
          forceFreeRide: true,
        },
        {
          id: 's3',
          name: 'Recovery',
          type: 'recovery',
          durationSec: 3,
          startFtpPct: 60, // 120 W
          endFtpPct: 60,
        },
      ],
    };

    h.controller.loadWorkout(miniWorkout);
    h.controller.startWorkout();
    expect(h.controller.getState().mode).toBe('ERG');
    expect(h.controller.getState().targetWatts).toBe(100);

    // Midpoint of 4s ramp (2s elapsed -> 70% FTP = 140 W)
    h.advanceSec(2);
    expect(h.controller.getState().targetWatts).toBe(140);

    // Step 2: forceFreeRide automatically disengages ERG -> VIRTUAL_SHIFT
    h.advanceSec(2);
    expect(h.controller.getState().workoutState.currentStepIndex).toBe(1);
    expect(h.controller.getState().mode).toBe('VIRTUAL_SHIFT');
    expect(h.controller.getState().workoutState.targetWatts).toBeNull();

    // Step 3: automatically re-engages ERG at 60% FTP (120 W)
    h.advanceSec(3);
    expect(h.controller.getState().workoutState.currentStepIndex).toBe(2);
    expect(h.controller.getState().mode).toBe('ERG');
    expect(h.controller.getState().targetWatts).toBe(120);

    // Bias +10% -> 132 W
    h.controller.adjustWorkoutBias(10);
    expect(h.controller.getState().workoutState.biasPct).toBe(110);
    expect(h.controller.getState().targetWatts).toBe(132);

    // Shifter toggles ERG OFF mid-step -> sets ergPausedByShifter = true
    h.controller.toggleErgMode();
    expect(h.controller.getState().mode).toBe('VIRTUAL_SHIFT');
    expect(h.controller.getState().workoutState.ergPausedByShifter).toBe(true);

    // Complete workout
    h.advanceSec(3);
    expect(h.controller.getState().workoutState.status).toBe('completed');

    h.controller.destroy();
  });

  it('activates Spiral-of-Death guard during sustained low-cadence ERG and recovers at >= 65 RPM', async () => {
    const h = makeHarness();
    await h.controller.setTransportMode('simulator');

    h.controller.setMode('ERG');
    h.controller.setTargetWatts(250);
    h.sim.trainer.emitTelemetry({
      timestampMs: h.getClockMs(),
      powerWatts: 250,
      cadenceRpm: 38,
      speedKmh: 20,
      source: 'simulator',
    });

    // Advance 4 seconds at 38 RPM -> guard activates and reduces ERG to 150 W
    h.advanceSec(4);
    expect(h.controller.getState().spiralGuardActive).toBe(true);
    expect(h.sim.trainer.zvsPowerCalls.at(-1)).toBe(150);

    // Rider spins up to 75 RPM -> recovers back to 250 W over 3s
    h.sim.trainer.emitTelemetry({
      timestampMs: h.getClockMs(),
      powerWatts: 160,
      cadenceRpm: 75,
      speedKmh: 30,
      source: 'simulator',
    });
    h.advanceSec(4);
    expect(h.controller.getState().spiralGuardActive).toBe(false);
    expect(h.sim.trainer.zvsPowerCalls.at(-1)).toBe(250);

    h.controller.destroy();
  });

  it('drives FTMS_SIM and FTMS_ERG_CURVE fallback engines on non-ZVS trainers', async () => {
    const h = makeHarness({ simHasZvs: false });
    await h.controller.setTransportMode('simulator');

    // Non-ZVS trainer auto-resolves to FTMS_SIM
    expect(h.controller.getState().activeShiftEngine).toBe('FTMS_SIM');
    expect(h.sim.trainer.ftmsSimCalls.length).toBeGreaterThan(0);

    // Switch to FTMS_ERG_CURVE and emit cadence -> sends continuous ERG watts
    h.controller.setShiftEngine('FTMS_ERG_CURVE');
    expect(h.controller.getState().activeShiftEngine).toBe('FTMS_ERG_CURVE');
    h.sim.trainer.emitTelemetry({
      timestampMs: h.getClockMs(),
      cadenceRpm: 92,
      powerWatts: 180,
      speedKmh: 30,
      source: 'ftms',
    });
    h.advanceSec(1);
    expect(h.sim.trainer.ergCalls.length).toBeGreaterThan(0);

    h.controller.destroy();
  });

  it('records 1 Hz samples, exports valid .fit and .tcx files, and manages Wake Lock safely', async () => {
    const releaseMock = vi.fn().mockResolvedValue(undefined);
    const requestMock = vi.fn().mockResolvedValue({
      released: false,
      type: 'screen',
      onrelease: null,
      release: releaseMock,
    });
    Object.defineProperty(globalThis.navigator, 'wakeLock', {
      configurable: true,
      value: { request: requestMock },
    });

    const h = makeHarness();
    await h.controller.setTransportMode('simulator');
    expect(requestMock).toHaveBeenCalledWith('screen');

    h.sim.trainer.emitTelemetry({
      timestampMs: h.getClockMs(),
      powerWatts: 240,
      cadenceRpm: 90,
      speedKmh: 36,
      source: 'simulator',
    });
    h.sim.hrm.emitHr(158, h.getClockMs());

    h.controller.startRecording();
    h.advanceSec(5);

    expect(h.controller.getState().rideMetrics.elapsedSec).toBe(5);
    expect(h.controller.getState().rideMetrics.avgPowerWatts).toBe(240);
    expect(h.controller.getState().rideMetrics.distanceMeters).toBeCloseTo(50, 0);

    const fitExport = h.controller.finishAndExport('fit');
    expect(fitExport.sampleCount).toBe(5);
    expect(computeFitCrc16(fitExport.data)).toBe(0x0000);
    expect(h.controller.getState().isRecording).toBe(false);

    const tcxExport = h.controller.finishAndExport('tcx');
    expect(new TextDecoder().decode(tcxExport.data)).toContain('<ns3:Watts>240</ns3:Watts>');

    h.controller.resetRide();
    expect(h.controller.getState().rideMetrics.elapsedSec).toBe(0);

    // Lockout warning clears cleanly when switching to Click v2 Right-Only
    h.sim.shifter.emitLockoutWarning('Left pod timed out after 60s');
    expect(h.controller.getState().lockoutWarning).toBe('Left pod timed out after 60s');
    h.controller.setShifterPreset('click_v2_right_only');
    expect(h.controller.getState().lockoutWarning).toBeNull();

    h.controller.destroy();
    expect(releaseMock).toHaveBeenCalled();
  });

  it('covers importWorkoutFile, workout transport controls, resistance mode, packet clearing, and drivetrain switching', async () => {
    const h = makeHarness();
    await h.controller.setTransportMode('simulator');

    // Import .zwo file directly through controller
    const zwoXml = `<workout_file>
      <name>Imported Sprint Test</name>
      <workout>
        <Warmup Duration="10" PowerLow="0.50" PowerHigh="0.70"/>
        <SteadyState Duration="20" Power="0.90"/>
      </workout>
    </workout_file>`;
    const imported = h.controller.importWorkoutFile('test.zwo', zwoXml);
    expect(imported.name).toBe('Imported Sprint Test');
    expect(h.controller.getState().workoutState.workout?.id).toBe(imported.id);

    h.controller.startWorkout();
    expect(h.controller.getState().workoutState.status).toBe('running');
    h.controller.pauseWorkout();
    expect(h.controller.getState().workoutState.status).toBe('paused');
    h.controller.resumeWorkout();
    expect(h.controller.getState().workoutState.status).toBe('running');

    h.controller.nextWorkoutStep();
    expect(h.controller.getState().workoutState.currentStepIndex).toBe(1);
    h.controller.prevWorkoutStep();
    expect(h.controller.getState().workoutState.currentStepIndex).toBe(0);
    h.controller.stopWorkout();
    expect(h.controller.getState().workoutState.status).toBe('idle');

    // Resistance mode + clamping
    h.controller.setMode('RESISTANCE');
    h.controller.setResistancePct(140);
    expect(h.controller.getState().resistancePct).toBe(100);
    expect(h.sim.trainer.resistanceCalls.at(-1)).toBe(100);

    // Drivetrain switch maps current gear ratio cleanly to new profile
    h.controller.setMode('VIRTUAL_SHIFT');
    h.controller.setGear(12); // zwift_24 ratio 2.40
    h.controller.updateRiderConfig({ drivetrainProfileId: 'road_52_36' });
    expect(h.controller.getState().gear.profileId).toBe('road_52_36');
    expect(h.controller.getState().gear.label).toBe('36×15'); // exact 2.40 ratio!

    // Raw packet log capture & clear
    h.sim.trainer.emitPacket({
      timestampMs: h.getClockMs(),
      device: 'trainer',
      direction: 'rx',
      characteristic: '0x2AD2',
      hex: '44 00 D0 07 B4 00 DC 00',
      decoded: '220W 90rpm',
    });
    expect(h.controller.getState().rawPackets).toHaveLength(1);
    h.controller.clearRawPackets();
    expect(h.controller.getState().rawPackets).toHaveLength(0);

    h.controller.destroy();
  });

  it('preserves manual ERG tweaks during running workout, guards idle step skips, canonicalizes keys, and avoids duplicate connect dispatch', async () => {
    const h = makeHarness();
    await h.controller.setTransportMode('simulator');

    // No duplicate initial dispatch on connect (exactly 1 ZVS gear + 1 ZVS sim write)
    expect(h.sim.trainer.zvsGearCalls).toHaveLength(1);
    expect(h.sim.trainer.zvsSimCalls).toHaveLength(1);

    // Load a workout (idle) -> next/prev must be no-ops and NOT engage ERG
    const steadyWorkout: WorkoutDefinition = {
      id: 'steady-check',
      name: 'Steady Check',
      description: 'Verify manual ERG tweak preservation',
      totalDurationSec: 20,
      steps: [
        {
          id: 'st-1',
          name: 'Steady 1',
          type: 'steady',
          durationSec: 10,
          startFtpPct: 80,
          endFtpPct: 80,
        },
        {
          id: 'st-2',
          name: 'Steady 2',
          type: 'steady',
          durationSec: 10,
          startFtpPct: 90,
          endFtpPct: 90,
        },
      ],
    };
    h.controller.updateRiderConfig({ ftpWatts: 200 });
    h.controller.loadWorkout(steadyWorkout);
    expect(h.controller.getState().mode).toBe('VIRTUAL_SHIFT');
    h.controller.nextWorkoutStep();
    h.controller.prevWorkoutStep();
    expect(h.controller.getState().mode).toBe('VIRTUAL_SHIFT');
    expect(h.controller.getState().workoutState.currentStepIndex).toBe(0);

    // Start workout -> ERG 160 W, then manually bump +10 W to 170 W
    h.controller.startWorkout();
    expect(h.controller.getState().mode).toBe('ERG');
    expect(h.controller.getState().targetWatts).toBe(160);
    h.controller.adjustTargetWatts(10);
    expect(h.controller.getState().targetWatts).toBe(170);

    // Advance 3 seconds inside steady step -> manual 170 W must NOT be clobbered!
    h.advanceSec(3);
    expect(h.controller.getState().targetWatts).toBe(170);

    // Next step resets cleanly to step 2's 180 W
    h.controller.nextWorkoutStep();
    expect(h.controller.getState().targetWatts).toBe(180);

    // Canonical button key matching: unpadded '0x20' matches '0x0020' (SHIFT_DOWN)
    h.controller.setMode('VIRTUAL_SHIFT');
    const gearBefore = h.controller.getState().gear.gearIndex;
    h.sim.shifter.emitButton({
      timestampMs: h.getClockMs(),
      protocol: 'click_v2_ride',
      rawHex: '23 08 00',
      buttonKey: '0x20',
      buttonLabel: 'B',
      gesture: 'press',
      action: 'NONE',
    });
    expect(h.controller.getState().gear.gearIndex).toBe(gearBefore - 1);

    // Canonical chord order: 'minus+plus' matches Click v1 'plus+minus' (TOGGLE_ERG)
    h.controller.setShifterPreset('click_v1');
    h.sim.shifter.emitButton({
      timestampMs: h.getClockMs() + 100,
      protocol: 'click_v1',
      rawHex: '37 08 00 10 00',
      buttonKey: 'minus+plus',
      buttonLabel: '- & +',
      gesture: 'chord',
      action: 'NONE',
    });
    expect(h.controller.getState().mode).toBe('ERG');

    // Lockout warning clears for any non-dual preset (e.g. click_v1)
    h.controller.setShifterPreset('click_v2_dual');
    h.sim.shifter.emitLockoutWarning('60s Left-pod timeout');
    expect(h.controller.getState().lockoutWarning).toBe('60s Left-pod timeout');
    h.controller.setShifterPreset('click_v1');
    expect(h.controller.getState().lockoutWarning).toBeNull();

    h.controller.destroy();
  });
});
