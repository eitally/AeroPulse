import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Flame,
  Shield,
  Sliders,
  Zap,
} from './icons/PhosphorIcons';
import { computeCheckInStreak } from '../physiology/eveningHabitEngine';
import {
  evaluateSafetySwapFromCheckIn,
  type SafetySwapEventInput,
} from '../physiology/sessionCheckInAndDigestEngine';
import { parseStructuredTrackWorkout } from '../utils/workoutParser';
import { upsertTeamInjuryCaseApi } from '../utils/injuryHubApi';
import type {
  PlannedWorkoutEvent,
  SessionCheckInRecord,
  TeamInjuryRtpStage,
  TeamInjurySourceRole,
  TeamSummaryWithRole,
  UnifiedActivity,
} from '../types';

export interface WatchlessCompletionInput {
  workoutName: string;
  durationMins: number;
  distanceKm: number;
  rpe: number;
  dateIso: string;
  locationName?: string;
}

export function deriveWatchlessCompletionPayload(params: {
  todayPlanned?: PlannedWorkoutEvent | null;
  rpe: number;
  dateIso: string;
}): WatchlessCompletionInput {
  const { todayPlanned, rpe, dateIso } = params;
  const workoutName = todayPlanned?.name?.trim() || 'Self-Logged Session';

  let plannedMeters = 0;
  let parsedSecs = 0;
  if (todayPlanned?.trackSpec) {
    const ts = todayPlanned.trackSpec;
    const setMeters =
      ts.sets && ts.sets.length > 0
        ? ts.sets.reduce((acc, s) => acc + (s.repCount || 0) * (s.repDistanceMeters || 0), 0)
        : (ts.repCount || 0) * (ts.repDistanceMeters || 0);
    plannedMeters =
      (ts.warmupDistanceMeters || 0) + setMeters + (ts.cooldownDistanceMeters || 0);
  }
  if (todayPlanned?.workoutSyntax) {
    const nodes = parseStructuredTrackWorkout(todayPlanned.workoutSyntax);
    let syntaxMeters = 0;
    for (const node of nodes) {
      if (node.type === 'step') {
        syntaxMeters += node.step.distanceMeters || 0;
        parsedSecs += node.step.durationSecs || 0;
      } else {
        const repDist = node.steps.reduce((acc, s) => acc + (s.distanceMeters || 0), 0);
        const repDur = node.steps.reduce((acc, s) => acc + (s.durationSecs || 0), 0);
        syntaxMeters += repDist * node.repeatCount;
        parsedSecs += repDur * node.repeatCount;
      }
    }
    if (plannedMeters <= 0) plannedMeters = syntaxMeters;
  }

  const durationMins =
    todayPlanned?.plannedDurationSecs && todayPlanned.plannedDurationSecs > 0
      ? Math.max(1, Math.round(todayPlanned.plannedDurationSecs / 60))
      : parsedSecs > 0
        ? Math.max(1, Math.round(parsedSecs / 60))
        : 30;
  const distanceKm = plannedMeters > 0 ? Number((plannedMeters / 1000).toFixed(2)) : 0;

  return {
    workoutName,
    durationMins,
    distanceKm,
    rpe,
    dateIso,
  };
}

export interface AthleteSessionCheckInCardProps {
  todayIso: string;
  activities?: UnifiedActivity[];
  plannedEvents: PlannedWorkoutEvent[];
  todayWorkoutFallback?: PlannedWorkoutEvent | null;
  sessionCheckIns: SessionCheckInRecord[];
  activeTeam?: TeamSummaryWithRole | null;
  myTeams?: TeamSummaryWithRole[];
  isDemoTeam?: boolean;
  onTeamsUpdated?: (teams: TeamSummaryWithRole[], activeId?: string) => void;
  onRecordCheckIn: (
    input: Omit<SessionCheckInRecord, 'id' | 'createdAt'>,
    safetySwapEvent?: SafetySwapEventInput | null
  ) => Promise<void> | void;
  onLogWatchlessCompletion?: (input: WatchlessCompletionInput) => Promise<void> | void;
}

const RPE_PRESETS: Array<{ rpe: number; label: string; hint: string }> = [
  { rpe: 3, label: 'Easy', hint: 'RPE 3' },
  { rpe: 5, label: 'Moderate', hint: 'RPE 5' },
  { rpe: 7, label: 'Hard', hint: 'RPE 7' },
  { rpe: 9, label: 'All-Out', hint: 'RPE 9' },
];

