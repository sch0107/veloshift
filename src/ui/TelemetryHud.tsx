import type { AppState, Language } from '../types';
import { t, type TranslationKey } from '../i18n';
import {
  COGGAN_ZONES,
  formatDistanceKm,
  formatDuration,
  getEngineBadgeText,
  getPowerZone,
} from './utils';

export interface TelemetryHudProps {
  state: AppState;
  lang: Language;
  onSwitchToRightOnly: () => void;
  onToggleErg: () => void;
  onSelectGear: (gearIndex: number) => void;
}

export function TelemetryHud({
  state,
  lang,
  onSwitchToRightOnly,
  onToggleErg,
  onSelectGear,
}: TelemetryHudProps) {
  const { telemetry, gear, mode, riderConfig, rideMetrics, workoutState } = state;
  const powerZone = getPowerZone(telemetry.power3sWatts, riderConfig.ftpWatts);
  const engineBadge = getEngineBadgeText(state.activeShiftEngine, mode);
  const activeTargetWatts = mode === 'ERG' ? state.targetWatts : null;

  const powerDelta =
    activeTargetWatts !== null
      ? Math.round(telemetry.power3sWatts - activeTargetWatts)
      : null;

  const modeBadgeClass =
    mode === 'ERG'
      ? 'erg'
      : mode === 'VIRTUAL_SHIFT'
        ? 'shift'
        : mode === 'SIM_GRADE'
          ? 'sim'
          : 'resistance';

  const modeBadgeKey: TranslationKey =
    mode === 'ERG'
      ? 'mode.ergActiveBadge'
      : mode === 'VIRTUAL_SHIFT'
        ? 'mode.virtualShiftBadge'
        : mode === 'SIM_GRADE'
          ? 'mode.simGradeBadge'
          : 'mode.resistanceBadge';

  const gearIndices = Array.from({ length: Math.max(1, gear.maxGear) }, (_, i) => i + 1);

  const toothNotation =
    gear.virtualChainring && gear.virtualCog
      ? `${gear.virtualChainring}×${gear.virtualCog}`
      : gear.label;

  const lastEvent = state.lastShifterEvent;
  const lastActionKey = lastEvent
    ? (`action.${lastEvent.action}` as TranslationKey)
    : null;

  return (
    <section className="vs-hud" aria-label={t(lang, 'nav.cockpit')}>
      {/* High-Visibility Safety & Shifter Alerts */}
      {(state.lockoutWarning ||
        state.spiralGuardActive ||
        workoutState.ergPausedByShifter ||
        lastEvent) && (
        <div className="vs-alerts-stack">
          {state.lockoutWarning && (
            <div
              className="vs-alert vs-alert-amber"
              role="alert"
              data-testid="lockout-warning-banner"
            >
              <div className="vs-alert-content">
                <div className="vs-alert-title">
                  <span aria-hidden="true">⚠</span>
                  <span>{t(lang, 'shifter.lockoutTitle')}</span>
                </div>
                <div className="vs-alert-body">
                  {state.lockoutWarning} — {t(lang, 'shifter.lockoutBody')}
                </div>
              </div>
              <button
                type="button"
                className="vs-btn vs-btn-amber vs-btn-sm"
                onClick={onSwitchToRightOnly}
              >
                {lang === 'zh-CN'
                  ? '切换到仅右手柄模式'
                  : 'Switch to Right-Side-Only Mode'}
              </button>
            </div>
          )}

          {state.spiralGuardActive && (
            <div
              className="vs-alert vs-alert-cyan"
              role="status"
              data-testid="spiral-guard-banner"
            >
              <div className="vs-alert-content">
                <div className="vs-alert-title">
                  <span aria-hidden="true">🛡</span>
                  <span>{t(lang, 'alert.spiralGuardTitle')}</span>
                </div>
                <div className="vs-alert-body">
                  {t(lang, 'alert.spiralGuardBody')}
                </div>
              </div>
            </div>
          )}

          {workoutState.ergPausedByShifter && (
            <div
              className="vs-alert vs-alert-amber"
              role="status"
              data-testid="erg-paused-banner"
            >
              <div className="vs-alert-content">
                <div className="vs-alert-title">
                  <span>
                    {lang === 'zh-CN'
                      ? 'Zwift Click 已暂停课表 ERG — 当前为自由换挡'
                      : 'ERG Paused by Zwift Click — Free Shifting'}
                  </span>
                </div>
                <div className="vs-alert-body">
                  {t(lang, 'alert.ergPausedByShifter')}
                </div>
              </div>
              <button
                type="button"
                className="vs-btn vs-btn-primary vs-btn-sm"
                onClick={onToggleErg}
              >
                {t(lang, 'mode.toggleShiftToErg')}
              </button>
            </div>
          )}

          {lastEvent && lastActionKey && (
            <div
              className="vs-shifter-toast"
              key={`${lastEvent.timestampMs}-${lastEvent.buttonKey}`}
              data-testid="last-shifter-event"
            >
              <strong>{t(lang, 'controls.lastEvent')}:</strong>
              <span className="vs-mono">{lastEvent.buttonLabel}</span>
              <span>→</span>
              <span>{t(lang, lastActionKey)}</span>
              {lastEvent.gesture !== 'press' && (
                <span className="vs-micro-badge amber">
                  {t(lang, `shifter.gesture.${lastEvent.gesture}`)}
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Hero Metrics Grid */}
      <div className="vs-hero-grid">
        {/* Hero Card 1: Power & Coggan Zone */}
        <div
          className="vs-card vs-hero-card vs-power-card"
          style={{
            borderLeftColor: powerZone.color,
            boxShadow: `0 8px 28px rgba(0, 0, 0, 0.36), inset 0 0 36px ${powerZone.bg}`,
          }}
          data-testid="hero-power-card"
        >
          <div className="vs-hero-header">
            <span className="vs-metric-label">{t(lang, 'metric.power3s')}</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span
                className="vs-zone-pill tabular-nums"
                style={{
                  color: powerZone.color,
                  background: powerZone.bg,
                  borderColor: powerZone.border,
                }}
                data-testid="power-zone-pill"
              >
                {powerZone.code}{' '}
                {lang === 'zh-CN' ? powerZone.nameZh : powerZone.nameEn}
              </span>
              <span className="vs-micro-badge tabular-nums">
                {powerZone.pctFtp}% FTP
              </span>
            </div>
          </div>

          <div className="vs-hero-value-row">
            <div>
              <span
                className="vs-hero-number tabular-nums"
                style={{ color: powerZone.color }}
                data-testid="power-3s-value"
              >
                {Math.round(telemetry.power3sWatts)}
              </span>
              <span className="vs-hero-unit">{t(lang, 'metric.wattsUnit')}</span>
            </div>

            <div className="vs-hero-side-stats">
              <div className="vs-gear-sub tabular-nums">
                <span>{t(lang, 'metric.power')}</span>
                <strong style={{ color: 'var(--text-primary)' }}>
                  {Math.round(telemetry.powerWatts)} {t(lang, 'metric.wattsUnit')}
                </strong>
              </div>
              {activeTargetWatts !== null && (
                <div className="vs-target-pill tabular-nums" data-testid="erg-target-badge">
                  <span>{t(lang, 'metric.targetPower')}</span>
                  <span>{Math.round(activeTargetWatts)} W</span>
                  {powerDelta !== null && (
                    <span style={{ opacity: 0.85 }}>
                      ({powerDelta >= 0 ? `+${powerDelta}` : powerDelta}W)
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="vs-zone-bar" aria-hidden="true">
            {COGGAN_ZONES.map((z) => (
              <div
                key={z.code}
                className={`vs-zone-seg ${z.zone <= powerZone.zone ? 'active' : ''}`}
                style={{ backgroundColor: z.color }}
              />
            ))}
          </div>
        </div>

        {/* Hero Card 2: Virtual Gear / ERG Lock / Mode Card */}
        <div className="vs-card vs-hero-card" data-testid="hero-mode-card">
          <div className="vs-hero-header">
            <span className={`vs-mode-badge ${modeBadgeClass}`} data-testid="active-mode-badge">
              {t(lang, modeBadgeKey)}
            </span>
            <span className="vs-micro-badge">{engineBadge}</span>
          </div>

          {mode === 'ERG' ? (
            <>
              <div className="vs-hero-value-row">
                <div>
                  <span
                    className="vs-hero-number tabular-nums"
                    style={{ color: 'var(--accent-amber)' }}
                    data-testid="erg-lock-watts"
                  >
                    {Math.round(activeTargetWatts ?? state.targetWatts)}
                  </span>
                  <span className="vs-hero-unit">W</span>
                </div>
                <div className="vs-hero-side-stats tabular-nums">
                  <span className="vs-micro-badge amber">
                    {Math.round(
                      ((activeTargetWatts ?? state.targetWatts) /
                        Math.max(1, riderConfig.ftpWatts)) *
                        100,
                    )}
                    % FTP
                  </span>
                  <span className="vs-gear-sub">
                    {t(lang, 'metric.gear')} G {gear.gearIndex} / {gear.maxGear}
                  </span>
                </div>
              </div>
              <div className="vs-gear-sub">
                <span>
                  {riderConfig.bumplessGearMatch
                    ? t(lang, 'alert.bumplessEnabled')
                    : t(lang, 'controls.targetWatts')}
                </span>
              </div>
            </>
          ) : mode === 'VIRTUAL_SHIFT' ? (
            <>
              <div className="vs-hero-value-row">
                <div>
                  <span
                    className="vs-hero-number tabular-nums"
                    data-testid="virtual-gear-value"
                  >
                    G {gear.gearIndex}
                  </span>
                  <span className="vs-hero-unit tabular-nums">/ {gear.maxGear}</span>
                </div>
                <div className="vs-hero-side-stats tabular-nums">
                  <span style={{ fontWeight: 800, color: 'var(--accent-cyan)' }}>
                    {toothNotation}
                  </span>
                  <span className="vs-gear-sub">
                    {t(lang, 'metric.ratio')} {gear.ratio.toFixed(2)} ·{' '}
                    {t(lang, 'metric.grade')}{' '}
                    {state.gradePct >= 0
                      ? `+${state.gradePct.toFixed(1)}%`
                      : `${state.gradePct.toFixed(1)}%`}
                  </span>
                </div>
              </div>

              <div
                className="vs-gear-strip"
                role="group"
                aria-label={t(lang, 'metric.gear')}
              >
                {gearIndices.map((idx) => {
                  const pctHeight = 32 + Math.round((idx / gear.maxGear) * 68);
                  const isActive = idx === gear.gearIndex;
                  const isFilled = idx < gear.gearIndex;
                  return (
                    <button
                      key={idx}
                      type="button"
                      className={`vs-gear-bar ${isActive ? 'active' : isFilled ? 'filled' : ''}`}
                      style={{ height: `${pctHeight}%` }}
                      aria-label={`G${idx}`}
                      title={`G ${idx} / ${gear.maxGear}`}
                      onClick={() => onSelectGear(idx)}
                    />
                  );
                })}
              </div>
            </>
          ) : mode === 'SIM_GRADE' ? (
            <>
              <div className="vs-hero-value-row">
                <div>
                  <span
                    className="vs-hero-number tabular-nums"
                    style={{ color: 'var(--accent-emerald)' }}
                  >
                    {state.gradePct >= 0
                      ? `+${state.gradePct.toFixed(1)}`
                      : state.gradePct.toFixed(1)}
                  </span>
                  <span className="vs-hero-unit">%</span>
                </div>
                <div className="vs-hero-side-stats tabular-nums">
                  <span className="vs-gear-sub">
                    {t(lang, 'metric.gear')} G {gear.gearIndex}/{gear.maxGear} (
                    {gear.ratio.toFixed(2)})
                  </span>
                </div>
              </div>
              <div className="vs-gear-sub">{t(lang, 'controls.gradeSlope')}</div>
            </>
          ) : (
            <>
              <div className="vs-hero-value-row">
                <div>
                  <span
                    className="vs-hero-number tabular-nums"
                    style={{ color: 'var(--accent-magenta)' }}
                  >
                    {Math.round(state.resistancePct)}
                  </span>
                  <span className="vs-hero-unit">%</span>
                </div>
                <div className="vs-hero-side-stats">
                  <span className="vs-gear-sub">
                    {t(lang, 'controls.resistanceLevel')}
                  </span>
                </div>
              </div>
              <div className="vs-zone-bar" aria-hidden="true">
                {Array.from({ length: 10 }, (_, idx) => (
                  <div
                    key={idx}
                    className={`vs-zone-seg ${(idx + 1) * 10 <= state.resistancePct ? 'active' : ''}`}
                    style={{ backgroundColor: 'var(--accent-magenta)' }}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Secondary Telemetry Strip */}
      <div className="vs-secondary-grid">
        <div
          className={`vs-metric-tile ${
            mode === 'ERG' &&
            telemetry.cadenceRpm > 0 &&
            telemetry.cadenceRpm < 50
              ? 'warn'
              : ''
          }`}
        >
          <span className="vs-metric-label">{t(lang, 'metric.cadence')}</span>
          <div className="vs-tile-value tabular-nums" style={{ color: '#22d3ee' }}>
            {Math.round(telemetry.cadenceRpm)}
            <span className="vs-tile-unit">{t(lang, 'metric.rpmUnit')}</span>
          </div>
        </div>

        <div className="vs-metric-tile">
          <span className="vs-metric-label">{t(lang, 'metric.heartRate')}</span>
          <div className="vs-tile-value tabular-nums" style={{ color: '#fb7185' }}>
            {telemetry.heartRateBpm !== null
              ? Math.round(telemetry.heartRateBpm)
              : '--'}
            <span className="vs-tile-unit">{t(lang, 'metric.bpmUnit')}</span>
          </div>
        </div>

        <div className="vs-metric-tile">
          <span className="vs-metric-label">{t(lang, 'metric.speed')}</span>
          <div className="vs-tile-value tabular-nums">
            {telemetry.speedKmh.toFixed(1)}
            <span className="vs-tile-unit">{t(lang, 'metric.kmhUnit')}</span>
          </div>
        </div>

        <div className="vs-metric-tile">
          <span className="vs-metric-label">{t(lang, 'metric.distance')}</span>
          <div className="vs-tile-value tabular-nums">
            {formatDistanceKm(rideMetrics.distanceMeters)}
            <span className="vs-tile-unit">{t(lang, 'metric.kmUnit')}</span>
          </div>
        </div>

        <div className="vs-metric-tile">
          <span className="vs-metric-label">{t(lang, 'metric.elapsed')}</span>
          <div className="vs-tile-value tabular-nums">
            {formatDuration(rideMetrics.elapsedSec)}
          </div>
        </div>

        <div className="vs-metric-tile">
          <div className="vs-quad-tile tabular-nums">
            <div className="vs-quad-item">
              <span className="vs-quad-label">NP</span>
              <span className="vs-quad-val">
                {Math.round(rideMetrics.normalizedPowerWatts)}W
              </span>
            </div>
            <div className="vs-quad-item">
              <span className="vs-quad-label">IF</span>
              <span className="vs-quad-val">
                {rideMetrics.intensityFactor.toFixed(2)}
              </span>
            </div>
            <div className="vs-quad-item">
              <span className="vs-quad-label">TSS</span>
              <span className="vs-quad-val">{Math.round(rideMetrics.tss)}</span>
            </div>
            <div className="vs-quad-item">
              <span className="vs-quad-label">kJ</span>
              <span className="vs-quad-val">{Math.round(rideMetrics.workKj)}</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
