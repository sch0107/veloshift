import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import type {
  AppState,
  ITrainerController,
  Language,
  WorkoutDefinition,
} from '../types';
import { t, type TranslationKey } from '../i18n';
import {
  formatDuration,
  getPowerZone,
  getPowerZoneByPct,
} from './utils';

export interface TelemetryChartProps {
  state: AppState;
  lang: Language;
  controller: ITrainerController;
  builtinWorkouts: WorkoutDefinition[];
}

const CHART_W = 640;
const CHART_H = 186;
const PAD_L = 40;
const PAD_R = 14;
const PAD_T = 14;
const PAD_B = 22;
const PLOT_W = CHART_W - PAD_L - PAD_R;
const PLOT_H = CHART_H - PAD_T - PAD_B;

const WORKOUT_W = 640;
const WORKOUT_H = 144;
const WPAD_L = 34;
const WPAD_R = 10;
const WPAD_T = 14;
const WPAD_B = 20;
const WPLOT_W = WORKOUT_W - WPAD_L - WPAD_R;
const WPLOT_H = WORKOUT_H - WPAD_T - WPAD_B;

function readFileText(file: File): Promise<string> {
  if (typeof file.text === 'function') {
    return file.text();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('Read failed'));
    reader.readAsText(file);
  });
}

