import type {
  ExportFormat,
  ExportedRideFile,
  RideMetrics,
  RideSample,
} from '../types';
import { encodeFitFile } from './fitEncoder';

export interface RideExportOptions {
  startTimeMs?: number;
  workoutName?: string;
}

const textEncoder = new TextEncoder();

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function formatFilenameTimestamp(timestampMs: number): string {
  const d = new Date(timestampMs);
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}` +
    `-${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}`
  );
}

/**
 * Builds a valid Garmin Training Center XML (`.tcx`) document for an indoor cycling ride.
 */
export function buildTcxXml(
  samples: readonly RideSample[],
  metrics: RideMetrics,
  options: RideExportOptions = {},
): string {
  const startTimeMs =
    options.startTimeMs ??
    (samples.length > 0 ? samples[0].timestampMs : Date.now());
  const startIso = new Date(startTimeMs).toISOString();
  // Approximate metabolic kcal from mechanical work (~1 kJ ≈ 1 kcal at ~24% gross efficiency)
  const calories = Math.max(0, Math.round(metrics.workKj));
  const maxSpeedMps =
    samples.length > 0
      ? Math.max(...samples.map((s) => s.speedKmh / 3.6))
      : 0;

  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<TrainingCenterDatabase',
    '  xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2"',
    '  xmlns:ns3="http://www.garmin.com/xmlschemas/ActivityExtension/v2"',
    '  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">',
    '  <Activities>',
    '    <Activity Sport="Biking">',
    `      <Id>${startIso}</Id>`,
    `      <Lap StartTime="${startIso}">`,
    `        <TotalTimeSeconds>${metrics.elapsedSec.toFixed(1)}</TotalTimeSeconds>`,
    `        <DistanceMeters>${metrics.distanceMeters.toFixed(2)}</DistanceMeters>`,
    `        <MaximumSpeed>${maxSpeedMps.toFixed(3)}</MaximumSpeed>`,
    `        <Calories>${calories}</Calories>`,
  ];

  if (metrics.avgHeartRateBpm !== null) {
    lines.push(
      '        <AverageHeartRateBpm>',
      `          <Value>${metrics.avgHeartRateBpm}</Value>`,
      '        </AverageHeartRateBpm>',
    );
  }
  if (metrics.maxHeartRateBpm !== null) {
    lines.push(
      '        <MaximumHeartRateBpm>',
      `          <Value>${metrics.maxHeartRateBpm}</Value>`,
      '        </MaximumHeartRateBpm>',
    );
  }

  lines.push(
    '        <Intensity>Active</Intensity>',
    `        <Cadence>${metrics.avgCadenceRpm}</Cadence>`,
    '        <TriggerMethod>Manual</TriggerMethod>',
    '        <Track>',
  );

  for (const s of samples) {
    const iso = new Date(s.timestampMs).toISOString();
    const speedMps = (s.speedKmh / 3.6).toFixed(3);
    lines.push('          <Trackpoint>');
    lines.push(`            <Time>${iso}</Time>`);
    lines.push(`            <DistanceMeters>${s.distanceMeters.toFixed(2)}</DistanceMeters>`);
    if (s.heartRateBpm !== null) {
      lines.push(
        '            <HeartRateBpm>',
        `              <Value>${Math.round(s.heartRateBpm)}</Value>`,
        '            </HeartRateBpm>',
      );
    }
    lines.push(`            <Cadence>${Math.round(s.cadenceRpm)}</Cadence>`);
    lines.push(
      '            <Extensions>',
      '              <ns3:TPX>',
      `                <ns3:Speed>${speedMps}</ns3:Speed>`,
      `                <ns3:Watts>${Math.round(s.powerWatts)}</ns3:Watts>`,
      '              </ns3:TPX>',
      '            </Extensions>',
      '          </Trackpoint>',
    );
  }

  lines.push(
    '        </Track>',
    '        <Extensions>',
    '          <ns3:LX>',
    `            <ns3:AvgWatts>${metrics.avgPowerWatts}</ns3:AvgWatts>`,
    `            <ns3:MaxWatts>${metrics.maxPowerWatts}</ns3:MaxWatts>`,
    '          </ns3:LX>',
    '        </Extensions>',
    '      </Lap>',
  );

  if (options.workoutName) {
    lines.push(`      <Notes>${escapeXml(options.workoutName)}</Notes>`);
  }

  lines.push(
    '      <Creator xsi:type="Device_t">',
    '        <Name>VeloShift</Name>',
    '        <UnitId>0</UnitId>',
    '        <ProductID>0</ProductID>',
    '        <Version>',
    '          <VersionMajor>1</VersionMajor>',
    '          <VersionMinor>0</VersionMinor>',
    '        </Version>',
    '      </Creator>',
    '    </Activity>',
    '  </Activities>',
    '</TrainingCenterDatabase>',
    '',
  );

  return lines.join('\n');
}

export function encodeTcxFile(
  samples: readonly RideSample[],
  metrics: RideMetrics,
  options: RideExportOptions = {},
): Uint8Array {
  return textEncoder.encode(buildTcxXml(samples, metrics, options));
}

export function buildCsvString(samples: readonly RideSample[]): string {
  const header =
    'timestamp_iso,elapsed_sec,power_watts,cadence_rpm,speed_kmh,heart_rate_bpm,distance_m,grade_pct,virtual_gear,mode';
  const rows = samples.map((s) =>
    [
      new Date(s.timestampMs).toISOString(),
      s.elapsedSec,
      s.powerWatts,
      s.cadenceRpm,
      s.speedKmh.toFixed(2),
      s.heartRateBpm === null ? '' : s.heartRateBpm,
      s.distanceMeters.toFixed(2),
      s.gradePct.toFixed(2),
      s.virtualGear,
      s.mode,
    ].join(','),
  );
  return [header, ...rows, ''].join('\n');
}

export function encodeCsvFile(samples: readonly RideSample[]): Uint8Array {
  return textEncoder.encode(buildCsvString(samples));
}

export function encodeJsonFile(
  samples: readonly RideSample[],
  metrics: RideMetrics,
  options: RideExportOptions = {},
): Uint8Array {
  const payload = {
    generator: 'VeloShift',
    exportedAt: new Date().toISOString(),
    workoutName: options.workoutName ?? null,
    metrics,
    samples,
  };
  return textEncoder.encode(JSON.stringify(payload, null, 2));
}

/**
 * Encodes a recorded ride into any supported `ExportFormat` (`fit`, `tcx`, `csv`, `json`).
 */
export function exportRideFile(
  format: ExportFormat,
  samples: readonly RideSample[],
  metrics: RideMetrics,
  options: RideExportOptions = {},
): ExportedRideFile {
  const startTimeMs =
    options.startTimeMs ??
    (samples.length > 0 ? samples[0].timestampMs : Date.now());
  const stamp = formatFilenameTimestamp(startTimeMs);

  switch (format) {
    case 'fit':
      return {
        filename: `veloshift-${stamp}.fit`,
        mimeType: 'application/octet-stream',
        format: 'fit',
        data: encodeFitFile(samples, metrics, { startTimeMs }),
        sampleCount: samples.length,
        metrics,
      };
    case 'tcx':
      return {
        filename: `veloshift-${stamp}.tcx`,
        mimeType: 'application/vnd.garmin.tcx+xml',
        format: 'tcx',
        data: encodeTcxFile(samples, metrics, {
          startTimeMs,
          workoutName: options.workoutName,
        }),
        sampleCount: samples.length,
        metrics,
      };
    case 'csv':
      return {
        filename: `veloshift-${stamp}.csv`,
        mimeType: 'text/csv;charset=utf-8',
        format: 'csv',
        data: encodeCsvFile(samples),
        sampleCount: samples.length,
        metrics,
      };
    case 'json':
      return {
        filename: `veloshift-${stamp}.json`,
        mimeType: 'application/json;charset=utf-8',
        format: 'json',
        data: encodeJsonFile(samples, metrics, {
          startTimeMs,
          workoutName: options.workoutName,
        }),
        sampleCount: samples.length,
        metrics,
      };
  }
}
