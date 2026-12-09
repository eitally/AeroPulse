import type {
  ActivityStreamSet,
  AthleteGearItem,
  AthleteProfile,
  CoachEventGroup,
  FieldEventLogRecord,
  GuardianSafetyAlertRecord,
  PlannedWorkoutEvent,
  SessionCheckInRecord,
  TargetGoal,
  TeamAnnouncementRecord,
  TeamAttendanceRecord,
  TeamBroadcastWorkout,
  TeamInjuryCaseRecord,
  TeamMembershipRecord,
  TeamMessageRecord,
  TeamMessagingPolicy,
  TeamSummaryWithRole,
  TeamWorkoutComment,
  TeamWorkoutLibraryTemplate,
  TrackSplitTimingContext,
  UnifiedActivity,
  UnifiedWellnessDay,
} from '../types';
import { getLocalDateIso } from '../physiology/trainingProductivityEngine';
import {
  buildHrZonesFromCeilings,
  buildPowerZonesFromCeilings,
} from '../utils/telemetryStorage';

function shiftDateIso(baseIso: string, deltaDays: number): string {
  const [y, m, d] = baseIso.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + deltaDays, 12, 0, 0);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

// Genuine OpenStreetMap road-snapped 12.55-mile Peninsula loop (Stanford -> Junipero Serra -> Dish/Alpine -> Sand Hill -> Arboretum -> Palo Alto)
const REAL_PENINSULA_LONG_ROAD_COORDS: [number, number][] = [
  [37.43576, -122.15971], [37.43554, -122.15819], [37.43006, -122.15197], [37.42965, -122.1529],
  [37.4295, -122.15457], [37.42809, -122.1566], [37.42678, -122.15877], [37.42696, -122.15941],
  [37.42668, -122.15962], [37.42549, -122.1601], [37.42445, -122.16053], [37.42419, -122.16066],
  [37.42286, -122.1613], [37.4227, -122.16165], [37.4224, -122.1626], [37.42258, -122.16388],
  [37.42292, -122.1654], [37.4217, -122.16798], [37.4207, -122.16771], [37.4196, -122.1673],
  [37.41958, -122.16924], [37.41978, -122.17023], [37.41914, -122.17253], [37.41947, -122.17556],
  [37.42077, -122.178], [37.42196, -122.18244], [37.42215, -122.18541], [37.42409, -122.18948],
  [37.42448, -122.19176], [37.42263, -122.19174], [37.42016, -122.191], [37.41859, -122.19139],
  [37.41605, -122.19011], [37.41455, -122.1911], [37.41383, -122.19282], [37.41354, -122.19261],
  [37.41528, -122.19505], [37.41515, -122.1976], [37.41504, -122.19988], [37.4155, -122.20249],
  [37.41637, -122.20479], [37.41759, -122.20498], [37.418, -122.20376], [37.41875, -122.20313],
  [37.41976, -122.2029], [37.42021, -122.20445], [37.42106, -122.20413], [37.4212, -122.20583],
  [37.42178, -122.20669], [37.42296, -122.20803], [37.42253, -122.20917], [37.42274, -122.2105],
  [37.42305, -122.21242], [37.4246, -122.21156], [37.42446, -122.20841], [37.42518, -122.20818],
  [37.42583, -122.20749], [37.42654, -122.207], [37.42713, -122.20643], [37.42748, -122.20544],
  [37.42855, -122.20545], [37.42919, -122.20525], [37.42967, -122.20448], [37.42992, -122.20307],
  [37.43045, -122.20264], [37.43159, -122.2017], [37.43137, -122.20079], [37.43067, -122.19947],
  [37.43154, -122.19811], [37.43233, -122.19746], [37.4325, -122.19524], [37.43194, -122.1949],
  [37.43138, -122.19382], [37.43091, -122.19272], [37.43135, -122.19209], [37.43266, -122.19027],
  [37.43325, -122.18971], [37.43494, -122.1882], [37.43672, -122.1869], [37.43755, -122.18797],
  [37.43998, -122.18595], [37.44225, -122.18405], [37.44368, -122.18285], [37.44349, -122.18188],
  [37.44245, -122.1799], [37.44192, -122.17889], [37.44145, -122.17741], [37.44206, -122.1759],
  [37.4429, -122.17562], [37.44435, -122.17493], [37.44573, -122.17318], [37.44651, -122.17223],
  [37.44632, -122.17114], [37.44311, -122.16696], [37.43939, -122.16258], [37.43721, -122.1601],
  [37.43576, -122.15971],
];

const REAL_PENINSULA_SHORT_ROAD_COORDS: [number, number][] = [
  [37.43576, -122.15971], [37.43559, -122.15825], [37.43071, -122.15272], [37.42967, -122.15256],
  [37.429, -122.15532], [37.4272, -122.15799], [37.42549, -122.1601], [37.42321, -122.16096],
  [37.42244, -122.16329], [37.42287, -122.16565], [37.42168, -122.16802], [37.42261, -122.16961],
  [37.42302, -122.17328], [37.42516, -122.17297], [37.42551, -122.17442], [37.42602, -122.17686],
  [37.42686, -122.18125], [37.4284, -122.18162], [37.42844, -122.18331], [37.42671, -122.18443],
  [37.42985, -122.18433], [37.43189, -122.18565], [37.42893, -122.18975], [37.43116, -122.19124],
  [37.43266, -122.19027], [37.43455, -122.18854], [37.43665, -122.18677], [37.43901, -122.18676],
  [37.44119, -122.18494], [37.44358, -122.18293], [37.44268, -122.18033], [37.44161, -122.177],
  [37.4429, -122.17562], [37.44485, -122.17454], [37.44687, -122.17205], [37.44262, -122.16628],
  [37.43939, -122.16258], [37.43576, -122.15971],
];

function sampleRoadRouteAtProgress(
  waypoints: [number, number][],
  progress: number
): [number, number] {
  const safeProg = Math.max(0, Math.min(1, progress));
  const scaled = safeProg * (waypoints.length - 1);
  const idx0 = Math.min(waypoints.length - 2, Math.floor(scaled));
  const frac = scaled - idx0;
  const [lat0, lng0] = waypoints[idx0];
  const [lat1, lng1] = waypoints[idx0 + 1];
  return [
    Number((lat0 + (lat1 - lat0) * frac).toFixed(5)),
    Number((lng0 + (lng1 - lng0) * frac).toFixed(5)),
  ];
}

function buildParkLoopRoute(
  isLongOrRoad = false,
  isTrack = false
): [number, number][] {
  if (isTrack) {
    // True Stanford Cobb Track & Angell Field 400m stadium oval orientation
    const coords: [number, number][] = [];
    for (let i = 0; i <= 40; i++) {
      const th = (i / 40) * Math.PI * 2;
      coords.push([
        Number((37.43458 + Math.sin(th) * 0.00055).toFixed(5)),
        Number((-122.15946 + Math.cos(th) * 0.00095).toFixed(5)),
      ]);
    }
    return coords;
  }
  return isLongOrRoad
    ? REAL_PENINSULA_LONG_ROAD_COORDS
    : REAL_PENINSULA_SHORT_ROAD_COORDS;
}

type StreamProfileShape =
  | 'AEROBIC_STEADY'
  | 'THRESHOLD_CRUISE'
  | 'PROGRESSIVE_LONG'
  | 'TRACK_400S'
  | 'TIME_TRIAL_5K';

function buildSample1HzStream(opts: {
  durationSecs: number;
  targetDistanceMeters: number;
  elevationGainMeters: number;
  profileShape: StreamProfileShape;
  sport: 'Running' | 'Cycling';
  baseWatts: number;
  intervalWatts: number;
  baseHr: number;
  intervalHr: number;
  baseSpeedMps: number;
  intervalSpeedMps: number;
  centerLat: number;
  centerLng: number;
}): ActivityStreamSet {
  const stepSecs = 5;
  const samples = Math.floor(opts.durationSecs / stepSecs);
  const time: number[] = [];
  const rawDist: number[] = [0];
  const watts: number[] = [];
  const heartrate: number[] = [];
  const rawSpeeds: number[] = [];
  const cadence: number[] = [];
  const altitude: number[] = [];
  const latlng: [number, number][] = [];

  const altAmp =
    opts.elevationGainMeters > 30
      ? Math.min(18, opts.elevationGainMeters / 9)
      : Math.min(2.5, opts.elevationGainMeters / 5);
  const altAt = (p: number): number => {
    const th = p * Math.PI * 4;
    return Number((142 + altAmp * Math.sin(th * 1.35) + altAmp * 0.35 * Math.cos(th * 2.5)).toFixed(1));
  };

  for (let i = 0; i <= samples; i++) {
    const t = i * stepSecs;
    const prog = t / Math.max(1, opts.durationSecs);
    const elevNow = altAt(prog);
    const dtHorizM = Math.max(12, opts.baseSpeedMps * opts.durationSecs * 0.01);
    const localGrade = (altAt(Math.min(1, prog + 0.005)) - altAt(Math.max(0, prog - 0.005))) / dtHorizM;

    let w = opts.baseWatts;
    let hr = opts.baseHr;
    let spd = opts.baseSpeedMps;
    let cad = opts.sport === 'Running' ? 174 : 88;
    let isWork = false;

    if (opts.profileShape === 'AEROBIC_STEADY') {
      // Gentle negative split (~7:45 -> 7:25/mi) with realistic terrain coupling (slows uphill, speeds downhill)
      const gradeFactor = Math.max(0.84, Math.min(1.16, 1 - localGrade * 3.6));
      spd = opts.baseSpeedMps * (0.97 + 0.06 * prog) * gradeFactor;
      w = Math.round(opts.baseWatts * (0.95 + 0.08 * prog + localGrade * 1.1));
      hr = Math.round(opts.baseHr - 8 + 13 * Math.min(1, prog * 1.35) + localGrade * 120);
      cad = Math.round(173 + 5 * prog);
    } else if (opts.profileShape === 'PROGRESSIVE_LONG') {
      // Aerobic 12.5mi closing down toward marathon/half-marathon tempo in final third
      const finishKick = prog > 0.65 ? (prog - 0.65) / 0.35 : 0;
      spd = opts.baseSpeedMps * (0.92 + 0.12 * prog + 0.14 * finishKick) + 0.1 * Math.cos(prog * Math.PI * 8);
      w = Math.round(opts.baseWatts * (0.92 + 0.16 * prog + 0.15 * finishKick));
      hr = Math.round(opts.baseHr - 11 + 19 * prog + 8 * finishKick);
      cad = Math.round(172 + 10 * finishKick);
    } else if (opts.profileShape === 'TRACK_400S') {
      // 10 x ~85s fast 400m repeats (above VO2 / CP) + ~75s floats between warmup and cooldown
      const inWu = t < 720;
      const inCd = t > opts.durationSecs - 660;
      const cyclePos = (t - 720) % 160;
      isWork = !inWu && !inCd && cyclePos >= 0 && cyclePos < 85;
      spd = inWu
        ? opts.baseSpeedMps * 0.88
        : inCd
          ? opts.baseSpeedMps * 0.84
          : isWork
            ? opts.intervalSpeedMps + 0.08 * Math.sin(i * 0.5)
            : opts.baseSpeedMps * 0.82;
      w = inWu
        ? Math.round(opts.baseWatts * 0.82)
        : inCd
          ? Math.round(opts.baseWatts * 0.78)
          : isWork
            ? Math.round(opts.intervalWatts + 10 * Math.sin(i * 0.4))
            : Math.round(opts.baseWatts * 0.72);
      hr = inWu
        ? Math.round(opts.baseHr - 18 + (t / 720) * 14)
        : inCd
          ? Math.round(opts.baseHr - Math.min(24, ((t - (opts.durationSecs - 660)) / 180) * 20))
          : isWork
            ? Math.round(opts.intervalHr + 3 * Math.min(1, cyclePos / 75))
            : Math.round(opts.intervalHr - 26 + 4 * Math.sin(i * 0.3));
      cad = inWu || inCd ? 170 : isWork ? 190 : 164;
    } else if (opts.profileShape === 'TIME_TRIAL_5K') {
      // High sustained output + fast final 800m kick
      const lastKick = prog > 0.8 ? (prog - 0.8) / 0.2 : 0;
      spd = opts.baseSpeedMps * (0.98 + 0.08 * lastKick) - 0.08 * Math.sin(prog * Math.PI * 3);
      w = Math.round(opts.intervalWatts * (0.97 + 0.1 * lastKick));
      hr = Math.round(opts.baseHr - 12 + 20 * Math.min(1, prog * 3.5) + 4 * lastKick);
      cad = Math.round(186 + 6 * lastKick);
    } else {
      // THRESHOLD_CRUISE (5 x 1600m LT2 reps)
      const inWu = t < 600;
      const inCd = t > opts.durationSecs - 480;
      const cyclePos = (t - 600) % 450;
      isWork = !inWu && !inCd && cyclePos >= 0 && cyclePos < 360;
      spd = inWu
        ? opts.baseSpeedMps * 0.84
        : inCd
          ? opts.baseSpeedMps * 0.8
          : isWork
            ? opts.intervalSpeedMps + 0.06 * Math.sin(i * 0.3)
            : opts.baseSpeedMps * 0.78;
      w = inWu
        ? Math.round(opts.baseWatts * 0.82)
        : inCd
          ? Math.round(opts.baseWatts * 0.78)
          : isWork
            ? Math.round(opts.intervalWatts + 8 * Math.sin(i * 0.35))
            : Math.round(opts.baseWatts * 0.74);
      hr = inWu
        ? Math.round(opts.baseHr - 14 + (t / 600) * 14)
        : inCd
          ? Math.round(opts.baseHr - 16)
          : isWork
            ? Math.round(opts.intervalHr + 3 * (cyclePos / 360))
            : Math.round(opts.intervalHr - 22);
      cad = isWork ? 184 : 170;
    }

    spd = Number(Math.max(1.8, spd).toFixed(2));
    rawSpeeds.push(spd);
    if (i > 0) {
      rawDist.push(rawDist[i - 1] + spd * stepSecs);
    }

    const theta = prog * Math.PI * 4;
    time.push(t);
    watts.push(w);
    heartrate.push(hr);
    cadence.push(cad);
    altitude.push(elevNow);
    latlng.push(
      opts.profileShape === 'TRACK_400S' || opts.profileShape === 'TIME_TRIAL_5K'
        ? [
            Number((37.43458 + 0.00055 * Math.sin(theta * 2)).toFixed(5)),
            Number((-122.15946 + 0.00095 * Math.cos(theta * 2)).toFixed(5)),
          ]
        : sampleRoadRouteAtProgress(
            opts.targetDistanceMeters > 14000
              ? REAL_PENINSULA_LONG_ROAD_COORDS
              : REAL_PENINSULA_SHORT_ROAD_COORDS,
            prog
          )
    );
  }

  // Scale integrated velocity & cumulative distance to match template distanceMeters accurately
  const rawTotal = Math.max(1, rawDist[rawDist.length - 1]);
  const distScale = opts.targetDistanceMeters > 0 ? opts.targetDistanceMeters / rawTotal : 1;
  const distance = rawDist.map((d) => Math.round(d * distScale));
  const velocitySmooth = rawSpeeds.map((s) => Number((s * distScale).toFixed(2)));

  return {
    time,
    distance,
    latlng,
    watts,
    heartrate,
    velocitySmooth,
    cadence,
    altitude,
  };
}

