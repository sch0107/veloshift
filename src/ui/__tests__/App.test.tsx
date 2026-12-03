import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../../App';
import type {
  AppState,
  ControlMode,
  ExportedRideFile,
  ExportFormat,
  ITrainerController,
  RiderConfig,
  ShiftEngine,
  ShifterAction,
  ShifterBinding,
  ShifterGesture,
  ShifterPresetId,
  TelemetrySnapshot,
  TransportMode,
  WorkoutDefinition,
} from '../../types';

const SAMPLE_WORKOUTS: WorkoutDefinition[] = [
  {
    id: 'z2-endurance',
    name: 'Zone 2 Endurance',
    description: 'Steady aerobic endurance',
    totalDurationSec: 1800,
    steps: [
      {
        id: 's1',
        name: 'Warmup',
        type: 'warmup',
        durationSec: 300,
        startFtpPct: 50,
        endFtpPct: 68,
      },
      {
        id: 's2',
        name: 'Aerobic Base',
        type: 'steady',
        durationSec: 1200,
        startFtpPct: 68,
        endFtpPct: 68,
      },
      {
        id: 's3',
        name: 'Cooldown',
        type: 'cooldown',
        durationSec: 300,
        startFtpPct: 65,
        endFtpPct: 45,
      },
    ],
  },
  {
    id: 'hybrid-sprints',
    name: 'Hybrid ERG + Zwift Click Sprints',
    description: 'ERG base with FreeRide sprint blocks',
    totalDurationSec: 900,
    steps: [
      {
        id: 'h1',
        name: 'ERG Base',
        type: 'steady',
        durationSec: 600,
        startFtpPct: 70,
        endFtpPct: 70,
      },
      {
        id: 'h2',
        name: 'Click Sprint',
        type: 'freeride',
        durationSec: 30,
        startFtpPct: 0,
        endFtpPct: 0,
        forceFreeRide: true,
      },
      {
        id: 'h3',
        name: 'Recovery',
        type: 'recovery',
        durationSec: 270,
        startFtpPct: 55,
        endFtpPct: 55,
      },
    ],
  },
];

const DEFAULT_BINDINGS: ShifterBinding[] = [
  { rawBitmaskOrKey: '0x1000', label: '+ (Right)', gesture: 'press', action: 'SHIFT_UP' },
  { rawBitmaskOrKey: '0x0020', label: 'B', gesture: 'press', action: 'SHIFT_DOWN' },
  { rawBitmaskOrKey: '0x0080', label: 'Z', gesture: 'press', action: 'TOGGLE_ERG' },
  { rawBitmaskOrKey: '0x0040', label: 'Y', gesture: 'press', action: 'ERG_UP' },
  { rawBitmaskOrKey: '0x0010', label: 'A', gesture: 'press', action: 'ERG_DOWN' },
];

function createSampleHistory(): TelemetrySnapshot[] {
  const baseTs = 1_700_000_000_000;
  return Array.from({ length: 12 }, (_, idx) => ({
    timestampMs: baseTs + idx * 1000,
    powerWatts: 205 + idx * 3,
    power3sWatts: 204 + idx * 3,
    cadenceRpm: 88 + (idx % 4),
    speedKmh: 33.4 + idx * 0.2,
    heartRateBpm: 146 + (idx % 5),
    resistanceLevel: 20,
    trainerTargetWatts: 220,
    source: 'simulator',
  }));
}

