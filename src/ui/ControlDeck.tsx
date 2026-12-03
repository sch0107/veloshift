import type {
  AppState,
  ControlMode,
  ITrainerController,
  Language,
  ShifterAction,
  ShifterGesture,
} from '../types';
import { t, type TranslationKey } from '../i18n';
import { normalizeHexKey } from './utils';

export interface ControlDeckProps {
  state: AppState;
  lang: Language;
  controller: ITrainerController;
}

const CONTROL_MODES: readonly ControlMode[] = [
  'ERG',
  'VIRTUAL_SHIFT',
  'SIM_GRADE',
  'RESISTANCE',
];

const ERG_FTP_PRESETS = [
  { pct: 55, label: '55% Z2' },
  { pct: 75, label: '75% Tempo' },
  { pct: 90, label: '90% SS' },
  { pct: 100, label: '100% FTP' },
  { pct: 115, label: '115% VO2' },
] as const;

const HILL_PRESETS = [
  { grade: -3, labelEn: '-3% Descent', labelZh: '-3% 下坡' },
  { grade: 0, labelEn: '0% Flat', labelZh: '0% 平路' },
  { grade: 4, labelEn: '4% Climb', labelZh: '4% 爬坡' },
  { grade: 8, labelEn: '8% Steep', labelZh: '8% 陡坡' },
] as const;

interface VirtualPadButtonDef {
  id: string;
  symbol: string;
  defaultKey: string;
  defaultGesture: ShifterGesture;
  fallbackAction: ShifterAction;
  spanTwo?: boolean;
}

const CLICK_V2_RIGHT_BUTTONS: readonly VirtualPadButtonDef[] = [
  {
    id: 'plus',
    symbol: '+',
    defaultKey: '0x1000',
    defaultGesture: 'press',
    fallbackAction: 'SHIFT_UP',
  },
  {
    id: 'b',
    symbol: 'B',
    defaultKey: '0x0020',
    defaultGesture: 'press',
    fallbackAction: 'SHIFT_DOWN',
  },
  {
    id: 'z',
    symbol: 'Z',
    defaultKey: '0x0080',
    defaultGesture: 'press',
    fallbackAction: 'TOGGLE_ERG',
  },
  {
    id: 'y',
    symbol: 'Y',
    defaultKey: '0x0040',
    defaultGesture: 'press',
    fallbackAction: 'ERG_UP',
  },
  {
    id: 'a',
    symbol: 'A',
    defaultKey: '0x0010',
    defaultGesture: 'press',
    fallbackAction: 'ERG_DOWN',
  },
];

const CLICK_V2_LEFT_MINUS: VirtualPadButtonDef = {
  id: 'minus',
  symbol: '−',
  defaultKey: '0x0100',
  defaultGesture: 'press',
  fallbackAction: 'SHIFT_DOWN',
};

const ZWIFT_RIDE_BUTTONS: readonly VirtualPadButtonDef[] = [
  {
    id: 'ride-up',
    symbol: '+ (R)',
    defaultKey: '0x2000',
    defaultGesture: 'press',
    fallbackAction: 'SHIFT_UP',
  },
  {
    id: 'ride-down',
    symbol: '− (R)',
    defaultKey: '0x4000',
    defaultGesture: 'press',
    fallbackAction: 'SHIFT_DOWN',
  },
  {
    id: 'ride-z',
    symbol: 'Z',
    defaultKey: '0x0100',
    defaultGesture: 'press',
    fallbackAction: 'TOGGLE_ERG',
  },
  {
    id: 'ride-y',
    symbol: 'Y',
    defaultKey: '0x0040',
    defaultGesture: 'press',
    fallbackAction: 'ERG_UP',
  },
  {
    id: 'ride-a',
    symbol: 'A',
    defaultKey: '0x0010',
    defaultGesture: 'press',
    fallbackAction: 'ERG_DOWN',
  },
  {
    id: 'ride-b',
    symbol: 'B',
    defaultKey: '0x0020',
    defaultGesture: 'press',
    fallbackAction: 'WORKOUT_SKIP',
  },
];

const CLICK_V1_BUTTONS: readonly VirtualPadButtonDef[] = [
  {
    id: 'v1-plus',
    symbol: '+',
    defaultKey: 'plus',
    defaultGesture: 'press',
    fallbackAction: 'SHIFT_UP',
  },
  {
    id: 'v1-minus',
    symbol: '−',
    defaultKey: 'minus',
    defaultGesture: 'press',
    fallbackAction: 'SHIFT_DOWN',
  },
  {
    id: 'v1-chord',
    symbol: '+ / − Hold/Chord',
    defaultKey: 'plus+minus',
    defaultGesture: 'chord',
    fallbackAction: 'TOGGLE_ERG',
    spanTwo: true,
  },
];

