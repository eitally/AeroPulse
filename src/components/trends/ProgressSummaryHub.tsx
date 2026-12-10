import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight } from '../icons/PhosphorIcons';
import { MobileBottomSheet } from '../MobileBottomSheet';
import type {
  AnnualMileageGoal,
  DistanceUnit,
  SportCategory,
  UnifiedActivity,
} from '../../types';
import {
  computePeriodProgressAnalytics,
  type PeriodBarBucket,
  type SummaryPeriodMode,
} from '../../physiology/workoutReviewAndProgressEngine';
import { buildRepeatedSegmentsFromActivities } from '../SegmentEffortOverTimeChart';
import { formatCyclingSpeed, formatDistance, formatPace, formatStopwatch } from '../../utils/formatters';

export interface ProgressSummaryHubProps {
  activities: UnifiedActivity[];
  distanceUnit: DistanceUnit;
  annualMileageGoals?: AnnualMileageGoal[];
  schoolMode?: boolean;
  safeSportHideWeight?: boolean;
  onSelectActivity?: (activity: UnifiedActivity) => void;
  onCompareActivities?: (primary: UnifiedActivity, compareActivityId: string) => void;
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

// Perceptually distinct 5-step emerald/pine intensity ramp (Rest -> Light -> Moderate -> Strong -> Peak)
const HEATMAP_TIER_CLASSES: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'bg-black/[0.045] dark:bg-white/[0.06]',
  1: 'bg-[#D1FAE5] dark:bg-[#064E3B]/75',
  2: 'bg-[#6EE7B7] dark:bg-[#059669]/85',
  3: 'bg-[#10B981] dark:bg-[#10B981]',
  4: 'bg-[#065F46] dark:bg-[#34D399]',
};

function computeQuartileTier(val: number, sortedPositive: number[]): 0 | 1 | 2 | 3 | 4 {
  if (val <= 0 || sortedPositive.length === 0) return 0;
  const n = sortedPositive.length;
  const q1 = sortedPositive[Math.floor(n * 0.25)] || 0;
  const q2 = sortedPositive[Math.floor(n * 0.5)] || 0;
  const q3 = sortedPositive[Math.floor(n * 0.78)] || 0;
  if (val >= q3 && q3 > 0) return 4;
  if (val >= q2 && q2 > 0) return 3;
  if (val >= q1 && q1 > 0) return 2;
  return 1;
}

