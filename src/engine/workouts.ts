import type { WorkoutDefinition, WorkoutStep, WorkoutStepType } from '../types';

function sumStepDurations(steps: readonly WorkoutStep[]): number {
  return steps.reduce((acc, step) => acc + step.durationSec, 0);
}

function makeWorkout(
  id: string,
  name: string,
  description: string,
  steps: WorkoutStep[],
  author = 'VeloShift',
): WorkoutDefinition {
  return {
    id,
    name,
    description,
    author,
    totalDurationSec: sumStepDurations(steps),
    steps,
  };
}

function buildRampTestSteps(): WorkoutStep[] {
  const steps: WorkoutStep[] = [
    {
      id: 'ramp-warmup',
      name: 'Warmup',
      type: 'warmup',
      durationSec: 300,
      startFtpPct: 50,
      endFtpPct: 60,
      cadenceTargetRpm: 88,
    },
  ];
  for (let i = 0; i < 15; i++) {
    const pct = 66 + i * 6;
    steps.push({
      id: `ramp-step-${i + 1}`,
      name: `Step ${i + 1} (${pct}% FTP)`,
      type: 'interval',
      durationSec: 60,
      startFtpPct: pct,
      endFtpPct: pct,
      cadenceTargetRpm: 90,
    });
  }
  steps.push({
    id: 'ramp-cooldown',
    name: 'Cooldown',
    type: 'cooldown',
    durationSec: 300,
    startFtpPct: 55,
    endFtpPct: 40,
    cadenceTargetRpm: 82,
  });
  return steps;
}

function buildVo2MaxSteps(): WorkoutStep[] {
  const steps: WorkoutStep[] = [
    {
      id: 'vo2-warmup',
      name: 'Progressive Warmup',
      type: 'warmup',
      durationSec: 300,
      startFtpPct: 50,
      endFtpPct: 75,
      cadenceTargetRpm: 88,
    },
  ];
  for (let i = 1; i <= 4; i++) {
    steps.push({
      id: `vo2-on-${i}`,
      name: `VO2max #${i}`,
      type: 'interval',
      durationSec: 240,
      startFtpPct: 112,
      endFtpPct: 112,
      cadenceTargetRpm: 95,
    });
    steps.push({
      id: `vo2-off-${i}`,
      name: `Recovery #${i}`,
      type: 'recovery',
      durationSec: 240,
      startFtpPct: 55,
      endFtpPct: 55,
      cadenceTargetRpm: 85,
    });
  }
  steps.push({
    id: 'vo2-cooldown',
    name: 'Cooldown',
    type: 'cooldown',
    durationSec: 300,
    startFtpPct: 60,
    endFtpPct: 45,
    cadenceTargetRpm: 82,
  });
  return steps;
}

function buildHybridSprintSteps(): WorkoutStep[] {
  const steps: WorkoutStep[] = [
    {
      id: 'hybrid-warmup',
      name: 'Warmup',
      type: 'warmup',
      durationSec: 300,
      startFtpPct: 50,
      endFtpPct: 68,
      cadenceTargetRpm: 88,
    },
    {
      id: 'hybrid-base',
      name: 'ERG Aerobic Base',
      type: 'steady',
      durationSec: 240,
      startFtpPct: 70,
      endFtpPct: 70,
      cadenceTargetRpm: 90,
    },
  ];
  for (let i = 1; i <= 6; i++) {
    steps.push({
      id: `hybrid-sprint-${i}`,
      name: `Zwift Click Sprint #${i}`,
      type: 'freeride',
      durationSec: 20,
      startFtpPct: 140,
      endFtpPct: 140,
      forceFreeRide: true,
    });
    steps.push({
      id: `hybrid-erg-rec-${i}`,
      name: `ERG Aerobic Cruise #${i}`,
      type: 'recovery',
      durationSec: 160,
      startFtpPct: 68,
      endFtpPct: 68,
      cadenceTargetRpm: 88,
    });
  }
  steps.push({
    id: 'hybrid-cooldown',
    name: 'Cooldown',
    type: 'cooldown',
    durationSec: 180,
    startFtpPct: 62,
    endFtpPct: 45,
    cadenceTargetRpm: 80,
  });
  return steps;
}