export interface SampleDemoDataset {
  athleteProfile: AthleteProfile;
  activities: UnifiedActivity[];
  wellnessDays: UnifiedWellnessDay[];
  plannedEvents: PlannedWorkoutEvent[];
  targetGoals: TargetGoal[];
  gearItems: AthleteGearItem[];
  demoTeams: TeamSummaryWithRole[];
}

export function buildSampleDemoGearItems(anchorDateIso?: string): AthleteGearItem[] {
  const todayIso = anchorDateIso || getLocalDateIso();
  return [
    {
      id: 'demo-shoe-daily',
      name: 'Pegasus 41',
      brand: 'Nike',
      type: 'SHOE',
      footwearClass: 'DAILY_TRAINER',
      distanceMeters: Math.round(304 * 1609.344),
      maxRecommendedMeters: Math.round(450 * 1609.344),
      primary: true,
      purchaseDate: shiftDateIso(todayIso, -110),
      notes: 'Everyday aerobic base, warmups & strides',
    },
    {
      id: 'demo-shoe-tempo',
      name: 'Endorphin Speed 4',
      brand: 'Saucony',
      type: 'SHOE',
      footwearClass: 'LIGHTWEIGHT_FLAT_SUPER_TRAINER',
      distanceMeters: Math.round(268 * 1609.344),
      maxRecommendedMeters: Math.round(300 * 1609.344),
      primary: false,
      purchaseDate: shiftDateIso(todayIso, -160),
      notes: 'Threshold tempos & progression long runs',
    },
    {
      id: 'demo-spike-super',
      name: 'Dragonfly 2 Elite',
      brand: 'Nike',
      type: 'SHOE',
      footwearClass: 'CARBON_SUPER_SPIKE',
      distanceMeters: Math.round(44 * 1609.344),
      maxRecommendedMeters: Math.round(80 * 1609.344),
      primary: false,
      purchaseDate: shiftDateIso(todayIso, -48),
      notes: '5000m / 1600m championship meets (6mm pyramid pins)',
    },
    {
      id: 'demo-shoe-retired',
      name: 'Clifton 9',
      brand: 'Hoka',
      type: 'SHOE',
      footwearClass: 'DAILY_TRAINER',
      distanceMeters: Math.round(462 * 1609.344),
      maxRecommendedMeters: Math.round(450 * 1609.344),
      primary: false,
      retired: true,
      retiredAt: shiftDateIso(todayIso, -21),
      purchaseDate: shiftDateIso(todayIso, -280),
      notes: 'Midsole compressed — retired to recovery walking',
    },
  ];
}

interface DemoCoachAthleteSpec {
  idNum: string;
  name: string;
  gender: 'M' | 'F';
  squadGroup: string;
  eventGroup: CoachEventGroup;
  gradYear: number;
  birthMonthYear: string;
  thresholdPaceSecsPerKm: number;
  raceEventLabel: string;
  raceDistanceMeters: number;
  fatTimeSecs: number;
  displayFatTime: string;
  vdot: number;
  ctl: number;
  atl: number;
  tsb: number;
  hrv: number;
  readiness: number;
  verdictLabel: string;
  rpe: number;
  painFlag?: boolean;
  painArea?: SessionCheckInRecord['painArea'];
  autoSwapped?: boolean;
  sorenessNote?: string;
  hasConnectedWatch?: boolean;
  isSorenessWatch?: boolean;
}

const DEMO_COACH_ATHLETE_SPECS: DemoCoachAthleteSpec[] = [
  {
    idNum: '01',
    name: 'Lucas Alvarez',
    gender: 'M',
    squadGroup: 'Varsity',
    eventGroup: 'DISTANCE',
    gradYear: 2026,
    birthMonthYear: '2008-03',
    thresholdPaceSecsPerKm: 208,
    raceEventLabel: '5000m',
    raceDistanceMeters: 5000,
    fatTimeSecs: 954.12,
    displayFatTime: '15:54.12',
    vdot: 65.4,
    ctl: 64,
    atl: 61,
    tsb: 3,
    hrv: 74,
    readiness: 88,
    verdictLabel: 'Prime Readiness',
    rpe: 6,
  },
  {
    idNum: '02',
    name: 'Maya Chen',
    gender: 'F',
    squadGroup: 'Varsity',
    eventGroup: 'DISTANCE',
    gradYear: 2027,
    birthMonthYear: '2009-05',
    thresholdPaceSecsPerKm: 234,
    raceEventLabel: '5000m',
    raceDistanceMeters: 5000,
    fatTimeSecs: 1092.45,
    displayFatTime: '18:12.45',
    vdot: 56.1,
    ctl: 56,
    atl: 62,
    tsb: -6,
    hrv: 62,
    readiness: 54,
    verdictLabel: 'MODIFIED · Shin Pain',
    rpe: 7,
    painFlag: true,
    painArea: 'SHIN',
    autoSwapped: true,
    sorenessNote: 'Right medial shin tightness after track reps — swapped to Easy Spin.',
  },
  {
    idNum: '03',
    name: 'Ethan Patel',
    gender: 'M',
    squadGroup: 'Varsity',
    eventGroup: 'MID_DISTANCE',
    gradYear: 2027,
    birthMonthYear: '2009-02',
    thresholdPaceSecsPerKm: 214,
    raceEventLabel: '1600m',
    raceDistanceMeters: 1600,
    fatTimeSecs: 274.8,
    displayFatTime: '4:34.80',
    vdot: 63.2,
    ctl: 48,
    atl: 69,
    tsb: -21,
    hrv: 59,
    readiness: 58,
    verdictLabel: 'Caution · ACWR 1.44',
    rpe: 9,
  },
  {
    idNum: '04',
    name: 'Sofia Rodriguez',
    gender: 'F',
    squadGroup: 'Varsity',
    eventGroup: 'DISTANCE',
    gradYear: 2026,
    birthMonthYear: '2008-08',
    thresholdPaceSecsPerKm: 238,
    raceEventLabel: '5000m',
    raceDistanceMeters: 5000,
    fatTimeSecs: 1116.2,
    displayFatTime: '18:36.20',
    vdot: 54.8,
    ctl: 54,
    atl: 51,
    tsb: 3,
    hrv: 72,
    readiness: 85,
    verdictLabel: 'Prime Readiness',
    rpe: 6,
  },
  {
    idNum: '05',
    name: 'Nolan Brooks',
    gender: 'M',
    squadGroup: 'Varsity',
    eventGroup: 'MID_DISTANCE',
    gradYear: 2026,
    birthMonthYear: '2008-11',
    thresholdPaceSecsPerKm: 212,
    raceEventLabel: '1600m',
    raceDistanceMeters: 1600,
    fatTimeSecs: 271.15,
    displayFatTime: '4:31.15',
    vdot: 64.1,
    ctl: 59,
    atl: 57,
    tsb: 2,
    hrv: 70,
    readiness: 83,
    verdictLabel: 'On Track',
    rpe: 6,
  },
  {
    idNum: '06',
    name: 'Kira Nakamura',
    gender: 'F',
    squadGroup: 'Varsity',
    eventGroup: 'MID_DISTANCE',
    gradYear: 2028,
    birthMonthYear: '2010-01',
    thresholdPaceSecsPerKm: 242,
    raceEventLabel: '1600m',
    raceDistanceMeters: 1600,
    fatTimeSecs: 314.9,
    displayFatTime: '5:14.90',
    vdot: 54.0,
    ctl: 51,
    atl: 49,
    tsb: 2,
    hrv: 75,
    readiness: 86,
    verdictLabel: 'On Track',
    rpe: 5,
  },
  {
    idNum: '07',
    name: 'Mateo Flores',
    gender: 'M',
    squadGroup: 'JV',
    eventGroup: 'HURDLES',
    gradYear: 2028,
    birthMonthYear: '2010-04',
    thresholdPaceSecsPerKm: 232,
    raceEventLabel: '110mH',
    raceDistanceMeters: 110,
    fatTimeSecs: 15.12,
    displayFatTime: '15.12',
    vdot: 57.5,
    ctl: 44,
    atl: 43,
    tsb: 1,
    hrv: 69,
    readiness: 81,
    verdictLabel: 'On Track',
    rpe: 5,
  },
  {
    idNum: '08',
    name: 'Hannah Kim',
    gender: 'F',
    squadGroup: 'JV',
    eventGroup: 'JUMPS',
    gradYear: 2028,
    birthMonthYear: '2010-09',
    thresholdPaceSecsPerKm: 252,
    raceEventLabel: 'LJ',
    raceDistanceMeters: 400,
    fatTimeSecs: 60.0,
    displayFatTime: "17' 8\"",
    vdot: 50.8,
    ctl: 41,
    atl: 40,
    tsb: 1,
    hrv: 73,
    readiness: 82,
    verdictLabel: 'On Track',
    rpe: 5,
  },
  {
    idNum: '09',
    name: 'Devon Carter',
    gender: 'M',
    squadGroup: 'Varsity',
    eventGroup: 'SPRINTS',
    gradYear: 2027,
    birthMonthYear: '2009-07',
    thresholdPaceSecsPerKm: 226,
    raceEventLabel: '200m',
    raceDistanceMeters: 200,
    fatTimeSecs: 22.14,
    displayFatTime: '22.14',
    vdot: 60.4,
    ctl: 46,
    atl: 45,
    tsb: 1,
    hrv: 76,
    readiness: 84,
    verdictLabel: 'On Track',
    rpe: 6,
  },
  {
    idNum: '10',
    name: 'Chloe Okafor',
    gender: 'F',
    squadGroup: 'Varsity',
    eventGroup: 'POLE_VAULT',
    gradYear: 2026,
    birthMonthYear: '2008-12',
    thresholdPaceSecsPerKm: 248,
    raceEventLabel: 'PV',
    raceDistanceMeters: 400,
    fatTimeSecs: 64.0,
    displayFatTime: "12' 6\"",
    vdot: 52.3,
    ctl: 45,
    atl: 44,
    tsb: 1,
    hrv: 74,
    readiness: 83,
    verdictLabel: 'On Track',
    rpe: 5,
  },
  {
    idNum: '11',
    name: 'Liam Gallagher',
    gender: 'M',
    squadGroup: 'JV',
    eventGroup: 'THROWS',
    gradYear: 2029,
    birthMonthYear: '2011-02',
    thresholdPaceSecsPerKm: 256,
    raceEventLabel: 'SP',
    raceDistanceMeters: 400,
    fatTimeSecs: 58.0,
    displayFatTime: "48' 6\"",
    vdot: 52.0,
    ctl: 38,
    atl: 36,
    tsb: 2,
    hrv: 77,
    readiness: 85,
    verdictLabel: 'On Track',
    rpe: 4,
  },
  {
    idNum: '12',
    name: 'Ava Washington',
    gender: 'F',
    squadGroup: 'Return-to-Run',
    eventGroup: 'MID_DISTANCE',
    gradYear: 2028,
    birthMonthYear: '2010-06',
    thresholdPaceSecsPerKm: 268,
    raceEventLabel: '800m',
    raceDistanceMeters: 800,
    fatTimeSecs: 152.4,
    displayFatTime: '2:32.40',
    vdot: 47.6,
    ctl: 31,
    atl: 29,
    tsb: 2,
    hrv: 78,
    readiness: 80,
    verdictLabel: 'Return Build',
    rpe: 4,
  },
];

const EXP_M_FIRSTS =
  'Caleb Marcus Diego Aidan Owen Gabriel Julian Isaiah Wyatt Sebastian Micah Ezra Levi Samuel Adrian Carlos Victor Elijah Roman Xavier Dominic Jonah Leo Tristan Bennett Malachi Andre Gavin Bryce Rafael Cole Grant Chase Derek'.split(' ');
const EXP_F_FIRSTS =
  'Elena Naomi Camila Zoe Aria Priya Tessa Claire Nadia Amara Sydney Isabel Layla Grace Audrey Simone Valeria Mei Natalie Autumn Ruby Sienna Vivian Brooke Fiona Daniela Mackenzie Harper Avery Leila Anika Carmen Paige Jasmine'.split(' ');
const EXP_LASTS =
  'Vargas Nguyen Mendoza Singh Castillo Tanaka Park Ramirez Foster Delgado Cooper Shah Mitchell Ramos Jenkins Cho Gutierrez Perez Sullivan Desai Reed Torres Salazar Lin Henderson Guerrero Ross Kowalski Cruz Mensah Coleman Sato Herrera Wallace'.split(' ');

