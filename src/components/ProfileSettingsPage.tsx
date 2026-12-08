import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bike,
  Check,
  Database,
  Footprints,
  MessageSquare,
  Plus,
  RefreshCw,
  Shield,
  Sliders,
  Sun,
  Moon,
  Trophy,
  Users,
  HelpCircle,
  LogOut,
  RotateCcw,
} from './icons/PhosphorIcons';
import { useSessionAuth } from '../contexts/SessionAuthContext';
import { useTelemetryWorkspace } from '../contexts/TelemetryWorkspaceContext';
import { useTeamCoach } from '../contexts/TeamCoachContext';
import { ShoeSpikeClosetSection } from './goals/ShoeSpikeClosetSection';
import { StudentAthleteProfileCard } from './athlete/StudentAthleteProfileCard';
import { STANDARD_ZONE_COLORS } from '../physiology/zoneColors';
import {
  buildCompleteAthleteProfile,
} from '../utils/telemetryStorage';
import {
  DEFAULT_SWIM_CSS_SECS_PER_100M,
  formatSwimClockInput,
  parseSwimClockInput,
} from '../physiology/swimZones';
import { resolveAthleteAgeTier } from '../physiology/ageAndComplianceEngine';
import { formatPace } from '../utils/formatters';
import {
  getSavedTextScale,
  setSavedTextScale,
  type MeetReadyTextScale,
} from '../utils/textScale';
import {
  computeGearClosetSummaries,
  displayUnitInputToMeters,
  formatGearDistanceValue,
  readSavedActivityQuickLogs,
  setPrimaryGearItem,
  toggleRetireGearItem,
  upsertGearItem,
} from '../utils/gearClosetUtils';
import { getLocalDateIso } from '../physiology/stravaLoadCalibration';
import { DESIGN_THEME_LIST } from '../utils/designThemeEngine';
import {
  SEASONAL_PALETTES,
  SEASONAL_PALETTE_LIST,
} from '../utils/seasonalThemeEngine';
import { PWAInstallButton } from './PWAInstallButton';
import type { AthleteGearItem, AthleteProfile, DistanceUnit } from '../types';

type ProfilePrimarySport = NonNullable<AthleteProfile['primarySport']>;

const ZONE_SHORT_LABELS = ['Recovery', 'Aerobic', 'Tempo', 'Threshold', 'VO2max', 'Anaerobic'] as const;

function parsePaceInputToSecsPerKm(raw: string, unit: DistanceUnit): number | null {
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
    unit === 'mi' ? Number((totalUnitSecs / 1.60934).toFixed(1)) : Math.round(totalUnitSecs);
  return Math.max(130, Math.min(600, secsPerKm));
}