function createInitialState(overrides: Partial<AppState> = {}): AppState {
  const history = createSampleHistory();
  const latest = history[history.length - 1];
  return {
    transportMode: 'simulator',
    trainer: {
      id: 'sim-trainer',
      name: 'KICKR CORE 2',
      status: 'connected',
      protocol: 'FTMS + Native ZVS',
    },
    shifter: {
      id: 'sim-click',
      name: 'Zwift Click v2',
      status: 'connected',
      batteryLevel: 92,
      protocol: 'Click v2 (Right-Only)',
    },
    hrm: {
      id: 'sim-hrm',
      name: 'HRM-Pro',
      status: 'connected',
    },
    telemetry: latest,
    telemetryHistory: history,
    mode: 'VIRTUAL_SHIFT',
    shiftEnginePreference: 'AUTO',
    activeShiftEngine: 'NATIVE_ZVS',
    targetWatts: 220,
    gradePct: 0,
    resistancePct: 35,
    gear: {
      gearIndex: 12,
      maxGear: 24,
      ratio: 2.4,
      virtualChainring: 52,
      virtualCog: 17,
      label: '52×17',
      profileId: 'zwift_24',
    },
    riderConfig: {
      ftpWatts: 250,
      riderWeightKg: 72,
      bikeWeightKg: 8.5,
      wheelCircumferenceMm: 2105,
      ergStepWatts: 5,
      gradeStepPct: 0.5,
      bumplessGearMatch: true,
      spiralOfDeathGuard: true,
      drivetrainProfileId: 'zwift_24',
      physicalGearRatio: 2.57,
      ergResumePolicy: 'resume_target',
    },
    shifterPreset: 'click_v2_right_only',
    shifterBindings: DEFAULT_BINDINGS,
    learnTargetAction: null,
    lockoutWarning: null,
    spiralGuardActive: false,
    workoutState: {
      workout: null,
      status: 'idle',
      currentStepIndex: 0,
      stepElapsedSec: 0,
      totalElapsedSec: 0,
      biasPct: 100,
      ergPausedByShifter: false,
      targetWatts: null,
    },
    rideMetrics: {
      elapsedSec: 625,
      movingSec: 620,
      distanceMeters: 6450,
      avgPowerWatts: 215,
      maxPowerWatts: 340,
      normalizedPowerWatts: 222,
      intensityFactor: 0.89,
      tss: 14,
      workKj: 134,
      avgCadenceRpm: 90,
      avgHeartRateBpm: 148,
      maxHeartRateBpm: 164,
    },
    isRecording: true,
    rawPackets: [
      {
        timestampMs: 1_700_000_001_000,
        device: 'trainer',
        direction: 'tx',
        characteristic: '00000003',
        hex: '04 2A 0A 10 C0 BB 01 20 D2 06 28 A0 38',
        decoded: 'ZVS PhysicalParam GearRatio=2.40',
      },
      {
        timestampMs: 1_700_000_002_000,
        device: 'shifter',
        direction: 'rx',
        characteristic: '00000002',
        hex: '23 08 FF EF 03',
        decoded: 'Click v2 + Pressed',
      },
    ],
    lastShifterEvent: null,
    webBluetoothSupported: true,
    ...overrides,
  };
}

interface MockControllerHarness {
  controller: ITrainerController;
  getCurrentState: () => AppState;
  patchState: (patch: Partial<AppState>) => void;
  spies: {
    setTransportMode: ReturnType<typeof vi.fn>;
    setMode: ReturnType<typeof vi.fn>;
    toggleErgMode: ReturnType<typeof vi.fn>;
    setTargetWatts: ReturnType<typeof vi.fn>;
    adjustTargetWatts: ReturnType<typeof vi.fn>;
    shiftUp: ReturnType<typeof vi.fn>;
    shiftDown: ReturnType<typeof vi.fn>;
    setGear: ReturnType<typeof vi.fn>;
    setShiftEngine: ReturnType<typeof vi.fn>;
    updateRiderConfig: ReturnType<typeof vi.fn>;
    setShifterPreset: ReturnType<typeof vi.fn>;
    setShifterBinding: ReturnType<typeof vi.fn>;
    startLearnShifterAction: ReturnType<typeof vi.fn>;
    cancelLearnShifterAction: ReturnType<typeof vi.fn>;
    triggerVirtualButton: ReturnType<typeof vi.fn>;
    loadWorkout: ReturnType<typeof vi.fn>;
    importWorkoutFile: ReturnType<typeof vi.fn>;
    startWorkout: ReturnType<typeof vi.fn>;
    pauseWorkout: ReturnType<typeof vi.fn>;
    resumeWorkout: ReturnType<typeof vi.fn>;
    adjustWorkoutBias: ReturnType<typeof vi.fn>;
    finishAndExport: ReturnType<typeof vi.fn>;
    resetRide: ReturnType<typeof vi.fn>;
    clearRawPackets: ReturnType<typeof vi.fn>;
  };
}