function buildExpandedDemoAthleteSpecs(): DemoCoachAthleteSpec[] {
  // [eventGroup, count, baseCtl, events: [labelM, labelF, distM, baseM, baseF, stepTier, stepSpread, isFieldInches]]
  type EvSpec = readonly [string, string, number, number, number, number, number, boolean?];
  const groups: ReadonlyArray<readonly [CoachEventGroup, number, number, readonly EvSpec[]]> = [
    ['DISTANCE', 17, 54, [['5000m', '5000m', 5000, 982, 1135, 58, 44], ['3200m', '3200m', 3200, 592, 682, 36, 26], ['1600m', '1600m', 1600, 276, 322, 18, 14]]],
    ['MID_DISTANCE', 8, 49, [['800m', '800m', 800, 120, 142, 7, 5], ['1600m', '1600m', 1600, 279, 326, 17, 12]]],
    ['SPRINTS', 15, 40, [['100m', '100m', 100, 11.05, 12.45, 0.45, 0.4], ['200m', '200m', 200, 22.55, 25.6, 0.95, 0.8], ['400m', '400m', 400, 50.8, 59.2, 2.1, 1.6]]],
    ['HURDLES', 7, 40, [['110mH', '100mH', 110, 15.15, 15.6, 0.85, 0.7], ['300mH', '300mH', 300, 40.9, 46.8, 1.9, 1.4]]],
    ['JUMPS', 9, 39, [['LJ', 'LJ', 400, 244, 202, -14, -10, true], ['TJ', 'TJ', 400, 494, 416, -24, -16, true], ['HJ', 'HJ', 400, 71, 61, -4, -3, true]]],
    ['POLE_VAULT', 3, 38, [['PV', 'PV', 400, 160, 124, -12, -8, true]]],
    ['THROWS', 9, 38, [['SP', 'SP', 400, 558, 414, -36, -24, true], ['DT', 'DT', 400, 1640, 1260, -110, -72, true]]],
  ];
  const painMap: Record<string, readonly [NonNullable<SessionCheckInRecord['painArea']>, string, string]> = {
    '18': ['ACHILLES', 'Watch · Achilles', 'Mild left Achilles tightness after hill reps — monitoring volume.'],
    '42': ['HAMSTRING', 'Watch · Hamstring', 'Right hamstring fatigue after fly-30s — capped at 85% tempo.'],
    '63': ['KNEE', 'Watch · Knee', 'Patellar tendon soreness on takeoff leg — shortened approach today.'],
  };

  const expanded: DemoCoachAthleteSpec[] = [...DEMO_COACH_ATHLETE_SPECS];
  let seq = 0;
  for (const [group, count, baseCtl, evs] of groups) {
    for (let gIdx = 0; gIdx < count; gIdx++) {
      const idNum = String(13 + seq);
      const isF = seq % 2 === 1;
      const pairIdx = Math.floor(seq / 2);
      const name = isF
        ? `${EXP_F_FIRSTS[pairIdx]} ${EXP_LASTS[(pairIdx + 11) % EXP_LASTS.length]}`
        : `${EXP_M_FIRSTS[pairIdx]} ${EXP_LASTS[pairIdx]}`;
      const gradYear = 2026 + (seq % 4);
      const squadGroup =
        gradYear === 2029 ? 'Frosh/Soph'
          : gradYear === 2028 ? (seq % 3 === 0 ? 'Varsity' : 'Frosh/Soph')
            : (seq % 3 === 2 ? 'JV' : 'Varsity');
      const tier = squadGroup === 'Varsity' ? 0 : squadGroup === 'JV' ? 1 : 2;
      const spread = (gIdx % 5) * 0.25;
      const [lblM, lblF, distM, baseM, baseF, stepT, stepS, isField] = evs[gIdx % evs.length];
      const val = (isF ? baseF : baseM) + tier * stepT + spread * stepS;
      const fatTimeSecs = Number((isField ? (isF ? 64 : 56) : val).toFixed(2));
      const roundedIn = Math.round(val);
      const displayFatTime = isField
        ? `${Math.floor(roundedIn / 12)}-${String(roundedIn % 12).padStart(2, '0')}`
        : fatTimeSecs < 60
          ? fatTimeSecs.toFixed(2)
          : `${Math.floor(fatTimeSecs / 60)}:${fatTimeSecs % 60 < 10 ? '0' : ''}${(fatTimeSecs % 60).toFixed(2)}`;
      const pain = painMap[idNum];
      const ctl = Math.max(28, baseCtl - tier * 5 + (seq % 5));
      const atl = pain ? ctl + 5 : ctl + ((seq % 5) - 2);
      const readiness = pain ? 62 : 76 + (seq % 14);
      expanded.push({
        idNum,
        name,
        gender: isF ? 'F' : 'M',
        squadGroup,
        eventGroup: group,
        gradYear,
        birthMonthYear: `${gradYear - 18}-${String(((seq * 5) % 12) + 1).padStart(2, '0')}`,
        thresholdPaceSecsPerKm: (isF ? 248 : 218) + tier * 16 + Math.round(spread * 12) + (group === 'THROWS' ? 18 : 0),
        raceEventLabel: isF ? lblF : lblM,
        raceDistanceMeters: isF && lblF === '100mH' ? 100 : distM,
        fatTimeSecs,
        displayFatTime,
        vdot: Number(Math.max(40, (isF ? 55 : 63) - tier * 3.2 - spread * 2.4).toFixed(1)),
        ctl,
        atl,
        tsb: ctl - atl,
        hrv: pain ? 61 : 67 + (seq % 11),
        readiness,
        verdictLabel: pain ? pain[1] : readiness >= 85 ? 'Prime Readiness' : 'On Track',
        rpe: pain ? 7 : 4 + (seq % 4),
        ...(pain ? { painFlag: true, painArea: pain[0], sorenessNote: pain[2], isSorenessWatch: true } : {}),
        hasConnectedWatch: seq % 3 === 0 || seq === 2 || seq === 19,
      });
      seq++;
    }
  }
  return expanded;
}

function buildDemoAthleteActivity(
  id: string,
  dateIso: string,
  name: string,
  distanceMeters: number,
  movingTimeSecs: number,
  trainingLoad: number,
  thresholdPaceSecsPerKm: number,
  officialRace?: {
    meetName: string;
    eventLabel: string;
    eventDistanceMeters: number;
    fatTimeSecs: number;
    displayFatTime: string;
    vdotScore: number;
    placeFinish?: string;
    timingMethod?: 'FAT' | 'HAND';
    splitContext?: TrackSplitTimingContext;
  }
): UnifiedActivity {
  const paceSecsPerKm = movingTimeSecs / Math.max(0.5, distanceMeters / 1000);
  const ratio = thresholdPaceSecsPerKm / Math.max(150, paceSecsPerKm);
  return {
    id,
    startDateLocal: `${dateIso}T15:30:00`,
    name,
    sportCategory: 'Running',
    environment: 'OUTDOOR',
    subType: officialRace ? 'Track' : 'Road',
    movingTimeSecs,
    distanceMeters,
    elevationGainMeters: officialRace ? 0 : 48,
    intensityFactor: Number(ratio.toFixed(2)),
    variabilityIndex: 1.02,
    trainingLoad,
    avgHr: Math.round(148 + ratio * 18),
    maxHr: Math.round(176 + ratio * 12),
    avgCadence: 178,
    avgPaceSecsPerKm: Math.round(paceSecsPerKm),
    gapPaceSecsPerKm: Math.round(paceSecsPerKm),
    aerobicDecouplingPct: 2.1,
    efficiencyFactor: 1.82,
    firstHalfEf: 1.84,
    secondHalfEf: 1.8,
    calories: Math.round(trainingLoad * 9),
    deviceName: officialRace ? 'HY-TEK FAT Timing' : 'GPS Watch',
    zoneSecs: {
      hr: [120, Math.round(movingTimeSecs * 0.5), Math.round(movingTimeSecs * 0.35), Math.round(movingTimeSecs * 0.15), 0],
      pace: [100, Math.round(movingTimeSecs * 0.55), Math.round(movingTimeSecs * 0.3), Math.round(movingTimeSecs * 0.15), 0],
    },
    stravaPrCount: officialRace ? 1 : 0,
    segmentEfforts: [],
    ...(officialRace
      ? {
          officialRaceData: {
            platform: 'Athletic.net',
            meetName: officialRace.meetName,
            eventLabel: officialRace.eventLabel,
            eventDistanceMeters: officialRace.eventDistanceMeters,
            fatTimeSecs: officialRace.fatTimeSecs,
            displayFatTime: officialRace.displayFatTime,
            trackType: 'OUTDOOR_400M',
            placeFinish: officialRace.placeFinish,
            vdotScore: officialRace.vdotScore,
            lapSplitsSecs: [officialRace.fatTimeSecs],
            includeWarmupCooldown: true,
            ...(officialRace.timingMethod ? { timingMethod: officialRace.timingMethod } : {}),
            ...(officialRace.splitContext ? { splitContext: officialRace.splitContext } : {}),
          },
        }
      : {}),
    sourceBadges: officialRace ? ['Official FAT', 'Athletic.net'] : ['Garmin'],
  };
}

