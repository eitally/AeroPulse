import { describe, expect, it } from 'vitest';
import {
  coarsenMinorActivityStartIso,
  trimGpsPrivacyZones,
} from '../server/teamStoreCore.ts';
import { extractActivitySeries } from '../src/components/activities/activitySeriesUtils';
import {
  computeStudioIntervals,
  computeStudioPhysiology,
  detectTimingProvenance,
  formatSplitPaceForUnit,
  formatTrackExactDistance,
  shouldDefaultToSplitsPane,
} from '../src/components/activities/studio/studioTelemetryMath';
import type { UnifiedActivity } from '../src/types';

function makeBaseRun(overrides: Partial<UnifiedActivity> = {}): UnifiedActivity {
  return {
    id: 'run-test-1',
    name: '4x1600m Cruise Threshold',
    sportCategory: 'Running',
    subType: 'Road',
    environment: 'OUTDOOR',
    startDateLocal: '2026-12-03T06:42:15',
    movingTimeSecs: 4086,
    distanceMeters: 16770,
    elevationGainMeters: 86,
    trainingLoad: 94,
    avgHr: 161,
    maxHr: 178,
    avgPaceSecsPerKm: 243,
    normalizedPower: 0,
    efficiencyFactor: 1.5,
    firstHalfEf: 1.52,
    secondHalfEf: 1.49,
    aerobicDecouplingPct: 2.1,
    intensityFactor: 0.89,
    variabilityIndex: 1.07,
    stravaPrCount: 0,
    segmentEfforts: [],
    sourceBadges: ['Garmin'],
    zoneSecs: { hr: [490, 1550, 574, 1398, 72] },
    ...overrides,
  };
}

describe('Option A Editorial Telemetry Studio — Privacy, Real-Power & Sports Science Guards', () => {
  it('trims 600m start & end GPS privacy zones and returns undefined for short runs', () => {
    // 25 points spaced ~111m apart northward (~2,660m total)
    const longCoords: [number, number][] = Array.from({ length: 25 }, (_, i) => [
      37.3 + i * 0.001,
      -121.9,
    ]);
    const trimmed = trimGpsPrivacyZones(longCoords, 600);
    expect(trimmed).toBeDefined();
    expect(trimmed!.length).toBeGreaterThan(2);
    expect(trimmed!.length).toBeLessThan(longCoords.length - 8);
    expect(trimmed![0][0]).toBeGreaterThan(longCoords[0][0]);
    expect(trimmed![trimmed!.length - 1][0]).toBeLessThan(longCoords[longCoords.length - 1][0]);

    // Short 800m route must be completely suppressed
    const shortCoords: [number, number][] = Array.from({ length: 8 }, (_, i) => [
      37.3 + i * 0.001,
      -121.9,
    ]);
    expect(trimGpsPrivacyZones(shortCoords, 600)).toBeUndefined();
  });

  it('coarsens U18 minor activity timestamps to coarse time-of-day buckets', () => {
    expect(coarsenMinorActivityStartIso('2026-12-03T06:42:15')).toBe('2026-12-03T09:00:00');
    expect(coarsenMinorActivityStartIso('2026-12-03T15:18:40')).toBe('2026-12-03T14:00:00');
    expect(coarsenMinorActivityStartIso('2026-12-03T19:05:00')).toBe('2026-12-03T19:00:00');
  });

  it('never fabricates running power from velocity when watts stream is absent', () => {
    const watchOnlyRun = makeBaseRun({
      streams: {
        time: [0, 10, 20, 30],
        velocitySmooth: [4.2, 4.3, 4.4, 4.3],
        heartrate: [152, 160, 166, 168],
      },
    });
    const { points, isRealStream } = extractActivitySeries(watchOnlyRun, 1);
    expect(isRealStream).toBe(true);
    expect(points.every((p) => p.power === undefined)).toBe(true);
  });

  it('gates Pa:Hr off on interval sessions, computes exact Rep 1->N drift, and uses D-prime for Running', () => {
    const intervalRun = makeBaseRun({
      intervals: [
        {
          id: 'w1',
          type: 'WORK',
          label: 'Int 1 · 1600m',
          startTimeSecs: 600,
          durationSecs: 366,
          distanceMeters: 1600,
          avgPaceSecsPerKm: 229,
          avgHr: 168,
        },
        {
          id: 'w2',
          type: 'WORK',
          label: 'Int 2 · 1600m',
          startTimeSecs: 1086,
          durationSecs: 364,
          distanceMeters: 1600,
          avgPaceSecsPerKm: 227,
          avgHr: 173,
        },
      ],
    });

    const summary = computeStudioIntervals(intervalRun, null, 'AUTO', null);
    expect(summary.workRows).toHaveLength(2);
    expect(summary.repDriftBpm).toBe(5);
    expect(summary.repDriftLabel).toBe('+5 bpm');

    const phys = computeStudioPhysiology(intervalRun, summary, null);
    expect(phys.paHrValid).toBe(false);
    expect(phys.hasRealPower).toBe(false);
    expect(phys.reserveLabel).toBe("D' Balance");
    expect(phys.efUnitLabel).toBe('GAP/HR');
    expect(phys.impactLoad).toBeGreaterThan(0);

    // Steady-state easy run (VI < 1.05, 0 work intervals) enables Pa:Hr
    const steadyRun = makeBaseRun({
      variabilityIndex: 1.02,
      avgPaceSecsPerKm: 290,
      intervals: [
        {
          id: 'e1',
          type: 'RECOVERY',
          label: 'Split 1',
          startTimeSecs: 0,
          durationSecs: 1800,
          distanceMeters: 6200,
          avgPaceSecsPerKm: 290,
          avgHr: 145,
        },
      ],
    });
    const steadySummary = computeStudioIntervals(steadyRun, null, 'LAPS', null);
    const steadyPhys = computeStudioPhysiology(steadyRun, steadySummary, null);
    expect(steadyPhys.paHrValid).toBe(true);
  });

  it('formats track exact distances, /400m & /200m splits, and defaults Pane 3 to Splits on Track/FAT/Privacy', () => {
    expect(formatTrackExactDistance(1600, 'mi', true)).toBe('1600m');
    expect(formatTrackExactDistance(1609, 'mi', false)).toBe('1.00 mi');
    expect(formatSplitPaceForUnit(225, '400m')).toBe('1:30.0');
    expect(formatSplitPaceForUnit(150, '200m')).toBe(':30.0');

    const trackRun = makeBaseRun({
      subType: 'Track',
      routeLatLngs: [
        [37.3, -121.9],
        [37.301, -121.901],
      ],
    });
    const prov = detectTimingProvenance(trackRun);
    expect(prov.isTrackOrRace).toBe(true);
    expect(shouldDefaultToSplitsPane(trackRun, prov, true)).toBe(true);

    // Road run with GPS defaults to Map unless privacy-masked
    const roadRun = makeBaseRun({
      name: 'Morning Base Loop',
      subType: 'Road',
      routeLatLngs: [
        [37.3, -121.9],
        [37.31, -121.91],
      ],
    });
    const roadProv = detectTimingProvenance(roadRun);
    expect(shouldDefaultToSplitsPane(roadRun, roadProv, true)).toBe(false);
    expect(shouldDefaultToSplitsPane(roadRun, roadProv, false)).toBe(true);
  });
});