function createMockController(
  initialOverrides: Partial<AppState> = {},
): MockControllerHarness {
  let state = createInitialState(initialOverrides);
  const listeners = new Set<(next: AppState) => void>();

  const emit = (next: AppState) => {
    state = next;
    listeners.forEach((fn) => fn(state));
  };

  const spies = {
    setTransportMode: vi.fn(async (mode: TransportMode) => {
      emit({ ...state, transportMode: mode });
    }),
    setMode: vi.fn((mode: ControlMode) => {
      emit({ ...state, mode });
    }),
    toggleErgMode: vi.fn(() => {
      const nextMode: ControlMode =
        state.mode === 'ERG' ? 'VIRTUAL_SHIFT' : 'ERG';
      emit({ ...state, mode: nextMode });
    }),
    setTargetWatts: vi.fn((watts: number) => {
      emit({ ...state, targetWatts: watts });
    }),
    adjustTargetWatts: vi.fn((delta: number) => {
      emit({ ...state, targetWatts: Math.max(50, state.targetWatts + delta) });
    }),
    shiftUp: vi.fn(() => {
      const nextIdx = Math.min(state.gear.maxGear, state.gear.gearIndex + 1);
      emit({ ...state, gear: { ...state.gear, gearIndex: nextIdx } });
    }),
    shiftDown: vi.fn(() => {
      const nextIdx = Math.max(1, state.gear.gearIndex - 1);
      emit({ ...state, gear: { ...state.gear, gearIndex: nextIdx } });
    }),
    setGear: vi.fn((gearIndex: number) => {
      emit({ ...state, gear: { ...state.gear, gearIndex } });
    }),
    setShiftEngine: vi.fn((engine: ShiftEngine) => {
      const active =
        engine === 'AUTO' || engine === 'NATIVE_ZVS'
          ? 'NATIVE_ZVS'
          : engine === 'FTMS_SIM'
            ? 'FTMS_SIM'
            : 'FTMS_ERG_CURVE';
      emit({
        ...state,
        shiftEnginePreference: engine,
        activeShiftEngine: active,
      });
    }),
    updateRiderConfig: vi.fn((patch: Partial<RiderConfig>) => {
      emit({ ...state, riderConfig: { ...state.riderConfig, ...patch } });
    }),
    setShifterPreset: vi.fn((preset: ShifterPresetId) => {
      emit({ ...state, shifterPreset: preset, lockoutWarning: null });
    }),
    setShifterBinding: vi.fn((binding: ShifterBinding) => {
      const updated = state.shifterBindings.map((b) =>
        b.rawBitmaskOrKey === binding.rawBitmaskOrKey &&
        b.gesture === binding.gesture
          ? binding
          : b,
      );
      emit({ ...state, shifterBindings: updated });
    }),
    startLearnShifterAction: vi.fn((action: ShifterAction) => {
      emit({ ...state, learnTargetAction: action });
    }),
    cancelLearnShifterAction: vi.fn(() => {
      emit({ ...state, learnTargetAction: null });
    }),
    triggerVirtualButton: vi.fn(
      (buttonKey: string, gesture: ShifterGesture = 'press') => {
        const matched = state.shifterBindings.find(
          (b) => b.rawBitmaskOrKey === buttonKey,
        );
        emit({
          ...state,
          lastShifterEvent: {
            timestampMs: Date.now(),
            protocol: 'simulator',
            rawHex: '23 08 FF EF',
            buttonKey,
            buttonLabel: matched?.label ?? buttonKey,
            gesture,
            action: matched?.action ?? 'TOGGLE_ERG',
          },
        });
      },
    ),
    loadWorkout: vi.fn((workout: WorkoutDefinition) => {
      emit({
        ...state,
        workoutState: {
          ...state.workoutState,
          workout,
          status: 'idle',
          currentStepIndex: 0,
          stepElapsedSec: 0,
          totalElapsedSec: 0,
        },
      });
    }),
    importWorkoutFile: vi.fn(
      (filename: string, _content: string): WorkoutDefinition => {
        const imported: WorkoutDefinition = {
          id: `imported-${filename}`,
          name: filename.replace(/\.[^.]+$/, ''),
          description: 'Imported file',
          totalDurationSec: 600,
          steps: [
            {
              id: 'imp-1',
              name: 'Imported Block',
              type: 'steady',
              durationSec: 600,
              startFtpPct: 85,
              endFtpPct: 85,
            },
          ],
        };
        emit({
          ...state,
          workoutState: {
            ...state.workoutState,
            workout: imported,
            status: 'idle',
            currentStepIndex: 0,
          },
        });
        return imported;
      },
    ),
    startWorkout: vi.fn(() => {
      emit({
        ...state,
        workoutState: {
          ...state.workoutState,
          status: 'running',
          targetWatts: 170,
        },
      });
    }),
    pauseWorkout: vi.fn(() => {
      emit({
        ...state,
        workoutState: { ...state.workoutState, status: 'paused' },
      });
    }),
    resumeWorkout: vi.fn(() => {
      emit({
        ...state,
        workoutState: { ...state.workoutState, status: 'running' },
      });
    }),
    adjustWorkoutBias: vi.fn((deltaPct: number) => {
      emit({
        ...state,
        workoutState: {
          ...state.workoutState,
          biasPct: state.workoutState.biasPct + deltaPct,
        },
      });
    }),
    finishAndExport: vi.fn((format: ExportFormat = 'fit'): ExportedRideFile => {
      return {
        filename: `veloshift-ride.${format}`,
        mimeType:
          format === 'fit'
            ? 'application/octet-stream'
            : format === 'tcx'
              ? 'application/vnd.garmin.tcx+xml'
              : 'text/csv',
        format,
        data: new Uint8Array([14, 32, 92, 8, 46, 70, 73, 84]),
        sampleCount: 625,
        metrics: state.rideMetrics,
      };
    }),
    resetRide: vi.fn(() => {
      emit({
        ...state,
        rideMetrics: {
          ...state.rideMetrics,
          elapsedSec: 0,
          distanceMeters: 0,
          workKj: 0,
        },
      });
    }),
    clearRawPackets: vi.fn(() => {
      emit({ ...state, rawPackets: [] });
    }),
  };

  const controller: ITrainerController = {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setTransportMode: spies.setTransportMode,
    connectTrainer: vi.fn(async () => {}),
    disconnectTrainer: vi.fn(async () => {}),
    connectShifter: vi.fn(async () => {}),
    disconnectShifter: vi.fn(async () => {}),
    connectHrm: vi.fn(async () => {}),
    disconnectHrm: vi.fn(async () => {}),
    setMode: spies.setMode,
    toggleErgMode: spies.toggleErgMode,
    setTargetWatts: spies.setTargetWatts,
    adjustTargetWatts: spies.adjustTargetWatts,
    setGradePct: vi.fn((gradePct: number) => emit({ ...state, gradePct })),
    adjustGradePct: vi.fn((delta: number) =>
      emit({ ...state, gradePct: state.gradePct + delta }),
    ),
    setResistancePct: vi.fn((resistancePct: number) =>
      emit({ ...state, resistancePct }),
    ),
    shiftUp: spies.shiftUp,
    shiftDown: spies.shiftDown,
    setGear: spies.setGear,
    setShiftEngine: spies.setShiftEngine,
    updateRiderConfig: spies.updateRiderConfig,
    setShifterPreset: spies.setShifterPreset,
    setShifterBinding: spies.setShifterBinding,
    startLearnShifterAction: spies.startLearnShifterAction,
    cancelLearnShifterAction: spies.cancelLearnShifterAction,
    triggerVirtualButton: spies.triggerVirtualButton,
    loadWorkout: spies.loadWorkout,
    importWorkoutFile: spies.importWorkoutFile,
    startWorkout: spies.startWorkout,
    pauseWorkout: spies.pauseWorkout,
    resumeWorkout: spies.resumeWorkout,
    stopWorkout: vi.fn(() =>
      emit({
        ...state,
        workoutState: { ...state.workoutState, status: 'idle' },
      }),
    ),
    nextWorkoutStep: vi.fn(),
    prevWorkoutStep: vi.fn(),
    adjustWorkoutBias: spies.adjustWorkoutBias,
    startRecording: vi.fn(() => emit({ ...state, isRecording: true })),
    pauseRecording: vi.fn(() => emit({ ...state, isRecording: false })),
    finishAndExport: spies.finishAndExport,
    resetRide: spies.resetRide,
    clearRawPackets: spies.clearRawPackets,
    destroy: vi.fn(),
  };

  return {
    controller,
    getCurrentState: () => state,
    patchState: (patch) => emit({ ...state, ...patch }),
    spies,
  };
}