export function buildSampleDemoCoachSquad(baseDateIso?: string): TeamSummaryWithRole {
  const todayIso = baseDateIso || getLocalDateIso();
  const teamId = 'demo_team_willow_glen_xc';

  const coachMember: TeamMembershipRecord = {
    membershipId: 'demo-mem-coach',
    teamId,
    role: 'HEAD_COACH',
    squadGroup: 'Coaching Staff',
    coachSpecialtyTitle: 'Head Coach',
    invitedName: 'Coach Morales',
    invitedEmail: 'morales@wghs-track.example.org',
    isMinorU18: false,
    status: 'ACTIVE',
    invitedAt: `${shiftDateIso(todayIso, -45)}T08:00:00Z`,
    joinedAt: `${shiftDateIso(todayIso, -45)}T08:05:00Z`,
  };

  const staffMembers: TeamMembershipRecord[] = [
    {
      membershipId: 'demo-mem-coach-dist',
      teamId,
      role: 'ASSISTANT_COACH',
      squadGroup: 'Coaching Staff',
      coachSpecialtyTitle: 'Distance Coach',
      coachEventGroups: ['DISTANCE', 'MID_DISTANCE'],
      invitedName: 'Coach Elena Alvarez',
      invitedEmail: 'alvarez@wghs-track.example.org',
      isMinorU18: false,
      status: 'ACTIVE',
      invitedAt: `${shiftDateIso(todayIso, -44)}T08:00:00Z`,
      joinedAt: `${shiftDateIso(todayIso, -44)}T09:15:00Z`,
    },
    {
      membershipId: 'demo-mem-coach-sp',
      teamId,
      role: 'ASSISTANT_COACH',
      squadGroup: 'Coaching Staff',
      coachSpecialtyTitle: 'Sprints & Hurdles Coach',
      coachEventGroups: ['SPRINTS', 'HURDLES'],
      invitedName: 'Coach Marcus Davis',
      invitedEmail: 'davis@wghs-track.example.org',
      isMinorU18: false,
      status: 'ACTIVE',
      invitedAt: `${shiftDateIso(todayIso, -43)}T08:00:00Z`,
      joinedAt: `${shiftDateIso(todayIso, -43)}T10:00:00Z`,
    },
    {
      membershipId: 'demo-mem-coach-jpv',
      teamId,
      role: 'ASSISTANT_COACH',
      squadGroup: 'Coaching Staff',
      coachSpecialtyTitle: 'Jumps & Pole Vault Coach',
      coachEventGroups: ['JUMPS', 'POLE_VAULT'],
      invitedName: 'Coach Priya Nguyen',
      invitedEmail: 'nguyen@wghs-track.example.org',
      isMinorU18: false,
      status: 'ACTIVE',
      invitedAt: `${shiftDateIso(todayIso, -42)}T08:00:00Z`,
      joinedAt: `${shiftDateIso(todayIso, -42)}T11:20:00Z`,
    },
    {
      membershipId: 'demo-mem-coach-thr',
      teamId,
      role: 'ASSISTANT_COACH',
      squadGroup: 'Coaching Staff',
      coachSpecialtyTitle: 'Throws Coach',
      coachEventGroups: ['THROWS'],
      invitedName: "Coach Sean O'Connor",
      invitedEmail: 'oconnor@wghs-track.example.org',
      isMinorU18: false,
      status: 'ACTIVE',
      invitedAt: `${shiftDateIso(todayIso, -41)}T08:00:00Z`,
      joinedAt: `${shiftDateIso(todayIso, -41)}T14:00:00Z`,
    },
  ];

  const dateMinus40 = shiftDateIso(todayIso, -40);
  const dateMinus38 = shiftDateIso(todayIso, -38);
  const dateMinus9 = shiftDateIso(todayIso, -9);
  const dateMinus5 = shiftDateIso(todayIso, -5);
  const dateMinus3 = shiftDateIso(todayIso, -3);
  const dateMinus2 = shiftDateIso(todayIso, -2);
  const dateMinus1 = shiftDateIso(todayIso, -1);
  const wellnessOffsetDates = [-6, -5, -4, -3, -2, -1, 0].map((d) => ({
    d,
    dateStr: shiftDateIso(todayIso, d),
  }));
  const allCoachSpecs = buildExpandedDemoAthleteSpecs();

  const athleteMembers: TeamMembershipRecord[] = allCoachSpecs.map((spec, idx) => {
    const isCoreTwelve = idx < 12;
    const membershipId = `demo-mem-ath-${spec.idNum}`;
    const hasConnectedWatch =
      typeof spec.hasConnectedWatch === 'boolean'
        ? spec.hasConnectedWatch
        : spec.idNum !== '12';
    const raceActivity = buildDemoAthleteActivity(
      `demo-race-${spec.idNum}`,
      dateMinus9,
      `Crystal Springs / Track Opener — ${spec.raceEventLabel}`,
      spec.raceDistanceMeters,
      Math.round(spec.fatTimeSecs),
      Math.max(35, Math.round(spec.fatTimeSecs / 12)),
      spec.thresholdPaceSecsPerKm,
      {
        meetName: 'BVAL Center Meet #1',
        eventLabel: spec.raceEventLabel,
        eventDistanceMeters: spec.raceDistanceMeters,
        fatTimeSecs: spec.fatTimeSecs,
        displayFatTime: spec.displayFatTime,
        vdotScore: spec.vdot,
        placeFinish: `#${idx + 1}`,
      }
    );

    const relayFlyingActivity =
      spec.idNum === '09'
        ? buildDemoAthleteActivity(
            `demo-relay-${spec.idNum}`,
            dateMinus5,
            '4x400m Flying Relay Leg #2 (Hand→FAT)',
            400,
            51,
            32,
            spec.thresholdPaceSecsPerKm,
            {
              meetName: 'BVAL Center Meet #1',
              eventLabel: '400m',
              eventDistanceMeters: 400,
              fatTimeSecs: 51.42,
              displayFatTime: '51.42',
              vdotScore: spec.vdot,
              placeFinish: 'Leg #2',
              timingMethod: 'HAND',
              splitContext: 'RELAY_FLYING',
            }
          )
        : null;

    const recentActivities: UnifiedActivity[] = isCoreTwelve
      ? [
          buildDemoAthleteActivity(
            `demo-act-${spec.idNum}-1`,
            dateMinus1,
            idx === 1 ? 'Easy Aerobic Spin (Safe-Sport Swap)' : 'Threshold Aerobic Run · 45m',
            8400,
            2450,
            idx === 2 ? 96 : 64,
            spec.thresholdPaceSecsPerKm
          ),
          buildDemoAthleteActivity(
            `demo-act-${spec.idNum}-3`,
            dateMinus3,
            '4 × 800m CV + 4 × 200m Strides',
            9600,
            2820,
            idx === 2 ? 112 : 78,
            spec.thresholdPaceSecsPerKm
          ),
          buildDemoAthleteActivity(
            `demo-act-${spec.idNum}-5`,
            dateMinus5,
            'Willow Glen Aerobic Loop',
            10200,
            2940,
            62,
            spec.thresholdPaceSecsPerKm
          ),
        ]
      : [
          buildDemoAthleteActivity(
            `demo-act-${spec.idNum}-1`,
            dateMinus1,
            hasConnectedWatch
              ? `${spec.eventGroup.replace('_', ' ')} Group Session`
              : 'Track Group Practice · Coach Logged',
            spec.eventGroup === 'DISTANCE' || spec.eventGroup === 'MID_DISTANCE' ? 7600 : 3200,
            spec.eventGroup === 'DISTANCE' || spec.eventGroup === 'MID_DISTANCE' ? 2280 : 1200,
            54 + (idx % 18),
            spec.thresholdPaceSecsPerKm
          ),
        ];

    const wellnessSlice = isCoreTwelve ? wellnessOffsetDates : wellnessOffsetDates.slice(4);
    const wellnessDays: UnifiedWellnessDay[] = wellnessSlice.map(({ d, dateStr }) => {
      const dayShift = (6 + d) * 0.2;
      return {
        date: dateStr,
        ctl: Number((spec.ctl - 0.6 + dayShift).toFixed(1)),
        atl: Number((spec.atl - 0.8 + dayShift * 1.2).toFixed(1)),
        tsb: Number((spec.tsb + (d === 0 ? 0 : 0.4)).toFixed(1)),
        loadRatio: Number((spec.atl / Math.max(1, spec.ctl)).toFixed(2)),
        rampRate: Number((spec.ctl * 0.04).toFixed(1)),
        hrvRMSSD: spec.hrv,
        hrvBaseline7d: spec.hrv + 2,
        hrvNormalBandLow: spec.hrv - 8,
        hrvNormalBandHigh: spec.hrv + 8,
        hrvStatus: spec.hrv < 63 ? 'Low' : 'Balanced',
        restingHR: 50 + (idx % 5),
        sleepSecs: 27600,
        sleepScore: spec.readiness,
        weightKg: 0,
        readinessStatus:
          spec.tsb < -18 ? 'Caution' : spec.painFlag ? 'Strain' : 'Optimal',
        dailyLoad: d === -1 ? (idx === 2 ? 96 : 64) : d === -3 ? 78 : 48,
      };
    });

    const sessionCheckIns: SessionCheckInRecord[] = isCoreTwelve
      ? [
          {
            id: `demo-ci-ath-${spec.idNum}-today`,
            date: todayIso,
            rpe: spec.rpe,
            painFlag: Boolean(spec.painFlag),
            ...(spec.painArea ? { painArea: spec.painArea } : {}),
            ...(spec.sorenessNote ? { sorenessNote: spec.sorenessNote } : {}),
            ...(spec.autoSwapped ? { autoSwappedToRecovery: true } : {}),
            legFeel: spec.tsb < -15 || spec.painFlag ? 'HEAVY' : 'FRESH',
            createdAt: `${todayIso}T07:35:00Z`,
          },
          {
            id: `demo-ci-ath-${spec.idNum}-yest`,
            date: dateMinus2,
            rpe: Math.max(4, spec.rpe - 1),
            painFlag: false,
            legFeel: 'NORMAL',
            createdAt: `${dateMinus2}T17:15:00Z`,
          },
        ]
      : [
          {
            id: `demo-ci-ath-${spec.idNum}-today`,
            date: todayIso,
            rpe: spec.rpe,
            painFlag: Boolean(spec.painFlag),
            ...(spec.painArea ? { painArea: spec.painArea } : {}),
            ...(spec.sorenessNote ? { sorenessNote: spec.sorenessNote } : {}),
            legFeel: spec.painFlag ? 'HEAVY' : idx % 3 === 0 ? 'NORMAL' : 'FRESH',
            createdAt: `${todayIso}T07:35:00Z`,
          },
        ];

    const lastName = spec.name.split(' ')[1] || 'Family';
    const isMissingDemoIce = idx === 1 || idx === 14 || idx === 37 || idx === 62;
    const isPhotoOptOutDemo = idx === 4 || idx === 21 || idx === 53;

    return {
      membershipId,
      teamId,
      role: 'ATHLETE',
      genderDivision: spec.gender,
      squadGroup: spec.squadGroup,
      eventGroup: spec.eventGroup,
      invitedName: spec.name,
      invitedEmail: `${spec.name.toLowerCase().replace(/\s+/g, '.')}@wghs.example.org`,
      parentGuardianEmail: `guardian.${lastName.toLowerCase()}@family.example.org`,
      ...(!isMissingDemoIce
        ? {
            emergencyContact: {
              name: `${idx % 2 === 0 ? 'Pat' : 'Jordan'} ${lastName}`,
              phone: `408-555-${String(1000 + idx * 11).slice(-4)}`,
              relationship: idx % 2 === 0 ? 'Mother' : 'Father',
            },
          }
        : {}),
      ...(isPhotoOptOutDemo ? { photoReleaseOptOut: true } : {}),
      graduationYear: spec.gradYear,
      birthMonthYear: spec.birthMonthYear,
      isMinorU18: true,
      parentConsentStatus: 'ACKNOWLEDGED',
      seedMarkOrFtp: `${spec.raceEventLabel} ${spec.displayFatTime}`,
      externalSource: 'ATHLETIC_NET',
      externalAthleteId: `anet-wg-${spec.idNum}`,
      status: spec.painFlag && !spec.isSorenessWatch ? 'INJURED' : 'ACTIVE',
      invitedAt: `${dateMinus40}T09:00:00Z`,
      joinedAt: `${dateMinus38}T16:10:00Z`,
      sharingTier: 'SUMMARY_ONLY',
      coachRecordedActivities: relayFlyingActivity
        ? [raceActivity, relayFlyingActivity]
        : [raceActivity],
      liveSnapshot: {
        updatedAt: `${todayIso}T08:00:00Z`,
        hasConnectedWatch,
        verdictLabel: spec.verdictLabel,
        readinessScore: spec.readiness,
        ctl: spec.ctl,
        atl: spec.atl,
        tsb: spec.tsb,
        acuteLoad7d: Math.round(spec.atl * 6.2),
        lowAerobicPct: 76,
        highAerobicPct: 18,
        neuromuscularPct: 6,
        caraHours7d: Number((5.2 + (idx % 4) * 0.6).toFixed(1)),
        thresholdPaceSecsPerKm: spec.thresholdPaceSecsPerKm,
        safeSportHideWeight: true,
        birthMonthYear: spec.birthMonthYear,
        sharingTier: 'SUMMARY_ONLY',
        wellnessDays,
        activities: recentActivities,
        sessionCheckIns,
        safeSportWatch: {
          trafficLight: spec.painFlag
            ? spec.isSorenessWatch
              ? 'AMBER_WATCH'
              : 'RED_MEDICAL_REVIEW'
            : spec.tsb < -18
              ? 'AMBER_WATCH'
              : 'GREEN_CLEAR',
          coachSafeSummaryLabel: spec.painFlag
            ? spec.isSorenessWatch
              ? `Soreness Watch (${spec.painArea || 'General'})`
              : 'Medical Check Recommended (Shin Pain)'
            : spec.tsb < -18
              ? 'Elevated Acute Strain (ACWR 1.44)'
              : 'Healthy Baseline',
        },
      },
    };
  });

  const broadcastWorkouts: TeamBroadcastWorkout[] = [
    {
      broadcastId: 'bw_demo_track_cv',
      teamId,
      targetSquadGroup: 'ALL',
      date: shiftDateIso(todayIso, 2),
      name: '4 × 1000m CV + 4 × 200m Strides',
      sportCategory: 'Running',
      plannedDurationSecs: 3300,
      plannedLoad: 74,
      workoutSyntax:
        'Warmup\n- 2mi Z1 Warmup\n\nMain Set 1\n- 4x1000m at CV pace (90s jog)\n\nMain Set 2\n- 4x200m at mile pace (200m jog)\n\nCooldown\n- 1.5mi Z1 Cooldown',
      description: '2 mi WU · 4×1000m CV + 4×200m Strides · 1.5 mi CD',
      scheduledTime: '15:45',
      sessionSlot: 'SINGLE',
      locationName: 'Willow Glen Track',
      locationCategory: 'TRACK',
      pushedByCoachName: 'Coach Morales',
      createdAt: `${todayIso}T09:00:00Z`,
    },
    {
      broadcastId: 'bw_demo_meet_bval2',
      teamId,
      targetSquadGroup: 'ALL',
      date: shiftDateIso(todayIso, 6),
      name: 'BVAL League Center Meet #2 @ Montgomery Hill',
      sportCategory: 'Running',
      plannedDurationSecs: 3600,
      plannedLoad: 88,
      workoutSyntax: 'Warmup\n- 2mi Z1 Warmup\n\nMain Set 1\n- 1x4800m at CV pace (3m)',
      description: 'Bus departs Willow Glen HS main gate at 13:30.',
      scheduledTime: '15:30',
      locationName: 'Montgomery Hill Park',
      locationCategory: 'XC_COURSE',
      isOfficialMeet: true,
      externalSource: 'ATHLETIC_NET',
      pushedByCoachName: 'Coach Morales',
      createdAt: `${todayIso}T09:00:00Z`,
    },
    {
      broadcastId: 'bw_demo_meet_crystal',
      teamId,
      targetSquadGroup: 'ALL',
      date: shiftDateIso(todayIso, 14),
      name: 'Crystal Springs Invitational (2.95 mi XC)',
      sportCategory: 'Running',
      plannedDurationSecs: 3600,
      plannedLoad: 92,
      workoutSyntax: 'Warmup\n- 2mi Z1 Warmup\n\nMain Set 1\n- 1x4750m at 5K pace (3m)',
      description: 'Varsity & JV races at Hallmark Park / Crystal Springs course.',
      scheduledTime: '10:00',
      locationName: 'Crystal Springs XC Course, Belmont',
      locationCategory: 'XC_COURSE',
      isOfficialMeet: true,
      externalSource: 'ATHLETIC_NET',
      pushedByCoachName: 'Coach Morales',
      createdAt: `${todayIso}T09:00:00Z`,
    },
    {
      broadcastId: 'bw_demo_meet_ccs',
      teamId,
      targetSquadGroup: 'Varsity',
      date: shiftDateIso(todayIso, 28),
      name: 'CCS Section XC Championships',
      sportCategory: 'Running',
      plannedDurationSecs: 3900,
      plannedLoad: 95,
      workoutSyntax: 'Warmup\n- 2mi Z1 Warmup\n\nMain Set 1\n- 1x4800m at 5K pace (3m)',
      description: 'Toro Park 3.0 mi Championship Course.',
      scheduledTime: '11:15',
      locationName: 'Toro Park, Salinas',
      locationCategory: 'XC_COURSE',
      isOfficialMeet: true,
      externalSource: 'ATHLETIC_NET',
      pushedByCoachName: 'Coach Morales',
      createdAt: `${todayIso}T09:00:00Z`,
    },
  ];

  const workoutLibrary: TeamWorkoutLibraryTemplate[] = [
    {
      id: 'lib-demo-cv-800s',
      name: '5×800m CV + 4×200m R',
      category: 'TRACK',
      sportCategory: 'Running',
      workoutSyntax: 'Warmup\n- 2mi Z1 Warmup\n\nMain Set 1\n- 5x800m at CV pace (90s jog)\n\nMain Set 2\n- 4x200m at mile pace (200m jog)\n\nCooldown\n- 2mi Z1 Cooldown',
      description: 'Aerobic power + closing leg turnover for 1600m/5000m runners.',
      plannedDurationSecs: 3420,
      plannedLoad: 78,
      createdByName: 'Coach Morales',
      createdAt: `${shiftDateIso(todayIso, -12)}T12:00:00Z`,
    },
    {
      id: 'lib-demo-subt-1000',
      name: '6×1000m Sub-T Track Ladder',
      category: 'TRACK',
      sportCategory: 'Running',
      workoutSyntax: 'Warmup\n- 2mi Z1 Warmup\n\nMain Set 1\n- 6x1000m at Sub-T pace (60s jog)\n\nCooldown\n- 1.5mi Z1 Cooldown',
      description: 'Bakken-style controlled lactate ceiling with short 60s float.',
      plannedDurationSecs: 3600,
      plannedLoad: 76,
      createdByName: 'Coach Morales',
      createdAt: `${shiftDateIso(todayIso, -10)}T12:00:00Z`,
    },
    {
      id: 'lib-demo-xc-hills',
      name: 'Montgomery Hill XC Tempo + 6×150m',
      category: 'XC_TEMPO',
      sportCategory: 'Running',
      workoutSyntax: 'Warmup\n- 1.5mi Z1 Warmup\n\nMain Set 1\n- 3x1600m at CV pace (90s jog)\n\nMain Set 2\n- 6x150m at mile pace (walk back)\n\nCooldown\n- 1.5mi Z1 Cooldown',
      description: 'Specific undulating XC strength before BVAL meets.',
      plannedDurationSecs: 3300,
      plannedLoad: 74,
      createdByName: 'Coach Morales',
      createdAt: `${shiftDateIso(todayIso, -8)}T12:00:00Z`,
    },
    {
      id: 'lib-demo-road-prog',
      name: '40m Aerobic Progression Run',
      category: 'ROAD',
      sportCategory: 'Running',
      workoutSyntax: 'Warmup\n- 10m 68% Pace\n\nMain Set 1\n- 30m 84% Pace\n\nCooldown\n- 10m 66% Pace',
      description: 'Controlled midweek aerobic durability block.',
      plannedDurationSecs: 3000,
      plannedLoad: 64,
      createdByName: 'Coach Morales',
      createdAt: `${shiftDateIso(todayIso, -6)}T12:00:00Z`,
    },
    {
      id: 'lib-demo-spin-flush',
      name: 'Zero-Impact Aerobic Spin Flush (45m)',
      category: 'CYCLING',
      sportCategory: 'Cycling',
      workoutSyntax: 'Warmup\n- 10m 55% FTP Warmup\n\nMain Set 1\n- 25m 68% FTP (95 rpm)\n\nCooldown\n- 10m 52% FTP Cooldown',
      description: 'Shin-safe cross-training load substitution.',
      plannedDurationSecs: 2700,
      plannedLoad: 42,
      createdByName: 'Coach Morales',
      createdAt: `${shiftDateIso(todayIso, -5)}T12:00:00Z`,
    },
    {
      id: 'lib-demo-shakeout',
      name: 'Pre-Meet Shakeout + 4×100m Strides',
      category: 'RECOVERY',
      sportCategory: 'Running',
      workoutSyntax: 'Warmup\n- 1.5mi Z1 Warmup\n\nMain Set 1\n- 4x150m at mile pace (90s walk)\n\nCooldown\n- 1mi Z1 Cooldown',
      description: 'Neuromuscular prime 24h before Invitational racing.',
      plannedDurationSecs: 1800,
      plannedLoad: 32,
      createdByName: 'Coach Morales',
      createdAt: `${shiftDateIso(todayIso, -4)}T12:00:00Z`,
    },
  ];

  const workoutComments: TeamWorkoutComment[] = [
    {
      id: 'demo-comment-1',
      teamId,
      targetMembershipId: 'demo-mem-ath-02',
      targetAthleteName: 'Maya Chen',
      workoutDate: todayIso,
      authorSid: 'demo-mem-coach',
      authorName: 'Coach Morales',
      authorRole: 'HEAD_COACH',
      body: 'Saw the right medial shin soreness flag — keep today on the stationary bike spin (Z1/Z2) and check in with our Athletic Trainer after 6th period.',
      guardianCcApplied: true,
      guardianVisible: true,
      createdAt: `${todayIso}T08:10:00Z`,
    },
    {
      id: 'demo-comment-2',
      teamId,
      targetMembershipId: 'demo-mem-ath-01',
      targetAthleteName: 'Lucas Alvarez',
      workoutDate: shiftDateIso(todayIso, -1),
      authorSid: 'demo-mem-coach',
      authorName: 'Coach Morales',
      authorRole: 'HEAD_COACH',
      body: 'Strong even splits on the final 800m rep. Stay capped at CV pace on Thursday ahead of BVAL #2.',
      guardianCcApplied: true,
      guardianVisible: true,
      createdAt: `${shiftDateIso(todayIso, -1)}T18:20:00Z`,
    },
  ];

  const buildLocalDaytimeIso = (hour24: number, minute: number): string => {
    const parts = String(todayIso || '').split('-').map(Number);
    const [y, m, d] = parts;
    const dt =
      parts.length >= 3 && Number.isFinite(y) && y >= 2000 && Number.isFinite(m) && Number.isFinite(d)
        ? new Date(y, m - 1, d, hour24, minute, 0)
        : new Date(2026, 3, 12, hour24, minute, 0);
    return Number.isNaN(dt.getTime()) ? new Date(2026, 3, 12, hour24, minute, 0).toISOString() : dt.toISOString();
  };

  const guardianSafetyAlerts: GuardianSafetyAlertRecord[] = [
    {
      id: 'demo-alert-maya-shin',
      teamId,
      targetMembershipId: 'demo-mem-ath-02',
      athleteName: 'Maya Chen',
      sourceCheckInId: 'demo-ci-ath-02-today',
      severity: 'HIGH',
      category: 'PAIN_FLAG',
      summary:
        'Maya Chen reported right medial shin pain (SHIN) and auto-swapped to Easy Aerobic Spin (Zero-Impact).',
      painLocation: 'SHIN',
      guardianEmailMasked: 'g***@family.example.org',
      deliveryStatus: 'SENT',
      createdAt: buildLocalDaytimeIso(14, 15),
    },
  ];

  const teamMessages: TeamMessageRecord[] = [
    {
      id: 'demo-msg-all-1',
      teamId,
      channelId: 'team:all',
      channelScope: 'ALL_TEAM',
      senderSid: 'demo-coach-sid',
      senderMembershipId: 'demo-mem-coach',
      senderName: 'Coach Morales',
      senderRole: 'HEAD_COACH',
      body: 'Track practice starts 3:15 PM sharp today. Bring training flats AND spikes for curve exchanges.',
      createdAt: buildLocalDaytimeIso(14, 45),
      guardianCcApplied: true,
      secondAdultVisible: true,
      acknowledgedByMembershipIds: ['demo-mem-ath-01', 'demo-mem-ath-02'],
    },
    {
      id: 'demo-msg-sprints-1',
      teamId,
      channelId: 'group:SPRINTS',
      channelScope: 'EVENT_GROUP',
      eventGroup: 'SPRINTS',
      senderSid: 'demo-coach-sid',
      senderMembershipId: 'demo-mem-coach',
      senderName: 'Coach Morales',
      senderRole: 'HEAD_COACH',
      body: 'Sprints & 4x100m crew: blind handoff tape marks at 18 steps in Lane 4 today.',
      createdAt: buildLocalDaytimeIso(15, 0),
      guardianCcApplied: true,
      secondAdultVisible: true,
      acknowledgedByMembershipIds: ['demo-mem-coach'],
    },
    {
      id: 'demo-msg-staff-1',
      teamId,
      channelId: 'staff:only',
      channelScope: 'COACHES_STAFF',
      senderSid: 'demo-coach-sid',
      senderMembershipId: 'demo-mem-coach',
      senderName: 'Coach Morales',
      senderRole: 'HEAD_COACH',
      body: 'Staff note: Maya Chen flagged mild right shin tightness this afternoon; cap her on grass tempo today.',
      createdAt: buildLocalDaytimeIso(15, 10),
      guardianCcApplied: false,
      secondAdultVisible: true,
      acknowledgedByMembershipIds: ['demo-mem-coach'],
    },
    {
      id: 'demo-msg-dm-1',
      teamId,
      channelId: 'dm:demo-mem-ath-02',
      channelScope: 'DIRECT_TRANSPARENT',
      targetMembershipId: 'demo-mem-ath-02',
      targetAthleteName: 'Maya Chen',
      senderSid: 'demo-coach-sid',
      senderMembershipId: 'demo-mem-coach',
      senderName: 'Coach Morales',
      senderRole: 'HEAD_COACH',
      body: 'Saw your shin soreness note — switch to pool/bike flush today. Guardian CC included.',
      createdAt: buildLocalDaytimeIso(15, 15),
      guardianCcApplied: true,
      secondAdultVisible: true,
      acknowledgedByMembershipIds: ['demo-mem-coach'],
    },
  ];

  const messagingPolicy: TeamMessagingPolicy = {
    athleteRepliesEnabled: true,
    quietHoursStartHour: 21,
    quietHoursEndHour: 6,
    requireGuardianCcForMinors: true,
  };

  const announcements: TeamAnnouncementRecord[] = [
    {
      id: 'demo-ann-bus-bval',
      teamId,
      title: 'BVAL Center Meet #2 Bus Departure 1:30 PM',
      body: 'Athletes check out from 6th period at 1:15 PM; bring both spikes and warmups for Montgomery Hill.',
      category: 'MEET_LOGISTICS',
      publishToParentHub: true,
      authorName: 'Coach Morales',
      createdAt: `${todayIso}T08:15:00Z`,
    },
    {
      id: 'demo-ann-track-rain',
      teamId,
      title: 'Jumps & Vault Pit Covers On After 4:45 PM',
      body: 'PV and HJ groups jump first at 3:20 PM sharp before evening coastal mist rolls in.',
      category: 'WEATHER',
      targetEventGroups: ['JUMPS', 'POLE_VAULT'],
      publishToParentHub: true,
      authorName: 'Coach Morales',
      createdAt: `${shiftDateIso(todayIso, -1)}T16:10:00Z`,
    },
  ];

  const fieldMarkLogs: FieldEventLogRecord[] = [
    {
      id: 'demo-field-lj-08',
      teamId,
      membershipId: 'demo-mem-ath-08',
      athleteName: 'Hannah Kim',
      date: shiftDateIso(todayIso, -2),
      eventCode: 'LJ',
      eventGroup: 'JUMPS',
      isCompetition: false,
      meetOrPracticeTitle: 'Full-Approach Runway Check',
      approachSteps: 16,
      attempts: [
        { attemptNumber: 1, outcome: 'MARK', markMeters: 5.18 },
        { attemptNumber: 2, outcome: 'FOUL' },
        { attemptNumber: 3, outcome: 'MARK', markMeters: 5.38 },
      ],
      bestMarkMeters: 5.38,
      rpe: 7,
      createdAt: `${shiftDateIso(todayIso, -2)}T16:30:00Z`,
    },
    {
      id: 'demo-field-hj-07',
      teamId,
      membershipId: 'demo-mem-ath-07',
      athleteName: 'Mateo Flores',
      date: shiftDateIso(todayIso, -3),
      eventCode: 'HJ',
      eventGroup: 'JUMPS',
      isCompetition: true,
      meetOrPracticeTitle: 'BVAL Center Meet #1',
      approachSteps: 10,
      attempts: [
        { attemptNumber: 1, outcome: 'CLEAR', barHeightMeters: 1.78 },
        { attemptNumber: 2, outcome: 'MISS', barHeightMeters: 1.83 },
        { attemptNumber: 3, outcome: 'CLEAR', barHeightMeters: 1.83 },
        { attemptNumber: 4, outcome: 'CLEAR', barHeightMeters: 1.88 },
        { attemptNumber: 5, outcome: 'MISS', barHeightMeters: 1.93 },
      ],
      bestMarkMeters: 1.88,
      rpe: 8,
      createdAt: `${shiftDateIso(todayIso, -3)}T17:15:00Z`,
    },
    {
      id: 'demo-field-pv-10',
      teamId,
      membershipId: 'demo-mem-ath-10',
      athleteName: 'Chloe Okafor',
      date: shiftDateIso(todayIso, -2),
      eventCode: 'PV',
      eventGroup: 'POLE_VAULT',
      isCompetition: false,
      meetOrPracticeTitle: '6-Left Vault Session',
      poleSpec: "12'6\" 135 lb UCS Spirit",
      approachSteps: 12,
      attempts: [
        { attemptNumber: 1, outcome: 'CLEAR', barHeightMeters: 3.35 },
        { attemptNumber: 2, outcome: 'CLEAR', barHeightMeters: 3.51 },
        { attemptNumber: 3, outcome: 'MISS', barHeightMeters: 3.66 },
      ],
      bestMarkMeters: 3.51,
      rpe: 7,
      createdAt: `${shiftDateIso(todayIso, -2)}T16:50:00Z`,
    },
    {
      id: 'demo-field-sp-11',
      teamId,
      membershipId: 'demo-mem-ath-11',
      athleteName: 'Liam Gallagher',
      date: shiftDateIso(todayIso, -1),
      eventCode: 'SP',
      eventGroup: 'THROWS',
      isCompetition: false,
      meetOrPracticeTitle: 'Glide Ring Heavy Implement Reps',
      implementSpec: '12 lb Shot',
      attempts: [
        { attemptNumber: 1, outcome: 'MARK', markMeters: 13.84 },
        { attemptNumber: 2, outcome: 'MARK', markMeters: 14.38 },
        { attemptNumber: 3, outcome: 'FOUL' },
      ],
      bestMarkMeters: 14.38,
      rpe: 7,
      createdAt: `${shiftDateIso(todayIso, -1)}T16:45:00Z`,
    },
  ];

  const injuryCases: TeamInjuryCaseRecord[] = [
    {
      id: 'demo-inj-maya-shin',
      teamId,
      membershipId: 'demo-mem-ath-02',
      athleteName: 'Maya Chen',
      bodyRegion: 'SHIN',
      severity: 'MODERATE',
      rtpStage: 'MODIFIED',
      restrictions:
        'No track intervals or spikes; stationary bike spin (Z1/Z2) + post-session ice cup.',
      coachGuidance:
        'Zero-impact aerobic flush during track day; check in with Athletic Trainer after 6th period.',
      targetReturnDate: shiftDateIso(todayIso, 7),
      createdAt: `${todayIso}T08:05:00.000Z`,
      updatedAt: `${todayIso}T08:15:00.000Z`,
      updatedByName: 'Athletic Trainer',
    },
  ];

  const attendanceByDate: Record<string, Record<string, TeamAttendanceRecord>> = {
    [todayIso]: {
      'demo-mem-ath-01': {
        date: todayIso,
        membershipId: 'demo-mem-ath-01',
        status: 'PRESENT',
        verifiedOnSite: true,
        distanceMeters: 18,
        venueId: 'venue-wghs-track',
        venueName: 'Willow Glen High School Track',
        method: 'GPS_GEOFENCE',
        checkedInAt: `${todayIso}T15:10:00Z`,
        updatedAt: `${todayIso}T15:10:00Z`,
      },
      'demo-mem-ath-02': {
        date: todayIso,
        membershipId: 'demo-mem-ath-02',
        status: 'INJURED_MODIFIED',
        note: 'AT Modified · Stationary bike spin (Z1/Z2)',
        updatedAt: `${todayIso}T15:08:00Z`,
      },
      'demo-mem-ath-04': {
        date: todayIso,
        membershipId: 'demo-mem-ath-04',
        status: 'PRESENT',
        verifiedOnSite: true,
        distanceMeters: 34,
        venueId: 'venue-wghs-track',
        venueName: 'Willow Glen High School Track',
        method: 'GPS_GEOFENCE',
        checkedInAt: `${todayIso}T15:12:00Z`,
        updatedAt: `${todayIso}T15:12:00Z`,
      },
    },
  };

  return {
    brand: {
      teamId,
      slug: 'willow-glen-high-school-xc',
      joinCode: 'WGHS26',
      name: 'Willow Glen High School XC',
      shortName: 'WGHS XC',
      mascotOrMotto: 'Rams XC & Track',
      districtName: 'San Jose Unified School District',
      practiceVenues: [
        {
          id: 'venue-wghs-track',
          name: 'Willow Glen High School Track',
          category: 'TRACK',
          latitude: 37.3025,
          longitude: -121.8942,
          radiusMeters: 250,
          enabled: true,
        },
      ],
      orgType: 'HIGH_SCHOOL',
      primarySport: 'Running',
      primaryHex: '#B83A24',
      secondaryHex: '#D8FF2A',
      defaultSafeSportShield: true,
      enableParentGuardianCc: true,
      requirePhotoOptOutAlbumAttestation: true,
      coachDisplayName: 'Coach Morales',
      planTier: 'FOUNDING_TEAM',
      externalSync: {
        platform: 'ATHLETIC_NET',
        athleticNetSchoolId: '1073',
        athleticNetSportSlug: 'xc',
        athleticNetUrl: 'https://www.athletic.net/CrossCountry/School.aspx?SchoolID=1073',
        teamFilterKeyword: 'Willow Glen',
        enablePublicParentHub: true,
        lastSyncedAt: `${todayIso}T08:00:00Z`,
      },
      createdAt: `${shiftDateIso(todayIso, -45)}T08:00:00Z`,
    },
    myRole: 'HEAD_COACH',
    mySquadGroup: 'Coaching Staff',
    myCoachSpecialtyTitle: 'Head Coach',
    myMembershipId: 'demo-mem-coach',
    totalInvited: athleteMembers.length,
    openedCount: athleteMembers.length,
    activeCount: athleteMembers.filter((m) => m.status === 'ACTIVE').length,
    watchConnectedCount: athleteMembers.filter((m) => Boolean(m.liveSnapshot?.hasConnectedWatch))
      .length,
    memberships: [coachMember, ...staffMembers, ...athleteMembers],
    broadcastWorkouts,
    workoutLibrary,
    workoutComments,
    guardianSafetyAlerts,
    injuryCases,
    attendanceByDate,
    announcements,
    fieldMarkLogs,
    teamMessages,
    messagingPolicy,
    activeSeasonId: 'demo-season-spring-2027-track',
    seasons: [
      {
        seasonId: 'demo-season-spring-2027-track',
        label: 'Spring 2027 Track & Field',
        seasonCode: 'SPRING_TRACK',
        programDiscipline: 'XC_AND_TRACK',
        startDate: shiftDateIso(todayIso, -45),
        isActive: true,
        rosterSnapshot: athleteMembers.map((m) => ({
          membershipId: m.membershipId,
          invitedName: m.invitedName,
          role: m.role,
          squadGroup: m.squadGroup,
          eventGroup: m.eventGroup,
          gradYear: m.graduationYear,
          status: m.status,
          seedMarkOrFtp: m.seedMarkOrFtp,
        })),
        totalAthletes: athleteMembers.length,
        createdAt: `${shiftDateIso(todayIso, -45)}T08:00:00Z`,
      },
      {
        seasonId: 'demo-season-winter-2026-indoor',
        label: 'Indoor Winter 2026-2027',
        seasonCode: 'WINTER_INDOOR',
        programDiscipline: 'TRACK_FIELD',
        startDate: '2026-12-01',
        endDate: '2027-02-15',
        isActive: false,
        archivedAt: `${shiftDateIso(todayIso, -46)}T18:00:00Z`,
        rosterSnapshot: athleteMembers.slice(0, 6).map((m) => ({
          membershipId: m.membershipId,
          invitedName: m.invitedName,
          role: m.role,
          squadGroup: m.squadGroup,
          eventGroup: m.eventGroup,
          gradYear: m.graduationYear,
          status: 'ACTIVE',
          seedMarkOrFtp: m.seedMarkOrFtp,
        })),
        totalAthletes: 6,
        createdAt: '2026-12-01T08:00:00Z',
      },
      {
        seasonId: 'demo-season-fall-2026-xc',
        label: 'Fall 2026 Cross Country',
        seasonCode: 'FALL_XC',
        programDiscipline: 'CROSS_COUNTRY',
        startDate: '2026-08-18',
        endDate: '2026-11-28',
        isActive: false,
        archivedAt: '2026-11-28T20:00:00Z',
        rosterSnapshot: athleteMembers
          .filter((m) => m.eventGroup === 'DISTANCE' || m.eventGroup === 'MID_DISTANCE')
          .map((m) => ({
            membershipId: m.membershipId,
            invitedName: m.invitedName,
            role: m.role,
            squadGroup: m.squadGroup,
            eventGroup: m.eventGroup,
            gradYear: m.graduationYear,
            status: 'ACTIVE',
            seedMarkOrFtp: m.seedMarkOrFtp,
          })),
        totalAthletes: athleteMembers.filter(
          (m) => m.eventGroup === 'DISTANCE' || m.eventGroup === 'MID_DISTANCE'
        ).length,
        createdAt: '2026-08-18T08:00:00Z',
      },
    ],
  };
}