export function ControlDeck({ state, lang, controller }: ControlDeckProps) {
  const { mode, gear, riderConfig, shifterPreset, shifterBindings, lastShifterEvent } =
    state;
  const ftp = Math.max(50, riderConfig.ftpWatts);
  const gearIndices = Array.from(
    { length: Math.max(1, gear.maxGear) },
    (_, i) => i + 1,
  );

  const padButtons: VirtualPadButtonDef[] =
    shifterPreset === 'click_v1'
      ? [...CLICK_V1_BUTTONS]
      : shifterPreset === 'zwift_ride'
        ? [...ZWIFT_RIDE_BUTTONS]
        : shifterPreset === 'click_v2_dual'
          ? [CLICK_V2_LEFT_MINUS, ...CLICK_V2_RIGHT_BUTTONS]
          : [...CLICK_V2_RIGHT_BUTTONS];

  const resolvePadBinding = (def: VirtualPadButtonDef) => {
    const targetNorm = normalizeHexKey(def.defaultKey);
    const matched = shifterBindings.find(
      (b) =>
        normalizeHexKey(b.rawBitmaskOrKey) === targetNorm &&
        b.gesture === def.defaultGesture,
    );
    const matchedAnyGesture =
      matched ??
      shifterBindings.find(
        (b) => normalizeHexKey(b.rawBitmaskOrKey) === targetNorm,
      );

    return {
      buttonKey: matchedAnyGesture?.rawBitmaskOrKey ?? def.defaultKey,
      gesture: matchedAnyGesture?.gesture ?? def.defaultGesture,
      action: matchedAnyGesture?.action ?? def.fallbackAction,
    };
  };

  return (
    <section className="vs-card vs-deck" aria-label={t(lang, 'mode.label')}>
      <div className="vs-section-title">
        <span>{t(lang, 'mode.label')}</span>
      </div>

      {/* 4-Mode Segmented Control */}
      <div
        className="vs-mode-segments"
        role="tablist"
        aria-label={t(lang, 'mode.label')}
      >
        {CONTROL_MODES.map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            className={`vs-mode-seg-btn ${mode === m ? 'active' : ''}`}
            onClick={() => controller.setMode(m)}
            data-testid={`mode-btn-${m}`}
          >
            {t(lang, `mode.${m}` as TranslationKey)}
          </button>
        ))}
      </div>

      {/* Big 1-Click ERG ON/OFF Toggle */}
      <button
        type="button"
        className={`vs-btn vs-erg-toggle-cta ${
          mode === 'ERG' ? 'vs-btn-amber' : 'vs-btn-primary'
        }`}
        onClick={() => controller.toggleErgMode()}
        data-testid="toggle-erg-btn"
      >
        <span>
          {mode === 'ERG'
            ? t(lang, 'mode.toggleErgToShift')
            : t(lang, 'mode.toggleShiftToErg')}
        </span>
        <span className="vs-kbd">E</span>
      </button>

      {/* Context-Smart Mode Controls */}
      <div className="vs-context-box">
        {mode === 'ERG' && (
          <>
            <div className="vs-slider-header">
              <span>{t(lang, 'controls.targetWatts')}</span>
              <strong className="tabular-nums">{Math.round(state.targetWatts)} W</strong>
            </div>

            <div className="vs-step-grid-4">
              <button
                type="button"
                className="vs-btn"
                onClick={() => controller.adjustTargetWatts(-10)}
              >
                -10W
              </button>
              <button
                type="button"
                className="vs-btn"
                onClick={() => controller.adjustTargetWatts(-5)}
              >
                -5W
              </button>
              <button
                type="button"
                className="vs-btn"
                onClick={() => controller.adjustTargetWatts(5)}
              >
                +5W
              </button>
              <button
                type="button"
                className="vs-btn"
                onClick={() => controller.adjustTargetWatts(10)}
              >
                +10W
              </button>
            </div>

            <input
              type="range"
              className="vs-range amber"
              min={50}
              max={600}
              step={5}
              value={Math.min(600, Math.max(50, Math.round(state.targetWatts)))}
              aria-label={t(lang, 'controls.targetWatts')}
              onChange={(e) => controller.setTargetWatts(Number(e.target.value))}
            />

            <div className="vs-preset-grid">
              {ERG_FTP_PRESETS.map((preset) => {
                const watts = Math.max(
                  50,
                  Math.round((ftp * (preset.pct / 100)) / 5) * 5,
                );
                return (
                  <button
                    key={preset.pct}
                    type="button"
                    className="vs-preset-chip"
                    onClick={() => controller.setTargetWatts(watts)}
                  >
                    <strong>{preset.label}</strong>
                    <span className="tabular-nums">{watts}W</span>
                  </button>
                );
              })}
            </div>
          </>
        )}

        {mode === 'VIRTUAL_SHIFT' && (
          <>
            <div className="vs-shift-big-row">
              <button
                type="button"
                className="vs-btn vs-shift-big-btn"
                onClick={() => controller.shiftDown()}
                data-testid="shift-down-btn"
              >
                <span>− {lang === 'zh-CN' ? '降档' : 'Shift Down'}</span>
              </button>
              <button
                type="button"
                className="vs-btn vs-btn-primary vs-shift-big-btn"
                onClick={() => controller.shiftUp()}
                data-testid="shift-up-btn"
              >
                <span>+ {lang === 'zh-CN' ? '升档' : 'Shift Up'}</span>
              </button>
            </div>

            <div
              className="vs-gear-strip"
              role="group"
              aria-label={lang === 'zh-CN' ? '虚拟飞轮快速选档' : 'Quick Gear Selector'}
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
                    aria-label={`${lang === 'zh-CN' ? '档位' : 'Gear'} ${idx}`}
                    onClick={() => controller.setGear(idx)}
                  />
                );
              })}
            </div>

            <div className="vs-slider-row">
              <div className="vs-slider-header">
                <span>{t(lang, 'controls.gradeSlope')}</span>
                <strong className="tabular-nums">
                  {state.gradePct >= 0
                    ? `+${state.gradePct.toFixed(1)}%`
                    : `${state.gradePct.toFixed(1)}%`}
                </strong>
              </div>
              <input
                type="range"
                className="vs-range"
                min={-10}
                max={16}
                step={0.5}
                value={state.gradePct}
                aria-label={t(lang, 'controls.gradeSlope')}
                onChange={(e) => controller.setGradePct(Number(e.target.value))}
              />
            </div>
          </>
        )}

        {mode === 'SIM_GRADE' && (
          <>
            <div className="vs-slider-header">
              <span>{t(lang, 'controls.gradeSlope')}</span>
              <strong className="tabular-nums">
                {state.gradePct >= 0
                  ? `+${state.gradePct.toFixed(1)}%`
                  : `${state.gradePct.toFixed(1)}%`}
              </strong>
            </div>

            <div className="vs-step-grid-4">
              <button
                type="button"
                className="vs-btn"
                onClick={() => controller.adjustGradePct(-1)}
              >
                -1%
              </button>
              <button
                type="button"
                className="vs-btn"
                onClick={() => controller.adjustGradePct(-0.5)}
              >
                -0.5%
              </button>
              <button
                type="button"
                className="vs-btn"
                onClick={() => controller.adjustGradePct(0.5)}
              >
                +0.5%
              </button>
              <button
                type="button"
                className="vs-btn"
                onClick={() => controller.adjustGradePct(1)}
              >
                +1%
              </button>
            </div>

            <input
              type="range"
              className="vs-range"
              min={-10}
              max={16}
              step={0.5}
              value={state.gradePct}
              aria-label={t(lang, 'controls.gradeSlope')}
              onChange={(e) => controller.setGradePct(Number(e.target.value))}
            />

            <div className="vs-step-grid-4">
              {HILL_PRESETS.map((p) => (
                <button
                  key={p.grade}
                  type="button"
                  className="vs-preset-chip"
                  onClick={() => controller.setGradePct(p.grade)}
                >
                  <strong>{lang === 'zh-CN' ? p.labelZh : p.labelEn}</strong>
                </button>
              ))}
            </div>
          </>
        )}

        {mode === 'RESISTANCE' && (
          <>
            <div className="vs-slider-header">
              <span>{t(lang, 'controls.resistanceLevel')}</span>
              <strong className="tabular-nums">
                {Math.round(state.resistancePct)}%
              </strong>
            </div>

            <input
              type="range"
              className="vs-range"
              min={0}
              max={100}
              step={1}
              value={Math.round(state.resistancePct)}
              aria-label={t(lang, 'controls.resistanceLevel')}
              onChange={(e) => controller.setResistancePct(Number(e.target.value))}
            />

            <div className="vs-step-grid-4">
              {[20, 40, 60, 80].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  className="vs-btn"
                  onClick={() => controller.setResistancePct(pct)}
                >
                  {pct}%
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Interactive On-Screen Zwift Click Pad */}
      <div className="vs-click-pad" data-testid="virtual-click-pad">
        <div className="vs-section-title">
          <span>{t(lang, 'controls.virtualShifterTitle')}</span>
          <span className="vs-micro-badge amber">
            {shifterPreset === 'click_v1'
              ? 'Click v1'
              : shifterPreset === 'zwift_ride'
                ? 'Zwift Ride'
                : 'Click v2'}
          </span>
        </div>
        <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
          {t(lang, 'controls.virtualShifterHint')}
        </div>

        <div
          className={
            shifterPreset === 'click_v1'
              ? 'vs-click-grid-v1'
              : 'vs-click-grid-v2'
          }
        >
          {padButtons.map((def) => {
            const resolved = resolvePadBinding(def);
            const isTriggered =
              lastShifterEvent !== null &&
              normalizeHexKey(lastShifterEvent.buttonKey) ===
                normalizeHexKey(resolved.buttonKey);
            const actionLabel = t(lang, `action.${resolved.action}` as TranslationKey);

            return (
              <button
                key={def.id}
                type="button"
                className={`vs-click-btn ${isTriggered ? 'triggered' : ''} ${
                  def.spanTwo ? 'vs-click-span-2' : ''
                }`}
                onClick={() =>
                  controller.triggerVirtualButton(
                    resolved.buttonKey,
                    resolved.gesture,
                  )
                }
                data-testid={`virtual-click-${def.id}`}
              >
                <span className="vs-click-btn-key">{def.symbol}</span>
                <span className="vs-click-btn-sub">{actionLabel}</span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
