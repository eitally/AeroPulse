import { describe, expect, it } from 'vitest';
import {
  buildCuratedShareSummary,
  buildInstagramShareCaption,
  extractPolylinesFromActivities,
  filterActivitiesForSharePeriod,
  MEETREADY_INSTAGRAM_HANDLE,
  MEETREADY_INSTAGRAM_URL,
} from '../src/utils/shareStudioCurator';
import {
  projectPolylinesToRect,
  selectDominantRouteCluster,
} from '../src/utils/shareStudioRouteWeb';
import type { UnifiedActivity } from '../src/types';

function makeRun(overrides: Partial<UnifiedActivity> & { id: string; startDateLocal: string }): UnifiedActivity {
  return {
    sourceBadges: ['Garmin'],
    name: 'Morning Run',
    sportCategory: 'Running',
    subType: 'Road',
    environment: 'OUTDOOR',
    distanceMeters: 10000,
    movingTimeSecs: 2700,
    elevationGainMeters: 120,
    avgHr: 148,
    maxHr: 168,
    trainingLoad: 65,
    intensityFactor: 0.78,
    aerobicDecouplingPct: 2.0,
    efficiencyFactor: 1.45,
    firstHalfEf: 1.44,
    secondHalfEf: 1.46,
    variabilityIndex: 1.02,
    zoneSecs: { hr: [] },
    stravaPrCount: 0,
    segmentEfforts: [],
    ...overrides,
  };
}

describe('Share Studio Auto-Curator, Route Web & Instagram Helper', () => {
  it('exposes canonical MeetReady Instagram handle and URL', () => {
    expect(MEETREADY_INSTAGRAM_HANDLE).toBe('@meetready.app');
    expect(MEETREADY_INSTAGRAM_URL).toBe('https://www.instagram.com/meetready.app/');
  });

  it('auto-curates out zero stats, computes exact Rainier math, and earns real dawn patrol badge', () => {
    const runs: UnifiedActivity[] = [];
    for (let i = 0; i < 8; i++) {
      runs.push(
        makeRun({
          id: `r-${i}`,
          startDateLocal: `2026-05-${String(10 + i).padStart(2, '0')}T06:15:00`,
          distanceMeters: 16093.44,
          movingTimeSecs: 4200,
          elevationGainMeters: 2196, // 8 × 2196 = 17568m = 4.0× Mt. Rainier (4392m)
          routeLatLngs: [
            [47.68, -122.33],
            [47.69, -122.34],
            [47.685, -122.32],
          ],
        })
      );
    }

    const summary = buildCuratedShareSummary({
      athleteName: 'Elliot Tally',
      locationLabel: 'Seattle, WA',
      allActivities: runs,
      periodActivities: runs,
      periodLabel: '2026',
      periodShortTag: '2026',
      distanceUnit: 'mi',
    });

    expect(summary.rainierMultiples).toBe(4.0);
    expect(summary.earnedPersonaBadge).toBe('DAWN PATROL · 100% BEFORE 7 AM');
    expect(summary.activeDaysCount).toBe(8);
    expect(summary.nonZeroHighlights.some((h) => /\b0\s+WIN/i.test(h.shortPill))).toBe(false);
    expect(summary.nonZeroHighlights.some((h) => /\b0%/.test(h.shortPill))).toBe(false);
    expect(summary.availableStoryCards).toContain('VOLUME_COVER');
    expect(summary.availableStoryCards).toContain('CONSISTENCY');

    const caption = buildInstagramShareCaption(summary);
    expect(caption).toContain('@meetready.app');
    expect(caption).toContain('#MeetReady');
    expect(caption).toContain('80.0 mi');
  });

  it('decodes summaryPolyline and filters period presets accurately', () => {
    const polyAct = makeRun({
      id: 'poly-1',
      startDateLocal: '2026-06-01T08:00:00',
      summaryPolyline: '_p~iF~ps|U_ulLnnqC_mqNvxq`@',
    });
    const oldAct = makeRun({
      id: 'old-1',
      startDateLocal: '2024-01-15T08:00:00',
    });
    const polylines = extractPolylinesFromActivities([polyAct, oldAct]);
    expect(polylines.length).toBe(1);
    expect(polylines[0].length).toBe(3);

    const last30 = filterActivitiesForSharePeriod([polyAct, oldAct], undefined, 'LAST_30D');
    expect(last30.activities.map((a) => a.id)).toEqual(['poly-1']);

    const all = filterActivitiesForSharePeriod([polyAct, oldAct], undefined, 'ALL_TIME');
    expect(all.activities.length).toBe(2);
  });

  it('hides Breakthrough PR / Track cards cleanly when athlete has no matching data', () => {
    const singleShort = [
      makeRun({
        id: 'short-1',
        startDateLocal: '2026-02-01T12:00:00',
        distanceMeters: 400,
        movingTimeSecs: 90,
        elevationGainMeters: 0,
      }),
    ];
    const summary = buildCuratedShareSummary({
      athleteName: 'New Runner',
      allActivities: singleShort,
      periodActivities: singleShort,
      periodLabel: '2026',
      periodShortTag: '2026',
      distanceUnit: 'mi',
    });
    expect(summary.availableStoryCards).toEqual(['VOLUME_COVER']);
    expect(summary.elevGainDisplay).toBeNull();
    expect(summary.nonZeroHighlights.some((h) => h.id === 'track_laps')).toBe(false);
    expect(summary.nonZeroHighlights.some((h) => h.id === 'official_placements')).toBe(false);
  });

  it('clusters dominant hometown routes and handles ZOOM_CROP projection safely', () => {
    const seattle: [number, number][][] = Array.from({ length: 6 }, (_, i) => [
      [47.65 + i * 0.005, -122.35],
      [47.67 + i * 0.005, -122.31],
    ]);
    const bostonTrip: [number, number][] = [
      [42.36, -71.06],
      [42.37, -71.05],
    ];
    const cluster = selectDominantRouteCluster([...seattle, bostonTrip]);
    expect(cluster.length).toBe(6);

    const normal = projectPolylinesToRect(
      cluster,
      { x: 0, y: 0, w: 1000, h: 1000 },
      { privacyMode: 'NONE', focusX: 0.5, focusY: 0.5, radiusFrac: 0.16, zoomLevel: 1.5 }
    );
    const zoomed = projectPolylinesToRect(
      cluster,
      { x: 0, y: 0, w: 1000, h: 1000 },
      { privacyMode: 'ZOOM_CROP', focusX: 0.4, focusY: 0.6, radiusFrac: 0.16, zoomLevel: 2.2 }
    );
    expect(normal.count).toBe(6);
    expect(zoomed.count).toBe(6);
    for (const poly of zoomed.projected) {
      for (const [x, y] of poly) {
        expect(Number.isFinite(x)).toBe(true);
        expect(Number.isFinite(y)).toBe(true);
      }
    }
  });
});