export function buildSampleDemoLincolnSchool(baseDateIso?: string): TeamSummaryWithRole {
  const todayIso = baseDateIso || getLocalDateIso();
  const teamId = 'demo_team_lincoln_hs_txc';
  const coachMember: TeamMembershipRecord = {
    membershipId: 'demo-mem-lincoln-coach',
    teamId,
    role: 'HEAD_COACH',
    squadGroup: 'Coaching Staff',
    coachSpecialtyTitle: 'Head Track & XC Coach',
    invitedName: 'Coach Rivera',
    invitedEmail: 'rivera@lincoln-track.example.org',
    isMinorU18: false,
    status: 'ACTIVE',
    invitedAt: `${shiftDateIso(todayIso, -40)}T08:00:00Z`,
    joinedAt: `${shiftDateIso(todayIso, -40)}T08:15:00Z`,
  };
  const athleticTrainer: TeamMembershipRecord = {
    membershipId: 'demo-mem-lincoln-at',
    teamId,
    role: 'ATHLETIC_TRAINER',
    squadGroup: 'Sports Medicine',
    coachSpecialtyTitle: 'Head Athletic Trainer',
    invitedName: 'Jordan Taylor, ATC',
    invitedEmail: 'trainer@lincoln-track.example.org',
    isMinorU18: false,
    status: 'ACTIVE',
    invitedAt: `${shiftDateIso(todayIso, -40)}T08:00:00Z`,
    joinedAt: `${shiftDateIso(todayIso, -40)}T08:30:00Z`,
  };
  const lincolnSpecs: ReadonlyArray<{
    idNum: string;
    name: string;
    eventGroup: CoachEventGroup;
    gradYear: number;
    birthMonthYear: string;
    eventLabel: string;
    distanceMeters: number;
    fatSecs: number;
    displayFat: string;
    ctl: number;
    atl: number;
    vdot: number;
    paceSecs: number;
  }> = [
    {
      idNum: '01',
      name: 'Jordan Kim',
      eventGroup: 'DISTANCE',
      gradYear: 2027,
      birthMonthYear: '2009-03',
      eventLabel: '3200m',
      distanceMeters: 3200,
      fatSecs: 598.4,
      displayFat: '9:58.40',
      ctl: 52,
      atl: 50,
      vdot: 57.4,
      paceSecs: 230,
    },
    {
      idNum: '02',
      name: 'Brianna Ortiz',
      eventGroup: 'SPRINTS',
      gradYear: 2026,
      birthMonthYear: '2008-07',
      eventLabel: '400m',
      distanceMeters: 400,
      fatSecs: 58.92,
      displayFat: '58.92',
      ctl: 44,
      atl: 42,
      vdot: 53.0,
      paceSecs: 245,
    },
    {
      idNum: '03',
      name: 'Tyler Washington',
      eventGroup: 'MID_DISTANCE',
      gradYear: 2027,
      birthMonthYear: '2009-06',
      eventLabel: '800m',
      distanceMeters: 800,
      fatSecs: 119.6,
      displayFat: '1:59.60',
      ctl: 50,
      atl: 48,
      vdot: 59.1,
      paceSecs: 222,
    },
    {
      idNum: '04',
      name: 'Hannah Reyes',
      eventGroup: 'HURDLES',
      gradYear: 2028,
      birthMonthYear: '2010-01',
      eventLabel: '300mH',
      distanceMeters: 300,
      fatSecs: 46.85,
      displayFat: '46.85',
      ctl: 41,
      atl: 39,
      vdot: 51.2,
      paceSecs: 252,
    },
  ];
  const athletes: TeamMembershipRecord[] = lincolnSpecs.map((spec, idx) => {
    const membershipId = `demo-mem-lhs-${spec.idNum}`;
    const raceAct = buildDemoAthleteActivity(
      `demo-lhs-race-${spec.idNum}`,
      shiftDateIso(todayIso, -7),
      `SJUSD Dual Meet — ${spec.eventLabel}`,
      spec.distanceMeters,
      Math.round(spec.fatSecs),
      Math.max(30, Math.round(spec.fatSecs / 12)),
      spec.paceSecs,
      {
        meetName: 'SJUSD City Dual #1',
        eventLabel: spec.eventLabel,
        eventDistanceMeters: spec.distanceMeters,
        fatTimeSecs: spec.fatSecs,
        displayFatTime: spec.displayFat,
        vdotScore: spec.vdot,
        placeFinish: `#${idx + 1}`,
      }
    );
    const easyRun = buildDemoAthleteActivity(
      `demo-lhs-easy-${spec.idNum}`,
      shiftDateIso(todayIso, -1),
      'Aerobic Track Warmup & Strides',
      6400,
      1920,
      54,
      spec.paceSecs
    );
    const wellness: UnifiedWellnessDay[] = [0, -1].map((offset) => ({
      date: shiftDateIso(todayIso, offset),
      ctl: spec.ctl,
      atl: spec.atl,
      tsb: spec.ctl - spec.atl,
      rampRate: 2.1,
      hrvRMSSD: 70,
      hrvBaseline7d: 71,
      hrvNormalBandLow: 63,
      hrvNormalBandHigh: 79,
      hrvStatus: 'Balanced',
      restingHR: 52,
      sleepSecs: 28200,
      sleepScore: 84,
      weightKg: 0,
      readinessStatus: 'Optimal',
      dailyLoad: 54,
    }));
    return {
      membershipId,
      teamId,
      role: 'ATHLETE',
      squadGroup: 'Varsity',
      eventGroup: spec.eventGroup,
      invitedName: spec.name,
      invitedEmail: `${spec.name.toLowerCase().replace(/\s+/g, '.')}@lincoln.example.org`,
      parentGuardianEmail: `guardian.${spec.name.toLowerCase().split(' ')[1]}@family.example.org`,
      graduationYear: spec.gradYear,
      birthMonthYear: spec.birthMonthYear,
      isMinorU18: true,
      parentConsentStatus: 'ACKNOWLEDGED',
      seedMarkOrFtp: `${spec.eventLabel} ${spec.displayFat}`,
      status: 'ACTIVE',
      invitedAt: `${shiftDateIso(todayIso, -35)}T09:00:00Z`,
      joinedAt: `${shiftDateIso(todayIso, -34)}T15:30:00Z`,
      sharingTier: 'SUMMARY_ONLY',
      coachRecordedActivities: [raceAct],
      liveSnapshot: {
        updatedAt: `${todayIso}T08:00:00Z`,
        hasConnectedWatch: true,
        verdictLabel: 'Prime Readiness',
        readinessScore: 84,
        ctl: spec.ctl,
        atl: spec.atl,
        tsb: spec.ctl - spec.atl,
        acuteLoad7d: Math.round(spec.atl * 6.0),
        lowAerobicPct: 78,
        highAerobicPct: 16,
        neuromuscularPct: 6,
        caraHours7d: 6.4,
        thresholdPaceSecsPerKm: spec.paceSecs,
        safeSportHideWeight: true,
        birthMonthYear: spec.birthMonthYear,
        sharingTier: 'SUMMARY_ONLY',
        wellnessDays: wellness,
        activities: [easyRun, raceAct],
        safeSportWatch: {
          trafficLight: 'GREEN_CLEAR',
          coachSafeSummaryLabel: 'Healthy Baseline',
        },
      },
    };
  });

  return {
    brand: {
      teamId,
      slug: 'lincoln-high-school-track-xc',
      joinCode: 'LHST26',
      name: 'Lincoln High School Track & XC',
      shortName: 'Lincoln XC',
      mascotOrMotto: 'Lions Track & XC',
      districtName: 'San Jose Unified School District',
      practiceVenues: [
        {
          id: 'venue-lhs-track',
          name: 'Lincoln High School Stadium Track',
          category: 'TRACK',
          latitude: 37.3318,
          longitude: -121.9154,
          radiusMeters: 250,
          enabled: true,
        },
      ],
      orgType: 'HIGH_SCHOOL',
      primarySport: 'Running',
      primaryHex: '#1D4ED8',
      secondaryHex: '#FBBF24',
      defaultSafeSportShield: true,
      enableParentGuardianCc: true,
      requirePhotoOptOutAlbumAttestation: true,
      coachDisplayName: 'Coach Rivera',
      planTier: 'FOUNDING_TEAM',
      createdAt: `${shiftDateIso(todayIso, -40)}T08:00:00Z`,
    },
    myRole: 'HEAD_COACH',
    mySquadGroup: 'Coaching Staff',
    myCoachSpecialtyTitle: 'Head Track & XC Coach',
    myMembershipId: 'demo-mem-lincoln-coach',
    totalInvited: athletes.length,
    openedCount: athletes.length,
    activeCount: athletes.length,
    watchConnectedCount: athletes.length,
    memberships: [coachMember, athleticTrainer, ...athletes],
    broadcastWorkouts: [],
    workoutLibrary: [],
    injuryCases: [],
    attendanceByDate: {
      [todayIso]: {
        'demo-mem-lhs-01': {
          date: todayIso,
          membershipId: 'demo-mem-lhs-01',
          status: 'PRESENT',
          verifiedOnSite: true,
          distanceMeters: 22,
          venueId: 'venue-lhs-track',
          venueName: 'Lincoln High School Stadium Track',
          method: 'GPS_GEOFENCE',
          checkedInAt: `${todayIso}T15:05:00Z`,
          updatedAt: `${todayIso}T15:05:00Z`,
        },
      },
    },
    billing: {
      planCode: 'DISTRICT_2000',
      status: 'ACTIVE_PAID',
      schoolOrDistrictName: 'San Jose Unified School District',
      billingContactEmail: 'athletics@sjusd.example.org',
    },
  };
}