describe('VeloShift Cockpit UI Integration', () => {
  it('renders cockpit in zh-CN by default and switches cleanly to English', async () => {
    const user = userEvent.setup();
    const harness = createMockController();

    render(
      <App
        controller={harness.controller}
        builtinWorkouts={SAMPLE_WORKOUTS}
      />,
    );

    expect(screen.getByText('VeloShift')).toBeInTheDocument();
    expect(screen.getByText('模拟器演示')).toBeInTheDocument();
    expect(screen.getByText('3秒功率')).toBeInTheDocument();
    expect(screen.getByTestId('power-3s-value')).toHaveTextContent('237');
    expect(screen.getByTestId('power-zone-pill')).toHaveTextContent('Z4');
    expect(screen.getByTestId('virtual-gear-value')).toHaveTextContent('G 12');

    // Toggle language to English
    await user.click(screen.getByTestId('lang-toggle'));

    expect(screen.getByText('Simulator Demo')).toBeInTheDocument();
    expect(screen.getByText('3s Power')).toBeInTheDocument();
    expect(screen.getByText('Garmin Guide')).toBeInTheDocument();
  });

  it('shows non-blocking Web Bluetooth unsupported banner in BLE mode with 1-click Simulator switch', async () => {
    const user = userEvent.setup();
    const harness = createMockController({
      transportMode: 'ble',
      webBluetoothSupported: false,
    });

    render(
      <App
        controller={harness.controller}
        builtinWorkouts={SAMPLE_WORKOUTS}
      />,
    );

    const banner = screen.getByTestId('ble-unsupported-banner');
    expect(banner).toBeInTheDocument();
    expect(banner).toHaveTextContent('Bluefy');

    await user.click(within(banner).getByRole('button', { name: '切换到模拟器演示' }));
    expect(harness.spies.setTransportMode).toHaveBeenCalledWith('simulator');
  });

  it('supports mode switching, 1-click ERG toggle, virtual shifting, and ERG watt controls', async () => {
    const user = userEvent.setup();
    const harness = createMockController({ mode: 'VIRTUAL_SHIFT' });

    render(
      <App
        controller={harness.controller}
        builtinWorkouts={SAMPLE_WORKOUTS}
      />,
    );

    // Virtual shift buttons
    await user.click(screen.getByTestId('shift-up-btn'));
    expect(harness.spies.shiftUp).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('virtual-gear-value')).toHaveTextContent('G 13');

    await user.click(screen.getByTestId('shift-down-btn'));
    expect(harness.spies.shiftDown).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('virtual-gear-value')).toHaveTextContent('G 12');

    // 1-click ERG toggle -> ERG mode
    await user.click(screen.getByTestId('toggle-erg-btn'));
    expect(harness.spies.toggleErgMode).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('erg-lock-watts')).toHaveTextContent('220');

    // ERG watt adjustments
    await user.click(screen.getByRole('button', { name: '+10W' }));
    expect(harness.spies.adjustTargetWatts).toHaveBeenCalledWith(10);
    expect(screen.getByTestId('erg-lock-watts')).toHaveTextContent('230');

    await user.click(screen.getByRole('button', { name: '-5W' }));
    expect(harness.spies.adjustTargetWatts).toHaveBeenCalledWith(-5);
    expect(screen.getByTestId('erg-lock-watts')).toHaveTextContent('225');

    // Quick FTP preset (100% FTP = 250W)
    await user.click(screen.getByRole('button', { name: /100% FTP/i }));
    expect(harness.spies.setTargetWatts).toHaveBeenCalledWith(250);

    // Direct mode tab switch to SIM_GRADE
    await user.click(screen.getByTestId('mode-btn-SIM_GRADE'));
    expect(harness.spies.setMode).toHaveBeenCalledWith('SIM_GRADE');
  });

  it('triggers Zwift Click virtual pad buttons and highlights last shifter event', async () => {
    const user = userEvent.setup();
    const harness = createMockController();

    render(
      <App
        controller={harness.controller}
        builtinWorkouts={SAMPLE_WORKOUTS}
      />,
    );

    const plusBtn = screen.getByTestId('virtual-click-plus');
    await user.click(plusBtn);
    expect(harness.spies.triggerVirtualButton).toHaveBeenCalledWith(
      '0x1000',
      'press',
    );
    expect(plusBtn).toHaveClass('triggered');
    expect(screen.getByTestId('last-shifter-event')).toHaveTextContent(
      '+ (Right)',
    );

    const zBtn = screen.getByTestId('virtual-click-z');
    await user.click(zBtn);
    expect(harness.spies.triggerVirtualButton).toHaveBeenCalledWith(
      '0x0080',
      'press',
    );
    expect(zBtn).toHaveClass('triggered');
  });

  it('handles keyboard shortcuts when no input is focused', async () => {
    const harness = createMockController({ mode: 'VIRTUAL_SHIFT' });

    render(
      <App
        controller={harness.controller}
        builtinWorkouts={SAMPLE_WORKOUTS}
      />,
    );

    fireEvent.keyDown(window, { key: 'ArrowUp' });
    expect(harness.spies.shiftUp).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(harness.spies.shiftDown).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: 'e' });
    expect(harness.spies.toggleErgMode).toHaveBeenCalledTimes(1);

    // Now in ERG mode: ArrowRight increments target watts by ergStepWatts (5)
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(harness.spies.adjustTargetWatts).toHaveBeenCalledWith(5);
  });

  it('loads workouts, imports .zwo files, controls playback/bias, and shows ergPausedByShifter badge', async () => {
    const user = userEvent.setup();
    const harness = createMockController();

    render(
      <App
        controller={harness.controller}
        builtinWorkouts={SAMPLE_WORKOUTS}
      />,
    );

    // Select built-in workout
    await user.selectOptions(
      screen.getByTestId('workout-selector'),
      'hybrid-sprints',
    );
    expect(harness.spies.loadWorkout).toHaveBeenCalledWith(SAMPLE_WORKOUTS[1]);

    // SVG profile renders freeride sprint block
    const svg = screen.getByTestId('workout-profile-svg');
    expect(svg.querySelector('[data-freeride="true"]')).toBeInTheDocument();

    // Play / Pause / Bias controls
    await user.click(screen.getByTestId('workout-start-btn'));
    expect(harness.spies.startWorkout).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: /\+5%/ }));
    expect(harness.spies.adjustWorkoutBias).toHaveBeenCalledWith(5);
    expect(screen.getByTestId('workout-bias-value')).toHaveTextContent('105%');

    await user.click(screen.getByTestId('workout-pause-btn'));
    expect(harness.spies.pauseWorkout).toHaveBeenCalledTimes(1);

    // Simulate ergPausedByShifter state
    act(() => {
      harness.patchState({
        workoutState: {
          ...harness.getCurrentState().workoutState,
          ergPausedByShifter: true,
        },
      });
    });
    expect(screen.getByTestId('workout-erg-paused-badge')).toBeInTheDocument();

    // Import .zwo file via file input
    const fileInput = screen.getByTestId(
      'workout-file-input',
    ) as HTMLInputElement;
    const zwoFile = new File(
      ['<workout_file><name>Custom VO2</name><workout><SteadyState Duration="300" Power="1.1"/></workout></workout_file>'],
      'custom-vo2.zwo',
      { type: 'application/xml' },
    );
    await user.upload(fileInput, zwoFile);
    expect(harness.spies.importWorkoutFile).toHaveBeenCalledWith(
      'custom-vo2.zwo',
      expect.stringContaining('<workout_file>'),
    );
  });

  it('operates Settings Modal across Rider/Trainer, Zwift Click Learn Wizard, and BLE Hex Inspector tabs', async () => {
    const user = userEvent.setup();
    const harness = createMockController();

    render(
      <App
        controller={harness.controller}
        builtinWorkouts={SAMPLE_WORKOUTS}
      />,
    );

    await user.click(screen.getByRole('button', { name: '设置与协议' }));
    const modal = screen.getByTestId('settings-modal');
    expect(modal).toBeInTheDocument();

    // Tab 1: Drivetrain & Shift Engine
    await user.selectOptions(
      screen.getByTestId('drivetrain-select'),
      'road_52_36',
    );
    expect(harness.spies.updateRiderConfig).toHaveBeenCalledWith({
      drivetrainProfileId: 'road_52_36',
    });

    await user.selectOptions(
      screen.getByTestId('shift-engine-select'),
      'FTMS_SIM',
    );
    expect(harness.spies.setShiftEngine).toHaveBeenCalledWith('FTMS_SIM');

    // Tab 2: Zwift Click & Learn Wizard
    await user.click(screen.getByTestId('settings-tab-shifter'));
    expect(modal).toHaveTextContent('仅右手柄模式');

    await user.click(screen.getByTestId('learn-bind-TOGGLE_ERG'));
    expect(harness.spies.startLearnShifterAction).toHaveBeenCalledWith(
      'TOGGLE_ERG',
    );
    expect(screen.getByTestId('learn-listening-banner')).toBeInTheDocument();

    await user.click(
      within(screen.getByTestId('learn-listening-banner')).getByRole('button'),
    );
    expect(harness.spies.cancelLearnShifterAction).toHaveBeenCalledTimes(1);

    // Tab 3: BLE Hex Inspector
    await user.click(screen.getByTestId('settings-tab-inspector'));
    const table = screen.getByTestId('ble-inspector-table');
    expect(table).toHaveTextContent('04 2A 0A 10 C0 BB 01 20 D2 06 28 A0 38');
    expect(table).toHaveTextContent('23 08 FF EF 03');

    await user.click(screen.getByTestId('inspector-clear-btn'));
    expect(harness.spies.clearRawPackets).toHaveBeenCalledTimes(1);
  });

  it('displays Garmin Edge Guide modal and Ride Export modal with .fit and .tcx downloads', async () => {
    const user = userEvent.setup();
    const harness = createMockController();

    const createObjectURLSpy = vi
      .spyOn(URL, 'createObjectURL')
      .mockReturnValue('blob:veloshift-test');
    const revokeObjectURLSpy = vi
      .spyOn(URL, 'revokeObjectURL')
      .mockImplementation(() => {});

    render(
      <App
        controller={harness.controller}
        builtinWorkouts={SAMPLE_WORKOUTS}
      />,
    );

    // Open Garmin Guide Modal
    await user.click(screen.getByRole('button', { name: 'Garmin 指南' }));
    const garminModal = screen.getByTestId('garmin-guide-modal');
    expect(garminModal).toHaveTextContent('Sensors > Smart Trainer > Disable');
    expect(garminModal).toHaveTextContent('Sensors > Add Sensor > Power');
    expect(garminModal).toHaveTextContent('Indoor > GPS Off');
    await user.click(within(garminModal).getByRole('button', { name: '关闭' }));

    // Open Ride Export Modal
    await user.click(screen.getByRole('button', { name: '导出 .FIT/.TCX' }));
    const exportModal = screen.getByTestId('export-modal');
    expect(exportModal).toHaveTextContent('10:25');
    expect(exportModal).toHaveTextContent('6.45 km');

    await user.click(screen.getByTestId('export-fit-btn'));
    expect(harness.spies.finishAndExport).toHaveBeenCalledWith('fit');
    expect(screen.getByTestId('export-success-msg')).toHaveTextContent(
      'veloshift-ride.fit',
    );

    await user.click(screen.getByTestId('export-tcx-btn'));
    expect(harness.spies.finishAndExport).toHaveBeenCalledWith('tcx');
    expect(screen.getByTestId('export-success-msg')).toHaveTextContent(
      'veloshift-ride.tcx',
    );
    expect(createObjectURLSpy).toHaveBeenCalledTimes(2);

    await user.click(screen.getByTestId('reset-ride-btn'));
    expect(harness.spies.resetRide).toHaveBeenCalledTimes(1);

    createObjectURLSpy.mockRestore();
    revokeObjectURLSpy.mockRestore();
  });

  it('displays Click v2 60s lockout warning with Right-Only CTA and ERG Spiral Guard alert', async () => {
    const user = userEvent.setup();
    const harness = createMockController({
      lockoutWarning: 'Left pod stopped sending keepalive after 60s',
      spiralGuardActive: true,
    });

    render(
      <App
        controller={harness.controller}
        builtinWorkouts={SAMPLE_WORKOUTS}
      />,
    );

    const lockoutBanner = screen.getByTestId('lockout-warning-banner');
    expect(lockoutBanner).toBeInTheDocument();
    expect(lockoutBanner).toHaveTextContent(
      'Left pod stopped sending keepalive after 60s',
    );

    expect(screen.getByTestId('spiral-guard-banner')).toBeInTheDocument();

    await user.click(
      within(lockoutBanner).getByRole('button', {
        name: '切换到仅右手柄模式',
      }),
    );
    expect(harness.spies.setShifterPreset).toHaveBeenCalledWith(
      'click_v2_right_only',
    );
  });

  it('supports Click v1 virtual pad chord trigger and ignores keyboard shortcuts inside inputs', async () => {
    const user = userEvent.setup();
    const harness = createMockController({
      shifterPreset: 'click_v1',
      shifterBindings: [
        { rawBitmaskOrKey: 'plus', label: '+ (Click v1)', gesture: 'press', action: 'SHIFT_UP' },
        { rawBitmaskOrKey: 'minus', label: '- (Click v1)', gesture: 'press', action: 'SHIFT_DOWN' },
        { rawBitmaskOrKey: 'plus+minus', label: '+ & - Chord', gesture: 'chord', action: 'TOGGLE_ERG' },
      ],
      workoutState: {
        workout: SAMPLE_WORKOUTS[0],
        status: 'idle',
        currentStepIndex: 0,
        stepElapsedSec: 0,
        totalElapsedSec: 0,
        biasPct: 100,
        ergPausedByShifter: false,
        targetWatts: null,
      },
    });

    render(
      <App
        controller={harness.controller}
        builtinWorkouts={SAMPLE_WORKOUTS}
      />,
    );

    await user.click(screen.getByTestId('virtual-click-v1-chord'));
    expect(harness.spies.triggerVirtualButton).toHaveBeenCalledWith(
      'plus+minus',
      'chord',
    );

    // Space starts workout when not focused on an input
    fireEvent.keyDown(window, { key: ' ', code: 'Space' });
    expect(harness.spies.startWorkout).toHaveBeenCalledTimes(1);

    // Space pauses running workout
    fireEvent.keyDown(window, { key: ' ', code: 'Space' });
    expect(harness.spies.pauseWorkout).toHaveBeenCalledTimes(1);

    // Open settings modal and fire ArrowUp inside FTP input -> must NOT trigger shiftUp
    await user.click(screen.getByRole('button', { name: '设置与协议' }));
    const ftpInput = screen.getByLabelText('FTP 阈值功率 (W)');
    fireEvent.keyDown(ftpInput, { key: 'ArrowUp', bubbles: true });
    expect(harness.spies.shiftUp).not.toHaveBeenCalled();

    // Escape closes the open modal
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('settings-modal')).not.toBeInTheDocument();
  });

  it('reflects manual ERG tweaks during a running workout, disables idle step nav, updates engine badges, and cancels Learn Mode on tab switch or modal close', async () => {
    const user = userEvent.setup();
    const harness = createMockController({
      mode: 'ERG',
      activeShiftEngine: 'NATIVE_ZVS',
      targetWatts: 235,
      workoutState: {
        workout: SAMPLE_WORKOUTS[0],
        status: 'running',
        currentStepIndex: 1,
        stepElapsedSec: 10,
        totalElapsedSec: 310,
        biasPct: 100,
        ergPausedByShifter: false,
        targetWatts: 170,
      },
    });

    render(
      <App
        controller={harness.controller}
        builtinWorkouts={SAMPLE_WORKOUTS}
      />,
    );

    // 1. Hero HUD displays state.targetWatts (235W), not stale workoutState.targetWatts (170W)
    expect(screen.getByTestId('erg-lock-watts')).toHaveTextContent('235');
    expect(screen.getByTestId('erg-target-badge')).toHaveTextContent('235 W');
    // 2. Engine badge shows ZVS ERG when Native ZVS + ERG
    expect(screen.getByTestId('device-pill-trainer')).toHaveTextContent('ZVS ERG');

    // Switch to FTMS_ERG_CURVE in Virtual Shift -> FTMS Curve badge
    act(() => {
      harness.patchState({
        mode: 'VIRTUAL_SHIFT',
        activeShiftEngine: 'FTMS_ERG_CURVE',
        workoutState: {
          ...harness.getCurrentState().workoutState,
          status: 'idle',
        },
      });
    });
    expect(screen.getByTestId('device-pill-trainer')).toHaveTextContent(
      'FTMS Curve',
    );
    // 3. Idle workout disables Prev/Next step buttons
    expect(screen.getByRole('button', { name: '上一段' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '下一段' })).toBeDisabled();

    // 4. Learn Mode cancels on tab switch and on Escape/close
    await user.click(screen.getByRole('button', { name: '设置与协议' }));
    await user.click(screen.getByTestId('settings-tab-shifter'));
    await user.click(screen.getByTestId('learn-bind-SHIFT_UP'));
    expect(harness.getCurrentState().learnTargetAction).toBe('SHIFT_UP');

    // Switching away from shifter tab cancels Learn Mode
    await user.click(screen.getByTestId('settings-tab-rider'));
    expect(harness.spies.cancelLearnShifterAction).toHaveBeenCalledTimes(1);
    expect(harness.getCurrentState().learnTargetAction).toBeNull();

    // Arm again and press Escape -> cancels Learn Mode
    await user.click(screen.getByTestId('settings-tab-shifter'));
    await user.click(screen.getByTestId('learn-bind-SHIFT_DOWN'));
    expect(harness.getCurrentState().learnTargetAction).toBe('SHIFT_DOWN');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(harness.spies.cancelLearnShifterAction).toHaveBeenCalledTimes(2);
    expect(screen.queryByTestId('settings-modal')).not.toBeInTheDocument();

    // Arm again and click Close button -> cancels Learn Mode
    await user.click(screen.getByRole('button', { name: '设置与协议' }));
    await user.click(screen.getByTestId('settings-tab-shifter'));
    await user.click(screen.getByTestId('learn-bind-ERG_UP'));
    expect(harness.getCurrentState().learnTargetAction).toBe('ERG_UP');
    await user.click(
      within(screen.getByTestId('settings-modal')).getByRole('button', {
        name: '关闭',
      }),
    );
    expect(harness.spies.cancelLearnShifterAction).toHaveBeenCalledTimes(3);
  });
});
