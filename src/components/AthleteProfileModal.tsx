import React, { useEffect, useId, useRef, useState } from 'react';
import {
  Activity,
  Bike,
  Check,
  Footprints,
  Heart,
  RefreshCw,
  Scale,
  Shield,
  Sliders,
  Trophy,
  UserCheck,
  Waves,
  X,
  Zap,
} from "./icons/PhosphorIcons";
import {
  AthleteProfile,
  DistanceUnit,
  ScholasticDivision,
  TeamSummaryWithRole,
  ThresholdHistoryEntry,
  UnifiedWellnessDay,
} from '../types';
import { StudentAthleteProfileCard } from './athlete/StudentAthleteProfileCard';
import { useModalDialog } from '../hooks/useModalDialog';
import { getLocalDateIso } from '../physiology/stravaLoadCalibration';
import { resolveAthleteAgeTier } from '../physiology/ageAndComplianceEngine';
import {
  buildCompleteAthleteProfile,
  buildHrZonesFromCeilings,
  buildPowerZonesFromCeilings,
} from '../utils/telemetryStorage';
import {
  DEFAULT_SWIM_CSS_SECS_PER_100M,
  buildSwimPaceZones,
  formatSwimClockInput,
  formatSwimPacePer100,
  parseSwimClockInput,
} from '../physiology/swimZones';

interface AthleteProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  athleteProfile: AthleteProfile;
  latestWellness?: UnifiedWellnessDay;
  distanceUnit: DistanceUnit;
  intervalsConnected: boolean;
  isSyncingProfile: boolean;
  onSyncProfileFromRemote: () => Promise<void>;
  onSaveProfileOverride: (updated: AthleteProfile) => Promise<void>;
  onOpenOfficialRaceModal?: () => void;
  activeTeam?: TeamSummaryWithRole | null;
  myTeams?: TeamSummaryWithRole[];
  userEmail?: string;
  onTeamsUpdated?: (teams: TeamSummaryWithRole[], activeId?: string | null) => void;
  onOpenDataSources?: () => void;
}

export function parsePaceInputToSecsPerKm(
  raw: string,
  unit: DistanceUnit
): number | null {
  const cleaned = String(raw || '')
    .trim()
    .replace(/\/(mi|km)$/i, '')
    .trim();
  if (!cleaned) return null;
  let totalUnitSecs = NaN;
  if (cleaned.includes(':')) {
    const parts = cleaned.split(':').map((p) => Number(p.trim()));
    if (parts.length === 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
      totalUnitSecs = parts[0] * 60 + parts[1];
    }
  } else {
    const num = Number(cleaned);
    if (Number.isFinite(num) && num > 0) {
      totalUnitSecs = num < 30 ? num * 60 : num;
    }
  }
  if (!Number.isFinite(totalUnitSecs) || totalUnitSecs <= 0) return null;
  const secsPerKm =
    unit === 'mi'
      ? Number((totalUnitSecs / 1.60934).toFixed(1))
      : Math.round(totalUnitSecs);
  return Math.max(130, Math.min(600, secsPerKm));
}