/**
 * Deterministic in-memory sample dataset for unauthenticated visitors exploring MeetReady
 * before connecting Strava. Explicitly labeled as illustrative sample data and never
 * persisted to localStorage, IndexedDB, or server vaults.
 */
export function buildSampleDemoDataset(anchorDateIso?: string): SampleDemoDataset {
  const todayIso = anchorDateIso || getLocalDateIso();
  const ftp = 285;
  const indoorFtp = 278;
  const lthr = 171;
  const maxHr = 191;
  const runLthr = 175;
  const runMaxHr = 194;
  const thresholdPaceSecsPerKm = 228; // 3:48/km (~6:07/mi)

  const athleteProfile: AthleteProfile = {
    athleteId: 'sample-demo-athlete',
    name: 'Sample Athlete (Demo)',
    primarySport: 'Running',
    weightKg: 66.5,
    restingHr: 48,
    vo2MaxCycling: 61,
    vo2MaxRunning: 63,
    ftp,
    indoorFtp,
    eFtp: 288,
    wPrime: 21400,
    pMax: 1040,
    lthr,
    maxHr,
    sweetSpotMinPct: 84,
    sweetSpotMaxPct: 97,
    runFtp: 296,
    runEFtp: 298,
    runLthr,
    runMaxHr,
    thresholdPaceSecsPerKm,
    powerZones: buildPowerZonesFromCeilings(ftp, indoorFtp),
    hrZones: buildHrZonesFromCeilings(lthr, maxHr),
    runHrZones: buildHrZonesFromCeilings(runLthr, runMaxHr),
    lastSyncedAt: `${todayIso}T06:30:00.000Z`,
    source: 'CUSTOM_OVERRIDE',
  };

  const rawTemplates: Array<{
    offsetDays: number;
    idSuffix: string;
    name: string;
    sport: 'Running' | 'Cycling';
    subType: UnifiedActivity['subType'];
    environment: 'OUTDOOR' | 'INDOOR';
    movingTimeSecs: number;
    distanceMeters: number;
    elevationGainMeters: number;
    trainingLoad: number;
    avgHr: number;
    maxHr: number;
    avgPower?: number;
    normalizedPower?: number;
    avgPaceSecsPerKm?: number;
    gapPaceSecsPerKm?: number;
    decouplingPct: number;
    ef: number;
    zoneHr: number[];
    zonePowerOrPace: number[];
    withStreams?: boolean;
    official5k?: boolean;
  }> = [
    {
      offsetDays: -1,
      idSuffix: 'run-easy-50',
      name: 'Morning Aerobic Base Loop',
      sport: 'Running',
      subType: 'Road',
      environment: 'OUTDOOR',
      movingTimeSecs: 3060,
      distanceMeters: 10800,
      elevationGainMeters: 84,
      trainingLoad: 58,
      avgHr: 146,
      maxHr: 161,
      avgPower: 242,
      normalizedPower: 248,
      avgPaceSecsPerKm: 283,
      gapPaceSecsPerKm: 277,
      decouplingPct: 2.4,
      ef: 1.46,
      zoneHr: [420, 2160, 420, 60, 0, 0, 0],
      zonePowerOrPace: [360, 2220, 420, 60, 0, 0, 0],
      withStreams: true,
    },
    {
      offsetDays: -3,
      idSuffix: 'run-lt2-cruise',
      name: '5 x 1600m Cruise Threshold @ LT2',
      sport: 'Running',
      subType: 'Track',
      environment: 'OUTDOOR',
      movingTimeSecs: 3720,
      distanceMeters: 14600,
      elevationGainMeters: 18,
      trainingLoad: 92,
      avgHr: 166,
      maxHr: 182,
      avgPower: 284,
      normalizedPower: 295,
      avgPaceSecsPerKm: 255,
      gapPaceSecsPerKm: 254,
      decouplingPct: 2.9,
      ef: 1.54,
      zoneHr: [480, 960, 660, 1380, 240, 0, 0],
      zonePowerOrPace: [480, 900, 600, 1500, 240, 0, 0],
      withStreams: true,
    },
    {
      offsetDays: -4,
      idSuffix: 'ride-z2-spin',
      name: 'High-Cadence Cross-Modal Recovery Ride',
      sport: 'Cycling',
      subType: 'Road',
      environment: 'OUTDOOR',
      movingTimeSecs: 4200,
      distanceMeters: 36800,
      elevationGainMeters: 265,
      trainingLoad: 54,
      avgHr: 134,
      maxHr: 151,
      avgPower: 188,
      normalizedPower: 196,
      decouplingPct: 1.8,
      ef: 1.46,
      zoneHr: [900, 2940, 360, 0, 0, 0, 0],
      zonePowerOrPace: [780, 3000, 420, 0, 0, 0, 0],
    },
    {
      offsetDays: -6,
      idSuffix: 'run-long-progression',
      name: 'Sunday Progressive Endurance Long Run',
      sport: 'Running',
      subType: 'Road',
      environment: 'OUTDOOR',
      movingTimeSecs: 5400,
      distanceMeters: 20200,
      elevationGainMeters: 192,
      trainingLoad: 112,
      avgHr: 154,
      maxHr: 174,
      avgPower: 258,
      normalizedPower: 266,
      avgPaceSecsPerKm: 267,
      gapPaceSecsPerKm: 261,
      decouplingPct: 3.3,
      ef: 1.5,
      zoneHr: [540, 3120, 1320, 420, 0, 0, 0],
      zonePowerOrPace: [480, 3060, 1380, 480, 0, 0, 0],
      withStreams: true,
    },
    {
      offsetDays: -8,
      idSuffix: 'ride-sst-blocks',
      name: '3 x 12m Sweet Spot Gravel Tempo',
      sport: 'Cycling',
      subType: 'Gravel',
      environment: 'OUTDOOR',
      movingTimeSecs: 4800,
      distanceMeters: 42400,
      elevationGainMeters: 410,
      trainingLoad: 88,
      avgHr: 156,
      maxHr: 173,
      avgPower: 228,
      normalizedPower: 244,
      decouplingPct: 2.7,
      ef: 1.56,
      zoneHr: [600, 1680, 1800, 720, 0, 0, 0],
      zonePowerOrPace: [540, 1620, 1860, 780, 0, 0, 0],
    },
    {
      offsetDays: -10,
      idSuffix: 'run-vo2-400s',
      name: '10 x 400m Track Economy + 200m Float',
      sport: 'Running',
      subType: 'Track',
      environment: 'OUTDOOR',
      movingTimeSecs: 3180,
      distanceMeters: 11800,
      elevationGainMeters: 12,
      trainingLoad: 84,
      avgHr: 163,
      maxHr: 188,
      avgPower: 278,
      normalizedPower: 298,
      avgPaceSecsPerKm: 269,
      gapPaceSecsPerKm: 269,
      decouplingPct: 3.1,
      ef: 1.52,
      zoneHr: [600, 1080, 420, 480, 480, 120, 0],
      zonePowerOrPace: [540, 1080, 360, 420, 540, 240, 0],
      withStreams: true,
    },
    {
      offsetDays: -13,
      idSuffix: 'run-fat-5000m',
      name: ' Twilight Track 5000m Opener (Official FAT)',
      sport: 'Running',
      subType: 'Track',
      environment: 'OUTDOOR',
      movingTimeSecs: 1008,
      distanceMeters: 5000,
      elevationGainMeters: 0,
      trainingLoad: 76,
      avgHr: 181,
      maxHr: 192,
      avgPower: 322,
      normalizedPower: 326,
      avgPaceSecsPerKm: 202,
      gapPaceSecsPerKm: 202,
      decouplingPct: 1.9,
      ef: 1.64,
      zoneHr: [60, 60, 120, 300, 408, 60, 0],
      zonePowerOrPace: [0, 0, 60, 300, 528, 120, 0],
      withStreams: true,
      official5k: true,
    },
    {
      offsetDays: -16,
      idSuffix: 'run-z2-9km',
      name: 'Pre-Meet Shakeout + 4 x 20s Strides',
      sport: 'Running',
      subType: 'Road',
      environment: 'OUTDOOR',
      movingTimeSecs: 2580,
      distanceMeters: 9100,
      elevationGainMeters: 62,
      trainingLoad: 49,
      avgHr: 144,
      maxHr: 168,
      avgPaceSecsPerKm: 284,
      gapPaceSecsPerKm: 279,
      decouplingPct: 2.1,
      ef: 1.49,
      zoneHr: [480, 1860, 180, 0, 60, 0, 0],
      zonePowerOrPace: [420, 1860, 180, 0, 60, 60, 0],
      withStreams: true,
    },
    {
      offsetDays: -20,
      idSuffix: 'run-long-18km',
      name: 'Rolling Ridge Aerobic Long Run',
      sport: 'Running',
      subType: 'Trail',
      environment: 'OUTDOOR',
      movingTimeSecs: 4980,
      distanceMeters: 18400,
      elevationGainMeters: 248,
      trainingLoad: 104,
      avgHr: 153,
      maxHr: 171,
      avgPaceSecsPerKm: 271,
      gapPaceSecsPerKm: 262,
      decouplingPct: 3.6,
      ef: 1.49,
      zoneHr: [540, 2940, 1200, 300, 0, 0, 0],
      zonePowerOrPace: [480, 2940, 1260, 300, 0, 0, 0],
    },
    {
      offsetDays: -24,
      idSuffix: 'ride-endurance-50km',
      name: 'Weekend Aerobic Endurance Ride',
      sport: 'Cycling',
      subType: 'Road',
      environment: 'OUTDOOR',
      movingTimeSecs: 5400,
      distanceMeters: 48500,
      elevationGainMeters: 520,
      trainingLoad: 78,
      avgHr: 141,
      maxHr: 164,
      avgPower: 204,
      normalizedPower: 216,
      decouplingPct: 2.5,
      ef: 1.53,
      zoneHr: [720, 3660, 840, 180, 0, 0, 0],
      zonePowerOrPace: [660, 3600, 900, 240, 0, 0, 0],
    },
  ];

  const loopCoords = buildParkLoopRoute(false, false);

  const activities: UnifiedActivity[] = rawTemplates.map((tpl) => {
    const dateIso = shiftDateIso(todayIso, tpl.offsetDays);
    const tplRouteCoords = buildParkLoopRoute(
      tpl.distanceMeters >= 14000,
      tpl.subType === 'Track'
    );
    const targetAvgMps =
      tpl.distanceMeters > 0 && tpl.movingTimeSecs > 0
        ? tpl.distanceMeters / tpl.movingTimeSecs
        : 3.55;
    const profileShape: StreamProfileShape =
      tpl.idSuffix === 'run-lt2-cruise'
        ? 'THRESHOLD_CRUISE'
        : tpl.idSuffix === 'run-long-progression'
          ? 'PROGRESSIVE_LONG'
          : tpl.idSuffix === 'run-vo2-400s'
            ? 'TRACK_400S'
            : tpl.idSuffix === 'run-fat-5000m'
              ? 'TIME_TRIAL_5K'
              : 'AEROBIC_STEADY';
    const intervalWattsBoost =
      profileShape === 'TRACK_400S' || profileShape === 'TIME_TRIAL_5K'
        ? 62
        : profileShape === 'THRESHOLD_CRUISE'
          ? 44
          : 18;
    const streams = tpl.withStreams
      ? buildSample1HzStream({
          durationSecs: tpl.movingTimeSecs,
          targetDistanceMeters: tpl.distanceMeters,
          elevationGainMeters: tpl.elevationGainMeters,
          profileShape,
          sport: tpl.sport,
          baseWatts: tpl.avgPower || 240,
          intervalWatts: (tpl.normalizedPower || tpl.avgPower || 280) + intervalWattsBoost,
          baseHr: tpl.avgHr,
          intervalHr: Math.min(tpl.maxHr - 2, tpl.avgHr + 15),
          baseSpeedMps: targetAvgMps,
          intervalSpeedMps:
            profileShape === 'TRACK_400S'
              ? targetAvgMps * 1.28
              : profileShape === 'THRESHOLD_CRUISE'
                ? targetAvgMps * 1.12
                : targetAvgMps * 1.06,
          centerLat: 37.4275,
          centerLng: -122.1697,
        })
      : undefined;

    return {
      id: `sample-demo-${tpl.idSuffix}`,
      startDateLocal: `${dateIso}T07:15:00`,
      name: tpl.name.trim(),
      sportCategory: tpl.sport,
      environment: tpl.environment,
      subType: tpl.subType,
      movingTimeSecs: tpl.movingTimeSecs,
      distanceMeters: tpl.distanceMeters,
      elevationGainMeters: tpl.elevationGainMeters,
      avgPower: tpl.avgPower,
      normalizedPower: tpl.normalizedPower,
      intensityFactor: tpl.normalizedPower
        ? Number((tpl.normalizedPower / (tpl.sport === 'Running' ? 296 : ftp)).toFixed(2))
        : 0.79,
      variabilityIndex:
        tpl.avgPower && tpl.normalizedPower
          ? Number((tpl.normalizedPower / tpl.avgPower).toFixed(2))
          : 1.03,
      trainingLoad: tpl.trainingLoad,
      avgHr: tpl.avgHr,
      maxHr: tpl.maxHr,
      avgCadence: tpl.sport === 'Running' ? 176 : 90,
      avgPaceSecsPerKm: tpl.avgPaceSecsPerKm,
      gapPaceSecsPerKm: tpl.gapPaceSecsPerKm,
      aerobicDecouplingPct: tpl.decouplingPct,
      efficiencyFactor: tpl.ef,
      firstHalfEf: Number((tpl.ef * 1.01).toFixed(2)),
      secondHalfEf: Number((tpl.ef * (1 - tpl.decouplingPct / 100)).toFixed(2)),
      calories: Math.round(tpl.trainingLoad * 9.4),
      deviceName: 'Sample Telemetry Recorder',
      zoneSecs: {
        hr: tpl.zoneHr,
        ...(tpl.sport === 'Cycling' || tpl.avgPower ? { power: tpl.zonePowerOrPace } : {}),
        ...(tpl.sport === 'Running' ? { pace: tpl.zonePowerOrPace } : {}),
      },
      stravaPrCount: tpl.official5k ? 2 : 0,
      routeLatLngs: tplRouteCoords || loopCoords,
      startLatLng: loopCoords[0],
      endLatLng: loopCoords[loopCoords.length - 1],
      segmentEfforts:
        tpl.sport === 'Running' && tpl.distanceMeters >= 9000
          ? [
              {
                id: `eff-${tpl.idSuffix}-park`,
                segmentId: 'seg-demo-park-mile',
                name: 'Baylands Perimeter Straightaway',
                sportCategory: 'Running',
                distanceMeters: 1609,
                averageGradePct: 0.4,
                elapsedTimeSecs:
                  tpl.idSuffix === 'run-easy-50'
                    ? 404
                    : tpl.idSuffix === 'run-lt2-cruise'
                      ? 352
                      : tpl.idSuffix === 'run-long-progression'
                        ? 392
                        : 416,
                movingTimeSecs:
                  tpl.idSuffix === 'run-easy-50'
                    ? 404
                    : tpl.idSuffix === 'run-lt2-cruise'
                      ? 352
                      : tpl.idSuffix === 'run-long-progression'
                        ? 392
                        : 416,
                avgWatts: tpl.avgPower || 250,
                avgPaceSecsPerKm: tpl.avgPaceSecsPerKm || 255,
                avgHr: tpl.avgHr,
                prRank: tpl.idSuffix === 'run-lt2-cruise' ? 1 : tpl.idSuffix === 'run-long-progression' ? 2 : null,
                komRank: null,
                startDateLocal: `${dateIso}T07:24:00`,
                activityId: `sample-demo-${tpl.idSuffix}`,
                activityName: tpl.name.trim(),
                startTimeSecs: Math.round(tpl.movingTimeSecs * 0.2),
                endTimeSecs: Math.round(tpl.movingTimeSecs * 0.2) + 404,
              },
              {
                id: `eff-${tpl.idSuffix}-climb`,
                segmentId: 'seg-demo-ridge-rise',
                name: 'Junipero Hill Grade Check',
                sportCategory: 'Running',
                distanceMeters: 1120,
                averageGradePct: 3.8,
                elapsedTimeSecs:
                  tpl.idSuffix === 'run-easy-50'
                    ? 312
                    : tpl.idSuffix === 'run-lt2-cruise'
                      ? 289
                      : 306,
                movingTimeSecs:
                  tpl.idSuffix === 'run-easy-50'
                    ? 312
                    : tpl.idSuffix === 'run-lt2-cruise'
                      ? 289
                      : 306,
                avgWatts: (tpl.avgPower || 250) + 22,
                avgPaceSecsPerKm: (tpl.avgPaceSecsPerKm || 255) + 12,
                avgHr: Math.min(192, tpl.avgHr + 9),
                prRank: tpl.idSuffix === 'run-lt2-cruise' ? 1 : 2,
                komRank: null,
                startDateLocal: `${dateIso}T07:38:00`,
                activityId: `sample-demo-${tpl.idSuffix}`,
                activityName: tpl.name.trim(),
                startTimeSecs: Math.round(tpl.movingTimeSecs * 0.55),
                endTimeSecs: Math.round(tpl.movingTimeSecs * 0.55) + 312,
              },
            ]
          : [],
      ...(streams ? { streams } : {}),
      ...(tpl.official5k
        ? {
            officialRaceData: {
              platform: 'Official FAT',
              meetName: 'Sample Spring Track Opener (Demo)',
              eventLabel: '5000m',
              eventDistanceMeters: 5000,
              fatTimeSecs: 1008.42,
              displayFatTime: '16:48.42',
              trackType: 'OUTDOOR_400M',
              placeFinish: 'Sample Mark',
              lapSplitDistanceMeters: 1000,
              lapSplitsSecs: [201.4, 202.8, 203.1, 202.2, 198.92],
              vdotScore: 61.2,
              includeWarmupCooldown: true,
            },
          }
        : {}),
      sourceBadges: tpl.official5k ? ['Official FAT'] : ['Garmin'],
    };
  });

  const loadByDate = new Map<string, number>();
  for (const act of activities) {
    const d = act.startDateLocal.slice(0, 10);
    loadByDate.set(d, (loadByDate.get(d) || 0) + act.trainingLoad);
  }

  let ctl = 45.0;
  let atl = 47.0;
  const wellnessDays: UnifiedWellnessDay[] = [];
  for (let offset = -44; offset <= 0; offset++) {
    const dateIso = shiftDateIso(todayIso, offset);
    const fallbackLoad =
      offset < -24
        ? offset % 7 === 0
          ? 0
          : offset % 3 === 0
            ? 74
            : 52
        : 0;
    const dailyLoad = loadByDate.get(dateIso) ?? fallbackLoad;
    ctl = ctl + (dailyLoad - ctl) / 42;
    atl = atl + (dailyLoad - atl) / 7;
    const tsb = ctl - atl;
    const prev7Ctl = wellnessDays.length >= 7 ? wellnessDays[wellnessDays.length - 7].ctl : 45.0;
    const hrvBase = 71;
    const hrvVal = Math.round(hrvBase + 4 * Math.sin(offset * 0.55) - (dailyLoad > 85 ? 3 : 0));
    const sleepScore = Math.round(82 + 5 * Math.cos(offset * 0.45));

    const progressFrac = Math.max(0, Math.min(1, (offset + 44) / 44));
    const progHrvBase = Math.round(67 + 4 * progressFrac);
    const progVo2Bike = Number((59.6 + 1.4 * progressFrac).toFixed(1));
    const progVo2Run = Number((61.4 + 1.6 * progressFrac).toFixed(1));
    const progRideEftp = Math.round(279 + 9 * progressFrac);
    const progRunEftp = Math.round(289 + 9 * progressFrac);
    const progWeightKg = Number((66.9 - 0.4 * progressFrac).toFixed(1));

    wellnessDays.push({
      date: dateIso,
      ctl: Number(ctl.toFixed(1)),
      atl: Number(atl.toFixed(1)),
      tsb: Number(tsb.toFixed(1)),
      loadRatio: Number((atl / Math.max(1, ctl)).toFixed(2)),
      rampRate: Number((ctl - prev7Ctl).toFixed(1)),
      hrvRMSSD: hrvVal,
      hrvBaseline7d: progHrvBase,
      hrvNormalBandLow: 63,
      hrvNormalBandHigh: 79,
      hrvStatus: 'Balanced',
      restingHR: Math.round(49 - progressFrac + (dailyLoad > 85 ? 1 : 0)),
      sleepSecs: Math.round((7.6 + 0.35 * Math.cos(offset * 0.5)) * 3600),
      sleepScore,
      weightKg: progWeightKg,
      vo2MaxCycling: progVo2Bike,
      vo2MaxRunning: progVo2Run,
      rideEftp: progRideEftp,
      rideWPrime: 21400,
      ridePMax: 1040,
      runEftp: progRunEftp,
      garminTrainingStatus: 'Productive',
      readinessStatus: tsb < -22 ? 'Caution' : 'Optimal',
      dailyLoad,
    });
  }

  const plannedEvents: PlannedWorkoutEvent[] = [
    {
      id: 'sample-plan-today',
      date: todayIso,
      name: '4 x 6m Threshold Tempo + 2m Float',
      sportCategory: 'Running',
      environmentPreference: 'OUTDOOR',
      description: '4 × 6 min tempo cruise around 6:05–6:10/mi with 2 min easy jog recovery.',
      plannedLoad: 78,
      plannedDurationSecs: 3300,
      targetZoneSummary: 'Z4 Lactate Threshold',
      workoutSyntax:
        'Warmup\n- 12m 68% Pace\n\nMain Set 4x\n- 6m 98% Pace\n- 2m 70% Pace\n\nCooldown\n- 10m 65% Pace',
      source: 'USER',
    },
    {
      id: 'sample-plan-plus-1',
      date: shiftDateIso(todayIso, 1),
      name: 'Easy Aerobic Recovery Spin (Zero-Impact)',
      sportCategory: 'Cycling',
      environmentPreference: 'OUTDOOR',
      description: 'Relaxed 60-minute high-cadence Z2 aerobic spin (90–95 rpm) with zero tibial impact.',
      plannedLoad: 44,
      plannedDurationSecs: 3600,
      targetZoneSummary: 'Z2 Aerobic Base',
      workoutSyntax: 'Warmup\n- 10m 55% FTP\n\nMain Set\n- 40m 66% FTP\n\nCooldown\n- 10m 50% FTP',
      source: 'USER',
    },
    {
      id: 'sample-plan-plus-3',
      date: shiftDateIso(todayIso, 3),
      name: '6 x 800m VO2max Track Repeats',
      sportCategory: 'Running',
      environmentPreference: 'OUTDOOR',
      description: 'Daniels I-pace track session with equal 400m jog recovery.',
      plannedLoad: 86,
      plannedDurationSecs: 3600,
      targetZoneSummary: 'Z5 Aerobic Capacity',
      workoutSyntax:
        'Warmup\n- 15m 68% Pace\n\nMain Set 6x\n- 3m 106% Pace\n- 2m 62% Pace\n\nCooldown\n- 15m 64% Pace',
      source: 'USER',
    },
    {
      id: 'sample-plan-plus-5',
      date: shiftDateIso(todayIso, 5),
      name: 'Progressive Endurance Long Run (90m)',
      sportCategory: 'Running',
      environmentPreference: 'OUTDOOR',
      description: 'Steady Z2 aerobic volume finishing final 15 minutes at Z3 marathon effort.',
      plannedLoad: 108,
      plannedDurationSecs: 5400,
      targetZoneSummary: 'Z2–Z3 Endurance',
      workoutSyntax:
        'Warmup\n- 15m 68% Pace\n\nMain Set\n- 60m 76% Pace\n- 15m 86% Pace',
      source: 'USER',
    },
  ];

  const targetGoals: TargetGoal[] = [
    {
      id: 'sample-goal-5k',
      title: 'Championship 5000m Track Target',
      type: 'RACE_EVENT',
      sportCategory: 'Running',
      targetDate: shiftDateIso(todayIso, 35),
      priority: 'A-Race',
      targetCtl: 58,
      currentValue: 61.2,
      targetValue: 63.0,
      unit: 'VDOT',
      notes: 'Illustrative sample season peak target (16:20 5000m equivalent).',
    },
    {
      id: 'sample-goal-ftp',
      title: 'Cross-Modal Cycling Threshold Base',
      type: 'PERFORMANCE_METRIC',
      sportCategory: 'Cycling',
      targetDate: shiftDateIso(todayIso, 60),
      priority: 'Milestone',
      targetCtl: 56,
      currentValue: 285,
      targetValue: 300,
      unit: 'W',
      notes: 'Zero-impact aerobic volume support block.',
    },
  ];

  return {
    athleteProfile,
    activities,
    wellnessDays,
    plannedEvents,
    targetGoals,
    gearItems: buildSampleDemoGearItems(todayIso),
    demoTeams: [
      buildSampleDemoCoachSquad(todayIso),
      buildSampleDemoLincolnSchool(todayIso),
    ],
  };
}
