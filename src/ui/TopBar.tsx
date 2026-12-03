import type {
  AppState,
  BleConnectOptions,
  Language,
  TransportMode,
} from '../types';
import { t } from '../i18n';
import {
  formatDuration,
  getEngineBadgeText,
  getShifterPresetBadge,
} from './utils';

export interface TopBarProps {
  state: AppState;
  lang: Language;
  onToggleLang: () => void;
  onSwitchTransport: (mode: TransportMode) => void;
  onConnectTrainer: (options?: BleConnectOptions) => void;
  onDisconnectTrainer: () => void;
  onConnectShifter: (options?: BleConnectOptions) => void;
  onDisconnectShifter: () => void;
  onConnectHrm: (options?: BleConnectOptions) => void;
  onDisconnectHrm: () => void;
  onToggleRecording: () => void;
  onOpenExport: () => void;
  onOpenGarminGuide: () => void;
  onOpenSettings: (tab?: 'rider' | 'shifter' | 'inspector') => void;
}

export function TopBar({
  state,
  lang,
  onToggleLang,
  onSwitchTransport,
  onConnectTrainer,
  onDisconnectTrainer,
  onConnectShifter,
  onDisconnectShifter,
  onConnectHrm,
  onDisconnectHrm,
  onToggleRecording,
  onOpenExport,
  onOpenGarminGuide,
  onOpenSettings,
}: TopBarProps) {
  const engineBadge = getEngineBadgeText(state.activeShiftEngine, state.mode);
  const presetBadge = getShifterPresetBadge(state.shifterPreset, lang);
  const showBleWarning =
    state.transportMode === 'ble' && !state.webBluetoothSupported;

  const trainerConnected = state.trainer.status === 'connected';
  const shifterConnected = state.shifter.status === 'connected';
  const hrmConnected = state.hrm.status === 'connected';

  return (
    <header className="vs-topbar-wrap">
      <div className="vs-topbar">
        <div className="vs-brand-group">
          <div className="vs-brand">
            <div className="vs-brand-mark" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                <path
                  d="M13 2L4 14h7l-1 8 10-12h-7l0-8z"
                  fill="#090d14"
                  stroke="#090d14"
                  strokeWidth="1.5"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <h1 className="vs-brand-title">{t(lang, 'app.name')}</h1>
          </div>

          <div
            className="vs-transport-switch"
            role="group"
            aria-label={lang === 'zh-CN' ? '连接传输模式' : 'Transport Mode'}
          >
            <button
              type="button"
              className={`vs-transport-btn ${state.transportMode === 'ble' ? 'active' : ''}`}
              aria-pressed={state.transportMode === 'ble'}
              onClick={() => onSwitchTransport('ble')}
              title={t(lang, 'transport.bleHint')}
            >
              {t(lang, 'transport.ble')}
            </button>
            <button
              type="button"
              className={`vs-transport-btn ${state.transportMode === 'simulator' ? 'active-sim' : ''}`}
              aria-pressed={state.transportMode === 'simulator'}
              onClick={() => onSwitchTransport('simulator')}
              title={t(lang, 'transport.simHint')}
            >
              {t(lang, 'transport.simulator')}
            </button>
          </div>
        </div>

        <div className="vs-devices-row" aria-label={t(lang, 'devices.title')}>
          {/* KICKR CORE 2 Pill */}
          <div
            className={`vs-device-pill ${state.trainer.status}`}
            data-testid="device-pill-trainer"
          >
            <span
              className={`vs-status-dot ${state.trainer.status}`}
              aria-hidden="true"
            />
            <div className="vs-device-meta">
              <div className="vs-device-name-line">
                <span>{state.trainer.name || 'KICKR CORE 2'}</span>
                <span className="vs-micro-badge">{engineBadge}</span>
              </div>
              <div className="vs-device-sub-line">
                <span>{t(lang, `devices.status.${state.trainer.status}`)}</span>
              </div>
            </div>
            <button
              type="button"
              className={`vs-pill-action ${trainerConnected ? 'disconnect' : ''}`}
              aria-label={`${trainerConnected ? t(lang, 'devices.disconnect') : t(lang, 'devices.connect')} ${t(lang, 'devices.trainer')}`}
              onClick={() =>
                trainerConnected ? onDisconnectTrainer() : onConnectTrainer()
              }
            >
              {trainerConnected
                ? t(lang, 'devices.disconnect')
                : t(lang, 'devices.connect')}
            </button>
          </div>

          {/* Zwift Click Pill */}
          <div
            className={`vs-device-pill ${state.shifter.status}`}
            data-testid="device-pill-shifter"
          >
            <span
              className={`vs-status-dot ${state.shifter.status}`}
              aria-hidden="true"
            />
            <div className="vs-device-meta">
              <div className="vs-device-name-line">
                <span>{state.shifter.name || 'Zwift Click'}</span>
                <span className="vs-micro-badge amber">{presetBadge}</span>
              </div>
              <div className="vs-device-sub-line">
                <span>{t(lang, `devices.status.${state.shifter.status}`)}</span>
                {typeof state.shifter.batteryLevel === 'number' && (
                  <span className="vs-micro-badge emerald tabular-nums">
                    {state.shifter.batteryLevel}%
                  </span>
                )}
              </div>
            </div>
            <button
              type="button"
              className={`vs-pill-action ${shifterConnected ? 'disconnect' : ''}`}
              aria-label={`${shifterConnected ? t(lang, 'devices.disconnect') : t(lang, 'devices.connect')} ${t(lang, 'devices.shifter')}`}
              onClick={() =>
                shifterConnected ? onDisconnectShifter() : onConnectShifter()
              }
            >
              {shifterConnected
                ? t(lang, 'devices.disconnect')
                : t(lang, 'devices.connect')}
            </button>
          </div>

          {/* HRM Pill */}
          <div
            className={`vs-device-pill ${state.hrm.status}`}
            data-testid="device-pill-hrm"
          >
            <span
              className={`vs-status-dot ${state.hrm.status}`}
              aria-hidden="true"
            />
            <div className="vs-device-meta">
              <div className="vs-device-name-line">
                <span>HRM</span>
                {state.telemetry.heartRateBpm !== null && (
                  <span className="vs-micro-badge rose tabular-nums">
                    {Math.round(state.telemetry.heartRateBpm)}{' '}
                    {t(lang, 'metric.bpmUnit')}
                  </span>
                )}
              </div>
              <div className="vs-device-sub-line">
                <span>{t(lang, `devices.status.${state.hrm.status}`)}</span>
              </div>
            </div>
            <button
              type="button"
              className={`vs-pill-action ${hrmConnected ? 'disconnect' : ''}`}
              aria-label={`${hrmConnected ? t(lang, 'devices.disconnect') : t(lang, 'devices.connect')} ${t(lang, 'devices.hrm')}`}
              onClick={() => (hrmConnected ? onDisconnectHrm() : onConnectHrm())}
            >
              {hrmConnected
                ? t(lang, 'devices.disconnect')
                : t(lang, 'devices.connect')}
            </button>
          </div>
        </div>

        <div className="vs-header-actions">
          <div className="vs-record-group">
            <button
              type="button"
              className={`vs-record-btn ${state.isRecording ? 'recording' : ''}`}
              onClick={onToggleRecording}
            >
              <span className="vs-rec-dot" aria-hidden="true" />
              <span>
                {state.isRecording
                  ? t(lang, 'ride.pauseRecord')
                  : state.rideMetrics.elapsedSec > 0
                    ? t(lang, 'ride.resumeRecord')
                    : t(lang, 'ride.startRecord')}
              </span>
              {state.rideMetrics.elapsedSec > 0 && (
                <span className="tabular-nums">
                  {formatDuration(state.rideMetrics.elapsedSec)}
                </span>
              )}
            </button>
            <button
              type="button"
              className="vs-pill-action"
              onClick={onOpenExport}
            >
              {lang === 'zh-CN' ? '导出 .FIT/.TCX' : 'Export .FIT/.TCX'}
            </button>
          </div>

          <button
            type="button"
            className="vs-icon-btn"
            onClick={onOpenGarminGuide}
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M12 3l9 16H3L12 3z"
                stroke="#38bdf8"
                strokeWidth="2"
                strokeLinejoin="round"
              />
            </svg>
            <span>{t(lang, 'nav.garminGuide')}</span>
          </button>

          <button
            type="button"
            className="vs-icon-btn square"
            aria-label={t(lang, 'nav.settings')}
            title={t(lang, 'nav.settings')}
            onClick={() => onOpenSettings('rider')}
          >
            <svg
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="3.2" stroke="currentColor" strokeWidth="2" />
              <path
                d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>

          <button
            type="button"
            className="vs-icon-btn"
            aria-label={lang === 'zh-CN' ? 'Switch to English' : '切换为中文'}
            onClick={onToggleLang}
            data-testid="lang-toggle"
          >
            {lang === 'zh-CN' ? '中文 / EN' : 'EN / 中文'}
          </button>
        </div>
      </div>

      {showBleWarning && (
        <div className="vs-ble-banner" role="status" data-testid="ble-unsupported-banner">
          <div className="vs-ble-banner-inner">
            <div className="vs-ble-banner-text">
              <strong>{t(lang, 'ble.unsupportedTitle')}</strong>
              <span>{t(lang, 'ble.unsupportedBody')}</span>
            </div>
            <button
              type="button"
              className="vs-btn vs-btn-amber vs-btn-sm"
              onClick={() => onSwitchTransport('simulator')}
            >
              {t(lang, 'ble.switchToSim')}
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
