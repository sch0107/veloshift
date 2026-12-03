import { useState } from 'react';
import type {
  AppState,
  ExportFormat,
  ITrainerController,
  Language,
} from '../types';
import { t } from '../i18n';
import {
  formatDistanceKm,
  formatDuration,
  triggerFileDownload,
} from './utils';

export interface ExportModalProps {
  isOpen: boolean;
  state: AppState;
  lang: Language;
  controller: ITrainerController;
  onClose: () => void;
}

export function ExportModal({
  isOpen,
  state,
  lang,
  controller,
  onClose,
}: ExportModalProps) {
  const [lastExportMsg, setLastExportMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const { rideMetrics } = state;

  const handleExport = (format: ExportFormat) => {
    const exported = controller.finishAndExport(format);
    triggerFileDownload(exported);
    setLastExportMsg(
      lang === 'zh-CN'
        ? `已导出 ${exported.filename}（${exported.sampleCount} 条采样）`
        : `Exported ${exported.filename} (${exported.sampleCount} samples)`,
    );
  };

  return (
    <div
      className="vs-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      data-testid="export-modal-backdrop"
    >
      <div
        className="vs-modal vs-modal-sm"
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-modal-title"
        data-testid="export-modal"
      >
        <div className="vs-modal-header">
          <h2 id="export-modal-title" className="vs-modal-title">
            {t(lang, 'ride.exportTitle')}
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
          {/* Ride Summary Grid */}
          <div className="vs-summary-grid tabular-nums">
            <div className="vs-summary-box">
              <span>{t(lang, 'metric.elapsed')}</span>
              <strong>{formatDuration(rideMetrics.elapsedSec)}</strong>
            </div>
            <div className="vs-summary-box">
              <span>{t(lang, 'metric.distance')}</span>
              <strong>
                {formatDistanceKm(rideMetrics.distanceMeters)}{' '}
                {t(lang, 'metric.kmUnit')}
              </strong>
            </div>
            <div className="vs-summary-box">
              <span>{t(lang, 'metric.avgPower')}</span>
              <strong>{Math.round(rideMetrics.avgPowerWatts)} W</strong>
            </div>
            <div className="vs-summary-box">
              <span>{t(lang, 'metric.np')}</span>
              <strong>{Math.round(rideMetrics.normalizedPowerWatts)} W</strong>
            </div>
            <div className="vs-summary-box">
              <span>
                {t(lang, 'metric.if')} / {t(lang, 'metric.tss')}
              </span>
              <strong>
                {rideMetrics.intensityFactor.toFixed(2)} /{' '}
                {Math.round(rideMetrics.tss)}
              </strong>
            </div>
            <div className="vs-summary-box">
              <span>{t(lang, 'metric.work')}</span>
              <strong>
                {Math.round(rideMetrics.workKj)} {t(lang, 'metric.kjUnit')}
              </strong>
            </div>
            <div className="vs-summary-box">
              <span>{t(lang, 'metric.avgCadence')}</span>
              <strong>
                {Math.round(rideMetrics.avgCadenceRpm)}{' '}
                {t(lang, 'metric.rpmUnit')}
              </strong>
            </div>
            <div className="vs-summary-box">
              <span>{t(lang, 'metric.avgHr')}</span>
              <strong>
                {rideMetrics.avgHeartRateBpm !== null
                  ? `${Math.round(rideMetrics.avgHeartRateBpm)} BPM`
                  : '--'}
              </strong>
            </div>
            <div className="vs-summary-box">
              <span>{t(lang, 'metric.maxHr')}</span>
              <strong>
                {rideMetrics.maxHeartRateBpm !== null
                  ? `${Math.round(rideMetrics.maxHeartRateBpm)} BPM`
                  : '--'}
              </strong>
            </div>
          </div>

          {lastExportMsg && (
            <div
              className="vs-alert vs-alert-cyan"
              role="status"
              data-testid="export-success-msg"
            >
              <span style={{ fontSize: '0.82rem', fontWeight: 700 }}>
                {lastExportMsg}
              </span>
            </div>
          )}

          {/* Download Action Buttons */}
          <div className="vs-export-actions">
            <button
              type="button"
              className="vs-btn vs-btn-primary"
              onClick={() => handleExport('fit')}
              data-testid="export-fit-btn"
            >
              {t(lang, 'ride.exportFit')}
            </button>
            <button
              type="button"
              className="vs-btn"
              onClick={() => handleExport('tcx')}
              data-testid="export-tcx-btn"
            >
              {t(lang, 'ride.exportTcx')}
            </button>
            <button
              type="button"
              className="vs-btn"
              onClick={() => handleExport('csv')}
              data-testid="export-csv-btn"
            >
              {t(lang, 'ride.exportCsv')}
            </button>
            <button
              type="button"
              className="vs-btn"
              onClick={() => handleExport('json')}
              data-testid="export-json-btn"
            >
              {t(lang, 'ride.exportJson')}
            </button>
          </div>

          <div className="vs-alert vs-alert-amber">
            <div className="vs-alert-body">
              {t(lang, 'ride.exportGarminNote')}
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
            }}
          >
            <button
              type="button"
              className="vs-btn vs-btn-danger"
              onClick={() => {
                controller.resetRide();
                setLastExportMsg(null);
              }}
              data-testid="reset-ride-btn"
            >
              {t(lang, 'ride.resetRide')}
            </button>
            <button type="button" className="vs-btn" onClick={onClose}>
              {lang === 'zh-CN' ? '完成' : 'Done'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