const SLEEP_QUALITY_OPTIONS: Array<{ value: 1 | 2 | 3 | 4 | 5; face: string; label: string }> = [
  { value: 1, face: '😫', label: 'Poor' },
  { value: 2, face: '😕', label: 'Fair' },
  { value: 3, face: '😐', label: 'Okay' },
  { value: 4, face: '🙂', label: 'Good' },
  { value: 5, face: '😄', label: 'Great' },
];

export const SLEEP_HOURS_CHOICES: ReadonlyArray<{ value: number; label: string; testId: string }> = [
  { value: 5, label: '<6h', testId: 'checkin-sleep-hours-lt6' },
  { value: 6, label: '6h', testId: 'checkin-sleep-hours-6' },
  { value: 7, label: '7h', testId: 'checkin-sleep-hours-7' },
  { value: 8, label: '8h', testId: 'checkin-sleep-hours-8' },
  { value: 9, label: '9h+', testId: 'checkin-sleep-hours-9' },
];

const PAIN_AREAS: Array<{
  id: NonNullable<SessionCheckInRecord['painArea']>;
  label: string;
}> = [
  { id: 'SHIN', label: 'Shin' },
  { id: 'ACHILLES', label: 'Achilles / Calf' },
  { id: 'KNEE', label: 'Knee' },
  { id: 'HAMSTRING', label: 'Hamstring' },
  { id: 'QUAD', label: 'Quad' },
  { id: 'GROIN', label: 'Groin' },
  { id: 'ANKLE', label: 'Ankle' },
  { id: 'SHOULDER', label: 'Shoulder' },
  { id: 'ELBOW', label: 'Elbow' },
  { id: 'FOOT', label: 'Foot' },
  { id: 'HIP', label: 'Hip' },
  { id: 'BACK', label: 'Back' },
  { id: 'OTHER', label: 'Other' },
];

const SleepFaceSvg: React.FC<{ level: 1 | 2 | 3 | 4 | 5 }> = ({ level }) => {
  const mouthPath =
    level === 1
      ? 'M8.5 15.8c1.1-1.3 2.2-1.8 3.5-1.8s2.4.5 3.5 1.8'
      : level === 2
        ? 'M9 15c1-.7 2-1 3-1s2 .3 3 1'
        : level === 3
          ? 'M9 14.5h6'
          : level === 4
            ? 'M8.8 14c1 .9 2 1.3 3.2 1.3s2.2-.4 3.2-1.3'
            : 'M8 13.5c1.1 1.6 2.4 2.4 4 2.4s2.9-.8 4-2.4';
  return (
    <svg
      viewBox="0 0 24 24"
      className="w-5 h-5 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9.25" />
      {level === 1 ? (
        <>
          <path d="M8.5 9.2l1.6 1.6M10.1 9.2l-1.6 1.6" />
          <path d="M13.9 9.2l1.6 1.6M15.5 9.2l-1.6 1.6" />
        </>
      ) : level === 5 ? (
        <>
          <path d="M8.3 10.2c.5-.8 1.5-.8 2 0" />
          <path d="M13.7 10.2c.5-.8 1.5-.8 2 0" />
        </>
      ) : (
        <>
          <circle cx="9.2" cy="10" r="0.9" fill="currentColor" stroke="none" />
          <circle cx="14.8" cy="10" r="0.9" fill="currentColor" stroke="none" />
        </>
      )}
      <path d={mouthPath} />
    </svg>
  );
};

