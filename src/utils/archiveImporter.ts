import { gunzipSync, unzipSync } from 'fflate';
import type { SportCategory, UnifiedActivity } from '../types';
import {
  DEFAULT_WORKER_THRESHOLDS,
  parseWorkoutFileInWorker,
  type WorkerAthleteThresholds,
} from '../workers/activityWorkerClient';

export interface ExtractedWorkoutEntry {
  fileName: string;
  extension: 'fit' | 'gpx' | 'tcx' | 'json';
  bytes: Uint8Array;
}

export interface ArchiveCsvRow {
  activityId: string;
  dateIso: string;
  name: string;
  sportType: string;
  description: string;
  gearName: string;
  distanceMeters: number;
  movingTimeSecs: number;
  elapsedTimeSecs: number;
  elevationGainMeters: number;
  avgHr: number;
  maxHr: number;
  avgCadence: number;
  rpe: number | null;
  temperatureC: number | null;
  fileName: string;
}

export interface ArchiveImportProgress {
  processed: number;
  total: number;
  importedCount: number;
  skippedCount: number;
  currentFileName: string;
}

export interface ArchiveImportResult {
  importedActivities: UnifiedActivity[];
  skippedFiles: { fileName: string; reason: string }[];
  totalDiscovered: number;
  csvEnrichedCount?: number;
  csvOnlySynthesizedCount?: number;
}

/**
 * RFC-4180 CSV parser handling quoted fields, embedded commas, newlines, and escaped `""` quotes.
 */
