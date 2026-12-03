import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { App } from '../App';
import {
  SHIFTER_PRESETS,
  bytesToHex,
  createBleTransports,
  createSimulatorTransports,
  encodeHubPhysicalParam,
} from '../ble';
import {
  BUILTIN_WORKOUTS,
  FIT_HEADER_SIZE,
  computeFitCrc16,
  createTrainerController,
} from '../engine';
import type { ExportedRideFile, ITrainerController } from '../types';

/**
 * Zero-Mock Full-Stack Integration Tests for VeloShift.
 *
 * Mounts the REAL `<App />` wired to the REAL `createTrainerController` + REAL
 * `createBleTransports` / `createSimulatorTransports` + REAL `SHIFTER_PRESETS`
 * + REAL `BUILTIN_WORKOUTS` — zero mocks of `src/ble/` or `src/engine/`.
 */
describe('VeloShift Full-Stack Zero-Mock Integration', () => {
  let activeControllers: ITrainerController[] = [];

  function mountRealApp() {
    const controller = createTrainerController({
      createBleTransports,
      createSimulatorTransports,
      defaultShifterPresets: SHIFTER_PRESETS,
    });
    activeControllers.push(controller);
    const view = render(
      <App controller={controller} builtinWorkouts={BUILTIN_WORKOUTS} />,
    );
    return { controller, ...view };
  }

  async function flushMicrotasks(rounds = 8) {
    for (let i = 0; i < rounds; i++) {
      await Promise.resolve();
    }
  }

  async function switchToSimulatorAndWait(controller: ITrainerController) {
    const simSwitchBtn = screen.getByRole('button', { name: '模拟器演示' });
    await act(async () => {
      fireEvent.click(simSwitchBtn);
      await flushMicrotasks(12);
    });

    const st = controller.getState();
    expect(st.transportMode).toBe('simulator');
    expect(st.trainer.status).toBe('connected');
    expect(st.shifter.status).toBe('connected');
    expect(st.hrm.status).toBe('connected');
  }

  beforeEach(() => {
    localStorage.clear();
    activeControllers = [];
  });

  afterEach(() => {
    for (const ctrl of activeControllers) {
      ctrl.destroy();
    }
    activeControllers = [];
    vi.useRealTimers();
    localStorage.clear();
  });

  it('1. launches in zh-CN, switches to Simulator Mode, auto-connects KICKR CORE 2 (Native ZVS) + Zwift Click (Click v2 Right-Only) + HRM, and streams live telemetry', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { controller } = mountRealApp();

    // Default zh-CN locale
    expect(document.documentElement.lang).toBe('zh-CN');
    expect(screen.getByText('VeloShift')).toBeInTheDocument();
    expect(screen.getByText('模拟器演示')).toBeInTheDocument();
    expect(screen.getByText('真实蓝牙硬件')).toBeInTheDocument();
    expect(controller.getState().transportMode).toBe('ble');

    // Switch to Simulator Mode
    await switchToSimulatorAndWait(controller);

    // Advance 1.5s so physics + HR loops emit multiple live telemetry updates
    await act(async () => {
      vi.advanceTimersByTime(1500);
    });

    const state = controller.getState();
    expect(state.activeShiftEngine).toBe('NATIVE_ZVS');
    expect(state.shifterPreset).toBe('click_v2_right_only');

    // TopBar device pills verify connected devices + protocol badges
    const trainerPill = screen.getByTestId('device-pill-trainer');
    expect(trainerPill).toHaveTextContent('KICKR CORE 2');
    expect(trainerPill).toHaveTextContent('Native ZVS');
    expect(trainerPill).toHaveTextContent('已连接');

    const shifterPill = screen.getByTestId('device-pill-shifter');
    expect(shifterPill).toHaveTextContent('Zwift Click v2 Right');
    expect(shifterPill).toHaveTextContent('Click v2 右手柄');
    expect(shifterPill).toHaveTextContent('已连接');
    expect(shifterPill).toHaveTextContent('94%');

    const hrmPill = screen.getByTestId('device-pill-hrm');
    expect(hrmPill).toHaveTextContent('HRM');
    expect(hrmPill).toHaveTextContent('已连接');
    expect(hrmPill).toHaveTextContent(/\d+\s*BPM/);

    // Also confirm English label displays "Click v2 Right-Only" cleanly
    fireEvent.click(screen.getByTestId('lang-toggle'));
    expect(document.documentElement.lang).toBe('en');
    expect(screen.getByTestId('device-pill-shifter')).toHaveTextContent(
      'Click v2 Right-Only',
    );
    fireEvent.click(screen.getByTestId('lang-toggle'));
    expect(document.documentElement.lang).toBe('zh-CN');

    // Live telemetry values emitted and rendered in HUD
    expect(state.telemetry.powerWatts).toBeGreaterThan(0);
    expect(state.telemetry.power3sWatts).toBeGreaterThan(0);
    expect(state.telemetry.cadenceRpm).toBeGreaterThan(60);
    expect(state.telemetry.speedKmh).toBeGreaterThan(10);
    expect(state.telemetry.heartRateBpm).not.toBeNull();
    expect(state.telemetry.heartRateBpm!).toBeGreaterThan(80);
    expect(Number(screen.getByTestId('power-3s-value').textContent)).toBeGreaterThan(0);
  });

  it('2. shifts virtual gears via on-screen Zwift Click + and B buttons and logs real wire-encoded ZVS HubCommand 0x04 hex frames in BLE Hex Inspector', async () => {
    const { controller } = mountRealApp();
    await switchToSimulatorAndWait(controller);

    expect(controller.getState().mode).toBe('VIRTUAL_SHIFT');
    const initialGear = controller.getState().gear;
    expect(initialGear.gearIndex).toBe(12);
    expect(screen.getByTestId('virtual-gear-value')).toHaveTextContent('G 12');

    // Click virtual Zwift Click "+" (0x1000 -> SHIFT_UP) twice
    fireEvent.click(screen.getByTestId('virtual-click-plus'));
    const afterUp1 = controller.getState().gear;
    expect(afterUp1.gearIndex).toBe(13);
    expect(afterUp1.ratio).toBeGreaterThan(initialGear.ratio);
    expect(screen.getByTestId('virtual-gear-value')).toHaveTextContent('G 13');
    expect(screen.getByTestId('last-shifter-event')).toHaveTextContent('+ (Right)');

    fireEvent.click(screen.getByTestId('virtual-click-plus'));
    const afterUp2 = controller.getState().gear;
    expect(afterUp2.gearIndex).toBe(14);
    expect(afterUp2.ratio).toBeGreaterThan(afterUp1.ratio);
    expect(screen.getByTestId('virtual-gear-value')).toHaveTextContent('G 14');

    // Click virtual Zwift Click "B" (0x0020 -> SHIFT_DOWN) once
    fireEvent.click(screen.getByTestId('virtual-click-b'));
    const afterDown = controller.getState().gear;
    expect(afterDown.gearIndex).toBe(13);
    expect(afterDown.ratio).toBe(afterUp1.ratio);
    expect(screen.getByTestId('virtual-gear-value')).toHaveTextContent('G 13');
    expect(screen.getByTestId('last-shifter-event')).toHaveTextContent('B (Right)');

    // Compute exact expected wire-encoded ZVS HubCommand 0x04 frame for Gear 14 & Gear 13
    const { bikeWeightKg, riderWeightKg } = controller.getState().riderConfig;
    const expectedGear14Hex = bytesToHex(
      encodeHubPhysicalParam({
        gearRatio: afterUp2.ratio,
        bikeWeightKg,
        riderWeightKg,
      }),
    );
    const expectedGear13Hex = bytesToHex(
      encodeHubPhysicalParam({
        gearRatio: afterDown.ratio,
        bikeWeightKg,
        riderWeightKg,
      }),
    );
    expect(expectedGear14Hex.startsWith('04 2A')).toBe(true);
    expect(expectedGear13Hex.startsWith('04 2A')).toBe(true);

    // Open Settings Modal -> BLE Hex Inspector tab and verify wire-encoded ZVS HubCommand 0x04 frames appear in UI
    fireEvent.click(screen.getByRole('button', { name: '设置与协议' }));
    fireEvent.click(screen.getByTestId('settings-tab-inspector'));

    const inspectorTable = screen.getByTestId('ble-inspector-table');
    expect(inspectorTable).toHaveTextContent(expectedGear14Hex);
    expect(inspectorTable).toHaveTextContent(expectedGear13Hex);
    expect(inspectorTable).toHaveTextContent(
      `HubCommand: GearRatio=${afterUp2.ratio.toFixed(2)}`,
    );
    expect(inspectorTable).toHaveTextContent(
      `HubCommand: GearRatio=${afterDown.ratio.toFixed(2)}`,
    );
  });

  it('3. toggles VIRTUAL_SHIFT <-> ERG via Zwift Click Z with Bumpless Gear Matching and adjusts ERG target watts via Y/A', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { controller } = mountRealApp();
    await switchToSimulatorAndWait(controller);

    // Shift down to a very easy gear (Gear 3) while in VIRTUAL_SHIFT
    controller.setGear(3);
    expect(controller.getState().gear.gearIndex).toBe(3);
    expect(controller.getState().mode).toBe('VIRTUAL_SHIFT');

    // Press virtual Zwift Click Z (0x0080 -> TOGGLE_ERG) to enter ERG mode
    fireEvent.click(screen.getByTestId('virtual-click-z'));
    expect(controller.getState().mode).toBe('ERG');
    expect(screen.getByTestId('active-mode-badge')).toHaveTextContent('ERG 功率锁定');

    const ergStep = controller.getState().riderConfig.ergStepWatts;
    const baseErgTarget = controller.getState().targetWatts;
    expect(screen.getByTestId('erg-lock-watts')).toHaveTextContent(String(baseErgTarget));

    // Press virtual Zwift Click Y (0x0040 -> ERG_UP) twice
    fireEvent.click(screen.getByTestId('virtual-click-y'));
    fireEvent.click(screen.getByTestId('virtual-click-y'));
    expect(controller.getState().targetWatts).toBe(baseErgTarget + ergStep * 2);
    expect(screen.getByTestId('erg-lock-watts')).toHaveTextContent(
      String(baseErgTarget + ergStep * 2),
    );

    // Press virtual Zwift Click A (0x0010 -> ERG_DOWN) once
    fireEvent.click(screen.getByTestId('virtual-click-a'));
    expect(controller.getState().targetWatts).toBe(baseErgTarget + ergStep);
    expect(screen.getByTestId('erg-lock-watts')).toHaveTextContent(
      String(baseErgTarget + ergStep),
    );

    // Raise ERG target high (300W) and advance simulator physics so real 3s power climbs near 300W
    controller.setTargetWatts(300);
    await act(async () => {
      vi.advanceTimersByTime(4000);
    });
    expect(controller.getState().telemetry.power3sWatts).toBeGreaterThan(240);

    // Press Z again to return from ERG -> VIRTUAL_SHIFT; Bumpless Gear Matching should jump up from Gear 3!
    expect(controller.getState().riderConfig.bumplessGearMatch).toBe(true);
    fireEvent.click(screen.getByTestId('virtual-click-z'));

    const postToggleState = controller.getState();
    expect(postToggleState.mode).toBe('VIRTUAL_SHIFT');
    expect(screen.getByTestId('active-mode-badge')).toHaveTextContent('虚拟变速');
    expect(postToggleState.gear.gearIndex).toBeGreaterThan(10);
    expect(screen.getByTestId('virtual-gear-value')).toHaveTextContent(
      `G ${postToggleState.gear.gearIndex}`,
    );
  });

  it('4. switches preset to Click v1 and verifies +, -, and plus+minus chord shifting & ERG toggle end-to-end', async () => {
    const { controller } = mountRealApp();
    await switchToSimulatorAndWait(controller);

    // Switch shifter preset to Click v1 in Settings Modal
    fireEvent.click(screen.getByRole('button', { name: '设置与协议' }));
    fireEvent.click(screen.getByTestId('settings-tab-shifter'));
    fireEvent.change(screen.getByTestId('shifter-preset-select'), {
      target: { value: 'click_v1' },
    });
    expect(controller.getState().shifterPreset).toBe('click_v1');

    // Close Settings Modal
    fireEvent.click(within(screen.getByTestId('settings-modal')).getByLabelText('关闭'));
    expect(screen.getByTestId('device-pill-shifter')).toHaveTextContent('Click v1');

    // On-screen pad now shows Click v1 +, -, and + / - chord buttons
    const v1Plus = screen.getByTestId('virtual-click-v1-plus');
    const v1Minus = screen.getByTestId('virtual-click-v1-minus');
    const v1Chord = screen.getByTestId('virtual-click-v1-chord');

    const startGear = controller.getState().gear.gearIndex;
    fireEvent.click(v1Plus);
    expect(controller.getState().gear.gearIndex).toBe(startGear + 1);
    expect(screen.getByTestId('virtual-gear-value')).toHaveTextContent(
      `G ${startGear + 1}`,
    );

    fireEvent.click(v1Minus);
    expect(controller.getState().gear.gearIndex).toBe(startGear);
    expect(screen.getByTestId('virtual-gear-value')).toHaveTextContent(
      `G ${startGear}`,
    );

    // Trigger plus+minus chord -> toggles VIRTUAL_SHIFT -> ERG -> VIRTUAL_SHIFT
    expect(controller.getState().mode).toBe('VIRTUAL_SHIFT');
    fireEvent.click(v1Chord);
    expect(controller.getState().mode).toBe('ERG');
    expect(screen.getByTestId('active-mode-badge')).toHaveTextContent('ERG 功率锁定');

    // Verify authentic Click v1 0x37 packets were logged
    const shifterPackets = controller
      .getState()
      .rawPackets.filter((p) => p.device === 'shifter' && p.hex.startsWith('37 '));
    expect(shifterPackets.some((p) => p.hex === '37 08 00 10 01')).toBe(true); // plus
    expect(shifterPackets.some((p) => p.hex === '37 08 01 10 00')).toBe(true); // minus
    expect(shifterPackets.some((p) => p.hex === '37 08 00 10 00')).toBe(true); // plus+minus chord

    fireEvent.click(v1Chord);
    expect(controller.getState().mode).toBe('VIRTUAL_SHIFT');
  });

  it('5. loads a built-in workout, imports a .zwo XML file, pauses ERG via Zwift Click without workout clobbering Virtual Shift across ticks/step boundaries, then resumes ERG', async () => {
    vi.useFakeTimers();
    const { controller } = mountRealApp();
    await switchToSimulatorAndWait(controller);

    // First load a built-in workout via the UI selector
    const selector = screen.getByTestId('workout-selector');
    fireEvent.change(selector, { target: { value: BUILTIN_WORKOUTS[1].id } });
    expect(controller.getState().workoutState.workout?.id).toBe(
      BUILTIN_WORKOUTS[1].id,
    );
    expect(screen.getByTestId('workout-profile-svg')).toBeInTheDocument();

    // Now import a real .zwo XML workout with a short ramping Warmup (6s) + SteadyState (30s)
    const zwoXml = `<?xml version="1.0" encoding="UTF-8"?>
<workout_file>
  <name>E2E Click Override Test</name>
  <description>Short ramp + threshold block for verifying shifter ERG pause</description>
  <workout>
    <Warmup Duration="6" PowerLow="0.50" PowerHigh="0.80" />
    <SteadyState Duration="30" Power="1.00" />
  </workout>
</workout_file>`;
    const zwoFile = new File([zwoXml], 'e2e-override.zwo', {
      type: 'application/xml',
    });
    const fileInput = screen.getByTestId('workout-file-input') as HTMLInputElement;
    await act(async () => {
      fireEvent.change(fileInput, { target: { files: [zwoFile] } });
      await vi.advanceTimersByTimeAsync(10);
      await flushMicrotasks(12);
    });

    expect(controller.getState().workoutState.workout?.name).toBe(
      'E2E Click Override Test',
    );
    expect(screen.getByText(/已加载课表：E2E Click Override Test/)).toBeInTheDocument();
    expect(controller.getState().workoutState.workout?.steps).toHaveLength(2);

    // Start the imported workout -> enters ERG at Step 0 (50% of 220W FTP = 110W)
    fireEvent.click(screen.getByTestId('workout-start-btn'));
    expect(controller.getState().workoutState.status).toBe('running');
    expect(controller.getState().mode).toBe('ERG');
    expect(controller.getState().targetWatts).toBe(110);

    // Advance 2s into the ramp step; target watts should ramp up while in ERG
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    expect(controller.getState().workoutState.totalElapsedSec).toBe(2);
    expect(controller.getState().targetWatts).toBeGreaterThan(110);

    // Toggle ERG OFF mid-workout via Zwift Click Z -> switches to VIRTUAL_SHIFT with ergPausedByShifter badge
    fireEvent.click(screen.getByTestId('virtual-click-z'));
    expect(controller.getState().mode).toBe('VIRTUAL_SHIFT');
    expect(controller.getState().workoutState.ergPausedByShifter).toBe(true);
    expect(screen.getByTestId('erg-paused-banner')).toBeInTheDocument();
    expect(screen.getByTestId('workout-erg-paused-badge')).toBeInTheDocument();

    // Advance 6s (crossing from Step 0 ramp into Step 1 100% FTP SteadyState)
    const gearBeforeAdvance = controller.getState().gear.gearIndex;
    await act(async () => {
      vi.advanceTimersByTime(6000);
    });

    // Confirm workout progressed to Step 1 (100% FTP = 220W) WITHOUT clobbering Virtual Shift!
    const pausedState = controller.getState();
    expect(pausedState.workoutState.totalElapsedSec).toBe(8);
    expect(pausedState.workoutState.currentStepIndex).toBe(1);
    expect(pausedState.workoutState.targetWatts).toBe(220);
    expect(pausedState.mode).toBe('VIRTUAL_SHIFT');
    expect(pausedState.workoutState.ergPausedByShifter).toBe(true);
    expect(pausedState.gear.gearIndex).toBe(gearBeforeAdvance);
    expect(screen.getByTestId('workout-erg-paused-badge')).toBeInTheDocument();

    // Confirm Zwift Click shifting still works freely while workout ERG is paused
    fireEvent.click(screen.getByTestId('virtual-click-plus'));
    expect(controller.getState().gear.gearIndex).toBe(
      Math.min(24, gearBeforeAdvance + 1),
    );

    // Press Zwift Click Z again to resume ERG -> seamlessly snaps to Step 1 target (220W)
    fireEvent.click(screen.getByTestId('virtual-click-z'));
    const resumedState = controller.getState();
    expect(resumedState.mode).toBe('ERG');
    expect(resumedState.workoutState.ergPausedByShifter).toBe(false);
    expect(resumedState.targetWatts).toBe(220);
    expect(screen.queryByTestId('workout-erg-paused-badge')).not.toBeInTheDocument();
    expect(screen.getByTestId('erg-lock-watts')).toHaveTextContent('220');
  });

  it('6. records simulated ride telemetry, exports real .FIT (magic bytes + valid CRC-16) and .TCX (<TrainingCenterDatabase + Watts>) via ExportModal', async () => {
    vi.useFakeTimers();
    const createObjectURLSpy = vi
      .spyOn(URL, 'createObjectURL')
      .mockReturnValue('blob:veloshift-e2e');
    const revokeObjectURLSpy = vi
      .spyOn(URL, 'revokeObjectURL')
      .mockImplementation(() => {});

    const { controller } = mountRealApp();
    await switchToSimulatorAndWait(controller);

    // Start recording via TopBar button
    fireEvent.click(screen.getByRole('button', { name: /开始记录/ }));
    expect(controller.getState().isRecording).toBe(true);

    // Advance 6 seconds of live simulated ride telemetry
    await act(async () => {
      vi.advanceTimersByTime(6000);
    });

    const metrics = controller.getState().rideMetrics;
    expect(metrics.elapsedSec).toBe(6);
    expect(metrics.distanceMeters).toBeGreaterThan(0);
    expect(metrics.avgPowerWatts).toBeGreaterThan(0);

    // Spy on the REAL finishAndExport (no mock implementation!) to inspect exact returned ExportedRideFile
    const exportSpy = vi.spyOn(controller, 'finishAndExport');

    // Open Export Modal
    fireEvent.click(screen.getByRole('button', { name: '导出 .FIT/.TCX' }));
    expect(screen.getByTestId('export-modal')).toBeInTheDocument();

    // 1) Trigger .FIT export through UI button
    fireEvent.click(screen.getByTestId('export-fit-btn'));
    expect(exportSpy).toHaveBeenCalledWith('fit');
    const fitFile = exportSpy.mock.results[0]?.value as ExportedRideFile;
    expect(fitFile).toBeDefined();
    expect(fitFile.format).toBe('fit');
    expect(fitFile.filename).toMatch(/^veloshift-.*\.fit$/);
    expect(fitFile.sampleCount).toBe(6);
    expect(screen.getByTestId('export-success-msg')).toHaveTextContent(fitFile.filename);

    // Validate binary FIT 14-byte header, ".FIT" magic bytes, data length, header CRC-16, and file trailer CRC-16
    const fitBytes = fitFile.data;
    const fitView = new DataView(
      fitBytes.buffer,
      fitBytes.byteOffset,
      fitBytes.byteLength,
    );
    expect(fitBytes.byteLength).toBeGreaterThan(FIT_HEADER_SIZE + 2);
    expect(fitBytes[0]).toBe(FIT_HEADER_SIZE); // 14-byte header
    const magic = String.fromCharCode(
      fitBytes[8],
      fitBytes[9],
      fitBytes[10],
      fitBytes[11],
    );
    expect(magic).toBe('.FIT');

    const declaredDataSize = fitView.getUint32(4, true);
    expect(declaredDataSize).toBe(fitBytes.byteLength - FIT_HEADER_SIZE - 2);

    const storedHeaderCrc = fitView.getUint16(12, true);
    const computedHeaderCrc = computeFitCrc16(fitBytes, 0, 12);
    expect(storedHeaderCrc).toBe(computedHeaderCrc);

    const storedFileCrc = fitView.getUint16(fitBytes.byteLength - 2, true);
    const computedFileCrc = computeFitCrc16(fitBytes, 0, fitBytes.byteLength - 2);
    expect(storedFileCrc).toBe(computedFileCrc);
    // Whole-file FIT CRC-16 including header & trailing CRC evaluates to 0x0000
    expect(computeFitCrc16(fitBytes, 0, fitBytes.byteLength)).toBe(0);

    // 2) Trigger .TCX export through UI button
    fireEvent.click(screen.getByTestId('export-tcx-btn'));
    expect(exportSpy).toHaveBeenCalledWith('tcx');
    const tcxFile = exportSpy.mock.results[1]?.value as ExportedRideFile;
    expect(tcxFile).toBeDefined();
    expect(tcxFile.format).toBe('tcx');
    expect(tcxFile.filename).toMatch(/^veloshift-.*\.tcx$/);
    expect(tcxFile.sampleCount).toBe(6);

    const tcxXml = new TextDecoder().decode(tcxFile.data);
    expect(tcxXml).toContain('<TrainingCenterDatabase');
    expect(tcxXml).toContain('<Activity Sport="Biking">');
    expect(tcxXml).toContain('<Trackpoint>');
    expect(tcxXml).toMatch(/<(?:\w+:)?Watts>\d+<\/(?:\w+:)?Watts>/);
    expect(tcxXml).toMatch(/<(?:\w+:)?AvgWatts>\d+<\/(?:\w+:)?AvgWatts>/);
    expect(tcxXml).toContain('<HeartRateBpm>');
    expect(tcxXml).toContain('</TrainingCenterDatabase>');

    expect(createObjectURLSpy).toHaveBeenCalledTimes(2);
    await act(async () => {
      vi.advanceTimersByTime(150);
    });
    expect(revokeObjectURLSpy).toHaveBeenCalledTimes(2);
  });

  it('7. runs the Press to Bind Learn Wizard in SettingsModal end-to-end with a simulated button press and executes the learned binding', async () => {
    const { controller } = mountRealApp();
    await switchToSimulatorAndWait(controller);

    // Open SettingsModal -> Zwift Click & Learn tab
    fireEvent.click(screen.getByRole('button', { name: '设置与协议' }));
    fireEvent.click(screen.getByTestId('settings-tab-shifter'));

    // Click "Press to Bind" for GRADE_UP
    fireEvent.click(screen.getByTestId('learn-bind-GRADE_UP'));
    expect(controller.getState().learnTargetAction).toBe('GRADE_UP');
    const banner = screen.getByTestId('learn-listening-banner');
    expect(banner).toBeInTheDocument();
    expect(banner).toHaveTextContent('坡度增加');

    // Simulate pressing the physical "Y" button (0x0040) on Zwift Click
    act(() => {
      controller.triggerVirtualButton('0x0040', 'press');
    });

    // Learn Mode completes: banner disappears, preset switches to 'custom', binding updated in state & table
    expect(controller.getState().learnTargetAction).toBeNull();
    expect(screen.queryByTestId('learn-listening-banner')).not.toBeInTheDocument();
    expect(controller.getState().shifterPreset).toBe('custom');
    expect(
      (screen.getByTestId('shifter-preset-select') as HTMLSelectElement).value,
    ).toBe('custom');

    const learnedBinding = controller
      .getState()
      .shifterBindings.find(
        (b) => b.rawBitmaskOrKey.toLowerCase() === '0x0040' && b.gesture === 'press',
      );
    expect(learnedBinding).toBeDefined();
    expect(learnedBinding?.action).toBe('GRADE_UP');

    // Close SettingsModal and click virtual Y button on-screen -> verifies learned GRADE_UP action executes!
    fireEvent.click(within(screen.getByTestId('settings-modal')).getByLabelText('关闭'));
    const yPadButton = screen.getByTestId('virtual-click-y');
    expect(yPadButton).toHaveTextContent('坡度增加');

    expect(controller.getState().gradePct).toBe(0);
    fireEvent.click(yPadButton);
    expect(controller.getState().gradePct).toBe(0.5);
    expect(screen.getByTestId('hero-mode-card')).toHaveTextContent('+0.5%');

    // Verify ZVS SimulationParam packet for +0.50% grade was actually encoded and transmitted
    const simPackets = controller
      .getState()
      .rawPackets.filter(
        (p) =>
          p.device === 'trainer' &&
          p.direction === 'tx' &&
          p.decoded?.includes('grade=+0.50%'),
      );
    expect(simPackets.length).toBeGreaterThan(0);
  });
});
