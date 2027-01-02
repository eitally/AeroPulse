import React, { Suspense, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useModalDialog } from '../hooks/useModalDialog';
import {
  ArrowLeft,
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  Columns2,
  ExternalLink,
  MapPin,
  MessageSquare,
  Plus,
  RotateCcw,
  Search,
  Send,
  SlidersHorizontal,
  Sparkles,
  ThumbsUp,
  Timer,
  Trophy,
  Upload,
  Cpu,
  X,
  ZoomIn,
  ZoomOut,
} from "./icons/PhosphorIcons";
import {
  ActivityInterval,
  AthleteProfile,
  DistanceUnit,
  EnvironmentFilter,
  PlannedWorkoutEvent,
  SportCategory,
  UnifiedActivity,
  WorkoutQuickLog,
} from '../types';
import {
  formatDistance,
  formatDuration,
  formatMultiSportPace,
  formatPace,
  formatStopwatch,
} from '../utils/formatters';
import {
  buildRepeatedSegmentsFromActivities,
  SegmentEffortOverTimeChart,
} from './SegmentEffortOverTimeChart';
import { ChartInfoTooltip } from './ChartInfoTooltip';
import { useIsMobileViewport } from '../hooks/useIsMobileViewport';

import { lazyWithRetry } from '../utils/lazyWithRetry';
import { formatRaceTimingBadgeLabel, isHandTimedRaceData } from '../utils/raceTimingBadge';
import { WorkspaceErrorBoundary } from './WorkspaceErrorBoundary';

import { ActivitiesRoutesFeedPanel } from './activities/ActivitiesRoutesFeedPanel';
import { ActivitiesComparePanel } from './activities/ActivitiesComparePanel';
import { ActivityInspectorModal } from './activities/ActivityInspectorModal';
import { type SegmentHistorySummary } from './activities/activitySeriesUtils';
import { InteractiveRouteMap, TelemetryStudioWorkbench } from './activities/activityLazyViews';
import { useOptionalSessionAuth } from '../contexts/SessionAuthContext';
import { useOptionalTelemetryWorkspace } from '../contexts/TelemetryWorkspaceContext';
import { useOptionalTeamCoach } from '../contexts/TeamCoachContext';
import {
  buildSample1HzGpxString,
  parseWorkoutFileInWorker,
  upsampleAndAnalyzeActivityInWorker,
  ComputedStreamAnalytics,
} from '../workers/activityWorkerClient';
import { useLiveActivityStream, useLiveWorkoutStoreStats } from '../db/workoutStore';
import {
  importWorkoutFilesOrArchive,
  type ArchiveImportProgress,
} from '../utils/archiveImporter';
import { generatePostWorkoutDebrief } from '../physiology/workoutDebrief';
import { autoDetectUnstructuredIntervals } from '../physiology/scholasticEngine';
import { buildCompleteAthleteProfile } from '../utils/telemetryStorage';
import { QuickRunLoggerCard } from './QuickRunLoggerCard';
import {
  evaluateActivityExecution,
  isSteadySessionForWholeDrift,
} from '../physiology/workoutExecutionEngine';
import { PageGuideTrigger } from './ui/PageGuideTrigger';
import { MobileBottomSheet } from './MobileBottomSheet';

interface ActivitiesViewProps {
  activities: UnifiedActivity[];
  plannedEvents?: PlannedWorkoutEvent[];
  selectedSport: SportCategory | 'ALL';
  onSelectSport: (sport: SportCategory | 'ALL') => void;
  envFilter: EnvironmentFilter;
  onSelectEnvFilter: (env: EnvironmentFilter) => void;
  distanceUnit: DistanceUnit;
  selectedActivity: UnifiedActivity | null;
  onSelectActivity: (activity: UnifiedActivity | null) => void;
  onLoadActivityStreams?: (activity: UnifiedActivity) => Promise<void>;
  onScanMoreSegments?: () => Promise<void>;
  isScanningSegments?: boolean;
  onHydrateMoreRoutes?: () => Promise<void>;
  isHydratingRoutes?: boolean;
  onToggleKudos?: (activity: UnifiedActivity) => Promise<void>;
  onAddComment?: (activity: UnifiedActivity, commentText: string) => Promise<void>;
  onOpenOfficialRaceModal?: () => void;
  onImportParsedActivity?: (activity: UnifiedActivity) => void;
  onImportParsedActivities?: (activities: UnifiedActivity[]) => void;
  onOpenTracksideStopwatch?: () => void;
  athleteWeightKg?: number;
  athleteProfile?: AthleteProfile;
  inspectorOnly?: boolean;
  onOpenCompareView?: () => void;
}


