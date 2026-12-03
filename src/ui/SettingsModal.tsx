import { useEffect, useState } from 'react';
import type {
  AppState,
  BleDeviceRole,
  DrivetrainProfileId,
  ErgResumePolicy,
  ITrainerController,
  Language,
  ShiftEngine,
  ShifterAction,
  ShifterPresetId,
} from '../types';
import { t, type TranslationKey } from '../i18n';
import { formatPacketTime } from './utils';

export type SettingsTab = 'rider' | 'shifter' | 'inspector';

export interface SettingsModalProps {
  isOpen: boolean;
  initialTab?: SettingsTab;
  state: AppState;
  lang: Language;
  controller: ITrainerController;
  onClose: () => void;
}

const DRIVETRAIN_IDS: readonly DrivetrainProfileId[] = [
  'zwift_24',
  'road_52_36',
  'climbing_50_34',
  'gravel_1x12',
];

const SHIFT_ENGINES: readonly ShiftEngine[] = [
  'AUTO',
  'NATIVE_ZVS',
  'FTMS_SIM',
  'FTMS_ERG_CURVE',
];

const SHIFTER_PRESET_IDS: readonly ShifterPresetId[] = [
  'click_v2_right_only',
  'click_v2_dual',
  'click_v1',
  'zwift_ride',
  'custom',
];

const LEARNABLE_ACTIONS: readonly ShifterAction[] = [
  'SHIFT_UP',
  'SHIFT_DOWN',
  'TOGGLE_ERG',
  'ERG_UP',
  'ERG_DOWN',
  'GRADE_UP',
  'GRADE_DOWN',
  'WORKOUT_SKIP',
];

const ALL_ACTIONS: readonly ShifterAction[] = [...LEARNABLE_ACTIONS, 'NONE'];