export function TelemetryChart({
  state,
  lang,
  controller,
  builtinWorkouts,
}: TelemetryChartProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [importFeedback, setImportFeedback] = useState<{
    kind: 'success' | 'error';
    message: string;
  } | null>(null);

  const { telemetryHistory, telemetry, riderConfig, workoutState, mode } = state;
  const ftp = Math.max(50, riderConfig.ftpWatts);
  const currentZone = getPowerZone(telemetry.power3sWatts, ftp);

  // Rolling live telemetry window (up to 180 samples)
  const samples = telemetryHistory.slice(-180);
  const maxObservedPower = samples.reduce(
    (acc, s) => Math.max(acc, s.powerWatts, s.trainerTargetWatts ?? 0),
    mode === 'ERG' ? state.targetWatts : 0,
  );
  const yMaxPower = Math.max(
    300,
    Math.ceil(Math.max(ftp * 1.4, maxObservedPower * 1.15) / 50) * 50,
  );

  const xForIdx = (idx: number, total: number) => {
    if (total <= 1) return PAD_L + PLOT_W;
    return PAD_L + (idx / (total - 1)) * PLOT_W;
  };

  const yForPower = (watts: number) => {
    const clamped = Math.max(0, Math.min(yMaxPower, watts));
    return PAD_T + PLOT_H - (clamped / yMaxPower) * PLOT_H;
  };

  const yForCadence = (rpm: number) => {
    const clamped = Math.max(0, Math.min(140, rpm));
    return PAD_T + PLOT_H - (clamped / 140) * PLOT_H;
  };

  const yForHr = (bpm: number) => {
    const clamped = Math.max(50, Math.min(210, bpm));
    return PAD_T + PLOT_H - ((clamped - 50) / 160) * PLOT_H;
  };

  const powerPoints = samples.map(
    (s, i) => `${xForIdx(i, samples.length).toFixed(1)},${yForPower(s.powerWatts).toFixed(1)}`,
  );
  const powerLinePath =
    powerPoints.length > 1 ? `M ${powerPoints.join(' L ')}` : '';
  const powerAreaPath =
    samples.length > 1
      ? `${powerLinePath} L ${xForIdx(samples.length - 1, samples.length).toFixed(1)},${(PAD_T + PLOT_H).toFixed(1)} L ${xForIdx(0, samples.length).toFixed(1)},${(PAD_T + PLOT_H).toFixed(1)} Z`
      : '';

  const cadencePath =
    samples.length > 1
      ? `M ${samples
          .map(
            (s, i) =>
              `${xForIdx(i, samples.length).toFixed(1)},${yForCadence(s.cadenceRpm).toFixed(1)}`,
          )
          .join(' L ')}`
      : '';

  // Build piecewise HR path so nulls create clean breaks
  const hrPathParts: string[] = [];
  let hrDrawing = false;
  samples.forEach((s, i) => {
    if (s.heartRateBpm !== null && s.heartRateBpm > 0) {
      const cmd = hrDrawing ? 'L' : 'M';
      hrPathParts.push(
        `${cmd} ${xForIdx(i, samples.length).toFixed(1)},${yForHr(s.heartRateBpm).toFixed(1)}`,
      );
      hrDrawing = true;
    } else {
      hrDrawing = false;
    }
  });
  const hrPath = hrPathParts.join(' ');

  // Build target power path (either from sample targets or current ERG setpoint line)
  const targetParts: string[] = [];
  let targetDrawing = false;
  samples.forEach((s, i) => {
    if (typeof s.trainerTargetWatts === 'number' && s.trainerTargetWatts > 0) {
      const cmd = targetDrawing ? 'L' : 'M';
      targetParts.push(
        `${cmd} ${xForIdx(i, samples.length).toFixed(1)},${yForPower(s.trainerTargetWatts).toFixed(1)}`,
      );
      targetDrawing = true;
    } else {
      targetDrawing = false;
    }
  });
  const targetPath =
    targetParts.length > 1
      ? targetParts.join(' ')
      : mode === 'ERG' && state.targetWatts > 0
        ? `M ${PAD_L},${yForPower(state.targetWatts).toFixed(1)} L ${PAD_L + PLOT_W},${yForPower(state.targetWatts).toFixed(1)}`
        : '';

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((frac) => ({
    val: Math.round(yMaxPower * frac),
    y: PAD_T + PLOT_H - frac * PLOT_H,
  }));

  // Workout studio calculations
  const activeWorkout = workoutState.workout;
  const workoutOptions: WorkoutDefinition[] = [...builtinWorkouts];
  if (
    activeWorkout &&
    !workoutOptions.some((w) => w.id === activeWorkout.id)
  ) {
    workoutOptions.unshift(activeWorkout);
  }

  const currentStep =
    activeWorkout &&
    workoutState.currentStepIndex >= 0 &&
    workoutState.currentStepIndex < activeWorkout.steps.length
      ? activeWorkout.steps[workoutState.currentStepIndex]
      : null;

  const nextStep =
    activeWorkout &&
    workoutState.currentStepIndex + 1 < activeWorkout.steps.length
      ? activeWorkout.steps[workoutState.currentStepIndex + 1]
      : null;

  const stepRemainingSec = currentStep
    ? Math.max(0, currentStep.durationSec - workoutState.stepElapsedSec)
    : 0;
  const totalRemainingSec = activeWorkout
    ? Math.max(0, activeWorkout.totalDurationSec - workoutState.totalElapsedSec)
    : 0;

  const maxStepPct = activeWorkout
    ? Math.max(
        130,
        ...activeWorkout.steps.map((s) =>
          Math.max(s.startFtpPct, s.endFtpPct),
        ),
      )
    : 130;

  const handleImportFile = async (file: File | undefined | null) => {
    if (!file) return;
    try {
      const content = await readFileText(file);
      const loaded = controller.importWorkoutFile(file.name, content);
      setImportFeedback({
        kind: 'success',
        message: t(lang, 'workout.importSuccess', { name: loaded.name }),
      });
    } catch (err) {
      const detail = err instanceof Error ? `: ${err.message}` : '';
      setImportFeedback({
        kind: 'error',
        message: `${t(lang, 'workout.importError')}${detail}`,
      });
    }
  };

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    void handleImportFile(file);
    e.target.value = '';
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer?.files?.[0];
    void handleImportFile(file);
  };

  return (
    <div className="vs-studio-stack">
      {/* Live Rolling Telemetry Chart */}
      <section className="vs-card" aria-label={lang === 'zh-CN' ? '实时遥测曲线' : 'Live Rolling Telemetry'}>
        <div className="vs-chart-header">
          <h2 className="vs-section-title">
            <span>
              {lang === 'zh-CN'
                ? '实时遥测趋势（近 180 秒）'
                : 'Live Telemetry Trend (180s)'}
            </span>
          </h2>
          <div className="vs-legend tabular-nums">
            <span className="vs-legend-item">
              <span
                className="vs-legend-swatch"
                style={{ backgroundColor: currentZone.color }}
              />
              {t(lang, 'metric.power')} {Math.round(telemetry.powerWatts)}W
            </span>
            <span className="vs-legend-item">
              <span
                className="vs-legend-swatch"
                style={{ backgroundColor: '#f59e0b' }}
              />
              {t(lang, 'metric.targetPower')}{' '}
              {mode === 'ERG' ? `${Math.round(state.targetWatts)}W` : '--'}
            </span>
            <span className="vs-legend-item">
              <span
                className="vs-legend-swatch"
                style={{ backgroundColor: '#22d3ee' }}
              />
              {t(lang, 'metric.cadence')} {Math.round(telemetry.cadenceRpm)}
            </span>
            <span className="vs-legend-item">
              <span
                className="vs-legend-swatch"
                style={{ backgroundColor: '#fb7185' }}
              />
              {t(lang, 'metric.heartRate')}{' '}
              {telemetry.heartRateBpm !== null
                ? Math.round(telemetry.heartRateBpm)
                : '--'}
            </span>
          </div>
        </div>

        <div className="vs-svg-frame">
          <svg
            className="vs-svg-chart"
            viewBox={`0 0 ${CHART_W} ${CHART_H}`}
            role="img"
            aria-label={
              lang === 'zh-CN'
                ? '功率、目标功率、踏频与心率实时曲线图'
                : 'Live power, target power, cadence and heart rate chart'
            }
            data-testid="live-telemetry-svg"
          >
            <defs>
              <linearGradient id="vsPowerAreaGrad" x1="0" y1="0" x2="0" y2="1">
                <stop
                  offset="0%"
                  stopColor={currentZone.color}
                  stopOpacity="0.38"
                />
                <stop
                  offset="100%"
                  stopColor={currentZone.color}
                  stopOpacity="0.02"
                />
              </linearGradient>
            </defs>

            {/* Y-Axis Gridlines */}
            {yTicks.map((tick) => (
              <g key={tick.val}>
                <line
                  x1={PAD_L}
                  y1={tick.y}
                  x2={PAD_L + PLOT_W}
                  y2={tick.y}
                  stroke="rgba(148, 163, 184, 0.14)"
                  strokeDasharray={tick.val === 0 ? undefined : '3 4'}
                />
                <text
                  x={PAD_L - 6}
                  y={tick.y + 3.5}
                  textAnchor="end"
                  fill="#64748b"
                  fontSize="10"
                  fontFamily="var(--font-mono)"
                >
                  {tick.val}
                </text>
              </g>
            ))}

            {/* Power Filled Area + Line */}
            {powerAreaPath && (
              <path d={powerAreaPath} fill="url(#vsPowerAreaGrad)" />
            )}
            {powerLinePath && (
              <path
                d={powerLinePath}
                fill="none"
                stroke={currentZone.color}
                strokeWidth="2.2"
                strokeLinejoin="round"
              />
            )}

            {/* Target Power Dashed Amber Line */}
            {targetPath && (
              <path
                d={targetPath}
                fill="none"
                stroke="#f59e0b"
                strokeWidth="2"
                strokeDasharray="6 4"
              />
            )}

            {/* Cadence Cyan Line */}
            {cadencePath && (
              <path
                d={cadencePath}
                fill="none"
                stroke="#22d3ee"
                strokeWidth="1.6"
                strokeOpacity="0.85"
              />
            )}

            {/* Heart Rate Rose Line */}
            {hrPath && (
              <path
                d={hrPath}
                fill="none"
                stroke="#fb7185"
                strokeWidth="1.7"
                strokeOpacity="0.9"
              />
            )}

            {samples.length < 2 && (
              <text
                x={CHART_W / 2}
                y={CHART_H / 2}
                textAnchor="middle"
                fill="#64748b"
                fontSize="12"
              >
                {lang === 'zh-CN'
                  ? '等待遥测数据… 连接骑行台或开启模拟器演示'
                  : 'Waiting for telemetry… Connect trainer or switch to Simulator Demo'}
              </text>
            )}
          </svg>
        </div>
      </section>

      {/* Workout Studio & Interval Profile */}
      <section
        className={`vs-card vs-dropzone ${isDragging ? 'dragging' : ''}`}
        aria-label={t(lang, 'workout.title')}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        data-testid="workout-studio"
      >
        <div className="vs-chart-header">
          <h2 className="vs-section-title">
            <span>{t(lang, 'workout.title')}</span>
            {activeWorkout && (
              <span className="vs-micro-badge">
                {t(lang, `workout.status.${workoutState.status}` as TranslationKey)}
              </span>
            )}
          </h2>
          {workoutState.ergPausedByShifter && (
            <span className="vs-micro-badge amber" data-testid="workout-erg-paused-badge">
              {lang === 'zh-CN'
                ? 'Zwift Click 暂停 ERG · 自由换挡'
                : 'ERG Paused by Zwift Click — Free Shifting'}
            </span>
          )}
        </div>

        <div className="vs-workout-toolbar">
          <select
            className="vs-select vs-workout-select"
            aria-label={t(lang, 'workout.library')}
            value={activeWorkout?.id ?? ''}
            onChange={(e) => {
              const found = workoutOptions.find((w) => w.id === e.target.value);
              if (found) {
                controller.loadWorkout(found);
                setImportFeedback(null);
              }
            }}
            data-testid="workout-selector"
          >
            <option value="">
              {lang === 'zh-CN'
                ? '— 选择内置 ERG 课表 —'
                : '— Select a Built-in Workout —'}
            </option>
            {workoutOptions.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name} ({Math.round(w.totalDurationSec / 60)} min)
              </option>
            ))}
          </select>

          <input
            ref={fileInputRef}
            type="file"
            accept=".zwo,.mrc,.erg,.json"
            style={{ display: 'none' }}
            onChange={handleFileInputChange}
            data-testid="workout-file-input"
          />
          <button
            type="button"
            className="vs-btn vs-btn-sm"
            onClick={() => fileInputRef.current?.click()}
          >
            {t(lang, 'workout.import')}
          </button>
        </div>

        {importFeedback && (
          <div
            className={`vs-alert ${
              importFeedback.kind === 'success'
                ? 'vs-alert-cyan'
                : 'vs-alert-amber'
            }`}
            style={{ marginBottom: 10, padding: '8px 12px' }}
            role="status"
          >
            <span style={{ fontSize: '0.8rem', fontWeight: 700 }}>
              {importFeedback.message}
            </span>
          </div>
        )}

        {/* Color-Coded SVG Workout Profile */}
        <div className="vs-svg-frame">
          {activeWorkout && activeWorkout.steps.length > 0 ? (
            <svg
              className="vs-svg-chart"
              viewBox={`0 0 ${WORKOUT_W} ${WORKOUT_H}`}
              role="img"
              aria-label={activeWorkout.name}
              data-testid="workout-profile-svg"
            >
              <defs>
                <pattern
                  id="vsFreeridePattern"
                  width="8"
                  height="8"
                  patternUnits="userSpaceOnUse"
                  patternTransform="rotate(45)"
                >
                  <rect width="8" height="8" fill="rgba(56, 189, 248, 0.14)" />
                  <line
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="8"
                    stroke="rgba(56, 189, 248, 0.65)"
                    strokeWidth="2.5"
                  />
                </pattern>
              </defs>

              {/* 100% FTP reference line */}
              {(() => {
                const yFtp =
                  WPAD_T + WPLOT_H - (100 / maxStepPct) * WPLOT_H;
                return (
                  <g>
                    <line
                      x1={WPAD_L}
                      y1={yFtp}
                      x2={WPAD_L + WPLOT_W}
                      y2={yFtp}
                      stroke="rgba(245, 158, 11, 0.45)"
                      strokeDasharray="4 4"
                    />
                    <text
                      x={WPAD_L - 4}
                      y={yFtp + 3}
                      textAnchor="end"
                      fill="#f59e0b"
                      fontSize="9"
                      fontFamily="var(--font-mono)"
                    >
                      FTP
                    </text>
                  </g>
                );
              })()}

              {/* Workout Step Bars */}
              {(() => {
                const totalDur = Math.max(1, activeWorkout.totalDurationSec);
                let cursorSec = 0;
                return activeWorkout.steps.map((step, idx) => {
                  const x1 = WPAD_L + (cursorSec / totalDur) * WPLOT_W;
                  cursorSec += step.durationSec;
                  const x2 = WPAD_L + (cursorSec / totalDur) * WPLOT_W;
                  const isFreeRide = Boolean(
                    step.forceFreeRide || step.type === 'freeride',
                  );

                  const startPct = isFreeRide
                    ? 65
                    : Math.min(maxStepPct, (step.startFtpPct * workoutState.biasPct) / 100);
                  const endPct = isFreeRide
                    ? 65
                    : Math.min(maxStepPct, (step.endFtpPct * workoutState.biasPct) / 100);

                  const yStart =
                    WPAD_T + WPLOT_H - (startPct / maxStepPct) * WPLOT_H;
                  const yEnd =
                    WPAD_T + WPLOT_H - (endPct / maxStepPct) * WPLOT_H;
                  const yBottom = WPAD_T + WPLOT_H;

                  const avgPct = (startPct + endPct) / 2;
                  const zone = getPowerZoneByPct(avgPct);
                  const isCurrent =
                    workoutState.status !== 'idle' &&
                    idx === workoutState.currentStepIndex;

                  const points = `${x1.toFixed(1)},${yBottom} ${x1.toFixed(1)},${yStart.toFixed(1)} ${x2.toFixed(1)},${yEnd.toFixed(1)} ${x2.toFixed(1)},${yBottom}`;

                  return (
                    <polygon
                      key={step.id}
                      points={points}
                      fill={
                        isFreeRide ? 'url(#vsFreeridePattern)' : zone.color
                      }
                      fillOpacity={isFreeRide ? 0.95 : isCurrent ? 0.95 : 0.65}
                      stroke={
                        isFreeRide
                          ? '#38bdf8'
                          : isCurrent
                            ? '#ffffff'
                            : '#090d14'
                      }
                      strokeWidth={isCurrent ? 1.8 : 1}
                      strokeDasharray={isFreeRide ? '4 2' : undefined}
                      data-freeride={isFreeRide ? 'true' : 'false'}
                    >
                      <title>
                        {`${step.name} (${formatDuration(step.durationSec)}) — ${
                          isFreeRide
                            ? lang === 'zh-CN'
                              ? '自由骑行 (Zwift Click)'
                              : 'Free Ride (Zwift Click)'
                            : `${Math.round(avgPct)}% FTP`
                        }`}
                      </title>
                    </polygon>
                  );
                });
              })()}

              {/* Live Progress Playhead */}
              {activeWorkout.totalDurationSec > 0 && (
                <line
                  x1={
                    WPAD_L +
                    Math.min(
                      1,
                      workoutState.totalElapsedSec /
                        activeWorkout.totalDurationSec,
                    ) *
                      WPLOT_W
                  }
                  y1={WPAD_T - 4}
                  x2={
                    WPAD_L +
                    Math.min(
                      1,
                      workoutState.totalElapsedSec /
                        activeWorkout.totalDurationSec,
                    ) *
                      WPLOT_W
                  }
                  y2={WPAD_T + WPLOT_H + 4}
                  stroke="#f8fafc"
                  strokeWidth="2"
                  data-testid="workout-playhead"
                />
              )}
            </svg>
          ) : (
            <div
              style={{
                padding: '28px 14px',
                textAlign: 'center',
                color: 'var(--text-muted)',
                fontSize: '0.84rem',
              }}
            >
              {t(lang, 'workout.noWorkout')}
            </div>
          )}
        </div>

        {/* Active Step Countdown & Transport Controls */}
        {activeWorkout && (
          <>
            <div className="vs-workout-meta-bar">
              <div className="vs-workout-stat">
                <div className="vs-workout-stat-label">
                  {t(lang, 'workout.currentStep')}
                </div>
                <div className="vs-workout-stat-val">
                  {currentStep ? (
                    <>
                      {currentStep.name}{' '}
                      <span className="vs-micro-badge">
                        {t(
                          lang,
                          `workout.stepType.${currentStep.type}` as TranslationKey,
                        )}
                      </span>
                    </>
                  ) : (
                    t(lang, 'workout.completed')
                  )}
                </div>
              </div>

              <div className="vs-workout-stat">
                <div className="vs-workout-stat-label">
                  {t(lang, 'workout.stepRemaining')} /{' '}
                  {t(lang, 'workout.totalRemaining')}
                </div>
                <div className="vs-workout-stat-val tabular-nums">
                  {formatDuration(stepRemainingSec)} /{' '}
                  {formatDuration(totalRemainingSec)}
                </div>
              </div>

              <div className="vs-workout-stat">
                <div className="vs-workout-stat-label">
                  {t(lang, 'workout.nextUp')}
                </div>
                <div className="vs-workout-stat-val">
                  {nextStep
                    ? `${nextStep.name} (${
                        nextStep.forceFreeRide
                          ? t(lang, 'workout.stepType.freeride')
                          : `${Math.round(nextStep.startFtpPct)}%`
                      })`
                    : '—'}
                </div>
              </div>
            </div>

            <div className="vs-workout-controls">
              <div className="vs-btn-group">
                {workoutState.status === 'running' ? (
                  <button
                    type="button"
                    className="vs-btn vs-btn-amber vs-btn-sm"
                    onClick={() => controller.pauseWorkout()}
                    data-testid="workout-pause-btn"
                  >
                    {t(lang, 'workout.pause')}
                  </button>
                ) : workoutState.status === 'paused' ? (
                  <button
                    type="button"
                    className="vs-btn vs-btn-emerald vs-btn-sm"
                    onClick={() => controller.resumeWorkout()}
                    data-testid="workout-resume-btn"
                  >
                    {t(lang, 'workout.resume')}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="vs-btn vs-btn-primary vs-btn-sm"
                    onClick={() => controller.startWorkout()}
                    data-testid="workout-start-btn"
                  >
                    {t(lang, 'workout.start')}
                  </button>
                )}

                <button
                  type="button"
                  className="vs-btn vs-btn-sm"
                  onClick={() => controller.stopWorkout()}
                  disabled={workoutState.status === 'idle'}
                >
                  {t(lang, 'workout.stop')}
                </button>
                <button
                  type="button"
                  className="vs-btn vs-btn-sm"
                  onClick={() => controller.prevWorkoutStep()}
                  disabled={
                    workoutState.status === 'idle' ||
                    workoutState.currentStepIndex <= 0
                  }
                >
                  {t(lang, 'workout.prevStep')}
                </button>
                <button
                  type="button"
                  className="vs-btn vs-btn-sm"
                  onClick={() => controller.nextWorkoutStep()}
                  disabled={
                    workoutState.status === 'idle' ||
                    workoutState.currentStepIndex >=
                      activeWorkout.steps.length - 1
                  }
                >
                  {t(lang, 'workout.nextStep')}
                </button>
              </div>

              <div className="vs-bias-pill" aria-label={t(lang, 'workout.bias')}>
                <button
                  type="button"
                  className="vs-btn vs-btn-sm"
                  onClick={() => controller.adjustWorkoutBias(-5)}
                  aria-label={`${t(lang, 'workout.bias')} -5%`}
                >
                  −5%
                </button>
                <span className="vs-bias-val tabular-nums" data-testid="workout-bias-value">
                  {workoutState.biasPct}%
                </span>
                <button
                  type="button"
                  className="vs-btn vs-btn-sm"
                  onClick={() => controller.adjustWorkoutBias(5)}
                  aria-label={`${t(lang, 'workout.bias')} +5%`}
                >
                  +5%
                </button>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