/**
 * 5 curated built-in workouts covering Zone 2, Sweet Spot, VO2max, FTP Ramp Test,
 * and Hybrid ERG + Zwift Click Free-Shift Sprints.
 */
export const BUILTIN_WORKOUTS: WorkoutDefinition[] = [
  makeWorkout(
    'zone2-endurance-45',
    'Zone 2 Endurance (45 min)',
    'Steady aerobic base ride at 68% FTP with progressive warmup and cooldown.',
    [
      {
        id: 'z2-warmup',
        name: 'Warmup',
        type: 'warmup',
        durationSec: 300,
        startFtpPct: 50,
        endFtpPct: 65,
        cadenceTargetRpm: 86,
      },
      {
        id: 'z2-main',
        name: 'Zone 2 Aerobic Base',
        type: 'steady',
        durationSec: 2100,
        startFtpPct: 68,
        endFtpPct: 68,
        cadenceTargetRpm: 88,
      },
      {
        id: 'z2-cooldown',
        name: 'Cooldown',
        type: 'cooldown',
        durationSec: 300,
        startFtpPct: 65,
        endFtpPct: 45,
        cadenceTargetRpm: 82,
      },
    ],
  ),
  makeWorkout(
    'sweet-spot-2x15',
    'Sweet Spot 2×15 (50 min)',
    'Two 15-minute 88–92% FTP sweet spot blocks for high aerobic stimulus.',
    [
      {
        id: 'ss-warmup',
        name: 'Warmup',
        type: 'warmup',
        durationSec: 420,
        startFtpPct: 50,
        endFtpPct: 75,
        cadenceTargetRpm: 88,
      },
      {
        id: 'ss-block-1',
        name: 'Sweet Spot #1',
        type: 'interval',
        durationSec: 900,
        startFtpPct: 88,
        endFtpPct: 92,
        cadenceTargetRpm: 90,
      },
      {
        id: 'ss-recovery',
        name: 'Recovery',
        type: 'recovery',
        durationSec: 360,
        startFtpPct: 55,
        endFtpPct: 55,
        cadenceTargetRpm: 85,
      },
      {
        id: 'ss-block-2',
        name: 'Sweet Spot #2',
        type: 'interval',
        durationSec: 900,
        startFtpPct: 88,
        endFtpPct: 92,
        cadenceTargetRpm: 90,
      },
      {
        id: 'ss-cooldown',
        name: 'Cooldown',
        type: 'cooldown',
        durationSec: 420,
        startFtpPct: 65,
        endFtpPct: 45,
        cadenceTargetRpm: 82,
      },
    ],
  ),
  makeWorkout(
    'vo2max-4x4',
    'VO2max 4×4 (42 min)',
    'Four 4-minute 112% FTP intervals separated by 4-minute active recoveries.',
    buildVo2MaxSteps(),
  ),
  makeWorkout(
    'ftp-ramp-test',
    'FTP Ramp Test (25 min)',
    'Progressive +6% FTP/min ramp steps from 66% to 150% FTP to estimate threshold power.',
    buildRampTestSteps(),
  ),
  makeWorkout(
    'hybrid-erg-click-sprints',
    'Hybrid ERG + Zwift Click Sprints (30 min)',
    'ERG aerobic base interleaved with six 20s Free-Shift sprints where ERG automatically disengages for Zwift Click shifting.',
    buildHybridSprintSteps(),
  ),
];

/**
 * Computes the ERG target wattage at `stepElapsedSec` inside a workout step.
 * Returns `null` when the step is a Free Ride (`forceFreeRide: true` or `type === 'freeride'`).
 */