function formatPaceSecsForInput(secsPerKm: number, unit: DistanceUnit): string {
  const perUnit = Math.max(
    60,
    Math.round(unit === 'mi' ? secsPerKm * 1.609344 : secsPerKm)
  );
  const mins = Math.floor(perUnit / 60);
  const secs = perUnit % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export type ProfileSettingsSectionId =
  | 'profile'
  | 'gear'
  | 'teams'
  | 'connections'
  | 'display';

export interface ProfileSettingsPageProps {
  initialSection?: ProfileSettingsSectionId;
  onBack?: () => void;
  backLabel?: string;
  onOpenCoachDesk?: () => void;
}

const SECTION_ITEMS: Array<{
  id: ProfileSettingsSectionId;
  label: string;
  subtitle: string;
}> = [
  { id: 'profile', label: 'Profile, Zones & PRs', subtitle: 'Thresholds, HR/pace/power & PR import' },
  { id: 'gear', label: 'Gear Locker', subtitle: 'Shoes, spikes & cycling hardware' },
  { id: 'teams', label: 'Teams, Clubs & Coaches', subtitle: 'Memberships, coach chat & invites' },
  { id: 'connections', label: 'Watches & Sync', subtitle: 'Strava, Garmin, COROS, Wahoo, .FIT' },
  { id: 'display', label: 'Themes, Display & Account', subtitle: 'Design themes, appearance, units & sign out' },
];

export const ProfileSettingsPage: React.FC<ProfileSettingsPageProps> = ({
  initialSection = 'profile',
  onBack,
  backLabel = 'Back to Today',
  onOpenCoachDesk,
}) => {
  const {
    currentUser,
    connectionStatus,
    intervalsConnected,
    isSyncing,
    isSyncingProfile,
    distanceUnit,
    setDistanceUnit,
    isSchoolAthleteMode = false,
    onToggleAthleteViewMode,
    plainLanguageMode,
    onTogglePlainLanguage,
    isDark,
    onToggleDark,
    designTheme = 'sunlit',
    onSelectDesignTheme,
    daytimePalette,
    onSelectDaytimePalette,
    sundownPolicy,
    onSelectSundownPolicy,
    sunsetLabel12h = '6:30 PM',
    seasonalPreference = 'auto',
    activeSeasonEdition = 'track',
    autoSeasonEdition = 'track',
    onSelectSeasonalPreference,
    onReplayQuickTour,
    onOpenMetricsGuide,
    onLogout,
    onLogoutAndClearData,
    onSyncNow,
    onSyncProfileFromRemote,
    idbSavedAt,
  } = useSessionAuth();

  const {
    effectiveAthleteProfile,
    effectiveActivities,
    effectiveGearItems,
    latestWellness,
    latestWeightKg,
    envFilter,
    setEnvFilter,
    handleSaveProfileOverride,
    handleSaveGearItems,
    handleOpenOfficialRaceModal,
    handleOpenDataSources,
    handleOpenRosterModal,
    handleOpenTodayTab,
  } = useTelemetryWorkspace();

  const {
    activeTeam,
    myTeams,
    activeTeamId,
    onSelectActiveTeam,
    onTeamsUpdated,
    combinedRoster,
    primaryAthleteDisplayName,
    selfInviteCode,
    effectiveSelfPrivacySettings,
    onUpdateSelfPrivacy,
    onAddFollowByInviteOrName,
    onOpenTeamMessages,
  } = useTeamCoach();

  const [activeSection, setActiveSection] = useState<ProfileSettingsSectionId>(initialSection);

  // --- Section 1: Profile & Threshold Form State ---
  const [primarySport, setPrimarySport] = useState<ProfilePrimarySport>(
    effectiveAthleteProfile.primarySport || 'Running'
  );
  const [ltPaceInput, setLtPaceInput] = useState<string>(() =>
    formatPaceSecsForInput(effectiveAthleteProfile.thresholdPaceSecsPerKm || 250, distanceUnit)
  );
  const [runLthrInput, setRunLthrInput] = useState<string>(
    String(effectiveAthleteProfile.runLthr || effectiveAthleteProfile.lthr || 170)
  );
  const [maxHrInput, setMaxHrInput] = useState<string>(
    String(effectiveAthleteProfile.maxHr || 190)
  );
  const [restingHrInput, setRestingHrInput] = useState<string>(
    String(effectiveAthleteProfile.restingHr || latestWellness?.restingHR || 50)
  );
  const [ftpInput, setFtpInput] = useState<string>(String(effectiveAthleteProfile.ftp || 250));
  const [indoorFtpInput, setIndoorFtpInput] = useState<string>(
    String(effectiveAthleteProfile.indoorFtp || effectiveAthleteProfile.ftp || 240)
  );
  const [weightKgInput, setWeightKgInput] = useState<string>(
    String(Number((effectiveAthleteProfile.weightKg || latestWeightKg || 70).toFixed(1)))
  );
  const [swimCssInput, setSwimCssInput] = useState<string>(() =>
    formatSwimClockInput(
      effectiveAthleteProfile.swimCssSecsPer100m || DEFAULT_SWIM_CSS_SECS_PER_100M,
      distanceUnit
    )
  );
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  // --- Section 2: Bikes Manager State ---
  const [isBikeFormOpen, setIsBikeFormOpen] = useState(false);
  const [bikeName, setBikeName] = useState('');
  const [bikeBrand, setBikeBrand] = useState('');
  const [bikeBaselineInput, setBikeBaselineInput] = useState('0');
  const [bikeNotes, setBikeNotes] = useState('');
  const [bikePrimary, setBikePrimary] = useState(false);

  // --- Section 3: Teams & Invite State ---
  const [joinQuery, setJoinQuery] = useState('');
  const [joinRole, setJoinRole] = useState<'COACH_EDIT' | 'FRIEND_VIEW'>('COACH_EDIT');
  const [copiedCode, setCopiedCode] = useState(false);

  // --- Section 5: Text Scale State ---
  const [textScale, setTextScale] = useState<MeetReadyTextScale>(() => getSavedTextScale());

  const ageCompliance = useMemo(
    () => resolveAthleteAgeTier({ birthMonthYear: effectiveAthleteProfile.birthMonthYear }),
    [effectiveAthleteProfile.birthMonthYear]
  );
  const isMinorWeightShielded = Boolean(
    effectiveAthleteProfile.safeSportHideWeight ||
      ageCompliance.isMinorU18 ||
      ageCompliance.isUnder13
  );

  const parsedFtp = Math.max(80, Math.min(600, Math.round(Number(ftpInput) || effectiveAthleteProfile.ftp || 250)));
  const parsedWeightKg = Math.max(35, Math.min(180, Number(weightKgInput) || effectiveAthleteProfile.weightKg || 70));
  const wPerKg = parsedWeightKg > 0 ? (parsedFtp / parsedWeightKg).toFixed(2) : '—';
  const parsedLtPaceSecsKm =
    parsePaceInputToSecsPerKm(ltPaceInput, distanceUnit) ||
    effectiveAthleteProfile.thresholdPaceSecsPerKm ||
    250;
  const parsedLthr = Math.max(120, Math.min(215, Math.round(Number(runLthrInput) || 170)));
  const parsedMaxHr = Math.max(parsedLthr + 6, Math.min(230, Math.round(Number(maxHrInput) || 190)));

  // Live Z1-Z6 zone preview rows derived from athlete inputs
  const standardizedZoneRows = useMemo(() => {
    const hrBands = [
      { low: Math.round(parsedLthr * 0.65), high: Math.round(parsedLthr * 0.81) },
      { low: Math.round(parsedLthr * 0.81), high: Math.round(parsedLthr * 0.89) },
      { low: Math.round(parsedLthr * 0.89), high: Math.round(parsedLthr * 0.94) },
      { low: Math.round(parsedLthr * 0.94), high: Math.round(parsedLthr * 1.0) },
      { low: Math.round(parsedLthr * 1.0), high: Math.round(parsedLthr * 1.05) },
      { low: Math.round(parsedLthr * 1.05), high: parsedMaxHr },
    ];
    const paceMultipliers = [
      { slow: 1.32, fast: 1.2 },
      { slow: 1.2, fast: 1.1 },
      { slow: 1.1, fast: 1.03 },
      { slow: 1.03, fast: 0.98 },
      { slow: 0.98, fast: 0.91 },
      { slow: 0.91, fast: 0.82 },
    ];
    const powerMultipliers = [
      { low: 0.4, high: 0.55 },
      { low: 0.56, high: 0.75 },
      { low: 0.76, high: 0.9 },
      { low: 0.91, high: 1.05 },
      { low: 1.06, high: 1.2 },
      { low: 1.21, high: 1.5 },
    ];
    return STANDARD_ZONE_COLORS.map((hex, idx) => ({
      zone: idx + 1,
      label: ZONE_SHORT_LABELS[idx] || `Z${idx + 1}`,
      hex,
      hrRange: `${hrBands[idx].low}–${hrBands[idx].high} bpm`,
      paceRange: `${formatPace(Math.round(parsedLtPaceSecsKm * paceMultipliers[idx].fast), distanceUnit).replace(` /${distanceUnit}`, '')}–${formatPace(Math.round(parsedLtPaceSecsKm * paceMultipliers[idx].slow), distanceUnit)}`,
      powerRange: `${Math.round(parsedFtp * powerMultipliers[idx].low)}–${Math.round(parsedFtp * powerMultipliers[idx].high)}W`,
    }));
  }, [parsedLthr, parsedMaxHr, parsedLtPaceSecsKm, parsedFtp, distanceUnit]);

  const bikeSummaries = useMemo(() => {
    const all = computeGearClosetSummaries(
      effectiveGearItems.filter((g) => g.type === 'BIKE'),
      effectiveActivities,
      readSavedActivityQuickLogs()
    );
    return all;
  }, [effectiveGearItems, effectiveActivities]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingProfile(true);
    setSaveFeedback(null);
    try {
      const nextIndoorFtp = Math.max(
        80,
        Math.min(600, Math.round(Number(indoorFtpInput) || parsedFtp))
      );
      const nextRhr = Math.max(30, Math.min(110, Math.round(Number(restingHrInput) || 50)));
      const nextCss =
        parseSwimClockInput(swimCssInput, distanceUnit) ||
        effectiveAthleteProfile.swimCssSecsPer100m;
      const updated = buildCompleteAthleteProfile({
        ...effectiveAthleteProfile,
        primarySport,
        thresholdPaceSecsPerKm: parsedLtPaceSecsKm,
        runLthr: parsedLthr,
        lthr: parsedLthr,
        maxHr: parsedMaxHr,
        restingHr: nextRhr,
        ftp: parsedFtp,
        indoorFtp: nextIndoorFtp,
        weightKg: isMinorWeightShielded ? effectiveAthleteProfile.weightKg : parsedWeightKg,
        swimCssSecsPer100m: nextCss,
        source: 'CUSTOM_OVERRIDE',
      });
      await handleSaveProfileOverride(updated);
      setSaveFeedback('Profile & zones saved across Today, Calendar, and Session Studio.');
      window.setTimeout(() => setSaveFeedback(null), 4000);
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleAddBike = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = bikeName.trim();
    if (!trimmed) return;
    const baselineMeters = displayUnitInputToMeters(bikeBaselineInput, distanceUnit);
    const nextBike: AthleteGearItem = {
      id: `bike-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: trimmed,
      brand: bikeBrand.trim() || undefined,
      type: 'BIKE',
      distanceMeters: baselineMeters,
      maxRecommendedMeters: distanceUnit === 'mi' ? 16093440 : 16000000,
      purchaseDate: getLocalDateIso(),
      primary: bikePrimary || bikeSummaries.length === 0,
      retired: false,
      notes: bikeNotes.trim() || undefined,
    };
    const nextItems = upsertGearItem(effectiveGearItems, nextBike);
    await handleSaveGearItems?.(nextItems);
    setBikeName('');
    setBikeBrand('');
    setBikeBaselineInput('0');
    setBikeNotes('');
    setBikePrimary(false);
    setIsBikeFormOpen(false);
  };

  const initials = useMemo(() => {
    const parts = (currentUser?.name || primaryAthleteDisplayName || 'AT')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    return ((parts[0]?.[0] || '') + (parts[1]?.[0] || parts[0]?.[1] || '')).toUpperCase() || 'AT';
  }, [currentUser?.name, primaryAthleteDisplayName]);

  const coachesAndPeers = useMemo(
    () => combinedRoster.filter((r) => r.status === 'CONNECTED'),
    [combinedRoster]
  );

  return (
    <div
      data-testid="profile-settings-page"
      className="space-y-4"
    >
      {/* Open-Canvas Settings Header */}
      <div className="px-1 pt-1 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3.5 min-w-0">
          {currentUser?.picture ? (
            <img
              src={currentUser.picture}
              alt=""
              className="w-11 h-11 rounded-2xl object-cover shadow-xs shrink-0"
            />
          ) : (
            <div className="w-11 h-11 rounded-2xl bg-[#121413] text-[#F6F3EC] font-mono text-xs font-bold flex items-center justify-center shrink-0">
              {initials}
            </div>
          )}
          <div className="min-w-0">
            <h1 className="font-sans font-bold tracking-[-0.02em] text-xl sm:text-2xl leading-none text-ap-ink dark:text-ap-chalk truncate">
              {currentUser?.name || primaryAthleteDisplayName}
            </h1>
            <p className="mt-1 text-xs text-ap-muted dark:text-ap-muted-dark truncate">
              {currentUser?.email ? `${currentUser.email} · ` : ''}
              {effectiveAthleteProfile.primarySport || 'Endurance'} ·{' '}
              {effectiveActivities.length.toLocaleString()} synced sessions
            </p>
          </div>
        </div>

        <button
          type="button"
          data-testid="settings-back-to-workspace-btn"
          onClick={() => (onBack ? onBack() : handleOpenTodayTab())}
          className="min-h-[38px] px-3.5 py-1.5 rounded-full bg-black/[0.045] dark:bg-white/[0.07] text-xs font-semibold text-ap-ink dark:text-ap-chalk hover:bg-black/[0.08] dark:hover:bg-white/[0.12] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>{backLabel}</span>
        </button>
      </div>

      {/* Main Split: Airy Left Rail + Open Elevated Right Canvas */}
      <div className="grid grid-cols-1 md:grid-cols-[236px_minmax(0,1fr)] gap-5 items-start min-h-[620px]">
        {/* Left Navigation Rail (Borderless on Open Canvas) */}
        <nav
          aria-label="Profile and settings sections"
          className="flex md:flex-col gap-1 overflow-x-auto pb-1 md:pb-0"
        >
          {SECTION_ITEMS.map((item) => {
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`settings-nav-${item.id}`}
                aria-current={active ? 'page' : undefined}
                onClick={() => setActiveSection(item.id)}
                className={`shrink-0 md:w-full text-left px-3.5 py-2.5 rounded-xl transition-all cursor-pointer ${
                  active
                    ? 'mr-open-surface text-ap-ink dark:text-ap-chalk font-semibold'
                    : 'text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk hover:bg-black/[0.03] dark:hover:bg-white/[0.04] font-medium'
                }`}
              >
                <div className="text-[13px] leading-tight whitespace-nowrap md:whitespace-normal">
                  {item.label}
                </div>
                <div className="hidden md:block mt-0.5 text-[11px] font-normal text-ap-muted dark:text-ap-muted-dark">
                  {item.subtitle}
                </div>
              </button>
            );
          })}
        </nav>

        {/* Right Content Canvas (Open Borderless Surface) */}
        <div className="mr-open-surface p-5 sm:p-7 space-y-6 min-w-0">
          {/* ==============================================================
              SECTION 1: PROFILE, THRESHOLDS, ZONES & PRS
             ============================================================== */}
          {activeSection === 'profile' && (
            <form onSubmit={handleSaveProfile} className="space-y-6 max-w-3xl">
              <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-[var(--mr-wb-hairline)]">
                <div>
                  <h2 className="text-base font-bold text-ap-ink dark:text-ap-chalk">
                    Profile, Thresholds &amp; Zones
                  </h2>
                  <p className="text-xs text-ap-muted dark:text-ap-muted-dark mt-0.5">
                    Single source of truth for paces, HR zones, power targets, and race equivalents.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleOpenOfficialRaceModal}
                    className="min-h-[36px] px-3 py-1.5 rounded-md border border-[var(--mr-wb-hairline)] text-xs font-semibold text-ap-ink dark:text-ap-chalk hover:bg-[#121413]/[0.04] dark:hover:bg-white/[0.06] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trophy className="w-3.5 h-3.5 text-[#B83A24]" />
                    <span>Import Official PRs</span>
                  </button>
                  {intervalsConnected && (
                    <button
                      type="button"
                      disabled={isSyncingProfile}
                      onClick={() => void onSyncProfileFromRemote()}
                      className="min-h-[36px] px-3 py-1.5 rounded-md border border-[var(--mr-wb-hairline)] text-xs font-semibold text-ap-ink dark:text-ap-chalk inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isSyncingProfile ? 'animate-spin' : ''}`} />
                      <span>Sync Remote</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Primary Sport Selector */}
              <div className="space-y-1.5">
                <span className="block text-[11px] font-mono uppercase tracking-[0.08em] text-ap-muted dark:text-ap-muted-dark">
                  Primary Sport
                </span>
                <div className="inline-flex flex-wrap gap-1.5">
                  {(['Running', 'Cycling', 'Triathlon', 'Hybrid', 'Swimming'] as ProfilePrimarySport[]).map((sp) => (
                    <button
                      key={sp}
                      type="button"
                      onClick={() => setPrimarySport(sp)}
                      className={`min-h-[36px] px-3 py-1.5 rounded-md border text-xs font-semibold transition-colors cursor-pointer ${
                        primarySport === sp
                          ? 'bg-[#121413] text-[#F6F3EC] border-[#121413] dark:bg-[#F6F3EC] dark:text-[#121413] dark:border-[#F6F3EC]'
                          : 'border-[var(--mr-wb-hairline)] text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk'
                      }`}
                    >
                      {sp}
                    </button>
                  ))}
                </div>
              </div>

              {/* 1-Value-Per-Input Calibration Grid (derived values outside inputs) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <label className="space-y-1 block">
                  <span className="text-[11px] font-mono uppercase tracking-[0.06em] text-ap-muted dark:text-ap-muted-dark">
                    LT2 Threshold Pace
                  </span>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={ltPaceInput}
                      onChange={(e) => setLtPaceInput(e.target.value)}
                      className="w-full min-h-[38px] px-2.5 py-1.5 rounded-md border border-[var(--mr-wb-hairline)] bg-[var(--mr-wb-surface)] font-mono text-sm font-bold tabular-nums text-ap-ink dark:text-ap-chalk"
                      placeholder={distanceUnit === 'mi' ? '6:40' : '4:08'}
                    />
                    <span className="text-xs font-mono text-ap-muted dark:text-ap-muted-dark shrink-0">
                      /{distanceUnit}
                    </span>
                  </div>
                </label>

                <label className="space-y-1 block">
                  <span className="text-[11px] font-mono uppercase tracking-[0.06em] text-ap-muted dark:text-ap-muted-dark">
                    Lactate Threshold HR
                  </span>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={120}
                      max={215}
                      value={runLthrInput}
                      onChange={(e) => setRunLthrInput(e.target.value)}
                      className="w-full min-h-[38px] px-2.5 py-1.5 rounded-md border border-[var(--mr-wb-hairline)] bg-[var(--mr-wb-surface)] font-mono text-sm font-bold tabular-nums text-ap-ink dark:text-ap-chalk"
                    />
                    <span className="text-xs font-mono text-ap-muted dark:text-ap-muted-dark shrink-0">
                      bpm
                    </span>
                  </div>
                </label>

                <label className="space-y-1 block">
                  <span className="text-[11px] font-mono uppercase tracking-[0.06em] text-ap-muted dark:text-ap-muted-dark">
                    Max Heart Rate
                  </span>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={140}
                      max={230}
                      value={maxHrInput}
                      onChange={(e) => setMaxHrInput(e.target.value)}
                      className="w-full min-h-[38px] px-2.5 py-1.5 rounded-md border border-[var(--mr-wb-hairline)] bg-[var(--mr-wb-surface)] font-mono text-sm font-bold tabular-nums text-ap-ink dark:text-ap-chalk"
                    />
                    <span className="text-xs font-mono text-ap-muted dark:text-ap-muted-dark shrink-0">
                      bpm
                    </span>
                  </div>
                </label>

                <label className="space-y-1 block">
                  <span className="text-[11px] font-mono uppercase tracking-[0.06em] text-ap-muted dark:text-ap-muted-dark">
                    Outdoor Cycling FTP
                  </span>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={80}
                      max={600}
                      value={ftpInput}
                      onChange={(e) => setFtpInput(e.target.value)}
                      className="w-full min-h-[38px] px-2.5 py-1.5 rounded-md border border-[var(--mr-wb-hairline)] bg-[var(--mr-wb-surface)] font-mono text-sm font-bold tabular-nums text-ap-ink dark:text-ap-chalk"
                    />
                    <span className="text-xs font-mono tabular-nums text-ap-muted dark:text-ap-muted-dark shrink-0">
                      W {!isMinorWeightShielded ? `· ${wPerKg} W/kg` : ''}
                    </span>
                  </div>
                </label>

                <label className="space-y-1 block">
                  <span className="text-[11px] font-mono uppercase tracking-[0.06em] text-ap-muted dark:text-ap-muted-dark">
                    Indoor Trainer FTP
                  </span>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={80}
                      max={600}
                      value={indoorFtpInput}
                      onChange={(e) => setIndoorFtpInput(e.target.value)}
                      className="w-full min-h-[38px] px-2.5 py-1.5 rounded-md border border-[var(--mr-wb-hairline)] bg-[var(--mr-wb-surface)] font-mono text-sm font-bold tabular-nums text-ap-ink dark:text-ap-chalk"
                    />
                    <span className="text-xs font-mono text-ap-muted dark:text-ap-muted-dark shrink-0">
                      W
                    </span>
                  </div>
                </label>

                <label className="space-y-1 block">
                  <span className="text-[11px] font-mono uppercase tracking-[0.06em] text-ap-muted dark:text-ap-muted-dark">
                    Resting HR
                  </span>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={30}
                      max={110}
                      value={restingHrInput}
                      onChange={(e) => setRestingHrInput(e.target.value)}
                      className="w-full min-h-[38px] px-2.5 py-1.5 rounded-md border border-[var(--mr-wb-hairline)] bg-[var(--mr-wb-surface)] font-mono text-sm font-bold tabular-nums text-ap-ink dark:text-ap-chalk"
                    />
                    <span className="text-xs font-mono text-ap-muted dark:text-ap-muted-dark shrink-0">
                      bpm
                    </span>
                  </div>
                </label>

                {!isMinorWeightShielded && (
                  <label className="space-y-1 block">
                    <span className="text-[11px] font-mono uppercase tracking-[0.06em] text-ap-muted dark:text-ap-muted-dark">
                      Body Weight
                    </span>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        step="0.1"
                        min={35}
                        max={180}
                        value={weightKgInput}
                        onChange={(e) => setWeightKgInput(e.target.value)}
                        className="w-full min-h-[38px] px-2.5 py-1.5 rounded-md border border-[var(--mr-wb-hairline)] bg-[var(--mr-wb-surface)] font-mono text-sm font-bold tabular-nums text-ap-ink dark:text-ap-chalk"
                      />
                      <span className="text-xs font-mono tabular-nums text-ap-muted dark:text-ap-muted-dark shrink-0">
                        kg ({Math.round(parsedWeightKg * 2.20462)} lb)
                      </span>
                    </div>
                  </label>
                )}

                <label className="space-y-1 block">
                  <span className="text-[11px] font-mono uppercase tracking-[0.06em] text-ap-muted dark:text-ap-muted-dark">
                    Swim CSS
                  </span>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={swimCssInput}
                      onChange={(e) => setSwimCssInput(e.target.value)}
                      className="w-full min-h-[38px] px-2.5 py-1.5 rounded-md border border-[var(--mr-wb-hairline)] bg-[var(--mr-wb-surface)] font-mono text-sm font-bold tabular-nums text-ap-ink dark:text-ap-chalk"
                      placeholder="1:42"
                    />
                    <span className="text-xs font-mono text-ap-muted dark:text-ap-muted-dark shrink-0">
                      /100m
                    </span>
                  </div>
                </label>
              </div>

              {/* Standardized Z1-Z6 Intensity Zone Table */}
              <div className="space-y-2 pt-2 border-t border-[var(--mr-wb-hairline)]">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-xs font-mono font-bold uppercase tracking-[0.08em] text-ap-ink dark:text-ap-chalk">
                    Standardized Z1–Z6 Training Zones
                  </h3>
                  <span className="text-[11px] text-ap-muted dark:text-ap-muted-dark">
                    Synced across Calendar sparklines, Route maps &amp; Today mix
                  </span>
                </div>
                <div className="border-t border-b border-[var(--mr-wb-hairline)] divide-y divide-[var(--mr-wb-hairline)] text-xs font-mono tabular-nums">
                  <div className="py-1.5 grid grid-cols-[120px_1fr_1fr_1fr] gap-2 text-[10px] uppercase tracking-[0.08em] text-ap-muted dark:text-ap-muted-dark">
                    <span>Zone</span>
                    <span>Heart Rate</span>
                    <span>Run Pace</span>
                    <span>Bike Power</span>
                  </div>
                  {standardizedZoneRows.map((row) => (
                    <div
                      key={row.zone}
                      className="py-1.5 grid grid-cols-[120px_1fr_1fr_1fr] gap-2 items-center"
                    >
                      <span className="inline-flex items-center gap-2 font-bold text-ap-ink dark:text-ap-chalk">
                        <span
                          className="w-2.5 h-2.5 rounded-xs shrink-0"
                          style={{ backgroundColor: row.hex }}
                        />
                        <span>
                          Z{row.zone} {row.label}
                        </span>
                      </span>
                      <span className="text-ap-ink dark:text-ap-chalk">{row.hrRange}</span>
                      <span className="text-ap-ink dark:text-ap-chalk">{row.paceRange}</span>
                      <span className="text-ap-muted dark:text-ap-muted-dark">{row.powerRange}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Save Action Row */}
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="submit"
                  data-testid="settings-save-profile-btn"
                  disabled={isSavingProfile}
                  className="ap-btn-primary min-h-[40px] px-5 py-2 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{isSavingProfile ? 'Saving…' : 'Save Profile & Zones'}</span>
                </button>
                {saveFeedback && (
                  <span className="text-xs font-semibold text-[#1E4D36] dark:text-[#86efac]">
                    {saveFeedback}
                  </span>
                )}
              </div>

              {/* Scholastic / Team Athlete Compliance Card (when on a school team) */}
              {activeTeam && (
                <div className="pt-4 border-t border-[var(--mr-wb-hairline)]">
                  <StudentAthleteProfileCard
                    athleteProfile={effectiveAthleteProfile}
                    activeTeam={activeTeam}
                    myTeams={myTeams}
                    userEmail={currentUser?.email}
                    onTeamsUpdated={onTeamsUpdated}
                    onSwitchToAdvancedZones={() => {}}
                    onClose={() => (onBack ? onBack() : handleOpenTodayTab())}
                  />
                </div>
              )}
            </form>
          )}

          {/* ==============================================================
              SECTION 2: GEAR LOCKER (SHOES, SPIKES & BIKES)
             ============================================================== */}
          {activeSection === 'gear' && (
            <div data-testid="settings-gear-locker-panel" className="space-y-6 max-w-4xl">
              <div className="pb-3 border-b border-[var(--mr-wb-hairline)]">
                <h2 className="text-base font-bold text-ap-ink dark:text-ap-chalk inline-flex items-center gap-2">
                  <Footprints className="w-4 h-4 text-[#B83A24]" />
                  <span>Gear Locker — Shoes, Spikes &amp; Bikes</span>
                </h2>
                <p className="text-xs text-ap-muted dark:text-ap-muted-dark mt-0.5">
                  Every item here appears in Today’s post-session check-in and Session Studio’s Gear Used selector.
                </p>
              </div>

              {/* Running Shoes & Track Spikes (Reusing full ShoeSpikeClosetSection) */}
              <ShoeSpikeClosetSection
                gearItems={effectiveGearItems}
                activities={effectiveActivities}
                distanceUnit={distanceUnit}
                onSaveGearItems={handleSaveGearItems || (() => {})}
              />

              {/* Bikes & Cycling Hardware */}
              <div className="pt-4 border-t border-[var(--mr-wb-hairline)] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-ap-ink dark:text-ap-chalk inline-flex items-center gap-2">
                      <Bike className="w-4 h-4 text-[#2563EB]" />
                      <span>Bikes &amp; Cycling Hardware</span>
                    </h3>
                    <p className="text-xs text-ap-muted dark:text-ap-muted-dark">
                      Track road, gravel, TT, and indoor trainer mileage separately from running shoes.
                    </p>
                  </div>
                  <button
                    type="button"
                    data-testid="settings-add-bike-btn"
                    onClick={() => setIsBikeFormOpen((p) => !p)}
                    className="min-h-[36px] px-3 py-1.5 rounded-md border border-[var(--mr-wb-hairline)] text-xs font-semibold text-ap-ink dark:text-ap-chalk hover:bg-[#121413]/[0.04] dark:hover:bg-white/[0.06] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isBikeFormOpen ? 'Cancel' : 'Add Bike'}</span>
                  </button>
                </div>

                {isBikeFormOpen && (
                  <form
                    onSubmit={handleAddBike}
                    className="p-3.5 border border-[var(--mr-wb-hairline)] rounded-md bg-[var(--mr-wb-inset)]/40 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end"
                  >
                    <label className="space-y-1 block">
                      <span className="text-[11px] font-mono uppercase text-ap-muted dark:text-ap-muted-dark">
                        Bike Model *
                      </span>
                      <input
                        type="text"
                        required
                        value={bikeName}
                        onChange={(e) => setBikeName(e.target.value)}
                        placeholder="e.g. Tarmac SL8 / Kickr"
                        className="w-full min-h-[36px] px-2.5 py-1 rounded border border-[var(--mr-wb-hairline)] bg-[var(--mr-wb-surface)] text-xs text-ap-ink dark:text-ap-chalk"
                      />
                    </label>
                    <label className="space-y-1 block">
                      <span className="text-[11px] font-mono uppercase text-ap-muted dark:text-ap-muted-dark">
                        Brand
                      </span>
                      <input
                        type="text"
                        value={bikeBrand}
                        onChange={(e) => setBikeBrand(e.target.value)}
                        placeholder="Specialized, Canyon..."
                        className="w-full min-h-[36px] px-2.5 py-1 rounded border border-[var(--mr-wb-hairline)] bg-[var(--mr-wb-surface)] text-xs text-ap-ink dark:text-ap-chalk"
                      />
                    </label>
                    <label className="space-y-1 block">
                      <span className="text-[11px] font-mono uppercase text-ap-muted dark:text-ap-muted-dark">
                        Starting Distance ({distanceUnit})
                      </span>
                      <input
                        type="number"
                        min={0}
                        value={bikeBaselineInput}
                        onChange={(e) => setBikeBaselineInput(e.target.value)}
                        className="w-full min-h-[36px] px-2.5 py-1 rounded border border-[var(--mr-wb-hairline)] bg-[var(--mr-wb-surface)] font-mono text-xs tabular-nums text-ap-ink dark:text-ap-chalk"
                      />
                    </label>
                    <div className="flex items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-1.5 text-xs text-ap-ink dark:text-ap-chalk cursor-pointer">
                        <input
                          type="checkbox"
                          checked={bikePrimary}
                          onChange={(e) => setBikePrimary(e.target.checked)}
                        />
                        <span>Default</span>
                      </label>
                      <button
                        type="submit"
                        className="ap-btn-primary min-h-[36px] px-3.5 py-1.5 text-xs font-bold cursor-pointer"
                      >
                        Save Bike
                      </button>
                    </div>
                  </form>
                )}

                {bikeSummaries.length === 0 ? (
                  <div className="py-5 text-xs text-ap-muted dark:text-ap-muted-dark border-t border-b border-[var(--mr-wb-hairline)]">
                    No bikes added yet. Add a road, gravel, TT, or indoor bike to track drivetrain wear and select it on cycling check-ins.
                  </div>
                ) : (
                  <div className="border-t border-b border-[var(--mr-wb-hairline)] divide-y divide-[var(--mr-wb-hairline)]">
                    {bikeSummaries.map(({ item, totalMeters }) => (
                      <div
                        key={item.id}
                        className="py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-ap-ink dark:text-ap-chalk flex items-center gap-2">
                            <span>{item.name}</span>
                            {item.primary && !item.retired && (
                              <span className="font-mono text-[10px] uppercase text-[#1E4D36] dark:text-[#86efac]">
                                Default Bike
                              </span>
                            )}
                            {item.retired && (
                              <span className="font-mono text-[10px] uppercase text-ap-muted dark:text-ap-muted-dark">
                                Retired
                              </span>
                            )}
                          </div>
                          {item.brand && (
                            <div className="text-[11px] text-ap-muted dark:text-ap-muted-dark">
                              {item.brand}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-3 font-mono tabular-nums">
                          <span className="font-bold text-ap-ink dark:text-ap-chalk">
                            {formatGearDistanceValue(totalMeters, distanceUnit)} {distanceUnit}
                          </span>
                          {!item.retired && !item.primary && (
                            <button
                              type="button"
                              onClick={() =>
                                void handleSaveGearItems?.(setPrimaryGearItem(effectiveGearItems, item.id))
                              }
                              className="text-[11px] font-sans font-semibold text-ap-muted hover:text-ap-ink dark:hover:text-white cursor-pointer"
                            >
                              Set Default
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              void handleSaveGearItems?.(
                                toggleRetireGearItem(effectiveGearItems, item.id, getLocalDateIso())
                              )
                            }
                            className="text-[11px] font-sans font-semibold text-ap-muted hover:text-ap-ink dark:hover:text-white inline-flex items-center gap-1 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>{item.retired ? 'Restore' : 'Retire'}</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ==============================================================
              SECTION 3: TEAMS, CLUBS & COACHES
             ============================================================== */}
          {activeSection === 'teams' && (
            <div data-testid="settings-teams-panel" className="space-y-6 max-w-3xl">
              <div className="pb-3 border-b border-[var(--mr-wb-hairline)]">
                <h2 className="text-base font-bold text-ap-ink dark:text-ap-chalk inline-flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#B83A24]" />
                  <span>Teams, Clubs &amp; Coaches</span>
                </h2>
                <p className="text-xs text-ap-muted dark:text-ap-muted-dark mt-0.5">
                  Manage club/school memberships, message your coach directly, and control telemetry sharing.
                </p>
              </div>

              {/* Active Team & Club Memberships */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11px] font-mono font-bold uppercase tracking-[0.08em] text-ap-muted dark:text-ap-muted-dark">
                    Team &amp; Club Memberships ({myTeams.length})
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {onOpenCoachDesk && (
                      <button
                        type="button"
                        data-testid="settings-open-coach-desk-btn"
                        onClick={onOpenCoachDesk}
                        className="min-h-[34px] px-3 py-1 rounded-lg bg-[var(--ap-school-accent)] text-white text-xs font-semibold hover:opacity-95 cursor-pointer"
                      >
                        Open Coach Desk &amp; Team Admin
                      </button>
                    )}
                    {myTeams.length > 0 && (
                      <select
                        value={activeTeamId || ''}
                        onChange={(e) => onSelectActiveTeam(e.target.value ? e.target.value : null)}
                        aria-label="Switch Active Team Workspace"
                        data-testid="account-menu-workspace-select"
                        className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[var(--mr-wb-inset)] text-xs font-semibold text-ap-ink dark:text-ap-chalk cursor-pointer"
                      >
                        {myTeams.map((t) => (
                          <option key={t.brand.teamId} value={t.brand.teamId}>
                            {t.brand.shortName || t.brand.name}
                          </option>
                        ))}
                        <option value="">Personal Mode</option>
                      </select>
                    )}
                    <button
                      type="button"
                      data-testid="open-roster-modal"
                      onClick={handleOpenRosterModal}
                      className="min-h-[34px] px-3 py-1 rounded-lg bg-[var(--mr-wb-inset)] hover:bg-black/[0.07] dark:hover:bg-white/[0.1] text-xs font-semibold text-ap-ink dark:text-ap-chalk cursor-pointer"
                    >
                      Account, Teams &amp; Privacy
                    </button>
                  </div>
                </div>
                {myTeams.length === 0 ? (
                  <div className="py-4 border-t border-b border-[var(--mr-wb-hairline)] text-xs text-ap-muted dark:text-ap-muted-dark">
                    You are currently training as an independent athlete. Enter a coach or club invite code below to link a team.
                  </div>
                ) : (
                  <div className="border-t border-b border-[var(--mr-wb-hairline)] divide-y divide-[var(--mr-wb-hairline)]">
                    {myTeams.map((team) => {
                      const isActive = activeTeamId === team.brand.teamId;
                      return (
                        <div
                          key={team.brand.teamId}
                          className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-ap-ink dark:text-ap-chalk flex items-center gap-2">
                              <span>{team.brand.name}</span>
                              <span className="font-mono text-[10px] uppercase text-ap-muted dark:text-ap-muted-dark">
                                {team.myRole.replace(/_/g, ' ')}
                              </span>
                            </div>
                            <div className="text-[11px] text-ap-muted dark:text-ap-muted-dark">
                              {team.memberships.length} members
                              {team.brand.joinCode ? (
                                <>
                                  {' '}· Join code{' '}
                                  <span className="font-mono font-bold text-ap-ink dark:text-ap-chalk">
                                    {team.brand.joinCode}
                                  </span>
                                </>
                              ) : null}
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            {onOpenTeamMessages && (
                              <button
                                type="button"
                                onClick={() => {
                                  onSelectActiveTeam(team.brand.teamId);
                                  onOpenTeamMessages('ALL_TEAM');
                                }}
                                className="min-h-[34px] px-3 py-1 rounded-md border border-[var(--mr-wb-hairline)] font-semibold text-ap-ink dark:text-ap-chalk hover:bg-[#121413]/[0.04] dark:hover:bg-white/[0.06] inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <MessageSquare className="w-3.5 h-3.5 text-[#B83A24]" />
                                <span>Team &amp; Coach Chat</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onSelectActiveTeam(isActive ? null : team.brand.teamId)}
                              className={`min-h-[34px] px-3 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                                isActive
                                  ? 'bg-[#121413] text-[#F6F3EC] dark:bg-[#F6F3EC] dark:text-[#121413]'
                                  : 'border border-[var(--mr-wb-hairline)] text-ap-ink dark:text-ap-chalk'
                              }`}
                            >
                              {isActive ? 'Active Workspace' : 'Switch'}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Coach Contact & Connected Roster */}
              <div className="space-y-2">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[11px] font-mono font-bold uppercase tracking-[0.08em] text-ap-muted dark:text-ap-muted-dark">
                    Coaches &amp; Connected Training Partners ({coachesAndPeers.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(selfInviteCode);
                      setCopiedCode(true);
                      window.setTimeout(() => setCopiedCode(false), 2000);
                    }}
                    className="text-[11px] font-mono text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-white cursor-pointer"
                  >
                    Your Invite Code: <strong className="text-ap-ink dark:text-ap-chalk">{selfInviteCode}</strong>{' '}
                    ({copiedCode ? 'Copied' : 'Copy'})
                  </button>
                </div>

                {coachesAndPeers.length > 0 && (
                  <div className="border-t border-b border-[var(--mr-wb-hairline)] divide-y divide-[var(--mr-wb-hairline)]">
                    {coachesAndPeers.map((person) => (
                      <div
                        key={person.id}
                        className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <div className="font-bold text-ap-ink dark:text-ap-chalk">
                            {person.name}
                          </div>
                          <div className="text-[11px] font-mono text-ap-muted dark:text-ap-muted-dark">
                            {person.role === 'COACH_EDIT' ? 'Coach (Plan & Telemetry Access)' : 'Training Partner'}
                            {person.primarySport ? ` · ${person.primarySport}` : ''}
                          </div>
                        </div>
                        {onOpenTeamMessages && activeTeam && (
                          <button
                            type="button"
                            onClick={() => onOpenTeamMessages('DIRECT_TRANSPARENT')}
                            className="min-h-[34px] px-2.5 py-1 rounded-md border border-[var(--mr-wb-hairline)] font-semibold text-ap-ink dark:text-ap-chalk inline-flex items-center gap-1 cursor-pointer"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            <span>Message</span>
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* Link a Coach or Club by Invite Code */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!joinQuery.trim()) return;
                    onAddFollowByInviteOrName(joinQuery.trim(), joinRole, 'Running');
                    setJoinQuery('');
                  }}
                  className="pt-2 flex flex-wrap items-center gap-2"
                >
                  <input
                    type="text"
                    value={joinQuery}
                    onChange={(e) => setJoinQuery(e.target.value)}
                    placeholder="Enter coach invite code or athlete name…"
                    className="flex-1 min-w-[200px] min-h-[36px] px-2.5 py-1.5 rounded-md border border-[var(--mr-wb-hairline)] bg-[var(--mr-wb-surface)] text-xs text-ap-ink dark:text-ap-chalk"
                  />
                  <select
                    value={joinRole}
                    onChange={(e) => setJoinRole(e.target.value as 'COACH_EDIT' | 'FRIEND_VIEW')}
                    aria-label="Connection permission role"
                    className="min-h-[36px] px-2.5 py-1.5 rounded-md border border-[var(--mr-wb-hairline)] bg-[var(--mr-wb-surface)] text-xs text-ap-ink dark:text-ap-chalk"
                  >
                    <option value="COACH_EDIT">Coach Access</option>
                    <option value="FRIEND_VIEW">Teammate View</option>
                  </select>
                  <button
                    type="submit"
                    className="ap-btn-primary min-h-[36px] px-3.5 py-1.5 text-xs font-bold cursor-pointer"
                  >
                    Connect
                  </button>
                </form>
              </div>

              {/* Clean-Room & Telemetry Privacy Toggles */}
              <div className="space-y-2 pt-2 border-t border-[var(--mr-wb-hairline)]">
                <div className="text-[11px] font-mono font-bold uppercase tracking-[0.08em] text-ap-muted dark:text-ap-muted-dark inline-flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5 text-[#1E4D36]" />
                  <span>Coach &amp; Peer Sharing Privacy</span>
                </div>
                <div className="divide-y divide-[var(--mr-wb-hairline)] border-t border-b border-[var(--mr-wb-hairline)] text-xs">
                  <label className="py-2.5 flex items-center justify-between gap-3 cursor-pointer">
                    <span className="text-ap-ink dark:text-ap-chalk">
                      Strava clean-room shield (redact raw Strava GPS/streams from peers &amp; AI)
                    </span>
                    <input
                      type="checkbox"
                      checked={Boolean(effectiveSelfPrivacySettings.stravaComplianceShield)}
                      onChange={(e) =>
                        onUpdateSelfPrivacy((prev) => ({
                          ...prev,
                          stravaComplianceShield: e.target.checked,
                        }))
                      }
                      className="w-4 h-4 accent-[#B83A24] cursor-pointer"
                    />
                  </label>
                  <label className="py-2.5 flex items-center justify-between gap-3 cursor-pointer">
                    <span className="text-ap-ink dark:text-ap-chalk">
                      Allow connected coaches to assign &amp; edit scheduled calendar workouts
                    </span>
                    <input
                      type="checkbox"
                      checked={Boolean(effectiveSelfPrivacySettings.allowCoachCalendarEdits)}
                      onChange={(e) =>
                        onUpdateSelfPrivacy((prev) => ({
                          ...prev,
                          allowCoachCalendarEdits: e.target.checked,
                        }))
                      }
                      className="w-4 h-4 accent-[#B83A24] cursor-pointer"
                    />
                  </label>
                  <label className="py-2.5 flex items-center justify-between gap-3 cursor-pointer">
                    <span className="text-ap-ink dark:text-ap-chalk">
                      Share HRV, resting HR &amp; readiness with connected coaches
                    </span>
                    <input
                      type="checkbox"
                      checked={effectiveSelfPrivacySettings.shareWellnessAndHrv !== 'PRIVATE'}
                      onChange={(e) =>
                        onUpdateSelfPrivacy((prev) => ({
                          ...prev,
                          shareWellnessAndHrv: e.target.checked ? 'COACHES_ONLY' : 'PRIVATE',
                        }))
                      }
                      className="w-4 h-4 accent-[#B83A24] cursor-pointer"
                    />
                  </label>
                </div>
              </div>
            </div>
          )}

          {/* ==============================================================
              SECTION 4: CONNECTED WATCHES & SYNC
             ============================================================== */}
          {activeSection === 'connections' && (
            <div data-testid="settings-connections-panel" className="space-y-5 max-w-3xl">
              <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-[var(--mr-wb-hairline)]">
                <div>
                  <h2 className="text-base font-bold text-ap-ink dark:text-ap-chalk inline-flex items-center gap-2">
                    <Database className="w-4 h-4 text-[#1E4D36]" />
                    <span>Connected Watches &amp; Telemetry Sync</span>
                  </h2>
                  <p className="text-xs text-ap-muted dark:text-ap-muted-dark mt-0.5">
                    {idbSavedAt
                      ? `Local vault last synced ${new Date(idbSavedAt).toLocaleString()}`
                      : 'Connect your GPS watch or import .FIT / .GPX files directly.'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isSyncing}
                    onClick={() => void onSyncNow(true)}
                    className="min-h-[36px] px-3 py-1.5 rounded-md border border-[var(--mr-wb-hairline)] text-xs font-semibold text-ap-ink dark:text-ap-chalk inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                    <span>{isSyncing ? 'Syncing…' : 'Sync Now'}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="settings-open-data-sources-btn"
                    onClick={handleOpenDataSources}
                    className="ap-btn-primary min-h-[36px] px-3.5 py-1.5 text-xs font-bold cursor-pointer"
                  >
                    Manage Connectors
                  </button>
                </div>
              </div>

              <div className="border-t border-b border-[var(--mr-wb-hairline)] divide-y divide-[var(--mr-wb-hairline)] text-xs">
                {[
                  {
                    name: 'Strava',
                    desc: 'Activities, HR/pace/power streams & private clean-room sync',
                    connected: Boolean(connectionStatus.stravaConnected),
                  },
                  {
                    name: 'Garmin Connect',
                    desc: 'Direct watch sync, HRV, sleep & Training Status',
                    connected: Boolean(connectionStatus.garminConnected),
                  },
                  {
                    name: 'COROS',
                    desc: 'Direct COROS Training Hub watch activities & pace streams',
                    connected: Boolean(connectionStatus.corosConnected),
                  },
                  {
                    name: 'Wahoo Fitness',
                    desc: 'ELEMNT bike computers, KICKR trainers & workouts',
                    connected: Boolean(connectionStatus.wahooConnected),
                  },
                  {
                    name: 'Polar Flow',
                    desc: 'Polar Vantage/Pacer workouts & nightly recovery',
                    connected: Boolean(connectionStatus.polarConnected),
                  },
                  {
                    name: 'Intervals.icu',
                    desc: 'Cross-platform wellness, eFTP & historical archive',
                    connected: Boolean(intervalsConnected),
                  },
                ].map((provider) => (
                  <div
                    key={provider.name}
                    className="py-3 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <div className="font-bold text-ap-ink dark:text-ap-chalk">
                        {provider.name}
                      </div>
                      <div className="text-[11px] text-ap-muted dark:text-ap-muted-dark">
                        {provider.desc}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span
                        className={`font-mono text-[11px] font-bold ${
                          provider.connected
                            ? 'text-[#1E4D36] dark:text-[#86efac]'
                            : 'text-ap-muted dark:text-ap-muted-dark'
                        }`}
                      >
                        {provider.connected ? 'Connected ●' : 'Not connected'}
                      </span>
                      <button
                        type="button"
                        onClick={handleOpenDataSources}
                        className="min-h-[32px] px-2.5 py-1 rounded border border-[var(--mr-wb-hairline)] text-xs font-semibold text-ap-ink dark:text-ap-chalk hover:bg-[#121413]/[0.04] dark:hover:bg-white/[0.06] cursor-pointer"
                      >
                        {provider.connected ? 'Configure' : 'Connect'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ==============================================================
              SECTION 5: THEMES, DISPLAY & ACCOUNT
             ============================================================== */}
          {activeSection === 'display' && (
            <div data-testid="settings-display-panel" className="space-y-7 max-w-3xl">
              <div>
                <h2 className="text-base font-semibold text-ap-ink dark:text-ap-chalk inline-flex items-center gap-2">
                  <Sliders className="w-4 h-4 ap-text-brand" />
                  <span>Themes, Display &amp; Account</span>
                </h2>
                <p className="text-xs text-ap-muted dark:text-ap-muted-dark mt-0.5">
                  Pick a fresh design atmosphere, adjust appearance, units, environment, and manage your session.
                </p>
              </div>

              {/* 5 Curated Modern Design Themes Gallery */}
              {onSelectDesignTheme && (
                <div className="space-y-2.5">
                  <div className="text-xs font-semibold text-ap-ink dark:text-ap-chalk">
                    Design Theme
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {DESIGN_THEME_LIST.map((theme) => {
                      const active = designTheme === theme.id;
                      return (
                        <button
                          key={theme.id}
                          type="button"
                          data-testid={`design-theme-${theme.id}`}
                          aria-pressed={active}
                          onClick={() => onSelectDesignTheme(theme.id)}
                          className={`text-left p-3.5 rounded-2xl transition-all cursor-pointer ${
                            active
                              ? 'ring-2 ring-[var(--ap-school-accent)] bg-[var(--mr-wb-inset)]/60'
                              : 'bg-[var(--mr-wb-inset)]/35 hover:bg-[var(--mr-wb-inset)]/70'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-2">
                            <div className="flex items-center gap-1.5">
                              {theme.previewSwatches.map((hex, i) => (
                                <span
                                  key={i}
                                  className="w-4 h-4 rounded-full border border-black/10 dark:border-white/15"
                                  style={{ backgroundColor: hex }}
                                />
                              ))}
                            </div>
                            {active && (
                              <span className="text-[11px] font-semibold ap-text-brand">
                                Active
                              </span>
                            )}
                          </div>
                          <div className="text-xs font-semibold text-ap-ink dark:text-ap-chalk">
                            {theme.name}
                          </div>
                          <div className="text-[11px] text-ap-muted dark:text-ap-muted-dark mt-0.5 leading-snug">
                            {theme.tagline}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06] text-xs">
                {/* Light / Dark / Auto Appearance */}
                {onSelectSundownPolicy ? (
                  <div className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="font-semibold text-ap-ink dark:text-ap-chalk">Appearance</div>
                      <div className="text-[11px] text-ap-muted dark:text-ap-muted-dark">
                        Auto switches to Dark mode around local sunset (~{sunsetLabel12h})
                      </div>
                    </div>
                    <div className="inline-flex rounded-xl p-1 bg-[var(--mr-wb-inset)]">
                      {(
                        [
                          { id: 'DAYTIME_ONLY', label: 'Light' },
                          { id: 'ALWAYS_MIDNIGHT_SLATE', label: 'Dark' },
                          { id: 'AUTO_MIDNIGHT_SLATE', label: 'Auto' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={sundownPolicy === opt.id}
                          onClick={() => onSelectSundownPolicy(opt.id)}
                          className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                            sundownPolicy === opt.id
                              ? 'bg-white dark:bg-[#232725] text-ap-ink dark:text-ap-chalk shadow-xs'
                              : 'text-ap-muted dark:text-ap-muted-dark'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : onToggleDark ? (
                  <div className="py-3.5 flex items-center justify-between gap-3">
                    <div>
                      <div className="font-semibold text-ap-ink dark:text-ap-chalk">Appearance</div>
                      <div className="text-[11px] text-ap-muted dark:text-ap-muted-dark">
                        Switch between light and dark canvas
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={onToggleDark}
                      className="min-h-[34px] px-3 py-1 rounded-xl bg-[var(--mr-wb-inset)] font-semibold text-ap-ink dark:text-ap-chalk inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {isDark ? <Sun className="w-3.5 h-3.5 text-[#FBBF24]" /> : <Moon className="w-3.5 h-3.5" />}
                      <span>{isDark ? 'Dark Mode' : 'Light Mode'}</span>
                    </button>
                  </div>
                ) : null}

                {/* Daytime Tint */}
                {onSelectDaytimePalette && sundownPolicy !== 'ALWAYS_MIDNIGHT_SLATE' && (
                  <div className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="font-semibold text-ap-ink dark:text-ap-chalk">Daytime Tint</div>
                      <div className="text-[11px] text-ap-muted dark:text-ap-muted-dark">
                        Warm Daylight vs. cool Track Pine surface tint
                      </div>
                    </div>
                    <div className="inline-flex rounded-xl p-1 bg-[var(--mr-wb-inset)]">
                      {(
                        [
                          { id: 'DAYLIGHT', label: 'Daylight' },
                          { id: 'TRACK_PINE', label: 'Track Pine' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={daytimePalette === opt.id}
                          onClick={() => onSelectDaytimePalette(opt.id)}
                          className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                            daytimePalette === opt.id
                              ? 'bg-white dark:bg-[#232725] text-ap-ink dark:text-ap-chalk shadow-xs'
                              : 'text-ap-muted dark:text-ap-muted-dark'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Seasonal Accent Schemes */}
                {onSelectSeasonalPreference && (
                  <div
                    data-testid="appearance-seasonal-scheme"
                    className="py-3.5 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-semibold text-ap-ink dark:text-ap-chalk">
                          {activeTeam?.brand?.primaryHex ? 'Personal Seasonal Accent' : 'Seasonal Accent'}
                        </div>
                        <div className="text-[11px] text-ap-muted dark:text-ap-muted-dark">
                          Accent color tuned to each championship season
                        </div>
                      </div>
                      <button
                        type="button"
                        role="menuitemradio"
                        aria-checked={seasonalPreference === 'auto'}
                        data-testid="seasonal-scheme-auto"
                        onClick={() => onSelectSeasonalPreference('auto')}
                        className={`min-h-[44px] sm:min-h-[32px] px-3 py-1 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                          seasonalPreference === 'auto'
                            ? 'bg-[#121413] text-[#F6F3EC] dark:bg-[#F6F3EC] dark:text-[#121413]'
                            : 'bg-[var(--mr-wb-inset)] text-ap-muted dark:text-ap-muted-dark'
                        }`}
                      >
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{
                            backgroundColor: isDark
                              ? SEASONAL_PALETTES[autoSeasonEdition].swatchDarkHex
                              : SEASONAL_PALETTES[autoSeasonEdition].swatchHex,
                          }}
                        />
                        <span>Auto · {SEASONAL_PALETTES[autoSeasonEdition].shortLabel}</span>
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {SEASONAL_PALETTE_LIST.map((ed) => {
                        const isExplicit = seasonalPreference === ed.id;
                        const isAutoActive = seasonalPreference === 'auto' && activeSeasonEdition === ed.id;
                        return (
                          <button
                            key={ed.id}
                            type="button"
                            role="menuitemradio"
                            aria-checked={isExplicit}
                            data-testid={`seasonal-scheme-${ed.id}`}
                            onClick={() => onSelectSeasonalPreference(ed.id)}
                            className={`min-h-[44px] sm:min-h-[32px] px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                              isExplicit
                                ? 'bg-[#121413] text-[#F6F3EC] dark:bg-[#F6F3EC] dark:text-[#121413]'
                                : isAutoActive
                                  ? 'bg-[var(--mr-wb-inset)] text-ap-ink dark:text-ap-chalk underline decoration-2 underline-offset-4'
                                  : 'bg-[var(--mr-wb-inset)]/60 text-ap-muted dark:text-ap-muted-dark'
                            }`}
                          >
                            <span
                              className="w-2 h-2 rounded-full"
                              style={{ backgroundColor: isDark ? ed.swatchDarkHex : ed.swatchHex }}
                            />
                            <span>{ed.shortLabel}</span>
                          </button>
                        );
                      })}
                    </div>
                    {activeTeam?.brand?.primaryHex && (
                      <p
                        data-testid="seasonal-scheme-team-override-note"
                        className="text-[11px] text-ap-muted dark:text-ap-muted-dark"
                      >
                        School color active in team view; seasonal colors apply in Personal mode.
                      </p>
                    )}
                  </div>
                )}

                {setDistanceUnit && (
                  <div className="py-3.5 flex items-center justify-between gap-3">
                    <div>
                      <div className="font-semibold text-ap-ink dark:text-ap-chalk">Distance Units</div>
                      <div className="text-[11px] text-ap-muted dark:text-ap-muted-dark">
                        Applied across paces, splits, maps, and Gear Locker wear bars
                      </div>
                    </div>
                    <div className="inline-flex rounded-xl p-1 bg-[var(--mr-wb-inset)]">
                      {(['mi', 'km'] as const).map((u) => (
                        <button
                          key={u}
                          type="button"
                          onClick={() => {
                            setDistanceUnit(u);
                            try {
                              localStorage.setItem('thresh_distance_unit_user_set', '1');
                            } catch {
                              // ignore
                            }
                          }}
                          className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                            distanceUnit === u
                              ? 'bg-white dark:bg-[#232725] text-ap-ink dark:text-ap-chalk shadow-xs'
                              : 'text-ap-muted dark:text-ap-muted-dark'
                          }`}
                        >
                          {u === 'mi' ? 'Miles (mi)' : 'Metric (km)'}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {onToggleAthleteViewMode && (
                  <div className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="font-semibold text-ap-ink dark:text-ap-chalk">
                        Team Athlete Workspace
                      </div>
                      <div className="text-[11px] text-ap-muted dark:text-ap-muted-dark">
                        Switch between focused Simple Team View and full Performance Analytics
                      </div>
                    </div>
                    <div
                      role="group"
                      aria-label="Team athlete workspace mode"
                      className="inline-flex rounded-xl p-1 bg-[var(--mr-wb-inset)]"
                    >
                      <button
                        type="button"
                        data-testid={isSchoolAthleteMode ? undefined : 'toggle-athlete-view-mode-btn'}
                        aria-pressed={isSchoolAthleteMode}
                        onClick={() => {
                          if (!isSchoolAthleteMode) onToggleAthleteViewMode();
                        }}
                        className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                          isSchoolAthleteMode
                            ? 'bg-white dark:bg-[#232725] text-ap-ink dark:text-ap-chalk shadow-xs'
                            : 'text-ap-muted dark:text-ap-muted-dark'
                        }`}
                      >
                        Simple Team View
                      </button>
                      <button
                        type="button"
                        data-testid={isSchoolAthleteMode ? 'toggle-athlete-view-mode-btn' : undefined}
                        aria-pressed={!isSchoolAthleteMode}
                        onClick={() => {
                          if (isSchoolAthleteMode) onToggleAthleteViewMode();
                        }}
                        className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                          !isSchoolAthleteMode
                            ? 'bg-[var(--ap-school-accent)] text-white shadow-xs'
                            : 'text-ap-muted dark:text-ap-muted-dark'
                        }`}
                      >
                        Performance Analytics
                      </button>
                    </div>
                  </div>
                )}

                {onTogglePlainLanguage && (
                  <div className="py-3.5 flex items-center justify-between gap-3">
                    <div>
                      <div className="font-semibold text-ap-ink dark:text-ap-chalk">Metrics Density</div>
                      <div className="text-[11px] text-ap-muted dark:text-ap-muted-dark">
                        Simple plain-English overview vs. full Pro physiological telemetry
                      </div>
                    </div>
                    <div
                      role="group"
                      aria-label="Metrics detail level"
                      data-testid="settings-density-toggle"
                      className="inline-flex rounded-xl p-1 bg-[var(--mr-wb-inset)]"
                    >
                      <button
                        type="button"
                        data-testid="density-mode-simple"
                        aria-pressed={plainLanguageMode}
                        onClick={() => {
                          if (!plainLanguageMode) onTogglePlainLanguage();
                        }}
                        className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                          plainLanguageMode
                            ? 'bg-white dark:bg-[#232725] text-ap-ink dark:text-ap-chalk shadow-xs'
                            : 'text-ap-muted dark:text-ap-muted-dark'
                        }`}
                      >
                        Simple
                      </button>
                      <button
                        type="button"
                        data-testid="density-mode-pro"
                        aria-pressed={!plainLanguageMode}
                        onClick={() => {
                          if (plainLanguageMode) onTogglePlainLanguage();
                        }}
                        className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                          !plainLanguageMode
                            ? 'bg-[var(--ap-school-accent)] text-white shadow-xs'
                            : 'text-ap-muted dark:text-ap-muted-dark'
                        }`}
                      >
                        Pro
                      </button>
                    </div>
                  </div>
                )}

                {/* Environment Filter */}
                <div className="py-3.5 flex items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-ap-ink dark:text-ap-chalk">Environment Filter</div>
                    <div className="text-[11px] text-ap-muted dark:text-ap-muted-dark">
                      Scope charts &amp; calendar to outdoor, indoor trainer, or all workouts
                    </div>
                  </div>
                  <div className="inline-flex rounded-xl p-1 bg-[var(--mr-wb-inset)]">
                    {(
                      [
                        { id: 'COMBINED', label: 'All' },
                        { id: 'OUTDOOR', label: 'Outdoor' },
                        { id: 'INDOOR', label: 'Indoor' },
                      ] as const
                    ).map((env) => (
                      <button
                        key={env.id}
                        type="button"
                        onClick={() => setEnvFilter(env.id)}
                        className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                          envFilter === env.id
                            ? 'bg-white dark:bg-[#232725] text-ap-ink dark:text-ap-chalk shadow-xs'
                            : 'text-ap-muted dark:text-ap-muted-dark'
                        }`}
                      >
                        {env.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="py-3.5 flex items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-ap-ink dark:text-ap-chalk">Text Size</div>
                    <div className="text-[11px] text-ap-muted dark:text-ap-muted-dark">
                      Scale cockpit readability for trackside sun or desktop density
                    </div>
                  </div>
                  <div className="inline-flex rounded-xl p-1 bg-[var(--mr-wb-inset)]">
                    {(
                      [
                        { id: 'standard', label: 'Standard' },
                        { id: 'large', label: 'Large' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        data-testid={`header-text-scale-${opt.id}`}
                        onClick={() => {
                          setSavedTextScale(opt.id);
                          setTextScale(opt.id);
                        }}
                        className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                          textScale === opt.id
                            ? 'bg-white dark:bg-[#232725] text-ap-ink dark:text-ap-chalk shadow-xs'
                            : 'text-ap-muted dark:text-ap-muted-dark'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="py-3.5 flex items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-ap-ink dark:text-ap-chalk">Install App</div>
                    <div className="text-[11px] text-ap-muted dark:text-ap-muted-dark">
                      Run MeetReady offline as a standalone desktop or mobile app
                    </div>
                  </div>
                  <PWAInstallButton variant="compact" />
                </div>
              </div>

              {/* Help, Tour, Sign Out & Reset Footer */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <div className="flex flex-wrap items-center gap-2">
                  {onOpenMetricsGuide && (
                    <button
                      type="button"
                      onClick={onOpenMetricsGuide}
                      className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-[var(--mr-wb-inset)] text-xs font-semibold text-ap-ink dark:text-ap-chalk inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <HelpCircle className="w-3.5 h-3.5" />
                      <span>Metrics &amp; Science Guide</span>
                    </button>
                  )}
                  {onReplayQuickTour && (
                    <button
                      type="button"
                      onClick={onReplayQuickTour}
                      className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-[var(--mr-wb-inset)] text-xs font-semibold text-ap-ink dark:text-ap-chalk cursor-pointer"
                    >
                      Replay Quick Tour
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {onLogoutAndClearData && (
                    <button
                      type="button"
                      onClick={onLogoutAndClearData}
                      className="min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-500/10 cursor-pointer"
                    >
                      Reset Local Data
                    </button>
                  )}
                  {onLogout && (
                    <button
                      type="button"
                      onClick={onLogout}
                      className="min-h-[36px] px-4 py-1.5 rounded-xl bg-rose-500/10 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sign Out</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