const ActivitiesViewInner: React.FC<ActivitiesViewProps> = ({
  activities,
  plannedEvents = [],
  selectedSport,
  onSelectSport,
  envFilter,
  onSelectEnvFilter,
  distanceUnit,
  selectedActivity,
  onSelectActivity,
  onLoadActivityStreams,
  onScanMoreSegments,
  isScanningSegments = false,
  onHydrateMoreRoutes,
  isHydratingRoutes = false,
  onToggleKudos,
  onAddComment,
  onOpenOfficialRaceModal,
  onImportParsedActivity,
  onImportParsedActivities,
  onOpenTracksideStopwatch,
  athleteWeightKg = 72.5,
  athleteProfile,
  inspectorOnly = false,
  onOpenCompareView,
}) => {
  const isMobile = useIsMobileViewport(768);
  const authCtx = useOptionalSessionAuth();
  const wsCtx = useOptionalTelemetryWorkspace();
  const teamCtx = useOptionalTeamCoach();

  const [searchQuery, setSearchQuery] = useState('');
  const [yearFilter, setYearFilter] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<'DATE_DESC' | 'DATE_ASC' | 'DIST_DESC' | 'LOAD_DESC'>('DATE_DESC');
  const [mobileFilterSheetOpen, setMobileFilterSheetOpen] = useState<boolean>(false);
  const [mobileActionsSheetOpen, setMobileActionsSheetOpen] = useState<boolean>(false);
  const [minDistFilter, setMinDistFilter] = useState<string>('');
  const [maxPaceMinsFilter, setMaxPaceMinsFilter] = useState<string>('');
  const [minSpeedFilter, setMinSpeedFilter] = useState<string>('');
  const [minMaxHrFilter, setMinMaxHrFilter] = useState<string>('');
  const [minLoadFilter, setMinLoadFilter] = useState<string>('');
  const [rpeStatusFilter, setRpeStatusFilter] = useState<'ALL' | 'LOGGED' | 'UNLOGGED'>('ALL');
  const [gearFilter, setGearFilter] = useState<string>('ALL');
  const [showMetricFilters, setShowMetricFilters] = useState<boolean>(false);
  const [visibleLimit, setVisibleLimit] = useState<number>(60);
  const [archiveImportProgress, setArchiveImportProgress] =
    useState<ArchiveImportProgress | null>(null);
  const [archiveImportBanner, setArchiveImportBanner] = useState<string | null>(null);
  const [explorerSelectedSegmentId, setExplorerSelectedSegmentId] = useState<string | null>(null);
  const [activeWorkspace, setActiveWorkspace] = useState<
    'STUDIO' | 'LOG' | 'MAP_KUDOS' | 'SEGMENTS' | 'COMPARE'
  >(() =>
    !inspectorOnly && (Boolean(selectedActivity?.id) || (typeof window !== 'undefined' && window.innerWidth >= 1024))
      ? 'STUDIO'
      : 'LOG'
  );
  const [studioSelectedActivityId, setStudioSelectedActivityId] = useState<string | null>(
    () => selectedActivity?.id || null
  );
  useEffect(() => {
    if (selectedActivity?.id) {
      setStudioSelectedActivityId(selectedActivity.id);
      if (!inspectorOnly) {
        setActiveWorkspace('STUDIO');
      }
    }
  }, [selectedActivity?.id, inspectorOnly]);
  const [compareIdA, setCompareIdA] = useState<string | null>(null);
  const [compareIdB, setCompareIdB] = useState<string | null>(null);
  const [selectedMatchedClusterKey, setSelectedMatchedClusterKey] = useState<string | null>(null);

  const plannedByDate = useMemo(() => {
    const map = new Map<string, PlannedWorkoutEvent[]>();
    for (const ev of plannedEvents) {
      if (!ev?.date) continue;
      const list = map.get(ev.date);
      if (list) list.push(ev);
      else map.set(ev.date, [ev]);
    }
    return map;
  }, [plannedEvents]);

  // Web Worker & Dexie Live Stream State
  const [isWorkerProcessing, setIsWorkerProcessing] = useState<boolean>(false);
  const [workerAnalytics, setWorkerAnalytics] = useState<ComputedStreamAnalytics | null>(null);
  const liveDexieStream = useLiveActivityStream(selectedActivity?.id || null);
  const dexieStats = useLiveWorkoutStoreStats();
  const importMenuDetailsRef = useRef<HTMLDetailsElement | null>(null);

  const activeSelectedStream = liveDexieStream?.streams || selectedActivity?.streams;



  const handleTriggerWorker1HzUpsample = useCallback(() => {
    if (!selectedActivity) return;
    setIsWorkerProcessing(true);
    upsampleAndAnalyzeActivityInWorker({
      ...selectedActivity,
      streams: activeSelectedStream,
    })
      .then(({ analytics }) => setWorkerAnalytics(analytics))
      .catch(() => undefined)
      .finally(() => setIsWorkerProcessing(false));
  }, [selectedActivity, activeSelectedStream]);

  useEffect(() => {
    const handlePointerDown = (e: MouseEvent) => {
      if (
        importMenuDetailsRef.current?.hasAttribute('open') &&
        !importMenuDetailsRef.current.contains(e.target as Node)
      ) {
        importMenuDetailsRef.current.removeAttribute('open');
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && importMenuDetailsRef.current?.hasAttribute('open')) {
        importMenuDetailsRef.current.removeAttribute('open');
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  // Automatically compute or upsample 1Hz stream analytics in Web Worker when selectedActivity changes
  useEffect(() => {
    if (!selectedActivity) {
      setWorkerAnalytics(null);
      return;
    }
    let cancelled = false;
    setIsWorkerProcessing(true);
    upsampleAndAnalyzeActivityInWorker(selectedActivity)
      .then(({ analytics }) => {
        if (!cancelled) {
          setWorkerAnalytics(analytics);
          setIsWorkerProcessing(false);
        }
      })
      .catch(() => {
        if (!cancelled) setIsWorkerProcessing(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedActivity?.id]);

  const handleWorkoutFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files ? Array.from(e.target.files) : [];
    if (fileList.length === 0) return;

    const isBulkOrArchive =
      fileList.length > 1 || fileList.some((f) => /\.(zip|gz)$/i.test(f.name));

    setIsWorkerProcessing(true);
    setArchiveImportBanner(null);

    try {
      if (!isBulkOrArchive) {
        const parsed = await parseWorkoutFileInWorker(fileList[0]);
        if (onImportParsedActivities) {
          onImportParsedActivities([parsed.activity]);
        } else if (onImportParsedActivity) {
          onImportParsedActivity(parsed.activity);
        }
        onSelectActivity(parsed.activity);
        setWorkerAnalytics(parsed.analytics);
      } else {
        const result = await importWorkoutFilesOrArchive({
          files: fileList,
          existingActivities: activities,
          onProgress: (prog) => setArchiveImportProgress({ ...prog }),
        });
        if (result.importedActivities.length > 0) {
          if (onImportParsedActivities) {
            onImportParsedActivities(result.importedActivities);
          } else if (onImportParsedActivity) {
            for (const act of result.importedActivities) {
              onImportParsedActivity(act);
            }
          }
          onSelectActivity(result.importedActivities[0]);
        }
        setArchiveImportBanner(
          `Imported ${result.importedActivities.length} workout${
            result.importedActivities.length === 1 ? '' : 's'
          } from ${result.totalDiscovered} archive file${
            result.totalDiscovered === 1 ? '' : 's'
          }${
            result.skippedFiles.length > 0
              ? ` (${result.skippedFiles.length} duplicate/unsupported skipped)`
              : ''
          }.`
        );
      }
    } catch (err) {
      console.error('Worker file/archive parse error:', err);
      setArchiveImportBanner('Archive import encountered an unexpected format error.');
    } finally {
      setArchiveImportProgress(null);
      setIsWorkerProcessing(false);
      e.target.value = '';
    }
  };

  const handleSimulate1HzGpxInWorker = async () => {
    setIsWorkerProcessing(true);
    try {
      const gpxStr = buildSample1HzGpxString(
        'Hawk Hill & Coastal Headlands Threshold Repeat (1Hz GPX)',
        1200,
        305
      );
      const parsed = await parseWorkoutFileInWorker(
        gpxStr,
        'MeetReady-1Hz-Threshold-Telemetry.gpx'
      );
      if (onImportParsedActivity) {
        onImportParsedActivity(parsed.activity);
      }
      onSelectActivity(parsed.activity);
      setWorkerAnalytics(parsed.analytics);
    } catch (err) {
      console.error('Worker 1Hz GPX simulation failed:', err);
    } finally {
      setIsWorkerProcessing(false);
    }
  };

  const availableYears = useMemo(() => {
    const yrs = new Set<string>();
    for (const a of activities) {
      const y = a.startDateLocal.slice(0, 4);
      if (/^\d{4}$/.test(y)) yrs.add(y);
    }
    return Array.from(yrs).sort((a, b) => b.localeCompare(a));
  }, [activities]);

  // Live counts by environment modality for the selected sport/year/search
  const modalityCounts = useMemo(() => {
    let all = 0;
    let outdoor = 0;
    let indoor = 0;
    for (const act of activities) {
      if (selectedSport !== 'ALL' && act.sportCategory !== selectedSport) continue;
      if (yearFilter !== 'ALL' && !act.startDateLocal.startsWith(yearFilter)) continue;
      if (
        searchQuery.trim() &&
        !act.name.toLowerCase().includes(searchQuery.toLowerCase()) &&
        !act.subType.toLowerCase().includes(searchQuery.toLowerCase()) &&
        !(act.gearName || '').toLowerCase().includes(searchQuery.toLowerCase()) &&
        !(act.deviceName || '').toLowerCase().includes(searchQuery.toLowerCase())
      ) {
        continue;
      }
      all++;
      if (act.environment === 'INDOOR') indoor++;
      else outdoor++;
    }
    return { all, outdoor, indoor };
  }, [activities, selectedSport, yearFilter, searchQuery]);

  const hasActiveMetricFilters = Boolean(
    minDistFilter.trim() ||
      maxPaceMinsFilter.trim() ||
      minSpeedFilter.trim() ||
      minMaxHrFilter.trim() ||
      minLoadFilter.trim() ||
      rpeStatusFilter !== 'ALL' ||
      gearFilter !== 'ALL'
  );

  const filteredActivities = useMemo(() => {
    const unitMeters = distanceUnit === 'mi' ? 1609.344 : 1000;
    const minDistVal = Number(minDistFilter);
    const minSpeedVal = Number(minSpeedFilter);
    const minMaxHrVal = Number(minMaxHrFilter);
    const minLoadVal = Number(minLoadFilter);
    // Parse "6:30" or "6.5" into seconds per selected unit
    let maxPaceSecsPerUnit: number | null = null;
    if (maxPaceMinsFilter.trim()) {
      const colonMatch = maxPaceMinsFilter.trim().match(/^(\d+):(\d{1,2})$/);
      if (colonMatch) {
        maxPaceSecsPerUnit = Number(colonMatch[1]) * 60 + Number(colonMatch[2]);
      } else {
        const numVal = Number(maxPaceMinsFilter.trim());
        if (Number.isFinite(numVal) && numVal > 0) maxPaceSecsPerUnit = numVal * 60;
      }
    }

    const filtered = activities.filter((act) => {
      if (selectedSport !== 'ALL' && act.sportCategory !== selectedSport) return false;
      if (envFilter !== 'COMBINED' && act.environment !== envFilter) return false;
      if (yearFilter !== 'ALL' && !act.startDateLocal.startsWith(yearFilter)) return false;
      if (
        searchQuery.trim() &&
        !act.name.toLowerCase().includes(searchQuery.toLowerCase()) &&
        !act.subType.toLowerCase().includes(searchQuery.toLowerCase()) &&
        !(act.quickLog?.notes || '').toLowerCase().includes(searchQuery.toLowerCase()) &&
        !(act.gearName || '').toLowerCase().includes(searchQuery.toLowerCase()) &&
        !(act.deviceName || '').toLowerCase().includes(searchQuery.toLowerCase())
      ) {
        return false;
      }
      if (minDistFilter.trim() && Number.isFinite(minDistVal) && minDistVal > 0) {
        if ((act.distanceMeters || 0) / unitMeters < minDistVal) return false;
      }
      if (maxPaceSecsPerUnit !== null) {
        const pacePerKm =
          act.avgPaceSecsPerKm ||
          (act.distanceMeters > 100 && act.movingTimeSecs > 0
            ? act.movingTimeSecs / (act.distanceMeters / 1000)
            : 0);
        const pacePerUnit = distanceUnit === 'mi' ? pacePerKm * 1.609344 : pacePerKm;
        if (!pacePerUnit || pacePerUnit > maxPaceSecsPerUnit) return false;
      }
      if (minSpeedFilter.trim() && Number.isFinite(minSpeedVal) && minSpeedVal > 0) {
        const hours = (act.movingTimeSecs || 0) / 3600;
        const spd = hours > 0 ? (act.distanceMeters || 0) / unitMeters / hours : 0;
        if (spd < minSpeedVal) return false;
      }
      if (minMaxHrFilter.trim() && Number.isFinite(minMaxHrVal) && minMaxHrVal > 0) {
        const peakHr = act.maxHr || act.avgHr || 0;
        if (peakHr < minMaxHrVal) return false;
      }
      if (minLoadFilter.trim() && Number.isFinite(minLoadVal) && minLoadVal > 0) {
        if ((act.trainingLoad || 0) < minLoadVal) return false;
      }
      if (rpeStatusFilter === 'LOGGED' && !act.quickLog?.rpe && !act.quickLog?.notes) return false;
      if (rpeStatusFilter === 'UNLOGGED' && (act.quickLog?.rpe || act.quickLog?.notes)) return false;
      if (gearFilter !== 'ALL') {
        const gId = act.quickLog?.gearId || act.gearId || '';
        const gName = act.quickLog?.gearName || act.gearName || '';
        if (gId !== gearFilter && gName !== gearFilter) return false;
      }
      return true;
    });

    if (sortBy === 'DATE_ASC') {
      return [...filtered].sort((a, b) => a.startDateLocal.localeCompare(b.startDateLocal));
    }
    if (sortBy === 'DIST_DESC') {
      return [...filtered].sort((a, b) => (b.distanceMeters || 0) - (a.distanceMeters || 0));
    }
    if (sortBy === 'LOAD_DESC') {
      return [...filtered].sort((a, b) => (b.trainingLoad || 0) - (a.trainingLoad || 0));
    }
    return filtered;
  }, [
    activities,
    selectedSport,
    envFilter,
    yearFilter,
    searchQuery,
    distanceUnit,
    minDistFilter,
    maxPaceMinsFilter,
    minSpeedFilter,
    minMaxHrFilter,
    minLoadFilter,
    rpeStatusFilter,
    gearFilter,
    sortBy,
  ]);

  const activeMobileFilterCount =
    (selectedSport !== 'ALL' ? 1 : 0) +
    (envFilter !== 'COMBINED' ? 1 : 0) +
    (yearFilter !== 'ALL' ? 1 : 0) +
    (searchQuery.trim() ? 1 : 0) +
    (hasActiveMetricFilters ? 1 : 0) +
    (sortBy !== 'DATE_DESC' ? 1 : 0);

  const resetAllFilters = () => {
    onSelectSport('ALL');
    onSelectEnvFilter('COMBINED');
    setYearFilter('ALL');
    setSearchQuery('');
    setMinDistFilter('');
    setMaxPaceMinsFilter('');
    setMinSpeedFilter('');
    setMinMaxHrFilter('');
    setMinLoadFilter('');
    setRpeStatusFilter('ALL');
    setGearFilter('ALL');
    setSortBy('DATE_DESC');
    setVisibleLimit(60);
  };

  // Resolve Workout A & Workout B from activities list (so updated streams automatically propagate)
  const compareActivityA = useMemo(
    () => activities.find((a) => a.id === compareIdA) || null,
    [activities, compareIdA]
  );
  const compareActivityB = useMemo(
    () => activities.find((a) => a.id === compareIdB) || null,
    [activities, compareIdB]
  );

  // When entering Split-View Comparator Mode with empty slots, pre-populate Workout A and a matched repeat Workout B
  const handleActivateSplitCompare = () => {
    setActiveWorkspace('COMPARE');
    const sourcePool = filteredActivities.length >= 2 ? filteredActivities : activities;
    if (!compareIdA && sourcePool.length > 0) {
      const first = sourcePool[0];
      setCompareIdA(first.id);
      if (onLoadActivityStreams) onLoadActivityStreams(first);
      if (!compareIdB && sourcePool.length > 1) {
        const matchedRepeat =
          sourcePool.find(
            (cand) =>
              cand.id !== first.id &&
              cand.sportCategory === first.sportCategory &&
              cand.environment === first.environment &&
              (first.distanceMeters > 1000
                ? Math.abs(cand.distanceMeters - first.distanceMeters) / first.distanceMeters <=
                  0.25
                : Math.abs(cand.movingTimeSecs - first.movingTimeSecs) /
                    Math.max(60, first.movingTimeSecs) <=
                  0.3)
          ) || sourcePool.find((cand) => cand.id !== first.id);
        if (matchedRepeat) {
          setCompareIdB(matchedRepeat.id);
          if (onLoadActivityStreams) onLoadActivityStreams(matchedRepeat);
        }
      }
    }
  };

  // Automatically load streams whenever Workout A or Workout B changes in Split-View Comparator
  useEffect(() => {
    if (activeWorkspace === 'COMPARE' && compareActivityA && onLoadActivityStreams) {
      onLoadActivityStreams(compareActivityA);
    }
  }, [activeWorkspace, compareActivityA, onLoadActivityStreams]);

  useEffect(() => {
    if (activeWorkspace === 'COMPARE' && compareActivityB && onLoadActivityStreams) {
      onLoadActivityStreams(compareActivityB);
    }
  }, [activeWorkspace, compareActivityB, onLoadActivityStreams]);

  const handleAssignToCompareSlot = (act: UnifiedActivity, slot?: 'A' | 'B') => {
    if (onLoadActivityStreams) {
      onLoadActivityStreams(act);
    }
    if (slot === 'A') {
      setCompareIdA(act.id);
      setActiveWorkspace('COMPARE');
      if (inspectorOnly) onOpenCompareView?.();
      return;
    }
    if (slot === 'B') {
      setCompareIdB(act.id);
      setActiveWorkspace('COMPARE');
      if (inspectorOnly) onOpenCompareView?.();
      return;
    }
    if (!compareIdA || compareIdA === act.id) {
      setCompareIdA(act.id);
    } else if (!compareIdB || compareIdB === act.id) {
      setCompareIdB(act.id);
    } else {
      setCompareIdB(act.id);
    }
    setActiveWorkspace('COMPARE');
    if (inspectorOnly) onOpenCompareView?.();
  };

  const handleAutoMatchRepeatForA = () => {
    if (!compareActivityA) return;
    const targetDist = compareActivityA.distanceMeters;
    const targetDur = compareActivityA.movingTimeSecs;
    const match = activities.find((a) => {
      if (a.id === compareActivityA.id) return false;
      if (a.sportCategory !== compareActivityA.sportCategory) return false;
      if (targetDist > 1000) {
        return Math.abs(a.distanceMeters - targetDist) / targetDist <= 0.2;
      }
      return Math.abs(a.movingTimeSecs - targetDur) / Math.max(60, targetDur) <= 0.25;
    });
    if (match) {
      setCompareIdB(match.id);
      if (onLoadActivityStreams) onLoadActivityStreams(match);
    }
  };

  // Aggregate summary of currently filtered workouts
  const summaryStats = useMemo(() => {
    const totalLoad = filteredActivities.reduce((acc, a) => acc + a.trainingLoad, 0);
    const totalDistanceMeters = filteredActivities.reduce((acc, a) => acc + a.distanceMeters, 0);
    const totalDurationSecs = filteredActivities.reduce((acc, a) => acc + a.movingTimeSecs, 0);
    const totalElevation = filteredActivities.reduce((acc, a) => acc + a.elevationGainMeters, 0);
    const withEf = filteredActivities.filter((a) => a.efficiencyFactor > 0);
    const avgEf =
      withEf.length > 0
        ? (withEf.reduce((acc, a) => acc + a.efficiencyFactor, 0) / withEf.length).toFixed(2)
        : '—';
    return { totalLoad, totalDistanceMeters, totalDurationSecs, totalElevation, avgEf };
  }, [filteredActivities]);

  // Automatically find Similar Historical Workouts (Repeats) for the selected activity
  const similarHistoricalWorkouts = useMemo(() => {
    if (!selectedActivity) return [];
    const targetDist = selectedActivity.distanceMeters;
    const targetDur = selectedActivity.movingTimeSecs;
    return activities
      .filter((a) => {
        if (a.id === selectedActivity.id) return false;
        if (a.sportCategory !== selectedActivity.sportCategory) return false;
        if (a.environment !== selectedActivity.environment) return false;
        if (targetDist > 1000) {
          return Math.abs(a.distanceMeters - targetDist) / targetDist <= 0.15;
        }
        return Math.abs(a.movingTimeSecs - targetDur) / Math.max(60, targetDur) <= 0.2;
      })
      .slice(0, 8);
  }, [selectedActivity, activities]);

  // Index all Strava Segment Efforts across the athlete's archive by segmentId
  const segmentHistoryBySegmentId = useMemo(() => {
    const map = new Map<
      string,
      {
        segmentId: string;
        name: string;
        sportCategory: SportCategory;
        distanceMeters: number;
        averageGradePct: number;
        prElapsedTimeSecs: number;
        efforts: {
          effortId: string;
          activityId: string;
          activityName: string;
          date: string;
          startDateLocal: string;
          elapsedTimeSecs: number;
          avgWatts?: number;
          avgPaceSecsPerKm?: number;
          avgHr?: number;
          prRank: 1 | 2 | 3 | null;
        }[];
      }
    >();

    for (const act of activities) {
      if (!Array.isArray(act.segmentEfforts) || act.segmentEfforts.length === 0) continue;
      for (const eff of act.segmentEfforts) {
        if (!eff || !(eff.elapsedTimeSecs > 0)) continue;
        const sid = String(eff.segmentId || eff.name);
        const existing = map.get(sid);
        const entry = {
          effortId: eff.id,
          activityId: act.id,
          activityName: act.name,
          date: (eff.startDateLocal || act.startDateLocal).slice(0, 10),
          startDateLocal: eff.startDateLocal || act.startDateLocal,
          elapsedTimeSecs: eff.elapsedTimeSecs,
          avgWatts: eff.avgWatts,
          avgPaceSecsPerKm:
            eff.avgPaceSecsPerKm ||
            (act.sportCategory === 'Running' && eff.distanceMeters > 0
              ? Math.round(eff.elapsedTimeSecs / (eff.distanceMeters / 1000))
              : undefined),
          avgHr: eff.avgHr || (act.avgHr > 0 ? act.avgHr : undefined),
          prRank: eff.prRank,
        };
        if (!existing) {
          map.set(sid, {
            segmentId: sid,
            name: eff.name,
            sportCategory: act.sportCategory,
            distanceMeters: eff.distanceMeters,
            averageGradePct: eff.averageGradePct,
            prElapsedTimeSecs: eff.elapsedTimeSecs,
            efforts: [entry],
          });
        } else {
          existing.efforts.push(entry);
          if (eff.elapsedTimeSecs < existing.prElapsedTimeSecs) {
            existing.prElapsedTimeSecs = eff.elapsedTimeSecs;
          }
          if (eff.averageGradePct && !existing.averageGradePct) {
            existing.averageGradePct = eff.averageGradePct;
          }
        }
      }
    }

    for (const seg of map.values()) {
      // Rank fastest 3 efforts
      const bySpeed = [...seg.efforts].sort((a, b) => a.elapsedTimeSecs - b.elapsedTimeSecs);
      bySpeed.forEach((e, idx) => {
        e.prRank = idx === 0 ? 1 : idx === 1 ? 2 : idx === 2 ? 3 : null;
      });
      // Sort chronologically by date ascending for time-series progression chart
      seg.efforts.sort(
        (a, b) => new Date(a.startDateLocal).getTime() - new Date(b.startDateLocal).getTime()
      );
    }

    return map;
  }, [activities]);

  const repeatedSegmentsList = useMemo(
    () => buildRepeatedSegmentsFromActivities(activities),
    [activities]
  );


  const studioActiveActivity = useMemo(() => {
    if (studioSelectedActivityId) {
      const match = activities.find((a) => a.id === studioSelectedActivityId);
      if (match) return match;
    }
    return filteredActivities[0] || activities[0] || null;
  }, [studioSelectedActivityId, activities, filteredActivities]);

  const isStudioMode = !inspectorOnly && activeWorkspace === 'STUDIO';

  if (inspectorOnly && !selectedActivity) {
    return null;
  }

  return (
    <div className={inspectorOnly ? undefined : 'space-y-4'}>
      {!inspectorOnly && (
        <>
          {/* Mobile (<768px): Single-line <=48px header toolbar (Title + Filter + Actions) */}
          <div
            data-testid="mobile-activities-header"
            className="md:hidden h-12 flex items-center justify-between gap-2 px-1"
          >
            {activeWorkspace === 'LOG' ? (
              <div className="flex items-baseline gap-2 min-w-0">
                <h1 className="font-sans font-bold tracking-[-0.025em] text-xl leading-none text-ap-ink dark:text-ap-chalk truncate">
                  Runs
                </h1>
                <span className="text-xs font-mono font-medium tabular-nums text-ap-muted dark:text-ap-muted-dark shrink-0">
                  {filteredActivities.length.toLocaleString()}
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  data-testid="mobile-activities-back-btn"
                  onClick={() => setActiveWorkspace('LOG')}
                  className="min-h-[44px] px-3 rounded-full bg-[var(--mr-wb-inset)] text-xs font-semibold text-ap-ink dark:text-ap-chalk inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Runs</span>
                </button>
                <span className="text-sm font-semibold text-ap-ink dark:text-ap-chalk truncate">
                  {activeWorkspace === 'STUDIO'
                    ? 'Session Detail'
                    : activeWorkspace === 'COMPARE'
                      ? 'Compare'
                      : activeWorkspace === 'MAP_KUDOS'
                        ? 'Routes'
                        : 'Segments'}
                </span>
              </div>
            )}

            {activeWorkspace === 'LOG' && (
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                data-testid="mobile-activities-filter-btn"
                onClick={() => setMobileFilterSheetOpen(true)}
                aria-label="Filter and search runs"
                className={`min-h-[44px] min-w-[44px] px-3 rounded-full inline-flex items-center justify-center gap-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                  activeMobileFilterCount > 0
                    ? 'bg-[var(--ap-school-accent,#B83A24)]/12 ap-text-brand'
                    : 'bg-[var(--mr-wb-inset)] text-ap-ink dark:text-ap-chalk'
                }`}
              >
                <SlidersHorizontal className="w-4 h-4 shrink-0" />
                <span>Filter</span>
                {activeMobileFilterCount > 0 && (
                  <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--ap-school-accent,#B83A24)] text-[var(--ap-school-accent-ink,#FFFFFF)] font-mono text-xs font-bold leading-none">
                    {activeMobileFilterCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                data-testid="mobile-activities-actions-btn"
                onClick={() => setMobileActionsSheetOpen(true)}
                aria-label="Actions and views"
                className="ap-btn-primary !min-h-[44px] !min-w-[44px] !px-3 !py-1.5 text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4 shrink-0" weight="bold" />
                <span>Actions</span>
              </button>
            </div>
            )}
          </div>

          {/* Desktop (md+): Full Activities header & view switcher preserved */}
          <div className="hidden md:flex px-1 pt-1 flex-wrap items-center justify-between gap-3">
            <div className="flex items-baseline gap-2.5">
              <h1 className="font-sans font-bold tracking-[-0.025em] text-2xl sm:text-[28px] leading-none text-ap-ink dark:text-ap-chalk">
                Activities
              </h1>
              <span className="text-xs font-medium tabular-nums text-ap-muted dark:text-ap-muted-dark">
                {filteredActivities.length.toLocaleString()} workouts
              </span>
            </div>

            <div
              data-tour-anchor="activities-view-switcher"
              className="flex flex-wrap items-center gap-2"
            >
              <div
                role="tablist"
                aria-label="Activities views"
                className="mr-pill-group"
              >
                <button
                  type="button"
                  role="tab"
                  data-testid="activities-mode-studio"
                  aria-selected={activeWorkspace === 'STUDIO'}
                  onClick={() => setActiveWorkspace('STUDIO')}
                  className="mr-pill-btn min-h-[44px] sm:min-h-[32px]"
                >
                  Session Detail
                </button>
                <button
                  type="button"
                  role="tab"
                  data-testid="activities-mode-log"
                  aria-selected={activeWorkspace === 'LOG'}
                  onClick={() => setActiveWorkspace('LOG')}
                  className="mr-pill-btn min-h-[44px] sm:min-h-[32px]"
                >
                  All Workouts ({filteredActivities.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  data-testid="activities-mode-compare"
                  aria-selected={activeWorkspace === 'COMPARE'}
                  onClick={handleActivateSplitCompare}
                  className="mr-pill-btn min-h-[44px] sm:min-h-[32px]"
                >
                  Compare
                </button>
              </div>

              {onOpenOfficialRaceModal && (
                <button
                  type="button"
                  onClick={onOpenOfficialRaceModal}
                  className="min-h-[44px] sm:min-h-[32px] px-3.5 rounded-full bg-[var(--mr-wb-inset)] hover:opacity-90 text-xs font-semibold text-ap-ink dark:text-ap-chalk cursor-pointer transition-opacity"
                >
                  Log Race
                </button>
              )}

              <PageGuideTrigger pageId="activities" />
            </div>
          </div>
        </>
      )}

      {!inspectorOnly && isStudioMode && (
        <>
          <Suspense
            fallback={
              <div className="mr-open-surface p-8 text-center text-xs text-ap-muted animate-pulse">
                Loading workout analysis…
              </div>
            }
          >
            <TelemetryStudioWorkbench
              activities={filteredActivities.length > 0 ? filteredActivities : activities}
              plannedEvents={plannedEvents}
              selectedActivity={studioActiveActivity}
              onSelectActivity={(act) => {
                setStudioSelectedActivityId(act?.id || null);
              }}
              athleteProfile={athleteProfile}
              distanceUnit={distanceUnit}
              plainLanguageMode={Boolean(authCtx?.plainLanguageMode)}
              onTogglePlainLanguage={authCtx?.onTogglePlainLanguage}
              sessionCheckIns={wsCtx?.effectiveSessionCheckIns || []}
              onRecordSessionCheckIn={wsCtx?.onRecordSessionCheckIn}
              onLoadActivityStreams={onLoadActivityStreams}
              onOpenCompare={handleActivateSplitCompare}
              onOpenTracksideStopwatch={onOpenTracksideStopwatch}
              onOpenTodayPlanEditor={() => wsCtx?.handleOpenTodayTab?.()}
              onAddCoachComment={onAddComment}
              isCoachMode={Boolean(
                teamCtx?.activeTeam &&
                  (teamCtx.activeTeam.myRole === 'HEAD_COACH' ||
                    teamCtx.activeTeam.myRole === 'ASSISTANT_COACH' ||
                    teamCtx.activeTeam.myRole === 'ORG_ADMIN' ||
                    teamCtx.activeTeam.myRole === 'ATHLETIC_TRAINER')
              )}
              isNonOwnerView={Boolean(teamCtx?.activeViewedAthleteId && teamCtx.activeViewedAthleteId !== 'SELF')}
              isMinorSafeguarded={Boolean(
                teamCtx?.activeTeam?.brand?.defaultSafeSportShield ||
                  teamCtx?.activeTeam?.brand?.orgType === 'HIGH_SCHOOL'
              )}
              safeSportHideWeight={Boolean(
                teamCtx?.activeTeam?.brand?.defaultSafeSportShield ||
                  teamCtx?.activeTeam?.brand?.orgType === 'HIGH_SCHOOL'
              )}
              activeTeam={teamCtx?.activeTeam || null}
              combinedRoster={teamCtx?.combinedRoster || []}
              activeViewedAthleteId={teamCtx?.activeViewedAthleteId || 'SELF'}
              onSelectAthleteViewport={teamCtx?.onSelectAthleteViewportFromWorkspace}
              latestCtl={wsCtx?.latestCtl ?? null}
              latestHrvMs={wsCtx?.effectiveWellnessDays?.[wsCtx.effectiveWellnessDays.length - 1]?.hrvRMSSD ?? null}
              gearItems={wsCtx?.effectiveGearItems || []}
              onUpdateActivityGear={(activityId, gearId) => {
                if (!wsCtx?.handleUpdateActivityQuickLog) return;
                const act = activities.find((a) => a.id === activityId);
                const gear = (wsCtx?.effectiveGearItems || []).find((g) => g.id === gearId);
                wsCtx.handleUpdateActivityQuickLog(
                  activityId,
                  {
                    rpe: act?.quickLog?.rpe ?? 5,
                    feelRating: act?.quickLog?.feelRating ?? 'NORMAL',
                    ...(act?.quickLog || {}),
                    gearId: gearId || undefined,
                    gearName: gear?.name || undefined,
                    loggedAt: act?.quickLog?.loggedAt || new Date().toISOString(),
                  },
                  { syncGear: true }
                );
              }}
            />
          </Suspense>
        </>
      )}

      {!inspectorOnly && !isStudioMode && (
        <>
      {/* Mobile-only archive import progress/banner when active */}
      {archiveImportProgress && (
        <div className="md:hidden rounded-2xl bg-[var(--mr-wb-inset)] px-4 py-3 space-y-2 text-xs font-mono">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[#1D4ED8] dark:text-[#60A5FA] font-semibold">
            <span className="truncate">
              Extracting ({archiveImportProgress.processed}/{archiveImportProgress.total}):{' '}
              {archiveImportProgress.currentFileName}
            </span>
            <span>{archiveImportProgress.importedCount} imported</span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-emerald-950/15 dark:bg-emerald-400/20 overflow-hidden">
            <div
              className="h-full bg-[#B83A24] dark:bg-ap-volt transition-all duration-150"
              style={{
                width: `${Math.min(
                  100,
                  Math.round(
                    (archiveImportProgress.processed / Math.max(1, archiveImportProgress.total)) *
                      100
                  )
                )}%`,
              }}
            />
          </div>
        </div>
      )}
      {!archiveImportProgress && archiveImportBanner && (
        <div className="md:hidden rounded-2xl ap-status-prime px-4 py-2.5 flex items-center justify-between gap-3 text-xs font-medium">
          <span>{archiveImportBanner}</span>
          <button
            type="button"
            onClick={() => setArchiveImportBanner(null)}
            className="mr-action-quiet !min-h-[44px] !px-2.5 !text-xs font-mono"
          >
            Dismiss ×
          </button>
        </div>
      )}

      {/* Desktop (md+): Filter & Summary KPI Strip */}
      {!isMobile && (
      <section className="hidden md:block relative z-20 mr-open-surface p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <h2 className="font-sans font-semibold tracking-[-0.015em] text-[15px] text-ap-ink dark:text-ap-chalk">
              Filter &amp; Search Archive
            </h2>
            <ChartInfoTooltip
              title="Activity Log, Modality Separation & Aerobic Durability"
              subtitle="Exercise Physiology & Performance Coaching Context"
              whatItMeasures="Aggregates all outdoor GPS and indoor virtual/smart-trainer workouts with Normalized Power (NP), Efficiency Factor (EF = NP/HR), and Aerobic Decoupling (Pa:Hr cardiac drift)."
              benchmarks="Indoor smart-trainer/virtual cycling typically yields 3–7% lower 20m power than outdoor riding due to fixed flywheel inertia and higher thermal strain; decoupling <3.5% indicates strong aerobic durability."
              liveStatus={{
                label: `${modalityCounts.indoor.toLocaleString()} Virtual/Trainer · ${modalityCounts.outdoor.toLocaleString()} Outdoor · Avg EF ${summaryStats.avgEf}`,
                state: 'optimal',
                interpretation: `Both outdoor GPS and indoor virtual/smart-trainer sessions are indexed. Filter by Outdoor vs. Virtual/Trainer below to compare modality-specific output and cardiac drift.`,
              }}
              coachingAction="Compare Virtual/Trainer vs. Outdoor sessions separately when setting interval power targets, and check Pa:Hr decoupling on endurance rides >90m before progressing threshold volume."
            />
          </div>

          {/* Unified Sport Filter, Modality Filter (Outdoor vs Virtual/Trainer), Year Selector & Search Input */}
          <div className="flex flex-wrap items-center gap-2 w-full xl:w-auto min-w-0">
            <select
              value={selectedSport}
              aria-label="Filter workouts by sport"
              onChange={(e) => {
                onSelectSport(e.target.value as SportCategory | 'ALL');
                setVisibleLimit(60);
              }}
              className="mr-input !w-auto min-h-[44px] sm:min-h-[36px] !px-3 !py-1 !text-xs font-semibold cursor-pointer"
            >
              <option value="ALL">All Sports</option>
              <option value="Cycling">Cycling</option>
              <option value="Running">Running</option>
              <option value="Swimming">Swimming</option>
              <option value="Strength">Strength</option>
              <option value="Multisport">Cross-Train / Hike / Row</option>
            </select>

            <select
              value={envFilter}
              aria-label="Filter workouts by environment"
              onChange={(e) => {
                onSelectEnvFilter(e.target.value as EnvironmentFilter);
                setVisibleLimit(60);
              }}
              className="mr-input !w-auto min-h-[44px] sm:min-h-[36px] !px-3 !py-1 !text-xs font-semibold cursor-pointer"
            >
              <option value="COMBINED">All Env ({modalityCounts.all})</option>
              <option value="OUTDOOR">Outdoor ({modalityCounts.outdoor})</option>
              <option value="INDOOR">Indoor / Virtual ({modalityCounts.indoor})</option>
            </select>

            <select
              value={yearFilter}
              aria-label="Filter workouts by year"
              onChange={(e) => {
                setYearFilter(e.target.value);
                setVisibleLimit(60);
              }}
              className="mr-input !w-auto min-h-[44px] sm:min-h-[36px] !px-3 !py-1 !text-xs font-mono cursor-pointer"
            >
              <option value="ALL">All Years ({activities.length})</option>
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>

            <div className="relative flex-1 sm:flex-initial w-full sm:w-56 min-w-[180px]">
              <Search className="w-3.5 h-3.5 text-ap-muted dark:text-ap-muted-dark absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                aria-label="Search workouts or routes"
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search workouts, routes..."
                className="mr-input w-full min-h-[44px] sm:min-h-[36px] !pl-8 !pr-3 !py-1 !text-xs"
              />
            </div>

            <button
              type="button"
              data-testid="archive-toggle-metric-filters"
              aria-expanded={showMetricFilters || hasActiveMetricFilters}
              onClick={() => setShowMetricFilters((prev) => !prev)}
              className={`${
                showMetricFilters || hasActiveMetricFilters ? 'ap-btn-primary' : 'ap-btn-secondary'
              } !min-h-[44px] sm:!min-h-[36px] !px-3.5 !py-1 !text-xs font-semibold`}
            >
              {hasActiveMetricFilters ? 'Filters •' : 'More Filters'}
            </button>

            {onOpenTracksideStopwatch && (
              <button
                type="button"
                data-testid="log-open-stopwatch-btn"
                onClick={onOpenTracksideStopwatch}
                className="ap-btn-secondary !min-h-[44px] sm:!min-h-[36px] inline-flex items-center gap-1.5 !px-3.5 !py-1.5 !text-xs font-semibold whitespace-nowrap"
                title="Open 0.01s Trackside Split Stopwatch"
              >
                <Timer className="w-3.5 h-3.5 ap-text-brand" />
                <span>Time Session</span>
              </button>
            )}

            {onImportParsedActivity && athleteProfile && (
              <QuickRunLoggerCard
                compact
                distanceUnit={distanceUnit}
                athleteProfile={athleteProfile}
                onSaveRun={onImportParsedActivity}
              />
            )}

            {/* Consolidated + Import & Actions Dropdown Menu */}
            <div className="relative">
              <details ref={importMenuDetailsRef} className="group">
                <summary className="list-none cursor-pointer ap-btn-secondary !min-h-[44px] sm:!min-h-[36px] inline-flex items-center gap-1.5 !px-3.5 !py-1.5 !text-xs font-bold whitespace-nowrap select-none">
                  <Upload className="w-3.5 h-3.5 text-ap-clay dark:text-ap-volt" />
                  <span>{isWorkerProcessing ? 'Parsing...' : 'Import ▾'}</span>
                </summary>
                <div className="absolute right-0 mt-2 w-[min(16rem,calc(100vw-2rem))] rounded-2xl bg-[var(--mr-wb-surface)] border border-[var(--mr-wb-hairline-strong)] shadow-2xl p-2 z-40 space-y-1 text-xs">
                  <div className="px-2.5 py-1 text-xs font-mono uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
                    Import &amp; Telemetry Actions
                  </div>

                  <label className="w-full min-h-[44px] sm:min-h-0 flex items-center gap-2.5 px-3 py-2 rounded-full hover:bg-[var(--mr-wb-inset)] text-ap-ink dark:text-ap-chalk font-medium cursor-pointer transition-colors">
                    <Upload className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0" />
                    <div className="flex-1">
                      <div className="font-semibold">
                        Import .FIT / .GPX / .TCX or Bulk .ZIP Archive
                      </div>
                      <div className="text-xs text-ap-muted dark:text-ap-muted-dark">
                        Multi-file, Garmin/Strava .ZIP, and .FIT.GZ supported
                      </div>
                    </div>
                    <input
                      type="file"
                      multiple
                      accept=".fit,.fit.gz,.gpx,.gpx.gz,.tcx,.tcx.gz,.zip,.json"
                      onChange={(e) => {
                        importMenuDetailsRef.current?.removeAttribute('open');
                        handleWorkoutFileUpload(e);
                      }}
                      className="hidden"
                    />
                  </label>

                  {onOpenOfficialRaceModal && (
                    <button
                      type="button"
                      onClick={() => {
                        importMenuDetailsRef.current?.removeAttribute('open');
                        onOpenOfficialRaceModal();
                      }}
                      className="w-full min-h-[44px] sm:min-h-0 flex items-center gap-2.5 px-3 py-2 rounded-full hover:bg-[var(--mr-wb-inset)] text-left text-ap-ink dark:text-ap-chalk font-medium transition-colors cursor-pointer"
                    >
                      <Trophy className="w-4 h-4 text-amber-500 shrink-0" />
                      <div>
                        <div className="font-semibold">Log Official Race Result</div>
                        <div className="text-xs text-ap-muted dark:text-ap-muted-dark">Track, XC, or road chip times</div>
                      </div>
                    </button>
                  )}

                  {onScanMoreSegments && (
                    <button
                      type="button"
                      onClick={() => {
                        importMenuDetailsRef.current?.removeAttribute('open');
                        onScanMoreSegments();
                      }}
                      disabled={isScanningSegments}
                      className="w-full min-h-[44px] sm:min-h-0 flex items-center gap-2.5 px-3 py-2 rounded-full hover:bg-[var(--mr-wb-inset)] text-left text-ap-ink dark:text-ap-chalk font-medium transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      <Sparkles className="w-4 h-4 text-[#1E4D36] dark:text-[#34D399] shrink-0" />
                      <div>
                        <div className="font-semibold">
                          {isScanningSegments ? 'Scanning Segments...' : 'Scan Route Segments'}
                        </div>
                        <div className="text-xs text-ap-muted dark:text-ap-muted-dark">Index PRs &amp; repeated climbs</div>
                      </div>
                    </button>
                  )}

                  {onHydrateMoreRoutes && (
                    <button
                      type="button"
                      onClick={() => {
                        importMenuDetailsRef.current?.removeAttribute('open');
                        onHydrateMoreRoutes();
                      }}
                      disabled={isHydratingRoutes}
                      className="w-full min-h-[44px] sm:min-h-0 flex items-center gap-2.5 px-3 py-2 rounded-full hover:bg-[var(--mr-wb-inset)] text-left text-ap-ink dark:text-ap-chalk font-medium transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      <MapPin className="w-4 h-4 text-[#B83A24] shrink-0" />
                      <div>
                        <div className="font-semibold">
                          {isHydratingRoutes ? 'Hydrating GPS...' : 'Hydrate Missing GPS Routes'}
                        </div>
                        <div className="text-xs text-ap-muted dark:text-ap-muted-dark">Backfill outdoor route polylines</div>
                      </div>
                    </button>
                  )}

                  <div className="border-t border-[var(--mr-wb-hairline)] pt-1 mt-1">
                    <button
                      type="button"
                      onClick={() => {
                        importMenuDetailsRef.current?.removeAttribute('open');
                        handleSimulate1HzGpxInWorker();
                      }}
                      disabled={isWorkerProcessing}
                      className="w-full min-h-[44px] sm:min-h-0 flex items-center gap-2.5 px-3 py-1.5 rounded-full hover:bg-[var(--mr-wb-inset)] text-left text-ap-muted dark:text-ap-muted-dark font-medium transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      <Cpu className="w-3.5 h-3.5 text-[#1E4D36] dark:text-[#34D399] shrink-0" />
                      <span className="text-xs">Load Sample 1Hz Workout</span>
                    </button>
                  </div>
                </div>
              </details>
            </div>
          </div>
        </div>

        {/* Live Bulk .ZIP / .FIT.GZ Archive Import Progress & Result Banner */}
        {archiveImportProgress && (
          <div className="rounded-2xl bg-[var(--mr-wb-inset)] px-4 py-3 space-y-2 text-xs font-mono">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[#1D4ED8] dark:text-[#60A5FA] font-semibold">
              <span>
                Extracting &amp; parsing archive ({archiveImportProgress.processed} /{' '}
                {archiveImportProgress.total}): {archiveImportProgress.currentFileName}
              </span>
              <span>
                {archiveImportProgress.importedCount} imported ·{' '}
                {archiveImportProgress.skippedCount} skipped
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-emerald-950/15 dark:bg-emerald-400/20 overflow-hidden">
              <div
                className="h-full bg-[#B83A24] dark:bg-ap-volt transition-all duration-150"
                style={{
                  width: `${Math.min(
                    100,
                    Math.round(
                      (archiveImportProgress.processed / Math.max(1, archiveImportProgress.total)) *
                        100
                    )
                  )}%`,
                }}
              />
            </div>
          </div>
        )}
        {!archiveImportProgress && archiveImportBanner && (
          <div className="rounded-2xl ap-status-prime px-4 py-2.5 flex items-center justify-between gap-3 text-xs font-medium">
            <span>{archiveImportBanner}</span>
            <button
              type="button"
              onClick={() => setArchiveImportBanner(null)}
              className="mr-action-quiet !min-h-[44px] sm:!min-h-[28px] !px-2.5 !text-xs font-mono"
            >
              Dismiss ×
            </button>
          </div>
        )}

        {/* Collapsible Metric Range Filters (Distance, Pace, Speed, Max HR, Load, RPE, Gear) */}
        {(showMetricFilters || hasActiveMetricFilters) && (
        <div
          data-testid="archive-metric-filters"
          className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--mr-wb-hairline)] text-xs font-mono"
        >
          <label className="inline-flex items-center gap-1.5 text-ap-muted dark:text-ap-muted-dark">
            <span>Dist ≥</span>
            <input
              type="number"
              min="0"
              step="0.5"
              data-testid="archive-filter-min-dist"
              value={minDistFilter}
              onChange={(e) => setMinDistFilter(e.target.value)}
              placeholder={`0 ${distanceUnit}`}
              className="mr-input !w-16 !px-2 !py-1"
            />
          </label>
          <label className="inline-flex items-center gap-1.5 text-ap-muted dark:text-ap-muted-dark">
            <span>Pace ≤</span>
            <input
              type="text"
              data-testid="archive-filter-max-pace"
              value={maxPaceMinsFilter}
              onChange={(e) => setMaxPaceMinsFilter(e.target.value)}
              placeholder="6:30"
              className="mr-input !w-16 !px-2 !py-1"
            />
          </label>
          <label className="inline-flex items-center gap-1.5 text-ap-muted dark:text-ap-muted-dark">
            <span>Speed ≥</span>
            <input
              type="number"
              min="0"
              step="0.5"
              data-testid="archive-filter-min-speed"
              value={minSpeedFilter}
              onChange={(e) => setMinSpeedFilter(e.target.value)}
              placeholder={distanceUnit === 'mi' ? 'mph' : 'km/h'}
              className="mr-input !w-16 !px-2 !py-1"
            />
          </label>
          <label className="inline-flex items-center gap-1.5 text-ap-muted dark:text-ap-muted-dark">
            <span>Max HR ≥</span>
            <input
              type="number"
              min="0"
              step="5"
              data-testid="archive-filter-min-maxhr"
              value={minMaxHrFilter}
              onChange={(e) => setMinMaxHrFilter(e.target.value)}
              placeholder="bpm"
              className="mr-input !w-16 !px-2 !py-1"
            />
          </label>
          <label className="inline-flex items-center gap-1.5 text-ap-muted dark:text-ap-muted-dark">
            <span>Load ≥</span>
            <input
              type="number"
              min="0"
              step="10"
              data-testid="archive-filter-min-load"
              value={minLoadFilter}
              onChange={(e) => setMinLoadFilter(e.target.value)}
              placeholder="TSS"
              className="mr-input !w-16 !px-2 !py-1"
            />
          </label>
          <select
            aria-label="Filter by check-in status"
            data-testid="archive-filter-rpe"
            value={rpeStatusFilter}
            onChange={(e) => setRpeStatusFilter(e.target.value as 'ALL' | 'LOGGED' | 'UNLOGGED')}
            className="mr-input !w-auto !px-2 !py-1 cursor-pointer"
          >
            <option value="ALL">All RPE</option>
            <option value="LOGGED">Logged RPE/Notes</option>
            <option value="UNLOGGED">Unlogged</option>
          </select>
          {(wsCtx?.effectiveGearItems || []).length > 0 && (
            <select
              aria-label="Filter by gear used"
              data-testid="archive-filter-gear"
              value={gearFilter}
              onChange={(e) => setGearFilter(e.target.value)}
              className="mr-input !w-auto !px-2 !py-1 cursor-pointer max-w-[160px]"
            >
              <option value="ALL">All Gear</option>
              {(wsCtx?.effectiveGearItems || []).map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          )}
          {hasActiveMetricFilters && (
            <button
              type="button"
              onClick={() => {
                setMinDistFilter('');
                setMaxPaceMinsFilter('');
                setMinSpeedFilter('');
                setMinMaxHrFilter('');
                setMinLoadFilter('');
                setRpeStatusFilter('ALL');
                setGearFilter('ALL');
              }}
              className="ml-auto mr-action-quiet !min-h-[44px] sm:!min-h-[28px] !px-2.5 !text-xs font-semibold ap-text-brand"
            >
              Reset filters
            </button>
          )}
          <span className={`${hasActiveMetricFilters ? '' : 'ml-auto'} text-ap-muted dark:text-ap-muted-dark`}>
            Showing {filteredActivities.length} of {activities.length}
          </span>
        </div>
        )}

        {/* Filtered Rollup Strip */}
        <div className="hidden md:grid grid-cols-2 sm:grid-cols-5 gap-3 pt-1 text-xs tabular-nums">
          <div className="rounded-xl bg-[var(--mr-wb-inset)] px-3.5 py-2.5">
            <span className="text-ap-muted dark:text-ap-muted-dark block">Workouts</span>
            <span className="text-lg font-bold text-ap-ink dark:text-ap-chalk">
              {filteredActivities.length.toLocaleString()}
            </span>
          </div>
          <div className="rounded-xl bg-[var(--mr-wb-inset)] px-3.5 py-2.5">
            <span className="text-ap-muted dark:text-ap-muted-dark block">Distance</span>
            <span className="text-lg font-bold text-ap-ink dark:text-ap-chalk">
              {formatDistance(summaryStats.totalDistanceMeters, distanceUnit, 1)}
            </span>
          </div>
          <div className="rounded-xl bg-[var(--mr-wb-inset)] px-3.5 py-2.5">
            <span className="text-ap-muted dark:text-ap-muted-dark block">Duration</span>
            <span className="text-lg font-bold text-ap-ink dark:text-ap-chalk">
              {formatDuration(summaryStats.totalDurationSecs)}
            </span>
          </div>
          <div className="rounded-xl bg-[var(--mr-wb-inset)] px-3.5 py-2.5">
            <span className="text-ap-muted dark:text-ap-muted-dark block">
              <span className="md:hidden">Effort</span>
              <span className="hidden md:inline">Load</span>
            </span>
            <span className="text-lg font-bold text-ap-ink dark:text-ap-chalk">
              <span className="md:hidden">
                {summaryStats.totalLoad >= 400
                  ? 'Big week'
                  : summaryStats.totalLoad >= 180
                    ? 'Steady'
                    : 'Easy'}
              </span>
              <span className="hidden md:inline">{summaryStats.totalLoad.toLocaleString()} TSS</span>
            </span>
          </div>
          <div className="hidden md:block rounded-xl bg-[var(--mr-wb-inset)] px-3.5 py-2.5 col-span-2 sm:col-span-1">
            <span className="text-ap-muted dark:text-ap-muted-dark block">Avg EF</span>
            <span className="text-lg font-bold ap-ink-emerald">
              {summaryStats.avgEf}
            </span>
          </div>
        </div>
      </section>
      )}

      {/* ==========================================================================
          WORKSPACE 2: STRAVA KUDOS FEED & INTERACTIVE GPS ROUTE MAP EXPLORER
         ========================================================================== */}
      {activeWorkspace === 'MAP_KUDOS' && (
        <ActivitiesRoutesFeedPanel
          activities={activities}
          filteredActivities={filteredActivities}
          distanceUnit={distanceUnit}
          isHydratingRoutes={isHydratingRoutes}
          onHydrateMoreRoutes={onHydrateMoreRoutes}
          onSelectActivity={onSelectActivity}
          onToggleKudos={onToggleKudos}
          onAddComment={onAddComment}
        />
      )}

      {/* ==========================================================================
          WORKSPACE 3: SEGMENT 'EFFORT OVER TIME' MULTI-ATTEMPT PROGRESS CHART EXPLORER
         ========================================================================== */}
      {activeWorkspace === 'SEGMENTS' && (
        <SegmentEffortOverTimeChart
          segments={repeatedSegmentsList}
          selectedSegmentId={explorerSelectedSegmentId}
          onSelectSegmentId={setExplorerSelectedSegmentId}
          distanceUnit={distanceUnit}
          athleteWeightKg={athleteWeightKg}
          onSelectActivity={(actId) => {
            const found = activities.find((a) => a.id === actId);
            if (found) onSelectActivity(found);
          }}
          onScanMoreSegments={onScanMoreSegments}
          isScanningSegments={isScanningSegments}
          showSegmentPicker={true}
        />
      )}

      {/* ==========================================================================
          WORKSPACE 4: SPLIT-VIEW SIDE-BY-SIDE WORKOUT COMPARISON WORKSPACE
         ========================================================================== */}
      {activeWorkspace === 'COMPARE' && (
        <ActivitiesComparePanel
          activities={activities}
          filteredActivities={filteredActivities}
          distanceUnit={distanceUnit}
          athleteWeightKg={athleteWeightKg}
          isMobile={isMobile}
          compareIdA={compareIdA}
          compareIdB={compareIdB}
          setCompareIdA={setCompareIdA}
          setCompareIdB={setCompareIdB}
          compareActivityA={compareActivityA}
          compareActivityB={compareActivityB}
          onAssignToCompareSlot={handleAssignToCompareSlot}
          handleAutoMatchRepeatForA={handleAutoMatchRepeatForA}
          onCloseCompare={() => setActiveWorkspace('LOG')}
        />
      )}

      {/* ==========================================================================
          WORKSPACE 1: HIGH-DENSITY ACTIVITY LOG TABLE + MATCHED RUNS & RIDES CLUSTER
         ========================================================================== */}
      {activeWorkspace === 'LOG' && (
        <div className="flex flex-col gap-4">
          {/* Strava-Style "Matched Runs & Rides" Longitudinal Route/Course Progression Panel */}
          {(() => {
            const clusterMap = new Map<
              string,
              {
                key: string;
                title: string;
                sport: SportCategory;
                environment: 'OUTDOOR' | 'INDOOR';
                avgDistMeters: number;
                attempts: UnifiedActivity[];
              }
            >();

            for (const act of filteredActivities) {
              const distBucketKm = Math.max(1, Math.round((act.distanceMeters || 0) / 2500) * 2.5);
              const cleanName = act.name
                .replace(/\b(morning|afternoon|evening|lunch|night)\b/gi, '')
                .replace(/\s+/g, ' ')
                .trim();
              const key = `${act.sportCategory}:${cleanName.toLowerCase()}:${distBucketKm}`;
              const existing = clusterMap.get(key);
              if (existing) {
                existing.attempts.push(act);
              } else {
                clusterMap.set(key, {
                  key,
                  title: cleanName || `${act.sportCategory} Loop`,
                  sport: act.sportCategory,
                  environment: act.environment,
                  avgDistMeters: act.distanceMeters || 0,
                  attempts: [act],
                });
              }
            }

            const clusters = Array.from(clusterMap.values())
              .filter((c) => c.attempts.length >= 2)
              .sort((a, b) => b.attempts.length - a.attempts.length)
              .slice(0, 8);

            if (clusters.length === 0) return null;

            const activeCluster =
              clusters.find((c) => c.key === selectedMatchedClusterKey) || clusters[0];
            const chronologicalAttempts = [...activeCluster.attempts]
              .slice(0, 8)
              .reverse();
            const bestEfAttempt = [...activeCluster.attempts].sort(
              (a, b) => (b.efficiencyFactor || 0) - (a.efficiencyFactor || 0)
            )[0];
            const latestAttempt = activeCluster.attempts[0];

            return (
              <details className="order-2 md:order-1 group rounded-2xl bg-[var(--mr-wb-surface)] mr-mobile-flat-card">
                <summary className="list-none cursor-pointer px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-3 select-none">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#B83A24] dark:text-[#E05238]">
                      <Trophy className="w-3.5 h-3.5" />
                      <span>Matched Runs &amp; Rides</span>
                    </span>
                    <span className="text-xs sm:text-sm font-bold text-ap-ink dark:text-ap-chalk">
                      Repeated Course Efficiency ({clusters.length} Matched Loops)
                    </span>
                  </div>
                  <span className="text-xs font-mono font-semibold text-[#1D4ED8] dark:text-[#60A5FA]">
                    <span className="group-open:hidden">Expand Matched Loops ▾</span>
                    <span className="hidden group-open:inline">Hide Matched Loops ▴</span>
                  </span>
                </summary>
                <div className="px-4 sm:px-5 pb-4 pt-2 border-t border-[var(--mr-wb-hairline)] space-y-3.5">
                <div className="flex flex-wrap items-center justify-end gap-3">
                  {bestEfAttempt &&
                    latestAttempt &&
                    bestEfAttempt.id !== latestAttempt.id && (
                      <button
                        type="button"
                        onClick={() => {
                          setCompareIdA(latestAttempt.id);
                          setCompareIdB(bestEfAttempt.id);
                          setActiveWorkspace('COMPARE');
                        }}
                        className="ap-btn-primary !min-h-[44px] sm:!min-h-[36px] inline-flex items-center gap-1.5 !px-3.5 !py-1 !text-xs font-semibold"
                      >
                        <Columns2 className="w-3.5 h-3.5" />
                        <span>Compare Latest vs. Best Attempt in Split-View</span>
                      </button>
                    )}
                </div>

                {/* Matched Route Selector Pills */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {clusters.map((cl) => {
                    const isAct = cl.key === activeCluster.key;
                    return (
                      <button
                        key={cl.key}
                        type="button"
                        onClick={() => setSelectedMatchedClusterKey(cl.key)}
                        className={`${
                          isAct ? 'ap-btn-primary' : 'ap-btn-secondary'
                        } !min-h-[44px] sm:!min-h-[30px] !px-3 !py-1 !text-xs font-medium inline-flex items-center gap-1.5`}
                      >
                        <span className="truncate max-w-[180px]">{cl.title}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded-full text-xs font-mono ${
                            isAct
                              ? 'bg-white/20 text-white'
                              : 'bg-[var(--mr-wb-surface)] text-ap-muted dark:text-ap-muted-dark'
                          }`}
                        >
                          {cl.attempts.length}x
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Attempt-Over-Attempt Progression Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 text-xs font-mono tabular-nums">
                  {chronologicalAttempts.map((att, idx) => {
                    const isBest = bestEfAttempt?.id === att.id;
                    const outStr =
                      att.sportCategory === 'Running' && att.avgPaceSecsPerKm
                        ? formatPace(att.avgPaceSecsPerKm, distanceUnit)
                        : `${att.normalizedPower || att.avgPower || att.trainingLoad}${
                            att.normalizedPower || att.avgPower ? 'W' : ' TSS'
                          }`;
                    return (
                      <button
                        key={att.id}
                        type="button"
                        onClick={() => onSelectActivity(att)}
                        className={`text-left rounded-xl p-2.5 transition-all flex flex-col justify-between space-y-1 cursor-pointer ${
                          isBest
                            ? 'bg-amber-500/12 ring-1 ring-amber-500/40'
                            : 'bg-[var(--mr-wb-inset)] hover:bg-[var(--mr-wb-surface)]'
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs text-ap-muted dark:text-ap-muted-dark">
                          <span>#{idx + 1}</span>
                          <span>{att.startDateLocal.slice(5, 10)}</span>
                        </div>
                        <div className="font-bold text-ap-ink dark:text-ap-chalk truncate">
                          {outStr}
                        </div>
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-rose-500">
                            {att.avgHr > 0 ? `${att.avgHr}bpm` : '—'}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[#1E4D36] dark:text-[#34D399] font-bold">
                            {isBest ? (
                              <>
                                <Trophy className="w-3 h-3 text-amber-500" />
                                <span>Best EF</span>
                              </>
                            ) : (
                              `EF ${att.efficiencyFactor || '—'}`
                            )}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
                </div>
              </details>
            );
          })()}

        <section className="order-1 md:order-2 mr-open-surface mr-mobile-flat-card overflow-hidden">
        {filteredActivities.length === 0 ? (
          <div className="p-8 sm:p-10 text-center space-y-3">
            <p className="text-sm text-ap-muted dark:text-ap-muted-dark">
              No workouts match your current Sport ({selectedSport}), Year ({yearFilter}), and Environment ({envFilter}) filters.
            </p>
            <button
              onClick={resetAllFilters}
              className="ap-btn-primary !min-h-[44px] sm:!min-h-[38px] !px-4 !py-2 !text-xs font-medium"
            >
              Reset All Filters
            </button>
          </div>
        ) : (
          <div>
            {/* Mobile (<768px): Crisp hairline divider list rows so >=3 workouts appear above the fold */}
            <div
              data-testid="activities-mobile-cards"
              className="md:hidden mr-mobile-divider-list"
            >
              {filteredActivities.slice(0, visibleLimit).map((act) => {
                const isPaceSport = Boolean(
                  act.avgPaceSecsPerKm &&
                    (act.sportCategory === 'Running' ||
                      act.sportCategory === 'Swimming' ||
                      act.sportCategory === 'Multisport' ||
                      act.subType === 'Rowing' ||
                      act.subType === 'Hiking' ||
                      act.subType === 'Walking' ||
                      act.subType === 'Nordic Ski' ||
                      act.subType === 'Paddling & Water')
                );
                const outputSummary = isPaceSport && act.avgPaceSecsPerKm
                  ? formatMultiSportPace(
                      act.avgPaceSecsPerKm,
                      distanceUnit,
                      act.sportCategory,
                      act.subType
                    )
                  : act.normalizedPower
                    ? `${act.normalizedPower}W`
                    : act.avgHr > 0
                      ? `${act.avgHr} bpm`
                      : '—';
                const primaryMeasure =
                  act.distanceMeters > 0
                    ? formatDistance(act.distanceMeters, distanceUnit, 1)
                    : formatDuration(act.movingTimeSecs);
                const sportShort =
                  act.sportCategory === 'Running'
                    ? 'Run'
                    : act.sportCategory === 'Cycling'
                      ? 'Ride'
                      : act.sportCategory;
                const effortLabel =
                  act.quickLog?.isRace || act.officialRaceData
                    ? 'Race'
                    : (act.trainingLoad || 0) >= 85 ||
                        (act.avgHr &&
                          (athleteProfile?.runLthr || athleteProfile?.lthr) &&
                          act.avgHr >= (athleteProfile.runLthr || athleteProfile.lthr || 175) * 0.95)
                      ? 'Hard'
                      : (act.trainingLoad || 0) >= 50
                        ? 'Steady'
                        : 'Easy';
                return (
                  <button
                    key={`mob-${act.id}`}
                    type="button"
                    onClick={() => {
                      setStudioSelectedActivityId(act.id);
                      setActiveWorkspace('STUDIO');
                      onSelectActivity(act);
                    }}
                    className={`mr-cv-row mr-mobile-divider-row w-full pl-3 pr-3.5 py-3 text-left hover:bg-[var(--mr-wb-inset)]/60 border-l-[3px] border-b border-b-[#DDD8CC] dark:border-b-[#2A2F2D] cursor-pointer ${
                      act.quickLog?.excludeFromMetrics
                        ? 'border-l-[#B4AEA2] dark:border-l-[#484C49] opacity-70'
                        : act.quickLog?.isRace || act.officialRaceData || (act.trainingLoad || 0) >= 85
                          ? 'border-l-[#B83A24] dark:border-l-[#F07A65]'
                          : act.sportCategory === 'Running'
                            ? 'border-l-[#1E4D36] dark:border-l-[#86EFAC]'
                            : 'border-l-[#8A8478] dark:border-l-[#6B726E]'
                    }`}
                  >
                    <div className="min-w-0 flex-1 pr-2">
                      <div className="flex items-start gap-1.5 min-w-0">
                        <span className="text-[14px] font-semibold text-[#121413] dark:text-[#F6F3EC] line-clamp-2 leading-snug">
                          {act.name}
                        </span>
                        {act.quickLog?.excludeFromMetrics && (
                          <span className="px-1.5 py-0.5 rounded-full bg-[#EDE9DF] dark:bg-[#262B28] font-mono text-[11px] font-bold text-[#57544D] dark:text-[#A39E93] shrink-0">
                            Excluded
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-sans tabular-nums text-[#57544D] dark:text-[#A39E93] mt-1">
                        {act.startDateLocal.slice(5, 10)} · {sportShort}
                        {act.environment === 'INDOOR' ? ' · Indoor' : ''}
                        {act.avgHr > 0 && (isPaceSport || act.normalizedPower)
                          ? ` · ${act.avgHr} bpm`
                          : ''}
                        {act.officialRaceData ? ' · Official' : ''}
                      </div>
                    </div>

                    <div className="shrink-0 text-right font-mono tabular-nums">
                      <div className="text-[14px] font-bold text-[#121413] dark:text-[#F6F3EC] leading-snug">
                        {primaryMeasure}
                      </div>
                      <div className="text-[11px] text-[#57544D] dark:text-[#A39E93] mt-1">
                        {outputSummary} · {effortLabel}
                      </div>
                    </div>

                    <ChevronRight className="w-3.5 h-3.5 text-[#8A8478] dark:text-[#A39E93] shrink-0" />
                  </button>
                );
              })}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--mr-wb-hairline)] text-xs font-semibold text-ap-muted dark:text-ap-muted-dark">
                    <th scope="col" className="py-3 px-4">Date &amp; Session</th>
                    <th scope="col" className="py-3 px-3">Sport &amp; Environment</th>
                    <th scope="col" className="py-3 px-3 text-right">Distance / Time</th>
                    <th scope="col" className="py-3 px-3 text-right">Output (NP / Pace)</th>
                    <th scope="col" className="py-3 px-3 text-right">HR &amp; Efficiency</th>
                    <th scope="col" className="py-3 px-3 text-right">Load &amp; Execution</th>
                    <th scope="col" className="py-3 px-3 text-center">Compare</th>
                    <th scope="col" className="py-3 px-4 text-right">Source</th>
                  </tr>
                </thead>
              <tbody className="divide-y divide-[var(--mr-wb-hairline)] text-sm">
                {filteredActivities.slice(0, visibleLimit).map((act) => {
                  const isSelected = selectedActivity?.id === act.id;
                  const isCompareA = compareIdA === act.id;
                  const isCompareB = compareIdB === act.id;
                  return (
                    <tr
                      key={act.id}
                      tabIndex={0}
                      aria-label={`Inspect workout ${act.name} on ${act.startDateLocal.slice(0, 10)}`}
                      onClick={() => {
                        setStudioSelectedActivityId(act.id);
                        setActiveWorkspace('STUDIO');
                        onSelectActivity(act);
                      }}
                      onKeyDown={(e) => {
                        if (e.target !== e.currentTarget) return;
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setStudioSelectedActivityId(act.id);
                          setActiveWorkspace('STUDIO');
                          onSelectActivity(act);
                        }
                      }}
                      className={`cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--ap-school-accent,#B83A24)] ${
                        isSelected
                          ? 'bg-[var(--mr-wb-inset)]'
                          : isCompareA
                            ? 'bg-black/[0.03] dark:bg-white/[0.04]'
                            : isCompareB
                              ? 'bg-amber-500/5'
                              : 'hover:bg-[var(--mr-wb-inset)]/60'
                      }`}
                    >
                      <td className="py-3 px-4">
                        <div className="font-semibold text-ap-ink dark:text-ap-chalk flex flex-wrap items-center gap-2">
                          <span>{act.name}</span>
                          {act.officialRaceData && (
                            <span
                              className={`text-xs font-mono font-bold ${
                                isHandTimedRaceData(act.officialRaceData, act)
                                  ? 'text-cyan-700 dark:text-cyan-400'
                                  : 'text-amber-600 dark:text-amber-400'
                              }`}
                            >
                              [{formatRaceTimingBadgeLabel(act.officialRaceData, act)}]
                            </span>
                          )}
                        </div>
                        <div className="text-ap-muted dark:text-ap-muted-dark mt-0.5 font-mono text-xs flex flex-wrap items-center gap-1.5">
                          <span>
                            {act.startDateLocal.slice(0, 10)} · {act.gearName || act.deviceName || act.subType}
                          </span>
                          {act.officialRaceData && act.officialRaceData.lapSplitsSecs.length > 0 && (
                            <span className="text-amber-700 dark:text-amber-400 font-semibold">
                              · Splits ({act.officialRaceData.lapSplitDistanceMeters || 400}m):{' '}
                              {act.officialRaceData.lapSplitsSecs.map((s) => s.toFixed(1) + 's').join(', ')}
                            </span>
                          )}
                          {act.segmentEfforts && act.segmentEfforts.length > 0 && (
                            <span className="text-ap-muted dark:text-ap-muted-dark font-medium">
                              · {act.segmentEfforts.length} segments
                            </span>
                          )}
                          {act.stravaPrCount > 0 && (
                            <span className="text-amber-700 dark:text-amber-400 font-bold">
                              · {act.stravaPrCount} PR{act.stravaPrCount > 1 ? 's' : ''}
                            </span>
                          )}
                          {(act.kudosCount || 0) > 0 && (
                            <span className="inline-flex items-center gap-1 ap-text-strava font-bold">
                              <span>·</span>
                              <ThumbsUp className="w-3 h-3" />
                              <span>{act.kudosCount}</span>
                            </span>
                          )}
                          {((Array.isArray(act.routeLatLngs) && act.routeLatLngs.length > 2) ||
                            (act.streams?.latlng && act.streams.latlng.length > 2)) && (
                            <span className="inline-flex items-center gap-1 text-[#1E4D36] dark:text-[#34D399] font-semibold">
                              <span>·</span>
                              <MapPin className="w-3 h-3" />
                              <span>GPS</span>
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-ap-muted dark:text-ap-muted-dark text-xs">
                        <div className="font-semibold text-sm text-ap-ink dark:text-ap-chalk">
                          {act.sportCategory}
                        </div>
                        <div className="mt-0.5 text-xs text-ap-muted dark:text-ap-muted-dark">
                          {act.environment === 'INDOOR'
                            ? act.subType === 'Virtual Cycling' ||
                              /zwift|watopia|makuri|virtual|rouvy|mywhoosh|trainerroad/i.test(
                                `${act.name} ${act.deviceName || ''}`
                              )
                              ? 'Virtual · Trainer'
                              : `Indoor · ${act.subType}`
                            : `Outdoor · ${act.subType}`}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        <div className="font-semibold text-ap-ink dark:text-ap-chalk">
                          {act.distanceMeters > 0
                            ? formatDistance(act.distanceMeters, distanceUnit, 1)
                            : '—'}
                        </div>
                        <div className="text-ap-muted dark:text-ap-muted-dark text-xs">
                          {formatDuration(act.movingTimeSecs)} · +{distanceUnit === 'mi' ? `${Math.round(act.elevationGainMeters * 3.28084).toLocaleString()}ft` : `${act.elevationGainMeters}m`}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        {act.avgPaceSecsPerKm &&
                        (act.sportCategory === 'Running' ||
                          act.sportCategory === 'Swimming' ||
                          act.sportCategory === 'Multisport' ||
                          act.subType === 'Rowing' ||
                          act.subType === 'Hiking' ||
                          act.subType === 'Walking' ||
                          act.subType === 'Nordic Ski' ||
                          act.subType === 'Paddling & Water') ? (
                          <>
                            <div className="font-semibold text-ap-ink dark:text-ap-chalk">
                              {formatMultiSportPace(
                                act.avgPaceSecsPerKm,
                                distanceUnit,
                                act.sportCategory,
                                act.subType
                              )}
                            </div>
                            <div className="text-ap-muted dark:text-ap-muted-dark text-xs">
                              {act.normalizedPower
                                ? `${act.normalizedPower}W`
                                : act.sportCategory === 'Running' && act.gapPaceSecsPerKm
                                  ? `GAP ${formatPace(act.gapPaceSecsPerKm, distanceUnit)}`
                                  : act.subType || act.sportCategory}
                            </div>
                          </>
                        ) : act.normalizedPower ? (
                          <>
                            <div className="font-semibold text-ap-ink dark:text-ap-chalk">
                              NP {act.normalizedPower}W
                            </div>
                            <div className="text-ap-muted dark:text-ap-muted-dark text-xs">
                              Avg {act.avgPower}W · IF {act.intensityFactor?.toFixed(2) || '—'}
                            </div>
                          </>
                        ) : (
                          <span className="text-ap-muted dark:text-ap-muted-dark">—</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        <div className="text-ap-ink dark:text-ap-chalk">
                          {act.avgHr > 0 ? `${act.avgHr} / ${act.maxHr} bpm` : '—'}
                        </div>
                        {act.efficiencyFactor > 0 && (
                          <div className="text-ap-muted dark:text-ap-muted-dark text-xs">
                            EF {act.efficiencyFactor.toFixed(2)}
                            {isSteadySessionForWholeDrift(act)
                              ? ` · Drift ${act.aerobicDecouplingPct}%`
                              : ''}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        <div className="font-bold text-ap-ink dark:text-ap-chalk">
                          {act.trainingLoad} TSS
                        </div>
                        {(() => {
                          const dayPlans = plannedByDate.get(act.startDateLocal.slice(0, 10)) || [];
                          const matchedPlan =
                            dayPlans.find((p) => p.sportCategory === act.sportCategory) ||
                            dayPlans[0] ||
                            null;
                          const exec = evaluateActivityExecution(act, matchedPlan);
                          return (
                            <span
                              className={`inline-block mt-0.5 px-2.5 py-0.5 rounded-full whitespace-nowrap font-sans text-xs font-semibold ${
                                exec.tone === 'PRIME'
                                  ? 'bg-[#1E4D36]/10 text-[#1E4D36] dark:bg-[#34D399]/15 dark:text-[#6EE7B7]'
                                  : exec.tone === 'CAUTION'
                                    ? 'bg-[#D97706]/12 text-[#92400E] dark:text-[#FBBF24]'
                                    : 'bg-[var(--mr-wb-inset)] text-ap-muted dark:text-ap-muted-dark'
                              }`}
                              title={exec.tooltip}
                            >
                              {exec.badgeLabel}
                            </span>
                          );
                        })()}
                      </td>
                      <td
                        className="py-3 px-3 text-center"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleAssignToCompareSlot(act, 'A')}
                            title="Set as Workout A in Split-View Comparison"
                            className={`${
                              isCompareA ? 'ap-btn-primary' : 'ap-btn-secondary'
                            } !min-h-[28px] !min-w-[28px] !px-2 !py-0.5 font-mono !text-xs font-bold`}
                          >
                            A
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAssignToCompareSlot(act, 'B')}
                            title="Set as Workout B in Split-View Comparison"
                            className={`${
                              isCompareB
                                ? 'ap-btn-primary !bg-amber-500 !text-ap-obsidian'
                                : 'ap-btn-secondary'
                            } !min-h-[28px] !min-w-[28px] !px-2 !py-0.5 font-mono !text-xs font-bold`}
                          >
                            B
                          </button>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-ap-muted dark:text-ap-muted-dark">
                        {act.sourceBadges.join(' + ')}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            </div>

            {filteredActivities.length > visibleLimit && (
              <div className="p-4 border-t border-[var(--mr-wb-hairline)] flex items-center justify-center">
                <button
                  onClick={() => setVisibleLimit((prev) => prev + 100)}
                  className="ap-btn-secondary !min-h-[44px] sm:!min-h-[38px] !px-5 !py-2 !text-xs font-semibold"
                >
                  Load More Workouts ({visibleLimit} of {filteredActivities.length.toLocaleString()} shown)
                </button>
              </div>
            )}
          </div>
        )}
        </section>
      </div>
      )}
        </>
      )}

      <ActivityInspectorModal
        selectedActivity={isStudioMode ? null : selectedActivity}
        activities={activities}
        distanceUnit={distanceUnit}
        athleteWeightKg={athleteWeightKg}
        athleteProfile={athleteProfile}
        compareIdB={compareIdB}
        onSelectActivity={onSelectActivity}
        onLoadActivityStreams={onLoadActivityStreams}
        onScanMoreSegments={onScanMoreSegments}
        isScanningSegments={isScanningSegments}
        onToggleKudos={onToggleKudos}
        onAddComment={onAddComment}
        isWorkerProcessing={isWorkerProcessing}
        workerAnalytics={workerAnalytics}
        liveDexieStream={liveDexieStream}
        activeSelectedStream={activeSelectedStream}
        onTriggerWorker1HzUpsample={handleTriggerWorker1HzUpsample}
        onAssignToCompareSlot={handleAssignToCompareSlot}
        similarHistoricalWorkouts={similarHistoricalWorkouts}
        segmentHistoryBySegmentId={segmentHistoryBySegmentId}
        repeatedSegmentsList={repeatedSegmentsList}
      />

      {/* Mobile Filter & Search Sheet (<768px) */}
      {isMobile && (
        <>
      <MobileBottomSheet
        isOpen={mobileFilterSheetOpen}
        onClose={() => setMobileFilterSheetOpen(false)}
        testId="mobile-activities-filter-sheet"
        title="Filter & Search Runs"
        subtitle={`${filteredActivities.length.toLocaleString()} of ${activities.length.toLocaleString()} workouts`}
        footer={
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={resetAllFilters}
              className="mr-action-quiet !min-h-[44px] !px-3.5"
            >
              Reset
            </button>
            <button
              type="button"
              onClick={() => setMobileFilterSheetOpen(false)}
              className="ap-btn-primary !min-h-[44px] px-5 py-2 text-xs font-semibold cursor-pointer"
            >
              Show {filteredActivities.length.toLocaleString()} Runs
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          {/* Search */}
          <div className="space-y-1">
            <label
              htmlFor="mobile-activities-search"
              className="block text-xs font-semibold text-ap-ink dark:text-ap-chalk"
            >
              Search
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-ap-muted dark:text-ap-muted-dark absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="mobile-activities-search"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search workouts, routes, gear..."
                className="mr-input w-full min-h-[44px] !pl-9 !pr-3 py-2 text-sm"
              />
            </div>
          </div>

          {/* Sort & Primary Facets */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label
                htmlFor="mobile-activities-sort"
                className="block text-xs font-semibold text-ap-ink dark:text-ap-chalk"
              >
                Sort
              </label>
              <select
                id="mobile-activities-sort"
                value={sortBy}
                onChange={(e) =>
                  setSortBy(
                    e.target.value as 'DATE_DESC' | 'DATE_ASC' | 'DIST_DESC' | 'LOAD_DESC'
                  )
                }
                className="mr-input w-full min-h-[44px] px-3 py-2 text-sm cursor-pointer"
              >
                <option value="DATE_DESC">Newest First</option>
                <option value="DATE_ASC">Oldest First</option>
                <option value="DIST_DESC">Longest Distance</option>
                <option value="LOAD_DESC">Highest Load (TSS)</option>
              </select>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="mobile-activities-sport"
                className="block text-xs font-semibold text-ap-ink dark:text-ap-chalk"
              >
                Sport
              </label>
              <select
                id="mobile-activities-sport"
                value={selectedSport}
                onChange={(e) => {
                  onSelectSport(e.target.value as SportCategory | 'ALL');
                  setVisibleLimit(60);
                }}
                className="mr-input w-full min-h-[44px] px-3 py-2 text-sm cursor-pointer"
              >
                <option value="ALL">All Sports</option>
                <option value="Running">Running</option>
                <option value="Cycling">Cycling</option>
                <option value="Swimming">Swimming</option>
                <option value="Strength">Strength</option>
                <option value="Multisport">Cross-Train / Hike / Row</option>
              </select>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="mobile-activities-env"
                className="block text-xs font-semibold text-ap-ink dark:text-ap-chalk"
              >
                Environment
              </label>
              <select
                id="mobile-activities-env"
                value={envFilter}
                onChange={(e) => {
                  onSelectEnvFilter(e.target.value as EnvironmentFilter);
                  setVisibleLimit(60);
                }}
                className="mr-input w-full min-h-[44px] px-3 py-2 text-sm cursor-pointer"
              >
                <option value="COMBINED">All Env ({modalityCounts.all})</option>
                <option value="OUTDOOR">Outdoor ({modalityCounts.outdoor})</option>
                <option value="INDOOR">Indoor ({modalityCounts.indoor})</option>
              </select>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="mobile-activities-year"
                className="block text-xs font-semibold text-ap-ink dark:text-ap-chalk"
              >
                Year
              </label>
              <select
                id="mobile-activities-year"
                value={yearFilter}
                onChange={(e) => {
                  setYearFilter(e.target.value);
                  setVisibleLimit(60);
                }}
                className="mr-input w-full min-h-[44px] px-3 py-2 text-sm font-mono cursor-pointer"
              >
                <option value="ALL">All Years ({activities.length})</option>
                {availableYears.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* More Metric Filters */}
          <div className="pt-3 border-t border-[var(--mr-wb-hairline)] space-y-3">
            <span className="block text-xs font-semibold text-ap-ink dark:text-ap-chalk">
              More Filters
            </span>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="block text-ap-muted dark:text-ap-muted-dark">
                  Min Distance ({distanceUnit})
                </span>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={minDistFilter}
                  onChange={(e) => setMinDistFilter(e.target.value)}
                  placeholder={`0 ${distanceUnit}`}
                  className="mr-input w-full min-h-[44px] px-3 py-2 text-sm font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="block text-ap-muted dark:text-ap-muted-dark">Max Pace</span>
                <input
                  type="text"
                  value={maxPaceMinsFilter}
                  onChange={(e) => setMaxPaceMinsFilter(e.target.value)}
                  placeholder="6:30"
                  className="mr-input w-full min-h-[44px] px-3 py-2 text-sm font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="block text-ap-muted dark:text-ap-muted-dark">Min Load (TSS)</span>
                <input
                  type="number"
                  min="0"
                  step="10"
                  value={minLoadFilter}
                  onChange={(e) => setMinLoadFilter(e.target.value)}
                  placeholder="TSS"
                  className="mr-input w-full min-h-[44px] px-3 py-2 text-sm font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="block text-ap-muted dark:text-ap-muted-dark">Check-In Status</span>
                <select
                  value={rpeStatusFilter}
                  onChange={(e) =>
                    setRpeStatusFilter(e.target.value as 'ALL' | 'LOGGED' | 'UNLOGGED')
                  }
                  className="mr-input w-full min-h-[44px] px-3 py-2 text-sm cursor-pointer"
                >
                  <option value="ALL">All RPE</option>
                  <option value="LOGGED">Logged RPE/Notes</option>
                  <option value="UNLOGGED">Unlogged</option>
                </select>
              </label>
            </div>
            {(wsCtx?.effectiveGearItems || []).length > 0 && (
              <label className="block space-y-1 text-xs">
                <span className="block text-ap-muted dark:text-ap-muted-dark">Gear</span>
                <select
                  value={gearFilter}
                  onChange={(e) => setGearFilter(e.target.value)}
                  className="mr-input w-full min-h-[44px] px-3 py-2 text-sm cursor-pointer"
                >
                  <option value="ALL">All Gear</option>
                  {(wsCtx?.effectiveGearItems || []).map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        </div>
      </MobileBottomSheet>

      {/* Mobile + Actions & Views Sheet (<768px) */}
      <MobileBottomSheet
        isOpen={mobileActionsSheetOpen}
        onClose={() => setMobileActionsSheetOpen(false)}
        testId="mobile-activities-actions-sheet"
        title="Actions & Views"
        subtitle="Log sessions, import files, or switch view"
      >
        <div className="space-y-4">
          {onImportParsedActivity && athleteProfile && (
            <div className="pb-2 border-b border-[var(--mr-wb-hairline)]">
              <QuickRunLoggerCard
                compact
                distanceUnit={distanceUnit}
                athleteProfile={athleteProfile}
                onSaveRun={(act) => {
                  onImportParsedActivity(act);
                  setMobileActionsSheetOpen(false);
                }}
              />
            </div>
          )}

          <div className="mr-mobile-divider-list">
            {onOpenOfficialRaceModal && (
              <button
                type="button"
                onClick={() => {
                  setMobileActionsSheetOpen(false);
                  onOpenOfficialRaceModal();
                }}
                className="mr-mobile-divider-row w-full text-left cursor-pointer"
              >
                <span className="inline-flex items-center gap-3 min-w-0">
                  <Trophy className="w-4 h-4 text-amber-500 shrink-0" />
                  <span>
                    <span className="block text-sm font-semibold text-ap-ink dark:text-ap-chalk">
                      Log Race
                    </span>
                    <span className="block text-xs text-ap-muted dark:text-ap-muted-dark">
                      Track, XC, or road official chip times
                    </span>
                  </span>
                </span>
                <ChevronRight className="w-4 h-4 text-ap-muted shrink-0" />
              </button>
            )}

            {onOpenTracksideStopwatch && (
              <button
                type="button"
                onClick={() => {
                  setMobileActionsSheetOpen(false);
                  onOpenTracksideStopwatch();
                }}
                className="mr-mobile-divider-row w-full text-left cursor-pointer"
              >
                <span className="inline-flex items-center gap-3 min-w-0">
                  <Timer className="w-4 h-4 ap-text-brand shrink-0" />
                  <span>
                    <span className="block text-sm font-semibold text-ap-ink dark:text-ap-chalk">
                      Time Session
                    </span>
                    <span className="block text-xs text-ap-muted dark:text-ap-muted-dark">
                      Open 0.01s trackside split stopwatch
                    </span>
                  </span>
                </span>
                <ChevronRight className="w-4 h-4 text-ap-muted shrink-0" />
              </button>
            )}

            <label className="mr-mobile-divider-row w-full text-left cursor-pointer">
              <span className="inline-flex items-center gap-3 min-w-0">
                <Upload className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0" />
                <span>
                  <span className="block text-sm font-semibold text-ap-ink dark:text-ap-chalk">
                    Import
                  </span>
                  <span className="block text-xs text-ap-muted dark:text-ap-muted-dark">
                    .FIT, .GPX, .TCX, or bulk .ZIP archive
                  </span>
                </span>
              </span>
              <ChevronRight className="w-4 h-4 text-ap-muted shrink-0" />
              <input
                type="file"
                multiple
                accept=".fit,.fit.gz,.gpx,.gpx.gz,.tcx,.tcx.gz,.zip,.json"
                onChange={(e) => {
                  setMobileActionsSheetOpen(false);
                  handleWorkoutFileUpload(e);
                }}
                className="hidden"
              />
            </label>
          </div>

          <div className="pt-2 border-t border-[var(--mr-wb-hairline)] space-y-1">
            <span className="block text-xs font-semibold text-ap-muted dark:text-ap-muted-dark pb-1">
              Switch View
            </span>
            <div className="mr-mobile-divider-list">
              <button
                type="button"
                data-testid="mobile-activities-action-studio"
                onClick={() => {
                  setActiveWorkspace('STUDIO');
                  setMobileActionsSheetOpen(false);
                }}
                className="mr-mobile-divider-row w-full text-left cursor-pointer"
              >
                <span className="inline-flex items-center gap-3 min-w-0">
                  <Sparkles className="w-4 h-4 ap-ink-emerald shrink-0" />
                  <span className="text-sm font-semibold text-ap-ink dark:text-ap-chalk">
                    Session Detail
                  </span>
                </span>
                <ChevronRight className="w-4 h-4 text-ap-muted shrink-0" />
              </button>

              <button
                type="button"
                data-testid="mobile-activities-action-compare"
                onClick={() => {
                  setMobileActionsSheetOpen(false);
                  handleActivateSplitCompare();
                }}
                className="mr-mobile-divider-row w-full text-left cursor-pointer"
              >
                <span className="inline-flex items-center gap-3 min-w-0">
                  <Columns2 className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0" />
                  <span className="text-sm font-semibold text-ap-ink dark:text-ap-chalk">
                    Compare Sessions
                  </span>
                </span>
                <ChevronRight className="w-4 h-4 text-ap-muted shrink-0" />
              </button>

              <button
                type="button"
                data-testid="mobile-activities-action-log"
                onClick={() => {
                  setActiveWorkspace('LOG');
                  setMobileActionsSheetOpen(false);
                }}
                className="mr-mobile-divider-row w-full text-left cursor-pointer"
              >
                <span className="inline-flex items-center gap-3 min-w-0">
                  <MapPin className="w-4 h-4 text-ap-muted shrink-0" />
                  <span className="text-sm font-semibold text-ap-ink dark:text-ap-chalk">
                    All Workouts ({filteredActivities.length})
                  </span>
                </span>
                <ChevronRight className="w-4 h-4 text-ap-muted shrink-0" />
              </button>
            </div>
          </div>
        </div>
      </MobileBottomSheet>
        </>
      )}
    </div>
  );
};

export const ActivitiesView = React.memo(ActivitiesViewInner);