export function computeStepTargetWatts(
  step: WorkoutStep,
  stepElapsedSec: number,
  ftpWatts: number,
  biasPct = 100,
): number | null {
  if (step.forceFreeRide || step.type === 'freeride') {
    return null;
  }
  const safeDuration = step.durationSec > 0 ? step.durationSec : 1;
  const progress = Math.max(0, Math.min(1, stepElapsedSec / safeDuration));
  const ftpPct = step.startFtpPct + (step.endFtpPct - step.startFtpPct) * progress;
  const watts = (ftpPct / 100) * Math.max(1, ftpWatts) * (biasPct / 100);
  return Math.max(0, Math.round(watts));
}

// ---------------------------------------------------------------------------
// .ZWO (Zwift Workout XML) Parser
// ---------------------------------------------------------------------------

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function extractXmlTagText(xml: string, tagName: string): string | undefined {
  const re = new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)</${tagName}>`, 'i');
  const match = re.exec(xml);
  if (!match) return undefined;
  const inner = match[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim();
  return decodeXmlEntities(inner);
}

function parseXmlAttributes(attrString: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRe = /([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = attrRe.exec(attrString)) !== null) {
    attrs[m[1].toLowerCase()] = decodeXmlEntities(m[2] ?? m[3] ?? '');
  }
  return attrs;
}

function zwoPowerToFtpPct(raw: string | undefined, fallbackPct: number): number {
  if (raw === undefined || raw === '') return fallbackPct;
  const num = Number.parseFloat(raw);
  if (!Number.isFinite(num) || num < 0) return fallbackPct;
  // ZWO stores FTP ratios as decimals (e.g. 0.75 -> 75, 1.12 -> 112).
  // Values > 5 are treated defensively as already in percent.
  const pct = num <= 5 ? num * 100 : num;
  return Math.round(pct * 10) / 10;
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw === '') return fallback;
  const num = Math.round(Number.parseFloat(raw));
  return Number.isFinite(num) && num > 0 ? num : fallback;
}

function parseOptionalCadence(raw: string | undefined): number | undefined {
  if (raw === undefined || raw === '') return undefined;
  const num = Math.round(Number.parseFloat(raw));
  return Number.isFinite(num) && num > 0 ? num : undefined;
}

/**
 * Parses a Zwift `.zwo` XML workout string into a VeloShift `WorkoutDefinition`.
 * Supports `<Warmup>`, `<Cooldown>`, `<SteadyState>`, `<Ramp>`, `<FreeRide>`,
 * `<MaxEffort>`, and `<IntervalsT>`.
 */
export function parseZwoWorkout(
  xmlString: string,
  fallbackName = 'Imported ZWO Workout',
): WorkoutDefinition {
  const cleaned = xmlString.replace(/<!--[\s\S]*?-->/g, '');
  const name = extractXmlTagText(cleaned, 'name') || fallbackName;
  const description = extractXmlTagText(cleaned, 'description') || '';
  const author = extractXmlTagText(cleaned, 'author');

  const workoutMatch = /<workout\b[^>]*>([\s\S]*?)<\/workout>/i.exec(cleaned);
  const body = workoutMatch ? workoutMatch[1] : cleaned;

  const steps: WorkoutStep[] = [];
  const tagRe = /<([A-Za-z_][\w.-]*)\b([^>]*?)\/?>(?:\s*<\/\1>)?/g;
  let match: RegExpExecArray | null;
  let seq = 0;

  while ((match = tagRe.exec(body)) !== null) {
    const tagLower = match[1].toLowerCase();
    const attrs = parseXmlAttributes(match[2] ?? '');

    if (tagLower === 'warmup') {
      const durationSec = parsePositiveInt(attrs['duration'], 0);
      if (durationSec <= 0) continue;
      const startFtpPct = zwoPowerToFtpPct(
        attrs['powerlow'] ?? attrs['power'],
        50,
      );
      const endFtpPct = zwoPowerToFtpPct(
        attrs['powerhigh'] ?? attrs['power'],
        75,
      );
      seq += 1;
      steps.push({
        id: `zwo-step-${seq}`,
        name: 'Warmup',
        type: 'warmup',
        durationSec,
        startFtpPct,
        endFtpPct,
        cadenceTargetRpm: parseOptionalCadence(attrs['cadence']),
      });
    } else if (tagLower === 'cooldown') {
      const durationSec = parsePositiveInt(attrs['duration'], 0);
      if (durationSec <= 0) continue;
      const pLow = zwoPowerToFtpPct(attrs['powerlow'] ?? attrs['power'], 45);
      const pHigh = zwoPowerToFtpPct(attrs['powerhigh'] ?? attrs['power'], 65);
      // Cooldown ramps down from the higher percentage to the lower percentage
      // regardless of whether the exporting tool placed high in PowerLow or PowerHigh.
      const startFtpPct = Math.max(pLow, pHigh);
      const endFtpPct = Math.min(pLow, pHigh);
      seq += 1;
      steps.push({
        id: `zwo-step-${seq}`,
        name: 'Cooldown',
        type: 'cooldown',
        durationSec,
        startFtpPct,
        endFtpPct,
        cadenceTargetRpm: parseOptionalCadence(attrs['cadence']),
      });
    } else if (tagLower === 'steadystate') {
      const durationSec = parsePositiveInt(attrs['duration'], 0);
      if (durationSec <= 0) continue;
      const pct = zwoPowerToFtpPct(attrs['power'], 70);
      const type: WorkoutStepType =
        pct >= 95 ? 'interval' : pct < 60 ? 'recovery' : 'steady';
      seq += 1;
      steps.push({
        id: `zwo-step-${seq}`,
        name: `Steady ${pct}%`,
        type,
        durationSec,
        startFtpPct: pct,
        endFtpPct: pct,
        cadenceTargetRpm: parseOptionalCadence(attrs['cadence']),
      });
    } else if (tagLower === 'ramp') {
      const durationSec = parsePositiveInt(attrs['duration'], 0);
      if (durationSec <= 0) continue;
      const startFtpPct = zwoPowerToFtpPct(
        attrs['powerlow'] ?? attrs['power'],
        60,
      );
      const endFtpPct = zwoPowerToFtpPct(
        attrs['powerhigh'] ?? attrs['power'],
        100,
      );
      seq += 1;
      steps.push({
        id: `zwo-step-${seq}`,
        name: `Ramp ${startFtpPct}%→${endFtpPct}%`,
        type: endFtpPct >= startFtpPct ? 'interval' : 'cooldown',
        durationSec,
        startFtpPct,
        endFtpPct,
        cadenceTargetRpm: parseOptionalCadence(attrs['cadence']),
      });
    } else if (tagLower === 'freeride' || tagLower === 'maxeffort') {
      const durationSec = parsePositiveInt(attrs['duration'], 0);
      if (durationSec <= 0) continue;
      seq += 1;
      steps.push({
        id: `zwo-step-${seq}`,
        name: tagLower === 'maxeffort' ? 'Max Effort' : 'Free Ride',
        type: 'freeride',
        durationSec,
        startFtpPct: 0,
        endFtpPct: 0,
        cadenceTargetRpm: parseOptionalCadence(attrs['cadence']),
        forceFreeRide: true,
      });
    } else if (tagLower === 'intervalst') {
      const repeat = parsePositiveInt(attrs['repeat'], 1);
      const onDuration = parsePositiveInt(attrs['onduration'], 0);
      const offDuration = parsePositiveInt(attrs['offduration'], 0);
      const onPct = zwoPowerToFtpPct(attrs['onpower'], 105);
      const offPct = zwoPowerToFtpPct(attrs['offpower'], 55);
      const onCadence = parseOptionalCadence(attrs['cadence']);
      const offCadence = parseOptionalCadence(attrs['cadenceresting']);

      for (let i = 1; i <= repeat; i++) {
        if (onDuration > 0) {
          seq += 1;
          steps.push({
            id: `zwo-step-${seq}`,
            name: `Interval #${i} (${onPct}%)`,
            type: 'interval',
            durationSec: onDuration,
            startFtpPct: onPct,
            endFtpPct: onPct,
            cadenceTargetRpm: onCadence,
          });
        }
        if (offDuration > 0) {
          seq += 1;
          steps.push({
            id: `zwo-step-${seq}`,
            name: `Recovery #${i} (${offPct}%)`,
            type: 'recovery',
            durationSec: offDuration,
            startFtpPct: offPct,
            endFtpPct: offPct,
            cadenceTargetRpm: offCadence,
          });
        }
      }
    }
  }

  if (steps.length === 0) {
    throw new Error('ZWO file contains no valid workout steps.');
  }

  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

  return {
    id: `zwo-${slug || 'imported'}`,
    name,
    description,
    author,
    totalDurationSec: sumStepDurations(steps),
    steps,
  };
}

