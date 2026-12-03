import type { Language } from '../types';
import { t } from '../i18n';

export interface GarminGuideModalProps {
  isOpen: boolean;
  lang: Language;
  onClose: () => void;
}

export function GarminGuideModal({
  isOpen,
  lang,
  onClose,
}: GarminGuideModalProps) {
  if (!isOpen) return null;

  return (
    <div
      className="vs-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      data-testid="garmin-guide-backdrop"
    >
      <div
        className="vs-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="garmin-guide-title"
        data-testid="garmin-guide-modal"
      >
        <div className="vs-modal-header">
          <h2 id="garmin-guide-title" className="vs-modal-title">
            {t(lang, 'garmin.title')}
          </h2>
          <button
            type="button"
            className="vs-btn vs-btn-sm"
            onClick={onClose}
            aria-label={lang === 'zh-CN' ? '关闭' : 'Close'}
          >
            ✕
          </button>
        </div>

        <div className="vs-modal-body">
          {/* Recommended Option B Overview */}
          <div className="vs-alert vs-alert-cyan">
            <div className="vs-alert-content">
              <div className="vs-alert-title">
                <span className="vs-micro-badge emerald">
                  {lang === 'zh-CN' ? '方案 B · 强烈推荐' : 'Option B · Recommended'}
                </span>
                <span>
                  {lang === 'zh-CN'
                    ? 'VeloShift (BLE 控制) + Garmin Edge (ANT+ 功率只读记录)'
                    : 'VeloShift (BLE Control) + Garmin Edge (ANT+ Power-Only Recording)'}
                </span>
              </div>
              <div className="vs-alert-body">{t(lang, 'garmin.subtitle')}</div>
            </div>
          </div>

          {/* 4-Step Conflict-Free Checklist */}
          <div className="vs-guide-step">
            <h4>{t(lang, 'garmin.step1Title')}</h4>
            <div>
              <span className="vs-menu-chip">
                Sensors &gt; Smart Trainer &gt; Disable
              </span>
            </div>
            <p>{t(lang, 'garmin.step1Desc')}</p>
          </div>

          <div className="vs-guide-step">
            <h4>{t(lang, 'garmin.step2Title')}</h4>
            <div>
              <span className="vs-menu-chip">
                Sensors &gt; Add Sensor &gt; Power
              </span>
            </div>
            <p>{t(lang, 'garmin.step2Desc')}</p>
          </div>

          <div className="vs-guide-step">
            <h4>{t(lang, 'garmin.step3Title')}</h4>
            <div>
              <span className="vs-menu-chip">Indoor &gt; GPS Off</span>
              <span className="vs-menu-chip">ANT+ HRM</span>
            </div>
            <p>{t(lang, 'garmin.step3Desc')}</p>
          </div>

          <div className="vs-guide-step">
            <h4>{t(lang, 'garmin.step4Title')}</h4>
            <p>{t(lang, 'garmin.step4Desc')}</p>
          </div>

          {/* Zwift Click v2 Right-Side-Only Tip */}
          <div className="vs-alert vs-alert-amber">
            <div className="vs-alert-content">
              <div className="vs-alert-title">
                <span>{t(lang, 'shifter.rightOnlyBannerTitle')}</span>
              </div>
              <div className="vs-alert-body">
                {t(lang, 'shifter.rightOnlyBannerBody')}
              </div>
            </div>
          </div>

          {/* Option A: Direct Garmin Edge Zero-App Pure ERG */}
          <div className="vs-guide-step">
            <h4>
              <span className="vs-micro-badge" style={{ marginRight: 8 }}>
                {lang === 'zh-CN' ? '方案 A · 零 App' : 'Option A · Zero App'}
              </span>
              {t(lang, 'garmin.zeroAppTitle')}
            </h4>
            <div>
              <span className="vs-menu-chip">
                Training &gt; Smart Trainer &gt; Set Target Power / Follow a Workout
              </span>
            </div>
            <p>{t(lang, 'garmin.zeroAppDesc')}</p>
          </div>

          {/* Technical Notes */}
          <div className="vs-form-grid">
            <div className="vs-guide-step">
              <h4>{t(lang, 'garmin.noteSpeedTitle')}</h4>
              <p>{t(lang, 'garmin.noteSpeedDesc')}</p>
            </div>
            <div className="vs-guide-step">
              <h4>{t(lang, 'garmin.noteCiqTitle')}</h4>
              <p>{t(lang, 'garmin.noteCiqDesc')}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
