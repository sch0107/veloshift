import type {
  ActiveShiftEngine,
  ControlMode,
  ExportedRideFile,
  Language,
  ShifterPresetId,
} from '../types';

export interface PowerZoneInfo {
  zone: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  code: 'Z1' | 'Z2' | 'Z3' | 'Z4' | 'Z5' | 'Z6' | 'Z7';
  nameEn: string;
  nameZh: string;
  color: string;
  bg: string;
  border: string;
  pctFtp: number;
}

export const COGGAN_ZONES: readonly Omit<PowerZoneInfo, 'pctFtp'>[] = [
  {
    zone: 1,
    code: 'Z1',
    nameEn: 'Recovery',
    nameZh: '积极恢复',
    color: '#94a3b8',
    bg: 'rgba(148, 163, 184, 0.14)',
    border: 'rgba(148, 163, 184, 0.35)',
  },
  {
    zone: 2,
    code: 'Z2',
    nameEn: 'Endurance',
    nameZh: '有氧耐力',
    color: '#38bdf8',
    bg: 'rgba(56, 189, 248, 0.14)',
    border: 'rgba(56, 189, 248, 0.38)',
  },
  {
    zone: 3,
    code: 'Z3',
    nameEn: 'Tempo',
    nameZh: '节奏区',
    color: '#22c55e',
    bg: 'rgba(34, 197, 94, 0.14)',
    border: 'rgba(34, 197, 94, 0.38)',
  },
  {
    zone: 4,
    code: 'Z4',
    nameEn: 'Threshold',
    nameZh: '乳酸阈值',
    color: '#f59e0b',
    bg: 'rgba(245, 158, 11, 0.16)',
    border: 'rgba(245, 158, 11, 0.42)',
  },
  {
    zone: 5,
    code: 'Z5',
    nameEn: 'VO2max',
    nameZh: '最大摄氧',
    color: '#f97316',
    bg: 'rgba(249, 115, 22, 0.16)',
    border: 'rgba(249, 115, 22, 0.42)',
  },
  {
    zone: 6,
    code: 'Z6',
    nameEn: 'Anaerobic',
    nameZh: '无氧能力',
    color: '#ef4444',
    bg: 'rgba(239, 68, 68, 0.16)',
    border: 'rgba(239, 68, 68, 0.44)',
  },
  {
    zone: 7,
    code: 'Z7',
    nameEn: 'Neuromuscular',
    nameZh: '神经冲刺',
    color: '#d946ef',
    bg: 'rgba(217, 70, 239, 0.18)',
    border: 'rgba(217, 70, 239, 0.46)',
  },
] as const;

export function getPowerZoneByPct(pctFtp: number): PowerZoneInfo {
  const safePct = Number.isFinite(pctFtp) ? Math.max(0, pctFtp) : 0;
  let idx = 0;
  if (safePct > 150) idx = 6;
  else if (safePct > 120) idx = 5;
  else if (safePct > 105) idx = 4;
  else if (safePct > 90) idx = 3;
  else if (safePct > 75) idx = 2;
  else if (safePct >= 55) idx = 1;
  else idx = 0;

  return {
    ...COGGAN_ZONES[idx],
    pctFtp: Math.round(safePct),
  };
}

export function getPowerZone(watts: number, ftpWatts: number): PowerZoneInfo {
  const safeFtp = ftpWatts > 0 ? ftpWatts : 200;
  const pct = (Math.max(0, watts) / safeFtp) * 100;
  return getPowerZoneByPct(pct);
}

export function formatDuration(totalSeconds: number): string {
  const secs = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  if (h > 0) {
    return `${h}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

export function formatDistanceKm(meters: number): string {
  const km = Math.max(0, Number.isFinite(meters) ? meters : 0) / 1000;
  return km.toFixed(2);
}

export function formatPacketTime(timestampMs: number): string {
  const d = new Date(timestampMs);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  const ms = String(d.getMilliseconds()).padStart(3, '0');
  return `${hh}:${mm}:${ss}.${ms}`;
}

export function getEngineBadgeText(
  activeShiftEngine: ActiveShiftEngine,
  mode: ControlMode,
): string {
  if (mode === 'ERG') {
    return activeShiftEngine === 'NATIVE_ZVS' ? 'ZVS ERG' : 'FTMS ERG';
  }
  if (activeShiftEngine === 'NATIVE_ZVS') {
    return 'Native ZVS';
  }
  if (activeShiftEngine === 'FTMS_SIM') {
    return 'FTMS SIM';
  }
  return 'FTMS Curve';
}

export function getShifterPresetBadge(preset: ShifterPresetId, lang: Language): string {
  switch (preset) {
    case 'click_v2_right_only':
      return lang === 'zh-CN' ? 'Click v2 右手柄' : 'Click v2 Right-Only';
    case 'click_v2_dual':
      return lang === 'zh-CN' ? 'Click v2 双手柄' : 'Click v2 Dual';
    case 'click_v1':
      return 'Click v1';
    case 'zwift_ride':
      return 'Zwift Ride';
    case 'custom':
      return lang === 'zh-CN' ? '自定义按键' : 'Custom';
  }
}

export function triggerFileDownload(file: ExportedRideFile): void {
  const bytes = new Uint8Array(file.data.byteLength);
  bytes.set(file.data);
  const blob = new Blob([bytes], { type: file.mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = file.filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // ignore in test environments
    }
  }, 100);
}

export function isEditableElement(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

export function normalizeHexKey(key: string): string {
  const trimmed = key.trim().toLowerCase();
  if (trimmed.startsWith('0x')) {
    const parsed = Number.parseInt(trimmed, 16);
    if (!Number.isNaN(parsed)) {
      return `0x${parsed.toString(16)}`;
    }
  }
  return trimmed;
}