// ---------------------------------------------------------------------------
// .MRC / .ERG Course Data Parser
// ---------------------------------------------------------------------------

/**
 * Parses a `.mrc` (percentage of FTP) or `.erg` (absolute watts) workout file.
 */
export function parseMrcOrErgWorkout(
  text: string,
  filename: string,
  ftpWatts = 250,
): WorkoutDefinition {
  const lines = text.split(/\r?\n/);
  let section: 'none' | 'header' | 'data' = 'none';

  let headerName = '';
  let headerDescription = '';
  let headerFtp: number | null = null;
  let isErgByHeader: boolean | null = null;
  const points: Array<{ minutes: number; value: number }> = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const upper = line.toUpperCase();

    if (upper === '[COURSE HEADER]') {
      section = 'header';
      continue;
    }
    if (upper === '[END COURSE HEADER]') {
      section = 'none';
      continue;
    }
    if (upper === '[COURSE DATA]') {
      section = 'data';
      continue;
    }
    if (upper === '[END COURSE DATA]') {
      section = 'none';
      continue;
    }

    if (section === 'header') {
      if (upper.startsWith('FILE NAME')) {
        headerName = line.split('=').slice(1).join('=').trim();
      } else if (upper.startsWith('DESCRIPTION')) {
        headerDescription = line.split('=').slice(1).join('=').trim();
      } else if (upper.startsWith('FTP')) {
        const parsed = Number.parseFloat(line.split('=').slice(1).join('=').trim());
        if (Number.isFinite(parsed) && parsed > 0) {
          headerFtp = parsed;
        }
      } else if (upper.includes('MINUTES') && upper.includes('WATTS')) {
        isErgByHeader = true;
      } else if (upper.includes('MINUTES') && upper.includes('PERCENT')) {
        isErgByHeader = false;
      }
    } else if (section === 'data') {
      const parts = line.split(/\s+/);
      if (parts.length < 2) continue;
      const minutes = Number.parseFloat(parts[0]);
      const value = Number.parseFloat(parts[1]);
      if (Number.isFinite(minutes) && Number.isFinite(value)) {
        points.push({ minutes, value });
      }
    }
  }

  if (points.length < 2) {
    throw new Error('MRC/ERG file must contain at least two [COURSE DATA] points.');
  }

  const extIsErg = filename.toLowerCase().endsWith('.erg');
  const isErg = isErgByHeader !== null ? isErgByHeader : extIsErg;
  const effectiveFtp = Math.max(1, headerFtp ?? ftpWatts);

  const toPct = (val: number): number => {
    const pct = isErg ? (val / effectiveFtp) * 100 : val;
    return Math.round(Math.max(0, pct) * 10) / 10;
  };

  const rawSegments: Array<{
    durationSec: number;
    startFtpPct: number;
    endFtpPct: number;
  }> = [];

  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const dtMin = p1.minutes - p0.minutes;
    if (dtMin <= 0) continue;
    const durationSec = Math.round(dtMin * 60);
    if (durationSec <= 0) continue;
    rawSegments.push({
      durationSec,
      startFtpPct: toPct(p0.value),
      endFtpPct: toPct(p1.value),
    });
  }

  if (rawSegments.length === 0) {
    throw new Error('MRC/ERG file contains no positive-duration segments.');
  }

  const steps: WorkoutStep[] = rawSegments.map((seg, idx) => {
    const isFirst = idx === 0;
    const isLast = idx === rawSegments.length - 1;
    let type: WorkoutStepType;

    if (seg.startFtpPct !== seg.endFtpPct) {
      if (isFirst && seg.endFtpPct > seg.startFtpPct) {
        type = 'warmup';
      } else if (isLast && seg.endFtpPct < seg.startFtpPct) {
        type = 'cooldown';
      } else {
        type = 'interval';
      }
    } else if (seg.startFtpPct >= 95) {
      type = 'interval';
    } else if (seg.startFtpPct < 60) {
      type = 'recovery';
    } else {
      type = 'steady';
    }

    const label =
      seg.startFtpPct === seg.endFtpPct
        ? `Block ${idx + 1} (${seg.startFtpPct}%)`
        : `Ramp ${idx + 1} (${seg.startFtpPct}%→${seg.endFtpPct}%)`;

    return {
      id: `${isErg ? 'erg' : 'mrc'}-step-${idx + 1}`,
      name: label,
      type,
      durationSec: seg.durationSec,
      startFtpPct: seg.startFtpPct,
      endFtpPct: seg.endFtpPct,
    };
  });

  const baseFilename = filename.replace(/\.[^.]+$/, '');
  const name = headerName || baseFilename || 'Imported Workout';
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

  return {
    id: `${isErg ? 'erg' : 'mrc'}-${slug || 'imported'}`,
    name,
    description: headerDescription,
    totalDurationSec: sumStepDurations(steps),
    steps,
  };
}