export function parseRfc4180Csv(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  const text = csvText.replace(/^\uFEFF/, '');

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i += 1;
      row.push(field);
      if (row.some((c) => c.trim().length > 0)) rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      if (row.some((c) => c.trim().length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  row.push(field);
  if (row.some((c) => c.trim().length > 0)) rows.push(row);
  return rows;
}

function mapCsvSportType(raw: string): { sport: SportCategory; subType: UnifiedActivity['subType'] } {
  const low = raw.toLowerCase();
  if (low.includes('ride') || low.includes('cycl') || low.includes('bike')) {
    return { sport: 'Cycling', subType: low.includes('virtual') ? 'Virtual Cycling' : 'Road' };
  }
  if (low.includes('swim')) return { sport: 'Swimming', subType: 'Pool' };
  if (low.includes('hike')) return { sport: 'Multisport', subType: 'Hiking' };
  if (low.includes('walk')) return { sport: 'Multisport', subType: 'Walking' };
  if (low.includes('weight') || low.includes('strength')) return { sport: 'Strength', subType: 'Gym' };
  if (low.includes('trail')) return { sport: 'Running', subType: 'Trail' };
  if (low.includes('track')) return { sport: 'Running', subType: 'Track' };
  return { sport: 'Running', subType: 'Road' };
}

function normalizeCsvDateIso(rawDate: string): string {
  const trimmed = String(rawDate || '').trim();
  if (!trimmed) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 19);
  const parsed = Date.parse(trimmed);
  if (!Number.isNaN(parsed)) return new Date(parsed).toISOString().slice(0, 19);
  return '';
}

/**
 * Parses a Strava / MeetReady companion `activities.csv` into normalized rows for enrichment
 * and historical summary synthesis of CSV-only rows lacking raw `.fit`/`.tcx`/`.gpx` files.
 */
export function parseCompanionActivitiesCsv(csvText: string): ArchiveCsvRow[] {
  const table = parseRfc4180Csv(csvText);
  if (table.length < 2) return [];
  const header = table[0].map((h) => h.trim().toLowerCase());
  const colIdx = (...candidates: string[]): number => {
    for (const c of candidates) {
      const exact = header.indexOf(c.toLowerCase());
      if (exact >= 0) return exact;
    }
    return header.findIndex((h) => candidates.some((c) => h.includes(c.toLowerCase())));
  };

  const iId = colIdx('activity id', 'id');
  const iDate = colIdx('activity date', 'date');
  const iName = colIdx('activity name', 'name', 'title');
  const iType = colIdx('activity type', 'type', 'sport');
  const iDesc = colIdx('activity description', 'description', 'notes');
  const iGear = colIdx('activity gear', 'gear');
  const iDist = colIdx('distance');
  const iMov = colIdx('moving time');
  const iElap = colIdx('elapsed time');
  const iElev = colIdx('elevation gain');
  const iHr = colIdx('average heart rate', 'avg hr');
  const iMaxHr = colIdx('max heart rate');
  const iCad = colIdx('average cadence', 'cadence');
  const iRpe = colIdx('perceived exertion', 'rpe');
  const iTemp = colIdx('average temperature', 'temperature');
  const iFile = colIdx('filename', 'file');

  const out: ArchiveCsvRow[] = [];
  for (let r = 1; r < table.length; r++) {
    const row = table[r];
    const dateIso = iDate >= 0 ? normalizeCsvDateIso(row[iDate] || '') : '';
    if (!dateIso) continue;
    const rawDist = Number(iDist >= 0 ? row[iDist] : 0) || 0;
    // Strava bulk CSV stores Distance in km for floats < 500 or meters for large values
    const distMeters =
      rawDist > 0 && rawDist < 400 && (header[iDist] || '').includes('distance')
        ? rawDist * 1000
        : rawDist;
    const rawTemp = iTemp >= 0 && row[iTemp]?.trim() !== '' ? Number(row[iTemp]) : NaN;
    const rawRpe = iRpe >= 0 && row[iRpe]?.trim() !== '' ? Number(row[iRpe]) : NaN;
    out.push({
      activityId: iId >= 0 ? String(row[iId] || '').trim() : `csv-${r}`,
      dateIso,
      name: (iName >= 0 ? String(row[iName] || '').trim() : '') || 'Historical Activity',
      sportType: iType >= 0 ? String(row[iType] || '').trim() : 'Run',
      description: iDesc >= 0 ? String(row[iDesc] || '').trim() : '',
      gearName: iGear >= 0 ? String(row[iGear] || '').trim() : '',
      distanceMeters: Math.max(0, Math.round(distMeters)),
      movingTimeSecs: Math.max(0, Math.round(Number(iMov >= 0 ? row[iMov] : 0) || 0)),
      elapsedTimeSecs: Math.max(0, Math.round(Number(iElap >= 0 ? row[iElap] : 0) || 0)),
      elevationGainMeters: Math.max(0, Math.round(Number(iElev >= 0 ? row[iElev] : 0) || 0)),
      avgHr: Math.max(0, Math.round(Number(iHr >= 0 ? row[iHr] : 0) || 0)),
      maxHr: Math.max(0, Math.round(Number(iMaxHr >= 0 ? row[iMaxHr] : 0) || 0)),
      avgCadence: Math.max(0, Math.round(Number(iCad >= 0 ? row[iCad] : 0) || 0)),
      rpe: Number.isFinite(rawRpe) && rawRpe >= 1 && rawRpe <= 10 ? Math.round(rawRpe) : null,
      temperatureC: Number.isFinite(rawTemp) ? rawTemp : null,
      fileName: iFile >= 0 ? String(row[iFile] || '').split('/').pop()?.replace(/\.gz$/i, '') || '' : '',
    });
  }
  return out;
}

function buildSummaryActivityFromCsvRow(row: ArchiveCsvRow): UnifiedActivity {
  const { sport, subType } = mapCsvSportType(row.sportType);
  const durSecs = row.movingTimeSecs > 0 ? row.movingTimeSecs : row.elapsedTimeSecs || 0;
  const avgSpeedMps = durSecs > 0 && row.distanceMeters > 0 ? row.distanceMeters / durSecs : 0;
  const paceSecsKm = sport === 'Running' && avgSpeedMps > 0 ? 1000 / avgSpeedMps : undefined;
  const tempNote =
    row.temperatureC !== null ? `${Math.round((row.temperatureC * 9) / 5 + 32)}°F` : '';
  const combinedNotes = [row.description, tempNote].filter(Boolean).join(' · ').slice(0, 600);
  const idClean = row.activityId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || row.dateIso.slice(0, 10);

  return {
    id: `csv-archive-${idClean}`,
    sourceBadges: ['Self-Logged'],
    name: row.name,
    sportCategory: sport,
    subType,
    environment: subType === 'Virtual Cycling' || subType === 'Pool' ? 'INDOOR' : 'OUTDOOR',
    startDateLocal: row.dateIso.length === 10 ? `${row.dateIso}T07:00:00` : row.dateIso,
    distanceMeters: row.distanceMeters,
    movingTimeSecs: durSecs,
    elevationGainMeters: row.elevationGainMeters,
    avgHr: row.avgHr,
    maxHr: row.maxHr,
    ...(row.avgCadence > 0 ? { avgCadence: row.avgCadence } : {}),
    ...(paceSecsKm ? { gapPaceSecsPerKm: Math.round(paceSecsKm * 10) / 10 } : {}),
    ...(row.gearName ? { gearName: row.gearName } : {}),
    trainingLoad: Math.max(1, Math.round((durSecs / 3600) * 55)),
    intensityFactor: 0.75,
    aerobicDecouplingPct: 0,
    efficiencyFactor: 0,
    firstHalfEf: 0,
    secondHalfEf: 0,
    variabilityIndex: 1,
    zoneSecs: { hr: [] },
    stravaPrCount: 0,
    segmentEfforts: [],
    ...(combinedNotes || row.rpe !== null
      ? {
          quickLog: {
            rpe: row.rpe ?? 5,
            feelRating: 'NORMAL',
            notes: combinedNotes,
            loggedAt: new Date().toISOString(),
          },
        }
      : {}),
  };
}

function detectSupportedExtension(
  rawPath: string
): { cleanName: string; ext: 'fit' | 'gpx' | 'tcx' | 'json'; isGzipped: boolean } | null {
  const base = rawPath.split('/').pop() || rawPath;
  if (!base || base.startsWith('.') || base.startsWith('__MACOSX')) return null;
  const lower = base.toLowerCase();

  if (lower.endsWith('.fit.gz')) {
    return { cleanName: base.slice(0, -3), ext: 'fit', isGzipped: true };
  }
  if (lower.endsWith('.gpx.gz')) {
    return { cleanName: base.slice(0, -3), ext: 'gpx', isGzipped: true };
  }
  if (lower.endsWith('.tcx.gz')) {
    return { cleanName: base.slice(0, -3), ext: 'tcx', isGzipped: true };
  }
  if (lower.endsWith('.fit')) {
    return { cleanName: base, ext: 'fit', isGzipped: false };
  }
  if (lower.endsWith('.gpx')) {
    return { cleanName: base, ext: 'gpx', isGzipped: false };
  }
  if (lower.endsWith('.tcx')) {
    return { cleanName: base, ext: 'tcx', isGzipped: false };
  }
  return null;
}

function extractEntriesAndCsvFromBytes(
  fileName: string,
  rawBytes: Uint8Array,
  maxDepth = 2
): { entries: ExtractedWorkoutEntry[]; csvRows: ArchiveCsvRow[] } {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('activities.csv') || lower.endsWith('.csv')) {
    const csvText = new TextDecoder('utf-8').decode(rawBytes);
    return { entries: [], csvRows: parseCompanionActivitiesCsv(csvText) };
  }

  if (lower.endsWith('.zip') && maxDepth > 0) {
    const entriesObj = unzipSync(rawBytes);
    const outEntries: ExtractedWorkoutEntry[] = [];
    const outCsv: ArchiveCsvRow[] = [];
    for (const [entryPath, entryBytes] of Object.entries(entriesObj)) {
      if (!entryBytes || entryBytes.length === 0) continue;
      if (entryPath.includes('__MACOSX/')) continue;

      if (entryPath.toLowerCase().endsWith('.zip') && maxDepth > 1) {
        const nested = extractEntriesAndCsvFromBytes(entryPath, entryBytes, maxDepth - 1);
        outEntries.push(...nested.entries);
        outCsv.push(...nested.csvRows);
        continue;
      }

      if (entryPath.toLowerCase().endsWith('activities.csv')) {
        const csvText = new TextDecoder('utf-8').decode(entryBytes);
        outCsv.push(...parseCompanionActivitiesCsv(csvText));
        continue;
      }

      const detected = detectSupportedExtension(entryPath);
      if (!detected) continue;

      try {
        const payload = detected.isGzipped ? gunzipSync(entryBytes) : entryBytes;
        if (payload.length > 0) {
          outEntries.push({
            fileName: detected.cleanName,
            extension: detected.ext,
            bytes: payload,
          });
        }
      } catch {
        // skip corrupt inner archive entry
      }
    }
    return { entries: outEntries, csvRows: outCsv };
  }

  const detected = detectSupportedExtension(fileName);
  if (!detected) return { entries: [], csvRows: [] };
  const payload = detected.isGzipped ? gunzipSync(rawBytes) : rawBytes;
  return {
    entries: [
      {
        fileName: detected.cleanName,
        extension: detected.ext,
        bytes: payload,
      },
    ],
    csvRows: [],
  };
}