export function formatPaceSecsForInput(secsPerKm: number, unit: DistanceUnit): string {
  const unitSecs = unit === 'mi' ? secsPerKm * 1.60934 : secsPerKm;
  const clamped = Math.max(130, Math.min(960, Math.round(unitSecs)));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const AthleteProfileModal: React.FC<AthleteProfileModalProps> = ({
  isOpen,
  onClose,
  athleteProfile,
  latestWellness,
  distanceUnit,
  intervalsConnected,
  isSyncingProfile,
  onSyncProfileFromRemote,
  onSaveProfileOverride,
  onOpenOfficialRaceModal,
  activeTeam = null,
  myTeams = [],
  userEmail,
  onTeamsUpdated,
  onOpenDataSources,
}) => {
  const [showAdvancedZonesForStudent, setShowAdvancedZonesForStudent] = useState(false);
  const [primarySport, setPrimarySport] = useState<AthleteProfile['primarySport']>(
    athleteProfile.primarySport || 'Running'
  );
  const [zoneTableTab, setZoneTableTab] = useState<'RUNNING_PACE' | 'CYCLING_POWER'>(() =>
    athleteProfile.primarySport === 'Cycling' ? 'CYCLING_POWER' : 'RUNNING_PACE'
  );
  const [hrTab, setHrTab] = useState<'CYCLING' | 'RUNNING' | 'SWIMMING'>(() =>
    athleteProfile.primarySport === 'Cycling'
      ? 'CYCLING'
      : athleteProfile.primarySport === 'Swimming'
        ? 'SWIMMING'
        : 'RUNNING'
  );
  const [sportFieldsFilter, setSportFieldsFilter] = useState<
    'ALL' | 'RUNNING' | 'CYCLING' | 'SWIMMING'
  >('ALL');
  const [savedToast, setSavedToast] = useState<string | null>(null);
  const [pendingDeleteHistoryId, setPendingDeleteHistoryId] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const fieldId = useId();

  useModalDialog({
    isOpen,
    onClose,
    dialogRef,
  });

  // Editable form state synced with athleteProfile prop
  const [weightKg, setWeightKg] = useState<number>(athleteProfile.weightKg);
  const [restingHr, setRestingHr] = useState<number>(athleteProfile.restingHr);
  const [vo2MaxCycling, setVo2MaxCycling] = useState<number>(athleteProfile.vo2MaxCycling);
  const [vo2MaxRunning, setVo2MaxRunning] = useState<number>(athleteProfile.vo2MaxRunning);
  const [ftp, setFtp] = useState<number>(athleteProfile.ftp);
  const [indoorFtp, setIndoorFtp] = useState<number>(athleteProfile.indoorFtp);
  const [wPrime, setWPrime] = useState<number>(athleteProfile.wPrime);
  const [pMax, setPMax] = useState<number>(athleteProfile.pMax);
  const [lthr, setLthr] = useState<number>(athleteProfile.lthr);
  const [maxHr, setMaxHr] = useState<number>(athleteProfile.maxHr);
  const [runFtp, setRunFtp] = useState<number>(athleteProfile.runFtp);
  const [runLthr, setRunLthr] = useState<number>(athleteProfile.runLthr);
  const [runMaxHr, setRunMaxHr] = useState<number>(athleteProfile.runMaxHr);
  const [thresholdPaceSecsPerKm, setThresholdPaceSecsPerKm] = useState<number>(
    athleteProfile.thresholdPaceSecsPerKm
  );
  const [ltPaceInput, setLtPaceInput] = useState<string>(() =>
    formatPaceSecsForInput(athleteProfile.thresholdPaceSecsPerKm, distanceUnit)
  );
  const [swimCssSecsPer100m, setSwimCssSecsPer100m] = useState<number>(
    athleteProfile.swimCssSecsPer100m || DEFAULT_SWIM_CSS_SECS_PER_100M
  );
  const [swimCssInput, setSwimCssInput] = useState<string>(() =>
    formatSwimClockInput(
      athleteProfile.swimCssSecsPer100m || DEFAULT_SWIM_CSS_SECS_PER_100M,
      distanceUnit
    )
  );
  const [effectiveDate, setEffectiveDate] = useState<string>(() =>
    getLocalDateIso()
  );
  const [thresholdHistory, setThresholdHistory] = useState<ThresholdHistoryEntry[]>(
    athleteProfile.thresholdHistory || []
  );
  const [safeSportHideWeight, setSafeSportHideWeight] = useState<boolean>(
    Boolean(athleteProfile.safeSportHideWeight)
  );
  const [birthMonthYear, setBirthMonthYear] = useState<string>(
    athleteProfile.birthMonthYear || ''
  );
  const [academicDivision, setAcademicDivision] = useState<ScholasticDivision>(
    athleteProfile.academicDivision || 'CLUB_OPEN'
  );
  const [competitionGender, setCompetitionGender] = useState<'MEN' | 'WOMEN'>(
    athleteProfile.competitionGender || 'MEN'
  );
  const [ferritinInput, setFerritinInput] = useState<string>(
    athleteProfile.ferritinNgMl ? String(athleteProfile.ferritinNgMl) : ''
  );

  useEffect(() => {
    setWeightKg(athleteProfile.weightKg);
    setRestingHr(athleteProfile.restingHr);
    setVo2MaxCycling(athleteProfile.vo2MaxCycling);
    setVo2MaxRunning(athleteProfile.vo2MaxRunning);
    setFtp(athleteProfile.ftp);
    setIndoorFtp(athleteProfile.indoorFtp);
    setWPrime(athleteProfile.wPrime);
    setPMax(athleteProfile.pMax);
    setLthr(athleteProfile.lthr);
    setMaxHr(athleteProfile.maxHr);
    setRunFtp(athleteProfile.runFtp);
    setRunLthr(athleteProfile.runLthr);
    setRunMaxHr(athleteProfile.runMaxHr);
    setThresholdPaceSecsPerKm(athleteProfile.thresholdPaceSecsPerKm);
    setLtPaceInput(formatPaceSecsForInput(athleteProfile.thresholdPaceSecsPerKm, distanceUnit));
    const nextCss = athleteProfile.swimCssSecsPer100m || DEFAULT_SWIM_CSS_SECS_PER_100M;
    setSwimCssSecsPer100m(nextCss);
    setSwimCssInput(formatSwimClockInput(nextCss, distanceUnit));
    setThresholdHistory(athleteProfile.thresholdHistory || []);
    setSafeSportHideWeight(Boolean(athleteProfile.safeSportHideWeight));
    setBirthMonthYear(athleteProfile.birthMonthYear || '');
    setPrimarySport(athleteProfile.primarySport || 'Running');
    setAcademicDivision(athleteProfile.academicDivision || 'CLUB_OPEN');
    setCompetitionGender(athleteProfile.competitionGender || 'MEN');
    setFerritinInput(athleteProfile.ferritinNgMl ? String(athleteProfile.ferritinNgMl) : '');
  }, [athleteProfile, distanceUnit]);

  if (!isOpen) return null;

  const livePowerCeilings = athleteProfile.powerZones.map((z) => z.maxPct);
  const livePowerNames = athleteProfile.powerZones.map((z) => z.name);
  const previewPowerZones = buildPowerZonesFromCeilings(
    ftp,
    indoorFtp,
    livePowerCeilings,
    livePowerNames
  );

  const previewBikeHrZones =
    lthr === athleteProfile.lthr && maxHr === athleteProfile.maxHr
      ? athleteProfile.hrZones
      : buildHrZonesFromCeilings(lthr, maxHr);

  const previewRunHrZones =
    runLthr === athleteProfile.runLthr && runMaxHr === athleteProfile.runMaxHr
      ? athleteProfile.runHrZones
      : buildHrZonesFromCeilings(runLthr, runMaxHr);

  const previewSwimZones = buildSwimPaceZones(swimCssSecsPer100m);

  const profileAgeTier = resolveAthleteAgeTier({
    birthMonthYear: birthMonthYear || undefined,
  });
  const persistedAgeTier = resolveAthleteAgeTier({
    birthMonthYear: athleteProfile.birthMonthYear || undefined,
  });
  const isMinorAgeLocked = profileAgeTier.isMinorU18 || persistedAgeTier.isMinorU18;
  const isPersistedMinorDobLocked = persistedAgeTier.isMinorU18 && Boolean(athleteProfile.birthMonthYear);
  const effectiveSafeSportHideWeight = isMinorAgeLocked ? true : safeSportHideWeight;

  const safeWeightForWkg =
    !effectiveSafeSportHideWeight && weightKg > 0 ? Math.max(35, weightKg) : 0;
  const outdoorWkg = safeWeightForWkg > 0 ? (ftp / safeWeightForWkg).toFixed(2) : '—';
  const indoorWkg = safeWeightForWkg > 0 ? (indoorFtp / safeWeightForWkg).toFixed(2) : '—';
  const weightLbs = weightKg > 0 ? (weightKg * 2.20462).toFixed(1) : '—';

  const formatPace = (secsPerKm: number) => {
    const secs = distanceUnit === 'mi' ? secsPerKm * 1.60934 : secsPerKm;
    const m = Math.floor(secs / 60);
    const s = Math.round(secs % 60);
    return `${m}:${String(s === 60 ? 0 : s).padStart(2, '0')}/${distanceUnit}`;
  };

  const handlePullFromRemote = async () => {
    setSavedToast(null);
    await onSyncProfileFromRemote();
    setSavedToast('Synced latest thresholds, zones & weight from Intervals.icu & Garmin!');
    window.setTimeout(() => setSavedToast(null), 4000);
  };

  const handleSaveManual = async (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedPaceSecsPerKm =
      parsePaceInputToSecsPerKm(ltPaceInput, distanceUnit) ?? thresholdPaceSecsPerKm;
    setThresholdPaceSecsPerKm(resolvedPaceSecsPerKm);
    setLtPaceInput(formatPaceSecsForInput(resolvedPaceSecsPerKm, distanceUnit));
    const resolvedSwimCssSecs =
      parseSwimClockInput(swimCssInput, distanceUnit) ?? swimCssSecsPer100m;
    setSwimCssSecsPer100m(resolvedSwimCssSecs);
    setSwimCssInput(formatSwimClockInput(resolvedSwimCssSecs, distanceUnit));
    const cleanEffDate = (effectiveDate || getLocalDateIso()).slice(0, 10);
    const nextEntry: ThresholdHistoryEntry = {
      id: `th-${cleanEffDate}`,
      effectiveDate: cleanEffDate,
      ftp,
      indoorFtp,
      lthr,
      runLthr,
      thresholdPaceSecsPerKm: resolvedPaceSecsPerKm,
      weightKg,
    };
    const mergedHistory = [
      ...thresholdHistory.filter((h) => h.effectiveDate.slice(0, 10) !== cleanEffDate),
      nextEntry,
    ].sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate));
    setThresholdHistory(mergedHistory);

    const updated = buildCompleteAthleteProfile(
      {
        ...athleteProfile,
        primarySport,
        weightKg,
        restingHr,
        vo2MaxCycling,
        vo2MaxRunning,
        ftp,
        indoorFtp,
        wPrime,
        pMax,
        lthr,
        maxHr,
        runFtp,
        runLthr,
        runMaxHr,
        thresholdPaceSecsPerKm: resolvedPaceSecsPerKm,
        swimCssSecsPer100m: resolvedSwimCssSecs,
        swimZones: buildSwimPaceZones(resolvedSwimCssSecs),
        powerZones: previewPowerZones,
        hrZones: previewBikeHrZones,
        runHrZones: previewRunHrZones,
        thresholdHistory: mergedHistory,
        safeSportHideWeight: effectiveSafeSportHideWeight,
        birthMonthYear: birthMonthYear.trim() || undefined,
        academicDivision,
        competitionGender,
        ferritinNgMl:
          ferritinInput.trim() && Number(ferritinInput) > 0
            ? Number(ferritinInput)
            : undefined,
        source: 'CUSTOM_OVERRIDE',
        lastSyncedAt: new Date().toISOString(),
      },
      latestWellness
    );
    await onSaveProfileOverride(updated);
    setSavedToast(
      `Saved thresholds effective ${cleanEffDate} — historical TSS prior to ${cleanEffDate} remains protected.`
    );
    window.setTimeout(() => setSavedToast(null), 4000);
  };

  const handleDeleteHistoryEntry = async (entryId: string) => {
    const next = thresholdHistory.filter((h) => h.id !== entryId);
    setThresholdHistory(next);
    const updated = buildCompleteAthleteProfile(
      {
        ...athleteProfile,
        thresholdHistory: next,
        source: 'CUSTOM_OVERRIDE',
      },
      latestWellness
    );
    await onSaveProfileOverride(updated);
  };

  if (activeTeam?.myRole === 'ATHLETE' && !showAdvancedZonesForStudent) {
    return (
      <div
        className="fixed inset-0 z-50 bg-[#070F0B]/82 flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
        onClick={onClose}
      >
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label="My Athlete Profile"
          className="w-full max-w-xl rounded-2xl liquid-glass border border-ap-frame/15 dark:border-white/15 p-5 space-y-4 shadow-2xl my-auto max-h-[90vh] overflow-y-auto"
          onClick={(e) => e.stopPropagation()}
        >
          <StudentAthleteProfileCard
            athleteProfile={athleteProfile}
            userEmail={userEmail}
            activeTeam={activeTeam}
            myTeams={myTeams}
            onTeamsUpdated={onTeamsUpdated}
            onOpenDataSources={onOpenDataSources}
            onSwitchToAdvancedZones={() => setShowAdvancedZonesForStudent(true)}
            onClose={onClose}
          />
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-[#070F0B]/82 flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="thresh-athlete-profile-title"
        className="w-full max-w-5xl rounded-2xl liquid-glass border border-slate-200/80 dark:border-slate-700/80 p-5 sm:p-6 space-y-5 shadow-2xl my-auto max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header — × pinned top-right, zero stacked eyebrow */}
        <div className="space-y-3 border-b border-[var(--ap-card-border)] pb-4">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="thresh-athlete-profile-title"
                  className="text-lg sm:text-xl font-extrabold text-ap-ink dark:text-ap-chalk"
                >
                  {athleteProfile.name} · Pace, FTP &amp; Sport Zones
                </h2>
                <span className="px-2 py-0.5 rounded-md ap-status-prime font-mono text-2xs font-bold">
                  {athleteProfile.source === 'CUSTOM_OVERRIDE'
                    ? 'Custom Calibrated'
                    : athleteProfile.source === 'INTERVALS_GARMIN'
                      ? 'Synced Profile'
                      : 'Calibrated Baseline'}
                </span>
              </div>
              <p className="text-xs text-ap-muted dark:text-ap-muted-dark">
                Directly powers your daily workout targets, calendar effort zones, pace/power curves, and race predictions.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-ap-muted dark:text-ap-muted-dark hover:bg-[#EDE9DF] dark:hover:bg-ap-turf transition-colors cursor-pointer shrink-0"
              aria-label="Close Athlete Profile modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <label
                htmlFor={`${fieldId}-primary-sport`}
                className="text-2xs font-mono font-bold uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark"
              >
                Primary Sport:
              </label>
              <select
                id={`${fieldId}-primary-sport`}
                data-testid="profile-primary-sport-select"
                value={primarySport}
                onChange={(e) => {
                  const next = e.target.value as AthleteProfile['primarySport'];
                  setPrimarySport(next);
                  setZoneTableTab(next === 'Cycling' ? 'CYCLING_POWER' : 'RUNNING_PACE');
                  setHrTab(next === 'Cycling' ? 'CYCLING' : next === 'Swimming' ? 'SWIMMING' : 'RUNNING');
                }}
                className="min-h-[36px] rounded-lg border border-[var(--ap-card-border)] bg-white dark:bg-ap-turf px-2.5 py-1 text-xs font-semibold text-ap-ink dark:text-ap-chalk cursor-pointer"
              >
                <option value="Running">Running (Road / Track / XC)</option>
                <option value="Cycling">Cycling (Road / Gravel / Trainer)</option>
                <option value="Triathlon">Triathlon (Swim / Bike / Run)</option>
                <option value="Hybrid">Hybrid (Run + Bike Cross-Train)</option>
                <option value="Swimming">Swimming</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {onOpenOfficialRaceModal &&
                Boolean(activeTeam) &&
                primarySport !== 'Cycling' &&
                primarySport !== 'Swimming' && (
                  <button
                    type="button"
                    data-testid="profile-import-tfrrs-prs-btn"
                    onClick={onOpenOfficialRaceModal}
                    className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg ap-btn-secondary px-3 py-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer"
                  >
                    <Trophy className="w-3.5 h-3.5 text-amber-500" />
                    <span>Import TFRRS / Athletic.net PRs</span>
                  </button>
                )}
              <button
                type="button"
                onClick={handlePullFromRemote}
                disabled={isSyncingProfile}
                className="min-h-[36px] inline-flex items-center gap-2 rounded-lg ap-btn-primary disabled:opacity-60 px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncingProfile ? 'animate-spin' : ''}`} />
                <span>
                  {isSyncingProfile
                    ? 'Syncing Profile & Zones...'
                    : 'Sync Latest Profile & Zones'}
                </span>
              </button>
            </div>
          </div>
        </div>

        {savedToast && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-xl ap-status-prime px-3.5 py-2.5 text-xs font-medium flex items-center gap-2"
          >
            <Check className="w-4 h-4 shrink-0" />
            <span>{savedToast}</span>
          </div>
        )}

        {/* Top Summary KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="rounded-xl liquid-glass-subtle p-3 space-y-0.5">
            <div className="text-2xs text-slate-500 dark:text-slate-400 flex items-center gap-1">
              <Zap className="w-3 h-3 text-amber-500" />
              <span>Outdoor FTP</span>
            </div>
            <div className="text-lg font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">
              {ftp}W{' '}
              {!effectiveSafeSportHideWeight && safeWeightForWkg > 0 && (
                <span className="text-xs font-semibold text-ap-clay dark:text-ap-volt whitespace-nowrap">({outdoorWkg} W/kg)</span>
              )}
            </div>
            <div className="text-2xs font-mono text-slate-600 dark:text-slate-400">
              eFTP {athleteProfile.eFtp}W · W&apos; {(wPrime / 1000).toFixed(1)}kJ
            </div>
          </div>

          <div className="rounded-xl liquid-glass-subtle p-3 space-y-0.5">
            <div className="text-2xs text-slate-500 dark:text-slate-400 flex items-center gap-1">
              <Bike className="w-3 h-3 text-indigo-500" />
              <span>Indoor Trainer FTP</span>
            </div>
            <div className="text-lg font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">
              {indoorFtp}W{' '}
              {!effectiveSafeSportHideWeight && safeWeightForWkg > 0 && (
                <span className="text-xs font-semibold text-ap-muted dark:text-ap-muted-dark whitespace-nowrap">({indoorWkg} W/kg)</span>
              )}
            </div>
            <div className="text-2xs font-mono text-slate-600 dark:text-slate-400">
              Sweet Spot {athleteProfile.sweetSpotMinPct}–{athleteProfile.sweetSpotMaxPct}%
            </div>
          </div>

          <div className="rounded-xl liquid-glass-subtle p-3 space-y-0.5">
            <div className="text-2xs text-slate-500 dark:text-slate-400 flex items-center gap-1">
              <Heart className="w-3 h-3 text-rose-500" />
              <span>Cycling LTHR / Max</span>
            </div>
            <div className="text-lg font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">
              {lthr} <span className="text-xs font-normal text-slate-600 dark:text-slate-400">/ {maxHr} bpm</span>
            </div>
            <div className="text-2xs font-mono text-slate-600 dark:text-slate-400">
              Resting HR {restingHr} bpm
            </div>
          </div>

          <div className={`rounded-xl liquid-glass-subtle p-3 space-y-0.5 ${primarySport === 'Running' ? 'order-2' : ''}`}>
            <div className="text-2xs text-slate-500 dark:text-slate-400 flex items-center gap-1">
              <Scale className="w-3 h-3 text-emerald-500" />
              <span>Body Weight</span>
            </div>
            <div className="text-lg font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">
              {effectiveSafeSportHideWeight
                ? 'Hidden'
                : distanceUnit === 'mi'
                  ? `${weightLbs} lbs`
                  : `${weightKg.toFixed(1)} kg`}
            </div>
            <div className="text-2xs font-mono text-slate-600 dark:text-slate-400">
              {effectiveSafeSportHideWeight
                ? 'Safe-Sport Shield ON'
                : distanceUnit === 'mi'
                  ? `${weightKg.toFixed(1)} kg`
                  : `${weightLbs} lbs`}
            </div>
          </div>

          <div className={`rounded-xl liquid-glass-subtle p-3 space-y-0.5 ${primarySport === 'Running' ? 'order-first' : ''}`}>
            <div className="text-2xs text-slate-500 dark:text-slate-400 flex items-center gap-1">
              <Footprints className="w-3 h-3 text-emerald-500" />
              <span>Run LT Pace &amp; FTP</span>
            </div>
            <div className="text-lg font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">
              {formatPace(thresholdPaceSecsPerKm)}
            </div>
            <div className="text-2xs font-mono text-slate-600 dark:text-slate-400">
              Run FTP {runFtp}W · LTHR {runLthr} bpm
            </div>
          </div>

          <div className={`rounded-xl liquid-glass-subtle p-3 space-y-0.5 ${primarySport === 'Running' ? 'order-1' : ''}`}>
            <div className="text-2xs text-slate-500 dark:text-slate-400 flex items-center gap-1">
              <Activity className="w-3 h-3 text-sky-500" />
              <span>VO2max</span>
            </div>
            <div className="text-lg font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">
              {primarySport === 'Running' ? (
                <>
                  {vo2MaxRunning}{' '}
                  <span className="text-xs font-normal text-slate-600 dark:text-slate-400">/ {vo2MaxCycling}</span>
                </>
              ) : (
                <>
                  {vo2MaxCycling}{' '}
                  <span className="text-xs font-normal text-slate-600 dark:text-slate-400">/ {vo2MaxRunning}</span>
                </>
              )}
            </div>
            <div className="text-2xs font-mono text-slate-600 dark:text-slate-400">
              {primarySport === 'Running' ? 'Run / Bike mL/kg/min' : 'Bike / Run mL/kg/min'}
            </div>
          </div>
        </div>

        {/* Editable Thresholds Form */}
        <form
          onSubmit={handleSaveManual}
          className="rounded-2xl bg-slate-50/80 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 p-4 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-200">
              <Sliders className="w-3.5 h-3.5 text-blue-500" />
              <span>Fine-Tune Thresholds &amp; Biometrics</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div
                data-testid="profile-sport-filter"
                role="group"
                aria-label="Filter threshold inputs by sport"
                className="flex items-center gap-0.5 p-0.5 rounded-xl liquid-capsule-track text-2xs font-semibold"
              >
                {(
                  [
                    { id: 'ALL', label: 'All' },
                    { id: 'RUNNING', label: 'Running' },
                    { id: 'CYCLING', label: 'Cycling' },
                    { id: 'SWIMMING', label: 'Swimming' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSportFieldsFilter(tab.id)}
                    className={`min-h-[34px] px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                      sportFieldsFilter === tab.id
                        ? 'ap-nav-volt-active'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <span className="text-2xs font-mono text-slate-600 dark:text-slate-400">
                {intervalsConnected ? 'Connected to Intervals.icu' : 'Local Calibration'}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 text-xs">
            <div>
              <label
                htmlFor={`${fieldId}-weight`}
                className="block text-2xs font-medium text-slate-600 dark:text-slate-300 mb-1"
              >
                {effectiveSafeSportHideWeight
                  ? 'Weight (Protected)'
                  : `Weight (${distanceUnit === 'mi' ? 'lbs' : 'kg'})`}
              </label>
              {effectiveSafeSportHideWeight ? (
                <div
                  id={`${fieldId}-weight`}
                  className="w-full min-h-[40px] rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1.5 font-mono text-2xs text-emerald-700 dark:text-emerald-300 flex items-center"
                >
                  Protected (Safe-Sport)
                </div>
              ) : (
                <input
                  id={`${fieldId}-weight`}
                  type="number"
                  step="0.1"
                  min={distanceUnit === 'mi' ? 80 : 35}
                  max={distanceUnit === 'mi' ? 350 : 160}
                  value={
                    distanceUnit === 'mi'
                      ? Number((weightKg * 2.20462).toFixed(1))
                      : Number(weightKg.toFixed(1))
                  }
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setWeightKg(distanceUnit === 'mi' ? Number((val / 2.20462).toFixed(2)) : val);
                  }}
                  className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-2.5 py-1.5 font-mono text-xs"
                />
              )}
            </div>

            <div>
              <label
                htmlFor={`${fieldId}-rhr`}
                className="block text-2xs font-medium text-slate-600 dark:text-slate-300 mb-1"
              >
                Resting HR (bpm)
              </label>
              <input
                id={`${fieldId}-rhr`}
                type="number"
                min={30}
                max={100}
                value={restingHr}
                onChange={(e) => setRestingHr(Number(e.target.value))}
                className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-2.5 py-1.5 font-mono text-xs"
              />
            </div>

            {(sportFieldsFilter === 'ALL' || sportFieldsFilter === 'CYCLING') && (
              <>
                <div>
                  <label
                    htmlFor={`${fieldId}-ftp`}
                    className="block text-2xs font-medium text-slate-600 dark:text-slate-300 mb-1"
                  >
                    Outdoor FTP (W)
                  </label>
                  <input
                    id={`${fieldId}-ftp`}
                    type="number"
                    min={100}
                    max={550}
                    value={ftp}
                    onChange={(e) => setFtp(Number(e.target.value))}
                    className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-2.5 py-1.5 font-mono text-xs"
                  />
                </div>

                <div>
                  <label
                    htmlFor={`${fieldId}-indoor-ftp`}
                    className="block text-2xs font-medium text-slate-600 dark:text-slate-300 mb-1"
                  >
                    Indoor Trainer FTP (W)
                  </label>
                  <input
                    id={`${fieldId}-indoor-ftp`}
                    type="number"
                    min={100}
                    max={550}
                    value={indoorFtp}
                    onChange={(e) => setIndoorFtp(Number(e.target.value))}
                    className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-2.5 py-1.5 font-mono text-xs"
                  />
                </div>

                <div>
                  <label
                    htmlFor={`${fieldId}-lthr`}
                    className="block text-2xs font-medium text-slate-600 dark:text-slate-300 mb-1"
                  >
                    Bike LTHR (bpm)
                  </label>
                  <input
                    id={`${fieldId}-lthr`}
                    type="number"
                    min={110}
                    max={210}
                    value={lthr}
                    onChange={(e) => setLthr(Number(e.target.value))}
                    className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-2.5 py-1.5 font-mono text-xs"
                  />
                </div>

                <div>
                  <label
                    htmlFor={`${fieldId}-max-hr`}
                    className="block text-2xs font-medium text-slate-600 dark:text-slate-300 mb-1"
                  >
                    Bike Max HR (bpm)
                  </label>
                  <input
                    id={`${fieldId}-max-hr`}
                    type="number"
                    min={130}
                    max={230}
                    value={maxHr}
                    onChange={(e) => setMaxHr(Number(e.target.value))}
                    className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-2.5 py-1.5 font-mono text-xs"
                  />
                </div>

                <div>
                  <label
                    htmlFor={`${fieldId}-wprime`}
                    className="block text-2xs font-medium text-slate-600 dark:text-slate-300 mb-1"
                  >
                    W&apos; Anaerobic (J)
                  </label>
                  <input
                    id={`${fieldId}-wprime`}
                    type="number"
                    step={500}
                    min={8000}
                    max={45000}
                    value={wPrime}
                    onChange={(e) => setWPrime(Number(e.target.value))}
                    className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-2.5 py-1.5 font-mono text-xs"
                  />
                </div>
              </>
            )}

            {(sportFieldsFilter === 'ALL' || sportFieldsFilter === 'RUNNING') && (
              <>
                <div>
                  <label
                    htmlFor={`${fieldId}-run-ftp`}
                    className="block text-2xs font-medium text-slate-600 dark:text-slate-300 mb-1"
                  >
                    Run FTP (W)
                  </label>
                  <input
                    id={`${fieldId}-run-ftp`}
                    type="number"
                    min={120}
                    max={550}
                    value={runFtp}
                    onChange={(e) => setRunFtp(Number(e.target.value))}
                    className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-2.5 py-1.5 font-mono text-xs"
                  />
                </div>

                <div>
                  <label
                    htmlFor={`${fieldId}-lt-pace`}
                    className="block text-2xs font-medium text-slate-600 dark:text-slate-300 mb-1"
                  >
                    Run LT Pace (/{distanceUnit})
                  </label>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label="Faster 5 seconds per kilometer"
                      onClick={() => {
                        const next = Math.max(130, thresholdPaceSecsPerKm - 5);
                        setThresholdPaceSecsPerKm(next);
                        setLtPaceInput(formatPaceSecsForInput(next, distanceUnit));
                      }}
                      className="min-h-[44px] sm:min-h-[40px] px-2 rounded-lg border border-slate-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon font-mono text-xs cursor-pointer"
                    >
                      -5s
                    </button>
                    <input
                      id={`${fieldId}-lt-pace`}
                      data-testid="profile-lt-pace-input"
                      type="text"
                      inputMode="text"
                      placeholder={distanceUnit === 'mi' ? '7:30' : '4:40'}
                      value={ltPaceInput}
                      onChange={(e) => {
                        setLtPaceInput(e.target.value);
                        const parsed = parsePaceInputToSecsPerKm(e.target.value, distanceUnit);
                        if (parsed !== null) {
                          setThresholdPaceSecsPerKm(parsed);
                        }
                      }}
                      onBlur={() => {
                        const parsed = parsePaceInputToSecsPerKm(ltPaceInput, distanceUnit);
                        const finalSecs = parsed ?? thresholdPaceSecsPerKm;
                        setThresholdPaceSecsPerKm(finalSecs);
                        setLtPaceInput(formatPaceSecsForInput(finalSecs, distanceUnit));
                      }}
                      className="w-full min-w-[64px] min-h-[44px] sm:min-h-[40px] rounded-lg border border-slate-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-2 py-1.5 font-mono text-xs text-center"
                      title="Enter Lactate Threshold pace in mm:ss (supports 3:30–16:00/mi)"
                    />
                    <button
                      type="button"
                      aria-label="Slower 5 seconds per kilometer"
                      onClick={() => {
                        const next = Math.min(600, thresholdPaceSecsPerKm + 5);
                        setThresholdPaceSecsPerKm(next);
                        setLtPaceInput(formatPaceSecsForInput(next, distanceUnit));
                      }}
                      className="min-h-[44px] sm:min-h-[40px] px-2 rounded-lg border border-slate-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon font-mono text-xs cursor-pointer"
                    >
                      +5s
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor={`${fieldId}-run-lthr`}
                    className="block text-2xs font-medium text-slate-600 dark:text-slate-300 mb-1"
                  >
                    Run LTHR (bpm)
                  </label>
                  <input
                    id={`${fieldId}-run-lthr`}
                    type="number"
                    min={110}
                    max={215}
                    value={runLthr}
                    onChange={(e) => setRunLthr(Number(e.target.value))}
                    className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-2.5 py-1.5 font-mono text-xs"
                  />
                </div>

                <div>
                  <label
                    htmlFor={`${fieldId}-run-max-hr`}
                    className="block text-2xs font-medium text-slate-600 dark:text-slate-300 mb-1"
                  >
                    Run Max HR (bpm)
                  </label>
                  <input
                    id={`${fieldId}-run-max-hr`}
                    type="number"
                    min={130}
                    max={230}
                    value={runMaxHr}
                    onChange={(e) => setRunMaxHr(Number(e.target.value))}
                    className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-2.5 py-1.5 font-mono text-xs"
                  />
                </div>
              </>
            )}

            {(sportFieldsFilter === 'ALL' || sportFieldsFilter === 'SWIMMING') && (
              <div>
                <label
                  htmlFor={`${fieldId}-swim-css`}
                  className="flex items-center gap-1 text-2xs font-medium text-slate-600 dark:text-slate-300 mb-1"
                >
                  <Waves className="w-3 h-3 text-teal-600 dark:text-teal-400" />
                  <span>Swim CSS (/{distanceUnit === 'mi' ? '100yd' : '100m'})</span>
                </label>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Faster 2 seconds per 100m"
                    onClick={() => {
                      const next = Math.max(60, swimCssSecsPer100m - 2);
                      setSwimCssSecsPer100m(next);
                      setSwimCssInput(formatSwimClockInput(next, distanceUnit));
                    }}
                    className="min-h-[44px] sm:min-h-[40px] px-2 rounded-lg border border-slate-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon font-mono text-xs cursor-pointer"
                  >
                    -2s
                  </button>
                  <input
                    id={`${fieldId}-swim-css`}
                    data-testid="profile-swim-css-input"
                    type="text"
                    inputMode="text"
                    placeholder={distanceUnit === 'mi' ? '1:40' : '1:50'}
                    value={swimCssInput}
                    onChange={(e) => {
                      setSwimCssInput(e.target.value);
                      const parsed = parseSwimClockInput(e.target.value, distanceUnit);
                      if (parsed !== null) {
                        setSwimCssSecsPer100m(parsed);
                      }
                    }}
                    onBlur={() => {
                      const parsed = parseSwimClockInput(swimCssInput, distanceUnit);
                      const finalSecs = parsed ?? swimCssSecsPer100m;
                      setSwimCssSecsPer100m(finalSecs);
                      setSwimCssInput(formatSwimClockInput(finalSecs, distanceUnit));
                    }}
                    className="w-full min-w-[60px] min-h-[44px] sm:min-h-[40px] rounded-lg border border-slate-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-2 py-1.5 font-mono text-xs text-center"
                    title="Critical Swim Speed pace in mm:ss (e.g. 1:50)"
                  />
                  <button
                    type="button"
                    aria-label="Slower 2 seconds per 100m"
                    onClick={() => {
                      const next = Math.min(240, swimCssSecsPer100m + 2);
                      setSwimCssSecsPer100m(next);
                      setSwimCssInput(formatSwimClockInput(next, distanceUnit));
                    }}
                    className="min-h-[44px] sm:min-h-[40px] px-2 rounded-lg border border-slate-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon font-mono text-xs cursor-pointer"
                  >
                    +2s
                  </button>
                </div>
              </div>
            )}

            <div className="col-span-full flex justify-end pt-1">
              <button
                type="submit"
                className="min-h-[40px] px-5 rounded-lg ap-btn-primary font-semibold text-xs whitespace-nowrap cursor-pointer"
              >
                Save &amp; Apply Zones
              </button>
            </div>
          </div>

          {/* Safe-Sport / RED-S Protection & Scholastic / Collegiate Settings (Collapsed by Default Unless Configured) */}
          <details
            open={effectiveSafeSportHideWeight || Boolean(ferritinInput)}
            className="pt-3 border-t border-slate-200 dark:border-slate-800 group"
          >
            <summary className="cursor-pointer list-none select-none flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200">
              <span>Advanced, Team &amp; Medical Settings (Safe-Sport, Division, Ferritin)</span>
              <span className="text-2xs font-mono text-slate-500">Toggle</span>
            </summary>
            <div className="pt-3 grid grid-cols-1 md:grid-cols-12 gap-3 items-center text-xs">
            <label
              className={`md:col-span-5 rounded-xl border border-emerald-500/30 bg-emerald-500/5 dark:bg-emerald-500/10 px-3 py-2.5 flex items-start justify-between gap-3 ${
                isMinorAgeLocked ? 'cursor-not-allowed opacity-90' : 'cursor-pointer'
              }`}
            >
              <div className="space-y-0.5">
                <div className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span>Safe-Sport / RED-S Protection (Hide Weight &amp; W/kg)</span>
                </div>
                <p className="text-2xs text-slate-600 dark:text-slate-300">
                  {isMinorAgeLocked
                    ? 'Locked ON for U18 athletes (Safe-Sport) while keeping pace, HR, and absolute watts active.'
                    : 'Masks body weight and W/kg across student-athlete views while keeping pace, HR, and absolute watts active.'}
                </p>
              </div>
              <input
                type="checkbox"
                checked={effectiveSafeSportHideWeight}
                disabled={isMinorAgeLocked}
                onChange={(e) => !isMinorAgeLocked && setSafeSportHideWeight(e.target.checked)}
                className="mt-1 accent-emerald-600 w-4 h-4 shrink-0"
              />
            </label>

            <div className="md:col-span-3">
              <label
                htmlFor={`${fieldId}-birth-month`}
                className="block text-2xs font-medium text-slate-600 dark:text-slate-300 mb-1"
              >
                Birth Month &amp; Year
              </label>
              <input
                id={`${fieldId}-birth-month`}
                data-testid="profile-birth-month-input"
                type="month"
                value={birthMonthYear}
                disabled={isPersistedMinorDobLocked}
                onChange={(e) => {
                  if (isPersistedMinorDobLocked) return;
                  setBirthMonthYear(e.target.value);
                }}
                className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-2.5 py-1.5 font-mono text-xs disabled:opacity-60 disabled:cursor-not-allowed"
              />
            </div>

            <div className="md:col-span-3">
              <label
                htmlFor={`${fieldId}-division`}
                className="block text-2xs font-medium text-slate-600 dark:text-slate-300 mb-1"
              >
                Scholastic / Collegiate Division
              </label>
              <select
                id={`${fieldId}-division`}
                value={academicDivision}
                onChange={(e) => setAcademicDivision(e.target.value as ScholasticDivision)}
                className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-2.5 py-1.5 font-mono text-xs"
              >
                <option value="HS_VARSITY">High School Varsity / Prep</option>
                <option value="NCAA_D1">NCAA Division I</option>
                <option value="NCAA_D2">NCAA Division II</option>
                <option value="NCAA_D3">NCAA Division III</option>
                <option value="CLUB_OPEN">Club / Post-Collegiate Open</option>
              </select>
            </div>

            <div className="md:col-span-2">
              <label
                htmlFor={`${fieldId}-gender`}
                className="block text-2xs font-medium text-slate-600 dark:text-slate-300 mb-1"
              >
                Standards Category
              </label>
              <select
                id={`${fieldId}-gender`}
                value={competitionGender}
                onChange={(e) => setCompetitionGender(e.target.value as 'MEN' | 'WOMEN')}
                className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-2.5 py-1.5 font-mono text-xs"
              >
                <option value="MEN">Men&apos;s Standards</option>
                <option value="WOMEN">Women&apos;s Standards</option>
              </select>
            </div>

            <div className="md:col-span-2">
              <label
                htmlFor={`${fieldId}-ferritin`}
                className="block text-2xs font-medium text-slate-600 dark:text-slate-300 mb-1"
              >
                Serum Ferritin (ng/mL)
              </label>
              <input
                id={`${fieldId}-ferritin`}
                type="number"
                step="0.1"
                min={1}
                max={400}
                placeholder="Optional (e.g. 42)"
                value={ferritinInput}
                onChange={(e) => setFerritinInput(e.target.value)}
                className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-2.5 py-1.5 font-mono text-xs"
              />
              <p className="text-2xs text-slate-500 dark:text-slate-400 mt-1">
                Coaching readiness reference only — not a medical diagnosis.
              </p>
            </div>
          </div>
          </details>
        </form>

        {/* Side-by-Side 7-Zone Power & 7-Zone Heart Rate Tables */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Left: Sport-Adaptive 7-Zone Table (Running Pace + 400m/1K Oval Splits OR Cycling 7-Zone Power) */}
          <div className="rounded-xl border border-[var(--ap-card-border)] bg-white dark:bg-ap-carbon p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-ap-ink dark:text-ap-chalk">
                  {zoneTableTab === 'RUNNING_PACE'
                    ? 'Running Pace & 400m Track Splits'
                    : 'Cycling 7-Zone Power Table'}
                </h3>
                <p className="text-2xs text-ap-muted dark:text-ap-muted-dark">
                  {zoneTableTab === 'RUNNING_PACE'
                    ? `Calibrated to LT2 ${formatPaceSecsForInput(thresholdPaceSecsPerKm, distanceUnit)}/${distanceUnit} · Oval 400m & 1000m checkpoints`
                    : `Calibrated for Outdoor (${ftp}W) & Virtual/Indoor (${indoorFtp}W)`}
                </p>
              </div>
              <div className="inline-flex items-center gap-1 p-0.5 rounded-lg liquid-capsule-track text-2xs font-semibold">
                <button
                  type="button"
                  onClick={() => setZoneTableTab('RUNNING_PACE')}
                  className={`px-2 py-1 rounded-md cursor-pointer ${
                    zoneTableTab === 'RUNNING_PACE'
                      ? 'ap-nav-volt-active'
                      : 'text-ap-muted dark:text-ap-muted-dark'
                  }`}
                >
                  Run Pace
                </button>
                <button
                  type="button"
                  onClick={() => setZoneTableTab('CYCLING_POWER')}
                  className={`px-2 py-1 rounded-md cursor-pointer ${
                    zoneTableTab === 'CYCLING_POWER'
                      ? 'ap-nav-volt-active'
                      : 'text-ap-muted dark:text-ap-muted-dark'
                  }`}
                >
                  Bike Power
                </button>
              </div>
            </div>

            {zoneTableTab === 'RUNNING_PACE' ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[var(--ap-card-border)] text-2xs uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
                      <th className="py-1.5 pr-2">Zone</th>
                      <th className="py-1.5 px-2 text-right">Pace (/{distanceUnit})</th>
                      <th className="py-1.5 px-1.5 text-right">200m</th>
                      <th className="py-1.5 px-1.5 text-right">400m</th>
                      <th className="py-1.5 pl-1.5 text-right">1000m</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--ap-inset-border)] font-mono tabular-nums text-2xs">
                    {[
                      { code: 'Z1', name: 'Easy / Recovery', factor: 1.28, color: '#64748B' },
                      { code: 'Z2', name: 'Aerobic Base', factor: 1.18, color: '#10B981' },
                      { code: 'Z3', name: 'Marathon / Sub-T', factor: 1.06, color: '#0EA5E9' },
                      { code: 'Z4', name: 'Lactate Threshold (LT2)', factor: 1.0, color: '#F59E0B' },
                      { code: 'CV', name: 'Critical Velocity (30m)', factor: 0.96, color: '#EA580C' },
                      { code: 'Z5', name: 'VO2max Intervals', factor: 0.91, color: '#E11D48' },
                      { code: 'R', name: 'Repetition / Mile Speed', factor: 0.85, color: '#7C3AED' },
                    ].map((rz) => {
                      const secsKm = Math.round(Math.max(150, thresholdPaceSecsPerKm || 230) * rz.factor);
                      const split200Str = `${((secsKm / 1000) * 200).toFixed(1)}s`;
                      const split400 = (secsKm / 1000) * 400;
                      const mins400 = Math.floor(split400 / 60);
                      const rem400 = split400 % 60;
                      const split400Str =
                        mins400 > 0
                          ? `${mins400}:${rem400.toFixed(1).padStart(4, '0')}`
                          : `${split400.toFixed(1)}s`;
                      const mins1k = Math.floor(secsKm / 60);
                      const rem1k = secsKm % 60;
                      const split1kStr = `${mins1k}:${String(rem1k).padStart(2, '0')}`;
                      return (
                        <tr key={rz.code} className="hover:bg-[#EDE9DF]/50 dark:hover:bg-ap-turf/60">
                          <td className="py-2 pr-2 font-sans">
                            <div className="flex items-center gap-1.5">
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: rz.color }}
                              />
                              <span className="font-mono font-bold text-ap-ink dark:text-ap-chalk">
                                {rz.code}
                              </span>
                              <span className="text-ap-muted dark:text-ap-muted-dark truncate">
                                {rz.name}
                              </span>
                            </div>
                          </td>
                          <td className="py-2 px-2 text-right font-bold text-ap-ink dark:text-ap-chalk">
                            {formatPaceSecsForInput(secsKm, distanceUnit)}/{distanceUnit}
                          </td>
                          <td className="py-2 px-1.5 text-right text-ap-muted dark:text-ap-muted-dark">
                            {split200Str}
                          </td>
                          <td className="py-2 px-1.5 text-right text-ap-ink dark:text-ap-chalk">
                            {split400Str}
                          </td>
                          <td className="py-2 pl-1.5 text-right text-ap-muted dark:text-ap-muted-dark">
                            {split1kStr}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-2xs uppercase tracking-wider text-slate-600 dark:text-slate-400">
                    <th className="py-1.5 pr-2">Zone</th>
                    <th className="py-1.5 px-2 text-right">% FTP</th>
                    <th className="py-1.5 px-2 text-right">Outdoor (W)</th>
                    <th className="py-1.5 px-2 text-right">Virtual (W)</th>
                    <th className="py-1.5 pl-2 text-right">W/kg</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/70 font-mono tabular-nums text-2xs">
                  {previewPowerZones.map((pz) => {
                    const minWkg =
                      safeWeightForWkg > 0 ? (pz.minWatts / safeWeightForWkg).toFixed(1) : '—';
                    const maxWkg =
                      safeWeightForWkg > 0 ? (pz.maxWatts / safeWeightForWkg).toFixed(1) : '—';
                    return (
                      <tr key={pz.code} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                        <td className="py-2 pr-2 font-sans">
                          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-start">
                            <span
                              className="w-2.5 h-2.5 rounded-xs shrink-0"
                              style={{ backgroundColor: pz.color }}
                            />
                            <span className="font-mono font-bold text-slate-900 dark:text-white">
                              {pz.code}
                            </span>
                            <span className="text-slate-600 dark:text-slate-300 truncate max-w-[125px]">
                              {pz.name}
                            </span>
                          </div>
                        </td>
                        <td className="py-2 px-2 text-right text-slate-500 dark:text-slate-400">
                          {pz.zone === 7 ? `>${pz.minPct - 1}%` : `${pz.minPct}–${pz.maxPct}%`}
                        </td>
                        <td className="py-2 px-2 text-right font-bold text-slate-900 dark:text-slate-100">
                          {pz.zone === 7 ? `>${pz.minWatts}W` : `${pz.minWatts}–${pz.maxWatts}W`}
                        </td>
                        <td className="py-2 px-2 text-right font-semibold text-indigo-600 dark:text-indigo-300">
                          {pz.zone === 7
                            ? `>${pz.minIndoorWatts}W`
                            : `${pz.minIndoorWatts}–${pz.maxIndoorWatts}W`}
                        </td>
                        <td className="py-2 pl-2 text-right text-slate-500 dark:text-slate-400">
                          {effectiveSafeSportHideWeight || safeWeightForWkg <= 0
                            ? '—'
                            : pz.zone === 7
                              ? `>${minWkg}`
                              : `${minWkg}–${maxWkg}`}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            )}
          </div>

          {/* Right: Sport Heart Rate & Swim CSS Table */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-slate-900/70 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {hrTab === 'SWIMMING'
                    ? `${previewSwimZones.length}-Zone Swim CSS Table`
                    : `${(hrTab === 'CYCLING' ? previewBikeHrZones : previewRunHrZones).length}-Zone Heart Rate Table (${hrTab === 'CYCLING' ? 'Cycling' : 'Running'})`}
                </h3>
                <p className="text-2xs text-slate-500 dark:text-slate-400">
                  {hrTab === 'SWIMMING'
                    ? `CSS ${formatSwimPacePer100(swimCssSecsPer100m, 'km')} · ${formatSwimPacePer100(swimCssSecsPer100m, 'mi')}`
                    : hrTab === 'CYCLING'
                      ? `LTHR ${lthr} bpm · Max HR ${maxHr} bpm · RHR ${restingHr} bpm`
                      : `Run LTHR ${runLthr} bpm · Run Max HR ${runMaxHr} bpm`}
                </p>
              </div>

              <div
                role="group"
                aria-label="Zone table sport"
                className="flex flex-wrap items-center gap-0.5 p-0.5 rounded-lg liquid-capsule-track text-2xs"
              >
                <button
                  type="button"
                  aria-pressed={hrTab === 'CYCLING'}
                  onClick={() => setHrTab('CYCLING')}
                  className={`min-h-[44px] sm:min-h-[30px] px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                    hrTab === 'CYCLING'
                      ? 'liquid-capsule-active text-slate-900 dark:text-white font-semibold'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Cycling HR
                </button>
                <button
                  type="button"
                  aria-pressed={hrTab === 'RUNNING'}
                  onClick={() => setHrTab('RUNNING')}
                  className={`min-h-[44px] sm:min-h-[30px] px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                    hrTab === 'RUNNING'
                      ? 'liquid-capsule-active text-slate-900 dark:text-white font-semibold'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Running HR
                </button>
                <button
                  type="button"
                  data-testid="zone-tab-swim-css"
                  aria-pressed={hrTab === 'SWIMMING'}
                  onClick={() => setHrTab('SWIMMING')}
                  className={`min-h-[44px] sm:min-h-[30px] px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                    hrTab === 'SWIMMING'
                      ? 'liquid-capsule-active text-slate-900 dark:text-white font-semibold'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Swim CSS
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              {hrTab === 'SWIMMING' ? (
                <table className="w-full text-left border-collapse text-xs" data-testid="swim-css-zone-table">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-2xs uppercase tracking-wider text-slate-600 dark:text-slate-400">
                      <th className="py-1.5 pr-2">Zone</th>
                      <th className="py-1.5 px-2 text-right">% CSS</th>
                      <th className="py-1.5 px-2 text-right">/100m</th>
                      <th className="py-1.5 pl-2 text-right">/100yd</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/70 font-mono tabular-nums text-2xs">
                    {previewSwimZones.map((sz) => (
                      <tr key={sz.code} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                        <td className="py-2 pr-2 font-sans">
                          <div className="flex items-center gap-2">
                            <span
                              className="w-2.5 h-2.5 rounded-xs shrink-0"
                              style={{ backgroundColor: sz.color }}
                            />
                            <span className="font-mono font-bold text-slate-900 dark:text-white">
                              {sz.code}
                            </span>
                            <span className="text-slate-600 dark:text-slate-300 truncate max-w-[140px]">
                              {sz.name}
                            </span>
                          </div>
                        </td>
                        <td className="py-2 px-2 text-right text-slate-500 dark:text-slate-400">
                          {sz.minPctCss}–{sz.maxPctCss}%
                        </td>
                        <td className="py-2 px-2 text-right font-bold text-teal-700 dark:text-teal-400">
                          {formatSwimClockInput(sz.minPaceSecsPer100m, 'km')}–{formatSwimClockInput(sz.maxPaceSecsPer100m, 'km')}
                        </td>
                        <td className="py-2 pl-2 text-right text-slate-700 dark:text-slate-200">
                          {formatSwimClockInput(sz.minPaceSecsPer100m, 'mi')}–{formatSwimClockInput(sz.maxPaceSecsPer100m, 'mi')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-2xs uppercase tracking-wider text-slate-600 dark:text-slate-400">
                      <th className="py-1.5 pr-2">Zone</th>
                      <th className="py-1.5 px-2 text-right">% LTHR</th>
                      <th className="py-1.5 pl-2 text-right">Target Heart Rate (BPM)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/70 font-mono tabular-nums text-2xs">
                    {(hrTab === 'CYCLING' ? previewBikeHrZones : previewRunHrZones).map((hz) => (
                      <tr key={hz.code} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                        <td className="py-2 pr-2 font-sans">
                          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-start">
                            <span
                              className="w-2.5 h-2.5 rounded-xs shrink-0"
                              style={{ backgroundColor: hz.color }}
                            />
                            <span className="font-mono font-bold text-slate-900 dark:text-white">
                              {hz.code}
                            </span>
                            <span className="text-slate-600 dark:text-slate-300 truncate max-w-[165px]">
                              {hz.name}
                            </span>
                          </div>
                        </td>
                        <td className="py-2 px-2 text-right text-slate-500 dark:text-slate-400">
                          {hz.minPctLthr}–{hz.maxPctLthr}%
                        </td>
                        <td className="py-2 pl-2 text-right font-bold text-rose-600 dark:text-rose-400">
                          {hz.minBpm} – {hz.maxBpm} bpm
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>

        {/* Time-Versioned Threshold History Ledger (Historical TSS Protection) */}
        <div className="mt-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-slate-900/70 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Effective-Dated Threshold Ledger
              </h3>
              <p className="text-2xs text-slate-500 dark:text-slate-400">
                Version FTP, LTHR, and LT Pace by date so raising your FTP today never retroactively distorts historical TSS or CTL.
              </p>
            </div>
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200">
              <span>Effective Date for Next Save:</span>
              <input
                type="date"
                value={effectiveDate}
                onChange={(e) => setEffectiveDate(e.target.value)}
                className="min-h-[36px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-ap-turf px-2.5 py-1 text-xs font-mono text-slate-900 dark:text-white"
              />
            </label>
          </div>

          {thresholdHistory.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 px-3.5 py-2.5 text-xs text-slate-500 dark:text-slate-400">
              No dated threshold snapshots recorded yet. Saving thresholds above will stamp your first effective-date baseline ({effectiveDate}).
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {[...thresholdHistory]
                .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate))
                .map((entry) => (
                  <div
                    key={entry.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-ap-turf/60 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="font-mono tabular-nums space-y-0.5">
                      <div className="font-bold text-[#0284C7] dark:text-sky-300">
                        From {entry.effectiveDate}
                      </div>
                      <div className="text-2xs text-slate-600 dark:text-slate-300">
                        {entry.ftp}W FTP · {entry.lthr} bpm · {formatPace(entry.thresholdPaceSecsPerKm)}
                      </div>
                    </div>
                    {pendingDeleteHistoryId === entry.id ? (
                      <div className="inline-flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            handleDeleteHistoryEntry(entry.id);
                            setPendingDeleteHistoryId(null);
                          }}
                          className="min-h-[44px] sm:min-h-[32px] px-2.5 py-1 rounded-lg bg-rose-600 text-white text-2xs font-mono font-bold"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDeleteHistoryId(null)}
                          className="min-h-[44px] sm:min-h-[32px] px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-2xs font-mono"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setPendingDeleteHistoryId(entry.id)}
                        aria-label={`Remove threshold history entry from ${entry.effectiveDate}`}
                        className="min-h-[44px] sm:min-h-[32px] px-2.5 py-1 rounded-lg text-2xs font-mono text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
                        title="Remove threshold history entry"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