export const ProgressSummaryHub: React.FC<ProgressSummaryHubProps> = ({
  activities,
  distanceUnit,
  annualMileageGoals = [],
  schoolMode = false,
  safeSportHideWeight = false,
  onSelectActivity,
  onCompareActivities,
}) => {
  const latestActivity = useMemo(() => {
    if (activities.length === 0) return null;
    return (
      [...activities].sort((a, b) =>
        (b.startDateLocal || '').localeCompare(a.startDateLocal || '')
      )[0] || null
    );
  }, [activities]);

  const initialYear = useMemo(() => {
    const latestYear = latestActivity
      ? Number((latestActivity.startDateLocal || '').slice(0, 4))
      : new Date().getFullYear();
    return Number.isFinite(latestYear) && latestYear >= 2005
      ? latestYear
      : new Date().getFullYear();
  }, [latestActivity]);

  const initialMonth = useMemo(() => {
    const m = latestActivity
      ? Number((latestActivity.startDateLocal || '').slice(5, 7)) - 1
      : new Date().getMonth();
    return Number.isFinite(m) && m >= 0 && m <= 11 ? m : new Date().getMonth();
  }, [latestActivity]);

  const [period, setPeriod] = useState<SummaryPeriodMode>('YEAR');
  const [selectedYear, setSelectedYear] = useState<number>(initialYear);
  const [selectedMonthIdx, setSelectedMonthIdx] = useState<number>(initialMonth);
  const [sport, setSport] = useState<SportCategory | 'ALL'>('ALL');
  const [volumeMetric, setVolumeMetric] = useState<'DISTANCE' | 'LOAD'>('DISTANCE');
  const [volumeGranularity, setVolumeGranularity] = useState<'YEARLY' | 'MONTHLY' | 'WEEKLY'>(
    'MONTHLY'
  );
  const [selectedBucket, setSelectedBucket] = useState<PeriodBarBucket | null>(null);

  const [scatterMode, setScatterMode] = useState<'PACE_DISTANCE' | 'EF_TIME' | 'LOAD_HR'>(
    'PACE_DISTANCE'
  );
  const [showAllHistoryDots, setShowAllHistoryDots] = useState(true);
  const [showRecent90Dots, setShowRecent90Dots] = useState(true);
  const [showBaselineCurve, setShowBaselineCurve] = useState(true);
  const [selectedActivityId, setSelectedActivityId] = useState<string | null>(null);
  const [hoveredDotId, setHoveredDotId] = useState<string | null>(null);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [isMobileLabSheetOpen, setIsMobileLabSheetOpen] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => setIsMobileViewport(window.innerWidth < 768);
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Sync default selectedYear/Month when real activities hydrate asynchronously after initial mount
  useEffect(() => {
    setSelectedYear(initialYear);
  }, [initialYear]);

  useEffect(() => {
    setSelectedMonthIdx(initialMonth);
  }, [initialMonth]);

  // Drag-box Zoom state for Scatter Plot (in normalized 0..1 plot coordinates)
  const [scatterZoom, setScatterZoom] = useState<{
    x0: number;
    x1: number;
    y0: number;
    y1: number;
  } | null>(null);
  const [scatterDragBox, setScatterDragBox] = useState<{
    x0: number;
    y0: number;
    x1: number;
    y1: number;
  } | null>(null);
  const dragOriginRef = useRef<{ x: number; y: number; clientX: number; clientY: number } | null>(
    null
  );
  const didScatterDragRef = useRef(false);

  const [selectedHeatmapCell, setSelectedHeatmapCell] = useState<{
    year: number;
    label: string;
    sessions: number;
    distanceMeters: number;
    loadTss: number;
    topActivityId: string | null;
    activityIds: string[];
  } | null>(null);

  const [expandedSegmentId, setExpandedSegmentId] = useState<string | null>(null);
  const [selectedSegmentEffortActId, setSelectedSegmentEffortActId] = useState<string | null>(null);

  const activityById = useMemo(() => {
    const map = new Map<string, UnifiedActivity>();
    for (const a of activities) map.set(a.id, a);
    return map;
  }, [activities]);

  const matchedGoalMeters = useMemo(() => {
    const targetSport = sport === 'ALL' ? 'Running' : sport;
    const match =
      annualMileageGoals.find(
        (g) => g.year === selectedYear && g.sportCategory === targetSport
      ) ||
      annualMileageGoals.find((g) => g.sportCategory === targetSport) ||
      annualMileageGoals[0];
    return match?.targetDistanceMeters || 0;
  }, [annualMileageGoals, selectedYear, sport]);

  const analytics = useMemo(
    () =>
      computePeriodProgressAnalytics(activities, {
        period,
        year: selectedYear,
        monthIndex: selectedMonthIdx,
        sport,
        annualGoalMeters: matchedGoalMeters,
        distanceUnit,
        schoolMode,
      }),
    [activities, period, selectedYear, selectedMonthIdx, sport, matchedGoalMeters, distanceUnit, schoolMode]
  );

  const sportFilteredActs = useMemo(
    () => (sport === 'ALL' ? activities : activities.filter((a) => a.sportCategory === sport)),
    [activities, sport]
  );

  const repeatedSegments = useMemo(
    () => buildRepeatedSegmentsFromActivities(sportFilteredActs).slice(0, 6),
    [sportFilteredActs]
  );

  const secondLatestSameSport = useMemo(() => {
    if (!latestActivity) return null;
    return (
      [...activities]
        .filter((a) => a.id !== latestActivity.id && a.sportCategory === latestActivity.sportCategory)
        .sort((a, b) => (b.startDateLocal || '').localeCompare(a.startDateLocal || ''))[0] || null
    );
  }, [activities, latestActivity]);

  const handleOpenById = (actId: string) => {
    const act = activityById.get(actId);
    if (act && onSelectActivity) onSelectActivity(act);
  };

  const handleCompareById = (actId: string) => {
    const targetAct = activityById.get(actId);
    if (!targetAct) return;
    const primary =
      latestActivity && latestActivity.id !== targetAct.id && latestActivity.sportCategory === targetAct.sportCategory
        ? latestActivity
        : activities.find(
            (a) => a.id !== targetAct.id && a.sportCategory === targetAct.sportCategory
          ) ||
          secondLatestSameSport ||
          targetAct;
    if (onCompareActivities) {
      onCompareActivities(primary, primary.id === targetAct.id ? '' : targetAct.id);
    } else if (onSelectActivity) {
      onSelectActivity(targetAct);
    }
  };

  const selectedScatterAct = selectedActivityId ? activityById.get(selectedActivityId) || null : null;
  const hoveredScatterPt = hoveredDotId
    ? analytics.scatterPoints.find((p) => p.activityId === hoveredDotId) || null
    : null;
  const hoveredFullAct = hoveredScatterPt ? activityById.get(hoveredScatterPt.activityId) || null : null;

  const activeBars =
    volumeGranularity === 'YEARLY'
      ? analytics.trailingYearlySeries
      : volumeGranularity === 'WEEKLY'
        ? analytics.weeklySeries
        : analytics.monthlySeries;

  const maxBarVal = Math.max(
    1,
    ...activeBars.map((b) => (volumeMetric === 'LOAD' ? b.loadTss : b.valueMeters))
  );

  const bucketActivities = useMemo(() => {
    if (!selectedBucket) return [];
    return selectedBucket.activityIds
      .map((id) => activityById.get(id))
      .filter((a): a is UnifiedActivity => Boolean(a))
      .sort((a, b) => (b.startDateLocal || '').localeCompare(a.startDateLocal || ''));
  }, [selectedBucket, activityById]);

  const bucketZoneMix = useMemo(() => {
    if (bucketActivities.length === 0) return null;
    let z12 = 0;
    let z34 = 0;
    let z5 = 0;
    for (const act of bucketActivities) {
      const hr = act.zoneSecs?.hr;
      if (!Array.isArray(hr) || hr.length < 3) continue;
      z12 += (hr[0] || 0) + (hr[1] || 0);
      z34 += (hr[2] || 0) + (hr[3] || 0);
      z5 += hr[4] || 0;
    }
    const tot = z12 + z34 + z5;
    if (tot < 60) return null;
    return {
      z12Pct: Math.round((z12 / tot) * 100),
      z34Pct: Math.round((z34 / tot) * 100),
      z5Pct: Math.max(0, 100 - Math.round((z12 / tot) * 100) - Math.round((z34 / tot) * 100)),
    };
  }, [bucketActivities]);

  const heatmapCellActivities = useMemo(() => {
    if (!selectedHeatmapCell) return [];
    return selectedHeatmapCell.activityIds
      .map((id) => activityById.get(id))
      .filter((a): a is UnifiedActivity => Boolean(a))
      .sort((a, b) => (b.startDateLocal || '').localeCompare(a.startDateLocal || ''));
  }, [selectedHeatmapCell, activityById]);

  // Period-aware daily map & quartile-scaled heatmap data (Week | Month | Year | All Time)
  const periodHeatmap = useMemo(() => {
    interface DailyBucket {
      iso: string;
      sessions: number;
      distanceMeters: number;
      loadTss: number;
      movingSecs: number;
      topActivityId: string | null;
      topName: string;
      activityIds: string[];
    }
    const byDate = new Map<string, DailyBucket>();
    for (const a of sportFilteredActs) {
      const iso = (a.startDateLocal || '').slice(0, 10);
      if (!iso) continue;
      const cur = byDate.get(iso) || {
        iso,
        sessions: 0,
        distanceMeters: 0,
        loadTss: 0,
        movingSecs: 0,
        topActivityId: null,
        topName: '',
        activityIds: [],
      };
      cur.sessions += 1;
      cur.distanceMeters += a.distanceMeters || 0;
      cur.loadTss += Math.round(a.trainingLoad || 0);
      cur.movingSecs += a.movingTimeSecs || 0;
      cur.activityIds.push(a.id);
      if (!cur.topActivityId || (a.trainingLoad || 0) >= cur.loadTss / Math.max(1, cur.sessions)) {
        cur.topActivityId = a.id;
        cur.topName = a.name || 'Workout';
      }
      byDate.set(iso, cur);
    }

    const dailyPositiveScores = Array.from(byDate.values())
      .map((d) => (d.loadTss > 0 ? d.loadTss : Math.round(d.movingSecs / 60)))
      .filter((v) => v > 0)
      .sort((a, b) => a - b);

    const scoreFor = (b?: DailyBucket) =>
      b ? (b.loadTss > 0 ? b.loadTss : Math.round(b.movingSecs / 60)) : 0;

    const toIso = (dt: Date) =>
      `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;

    // 1. WEEK: Mon-Sun of the latest activity's week (or current week)
    const anchorIso = latestActivity ? (latestActivity.startDateLocal || '').slice(0, 10) : toIso(new Date());
    const anchorDate = new Date(`${anchorIso}T12:00:00`);
    const anchorDow = (anchorDate.getDay() + 6) % 7; // Mon=0..Sun=6
    const weekMonday = new Date(anchorDate);
    weekMonday.setDate(anchorDate.getDate() - anchorDow);
    const weekDays = Array.from({ length: 7 }, (_, i) => {
      const dt = new Date(weekMonday);
      dt.setDate(weekMonday.getDate() + i);
      const iso = toIso(dt);
      const b = byDate.get(iso);
      const sc = scoreFor(b);
      return {
        iso,
        dayName: WEEKDAY_SHORT[i],
        dayNum: dt.getDate(),
        monthShort: MONTH_NAMES[dt.getMonth()],
        sessions: b?.sessions || 0,
        distanceMeters: b?.distanceMeters || 0,
        loadTss: b?.loadTss || 0,
        topName: b?.topName || '',
        topActivityId: b?.topActivityId || null,
        activityIds: b?.activityIds || [],
        tier: computeQuartileTier(sc, dailyPositiveScores),
      };
    });

    // 2. MONTH: Full Mon-Sun calendar grid for selectedYear & selectedMonthIdx
    const firstOfMonth = new Date(selectedYear, selectedMonthIdx, 1, 12, 0, 0);
    const daysInMonth = new Date(selectedYear, selectedMonthIdx + 1, 0).getDate();
    const leadingBlanks = (firstOfMonth.getDay() + 6) % 7;
    const monthCells: Array<{
      iso: string | null;
      dayNum: number | null;
      sessions: number;
      distanceMeters: number;
      loadTss: number;
      topName: string;
      topActivityId: string | null;
      activityIds: string[];
      tier: 0 | 1 | 2 | 3 | 4;
    }> = [];
    for (let i = 0; i < leadingBlanks; i++) {
      monthCells.push({
        iso: null,
        dayNum: null,
        sessions: 0,
        distanceMeters: 0,
        loadTss: 0,
        topName: '',
        topActivityId: null,
        activityIds: [],
        tier: 0,
      });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${selectedYear}-${String(selectedMonthIdx + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const b = byDate.get(iso);
      const sc = scoreFor(b);
      monthCells.push({
        iso,
        dayNum: d,
        sessions: b?.sessions || 0,
        distanceMeters: b?.distanceMeters || 0,
        loadTss: b?.loadTss || 0,
        topName: b?.topName || '',
        topActivityId: b?.topActivityId || null,
        activityIds: b?.activityIds || [],
        tier: computeQuartileTier(sc, dailyPositiveScores),
      });
    }

    // 3. YEAR: Full 52/53-week x 7-day GitHub-style daily grid for selectedYear
    const jan1 = new Date(selectedYear, 0, 1, 12, 0, 0);
    const dec31 = new Date(selectedYear, 11, 31, 12, 0, 0);
    const gridStart = new Date(jan1);
    gridStart.setDate(jan1.getDate() - ((jan1.getDay() + 6) % 7));
    const yearWeeks: Array<
      Array<{
        iso: string;
        inYear: boolean;
        monthIdx: number;
        sessions: number;
        distanceMeters: number;
        loadTss: number;
        topName: string;
        topActivityId: string | null;
        activityIds: string[];
        tier: 0 | 1 | 2 | 3 | 4;
      }>
    > = [];
    let activeDaysInYear = 0;
    let longestStreak = 0;
    let currentStreak = 0;
    let peakDay: { iso: string; loadTss: number; distanceMeters: number; sessions: number } | null = null;
    const cursor = new Date(gridStart);
    while (cursor <= dec31 || yearWeeks.length < 52) {
      const col = [];
      for (let dow = 0; dow < 7; dow++) {
        const iso = toIso(cursor);
        const inYear = cursor.getFullYear() === selectedYear;
        const b = inYear ? byDate.get(iso) : undefined;
        const sc = scoreFor(b);
        if (inYear && b && b.sessions > 0) {
          activeDaysInYear += 1;
          currentStreak += 1;
          if (currentStreak > longestStreak) longestStreak = currentStreak;
          if (!peakDay || b.loadTss > peakDay.loadTss) {
            peakDay = {
              iso,
              loadTss: b.loadTss,
              distanceMeters: b.distanceMeters,
              sessions: b.sessions,
            };
          }
        } else if (inYear) {
          currentStreak = 0;
        }
        col.push({
          iso,
          inYear,
          monthIdx: cursor.getMonth(),
          sessions: b?.sessions || 0,
          distanceMeters: b?.distanceMeters || 0,
          loadTss: b?.loadTss || 0,
          topName: b?.topName || '',
          topActivityId: b?.topActivityId || null,
          activityIds: b?.activityIds || [],
          tier: inYear ? computeQuartileTier(sc, dailyPositiveScores) : (0 as const),
        });
        cursor.setDate(cursor.getDate() + 1);
      }
      yearWeeks.push(col);
      if (yearWeeks.length >= 53) break;
    }

    // 4. ALL TIME: Re-tier multi-year rows with dynamic quartile scaling (eliminates boolean red blocks)
    const allHalfMonthScores = analytics.heatmapRows
      .flatMap((r) => r.cells.map((c) => (c.loadTss > 0 ? c.loadTss : c.sessions * 40)))
      .filter((v) => v > 0)
      .sort((a, b) => a - b);

    const allTimeRows = analytics.heatmapRows.map((row) => ({
      year: row.year,
      totalSessions: row.cells.reduce((acc, c) => acc + c.sessions, 0),
      totalDistanceMeters: row.cells.reduce((acc, c) => acc + c.distanceMeters, 0),
      cells: row.cells.map((c) => ({
        ...c,
        tier: computeQuartileTier(
          c.loadTss > 0 ? c.loadTss : c.sessions * 40,
          allHalfMonthScores
        ),
      })),
    }));

    return {
      weekDays,
      monthCells,
      yearWeeks,
      activeDaysInYear,
      longestStreak,
      peakDay,
      allTimeRows,
    };
  }, [sportFilteredActs, latestActivity, selectedYear, selectedMonthIdx, analytics.heatmapRows]);

  const heatmapConsistencySummary = useMemo(() => {
    const primaryRow =
      analytics.heatmapRows.find((r) => r.year === selectedYear) || analytics.heatmapRows[0];
    if (!primaryRow || primaryRow.cells.length === 0) return null;
    const active = primaryRow.cells.filter((c) => c.sessions > 0).length;
    const pct = Math.round((active / primaryRow.cells.length) * 100);
    const peak = [...primaryRow.cells].sort((a, b) => b.loadTss - a.loadTss)[0];
    return {
      year: primaryRow.year,
      active,
      total: primaryRow.cells.length,
      pct,
      peakLabel: peak && peak.sessions > 0 ? peak.label : null,
      peakTss: peak && peak.sessions > 0 ? peak.loadTss : 0,
      peakSessions: peak && peak.sessions > 0 ? peak.sessions : 0,
    };
  }, [analytics.heatmapRows, selectedYear]);

  const scatterLayout = useMemo(() => {
    const visiblePts = analytics.scatterPoints.filter((p) =>
      p.isRecent90d ? showRecent90Dots : showAllHistoryDots
    );
    const sportSafePts =
      scatterMode === 'PACE_DISTANCE' && sport === 'ALL'
        ? visiblePts.filter((p) => p.sportCategory === 'Running')
        : visiblePts;

    const valid =
      scatterMode === 'PACE_DISTANCE'
        ? sportSafePts.filter((p) => p.distanceMeters > 0 && p.paceSecsPerKm > 0)
        : scatterMode === 'EF_TIME'
          ? sportSafePts.filter((p) => p.efficiencyFactor != null && p.efficiencyFactor > 0.3)
          : sportSafePts.filter((p) => p.trainingLoad > 0 || p.avgHr > 0);

    const distances = valid.map((p) => p.distanceMeters);
    const paces = valid.map((p) => p.paceSecsPerKm);
    const loads = valid.map((p) => p.trainingLoad);
    const hrs = valid.map((p) => p.avgHr || 145);
    const efs = valid
      .map((p) => p.efficiencyFactor)
      .filter((v): v is number => v != null && v > 0);

    const baseMinDist = distances.length ? Math.min(...distances) * 0.9 : 1000;
    const baseMaxDist = Math.max(
      baseMinDist + 500,
      distances.length ? Math.max(...distances) * 1.05 : 22000
    );
    const baseMinPace = paces.length ? Math.max(130, Math.min(...paces) - 15) : 210;
    const baseMaxPace = Math.max(
      baseMinPace + 20,
      paces.length ? Math.min(600, Math.max(...paces) + 15) : 420
    );
    const baseMinLoad = loads.length ? Math.max(0, Math.min(...loads) - 10) : 0;
    const baseMaxLoad = Math.max(
      baseMinLoad + 20,
      loads.length ? Math.max(80, Math.max(...loads) + 15) : 160
    );
    const baseMinHr = hrs.length ? Math.max(95, Math.min(...hrs) - 8) : 110;
    const baseMaxHr = Math.max(baseMinHr + 15, hrs.length ? Math.min(205, Math.max(...hrs) + 8) : 190);
    const baseMinEf = efs.length ? Math.max(0.5, Math.min(...efs) - 0.1) : 1.0;
    const baseMaxEf = Math.max(baseMinEf + 0.2, efs.length ? Math.max(...efs) + 0.1 : 2.2);

    const sortedDates = [...valid].sort((a, b) => a.date.localeCompare(b.date));
    const minTs = sortedDates.length
      ? Date.parse(sortedDates[0].date)
      : Date.now() - 86_400_000 * 90;
    const maxTs = Math.max(
      minTs + 86_400_000,
      sortedDates.length ? Date.parse(sortedDates[sortedDates.length - 1].date) : Date.now()
    );

    // Anchor Riegel curve to fastest qualified run >= 4900m (or analytics avg at 8km fallback)
    const qualifiedRiegelAnchors = valid
      .filter((p) => p.distanceMeters >= 4900 && p.paceSecsPerKm > 120)
      .sort((a, b) => a.paceSecsPerKm - b.paceSecsPerKm);
    const riegelAnchor = qualifiedRiegelAnchors[0]
      ? {
          distMeters: qualifiedRiegelAnchors[0].distanceMeters,
          paceSecsKm: qualifiedRiegelAnchors[0].paceSecsPerKm,
        }
      : analytics.avgPaceSecsPerKm
        ? { distMeters: 8000, paceSecsKm: analytics.avgPaceSecsPerKm }
        : null;

    // OLS linear regression for EF Trend (EF vs timestamp)
    let efOlsLine: { slopePer30d: number; intercept: number; startMs: number } | null = null;
    if (scatterMode === 'EF_TIME' && valid.length >= 3) {
      const pairs = valid
        .map((p) => ({ ms: Date.parse(p.date), ef: p.efficiencyFactor }))
        .filter(
          (p): p is { ms: number; ef: number } =>
            Number.isFinite(p.ms) && p.ef != null && Number.isFinite(p.ef)
        );
      if (pairs.length >= 3) {
        const startMs = Math.min(...pairs.map((p) => p.ms));
        const xs = pairs.map((p) => (p.ms - startMs) / (86_400_000 * 30));
        const ys = pairs.map((p) => p.ef);
        const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
        const my = ys.reduce((a, b) => a + b, 0) / ys.length;
        let num = 0;
        let den = 0;
        for (let i = 0; i < xs.length; i++) {
          num += (xs[i] - mx) * (ys[i] - my);
          den += (xs[i] - mx) * (xs[i] - mx);
        }
        if (den > 1e-6) {
          const slopePer30d = num / den;
          const intercept = my - slopePer30d * mx;
          efOlsLine = { slopePer30d, intercept, startMs };
        }
      }
    }

    const interp = (a: number, b: number, f0: number, f1: number) => [
      a + f0 * (b - a),
      a + f1 * (b - a),
    ];

    const zx0 = scatterZoom ? scatterZoom.x0 : 0;
    const zx1 = scatterZoom ? scatterZoom.x1 : 1;
    const zy0 = scatterZoom ? scatterZoom.y0 : 0;
    const zy1 = scatterZoom ? scatterZoom.y1 : 1;

    const [minDist, maxDist] = interp(baseMinDist, baseMaxDist, zx0, zx1);
    const [minHr, maxHr] = interp(baseMinHr, baseMaxHr, zx0, zx1);
    const [minTimeMs, maxTimeMs] = interp(minTs, maxTs, zx0, zx1);

    const [minPace, maxPace] = interp(baseMinPace, baseMaxPace, zy0, zy1);
    const [minLoad, maxLoad] = interp(baseMinLoad, baseMaxLoad, 1 - zy1, 1 - zy0);
    const [minEf, maxEf] = interp(baseMinEf, baseMaxEf, 1 - zy1, 1 - zy0);

    return {
      points: valid,
      minDist,
      maxDist: Math.max(minDist + 100, maxDist),
      minPace,
      maxPace: Math.max(minPace + 5, maxPace),
      minLoad,
      maxLoad: Math.max(minLoad + 5, maxLoad),
      minHr,
      maxHr: Math.max(minHr + 4, maxHr),
      minEf,
      maxEf: Math.max(minEf + 0.05, maxEf),
      minTimeMs,
      maxTimeMs: Math.max(minTimeMs + 86_400_000, maxTimeMs),
      riegelAnchor,
      efOlsLine,
    };
  }, [
    analytics.scatterPoints,
    analytics.avgPaceSecsPerKm,
    scatterMode,
    sport,
    showAllHistoryDots,
    showRecent90Dots,
    scatterZoom,
  ]);

  if (activities.length === 0) return null;

  const scW = 600;
  const scH = 172;
  const scPadL = 44;
  const scPadR = 14;
  const scPadT = 14;
  const scPadB = 26;
  const scPlotW = scW - scPadL - scPadR;
  const scPlotH = scH - scPadT - scPadB;

  const handleScatterPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const xFrac = Math.max(
      0,
      Math.min(1, (((e.clientX - rect.left) / Math.max(1, rect.width)) * scW - scPadL) / scPlotW)
    );
    const yFrac = Math.max(
      0,
      Math.min(1, (((e.clientY - rect.top) / Math.max(1, rect.height)) * scH - scPadT) / scPlotH)
    );
    dragOriginRef.current = { x: xFrac, y: yFrac, clientX: e.clientX, clientY: e.clientY };
    didScatterDragRef.current = false;
  };

  const handleScatterPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragOriginRef.current) return;
    const distPx = Math.hypot(
      e.clientX - dragOriginRef.current.clientX,
      e.clientY - dragOriginRef.current.clientY
    );
    if (distPx < 8) return;
    if (!didScatterDragRef.current) {
      didScatterDragRef.current = true;
      try {
        if (!e.currentTarget.hasPointerCapture?.(e.pointerId)) {
          e.currentTarget.setPointerCapture?.(e.pointerId);
        }
      } catch {
        // Ignore synthetic JSDOM events
      }
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const xFrac = Math.max(
      0,
      Math.min(1, (((e.clientX - rect.left) / Math.max(1, rect.width)) * scW - scPadL) / scPlotW)
    );
    const yFrac = Math.max(
      0,
      Math.min(1, (((e.clientY - rect.top) / Math.max(1, rect.height)) * scH - scPadT) / scPlotH)
    );
    setScatterDragBox({
      x0: Math.min(dragOriginRef.current.x, xFrac),
      x1: Math.max(dragOriginRef.current.x, xFrac),
      y0: Math.min(dragOriginRef.current.y, yFrac),
      y1: Math.max(dragOriginRef.current.y, yFrac),
    });
  };

  const finishScatterPointer = (e: React.PointerEvent<SVGSVGElement>) => {
    if (
      scatterDragBox &&
      scatterDragBox.x1 - scatterDragBox.x0 >= 0.06 &&
      scatterDragBox.y1 - scatterDragBox.y0 >= 0.06
    ) {
      const curX0 = scatterZoom ? scatterZoom.x0 : 0;
      const curXSpan = scatterZoom ? scatterZoom.x1 - scatterZoom.x0 : 1;
      const curY0 = scatterZoom ? scatterZoom.y0 : 0;
      const curYSpan = scatterZoom ? scatterZoom.y1 - scatterZoom.y0 : 1;
      setScatterZoom({
        x0: curX0 + scatterDragBox.x0 * curXSpan,
        x1: curX0 + scatterDragBox.x1 * curXSpan,
        y0: curY0 + scatterDragBox.y0 * curYSpan,
        y1: curY0 + scatterDragBox.y1 * curYSpan,
      });
    }
    dragOriginRef.current = null;
    setScatterDragBox(null);
    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
  };

  const handleScatterPointerCancel = (e: React.PointerEvent<SVGSVGElement>) => {
    dragOriginRef.current = null;
    didScatterDragRef.current = false;
    setScatterDragBox(null);
    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
  };

  const paceKpiTargetId =
    sport === 'Cycling'
      ? analytics.longestActivityId
      : analytics.longestRunActivityId || analytics.longestActivityId;
  const paceKpiDistMeters =
    sport === 'Cycling'
      ? analytics.longestDistanceMeters
      : analytics.longestRunDistanceMeters || analytics.longestDistanceMeters;

  const periodScopeOptions = [
    { id: 'WEEK', label: 'Week', testId: 'progress-scope-week' },
    { id: 'MONTH', label: 'Month', testId: 'progress-scope-month' },
    { id: 'YEAR', label: 'Year', testId: 'progress-scope-year' },
    { id: 'ALL', label: 'All Time', shortLabel: 'All', testId: 'progress-scope-all' },
  ] as const;

  const renderSportControl = (compact = false) => (
    <div
      role="group"
      aria-label="Sport category filter"
      className={compact ? 'mr-segmented-control w-full' : 'mr-pill-group'}
    >
      {(['ALL', 'Running', 'Cycling'] as const).map((sp) => (
        <button
          key={sp}
          type="button"
          data-testid={`progress-sport-${sp.toLowerCase()}`}
          aria-pressed={sport === sp}
          onClick={() => {
            setSport(sp);
            setScatterZoom(null);
            setSelectedBucket(null);
            setSelectedHeatmapCell(null);
          }}
          className={
            compact
              ? 'mr-segmented-btn whitespace-nowrap'
              : 'mr-pill-btn !min-h-[44px] !min-w-[44px] shrink-0 sm:!min-h-[30px] sm:!min-w-0'
          }
        >
          {sp === 'ALL' ? 'All' : sp === 'Running' ? 'Run' : 'Bike'}
        </button>
      ))}
    </div>
  );

  const renderYearAndMonthRails = (compact = false) =>
    (period === 'YEAR' || period === 'MONTH') &&
    (analytics.availableYears.length > 1 || period === 'MONTH') ? (
      <div className={compact ? 'space-y-2' : 'flex flex-wrap items-center justify-between gap-2'}>
        {analytics.availableYears.length > 1 && (
          <div className={`${compact ? 'mr-segmented-control w-full' : 'mr-pill-group'} tabular-nums`}>
            {analytics.availableYears.slice(0, 6).map((yr) => (
              <button
                key={yr}
                type="button"
                data-testid={`progress-year-${yr}`}
                aria-pressed={selectedYear === yr}
                onClick={() => {
                  setSelectedYear(yr);
                  setSelectedHeatmapCell(null);
                }}
                className={
                  compact
                    ? 'mr-segmented-btn whitespace-nowrap'
                    : 'mr-pill-btn !min-h-[44px] !min-w-[44px] shrink-0 sm:!min-h-[28px] sm:!min-w-0 sm:px-3'
                }
              >
                {yr}
              </button>
            ))}
          </div>
        )}

        {period === 'MONTH' && (
          <div className={compact ? 'mr-segmented-control w-full' : 'mr-pill-group flex-wrap'}>
            {MONTH_NAMES.map((mName, idx) => (
              <button
                key={mName}
                type="button"
                data-testid={`progress-month-${idx}`}
                aria-pressed={selectedMonthIdx === idx}
                onClick={() => {
                  setSelectedMonthIdx(idx);
                  setSelectedHeatmapCell(null);
                }}
                className={
                  compact
                    ? 'mr-segmented-btn whitespace-nowrap !px-2.5'
                    : 'mr-pill-btn !min-h-[44px] !min-w-[44px] shrink-0 sm:!min-h-[28px] sm:!min-w-0 sm:px-2.5'
                }
              >
                {mName}
              </button>
            ))}
          </div>
        )}
      </div>
    ) : null;

  const renderVolumeChart = (compactMobile = false) => (
    <div
      data-testid="progress-volume-chart"
      className={
        compactMobile
          ? 'space-y-2.5 pt-3 border-t border-[var(--mr-wb-hairline)]'
          : 'lg:col-span-6 space-y-3 flex flex-col justify-between lg:pr-4 lg:border-r lg:border-black/[0.05] dark:lg:border-white/[0.06]'
      }
    >
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-sans font-semibold text-sm text-ap-ink dark:text-ap-chalk truncate">
            Volume Over Time ({selectedYear})
          </h3>
          <div className="flex items-center gap-1.5 shrink-0">
            <div className={compactMobile ? 'mr-segmented-control' : 'mr-pill-group'}>
              <button
                type="button"
                aria-pressed={volumeMetric === 'DISTANCE'}
                data-testid="progress-volume-metric-distance"
                onClick={() => setVolumeMetric('DISTANCE')}
                className={
                  compactMobile
                    ? 'mr-segmented-btn whitespace-nowrap !px-2.5'
                    : 'mr-pill-btn min-h-[44px] sm:min-h-[30px] px-2.5'
                }
              >
                Distance
              </button>
              <button
                type="button"
                aria-pressed={volumeMetric === 'LOAD'}
                data-testid="progress-volume-metric-load"
                onClick={() => setVolumeMetric('LOAD')}
                className={
                  compactMobile
                    ? 'mr-segmented-btn whitespace-nowrap !px-2.5'
                    : 'mr-pill-btn min-h-[44px] sm:min-h-[30px] px-2.5'
                }
              >
                Load
              </button>
            </div>
            {!compactMobile && (
              <div className="mr-pill-group">
                {(
                  [
                    { id: 'WEEKLY', label: '10w' },
                    { id: 'MONTHLY', label: '12m' },
                    { id: 'YEARLY', label: 'Yrs' },
                  ] as const
                ).map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    aria-pressed={volumeGranularity === g.id}
                    onClick={() => {
                      setVolumeGranularity(g.id);
                      setSelectedBucket(null);
                    }}
                    className="mr-pill-btn !min-h-[44px] !min-w-[44px] shrink-0 sm:!min-h-[30px] sm:!min-w-0 sm:px-2.5"
                  >
                    {g.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <svg
          viewBox="0 0 580 150"
          className={compactMobile ? 'w-full h-[132px] block' : 'w-full h-[150px] block'}
          aria-label="Training volume over time"
        >
          {[0, 0.5, 1].map((frac) => {
            const y = 116 - frac * 96;
            const tickVal = Math.round(maxBarVal * frac);
            const label =
              volumeMetric === 'LOAD'
                ? `${tickVal}`
                : distanceUnit === 'mi'
                  ? `${Math.round(tickVal / 1609.344)}mi`
                  : `${Math.round(tickVal / 1000)}k`;
            return (
              <g key={frac}>
                <line
                  x1="44"
                  y1={y}
                  x2="568"
                  y2={y}
                  stroke="currentColor"
                  strokeOpacity="0.1"
                />
                <text
                  x="38"
                  y={y + 4}
                  textAnchor="end"
                  fontSize="11"
                  className="fill-ap-muted dark:fill-ap-muted-dark font-mono tabular-nums"
                >
                  {label}
                </text>
              </g>
            );
          })}

          {activeBars.map((bar, idx) => {
            const plotW = 520;
            const slotW = plotW / Math.max(1, activeBars.length);
            const barW = Math.max(10, Math.min(34, slotW - 8));
            const x = 46 + idx * slotW + (slotW - barW) / 2;
            const rawVal = volumeMetric === 'LOAD' ? bar.loadTss : bar.valueMeters;
            const barH = Math.max(3, Math.round((rawVal / maxBarVal) * 96));
            const y = 116 - barH;
            const isSelected =
              selectedBucket?.label === bar.label && selectedBucket.valueMeters === bar.valueMeters;
            const isHighlighted = isSelected || bar.isCurrent;
            const valueText =
              volumeMetric === 'LOAD'
                ? `${bar.loadTss} TSS`
                : formatDistance(bar.valueMeters, distanceUnit, 1);

            return (
              <g
                key={`${bar.label}-${idx}`}
                className="cursor-pointer"
                onClick={() => {
                  setSelectedBucket(isSelected ? null : bar);
                  if (volumeGranularity === 'MONTHLY' && typeof bar.monthIdx === 'number') {
                    setPeriod('MONTH');
                    setSelectedMonthIdx(bar.monthIdx);
                  }
                }}
              >
                <rect x={46 + idx * slotW} y={8} width={slotW} height={118} fill="transparent">
                  <title>{`${bar.label}: ${valueText} · ${bar.sessionCount} sessions · ${bar.loadTss} TSS`}</title>
                </rect>
                <rect
                  x={x}
                  y={y}
                  width={barW}
                  height={barH}
                  rx="1.5"
                  className={`${
                    isHighlighted
                      ? 'fill-[#B83A24] dark:fill-[#E05238]'
                      : 'fill-[#78716C] dark:fill-[#A8A29E]'
                  } ${
                    isSelected ? 'stroke-[#121413] dark:stroke-[#F6F3EC]' : ''
                  } pointer-events-none`}
                  strokeWidth={isSelected ? 1.4 : 0}
                  fillOpacity={isHighlighted ? 0.96 : 0.72}
                />
                <text
                  x={x + barW / 2}
                  y="136"
                  textAnchor="middle"
                  fontSize="11"
                  className="fill-ap-muted dark:fill-ap-muted-dark font-mono tabular-nums pointer-events-none"
                >
                  {bar.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {!selectedBucket && activeBars.length > 0 && (() => {
        const peakBar = [...activeBars].sort((a, b) =>
          volumeMetric === 'LOAD' ? b.loadTss - a.loadTss : b.valueMeters - a.valueMeters
        )[0];
        return (
          <div className="pt-2 border-t border-[var(--ap-card-border)] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-ap-muted dark:text-ap-muted-dark">
            <span>
              {selectedYear} Volume:{' '}
              <strong className="text-ap-ink dark:text-ap-chalk">
                {volumeMetric === 'LOAD'
                  ? `${analytics.totalLoadTss.toLocaleString()} TSS`
                  : formatDistance(analytics.totalDistanceMeters, distanceUnit, 1)}
              </strong>{' '}
              ({analytics.activityCount} sessions)
            </span>
            {peakBar && peakBar.sessionCount > 0 && (
              <span>
                Peak{' '}
                <strong className="ap-text-brand">
                  {typeof peakBar.monthIdx === 'number'
                    ? MONTH_NAMES[peakBar.monthIdx]
                    : peakBar.label}
                </strong>{' '}
                (
                {volumeMetric === 'LOAD'
                  ? `${peakBar.loadTss} TSS`
                  : formatDistance(peakBar.valueMeters, distanceUnit, 1)}
                )
              </span>
            )}
          </div>
        );
      })()}

      {selectedBucket && (
        <div
          data-testid="progress-bucket-drawer"
          className="pt-2 border-t border-[var(--ap-card-border)] space-y-2 text-xs"
        >
          <div className="flex items-center justify-between font-mono text-[11px] text-ap-muted dark:text-ap-muted-dark">
            <span>
              <strong className="text-ap-ink dark:text-ap-chalk">{selectedBucket.label}</strong> ·{' '}
              {selectedBucket.sessionCount} sessions ·{' '}
              {formatDistance(selectedBucket.valueMeters, distanceUnit, 1)} ·{' '}
              {selectedBucket.loadTss} TSS
            </span>
            <button
              type="button"
              onClick={() => setSelectedBucket(null)}
              className="mr-action-quiet !min-h-[44px] sm:!min-h-[28px] !px-2.5 text-xs"
            >
              Close
            </button>
          </div>

          {bucketZoneMix && (
            <div className="space-y-1 font-mono text-[11px]">
              <div className="h-1.5 rounded-full overflow-hidden flex gap-0.5 bg-[var(--mr-wb-inset)]">
                <div
                  className="bg-[#0D9488]"
                  style={{ width: `${bucketZoneMix.z12Pct}%` }}
                  title={`Z1–2 Easy ${bucketZoneMix.z12Pct}%`}
                />
                <div
                  className="bg-[#D97706]"
                  style={{ width: `${bucketZoneMix.z34Pct}%` }}
                  title={`Z3–4 Tempo ${bucketZoneMix.z34Pct}%`}
                />
                <div
                  className="bg-[#B83A24]"
                  style={{ width: `${bucketZoneMix.z5Pct}%` }}
                  title={`Z5+ Threshold ${bucketZoneMix.z5Pct}%`}
                />
              </div>
              <div className="text-ap-muted dark:text-ap-muted-dark tabular-nums">
                HR Mix: Z1–2 {bucketZoneMix.z12Pct}% · Z3–4 {bucketZoneMix.z34Pct}% · Z5+{' '}
                {bucketZoneMix.z5Pct}%
              </div>
            </div>
          )}

          {bucketActivities.length > 0 && (
            <div className="divide-y divide-[var(--ap-card-border)] max-h-[136px] overflow-y-auto">
              {bucketActivities.slice(0, 6).map((act) => (
                <div
                  key={act.id}
                  className="py-1 flex items-center justify-between gap-2 font-mono text-[11px]"
                >
                  <span className="truncate text-ap-ink dark:text-ap-chalk">
                    {act.startDateLocal.slice(0, 10)} · {act.name} (
                    {formatDistance(act.distanceMeters, distanceUnit, 1)})
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleOpenById(act.id)}
                      className="mr-action-quiet !min-h-[44px] sm:!min-h-[28px] !px-2.5 text-xs"
                    >
                      Open
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCompareById(act.id)}
                      className="ap-btn-primary !min-h-[44px] sm:!min-h-[28px] !px-2.5 !py-0.5 text-xs font-semibold cursor-pointer"
                    >
                      Compare
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );

  const renderKpiGrid = (compactMobile: boolean) => (
    <div
      data-tour-anchor="progress-summary-kpis"
      className={
        compactMobile
          ? 'grid grid-cols-2 tabular-nums'
          : 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 pb-3 border-b border-black/[0.05] dark:border-white/[0.06] tabular-nums'
      }
    >
      <div className={compactMobile ? 'space-y-0.5 pb-2.5 pr-3 border-b border-r border-[var(--mr-wb-hairline)]' : 'space-y-1'}>
        <div className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">Distance</div>
        <div className={`${compactMobile ? 'text-xl font-mono' : 'text-[22px]'} font-bold leading-none tracking-tight text-ap-ink dark:text-ap-chalk`}>
          {formatDistance(analytics.totalDistanceMeters, distanceUnit, 1)}
        </div>
        <div className="text-xs text-ap-muted dark:text-ap-muted-dark truncate">
          {sport === 'ALL' && analytics.bikeCount > 0 && analytics.runCount > 0
            ? `Run ${formatDistance(analytics.runDistanceMeters, distanceUnit, 0)} · Bike ${formatDistance(analytics.bikeDistanceMeters, distanceUnit, 0)}`
            : `Avg ${formatDistance(analytics.avgRunMeters, distanceUnit, 1)}/session`}
        </div>
      </div>

      <div className={compactMobile ? 'space-y-0.5 pb-2.5 pl-3 border-b border-[var(--mr-wb-hairline)]' : 'space-y-1'}>
        <div className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">Moving Time</div>
        <div className={`${compactMobile ? 'text-xl font-mono' : 'text-[22px]'} font-bold leading-none tracking-tight text-ap-ink dark:text-ap-chalk`}>
          {(analytics.totalMovingSecs / 3600).toFixed(1)}h
        </div>
        <div className="text-xs text-ap-muted dark:text-ap-muted-dark">
          AM {analytics.amCount} · PM {analytics.pmCount}
        </div>
      </div>

      <div className={compactMobile ? 'space-y-0.5 pt-2.5 pr-3 border-r border-[var(--mr-wb-hairline)]' : 'space-y-1'}>
        <div className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">
          {sport === 'Cycling' ? 'Avg Speed' : sport === 'ALL' ? 'Avg Run Pace' : 'Avg Pace'}
        </div>
        <div className={`${compactMobile ? 'text-xl font-mono' : 'text-[22px]'} font-bold leading-none tracking-tight text-ap-ink dark:text-ap-chalk`}>
          {analytics.avgPaceSecsPerKm
            ? sport === 'Cycling'
              ? formatCyclingSpeed(analytics.avgPaceSecsPerKm, distanceUnit)
              : formatPace(analytics.avgPaceSecsPerKm, distanceUnit)
            : '—'}
        </div>
        <div className="text-xs text-ap-muted dark:text-ap-muted-dark truncate">
          {compactMobile ? (
            paceKpiDistMeters > 0
              ? `Best ${formatDistance(paceKpiDistMeters, distanceUnit, 1)}`
              : `${analytics.activityCount} activities`
          ) : (
            paceKpiTargetId && (
              <button
                type="button"
                onClick={() => handleOpenById(paceKpiTargetId)}
                className="mr-action-quiet !min-h-[44px] sm:!min-h-[26px] !px-2 !py-0.5 -ml-2 text-xs"
              >
                {sport === 'Cycling' ? 'Longest ride' : 'Longest run'}{' '}
                {formatDistance(paceKpiDistMeters, distanceUnit, 1)}
              </button>
            )
          )}
        </div>
      </div>

      <div className={compactMobile ? 'space-y-0.5 pt-2.5 pl-3' : 'space-y-1'}>
        <div className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">Load (TSS)</div>
        <div className={`${compactMobile ? 'text-xl font-mono' : 'text-[22px]'} font-bold leading-none tracking-tight text-ap-ink dark:text-ap-chalk`}>
          {analytics.totalLoadTss.toLocaleString()}
        </div>
        <div className="text-xs text-ap-muted dark:text-ap-muted-dark flex flex-wrap gap-1">
          <span>~{analytics.weeklyAvgTss}/wk</span>
          {analytics.periodDeltaPct != null && (
            <span className={analytics.periodDeltaPct >= 0 ? 'text-[#1E4D36] dark:text-[#34D399] font-semibold' : ''}>
              ({analytics.periodDeltaPct >= 0 ? '+' : ''}{analytics.periodDeltaPct}%)
            </span>
          )}
        </div>
      </div>

      {!compactMobile && (
        <>
          <div className="space-y-1">
            <div className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">Elevation</div>
            <div className="text-[22px] font-bold leading-none tracking-tight text-ap-ink dark:text-ap-chalk">
              {distanceUnit === 'mi'
                ? `+${Math.round(analytics.totalElevGainMeters * 3.28084).toLocaleString()} ft`
                : `+${analytics.totalElevGainMeters.toLocaleString()} m`}
            </div>
            <div className="text-xs text-ap-muted dark:text-ap-muted-dark">{analytics.activityCount} activities</div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-medium text-ap-muted dark:text-ap-muted-dark">
              <span>{selectedYear} {sport === 'Cycling' ? 'Bike' : 'Run'} Goal</span>
              <span className="font-bold text-[#1E4D36] dark:text-[#34D399]">{analytics.goalProgressPct}%</span>
            </div>
            <div className="h-2 rounded-full bg-black/[0.06] dark:bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full bg-[#1E4D36] dark:bg-[#34D399]"
                style={{ width: `${Math.min(100, analytics.goalProgressPct)}%` }}
              />
            </div>
            <div className="text-xs text-ap-muted dark:text-ap-muted-dark truncate">
              {formatDistance(analytics.remainingMeters, distanceUnit, 0)} to{' '}
              {formatDistance(analytics.goalTargetMeters, distanceUnit, 0)}
            </div>
          </div>
        </>
      )}
    </div>
  );

  const renderConsistencyHeatmap = () => (
    <div
      data-testid="progress-consistency-heatmap"
      className="lg:col-span-6 space-y-3 flex flex-col justify-between"
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-sans font-semibold text-sm text-ap-ink dark:text-ap-chalk">
            {period === 'WEEK'
              ? 'Weekly Training Rhythm'
              : period === 'MONTH'
                ? `${MONTH_NAMES[selectedMonthIdx]} ${selectedYear} Consistency`
                : period === 'YEAR'
                  ? `${selectedYear} Daily Consistency`
                  : 'Multi-Year Consistency'}
          </h3>
          <div className="flex items-center gap-1.5 text-xs text-ap-muted dark:text-ap-muted-dark">
            <span>Less</span>
            {([0, 1, 2, 3, 4] as const).map((tier) => (
              <span key={tier} className={`w-3 h-3 rounded-[3px] ${HEATMAP_TIER_CLASSES[tier]}`} />
            ))}
            <span>More</span>
          </div>
        </div>

        {period === 'WEEK' ? (
          <div className="grid grid-cols-7 gap-2 tabular-nums">
            {periodHeatmap.weekDays.map((day) => {
              const isSel = selectedHeatmapCell?.label === day.iso;
              return (
                <button
                  key={day.iso}
                  type="button"
                  disabled={day.sessions === 0}
                  aria-label={`${day.dayName} ${day.monthShort} ${day.dayNum}: ${day.sessions} sessions, ${day.loadTss} TSS`}
                  onClick={() =>
                    setSelectedHeatmapCell(
                      isSel
                        ? null
                        : {
                            year: Number(day.iso.slice(0, 4)),
                            label: day.iso,
                            sessions: day.sessions,
                            distanceMeters: day.distanceMeters,
                            loadTss: day.loadTss,
                            topActivityId: day.topActivityId,
                            activityIds: day.activityIds,
                          }
                    )
                  }
                  className={`rounded-xl p-2.5 flex flex-col justify-between min-h-[112px] text-left transition-all ${
                    HEATMAP_TIER_CLASSES[day.tier]
                  } ${isSel ? 'ring-2 ring-ap-ink dark:ring-ap-chalk' : ''} ${
                    day.sessions > 0 ? 'cursor-pointer hover:opacity-90' : 'cursor-default'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className={day.tier >= 3 ? 'text-white' : 'text-ap-ink dark:text-ap-chalk'}>
                      {day.dayName}
                    </span>
                    <span className={day.tier >= 3 ? 'text-white/80' : 'text-ap-muted dark:text-ap-muted-dark'}>
                      {day.dayNum}
                    </span>
                  </div>
                  <div className="space-y-0.5 mt-2">
                    {day.sessions > 0 ? (
                      <>
                        <div className={`text-sm font-bold leading-tight ${day.tier >= 3 ? 'text-white' : 'text-ap-ink dark:text-ap-chalk'}`}>
                          {day.distanceMeters > 0
                            ? formatDistance(day.distanceMeters, distanceUnit, 1)
                            : `${day.loadTss} TSS`}
                        </div>
                        <div className={`text-[11px] truncate ${day.tier >= 3 ? 'text-white/85' : 'text-ap-muted dark:text-ap-muted-dark'}`}>
                          {day.loadTss} TSS
                        </div>
                      </>
                    ) : (
                      <div className="text-xs text-ap-muted dark:text-ap-muted-dark">Rest</div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        ) : period === 'MONTH' ? (
          <div className="space-y-1.5 tabular-nums">
            <div className="grid grid-cols-7 gap-1.5 text-center text-xs font-medium text-ap-muted dark:text-ap-muted-dark">
              {WEEKDAY_SHORT.map((d) => (
                <span key={d}>{d}</span>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {periodHeatmap.monthCells.map((cell, idx) => {
                if (!cell.iso) {
                  return <div key={`blank-${idx}`} className="h-11 rounded-lg" />;
                }
                const isSel = selectedHeatmapCell?.label === cell.iso;
                return (
                  <button
                    key={cell.iso}
                    type="button"
                    disabled={cell.sessions === 0}
                    aria-label={`${cell.iso}: ${cell.sessions} sessions, ${cell.loadTss} TSS`}
                    title={
                      cell.sessions > 0
                        ? `${cell.iso}: ${cell.topName} · ${formatDistance(cell.distanceMeters, distanceUnit, 1)} · ${cell.loadTss} TSS`
                        : `${cell.iso}: Rest`
                    }
                    onClick={() =>
                      setSelectedHeatmapCell(
                        isSel
                          ? null
                          : {
                              year: selectedYear,
                              label: cell.iso!,
                              sessions: cell.sessions,
                              distanceMeters: cell.distanceMeters,
                              loadTss: cell.loadTss,
                              topActivityId: cell.topActivityId,
                              activityIds: cell.activityIds,
                            }
                      )
                    }
                    className={`h-11 rounded-lg px-1.5 py-1 flex flex-col justify-between text-left transition-all ${
                      HEATMAP_TIER_CLASSES[cell.tier]
                    } ${isSel ? 'ring-2 ring-ap-ink dark:ring-ap-chalk' : ''} ${
                      cell.sessions > 0 ? 'cursor-pointer hover:opacity-90' : 'cursor-default'
                    }`}
                  >
                    <span
                      className={`text-[11px] font-semibold leading-none ${
                        cell.tier >= 3 ? 'text-white/90' : 'text-ap-muted dark:text-ap-muted-dark'
                      }`}
                    >
                      {cell.dayNum}
                    </span>
                    {cell.sessions > 0 && (
                      <span
                        className={`text-[11px] font-bold leading-none truncate ${
                          cell.tier >= 3 ? 'text-white' : 'text-ap-ink dark:text-ap-chalk'
                        }`}
                      >
                        {cell.distanceMeters > 0
                          ? formatDistance(cell.distanceMeters, distanceUnit, 0).replace(/ (mi|km)/, '')
                          : `${cell.loadTss}`}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ) : period === 'YEAR' ? (
          <div className="mr-scroll-track overflow-x-auto pb-1">
            <div className="min-w-[540px] space-y-1.5">
              <div className="flex items-center gap-1.5">
                <span className="w-7 shrink-0" />
                <div className="grid grid-cols-12 flex-1 text-[11px] font-medium text-ap-muted dark:text-ap-muted-dark">
                  {MONTH_NAMES.map((m) => (
                    <span key={m}>{m}</span>
                  ))}
                </div>
              </div>
              <div className="flex items-stretch gap-1.5">
                <div className="w-7 shrink-0 grid grid-rows-7 text-[10px] text-ap-muted dark:text-ap-muted-dark items-center">
                  <span>Mon</span>
                  <span />
                  <span>Wed</span>
                  <span />
                  <span>Fri</span>
                  <span />
                  <span>Sun</span>
                </div>
                <div
                  className="grid flex-1 gap-[3px]"
                  style={{ gridTemplateColumns: `repeat(${periodHeatmap.yearWeeks.length}, minmax(0, 1fr))` }}
                >
                  {periodHeatmap.yearWeeks.map((weekCol, wIdx) => (
                    <div key={wIdx} className="grid grid-rows-7 gap-[3px]">
                      {weekCol.map((day) => {
                        if (!day.inYear) {
                          return <span key={day.iso} className="aspect-square rounded-[2.5px] opacity-0" />;
                        }
                        const isSel = selectedHeatmapCell?.label === day.iso;
                        return (
                          <button
                            key={day.iso}
                            type="button"
                            disabled={day.sessions === 0}
                            aria-label={`${day.iso}: ${day.sessions} sessions, ${day.loadTss} TSS`}
                            title={
                              day.sessions > 0
                                ? `${day.iso}: ${day.topName} · ${formatDistance(day.distanceMeters, distanceUnit, 1)} · ${day.loadTss} TSS`
                                : `${day.iso}: Rest`
                            }
                            onClick={() =>
                              setSelectedHeatmapCell(
                                isSel
                                  ? null
                                  : {
                                      year: selectedYear,
                                      label: day.iso,
                                      sessions: day.sessions,
                                      distanceMeters: day.distanceMeters,
                                      loadTss: day.loadTss,
                                      topActivityId: day.topActivityId,
                                      activityIds: day.activityIds,
                                    }
                              )
                            }
                            className={`aspect-square w-full rounded-[2.5px] transition-transform ${
                              HEATMAP_TIER_CLASSES[day.tier]
                            } ${isSel ? 'ring-2 ring-ap-ink dark:ring-ap-chalk' : ''} ${
                              day.sessions > 0 ? 'cursor-pointer hover:scale-125' : 'cursor-default'
                            }`}
                          />
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="mr-scroll-track space-y-2 overflow-x-auto pb-1">
            <div className="min-w-[540px] space-y-2">
              <div className="flex items-center gap-2">
                <span className="w-10 shrink-0" />
                <div className="grid grid-cols-12 gap-1 flex-1 text-xs font-medium text-ap-muted dark:text-ap-muted-dark">
                  {MONTH_NAMES.map((m) => (
                    <span key={m} className="truncate">
                      {m}
                    </span>
                  ))}
                </div>
                <span className="w-20 shrink-0 text-right text-xs font-medium text-ap-muted dark:text-ap-muted-dark">
                  Total
                </span>
              </div>

              {periodHeatmap.allTimeRows.map((row) => (
                <div key={row.year} className="flex items-center gap-2 tabular-nums">
                  <span className="w-10 shrink-0 text-xs font-bold text-ap-ink dark:text-ap-chalk">
                    {row.year}
                  </span>
                  <div
                    className="grid gap-1 flex-1"
                    style={{ gridTemplateColumns: 'repeat(24, minmax(0, 1fr))' }}
                  >
                    {row.cells.map((cell) => {
                      const isSel =
                        selectedHeatmapCell?.year === row.year &&
                        selectedHeatmapCell?.label === cell.label;
                      return (
                        <button
                          key={`${row.year}-${cell.bucketIndex}`}
                          type="button"
                          disabled={cell.sessions === 0}
                          aria-label={`${cell.label}: ${cell.sessions} sessions, ${cell.loadTss} TSS`}
                          title={`${cell.label}: ${cell.sessions} sessions · ${formatDistance(cell.distanceMeters, distanceUnit, 1)} · ${cell.loadTss} TSS`}
                          onClick={() =>
                            setSelectedHeatmapCell(
                              isSel
                                ? null
                                : {
                                    year: row.year,
                                    label: cell.label,
                                    sessions: cell.sessions,
                                    distanceMeters: cell.distanceMeters,
                                    loadTss: cell.loadTss,
                                    topActivityId: cell.topActivityId,
                                    activityIds: cell.activityIds,
                                  }
                            )
                          }
                          className={`min-h-[32px] sm:min-h-[20px] sm:h-5 rounded-[4px] transition-transform ${
                            HEATMAP_TIER_CLASSES[cell.tier]
                          } ${isSel ? 'ring-2 ring-ap-ink dark:ring-ap-chalk' : ''} ${
                            cell.sessions > 0 ? 'cursor-pointer hover:scale-110' : 'cursor-default'
                          }`}
                        />
                      );
                    })}
                  </div>
                  <span className="w-20 shrink-0 text-right text-xs font-medium text-ap-muted dark:text-ap-muted-dark">
                    {formatDistance(row.totalDistanceMeters, distanceUnit, 0)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="pt-2.5 border-t border-black/[0.05] dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums text-ap-muted dark:text-ap-muted-dark">
        {period === 'YEAR' ? (
          <>
            <span>
              {selectedYear} Consistency:{' '}
              <strong className="text-ap-ink dark:text-ap-chalk">{periodHeatmap.activeDaysInYear}</strong> active days
              {periodHeatmap.longestStreak > 1 && (
                <> · Longest streak <strong className="text-ap-ink dark:text-ap-chalk">{periodHeatmap.longestStreak}d</strong></>
              )}
            </span>
            {periodHeatmap.peakDay && (
              <span>
                Peak <strong className="text-[#1E4D36] dark:text-[#34D399]">{periodHeatmap.peakDay.iso}</strong> ({periodHeatmap.peakDay.loadTss} TSS)
              </span>
            )}
          </>
        ) : period === 'WEEK' ? (
          <span>
            <strong className="text-ap-ink dark:text-ap-chalk">
              {periodHeatmap.weekDays.filter((d) => d.sessions > 0).length}/7
            </strong>{' '}
            active days this week
          </span>
        ) : period === 'MONTH' ? (
          <span>
            <strong className="text-ap-ink dark:text-ap-chalk">
              {periodHeatmap.monthCells.filter((c) => c.sessions > 0).length}
            </strong>{' '}
            active days in {MONTH_NAMES[selectedMonthIdx]} {selectedYear}
          </span>
        ) : heatmapConsistencySummary ? (
          <>
            <span>
              {heatmapConsistencySummary.year} Active:{' '}
              <strong className="text-ap-ink dark:text-ap-chalk">
                {heatmapConsistencySummary.active}/{heatmapConsistencySummary.total}
              </strong>{' '}
              blocks ({heatmapConsistencySummary.pct}%)
            </span>
            {heatmapConsistencySummary.peakLabel && (
              <span>
                Peak <strong className="text-[#1E4D36] dark:text-[#34D399]">{heatmapConsistencySummary.peakLabel}</strong> ({heatmapConsistencySummary.peakTss} TSS)
              </span>
            )}
          </>
        ) : null}
      </div>

      {selectedHeatmapCell && (
        <div className="pt-2.5 border-t border-black/[0.05] dark:border-white/[0.06] space-y-1.5 text-xs tabular-nums">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-ap-ink dark:text-ap-chalk font-semibold">
              {selectedHeatmapCell.label}: {selectedHeatmapCell.sessions} sessions ·{' '}
              {formatDistance(selectedHeatmapCell.distanceMeters, distanceUnit, 1)} ·{' '}
              {selectedHeatmapCell.loadTss} TSS
            </span>
            <button
              type="button"
              onClick={() => setSelectedHeatmapCell(null)}
              className="mr-action-quiet !min-h-[44px] sm:!min-h-[28px] !px-2.5 text-xs"
            >
              Close
            </button>
          </div>
          {heatmapCellActivities.length > 0 && (
            <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06] max-h-[120px] overflow-y-auto">
              {heatmapCellActivities.map((act) => (
                <div
                  key={act.id}
                  className="py-1.5 flex items-center justify-between gap-2 text-xs"
                >
                  <span className="truncate text-ap-ink dark:text-ap-chalk">
                    {act.startDateLocal.slice(0, 10)} · {act.name}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setIsMobileLabSheetOpen(false);
                        handleOpenById(act.id);
                      }}
                      className="mr-action-quiet !min-h-[44px] sm:!min-h-[28px] !px-2.5 text-xs"
                    >
                      Open
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsMobileLabSheetOpen(false);
                        handleCompareById(act.id);
                      }}
                      className="px-2.5 py-0.5 rounded-full ap-btn-primary text-xs font-semibold cursor-pointer"
                    >
                      Compare
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );

  const renderPrLadder = () => (
    <div data-testid="progress-pr-ladder" className="pt-3 space-y-2">
      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[var(--ap-card-border)]">
        <div className="text-xs font-semibold text-ap-ink dark:text-ap-chalk">
          {schoolMode ? 'Track & XC Benchmarks' : 'Personal Records'}
        </div>
        <span className="text-xs text-ap-muted dark:text-ap-muted-dark">
          Click any record to inspect
        </span>
      </div>
      {analytics.personalRecords.length === 0 ? (
        <div className="text-xs text-ap-muted dark:text-ap-muted-dark">
          Standard race &amp; time-trial benchmarks appear once timed efforts sync.
        </div>
      ) : (
        <div className="space-y-0.5">
          {analytics.personalRecords.map((pr) => (
            <button
              key={pr.bracketKey}
              type="button"
              onClick={() => {
                setIsMobileLabSheetOpen(false);
                handleOpenById(pr.activityId);
              }}
              className="w-full min-h-[44px] sm:min-h-[34px] px-3 py-1.5 rounded-full flex items-center justify-between gap-2 text-xs hover:bg-black/[0.03] dark:hover:bg-white/[0.04] transition-colors cursor-pointer"
            >
              <span className="text-left min-w-0 truncate">
                <span className="font-semibold text-ap-ink dark:text-ap-chalk">{pr.label}</span>{' '}
                <span className="tabular-nums text-ap-muted dark:text-ap-muted-dark">· {pr.date}</span>
              </span>
              <span className="flex items-center gap-2 shrink-0 tabular-nums">
                <span className="font-bold ap-ink-emerald">{pr.displayTime}</span>
                <span className="text-ap-muted dark:text-ap-muted-dark">{pr.displayPace}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );

  if (isMobileViewport) {
    return (
      <section
        data-testid="progress-summary-hub"
        aria-label="Training Progress and Summary Hub"
        className="mr-open-surface mr-mobile-flat-card p-3.5 space-y-3"
      >
        {/* 1. Compact Header + Single-Line Period Control */}
        <div
          data-safesport-hide-weight={safeSportHideWeight ? '1' : undefined}
          className="space-y-2.5 pb-2.5 border-b border-[var(--mr-wb-hairline)]"
        >
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-sans font-semibold tracking-[-0.015em] text-sm text-ap-ink dark:text-ap-chalk truncate">
              Training Summary · {analytics.periodLabel}
            </h2>
            <span className="text-xs font-medium tabular-nums text-ap-muted dark:text-ap-muted-dark shrink-0">
              {analytics.activityCount} sessions · {sport === 'ALL' ? 'All' : sport === 'Running' ? 'Run' : 'Bike'}
            </span>
          </div>

          <div role="group" aria-label="Summary period scope" className="mr-segmented-control !grid grid-cols-4 w-full">
            {periodScopeOptions.map((item) => (
              <button
                key={item.id}
                type="button"
                data-testid={item.testId}
                aria-pressed={period === item.id}
                onClick={() => {
                  setPeriod(item.id);
                  setSelectedBucket(null);
                  setSelectedHeatmapCell(null);
                }}
                className="mr-segmented-btn whitespace-nowrap !min-w-[44px]"
              >
                {'shortLabel' in item ? item.shortLabel : item.label}
              </button>
            ))}
          </div>
        </div>

        {/* 2. Clean 2x2 Hairline Headline Metrics (Zero Nested Card Boxes) */}
        {renderKpiGrid(true)}

        {/* 3. Primary Volume / Load Chart Above the Fold */}
        {renderVolumeChart(true)}

        {/* 4. Tuck Heatmap, Sport Filter, Scatter & Lab Behind Bottom Sheet */}
        <button
          type="button"
          data-testid="progress-mobile-lab-trigger"
          onClick={() => setIsMobileLabSheetOpen(true)}
          className="ap-btn-secondary w-full !min-h-[44px] !justify-between !px-4 text-xs font-semibold"
        >
          <span>See full lab &amp; heatmap</span>
          <span className="inline-flex items-center gap-1.5 text-ap-muted dark:text-ap-muted-dark font-normal">
            <span>Heatmap · PRs</span>
            <ChevronRight className="w-4 h-4" />
          </span>
        </button>

        <MobileBottomSheet
          isOpen={isMobileLabSheetOpen}
          onClose={() => setIsMobileLabSheetOpen(false)}
          testId="progress-mobile-lab-sheet"
          title="Training Lab & Heatmap"
          subtitle={`${analytics.periodLabel} · ${analytics.activityCount} sessions · ${analytics.totalLoadTss.toLocaleString()} TSS`}
        >
          <div className="space-y-5">
            {/* Sport, Year/Month & Granularity Controls */}
            <div className="space-y-2.5 pb-3 border-b border-[var(--mr-wb-hairline)]">
              <div className="text-xs font-semibold text-ap-ink dark:text-ap-chalk">Filters &amp; Scale</div>
              {renderSportControl(true)}
              {renderYearAndMonthRails(true)}
              <div className="mr-segmented-control w-full">
                {(
                  [
                    { id: 'WEEKLY', label: '10w Bars' },
                    { id: 'MONTHLY', label: '12m Bars' },
                    { id: 'YEARLY', label: 'Years' },
                  ] as const
                ).map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    aria-pressed={volumeGranularity === g.id}
                    onClick={() => {
                      setVolumeGranularity(g.id);
                      setSelectedBucket(null);
                    }}
                    className="mr-segmented-btn whitespace-nowrap"
                  >
                    {g.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Elevation & Annual Goal Summary */}
            <div className="grid grid-cols-2 gap-3 pb-3 border-b border-[var(--mr-wb-hairline)] tabular-nums">
              <div>
                <div className="text-xs text-ap-muted dark:text-ap-muted-dark">Elevation</div>
                <div className="text-base font-bold font-mono text-ap-ink dark:text-ap-chalk">
                  {distanceUnit === 'mi'
                    ? `+${Math.round(analytics.totalElevGainMeters * 3.28084).toLocaleString()} ft`
                    : `+${analytics.totalElevGainMeters.toLocaleString()} m`}
                </div>
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs text-ap-muted dark:text-ap-muted-dark">
                  <span>{selectedYear} Goal</span>
                  <span className="font-bold text-[#1E4D36] dark:text-[#34D399]">
                    {analytics.goalProgressPct}%
                  </span>
                </div>
                <div className="h-2 rounded-full bg-black/[0.06] dark:bg-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#1E4D36] dark:bg-[#34D399]"
                    style={{ width: `${Math.min(100, analytics.goalProgressPct)}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Consistency Heatmap & PR Ladder */}
            {isMobileLabSheetOpen && (
              <>
                {renderConsistencyHeatmap()}
                <div className="pt-3 border-t border-[var(--mr-wb-hairline)] space-y-4">
                  {renderPrLadder()}
                </div>
              </>
            )}
          </div>
        </MobileBottomSheet>
      </section>
    );
  }

  return (
    <section
      data-testid="progress-summary-hub"
      aria-label="Training Progress and Summary Hub"
      className="mr-open-surface p-5 space-y-4"
    >
      {/* 1. PERIOD SCOPE + YEAR/MONTH + SPORT FILTER HEADER (Unified Pill Selectors) */}
      <div
        data-safesport-hide-weight={safeSportHideWeight ? '1' : undefined}
        className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-black/[0.05] dark:border-white/[0.06]"
      >
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
          <h2 className="font-sans font-semibold tracking-[-0.015em] text-base text-ap-ink dark:text-ap-chalk">
            Training Summary · {analytics.periodLabel}
          </h2>
          <span className="text-xs font-medium tabular-nums text-ap-muted dark:text-ap-muted-dark">
            {analytics.activityCount} sessions · {analytics.totalLoadTss.toLocaleString()} TSS
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Summary period scope" className="mr-pill-group">
            {periodScopeOptions.map((item) => (
              <button
                key={item.id}
                type="button"
                data-testid={item.testId}
                aria-pressed={period === item.id}
                onClick={() => {
                  setPeriod(item.id);
                  setSelectedBucket(null);
                  setSelectedHeatmapCell(null);
                }}
                className="mr-pill-btn !min-h-[44px] !min-w-[44px] shrink-0 sm:!min-h-[30px] sm:!min-w-0"
              >
                {item.label}
              </button>
            ))}
          </div>

          {renderSportControl(false)}
        </div>
      </div>

      {/* Inline Year + Month Pill Rails */}
      {renderYearAndMonthRails(false)}

      {/* 2. DENSE UNIFIED 6-COLUMN KPI STRIP */}
      {renderKpiGrid(false)}

      {/* 3. ROW A: VOLUME BARS | PERIOD-AWARE CONSISTENCY HEATMAP */}
      <div
        data-tour-anchor="progress-consistency-and-scatter"
        className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch"
      >
        {/* Volume / Load Bar Chart */}
        {renderVolumeChart(false)}

        {/* Period-Aware Consistency Heatmap (Adapts cleanly across Week | Month | Year | All Time) */}
        {renderConsistencyHeatmap()}
      </div>

      {/* 4. ROW B: INTERACTIVE SCATTER | REPEATED SEGMENTS + PR LADDER */}
      <div className="pt-4 border-t border-black/[0.05] dark:border-white/[0.06] grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div
          data-testid="progress-scatter-chart"
          className="lg:col-span-7 lg:pr-4 lg:border-r lg:border-black/[0.05] dark:lg:border-white/[0.06] space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className="mr-pill-group">
                {(
                  [
                    { id: 'PACE_DISTANCE', label: sport === 'Cycling' ? 'Speed vs Dist' : 'Pace vs Dist' },
                    { id: 'EF_TIME', label: 'EF Trend' },
                    { id: 'LOAD_HR', label: 'Load & HR' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={scatterMode === m.id}
                    onClick={() => {
                      setScatterMode(m.id);
                      setScatterZoom(null);
                    }}
                    className="mr-pill-btn min-h-[44px] sm:min-h-[30px] px-3"
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              {scatterMode === 'PACE_DISTANCE' && sport === 'ALL' && (
                <span className="text-xs text-ap-muted dark:text-ap-muted-dark">
                  (Run)
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold">
              <button
                type="button"
                data-testid="progress-series-all"
                aria-pressed={showAllHistoryDots}
                onClick={() => setShowAllHistoryDots((v) => !v)}
                className={`min-h-[44px] sm:min-h-[28px] px-3 py-1 rounded-full inline-flex items-center gap-1.5 cursor-pointer transition-opacity ${
                  showAllHistoryDots
                    ? 'bg-[var(--mr-wb-inset)] text-ap-ink dark:text-ap-chalk'
                    : 'opacity-45 text-ap-muted'
                }`}
              >
                <span className="w-2 h-2 rounded-full bg-[#57544D] dark:bg-[#A39E93]" />
                <span>Archive</span>
              </button>
              <button
                type="button"
                data-testid="progress-series-recent90"
                aria-pressed={showRecent90Dots}
                onClick={() => setShowRecent90Dots((v) => !v)}
                className={`min-h-[44px] sm:min-h-[28px] px-3 py-1 rounded-full inline-flex items-center gap-1.5 cursor-pointer transition-opacity ${
                  showRecent90Dots
                    ? 'bg-[var(--mr-wb-inset)] text-ap-ink dark:text-ap-chalk'
                    : 'opacity-45 text-ap-muted'
                }`}
              >
                <span className="w-2 h-2 rounded-full bg-[#B83A24]" />
                <span>90d</span>
              </button>
              {scatterMode !== 'LOAD_HR' && (
                <button
                  type="button"
                  data-testid="progress-series-baseline"
                  aria-pressed={showBaselineCurve}
                  onClick={() => setShowBaselineCurve((v) => !v)}
                  className={`min-h-[44px] sm:min-h-[28px] px-3 py-1 rounded-full inline-flex items-center gap-1.5 cursor-pointer transition-opacity ${
                    showBaselineCurve
                      ? 'bg-[var(--mr-wb-inset)] text-ap-ink dark:text-ap-chalk'
                      : 'opacity-45 text-ap-muted'
                  }`}
                >
                  <span className="w-2.5 h-1 rounded-full bg-[#1E4D36] dark:bg-[#34D399]" />
                  <span>{scatterMode === 'EF_TIME' ? 'OLS Trend' : 'Race Curve'}</span>
                </button>
              )}
              {scatterZoom && (
                <button
                  type="button"
                  onClick={() => setScatterZoom(null)}
                  className="mr-action-quiet !min-h-[44px] sm:!min-h-[28px] !px-2.5 text-xs ap-text-brand"
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between text-xs tabular-nums text-ap-muted dark:text-ap-muted-dark">
            {hoveredScatterPt ? (
              <span className="text-ap-ink dark:text-ap-chalk font-semibold truncate">
                {hoveredScatterPt.date} · {hoveredScatterPt.name} ·{' '}
                {scatterMode === 'EF_TIME'
                  ? `EF ${hoveredScatterPt.efficiencyFactor?.toFixed(2) ?? '—'}${
                      hoveredFullAct?.aerobicDecouplingPct != null
                        ? ` · Drift ${hoveredFullAct.aerobicDecouplingPct.toFixed(1)}%`
                        : ''
                    } · ${hoveredScatterPt.avgHr || '—'} bpm`
                  : scatterMode === 'LOAD_HR'
                    ? `${hoveredScatterPt.trainingLoad} TSS · ${hoveredScatterPt.avgHr || '—'} bpm · ${formatDistance(hoveredScatterPt.distanceMeters, distanceUnit, 1)}`
                    : `${formatDistance(hoveredScatterPt.distanceMeters, distanceUnit, 1)} · ${
                        sport === 'Cycling'
                          ? formatCyclingSpeed(hoveredScatterPt.paceSecsPerKm, distanceUnit)
                          : formatPace(hoveredScatterPt.paceSecsPerKm, distanceUnit)
                      } · ${hoveredScatterPt.trainingLoad} TSS`}
              </span>
            ) : (
              <span>
                Drag to zoom · Click any point to inspect or compare
                {scatterMode !== 'LOAD_HR' ? ' · Amber ring = Drift >5%' : ''}
              </span>
            )}
          </div>

          <svg
            viewBox={`0 0 ${scW} ${scH}`}
            className="w-full h-[170px] block select-none touch-none cursor-crosshair"
            aria-label="Performance scatter chart"
            onPointerDown={handleScatterPointerDown}
            onPointerMove={handleScatterPointerMove}
            onPointerUp={finishScatterPointer}
            onPointerCancel={handleScatterPointerCancel}
            onPointerLeave={() => {
              if (!dragOriginRef.current) setHoveredDotId(null);
            }}
          >
            {[0, 0.5, 1].map((f) => {
              const y = scPadT + f * scPlotH;
              const yLabel =
                scatterMode === 'PACE_DISTANCE'
                  ? sport === 'Cycling'
                    ? formatCyclingSpeed(
                        Math.round(
                          scatterLayout.minPace + f * (scatterLayout.maxPace - scatterLayout.minPace)
                        ),
                        distanceUnit,
                        false
                      )
                    : formatPace(
                        Math.round(
                          scatterLayout.minPace + f * (scatterLayout.maxPace - scatterLayout.minPace)
                        ),
                        distanceUnit
                      ).replace(/\/(mi|km)/, '')
                  : scatterMode === 'EF_TIME'
                    ? (scatterLayout.maxEf - f * (scatterLayout.maxEf - scatterLayout.minEf)).toFixed(2)
                    : `${Math.round(
                        scatterLayout.maxLoad - f * (scatterLayout.maxLoad - scatterLayout.minLoad)
                      )}`;
              return (
                <g key={f}>
                  <line
                    x1={scPadL}
                    y1={y}
                    x2={scW - scPadR}
                    y2={y}
                    stroke="currentColor"
                    strokeOpacity="0.12"
                    strokeDasharray="3 3"
                  />
                  <text
                    x={scPadL - 5}
                    y={y + 4}
                    textAnchor="end"
                    fontSize="11"
                    className="fill-ap-muted dark:fill-ap-muted-dark font-mono tabular-nums"
                  >
                    {yLabel}
                  </text>
                </g>
              );
            })}

            {/* Anchored Riegel Curve (Pace vs Dist) */}
            {showBaselineCurve &&
              scatterMode === 'PACE_DISTANCE' &&
              scatterLayout.riegelAnchor && (
                <path
                  d={(() => {
                    const anchor = scatterLayout.riegelAnchor!;
                    const pts: string[] = [];
                    for (let i = 0; i <= 12; i++) {
                      const frac = i / 12;
                      const distM =
                        scatterLayout.minDist + frac * (scatterLayout.maxDist - scatterLayout.minDist);
                      const predPace =
                        anchor.paceSecsKm *
                        Math.pow(Math.max(1000, distM) / anchor.distMeters, 0.06);
                      const x = scPadL + frac * scPlotW;
                      const yFrac =
                        (predPace - scatterLayout.minPace) /
                        (scatterLayout.maxPace - scatterLayout.minPace);
                      const y = scPadT + Math.max(0, Math.min(1, yFrac)) * scPlotH;
                      pts.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`);
                    }
                    return pts.join(' ');
                  })()}
                  fill="none"
                  className="stroke-[#1E4D36] dark:stroke-[#86EFAC]"
                  strokeWidth="2"
                  strokeDasharray="5 4"
                />
              )}

            {/* OLS Linear Trendline (EF Trend) */}
            {showBaselineCurve &&
              scatterMode === 'EF_TIME' &&
              scatterLayout.efOlsLine &&
              (() => {
                const { slopePer30d, intercept, startMs } = scatterLayout.efOlsLine!;
                const ef0 =
                  intercept +
                  slopePer30d * ((scatterLayout.minTimeMs - startMs) / (86_400_000 * 30));
                const ef1 =
                  intercept +
                  slopePer30d * ((scatterLayout.maxTimeMs - startMs) / (86_400_000 * 30));
                const y0Frac = Math.max(
                  0,
                  Math.min(1, 1 - (ef0 - scatterLayout.minEf) / (scatterLayout.maxEf - scatterLayout.minEf))
                );
                const y1Frac = Math.max(
                  0,
                  Math.min(1, 1 - (ef1 - scatterLayout.minEf) / (scatterLayout.maxEf - scatterLayout.minEf))
                );
                return (
                  <line
                    x1={scPadL}
                    y1={scPadT + y0Frac * scPlotH}
                    x2={scW - scPadR}
                    y2={scPadT + y1Frac * scPlotH}
                    className="stroke-[#1E4D36] dark:stroke-[#86EFAC]"
                    strokeWidth="2"
                    strokeDasharray="5 4"
                  />
                );
              })()}

            {scatterDragBox && (
              <rect
                x={scPadL + scatterDragBox.x0 * scPlotW}
                y={scPadT + scatterDragBox.y0 * scPlotH}
                width={(scatterDragBox.x1 - scatterDragBox.x0) * scPlotW}
                height={(scatterDragBox.y1 - scatterDragBox.y0) * scPlotH}
                fill="#B83A24"
                fillOpacity="0.14"
                stroke="#B83A24"
                strokeWidth="1"
              />
            )}

            {scatterLayout.points.map((pt, idx) => {
              const ptMs = Date.parse(pt.date);
              const xFrac =
                scatterMode === 'PACE_DISTANCE'
                  ? (pt.distanceMeters - scatterLayout.minDist) /
                    (scatterLayout.maxDist - scatterLayout.minDist)
                  : scatterMode === 'EF_TIME'
                    ? (ptMs - scatterLayout.minTimeMs) /
                      (scatterLayout.maxTimeMs - scatterLayout.minTimeMs)
                    : (pt.avgHr - scatterLayout.minHr) /
                      (scatterLayout.maxHr - scatterLayout.minHr);

              const yFrac =
                scatterMode === 'PACE_DISTANCE'
                  ? (pt.paceSecsPerKm - scatterLayout.minPace) /
                    (scatterLayout.maxPace - scatterLayout.minPace)
                  : scatterMode === 'EF_TIME'
                    ? 1 -
                      ((pt.efficiencyFactor || 1.4) - scatterLayout.minEf) /
                        (scatterLayout.maxEf - scatterLayout.minEf)
                    : 1 -
                      (pt.trainingLoad - scatterLayout.minLoad) /
                        (scatterLayout.maxLoad - scatterLayout.minLoad);

              if (xFrac < -0.02 || xFrac > 1.02 || yFrac < -0.02 || yFrac > 1.02) return null;
              const x = scPadL + Math.max(0, Math.min(1, xFrac)) * scPlotW;
              const y = scPadT + Math.max(0, Math.min(1, yFrac)) * scPlotH;
              const isSelected = selectedActivityId === pt.activityId;
              const fullAct = activityById.get(pt.activityId);
              const highDrift = (fullAct?.aerobicDecouplingPct ?? 0) > 5;

              return (
                <g key={pt.activityId} data-scatter-dot="true">
                  {(pt.isLatest || isSelected) && (
                    <circle
                      cx={x}
                      cy={y}
                      r={isSelected ? 8.5 : 7.8}
                      fill="none"
                      stroke="#B83A24"
                      strokeWidth={1.3}
                      strokeOpacity={0.55}
                      className="pointer-events-none"
                    />
                  )}
                  <circle
                    cx={x}
                    cy={y}
                    r="12"
                    fill="transparent"
                    data-testid={`progress-scatter-dot-${idx}`}
                    tabIndex={0}
                    role="button"
                    aria-label={`${pt.name} (${pt.date}) · ${formatDistance(pt.distanceMeters, distanceUnit, 1)}`}
                    className="cursor-pointer focus:outline-none"
                    onMouseEnter={() => setHoveredDotId(pt.activityId)}
                    onClick={() => {
                      if (didScatterDragRef.current) return;
                      setSelectedActivityId(isSelected ? null : pt.activityId);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedActivityId(isSelected ? null : pt.activityId);
                      }
                    }}
                  >
                    <title>{`${pt.name} (${pt.date}) · ${formatDistance(pt.distanceMeters, distanceUnit, 1)} · ${formatPace(pt.paceSecsPerKm, distanceUnit)} · ${pt.trainingLoad} TSS`}</title>
                  </circle>
                  <circle
                    cx={x}
                    cy={y}
                    r={isSelected ? 5.8 : pt.isLatest ? 5.2 : pt.isRecent90d ? 4 : 3.2}
                    fill={
                      pt.isLatest || pt.isRecent90d
                        ? '#B83A24'
                        : '#6B675E'
                    }
                    stroke={
                      highDrift
                        ? '#D97706'
                        : isSelected || pt.isLatest
                          ? '#FFFFFF'
                          : 'none'
                    }
                    strokeWidth={highDrift || isSelected || pt.isLatest ? 1.6 : 0}
                    className="pointer-events-none"
                  />
                </g>
              );
            })}

            <text
              x={scPadL}
              y={scH - 6}
              fontSize="11"
              className="fill-ap-muted dark:fill-ap-muted-dark font-mono tabular-nums"
            >
              {scatterMode === 'PACE_DISTANCE'
                ? formatDistance(scatterLayout.minDist, distanceUnit, 1)
                : scatterMode === 'EF_TIME'
                  ? new Date(scatterLayout.minTimeMs).toISOString().slice(0, 10)
                  : `${Math.round(scatterLayout.minHr)} bpm`}
            </text>
            <text
              x={scW - scPadR}
              y={scH - 6}
              textAnchor="end"
              fontSize="11"
              className="fill-ap-muted dark:fill-ap-muted-dark font-mono tabular-nums"
            >
              {scatterMode === 'PACE_DISTANCE'
                ? `${formatDistance(scatterLayout.maxDist, distanceUnit, 1)} (faster higher)`
                : scatterMode === 'EF_TIME'
                  ? `${new Date(scatterLayout.maxTimeMs).toISOString().slice(0, 10)} (higher EF = fitter)`
                  : `${Math.round(scatterLayout.maxHr)} bpm`}
            </text>
          </svg>

          {selectedScatterAct && (
            <div
              data-testid="progress-selected-dot-bar"
              className="pt-2 border-t border-[var(--ap-card-border)] flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <div className="min-w-0 font-mono text-[11px] tabular-nums">
                <strong className="font-sans text-ap-ink dark:text-ap-chalk">
                  {selectedScatterAct.name}
                </strong>{' '}
                · {selectedScatterAct.startDateLocal.slice(0, 10)} ·{' '}
                {formatDistance(selectedScatterAct.distanceMeters, distanceUnit, 1)} ·{' '}
                {Math.round(selectedScatterAct.trainingLoad)} TSS
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  data-testid="progress-open-selected-run-btn"
                  onClick={() => handleOpenById(selectedScatterAct.id)}
                  className="ap-btn-secondary !min-h-[44px] sm:!min-h-[30px] !px-3 !py-0.5 text-xs font-semibold cursor-pointer"
                >
                  Open Review
                </button>
                <button
                  type="button"
                  data-testid="progress-compare-selected-run-btn"
                  onClick={() => handleCompareById(selectedScatterAct.id)}
                  className="ap-btn-primary !min-h-[44px] sm:!min-h-[30px] !px-3 !py-0.5 text-xs font-semibold cursor-pointer"
                >
                  Compare vs Latest
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right Stack: Repeated Segments + PR Ladder (Hairline Divided) */}
        <div className="lg:col-span-5 pt-3 lg:pt-0 lg:pl-4 divide-y divide-[var(--ap-card-border)] min-w-0">
          <div
            data-testid="progress-repeated-segments"
            className="pb-3 space-y-2"
          >
            <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[var(--ap-card-border)]">
              <div className="text-xs font-extrabold text-ap-ink dark:text-ap-chalk">
                Repeated Segments ({repeatedSegments.length})
              </div>
              <span className="text-[11px] font-mono text-ap-muted dark:text-ap-muted-dark">
                Click for progression
              </span>
            </div>
            {repeatedSegments.length === 0 ? (
              <div className="text-xs text-ap-muted dark:text-ap-muted-dark py-1">
                Matched segments populate automatically from synced outdoor GPS routes.
              </div>
            ) : (
              <div className="divide-y divide-[var(--ap-card-border)]">
                {repeatedSegments.map((seg) => {
                  const sortedChrono = [...seg.efforts].sort((a, b) =>
                    a.startDateLocal.localeCompare(b.startDateLocal)
                  );
                  const latestEff = sortedChrono[sortedChrono.length - 1];
                  const isOpen = expandedSegmentId === seg.segmentId;
                  return (
                    <div key={seg.segmentId} className="py-1.5 first:pt-0 last:pb-0 space-y-1.5">
                      <button
                        type="button"
                        onClick={() => setExpandedSegmentId(isOpen ? null : seg.segmentId)}
                        className="w-full min-h-[44px] sm:min-h-[30px] text-left flex items-center justify-between gap-2 text-xs cursor-pointer rounded-xl px-1.5 hover:bg-black/[0.03] dark:hover:bg-white/[0.04] transition-colors"
                      >
                        <span className="font-bold text-ap-ink dark:text-ap-chalk truncate">
                          {seg.name}
                        </span>
                        <span className="font-mono tabular-nums text-[11px] shrink-0 text-ap-muted dark:text-ap-muted-dark">
                          PR <strong className="ap-ink-emerald">{formatStopwatch(seg.prElapsedTimeSecs)}</strong> ·{' '}
                          {seg.efforts.length}×
                        </span>
                      </button>

                      {isOpen && (
                        <div className="pt-1.5 border-t border-[var(--ap-card-border)] space-y-2 text-[11px] font-mono">
                          {/* Embedded Scrollable Segment Time Progression SVG */}
                          {sortedChrono.length >= 2 && (() => {
                            const times = sortedChrono.map((e) => e.elapsedTimeSecs);
                            const minT = Math.min(...times) - 2;
                            const maxT = Math.max(...times) + 2;
                            const span = Math.max(1, maxT - minT);
                            const W = Math.max(260, sortedChrono.length * 40);
                            const H = 62;
                            const pX = 12;
                            const pT = 8;
                            const pB = 18;
                            const plotH = H - pT - pB;
                            return (
                              <div className="mr-scroll-track overflow-x-auto rounded-xl bg-[var(--mr-wb-inset)]/40 p-1.5">
                                <svg
                                  width={W}
                                  height={H}
                                  viewBox={`0 0 ${W} ${H}`}
                                  className="block"
                                  aria-label={`${seg.name} progression`}
                                >
                                  <path
                                    d={sortedChrono
                                      .map((e, i) => {
                                        const x =
                                          sortedChrono.length === 1
                                            ? W / 2
                                            : pX +
                                              (i / Math.max(1, sortedChrono.length - 1)) *
                                                (W - pX * 2);
                                        const y = pT + ((e.elapsedTimeSecs - minT) / span) * plotH;
                                        return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
                                      })
                                      .join(' ')}
                                    fill="none"
                                    className="stroke-[#1E4D36] dark:stroke-[#86EFAC]"
                                    strokeWidth="1.7"
                                  />
                                  {sortedChrono.map((e, i) => {
                                    const x =
                                      sortedChrono.length === 1
                                        ? W / 2
                                        : pX +
                                          (i / Math.max(1, sortedChrono.length - 1)) * (W - pX * 2);
                                    const y = pT + ((e.elapsedTimeSecs - minT) / span) * plotH;
                                    const isPr = e.elapsedTimeSecs === seg.prElapsedTimeSecs;
                                    const isPicked = selectedSegmentEffortActId === e.activityId;
                                    return (
                                      <g key={e.effortId}>
                                        <circle
                                          cx={x}
                                          cy={y}
                                          r="12"
                                          fill="transparent"
                                          className="cursor-pointer"
                                          onClick={() => setSelectedSegmentEffortActId(e.activityId)}
                                        />
                                        <circle
                                          cx={x}
                                          cy={y}
                                          r={isPicked || isPr ? 4.8 : 3.4}
                                          fill={isPicked ? '#B83A24' : isPr ? '#1E4D36' : '#57544D'}
                                          stroke="#FFFFFF"
                                          strokeWidth="1.4"
                                          className="pointer-events-none"
                                        />
                                        <text
                                          x={x}
                                          y={H - 4}
                                          fontSize="10"
                                          textAnchor="middle"
                                          className="fill-ap-muted dark:fill-ap-muted-dark font-mono tabular-nums pointer-events-none"
                                        >
                                          {e.date.slice(5)}
                                        </text>
                                      </g>
                                    );
                                  })}
                                </svg>
                              </div>
                            );
                          })()}

                          <div className="flex flex-wrap gap-1.5">
                            {sortedChrono.slice(-8).map((eff) => (
                              <button
                                key={eff.effortId}
                                type="button"
                                onClick={() => setSelectedSegmentEffortActId(eff.activityId)}
                                className={`min-h-[44px] sm:min-h-[26px] px-2.5 rounded-full transition-colors cursor-pointer ${
                                  selectedSegmentEffortActId === eff.activityId
                                    ? 'bg-[var(--ap-school-accent)] text-[var(--ap-school-accent-ink)] font-semibold'
                                    : eff.elapsedTimeSecs === seg.prElapsedTimeSecs
                                      ? 'bg-[#1E4D36]/10 dark:bg-[#34D399]/15 ap-ink-emerald font-bold hover:bg-[#1E4D36]/15'
                                      : 'bg-[var(--mr-wb-inset)]/70 text-ap-ink dark:text-ap-chalk hover:bg-[var(--mr-wb-inset)]'
                                }`}
                              >
                                {eff.date.slice(5)} · {formatStopwatch(eff.elapsedTimeSecs)}
                              </button>
                            ))}
                          </div>
                          {(selectedSegmentEffortActId || latestEff?.activityId) && (
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  handleOpenById(selectedSegmentEffortActId || latestEff.activityId)
                                }
                                className="ap-btn-secondary !min-h-[44px] sm:!min-h-[28px] !px-2.5 !py-0.5 text-xs font-semibold cursor-pointer"
                              >
                                Open Run
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleCompareById(
                                    selectedSegmentEffortActId || latestEff.activityId
                                  )
                                }
                                className="ap-btn-primary !min-h-[44px] sm:!min-h-[28px] !px-2.5 !py-0.5 text-xs font-semibold cursor-pointer"
                              >
                                Compare
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Clickable Personal Records Ladder */}
          {renderPrLadder()}
        </div>
      </div>
    </section>
  );
};