// ---------------------------------------------------------------------------
// Unified Workout File Dispatcher
// ---------------------------------------------------------------------------

/**
 * Parses `.zwo`, `.mrc`, `.erg`, or `.json` workout file contents into a `WorkoutDefinition`.
 */
export function parseWorkoutFile(
  filename: string,
  content: string,
  ftpWatts = 250,
): WorkoutDefinition {
  const lower = filename.toLowerCase().trim();
  const trimmed = content.trim();

  if (lower.endsWith('.zwo') || lower.endsWith('.xml')) {
    return parseZwoWorkout(trimmed, filename.replace(/\.[^.]+$/, ''));
  }
  if (lower.endsWith('.mrc') || lower.endsWith('.erg')) {
    return parseMrcOrErgWorkout(trimmed, filename, ftpWatts);
  }
  if (lower.endsWith('.json')) {
    const parsed = JSON.parse(trimmed) as Partial<WorkoutDefinition>;
    if (!parsed || !Array.isArray(parsed.steps) || parsed.steps.length === 0) {
      throw new Error('JSON workout must include a non-empty steps array.');
    }
    const steps: WorkoutStep[] = parsed.steps.map((s, idx) => ({
      id: s.id || `json-step-${idx + 1}`,
      name: s.name || `Step ${idx + 1}`,
      type: s.type || 'steady',
      durationSec: Math.max(1, Math.round(Number(s.durationSec) || 60)),
      startFtpPct: Number(s.startFtpPct ?? 70),
      endFtpPct: Number(s.endFtpPct ?? s.startFtpPct ?? 70),
      cadenceTargetRpm: s.cadenceTargetRpm,
      forceFreeRide: s.forceFreeRide,
    }));
    return {
      id: parsed.id || `json-${Date.now()}`,
      name: parsed.name || filename.replace(/\.[^.]+$/, ''),
      description: parsed.description || '',
      author: parsed.author,
      totalDurationSec: sumStepDurations(steps),
      steps,
    };
  }

  // Content-sniff fallback for extensionless files.
  if (trimmed.startsWith('<')) {
    return parseZwoWorkout(trimmed, filename);
  }
  if (trimmed.toUpperCase().includes('[COURSE DATA]')) {
    return parseMrcOrErgWorkout(trimmed, filename, ftpWatts);
  }
  if (trimmed.startsWith('{')) {
    return parseWorkoutFile(`${filename}.json`, trimmed, ftpWatts);
  }

  throw new Error(`Unsupported workout format: ${filename}`);
}