/**
 * Pure extractor: unpacks a `.zip`, `.fit.gz`, `.gpx.gz`, `.tcx.gz`, or raw `.fit`/`.gpx`/`.tcx`
 * buffer into normalized `ExtractedWorkoutEntry` payloads (including nested `.zip` and `.gz` entries
 * common in Garmin DI-Connect and Strava bulk exports).
 */
export function extractWorkoutEntriesFromArchiveBytes(
  fileName: string,
  rawBytes: Uint8Array,
  maxDepth = 2
): ExtractedWorkoutEntry[] {
  return extractEntriesAndCsvFromBytes(fileName, rawBytes, maxDepth).entries;
}

/**
 * Batch-imports one or more `.zip`, `.fit`, `.fit.gz`, `.gpx`, `.gpx.gz`, `.tcx`, or companion `activities.csv`
 * files via the background Web Worker, enriching matched telemetry files with CSV titles, gear, notes, temp,
 * and RPE, and synthesizing summary rows for CSV-only historical records.
 */
export async function importWorkoutFilesOrArchive(params: {
  files: File[];
  existingActivities?: UnifiedActivity[];
  thresholds?: WorkerAthleteThresholds;
  overrideSport?: SportCategory;
  onProgress?: (progress: ArchiveImportProgress) => void;
}): Promise<ArchiveImportResult> {
  const {
    files,
    existingActivities = [],
    thresholds = DEFAULT_WORKER_THRESHOLDS,
    overrideSport,
    onProgress,
  } = params;

  const allEntries: ExtractedWorkoutEntry[] = [];
  const allCsvRows: ArchiveCsvRow[] = [];
  for (const file of files) {
    const buf = new Uint8Array(await file.arrayBuffer());
    const extracted = extractEntriesAndCsvFromBytes(file.name, buf);
    allEntries.push(...extracted.entries);
    allCsvRows.push(...extracted.csvRows);
  }

  const csvByFileName = new Map<string, ArchiveCsvRow>();
  const csvByDateDist = new Map<string, ArchiveCsvRow>();
  const matchedCsvRows = new Set<ArchiveCsvRow>();
  for (const row of allCsvRows) {
    if (row.fileName) csvByFileName.set(row.fileName.toLowerCase(), row);
    const dk = `${row.dateIso.slice(0, 10)}:${Math.round(row.distanceMeters / 150)}`;
    if (!csvByDateDist.has(dk)) csvByDateDist.set(dk, row);
  }

  const seenFingerprints = new Set<string>(
    existingActivities.map(
      (a) => `${(a.startDateLocal || '').slice(0, 16)}:${Math.round((a.distanceMeters || 0) / 50)}`
    )
  );

  const importedActivities: UnifiedActivity[] = [];
  const skippedFiles: { fileName: string; reason: string }[] = [];
  let csvEnrichedCount = 0;

  for (let i = 0; i < allEntries.length; i++) {
    const entry = allEntries[i];
    onProgress?.({
      processed: i,
      total: allEntries.length,
      importedCount: importedActivities.length,
      skippedCount: skippedFiles.length,
      currentFileName: entry.fileName,
    });

    try {
      const fileObj =
        entry.extension === 'fit'
          ? new File([entry.bytes.slice()], entry.fileName, {
              type: 'application/octet-stream',
            })
          : new TextDecoder('utf-8').decode(entry.bytes);

      const { activity } = await parseWorkoutFileInWorker(
        fileObj,
        typeof fileObj === 'string' ? entry.fileName : thresholds,
        overrideSport
      );

      const fp = `${(activity.startDateLocal || '').slice(0, 16)}:${Math.round((activity.distanceMeters || 0) / 50)}`;
      if (seenFingerprints.has(fp)) {
        skippedFiles.push({ fileName: entry.fileName, reason: 'Duplicate workout timestamp' });
        continue;
      }

      const dk = `${(activity.startDateLocal || '').slice(0, 10)}:${Math.round((activity.distanceMeters || 0) / 150)}`;
      const csvMatch = csvByFileName.get(entry.fileName.toLowerCase()) || csvByDateDist.get(dk);
      if (csvMatch) {
        matchedCsvRows.add(csvMatch);
        csvEnrichedCount += 1;
        if (csvMatch.name) activity.name = csvMatch.name;
        if (csvMatch.gearName) activity.gearName = csvMatch.gearName;
        const tempNote =
          csvMatch.temperatureC !== null
            ? `${Math.round((csvMatch.temperatureC * 9) / 5 + 32)}°F`
            : '';
        const mergedNotes = [activity.quickLog?.notes, csvMatch.description, tempNote]
          .filter(Boolean)
          .join(' · ')
          .slice(0, 600);
        if (mergedNotes || csvMatch.rpe !== null) {
          activity.quickLog = {
            rpe: csvMatch.rpe ?? activity.quickLog?.rpe ?? 5,
            feelRating: activity.quickLog?.feelRating || 'NORMAL',
            notes: mergedNotes,
            loggedAt: activity.quickLog?.loggedAt || new Date().toISOString(),
          };
        }
      }

      seenFingerprints.add(fp);
      importedActivities.push(activity);
    } catch (err) {
      skippedFiles.push({
        fileName: entry.fileName,
        reason: err instanceof Error ? err.message : 'Unsupported or empty telemetry file',
      });
    }
  }

  let csvOnlySynthesizedCount = 0;
  for (const row of allCsvRows) {
    if (matchedCsvRows.has(row)) continue;
    const fp = `${row.dateIso.slice(0, 16)}:${Math.round(row.distanceMeters / 50)}`;
    if (seenFingerprints.has(fp)) continue;
    seenFingerprints.add(fp);
    importedActivities.push(buildSummaryActivityFromCsvRow(row));
    csvOnlySynthesizedCount += 1;
  }

  onProgress?.({
    processed: allEntries.length,
    total: allEntries.length,
    importedCount: importedActivities.length,
    skippedCount: skippedFiles.length,
    currentFileName: 'Complete',
  });

  return {
    importedActivities,
    skippedFiles,
    totalDiscovered: allEntries.length + csvOnlySynthesizedCount,
    csvEnrichedCount,
    csvOnlySynthesizedCount,
  };
}
