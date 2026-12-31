import { describe, expect, it } from 'vitest';
import type { AthleteGearItem, PlannedWorkoutEvent, UnifiedActivity } from '../src/types';
import {
  computeBiomechanicsAndGearTrends,
  computeDualLensPaceProgression,
  computeHistoricalTrainingBands,
  computeNinetyDayPeakBlueprint,
} from '../src/physiology/retrospectivePerformanceEngine';
import {
  computeActivityCohortClusters,
  filterAndSummarizeCareerLedger,
  serializeCareerLedgerCsv,
} from '../src/physiology/retrospectiveCohortsEngine';
import { computeRetrospectiveHighlights, resolveGeoRegionFromLatLng } from '../src/physiology/retrospectiveHighlightsEngine';
import { parseCompanionActivitiesCsv, parseRfc4180Csv } from '../src/utils/archiveImporter';

function mkAct(overrides: Partial<UnifiedActivity> & { id: string; startDateLocal: string }): UnifiedActivity {
  return {
    sourceBadges: ['Garmin'],
    name: 'Steady Run',
    sportCategory: 'Running',
    subType: 'Road',
    environment: 'OUTDOOR',
    distanceMeters: 10000,
    movingTimeSecs: 2900,
    elevationGainMeters: 90,
    avgHr: 145,
    maxHr: 162,
    avgCadence: 178,
    gapPaceSecsPerKm: 285,
    trainingLoad: 65,
    intensityFactor: 0.78,
    aerobicDecouplingPct: 2.4,
    efficiencyFactor: 1.41,
    firstHalfEf: 1.4,
    secondHalfEf: 1.43,
    variabilityIndex: 1.02,
    zoneSecs: { pace: [900, 1400, 400, 200, 0, 0], hr: [800, 1500, 450, 150, 0, 0] },
    stravaPrCount: 0,
    segmentEfforts: [],
    ...overrides,
  };
}