export function SettingsModal({
  isOpen,
  initialTab = 'rider',
  state,
  lang,
  controller,
  onClose,
}: SettingsModalProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  const [packetFilter, setPacketFilter] = useState<'all' | BleDeviceRole>('all');
  const [copiedNotice, setCopiedNotice] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  if (!isOpen) return null;

  const { riderConfig } = state;

  const filteredPackets = state.rawPackets
    .filter((pkt) => packetFilter === 'all' || pkt.device === packetFilter)
    .slice(-120)
    .reverse();

  const handleCopyPackets = async () => {
    const text = filteredPackets
      .map(
        (p) =>
          `${formatPacketTime(p.timestampMs)} [${p.device.toUpperCase()}] ${p.direction.toUpperCase()} ${p.characteristic} ${p.hex}${p.decoded ? ` // ${p.decoded}` : ''}`,
      )
      .join('\n');
    try {
      await navigator.clipboard?.writeText(text);
      setCopiedNotice(true);
      setTimeout(() => setCopiedNotice(false), 1800);
    } catch {
      // Clipboard unavailable in restricted contexts
    }
  };

  const handleClose = () => {
    if (state.learnTargetAction !== null) {
      controller.cancelLearnShifterAction();
    }
    onClose();
  };

  const handleSelectTab = (tab: SettingsTab) => {
    if (
      activeTab === 'shifter' &&
      tab !== 'shifter' &&
      state.learnTargetAction !== null
    ) {
      controller.cancelLearnShifterAction();
    }
    setActiveTab(tab);
  };

  return (
    <div
      className="vs-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
      data-testid="settings-modal-backdrop"
    >
      <div
        className="vs-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-modal-title"
        data-testid="settings-modal"
      >
        <div className="vs-modal-header">
          <h2 id="settings-modal-title" className="vs-modal-title">
            {t(lang, 'settings.title')}
          </h2>
          <button
            type="button"
            className="vs-btn vs-btn-sm"
            onClick={handleClose}
            aria-label={lang === 'zh-CN' ? '关闭' : 'Close'}
          >
            ✕
          </button>
        </div>

        <div className="vs-modal-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'rider'}
            className={`vs-modal-tab ${activeTab === 'rider' ? 'active' : ''}`}
            onClick={() => handleSelectTab('rider')}
            data-testid="settings-tab-rider"
          >
            {lang === 'zh-CN' ? '骑手与骑行台' : 'Rider & Trainer'}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'shifter'}
            className={`vs-modal-tab ${activeTab === 'shifter' ? 'active' : ''}`}
            onClick={() => handleSelectTab('shifter')}
            data-testid="settings-tab-shifter"
          >
            {lang === 'zh-CN' ? 'Zwift Click 与学习' : 'Zwift Click & Learn'}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'inspector'}
            className={`vs-modal-tab ${activeTab === 'inspector' ? 'active' : ''}`}
            onClick={() => handleSelectTab('inspector')}
            data-testid="settings-tab-inspector"
          >
            {t(lang, 'nav.inspector')} ({state.rawPackets.length})
          </button>
        </div>

        <div className="vs-modal-body">
          {/* TAB 1: RIDER & TRAINER */}
          {activeTab === 'rider' && (
            <>
              <div className="vs-section-title">
                <span>{t(lang, 'settings.riderSection')}</span>
              </div>
              <div className="vs-form-grid">
                <div className="vs-field">
                  <label htmlFor="cfg-ftp">{t(lang, 'settings.ftp')}</label>
                  <input
                    id="cfg-ftp"
                    type="number"
                    className="vs-input tabular-nums"
                    min={80}
                    max={600}
                    step={5}
                    value={riderConfig.ftpWatts}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v) && v > 0) {
                        controller.updateRiderConfig({ ftpWatts: v });
                      }
                    }}
                  />
                </div>

                <div className="vs-field">
                  <label htmlFor="cfg-rider-weight">
                    {t(lang, 'settings.riderWeight')}
                  </label>
                  <input
                    id="cfg-rider-weight"
                    type="number"
                    className="vs-input tabular-nums"
                    min={35}
                    max={150}
                    step={0.5}
                    value={riderConfig.riderWeightKg}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v) && v > 0) {
                        controller.updateRiderConfig({ riderWeightKg: v });
                      }
                    }}
                  />
                </div>

                <div className="vs-field">
                  <label htmlFor="cfg-bike-weight">
                    {t(lang, 'settings.bikeWeight')}
                  </label>
                  <input
                    id="cfg-bike-weight"
                    type="number"
                    className="vs-input tabular-nums"
                    min={4}
                    max={25}
                    step={0.5}
                    value={riderConfig.bikeWeightKg}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v) && v > 0) {
                        controller.updateRiderConfig({ bikeWeightKg: v });
                      }
                    }}
                  />
                </div>

                <div className="vs-field">
                  <label htmlFor="cfg-erg-step">
                    {t(lang, 'settings.ergStep')}
                  </label>
                  <input
                    id="cfg-erg-step"
                    type="number"
                    className="vs-input tabular-nums"
                    min={1}
                    max={25}
                    step={1}
                    value={riderConfig.ergStepWatts}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v) && v > 0) {
                        controller.updateRiderConfig({ ergStepWatts: v });
                      }
                    }}
                  />
                </div>

                <div className="vs-field">
                  <label htmlFor="cfg-phys-ratio">
                    {t(lang, 'settings.physicalGearRatio')}
                  </label>
                  <input
                    id="cfg-phys-ratio"
                    type="number"
                    className="vs-input tabular-nums"
                    min={1.0}
                    max={5.5}
                    step={0.05}
                    value={riderConfig.physicalGearRatio ?? 2.57}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v) && v > 0) {
                        controller.updateRiderConfig({ physicalGearRatio: v });
                      }
                    }}
                  />
                </div>

                <div className="vs-field">
                  <label htmlFor="cfg-wheel-circ">
                    {t(lang, 'settings.wheelCircumference')}
                  </label>
                  <input
                    id="cfg-wheel-circ"
                    type="number"
                    className="vs-input tabular-nums"
                    min={1800}
                    max={2400}
                    step={5}
                    value={riderConfig.wheelCircumferenceMm}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v) && v > 0) {
                        controller.updateRiderConfig({
                          wheelCircumferenceMm: v,
                        });
                      }
                    }}
                  />
                </div>
              </div>

              <div className="vs-form-grid">
                <div className="vs-field">
                  <label htmlFor="cfg-drivetrain">
                    {t(lang, 'settings.drivetrainSection')}
                  </label>
                  <select
                    id="cfg-drivetrain"
                    className="vs-select"
                    value={riderConfig.drivetrainProfileId}
                    onChange={(e) =>
                      controller.updateRiderConfig({
                        drivetrainProfileId: e.target
                          .value as DrivetrainProfileId,
                      })
                    }
                    data-testid="drivetrain-select"
                  >
                    {DRIVETRAIN_IDS.map((id) => (
                      <option key={id} value={id}>
                        {t(lang, `settings.drivetrain.${id}` as TranslationKey)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="vs-field">
                  <label htmlFor="cfg-shift-engine">
                    {t(lang, 'engine.label')}
                  </label>
                  <select
                    id="cfg-shift-engine"
                    className="vs-select"
                    value={state.shiftEnginePreference}
                    onChange={(e) =>
                      controller.setShiftEngine(e.target.value as ShiftEngine)
                    }
                    data-testid="shift-engine-select"
                  >
                    {SHIFT_ENGINES.map((eng) => (
                      <option key={eng} value={eng}>
                        {t(lang, `engine.${eng}` as TranslationKey)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="vs-field">
                <label htmlFor="cfg-erg-resume">
                  {t(lang, 'settings.ergResumePolicy')}
                </label>
                <select
                  id="cfg-erg-resume"
                  className="vs-select"
                  value={riderConfig.ergResumePolicy ?? 'resume_target'}
                  onChange={(e) =>
                    controller.updateRiderConfig({
                      ergResumePolicy: e.target.value as ErgResumePolicy,
                    })
                  }
                >
                  <option value="resume_target">
                    {t(lang, 'settings.ergResumePolicy.resume_target')}
                  </option>
                  <option value="lock_current_power">
                    {t(lang, 'settings.ergResumePolicy.lock_current_power')}
                  </option>
                </select>
              </div>

              <div className="vs-section-title">
                <span>{t(lang, 'settings.safetySection')}</span>
              </div>

              <label className="vs-toggle-row">
                <div className="vs-toggle-copy">
                  <strong>{t(lang, 'settings.bumplessGearMatch')}</strong>
                  <p>{t(lang, 'settings.bumplessGearMatchDesc')}</p>
                </div>
                <input
                  type="checkbox"
                  className="vs-switch"
                  checked={riderConfig.bumplessGearMatch}
                  onChange={(e) =>
                    controller.updateRiderConfig({
                      bumplessGearMatch: e.target.checked,
                    })
                  }
                />
              </label>

              <label className="vs-toggle-row">
                <div className="vs-toggle-copy">
                  <strong>{t(lang, 'settings.spiralOfDeathGuard')}</strong>
                  <p>{t(lang, 'settings.spiralOfDeathGuardDesc')}</p>
                </div>
                <input
                  type="checkbox"
                  className="vs-switch"
                  checked={riderConfig.spiralOfDeathGuard}
                  onChange={(e) =>
                    controller.updateRiderConfig({
                      spiralOfDeathGuard: e.target.checked,
                    })
                  }
                />
              </label>
            </>
          )}

          {/* TAB 2: ZWIFT CLICK & LEARN */}
          {activeTab === 'shifter' && (
            <>
              <div className="vs-alert vs-alert-cyan">
                <div className="vs-alert-content">
                  <div className="vs-alert-title">
                    <span className="vs-micro-badge emerald">
                      {lang === 'zh-CN' ? '推荐' : 'RECOMMENDED'}
                    </span>
                    <span>{t(lang, 'shifter.rightOnlyBannerTitle')}</span>
                  </div>
                  <div className="vs-alert-body">
                    {t(lang, 'shifter.rightOnlyBannerBody')}
                  </div>
                  <div
                    className="vs-alert-body"
                    style={{ color: '#fcd34d', marginTop: 4 }}
                  >
                    {t(lang, 'shifter.firmwareCaution')}
                  </div>
                </div>
              </div>

              <div className="vs-field">
                <label htmlFor="cfg-shifter-preset">
                  {t(lang, 'shifter.presetLabel')}
                </label>
                <select
                  id="cfg-shifter-preset"
                  className="vs-select"
                  value={state.shifterPreset}
                  onChange={(e) =>
                    controller.setShifterPreset(
                      e.target.value as ShifterPresetId,
                    )
                  }
                  data-testid="shifter-preset-select"
                >
                  {SHIFTER_PRESET_IDS.map((pid) => (
                    <option key={pid} value={pid}>
                      {t(lang, `shifter.preset.${pid}` as TranslationKey)}
                    </option>
                  ))}
                </select>
              </div>

              {/* Active Learn Listening Banner */}
              {state.learnTargetAction && (
                <div
                  className="vs-alert vs-alert-cyan"
                  role="status"
                  data-testid="learn-listening-banner"
                >
                  <div className="vs-alert-content">
                    <div className="vs-alert-title">
                      <span>
                        {t(lang, 'shifter.learningPrompt', {
                          action: t(
                            lang,
                            `action.${state.learnTargetAction}` as TranslationKey,
                          ),
                        })}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="vs-btn vs-btn-sm"
                    onClick={() => controller.cancelLearnShifterAction()}
                  >
                    {t(lang, 'shifter.cancelLearn')}
                  </button>
                </div>
              )}

              {/* Interactive Press-to-Bind Learn Wizard */}
              <div className="vs-section-title">
                <span>{t(lang, 'shifter.bindingsTitle')}</span>
                <button
                  type="button"
                  className="vs-btn vs-btn-sm"
                  onClick={() =>
                    controller.setShifterPreset(
                      state.shifterPreset === 'custom'
                        ? 'click_v2_right_only'
                        : state.shifterPreset,
                    )
                  }
                >
                  {t(lang, 'shifter.resetPreset')}
                </button>
              </div>

              <div className="vs-learn-grid">
                {LEARNABLE_ACTIONS.map((action) => {
                  const isListening = state.learnTargetAction === action;
                  return (
                    <div
                      key={action}
                      className={`vs-learn-card ${isListening ? 'listening' : ''}`}
                    >
                      <span style={{ fontSize: '0.8rem', fontWeight: 700 }}>
                        {t(lang, `action.${action}` as TranslationKey)}
                      </span>
                      <button
                        type="button"
                        className={`vs-btn vs-btn-sm ${
                          isListening ? 'vs-btn-amber' : ''
                        }`}
                        onClick={() =>
                          isListening
                            ? controller.cancelLearnShifterAction()
                            : controller.startLearnShifterAction(action)
                        }
                        data-testid={`learn-bind-${action}`}
                      >
                        {isListening
                          ? t(lang, 'shifter.cancelLearn')
                          : t(lang, 'shifter.learnButton')}
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Editable Mapping Table */}
              <div className="vs-table-wrap">
                <table className="vs-table">
                  <thead>
                    <tr>
                      <th>{t(lang, 'shifter.colButton')}</th>
                      <th>{t(lang, 'shifter.colGesture')}</th>
                      <th>{t(lang, 'shifter.colAction')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.shifterBindings.map((binding) => (
                      <tr
                        key={`${binding.rawBitmaskOrKey}-${binding.gesture}`}
                      >
                        <td>
                          <strong>{binding.label}</strong>{' '}
                          <span
                            className="vs-mono"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            ({binding.rawBitmaskOrKey})
                          </span>
                        </td>
                        <td>
                          {t(
                            lang,
                            `shifter.gesture.${binding.gesture}` as TranslationKey,
                          )}
                        </td>
                        <td>
                          <select
                            className="vs-select"
                            style={{ minHeight: 30, padding: '4px 8px' }}
                            aria-label={`${binding.label} ${t(lang, 'shifter.colAction')}`}
                            value={binding.action}
                            onChange={(e) =>
                              controller.setShifterBinding({
                                ...binding,
                                action: e.target.value as ShifterAction,
                              })
                            }
                          >
                            {ALL_ACTIONS.map((act) => (
                              <option key={act} value={act}>
                                {t(lang, `action.${act}` as TranslationKey)}
                              </option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {/* TAB 3: BLE HEX INSPECTOR */}
          {activeTab === 'inspector' && (
            <>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  flexWrap: 'wrap',
                }}
              >
                <div className="vs-btn-group">
                  {(['all', 'trainer', 'shifter', 'hrm'] as const).map(
                    (role) => {
                      const labelKey: TranslationKey =
                        role === 'all'
                          ? 'inspector.filterAll'
                          : role === 'trainer'
                            ? 'inspector.filterTrainer'
                            : role === 'shifter'
                              ? 'inspector.filterShifter'
                              : 'inspector.filterHrm';
                      return (
                        <button
                          key={role}
                          type="button"
                          className={`vs-btn vs-btn-sm ${
                            packetFilter === role ? 'vs-btn-primary' : ''
                          }`}
                          onClick={() => setPacketFilter(role)}
                        >
                          {t(lang, labelKey)}
                        </button>
                      );
                    },
                  )}
                </div>

                <div className="vs-btn-group">
                  <button
                    type="button"
                    className="vs-btn vs-btn-sm"
                    onClick={() => void handleCopyPackets()}
                  >
                    {copiedNotice
                      ? lang === 'zh-CN'
                        ? '已复制'
                        : 'Copied'
                      : t(lang, 'inspector.copy')}
                  </button>
                  <button
                    type="button"
                    className="vs-btn vs-btn-danger vs-btn-sm"
                    onClick={() => controller.clearRawPackets()}
                    data-testid="inspector-clear-btn"
                  >
                    {t(lang, 'inspector.clear')}
                  </button>
                </div>
              </div>

              <div className="vs-table-wrap" data-testid="ble-inspector-table">
                {filteredPackets.length === 0 ? (
                  <div
                    style={{
                      padding: 24,
                      textAlign: 'center',
                      color: 'var(--text-muted)',
                      fontSize: '0.84rem',
                    }}
                  >
                    {t(lang, 'inspector.empty')}
                  </div>
                ) : (
                  <table className="vs-table">
                    <thead>
                      <tr>
                        <th>{t(lang, 'inspector.colTime')}</th>
                        <th>{t(lang, 'inspector.colDevice')}</th>
                        <th>{t(lang, 'inspector.colDir')}</th>
                        <th>{t(lang, 'inspector.colChar')}</th>
                        <th>{t(lang, 'inspector.colHex')}</th>
                        <th>{t(lang, 'inspector.colDecoded')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredPackets.map((pkt, idx) => (
                        <tr
                          key={`${pkt.timestampMs}-${pkt.characteristic}-${idx}`}
                        >
                          <td className="vs-mono tabular-nums">
                            {formatPacketTime(pkt.timestampMs)}
                          </td>
                          <td>
                            <span className="vs-micro-badge">
                              {pkt.device}
                            </span>
                          </td>
                          <td>
                            <span className={`vs-dir-badge ${pkt.direction}`}>
                              {pkt.direction.toUpperCase()}
                            </span>
                          </td>
                          <td className="vs-mono">{pkt.characteristic}</td>
                          <td className="vs-mono" style={{ color: '#e2e8f0' }}>
                            {pkt.hex}
                          </td>
                          <td style={{ color: 'var(--text-secondary)' }}>
                            {pkt.decoded ?? '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