export const AthleteSessionCheckInCard: React.FC<AthleteSessionCheckInCardProps> = ({
  todayIso,
  activities = [],
  plannedEvents,
  todayWorkoutFallback = null,
  sessionCheckIns,
  activeTeam = null,
  myTeams = [],
  isDemoTeam = false,
  onTeamsUpdated,
  onRecordCheckIn,
  onLogWatchlessCompletion,
}) => {
  const existingToday = useMemo(
    () => sessionCheckIns.find((c) => (c.date || '').slice(0, 10) === todayIso) || null,
    [sessionCheckIns, todayIso]
  );
  const hasSyncedToday = useMemo(
    () => activities.some((a) => (a.startDateLocal || '').slice(0, 10) === todayIso),
    [activities, todayIso]
  );
  const streakDays = useMemo(
    () => computeCheckInStreak(sessionCheckIns, todayIso),
    [sessionCheckIns, todayIso]
  );

  const [isEditing, setIsEditing] = useState(false);
  // RPE values stay hidden until the athlete confirms they completed today's workout (or a watch synced today)
  const [didTodayWorkout, setDidTodayWorkout] = useState<boolean>(
    () => hasSyncedToday || Boolean(existingToday && existingToday.rpe > 0)
  );
  const [selectedRpe, setSelectedRpe] = useState<number>(
    existingToday && existingToday.rpe > 0 ? existingToday.rpe : 5
  );
  const [sleepQuality, setSleepQuality] = useState<1 | 2 | 3 | 4 | 5>(
    existingToday?.sleepQuality ?? 4
  );
  const [sleepHours, setSleepHours] = useState<number>(existingToday?.sleepHours ?? 8);
  const [painDrawerOpen, setPainDrawerOpen] = useState<boolean>(
    Boolean(existingToday?.painFlag)
  );
  const [painArea, setPainArea] = useState<NonNullable<SessionCheckInRecord['painArea']>>(
    existingToday?.painArea || 'SHIN'
  );
  const [sorenessNote, setSorenessNote] = useState<string>(existingToday?.sorenessNote || '');
  const [customLocationNote, setCustomLocationNote] = useState<string>(
    existingToday?.locationName || ''
  );
  const [isSaving, setIsSaving] = useState(false);
  const [lastSwapFeedback, setLastSwapFeedback] = useState<string | null>(null);
  const [justLoggedWatchless, setJustLoggedWatchless] = useState<boolean>(false);

  // Embedded MD / PT / Injury Status Update (lives inside Daily Check-In on Athlete Home, NOT on Meets)
  const [showInjuryUpdate, setShowInjuryUpdate] = useState(false);
  const [injurySource, setInjurySource] = useState<TeamInjurySourceRole>('ATHLETE');
  const [injuryRegion, setInjuryRegion] = useState<
    'SHIN' | 'KNEE' | 'HAMSTRING' | 'ANKLE' | 'ACHILLES' | 'FOOT' | 'HIP' | 'OTHER'
  >('SHIN');
  const [injuryStage, setInjuryStage] = useState<TeamInjuryRtpStage>('MODIFIED');
  const [injuryNote, setInjuryNote] = useState('');
  const [savingInjury, setSavingInjury] = useState(false);
  const [injuryFeedback, setInjuryFeedback] = useState<string | null>(null);

  const todayPlanned = useMemo(
    () =>
      plannedEvents.find((ev) => (ev.date || '').slice(0, 10) === todayIso) ||
      todayWorkoutFallback ||
      null,
    [plannedEvents, todayIso, todayWorkoutFallback]
  );

  const swapEval = useMemo(
    () =>
      evaluateSafetySwapFromCheckIn({
        checkIn: {
          date: todayIso,
          rpe: selectedRpe,
          painFlag: painDrawerOpen,
          painArea: painDrawerOpen ? painArea : undefined,
          sorenessNote: sorenessNote.trim() || undefined,
        },
        upcomingEvents: plannedEvents,
        todayIso,
      }),
    [todayIso, selectedRpe, painDrawerOpen, painArea, sorenessNote, plannedEvents]
  );

  const submitCheckIn = async (opts: {
    painFlag: boolean;
    applySwap: boolean;
    logWatchless?: boolean;
  }) => {
    setIsSaving(true);
    try {
      const swapInput = opts.applySwap ? swapEval.replacementEventInput : null;
      const resolvedLocationName =
        customLocationNote.trim() || todayPlanned?.locationName || undefined;
      if (opts.logWatchless && onLogWatchlessCompletion && !hasSyncedToday) {
        await onLogWatchlessCompletion({
          ...deriveWatchlessCompletionPayload({
            todayPlanned,
            rpe: selectedRpe,
            dateIso: todayIso,
          }),
          locationName: resolvedLocationName,
        });
        setJustLoggedWatchless(true);
      } else {
        setJustLoggedWatchless(false);
      }
      await onRecordCheckIn(
        {
          date: todayIso,
          plannedEventId: todayPlanned?.id,
          workoutName: todayPlanned?.name || 'Daily Session',
          rpe: didTodayWorkout || opts.logWatchless ? selectedRpe : 0,
          sleepQuality,
          sleepHours,
          ...(resolvedLocationName ? { locationName: resolvedLocationName } : {}),
          painFlag: opts.painFlag,
          ...(opts.painFlag ? { painArea } : {}),
          ...(opts.painFlag && sorenessNote.trim()
            ? { sorenessNote: sorenessNote.trim() }
            : {}),
          autoSwappedToRecovery: Boolean(swapInput),
        },
        swapInput
      );
      setLastSwapFeedback(
        swapInput
          ? `Swapped "${swapEval.targetEvent?.name || 'upcoming workout'}" to low-impact recovery.`
          : null
      );
      setIsEditing(false);
    } finally {
      setIsSaving(false);
    }
  };

  if (existingToday && !isEditing) {
    return (
      <section
        data-testid="athlete-session-checkin-card"
        className="rounded-2xl liquid-glass px-4 py-3 flex flex-wrap items-center justify-between gap-3"
      >
        <div
          data-testid="checkin-logged-summary"
          className="flex flex-wrap items-center gap-2.5 min-w-0 text-xs"
        >
          <span
            className={`px-2 py-0.5 rounded-md font-mono text-2xs font-bold uppercase ${
              existingToday.painFlag
                ? 'ap-status-strained'
                : existingToday.rpe >= 9
                  ? 'ap-status-caution'
                  : 'ap-status-prime'
            }`}
          >
            {existingToday.painFlag
              ? `Pain · ${existingToday.painArea || 'Flagged'}`
              : existingToday.rpe > 0
                ? `Today's RPE ${existingToday.rpe}/10`
                : 'Daily Check-In'}
          </span>
          {existingToday.sleepQuality && (
            <span className="px-2 py-0.5 rounded-md font-mono text-2xs font-bold ap-card-inset text-ap-ink dark:text-ap-chalk">
              Sleep {existingToday.sleepQuality}/5
              {existingToday.sleepHours
                ? ` · ${existingToday.sleepHours <= 5 ? '<6h' : existingToday.sleepHours >= 9 ? '9h+' : `${existingToday.sleepHours}h`}`
                : ''}
            </span>
          )}
          {justLoggedWatchless && (
            <span className="px-2 py-0.5 rounded-md font-mono text-2xs font-bold ap-status-info">
              Self-Logged
            </span>
          )}
          <span className="font-semibold text-slate-900 dark:text-white">
            Today&apos;s Check-In Logged
          </span>
          <span className="text-slate-600 dark:text-slate-300 truncate">
            {existingToday.autoSwappedToRecovery
              ? lastSwapFeedback || 'Safety Swap active — upcoming high-impact session converted to recovery.'
              : `${existingToday.workoutName || 'Session'} · Shared cleanly with your coach digest.`}
          </span>
        </div>

        <button
          type="button"
          onClick={() => {
            setSelectedRpe(existingToday.rpe > 0 ? existingToday.rpe : 5);
            setSleepQuality(existingToday.sleepQuality ?? 4);
            setSleepHours(existingToday.sleepHours ?? 8);
            setDidTodayWorkout(hasSyncedToday || existingToday.rpe > 0);
            setCustomLocationNote(existingToday.locationName || '');
            setPainDrawerOpen(Boolean(existingToday.painFlag));
            if (existingToday.painArea) setPainArea(existingToday.painArea);
            setSorenessNote(existingToday.sorenessNote || '');
            setIsEditing(true);
          }}
          className="min-h-[44px] sm:!min-h-[36px] px-3 py-1 rounded-xl ap-btn-secondary text-xs font-semibold shrink-0 cursor-pointer"
        >
          Update Check-In
        </button>
      </section>
    );
  }

  const showSafetyPanel = painDrawerOpen || selectedRpe >= 9;

  return (
    <section
      data-testid="athlete-session-checkin-card"
      className="rounded-2xl liquid-glass p-3.5 sm:p-4 space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 ap-text-brand shrink-0" weight="duotone" />
          <h2 className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk">
            Daily Check-In
          </h2>
          {streakDays > 0 && (
            <span className="px-2 py-0.5 rounded-lg font-mono font-bold text-2xs bg-amber-500/15 text-amber-700 dark:text-amber-300 inline-flex items-center gap-1">
              <Flame className="w-3 h-3" />
              <span>{streakDays}d streak</span>
            </span>
          )}
        </div>
      </div>

      {/* Garmin-Style 1-Line Vector Sleep Smiley Faces + Hours */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-center">
        <div className="space-y-1">
          <span className="text-2xs font-mono font-bold uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark block">
            Sleep Quality
          </span>
          <div
            className="grid grid-cols-5 gap-1"
            role="group"
            aria-label="Select last night sleep quality"
          >
            {SLEEP_QUALITY_OPTIONS.map((opt) => {
              const active = sleepQuality === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  data-testid={`checkin-sleep-quality-${opt.value}`}
                  aria-label={`Sleep quality ${opt.value} out of 5 (${opt.label})`}
                  aria-pressed={active}
                  title={`${opt.value}/5 · ${opt.label}`}
                  onClick={() => setSleepQuality(opt.value)}
                  className={`min-h-[44px] sm:min-h-9 rounded-lg flex items-center justify-center cursor-pointer transition-colors border ${
                    active
                      ? 'bg-[#121413] text-[#F6F3EC] dark:bg-[#D8FF2A] dark:text-[#121413] border-[#121413] dark:border-[#D8FF2A]'
                      : 'bg-white dark:bg-[#141715] border-ap-frame/15 dark:border-white/10 text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk'
                  }`}
                >
                  <SleepFaceSvg level={opt.value} />
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1">
          <span className="text-2xs font-mono font-bold uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark block">
            Hours Slept
          </span>
          <div className="grid grid-cols-5 gap-1" role="group" aria-label="Select sleep hours">
            {SLEEP_HOURS_CHOICES.map((opt) => (
              <button
                key={opt.value}
                type="button"
                data-testid={opt.testId}
                aria-pressed={sleepHours === opt.value}
                onClick={() => setSleepHours(opt.value)}
                className={`min-h-[44px] sm:min-h-9 rounded-lg font-mono text-2xs font-bold cursor-pointer border transition-colors ${
                  sleepHours === opt.value
                    ? 'bg-[#121413] text-[#F6F3EC] dark:bg-[#D8FF2A] dark:text-[#121413] border-[#121413] dark:border-[#D8FF2A]'
                    : 'bg-white dark:bg-[#141715] border-ap-frame/15 dark:border-white/10 text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Step 2: Confirm Today's Workout -> Reveals Today's Workout Effort (RPE) */}
      <div className="space-y-2.5 pt-1 border-t border-ap-frame/10 dark:border-white/10">
        {!didTodayWorkout && !hasSyncedToday ? (
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <button
              type="button"
              data-testid="watchless-did-workout-btn"
              onClick={() => setDidTodayWorkout(true)}
              className="w-full sm:w-auto min-h-[44px] px-4 py-1.5 rounded-lg ap-btn-primary text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>I Did Today&apos;s Workout</span>
            </button>

            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="checkin-toggle-pain"
                aria-pressed={painDrawerOpen}
                onClick={() => setPainDrawerOpen((prev) => !prev)}
                className={`min-h-[44px] px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                  painDrawerOpen
                    ? 'ap-status-strained border border-rose-500/40'
                    : 'ap-btn-secondary'
                }`}
              >
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{painDrawerOpen ? 'Pain Flagged' : 'Flag Pain'}</span>
              </button>

              {!painDrawerOpen && (
                <button
                  type="button"
                  data-testid="checkin-submit-clear"
                  disabled={isSaving}
                  onClick={() => void submitCheckIn({ painFlag: false, applySwap: false })}
                  className="min-h-[44px] px-3.5 py-1.5 rounded-lg ap-btn-secondary text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Zap className="w-3.5 h-3.5 shrink-0" />
                  <span>{isSaving ? 'Saving...' : 'Save Sleep'}</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-2.5" data-testid="checkin-rpe-section">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-2xs font-mono font-bold uppercase tracking-wider text-ap-ink dark:text-ap-chalk">
                Today&apos;s Workout Effort (RPE)
                {todayPlanned?.locationName ? ` · ${todayPlanned.locationName}` : ''}
              </span>
              {!hasSyncedToday && (
                <button
                  type="button"
                  onClick={() => setDidTodayWorkout(false)}
                  className="text-2xs font-semibold text-ap-muted dark:text-ap-muted-dark hover:underline cursor-pointer"
                >
                  Not completed yet
                </button>
              )}
            </div>

            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div
                role="group"
                aria-label="Select today's workout effort RPE"
                className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 flex-1"
              >
                {RPE_PRESETS.map((preset) => {
                  const active = selectedRpe === preset.rpe;
                  return (
                    <button
                      key={preset.rpe}
                      type="button"
                      data-testid={`checkin-rpe-${preset.rpe}`}
                      aria-pressed={active}
                      onClick={() => setSelectedRpe(preset.rpe)}
                      className={`min-h-[44px] px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-between gap-1.5 cursor-pointer transition-colors border ${
                        active
                          ? 'bg-[#121413] text-[#F6F3EC] dark:bg-[#D8FF2A] dark:text-[#121413] border-[#121413] dark:border-[#D8FF2A]'
                          : 'ap-card-inset border-transparent text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white'
                      }`}
                    >
                      <span>{preset.label}</span>
                      <span className="font-mono text-2xs opacity-80">{preset.hint}</span>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  data-testid="checkin-toggle-pain"
                  aria-pressed={painDrawerOpen}
                  onClick={() => setPainDrawerOpen((prev) => !prev)}
                  className={`min-h-[44px] px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                    painDrawerOpen
                      ? 'ap-status-strained border border-rose-500/40'
                      : 'ap-btn-secondary'
                  }`}
                >
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>{painDrawerOpen ? 'Pain Flagged' : 'Flag Pain'}</span>
                </button>

                {!painDrawerOpen && (
                  <button
                    type="button"
                    data-testid="checkin-submit-clear"
                    disabled={isSaving}
                    onClick={() =>
                      void submitCheckIn({
                        painFlag: false,
                        applySwap: false,
                        logWatchless: !hasSyncedToday,
                      })
                    }
                    className="min-h-[44px] px-4 py-1.5 rounded-lg ap-btn-primary text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Zap className="w-3.5 h-3.5 shrink-0" />
                    <span>{isSaving ? 'Saving...' : 'Save Check-In'}</span>
                  </button>
                )}
              </div>
            </div>

            {!hasSyncedToday && (
              <input
                type="text"
                data-testid="checkin-workout-location-input"
                value={customLocationNote}
                onChange={(e) => setCustomLocationNote(e.target.value)}
                placeholder={
                  todayPlanned?.locationName
                    ? `Where you ran (default: ${todayPlanned.locationName})`
                    : 'Optional run location or note (e.g. Bramhall Park · 6mi total)'
                }
                aria-label="Workout location or distance note"
                className="w-full min-h-[44px] sm:min-h-[38px] rounded-lg border border-stone-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-3 text-sm sm:text-xs text-ap-ink dark:text-ap-chalk"
              />
            )}
          </div>
        )}
      </div>

      {/* Embedded MD / PT / Injury Status Update (Lives inside Daily Check-In on Athlete Home) */}
      {activeTeam && (
        <div className="pt-2 border-t border-ap-frame/10 dark:border-white/10 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-2xs font-semibold text-ap-muted dark:text-ap-muted-dark">
              Have a doctor or PT return-to-play note?
            </span>
            <button
              type="button"
              data-testid="checkin-injury-update-toggle"
              aria-expanded={showInjuryUpdate}
              onClick={() => setShowInjuryUpdate((v) => !v)}
              className="ap-btn-secondary min-h-[44px] sm:!min-h-[36px] px-2.5 text-2xs font-bold cursor-pointer"
            >
              {showInjuryUpdate ? 'Close Clearance Form' : 'Share MD / PT Clearance'}
            </button>
          </div>

          {injuryFeedback && (
            <div
              role="status"
              data-testid="checkin-injury-feedback"
              className="rounded-xl ap-status-prime px-3 py-1.5 text-2xs font-semibold"
            >
              {injuryFeedback}
            </div>
          )}

          {showInjuryUpdate && (
            <form
              data-testid="checkin-injury-update-form"
              onSubmit={async (e) => {
                e.preventDefault();
                const targetMemId =
                  activeTeam.myMembershipId ||
                  activeTeam.memberships.find((m) => m.role === 'ATHLETE')?.membershipId;
                if (!targetMemId) return;
                setSavingInjury(true);
                setInjuryFeedback(null);
                const isNonStaffMember =
                  activeTeam.myRole === 'ATHLETE' || activeTeam.myRole === 'PARENT_FOLLOWER';
                const requestingClearanceAsNonStaff =
                  isNonStaffMember && injuryStage === 'CLEARED';
                try {
                  if (isDemoTeam) {
                    const updatedTeam: TeamSummaryWithRole = {
                      ...activeTeam,
                      injuryCases: [
                        {
                          id: `inj-self-${Date.now()}`,
                          teamId: activeTeam.brand.teamId,
                          membershipId: targetMemId,
                          athleteName:
                            activeTeam.memberships.find((m) => m.membershipId === targetMemId)
                              ?.invitedName || 'Athlete',
                          bodyRegion: injuryRegion,
                          severity: injuryStage === 'OUT' ? 'HIGH' : 'MODERATE',
                          rtpStage: requestingClearanceAsNonStaff ? 'LIMITED' : injuryStage,
                          restrictions: injuryNote.trim() || 'Shared via Daily Check-In.',
                          coachGuidance: `Reported via ${injurySource.replace(/_/g, ' ')}`,
                          reportedBySource: injurySource,
                          ...(requestingClearanceAsNonStaff
                            ? {
                                pendingClearanceNote:
                                  injuryNote.trim() || 'Clearance requested via Daily Check-In.',
                              }
                            : {}),
                          updatedAt: new Date().toISOString(),
                          createdAt: new Date().toISOString(),
                        },
                        ...(activeTeam.injuryCases || []).filter(
                          (c) => c.membershipId !== targetMemId
                        ),
                      ],
                    };
                    onTeamsUpdated?.(
                      myTeams.map((t) =>
                        t.brand.teamId === updatedTeam.brand.teamId ? updatedTeam : t
                      ),
                      updatedTeam.brand.teamId
                    );
                  } else {
                    const resp = await upsertTeamInjuryCaseApi(activeTeam.brand.teamId, {
                      membershipId: targetMemId,
                      bodyRegion: injuryRegion,
                      severity: injuryStage === 'OUT' ? 'HIGH' : 'MODERATE',
                      rtpStage: injuryStage,
                      restrictions: injuryNote.trim() || 'Shared via Daily Check-In.',
                      coachGuidance: `Reported via ${injurySource.replace(/_/g, ' ')}`,
                      reportedBySource: injurySource,
                    });
                    if (resp.teams && resp.teams.length > 0) {
                      onTeamsUpdated?.(resp.teams, activeTeam.brand.teamId);
                    } else if (resp.team) {
                      const nextTeams =
                        myTeams.length > 0
                          ? myTeams.map((t) =>
                              t.brand.teamId === resp.team!.brand.teamId ? resp.team! : t
                            )
                          : [resp.team];
                      onTeamsUpdated?.(nextTeams, resp.team.brand.teamId);
                    }
                  }
                  setInjuryFeedback(
                    requestingClearanceAsNonStaff
                      ? 'Clearance note shared — Coach/AT will confirm medical clearance'
                      : 'Injury / MD / PT status update shared with coaches ✓'
                  );
                  setInjuryNote('');
                  setShowInjuryUpdate(false);
                } catch (err) {
                  setInjuryFeedback(
                    err instanceof Error ? err.message : 'Unable to save injury update.'
                  );
                } finally {
                  setSavingInjury(false);
                }
              }}
              className="rounded-xl ap-card-inset p-3 space-y-2 text-xs"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <select
                  aria-label="Injury update source"
                  data-testid="checkin-injury-source-select"
                  value={injurySource}
                  onChange={(e) => setInjurySource(e.target.value as TeamInjurySourceRole)}
                  className="min-h-[44px] sm:min-h-[36px] rounded-lg border border-stone-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-2 font-semibold"
                >
                  <option value="ATHLETE">Athlete Self-Report</option>
                  <option value="PARENT_GUARDIAN">Parent / Guardian</option>
                  <option value="MD_DOCTOR">MD / Doctor Consult</option>
                  <option value="PHYSICAL_THERAPIST">Physical Therapist (PT)</option>
                </select>
                <select
                  aria-label="Injury body area"
                  value={injuryRegion}
                  onChange={(e) =>
                    setInjuryRegion(
                      e.target.value as
                        | 'SHIN'
                        | 'KNEE'
                        | 'HAMSTRING'
                        | 'ANKLE'
                        | 'ACHILLES'
                        | 'FOOT'
                        | 'HIP'
                        | 'OTHER'
                    )
                  }
                  className="min-h-[44px] sm:min-h-[36px] rounded-lg border border-stone-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-2 font-semibold"
                >
                  <option value="SHIN">Shin</option>
                  <option value="KNEE">Knee</option>
                  <option value="HAMSTRING">Hamstring</option>
                  <option value="ANKLE">Ankle</option>
                  <option value="ACHILLES">Achilles</option>
                  <option value="FOOT">Foot</option>
                  <option value="HIP">Hip</option>
                  <option value="OTHER">Other</option>
                </select>
                <select
                  aria-label="Activity status"
                  value={injuryStage}
                  onChange={(e) => setInjuryStage(e.target.value as TeamInjuryRtpStage)}
                  className="min-h-[44px] sm:min-h-[36px] rounded-lg border border-stone-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-2 font-semibold"
                >
                  <option value="OUT">Out (No Practice / Meets)</option>
                  <option value="MODIFIED">Modified / Cross-Training</option>
                  <option value="LIMITED">Limited Return</option>
                  <option value="CLEARED">Cleared by MD / PT</option>
                </select>
              </div>
              {injuryStage === 'CLEARED' &&
                (activeTeam.myRole === 'ATHLETE' || activeTeam.myRole === 'PARENT_FOLLOWER') && (
                  <p className="text-2xs text-amber-800 dark:text-amber-300 font-medium">
                    Clearance notes shared here notify your Coach / Athletic Trainer to confirm medical clearance.
                  </p>
                )}
              <input
                type="text"
                data-testid="checkin-injury-note-input"
                value={injuryNote}
                onChange={(e) => setInjuryNote(e.target.value)}
                placeholder="MD / PT instructions or clearance note (e.g. Cleared for easy jogs only)"
                className="w-full min-h-[44px] sm:min-h-[36px] rounded-lg border border-stone-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-2.5"
              />
              <button
                type="submit"
                disabled={savingInjury}
                data-testid="checkin-injury-submit-btn"
                className="ap-btn-primary min-h-[44px] sm:!min-h-[36px] px-3.5 text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {savingInjury ? 'Saving…' : 'Share Status with Coaches'}
              </button>
            </form>
          )}
        </div>
      )}

      {/* Conditional Safe-Sport Body-Area Picker & Auto Safety Swap Drawer */}
      {showSafetyPanel && (
        <div className="rounded-xl ap-card-inset p-3.5 space-y-3">
          {painDrawerOpen && (
            <div className="space-y-2">
              <div className="text-2xs font-mono font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                Pinpoint Tightness / Pain Area (Coach Safety Signal)
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {PAIN_AREAS.map((area) => {
                  const selected = painArea === area.id;
                  return (
                    <button
                      key={area.id}
                      type="button"
                      data-testid={`checkin-pain-${area.id}`}
                      aria-pressed={selected}
                      onClick={() => setPainArea(area.id)}
                      className={`min-h-[44px] sm:min-h-[34px] px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                        selected
                          ? 'bg-ap-cobalt text-white dark:bg-ap-volt dark:text-ap-volt-ink'
                          : 'bg-white dark:bg-ap-carbon border border-stone-200 dark:border-ap-edge text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {area.label}
                    </button>
                  );
                })}
              </div>
              <input
                type="text"
                maxLength={120}
                value={sorenessNote}
                onChange={(e) => setSorenessNote(e.target.value)}
                placeholder="Optional note (e.g., tight left shin on track turns)"
                aria-label="Optional soreness note"
                className="w-full min-h-[44px] rounded-xl border border-stone-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-3 py-1.5 text-xs text-slate-900 dark:text-white"
              />
            </div>
          )}

          <div
            data-testid="checkin-safety-swap-preview"
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2 border-t border-stone-200/80 dark:border-white/10"
          >
            <div className="flex items-start gap-2 text-xs min-w-0">
              <Shield className="w-4 h-4 ap-text-brand shrink-0 mt-0.5" weight="duotone" />
              <div className="space-y-0.5">
                <div className="font-bold text-slate-900 dark:text-white flex flex-wrap items-center gap-1.5">
                  <span>
                    {swapEval.shouldSwap && swapEval.targetEvent
                      ? `Auto Safety Swap Ready (${swapEval.targetEvent.date.slice(0, 10)})`
                      : 'Coach Safety Flag Ready'}
                  </span>
                  {swapEval.shouldSwap && swapEval.replacementEventInput && (
                    <span className="px-1.5 py-0.5 rounded font-mono text-2xs ap-status-prime">
                      Run → Z2
                    </span>
                  )}
                </div>
                <div className="text-2xs text-slate-600 dark:text-slate-300">
                  {swapEval.shouldSwap && swapEval.replacementEventInput
                    ? `Converts "${swapEval.targetEvent?.name}" into ${swapEval.replacementEventInput.name} (~${swapEval.replacementEventInput.plannedLoad} TSS).`
                    : 'Logs check-in and flags elevated soreness/strain in Coach Execution Digest.'}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {swapEval.shouldSwap && swapEval.replacementEventInput && (
                <button
                  type="button"
                  data-testid="checkin-submit-no-swap"
                  disabled={isSaving}
                  onClick={() => void submitCheckIn({ painFlag: painDrawerOpen, applySwap: false })}
                  className="min-h-[44px] px-3 py-1.5 rounded-xl ap-btn-secondary text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Sliders className="w-3.5 h-3.5" />
                  <span>Keep Original Plan</span>
                </button>
              )}
              <button
                type="button"
                data-testid="checkin-submit-pain-swap"
                disabled={isSaving}
                onClick={() =>
                  void submitCheckIn({
                    painFlag: painDrawerOpen,
                    applySwap: Boolean(swapEval.replacementEventInput),
                  })
                }
                className="min-h-[44px] px-4 py-1.5 rounded-xl ap-btn-primary text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {isSaving
                  ? 'Saving...'
                  : swapEval.shouldSwap && swapEval.replacementEventInput
                    ? 'Log & Swap to Low-Impact'
                    : 'Save Pain Flag'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