describe('retrospectivePerformanceEngine, Cohorts & Highlights (Waves 2–3)', () => {
  const acts: UnifiedActivity[] = [
    mkAct({
      id: 'base-1',
      startDateLocal: '2025-11-01T07:00:00',
      distanceMeters: 12000,
      gapPaceSecsPerKm: 300,
      avgHr: 146,
      startLatLng: [47.61, -122.33],
      routeLatLngs: [
        [47.61, -122.33],
        [47.611, -122.33],
        [47.612, -122.33],
      ],
    }),
    mkAct({
      id: 'base-2',
      startDateLocal: '2025-12-10T07:00:00',
      distanceMeters: 16093,
      gapPaceSecsPerKm: 295,
      avgHr: 145,
      subType: 'Track',
      startLatLng: [37.77, -122.41],
    }),
    mkAct({
      id: 'tempo-1',
      startDateLocal: '2026-01-20T17:30:00',
      distanceMeters: 14000,
      gapPaceSecsPerKm: 280,
      avgHr: 145,
      subType: 'Track',
      gearId: 'shoe-1',
      gearName: 'Vaporfly 3',
      startLatLng: [47.61, -122.33],
      stravaPrCount: 3,
      segmentEfforts: [
        {
          id: 'seg-e1',
          segmentId: 'seg-1',
          activityId: 'tempo-1',
          activityName: 'Steady Run',
          name: 'Green Lake Loop',
          sportCategory: 'Running',
          distanceMeters: 4500,
          averageGradePct: 0.4,
          elapsedTimeSecs: 1080,
          movingTimeSecs: 1080,
          prRank: 1,
          komRank: 4,
          startDateLocal: '2026-01-20T17:30:00',
        },
      ],
      quickLog: { rpe: 7, feelRating: 'STRONG', notes: '38°F crisp evening', loggedAt: '2026-01-20T18:30:00Z' },
    }),
    mkAct({
      id: 'race-off',
      startDateLocal: '2026-02-15T09:00:00',
      name: 'Indoor Mile Classic',
      subType: 'Track',
      sourceBadges: ['TFRRS', 'Official FAT'],
      distanceMeters: 1609.344,
      movingTimeSecs: 296.4,
      avgHr: 0,
      maxHr: 0,
      efficiencyFactor: 0,
      startLatLng: [35.67, 139.65], // Tokyo -> JP
      officialRaceData: {
        platform: 'TFRRS',
        meetName: 'Indoor Classic',
        eventLabel: '1 Mile',
        eventDistanceMeters: 1609.344,
        fatTimeSecs: 296.4,
        displayFatTime: '4:56.40',
        trackType: 'INDOOR_BANKED_200M',
        placeFinish: '1st',
        lapSplitsSecs: [],
        vdotScore: 59,
        includeWarmupCooldown: false,
      },
    }),
    mkAct({
      id: 'bike-1',
      startDateLocal: '2026-02-18T10:00:00',
      sportCategory: 'Cycling',
      name: 'Endurance Ride',
      distanceMeters: 70000,
      movingTimeSecs: 8000,
    }),
    mkAct({
      id: 'swim-1',
      startDateLocal: '2026-02-19T06:00:00',
      sportCategory: 'Swimming',
      subType: 'Pool',
      name: 'Masters Swim',
      distanceMeters: 2500,
      movingTimeSecs: 2700,
    }),
  ];

  const gear: AthleteGearItem[] = [
    {
      id: 'shoe-1',
      name: 'Vaporfly 3',
      type: 'SHOE',
      distanceMeters: 240000,
      maxRecommendedMeters: 500000,
      primary: true,
    },
  ];

  it('computes Dual-Lens Pace Progression including watchless official marks and goal projection', () => {
    const res = computeDualLensPaceProgression(acts, {
      distanceUnit: 'mi',
      targetGoals: [
        {
          id: 'g1',
          title: 'Sub 4:45 Mile',
          type: 'RACE_EVENT',
          sportCategory: 'Running',
          targetDate: '2026-09-01',
          priority: 'A-Race',
          currentValue: 296,
          targetValue: 285,
          unit: 'secs',
          notes: '',
        },
      ],
    });
    expect(res.peakPoints.some((p) => p.activityId === 'race-off' && p.isOfficialMeet)).toBe(true);
    expect(res.aerobicPoints.length).toBeGreaterThanOrEqual(2);
    expect(res.goalTargetMileSecs).toBe(285);
  });

  it('builds 90-Day Peak Blueprint with current 90d comparison overlay', () => {
    const bp = computeNinetyDayPeakBlueprint(acts, 'race-off');
    expect(bp).not.toBeNull();
    expect(bp!.curve.length).toBe(91);
    expect(bp!.total90dMeters).toBeGreaterThan(0);
    expect(bp!.current90d.total90dMeters).toBeGreaterThan(0);
  });

  it('computes Historical Training Bands conserving 100% of zone time', () => {
    const bands = computeHistoricalTrainingBands(acts, { mode: 'PACE', granularity: 'MONTHLY' });
    expect(bands.length).toBeGreaterThan(0);
    for (const b of bands) {
      const sum = b.zonePct.reduce((s, v) => s + v, 0);
      expect(sum).toBeGreaterThanOrEqual(99);
      expect(sum).toBeLessThanOrEqual(101);
    }
  });

  it('computes Biomechanics & Footwear wear trends', () => {
    const bio = computeBiomechanicsAndGearTrends(acts, gear, { distanceUnit: 'mi' });
    expect(bio.footwearRows.length).toBe(1);
    expect(bio.footwearRows[0].name).toBe('Vaporfly 3');
  });

  it('groups Cohort Clusters across dimensions, filters ledger, and exports RFC-4180 CSV', () => {
    const clusters = computeActivityCohortClusters(acts, { groupBy: 'TIME_OF_DAY', colorBy: 'GAP' });
    expect(clusters.buckets.length).toBeGreaterThan(0);

    const { rows: filtered, summary } = filterAndSummarizeCareerLedger(acts, {
      searchQuery: 'Mile',
      minDistanceMeters: 0,
      surface: 'ALL',
      gearId: 'ALL',
      officialOrPrOnly: true,
      startIso: null,
      endIso: null,
      sortBy: 'DATE_DESC',
    });
    expect(filtered.map((a) => a.id)).toEqual(['race-off']);
    expect(summary.runCount).toBe(1);

    const csv = serializeCareerLedgerCsv(filtered, 'mi');
    expect(csv.split('\n').length).toBe(2);
    expect(csv).toContain('Indoor Mile Classic');
  });

  it('computes rich Highlights and strictly omits Strava segments when includeStravaSegments=false', () => {
    const planned: PlannedWorkoutEvent[] = [
      {
        id: 'p1',
        date: '2026-01-20',
        name: 'Threshold Tempo',
        sportCategory: 'Running',
        environmentPreference: 'OUTDOOR',
        description: '',
        plannedLoad: 70,
        plannedDurationSecs: 3000,
        targetZoneSummary: 'Z4',
      },
    ];
    const localHl = computeRetrospectiveHighlights(acts, {
      plannedEvents: planned,
      includeStravaSegments: true,
      targetYear: 2026,
      customStrengthPrs: { deadliftLbs: 365 },
    });
    expect(localHl.trackLaps.ytdLaps400m).toBeGreaterThan(0);
    expect(localHl.territory.statesVisited).toEqual(expect.arrayContaining(['CA', 'WA']));
    expect(localHl.territory.countriesVisited).toEqual(expect.arrayContaining(['JP', 'US']));
    expect(localHl.hometownStreets.uniqueStreetMiles).toBeGreaterThan(0);
    expect(localHl.officialPlacements.wins).toBe(1);
    expect(localHl.planCompliance.compliancePct).toBe(100);
    expect(localHl.crossSport.cyclingRides).toBe(1);
    expect(localHl.crossSport.swimSessions).toBe(1);
    expect(localHl.crossSport.strengthPrs.deadliftLbs).toBe(365);
    expect(localHl.localStravaSegments?.prCount).toBeGreaterThan(0);

    // Accurate offline US/Global region resolution (no border overlaps)
    expect(resolveGeoRegionFromLatLng(36.17, -115.14).state).toBe('NV'); // Las Vegas
    expect(resolveGeoRegionFromLatLng(43.65, -79.38).country).toBe('CA'); // Toronto
    expect(resolveGeoRegionFromLatLng(53.35, -6.26).country).toBe('IE'); // Dublin
    expect(resolveGeoRegionFromLatLng(46.2, 6.14).country).toBe('CH'); // Geneva

    // 14-year YEAR cohorts keep the MOST RECENT 8 years
    const manyYearActs = Array.from({ length: 12 }, (_, i) =>
      mkAct({ id: `yr-${i}`, startDateLocal: `${2015 + i}-05-01T00:30:00` })
    );
    const yrClusters = computeActivityCohortClusters(manyYearActs, { groupBy: 'YEAR', colorBy: 'GAP' });
    expect(yrClusters.buckets.map((b) => b.label)).toEqual(['2019', '2020', '2021', '2022', '2023', '2024', '2025', '2026']);
    // Midnight 00:30 maps to AM (not Midday)
    const todClusters = computeActivityCohortClusters([manyYearActs[0]], { groupBy: 'TIME_OF_DAY', colorBy: 'GAP' });
    expect(todClusters.buckets[0].key).toBe('AM');

    // Half-cadence Garmin/Strava running cadence (88 rpm -> 176 spm)
    const halfCadBio = computeBiomechanicsAndGearTrends([mkAct({ id: 'hc-1', startDateLocal: '2026-02-01T07:00:00', avgCadence: 88 })], gear, { distanceUnit: 'mi' });
    expect(halfCadBio.cadenceByPaceBuckets[0]?.avgCadenceSpm).toBe(176);

    const cleanRoomHl = computeRetrospectiveHighlights(acts, {
      plannedEvents: planned,
      includeStravaSegments: false,
      targetYear: 2026,
    });
    expect(cleanRoomHl.localStravaSegments).toBeNull();
  });

  it('parses RFC-4180 companion activities.csv with quoted fields and commas', () => {
    const csv = [
      'Activity ID,Activity Date,Activity Name,Activity Type,Activity Description,Activity Gear,Distance,Moving Time,Elapsed Time,Elevation Gain,Average Heart Rate,Max Heart Rate,Average Cadence,Perceived Exertion,Average Temperature,Filename',
      '101,"2022-05-01 07:00:00","Tempo, Track",Run,"Windy, felt strong","Pegasus 39",10.0,2700,2700,40,152,175,180,7,12,activities/101.fit.gz',
    ].join('\n');
    const grid = parseRfc4180Csv(csv);
    expect(grid[1][2]).toBe('Tempo, Track');
    const rows = parseCompanionActivitiesCsv(csv);
    expect(rows).toHaveLength(1);
    expect(rows[0].name).toBe('Tempo, Track');
    expect(rows[0].gearName).toBe('Pegasus 39');
    expect(rows[0].distanceMeters).toBe(10000);
    expect(rows[0].temperatureC).toBe(12);
    expect(rows[0].fileName).toBe('101.fit');
  });
});
