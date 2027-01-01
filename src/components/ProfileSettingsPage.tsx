import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bike,
  Check,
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
import { SettingsConnectionsSection } from './settings/SettingsConnectionsSection';
import { SettingsAccountSecuritySection } from './settings/SettingsAccountSecuritySection';
import { useSessionAuth } from '../contexts/SessionAuthContext';
import { useTelemetryWorkspace } from '../contexts/TelemetryWorkspaceContext';
import { useTeamCoach } from '../contexts/TeamCoachContext';
import { ShoeSpikeClosetSection } from './goals/ShoeSpikeClosetSection';
import { StudentAthleteProfileCard } from './athlete/StudentAthleteProfileCard';
import { TrackProgressionAndCalibrationPanel } from './track/TrackProgressionAndCalibrationPanel';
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
import { PageGuideTrigger } from './ui/PageGuideTrigger';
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
  mobileLabel: string;
  subtitle: string;
}> = [
  { id: 'profile', label: 'Profile, Zones & PRs', mobileLabel: 'Profile & Age', subtitle: 'Age, thresholds, HR/pace/power & PRs' },
  { id: 'gear', label: 'Gear Locker', mobileLabel: 'Gear', subtitle: 'Shoes, spikes & cycling hardware' },
  { id: 'teams', label: 'Teams, Clubs & Coaches', mobileLabel: 'Teams', subtitle: 'Memberships, coach chat & invites' },
  { id: 'connections', label: 'Watches & Sync', mobileLabel: 'Watches & Sync', subtitle: 'Strava, Garmin, COROS, Wahoo, .FIT' },
  { id: 'display', label: 'Themes, Display & Account', mobileLabel: 'Display & Account', subtitle: 'Design themes, appearance, units & sign out' },
];

export const ProfileSettingsPage: React.FC<ProfileSettingsPageProps> = ({
  initialSection = 'profile',
  onBack,
  backLabel = 'Back to Today',
  onOpenCoachDesk,
}) => {
  const {
    currentUser,
    onUserUpdated,
    isSampleDemoMode,
    intervalsConnected,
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
    onSyncProfileFromRemote,
  } = useSessionAuth();

  const {
    effectiveAthleteProfile,
    effectiveActivities,
    effectiveWellnessDays,
    effectiveGearItems,
    latestWellness,
    latestWeightKg,
    envFilter,
    setEnvFilter,
    handleSaveProfileOverride,
    handleSaveGearItems,
    handleOpenOfficialRaceModal,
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

  const [activeSection, setActiveSection] = useState<ProfileSettingsSectionId>(() => {
    try {
      const requested = window.sessionStorage.getItem('mr_settings_initial_section');
      if (
        requested === 'profile' ||
        requested === 'gear' ||
        requested === 'teams' ||
        requested === 'connections' ||
        requested === 'display'
      ) {
        window.sessionStorage.removeItem('mr_settings_initial_section');
        return requested;
      }
    } catch {
      // ignore
    }
    return initialSection;
  });

  useEffect(() => {
    const onOpenSection = (ev: Event) => {
      const detail = (ev as CustomEvent<ProfileSettingsSectionId>).detail;
      if (
        detail === 'profile' ||
        detail === 'gear' ||
        detail === 'teams' ||
        detail === 'connections' ||
        detail === 'display'
      ) {
        setActiveSection(detail);
      }
    };
    window.addEventListener('mr:open-settings-section', onOpenSection);
    return () => window.removeEventListener('mr:open-settings-section', onOpenSection);
  }, []);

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
  const [birthMonthYearInput, setBirthMonthYearInput] = useState<string>(
    () => currentUser?.birthMonthYear || effectiveAthleteProfile.birthMonthYear || ''
  );
  const [isSavingAge, setIsSavingAge] = useState(false);
  const [ageFeedback, setAgeFeedback] = useState<string | null>(null);
  const [ageError, setAgeError] = useState<string | null>(null);

  useEffect(() => {
    const incoming = currentUser?.birthMonthYear || effectiveAthleteProfile.birthMonthYear || '';
    if (incoming) {
      setBirthMonthYearInput((prev) => prev || incoming);
    }
  }, [currentUser?.birthMonthYear, effectiveAthleteProfile.birthMonthYear]);

  useEffect(() => {
    if (activeSection !== 'profile') return;
    try {
      if (window.sessionStorage.getItem('mr_settings_focus_anchor') === 'age') {
        window.sessionStorage.removeItem('mr_settings_focus_anchor');
        window.setTimeout(() => {
          document.getElementById('settings-age-verification')?.scrollIntoView({
            behavior: 'smooth',
            block: 'center',
          });
          document.querySelector<HTMLInputElement>('[data-testid="settings-birth-month-input"]')?.focus();
        }, 120);
      }
    } catch {
      // ignore
    }
  }, [activeSection]);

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

  const persistedDob = currentUser?.birthMonthYear || effectiveAthleteProfile.birthMonthYear || '';
  const ageCompliance = useMemo(
    () => resolveAthleteAgeTier({ birthMonthYear: persistedDob || undefined }),
    [persistedDob]
  );
  const isPersistedMinorDobLocked = Boolean(ageCompliance.isMinorU18 && persistedDob);
  const isAgeVerified = /^\d{4}-(0[1-9]|1[0-2])$/.test(persistedDob);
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

  const persistBirthMonthYear = async (rawValue: string): Promise<{ ok: boolean; value?: string }> => {
    const clean = rawValue.trim();
    if (!clean) return { ok: true };
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(clean)) {
      setAgeError('Please enter a valid birth month and year (YYYY-MM).');
      return { ok: false };
    }
    if (isPersistedMinorDobLocked && clean !== persistedDob) {
      setAgeError('U18 birth date is locked under MeetReady SafeSport policy.');
      return { ok: false };
    }
    const candidateTier = resolveAthleteAgeTier({ birthMonthYear: clean });
    if (candidateTier.isUnder13) {
      setAgeError('MeetReady accounts require athletes to be 13 or older (COPPA).');
      return { ok: false };
    }
    if (currentUser?.id?.startsWith('usr_') && !isSampleDemoMode) {
      const resp = await fetch('/api/auth/birth-month', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ birthMonthYear: clean }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        user?: NonNullable<typeof currentUser>;
      };
      if (!resp.ok) {
        setAgeError(data.error || 'Could not verify your birth month and year.');
        return { ok: false };
      }
      if (data.user && onUserUpdated) {
        onUserUpdated(data.user);
      }
    }
    return { ok: true, value: clean };
  };

  const handleVerifyAgeOnly = async () => {
    setAgeError(null);
    setAgeFeedback(null);
    if (!birthMonthYearInput.trim()) {
      setAgeError('Select your birth month and year to verify.');
      return;
    }
    setIsSavingAge(true);
    try {
      const res = await persistBirthMonthYear(birthMonthYearInput);
      if (!res.ok || !res.value) return;
      const updated = buildCompleteAthleteProfile({
        ...effectiveAthleteProfile,
        birthMonthYear: res.value,
        source: 'CUSTOM_OVERRIDE',
      });
      await handleSaveProfileOverride(updated);
      const tier = resolveAthleteAgeTier({ birthMonthYear: res.value });
      setAgeFeedback(
        tier.isMinorU18
          ? 'Saved. U18 SafeSport protections are active.'
          : 'Age verified (18+). Training Pods and WMA benchmarks are now unlocked.'
      );
      window.setTimeout(() => setAgeFeedback(null), 5000);
    } catch (err) {
      setAgeError(err instanceof Error ? err.message : 'Unable to save birth month and year.');
    } finally {
      setIsSavingAge(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingProfile(true);
    setSaveFeedback(null);
    setAgeError(null);
    try {
      let verifiedDob: string | undefined = effectiveAthleteProfile.birthMonthYear;
      if (birthMonthYearInput.trim() && birthMonthYearInput.trim() !== persistedDob) {
        const ageRes = await persistBirthMonthYear(birthMonthYearInput);
        if (!ageRes.ok) return;
        verifiedDob = ageRes.value;
      } else if (persistedDob) {
        verifiedDob = persistedDob;
      }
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
        birthMonthYear: verifiedDob,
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
      className="px-2.5 sm:px-0 pt-2 sm:pt-0 pb-24 md:pb-8 space-y-4"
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

        <div className="flex flex-wrap items-center gap-2">
          <PageGuideTrigger pageId="settings" />
          <button
            type="button"
            data-testid="settings-back-to-workspace-btn"
            onClick={() => (onBack ? onBack() : handleOpenTodayTab())}
            className="ap-btn-secondary !min-h-[44px] sm:!min-h-[36px] !px-3.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{backLabel}</span>
          </button>
        </div>
      </div>

      {/* Main Split: Airy Left Rail + Open Elevated Right Canvas */}
      <div className="grid grid-cols-1 md:grid-cols-[236px_minmax(0,1fr)] gap-5 items-start min-h-[620px]">
        {/* Left Navigation Rail (All 5 tabs visible on mobile via wrap, vertical rail on md+) */}
        <nav
          aria-label="Profile and settings sections"
          className="flex flex-wrap md:flex-col gap-1.5"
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
                className={`min-h-[42px] md:min-h-[44px] md:w-full text-left px-3 md:px-3.5 py-2 md:py-2.5 rounded-full md:rounded-2xl transition-colors cursor-pointer ${
                  active
                    ? 'mr-open-surface text-ap-ink dark:text-ap-chalk font-semibold'
                    : 'text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk hover:bg-black/[0.03] dark:hover:bg-white/[0.04] font-medium'
                }`}
              >
                <div className="text-[12px] md:text-[13px] leading-tight whitespace-nowrap md:whitespace-normal">
                  <span className="md:hidden">{item.mobileLabel}</span>
                  <span className="hidden md:inline">{item.label}</span>
                </div>
                <div className="hidden md:block mt-0.5 text-[11px] font-normal text-ap-muted dark:text-ap-muted-dark">
                  {item.subtitle}
                </div>
              </button>
            );
          })}
        </nav>

        {/* Right Content Canvas (Open Borderless Surface) */}
        <div data-tour-anchor="settings-right-canvas" className="mr-open-surface p-4 sm:p-7 space-y-6 min-w-0">
          {/* ==============================================================
              SECTION 1: PROFILE, THRESHOLDS, ZONES & PRS
             ============================================================== */}
          {activeSection === 'profile' && (
            <form onSubmit={handleSaveProfile} className="space-y-6 max-w-3xl">
              <div
                data-tour-anchor="settings-thresholds-grid"
                className="space-y-6"
              >
              <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-[var(--mr-wb-hairline)]">
                <div>
                  <h2 className="text-base font-semibold text-ap-ink dark:text-ap-chalk">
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
                    className="ap-btn-secondary !min-h-[44px] sm:!min-h-[36px] !px-3.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trophy className="w-3.5 h-3.5 ap-text-brand" />
                    <span>Import Official PRs</span>
                  </button>
                  {intervalsConnected && (
                    <button
                      type="button"
                      disabled={isSyncingProfile}
                      onClick={() => void onSyncProfileFromRemote()}
                      className="ap-btn-secondary !min-h-[44px] sm:!min-h-[36px] !px-3.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isSyncingProfile ? 'animate-spin' : ''}`} />
                      <span>Sync Remote</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Age Verification & Birth Month/Year */}
              <div
                id="settings-age-verification"
                data-testid="settings-age-verification-card"
                className="p-4 rounded-2xl bg-[var(--mr-wb-inset)]/60 border border-[var(--mr-wb-hairline)] space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div className="space-y-0.5 min-w-0">
                    <div className="text-xs font-bold text-ap-ink dark:text-ap-chalk inline-flex items-center gap-1.5">
                      <Shield className="w-3.5 h-3.5 text-[#1E4D36] dark:text-[#86efac] shrink-0" />
                      <span>Age Verification (Birth Month &amp; Year)</span>
                    </div>
                    <p className="text-[11px] text-ap-muted dark:text-ap-muted-dark leading-snug">
                      Required for Private Training Pods (18+), WMA age-graded benchmarks, and U18 SafeSport protections. Month &amp; year only.
                    </p>
                  </div>
                  <span
                    className={`self-start sm:self-auto shrink-0 px-2.5 py-0.5 rounded-full font-mono text-[10px] font-bold border ${
                      isAgeVerified
                        ? ageCompliance.isMinorU18
                          ? 'border-[#E5CD8F] bg-[#FAF3DF] text-[#8A4A06] dark:bg-[#F59E0B]/20 dark:text-[#FCD34D]'
                          : 'border-[#A9CBB8] bg-[#E4EFE9] text-[#1E4D36] dark:bg-[#1E4D36]/35 dark:text-[#86EFAC]'
                        : 'border-[#B83A24]/40 bg-[#B83A24]/10 text-[#B83A24] dark:text-[#F07A65]'
                    }`}
                  >
                    {isAgeVerified
                      ? ageCompliance.isMinorU18
                        ? 'U18 SafeSport Protected'
                        : 'Verified Adult (18+)'
                      : 'Not Verified'}
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                  <input
                    type="month"
                    aria-label="Birth Month and Year"
                    data-testid="settings-birth-month-input"
                    value={birthMonthYearInput}
                    disabled={isPersistedMinorDobLocked}
                    onChange={(e) => {
                      if (isPersistedMinorDobLocked) return;
                      setAgeError(null);
                      setBirthMonthYearInput(e.target.value);
                    }}
                    className="w-full sm:w-[210px] min-h-[44px] sm:min-h-[38px] px-3 py-1.5 rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] font-mono text-sm font-bold text-ap-ink dark:text-ap-chalk disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                  <button
                    type="button"
                    data-testid="settings-verify-age-btn"
                    disabled={isSavingAge || isPersistedMinorDobLocked || !birthMonthYearInput.trim()}
                    onClick={() => void handleVerifyAgeOnly()}
                    className="ap-btn-primary !min-h-[44px] sm:!min-h-[38px] !px-4 text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    {isPersistedMinorDobLocked
                      ? 'DOB Locked (U18)'
                      : isSavingAge
                        ? 'Verifying…'
                        : isAgeVerified
                          ? 'Update Age'
                          : 'Verify & Save Age'}
                  </button>
                </div>

                {ageError && (
                  <p role="alert" className="text-xs font-semibold text-rose-700 dark:text-rose-300">
                    {ageError}
                  </p>
                )}
                {ageFeedback && (
                  <p role="status" className="text-xs font-semibold text-[#1E4D36] dark:text-[#86efac]">
                    {ageFeedback}
                  </p>
                )}
              </div>

              {/* Primary Sport Selector */}
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-ap-muted dark:text-ap-muted-dark">
                  Primary Sport
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {(['Running', 'Cycling', 'Triathlon', 'Hybrid', 'Swimming'] as ProfilePrimarySport[]).map((sp) => {
                    const active = primarySport === sp;
                    return (
                      <button
                        key={sp}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setPrimarySport(sp)}
                        className={`min-h-[40px] sm:min-h-[34px] px-3.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#121413] text-[#F6F3EC] dark:bg-[#F6F3EC] dark:text-[#121413]'
                            : 'bg-[var(--mr-wb-inset)] text-ap-ink dark:text-ap-chalk hover:opacity-80'
                        }`}
                      >
                        {sp}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 1-Value-Per-Input Calibration Grid (uniform full-width inputs with inset unit suffixes) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <label className="space-y-1.5 block">
                  <span className="flex items-center justify-between gap-2 text-xs font-medium text-ap-muted dark:text-ap-muted-dark">
                    <span>LT2 Threshold Pace</span>
                  </span>
                  <div className="relative">
                    <input
                      type="text"
                      value={ltPaceInput}
                      onChange={(e) => setLtPaceInput(e.target.value)}
                      className="w-full min-h-[44px] sm:min-h-[38px] pl-3 pr-14 py-1.5 rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] font-mono text-sm font-bold tabular-nums text-ap-ink dark:text-ap-chalk"
                      placeholder={distanceUnit === 'mi' ? '6:40' : '4:08'}
                    />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono text-ap-muted dark:text-ap-muted-dark">
                      /{distanceUnit}
                    </span>
                  </div>
                </label>

                <label className="space-y-1.5 block">
                  <span className="flex items-center justify-between gap-2 text-xs font-medium text-ap-muted dark:text-ap-muted-dark">
                    <span>Lactate Threshold HR</span>
                  </span>
                  <div className="relative">
                    <input
                      type="number"
                      min={120}
                      max={215}
                      value={runLthrInput}
                      onChange={(e) => setRunLthrInput(e.target.value)}
                      className="w-full min-h-[44px] sm:min-h-[38px] pl-3 pr-14 py-1.5 rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] font-mono text-sm font-bold tabular-nums text-ap-ink dark:text-ap-chalk"
                    />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono text-ap-muted dark:text-ap-muted-dark">
                      bpm
                    </span>
                  </div>
                </label>

                <label className="space-y-1.5 block">
                  <span className="flex items-center justify-between gap-2 text-xs font-medium text-ap-muted dark:text-ap-muted-dark">
                    <span>Max Heart Rate</span>
                  </span>
                  <div className="relative">
                    <input
                      type="number"
                      min={140}
                      max={230}
                      value={maxHrInput}
                      onChange={(e) => setMaxHrInput(e.target.value)}
                      className="w-full min-h-[44px] sm:min-h-[38px] pl-3 pr-14 py-1.5 rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] font-mono text-sm font-bold tabular-nums text-ap-ink dark:text-ap-chalk"
                    />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono text-ap-muted dark:text-ap-muted-dark">
                      bpm
                    </span>
                  </div>
                </label>

                <label className="space-y-1.5 block">
                  <span className="flex items-center justify-between gap-2 text-xs font-medium text-ap-muted dark:text-ap-muted-dark">
                    <span>Outdoor Cycling FTP</span>
                    {!isMinorWeightShielded && (
                      <span className="font-mono tabular-nums text-[11px]">{wPerKg} W/kg</span>
                    )}
                  </span>
                  <div className="relative">
                    <input
                      type="number"
                      min={80}
                      max={600}
                      value={ftpInput}
                      onChange={(e) => setFtpInput(e.target.value)}
                      className="w-full min-h-[44px] sm:min-h-[38px] pl-3 pr-14 py-1.5 rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] font-mono text-sm font-bold tabular-nums text-ap-ink dark:text-ap-chalk"
                    />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono text-ap-muted dark:text-ap-muted-dark">
                      W
                    </span>
                  </div>
                </label>

                <label className="space-y-1.5 block">
                  <span className="flex items-center justify-between gap-2 text-xs font-medium text-ap-muted dark:text-ap-muted-dark">
                    <span>Indoor Trainer FTP</span>
                  </span>
                  <div className="relative">
                    <input
                      type="number"
                      min={80}
                      max={600}
                      value={indoorFtpInput}
                      onChange={(e) => setIndoorFtpInput(e.target.value)}
                      className="w-full min-h-[44px] sm:min-h-[38px] pl-3 pr-14 py-1.5 rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] font-mono text-sm font-bold tabular-nums text-ap-ink dark:text-ap-chalk"
                    />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono text-ap-muted dark:text-ap-muted-dark">
                      W
                    </span>
                  </div>
                </label>

                <label className="space-y-1.5 block">
                  <span className="flex items-center justify-between gap-2 text-xs font-medium text-ap-muted dark:text-ap-muted-dark">
                    <span>Resting HR</span>
                  </span>
                  <div className="relative">
                    <input
                      type="number"
                      min={30}
                      max={110}
                      value={restingHrInput}
                      onChange={(e) => setRestingHrInput(e.target.value)}
                      className="w-full min-h-[44px] sm:min-h-[38px] pl-3 pr-14 py-1.5 rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] font-mono text-sm font-bold tabular-nums text-ap-ink dark:text-ap-chalk"
                    />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono text-ap-muted dark:text-ap-muted-dark">
                      bpm
                    </span>
                  </div>
                </label>

                {!isMinorWeightShielded && (
                  <label className="space-y-1.5 block">
                    <span className="flex items-center justify-between gap-2 text-xs font-medium text-ap-muted dark:text-ap-muted-dark">
                      <span>Body Weight</span>
                      <span className="font-mono tabular-nums text-[11px]">
                        {Math.round(parsedWeightKg * 2.20462)} lb
                      </span>
                    </span>
                    <div className="relative">
                      <input
                        type="number"
                        step="0.1"
                        min={35}
                        max={180}
                        value={weightKgInput}
                        onChange={(e) => setWeightKgInput(e.target.value)}
                        className="w-full min-h-[44px] sm:min-h-[38px] pl-3 pr-14 py-1.5 rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] font-mono text-sm font-bold tabular-nums text-ap-ink dark:text-ap-chalk"
                      />
                      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono text-ap-muted dark:text-ap-muted-dark">
                        kg
                      </span>
                    </div>
                  </label>
                )}

                <label className="space-y-1.5 block">
                  <span className="flex items-center justify-between gap-2 text-xs font-medium text-ap-muted dark:text-ap-muted-dark">
                    <span>Swim CSS</span>
                  </span>
                  <div className="relative">
                    <input
                      type="text"
                      value={swimCssInput}
                      onChange={(e) => setSwimCssInput(e.target.value)}
                      className="w-full min-h-[44px] sm:min-h-[38px] pl-3 pr-16 py-1.5 rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] font-mono text-sm font-bold tabular-nums text-ap-ink dark:text-ap-chalk"
                      placeholder="1:42"
                    />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono text-ap-muted dark:text-ap-muted-dark">
                      /100m
                    </span>
                  </div>
                </label>
              </div>
              </div>

              {/* Standardized Z1-Z6 Intensity Zone Table */}
              <div
                data-tour-anchor="settings-zones-table"
                className="space-y-2.5 pt-3 border-t border-[var(--mr-wb-hairline)]"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-sm font-semibold text-ap-ink dark:text-ap-chalk">
                    Standardized Z1–Z6 Training Zones
                  </h3>
                  <span className="text-xs text-ap-muted dark:text-ap-muted-dark">
                    Synced across Calendar sparklines, Route maps &amp; Today mix
                  </span>
                </div>
                <div className="overflow-x-auto -mx-1 px-1">
                  <div className="min-w-[420px] border-t border-b border-[var(--mr-wb-hairline)] divide-y divide-[var(--mr-wb-hairline)] text-xs font-mono tabular-nums">
                    <div className="py-2 grid grid-cols-[120px_1fr_1fr_1fr] gap-2 font-sans text-xs font-medium text-ap-muted dark:text-ap-muted-dark">
                      <span>Zone</span>
                      <span>Heart Rate</span>
                      <span>Run Pace</span>
                      <span>Bike Power</span>
                    </div>
                    {standardizedZoneRows.map((row) => (
                      <div
                        key={row.zone}
                        className="py-2 grid grid-cols-[120px_1fr_1fr_1fr] gap-2 items-center"
                      >
                        <span className="inline-flex items-center gap-2 font-sans font-semibold text-ap-ink dark:text-ap-chalk">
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
              </div>

              {/* Save Action Row */}
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="submit"
                  data-testid="settings-save-profile-btn"
                  disabled={isSavingProfile}
                  className="ap-btn-primary min-h-[44px] sm:min-h-[40px] px-5 py-2 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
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

              {/* Empirical Auto-Calibration & 5-Axis Track Progression (Moved from Progress) */}
              {(primarySport !== 'Cycling' ||
                effectiveActivities.some((a) => a.sportCategory === 'Running')) && (
                <div className="pt-4 border-t border-[var(--mr-wb-hairline)]">
                  <TrackProgressionAndCalibrationPanel
                    activities={effectiveActivities}
                    wellnessDays={effectiveWellnessDays}
                    athleteProfile={effectiveAthleteProfile}
                    distanceUnit={distanceUnit}
                    onApplyPosteriorCalibration={async (updatedPaceSecsKm, vdotAer) => {
                      const updated = buildCompleteAthleteProfile(
                        {
                          ...effectiveAthleteProfile,
                          thresholdPaceSecsPerKm: Math.round(updatedPaceSecsKm),
                          vo2MaxRunning: Math.round(vdotAer),
                          source: 'CUSTOM_OVERRIDE',
                          lastSyncedAt: new Date().toISOString(),
                        },
                        latestWellness || undefined
                      );
                      await handleSaveProfileOverride(updated);
                      setLtPaceInput(
                        formatPaceSecsForInput(Math.round(updatedPaceSecsKm), distanceUnit)
                      );
                      setSaveFeedback('Applied empirical threshold pace calibration.');
                    }}
                  />
                </div>
              )}
            </form>
          )}

          {/* ==============================================================
              SECTION 2: GEAR LOCKER (SHOES, SPIKES & BIKES)
             ============================================================== */}
          {activeSection === 'gear' && (
            <div
              data-testid="settings-gear-locker-panel"
              data-tour-anchor="settings-gear-locker"
              className="space-y-6 max-w-4xl"
            >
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
                    className="ap-btn-secondary !min-h-[44px] sm:!min-h-[36px] !px-3.5 !py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isBikeFormOpen ? 'Cancel' : 'Add Bike'}</span>
                  </button>
                </div>

                {isBikeFormOpen && (
                  <form
                    onSubmit={handleAddBike}
                    className="p-4 rounded-2xl bg-[var(--mr-wb-inset)]/55 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end"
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
                        className="w-full min-h-[44px] sm:min-h-[36px] px-2.5 py-1 rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] text-xs text-ap-ink dark:text-ap-chalk"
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
                        className="w-full min-h-[44px] sm:min-h-[36px] px-2.5 py-1 rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] text-xs text-ap-ink dark:text-ap-chalk"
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
                        className="w-full min-h-[44px] sm:min-h-[36px] px-2.5 py-1 rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] font-mono text-xs tabular-nums text-ap-ink dark:text-ap-chalk"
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
                        className="ap-btn-primary !min-h-[44px] sm:!min-h-[36px] !px-4 text-xs font-bold cursor-pointer"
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
                              className="mr-action-quiet !min-h-[44px] sm:!min-h-[30px] !px-2.5 text-[11px] font-sans font-semibold cursor-pointer"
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
                            className="mr-action-quiet !min-h-[44px] sm:!min-h-[30px] !px-2.5 text-[11px] font-sans font-semibold inline-flex items-center gap-1 cursor-pointer"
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
                        className="ap-btn-primary !min-h-[44px] sm:!min-h-[34px] !px-3.5 !py-1 text-xs font-semibold cursor-pointer"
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
                        className="min-h-[44px] sm:min-h-[34px] px-3 py-1 rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] text-xs font-semibold text-ap-ink dark:text-ap-chalk cursor-pointer"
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
                      className="ap-btn-secondary !min-h-[44px] sm:!min-h-[34px] !px-3.5 !py-1 text-xs font-semibold cursor-pointer"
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
                                className="ap-btn-secondary !min-h-[44px] sm:!min-h-[34px] !px-3.5 !py-1 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <MessageSquare className="w-3.5 h-3.5 text-[#B83A24]" />
                                <span>Team &amp; Coach Chat</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onSelectActiveTeam(isActive ? null : team.brand.teamId)}
                              className={`${
                                isActive ? 'ap-btn-primary' : 'ap-btn-secondary'
                              } !min-h-[44px] sm:!min-h-[34px] !px-3.5 !py-1 text-xs font-semibold cursor-pointer`}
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
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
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
                    className="self-start sm:self-auto mr-action-quiet !min-h-[40px] sm:!min-h-[30px] !px-2.5 text-[11px] font-mono whitespace-nowrap cursor-pointer"
                  >
                    Invite Code: <strong className="text-ap-ink dark:text-ap-chalk">{selfInviteCode}</strong>{' '}
                    ({copiedCode ? 'Copied' : 'Copy'})
                  </button>
                </div>

                {coachesAndPeers.length > 0 && (
                  <div className="max-h-[340px] overflow-y-auto border-t border-b border-[var(--mr-wb-hairline)] divide-y divide-[var(--mr-wb-hairline)]">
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
                            className="ap-btn-secondary !min-h-[44px] sm:!min-h-[34px] !px-3 !py-1 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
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
                    className="flex-1 min-w-[200px] min-h-[44px] sm:min-h-[36px] px-2.5 py-1.5 rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] text-xs text-ap-ink dark:text-ap-chalk"
                  />
                  <select
                    value={joinRole}
                    onChange={(e) => setJoinRole(e.target.value as 'COACH_EDIT' | 'FRIEND_VIEW')}
                    aria-label="Connection permission role"
                    className="min-h-[44px] sm:min-h-[36px] px-2.5 py-1.5 rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] text-xs text-ap-ink dark:text-ap-chalk"
                  >
                    <option value="COACH_EDIT">Coach Access</option>
                    <option value="FRIEND_VIEW">Teammate View</option>
                  </select>
                  <button
                    type="submit"
                    className="ap-btn-primary !min-h-[44px] sm:!min-h-[36px] !px-4 !py-1.5 text-xs font-bold cursor-pointer"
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
              SECTION 4: CONNECTED WATCHES & SYNC (Direct In-Page Controls)
             ============================================================== */}
          {activeSection === 'connections' && (
            <div data-tour-anchor="settings-watches-sync">
              <SettingsConnectionsSection
                onOpenSignInMethods={() => {
                  setActiveSection('display');
                  window.setTimeout(() => {
                    document
                      .getElementById('settings-signin-methods')
                      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }, 60);
                }}
              />
            </div>
          )}

          {/* ==============================================================
              SECTION 5: THEMES, DISPLAY & ACCOUNT
             ============================================================== */}
          {activeSection === 'display' && (
            <div
              data-testid="settings-display-panel"
              data-tour-anchor="settings-display-themes"
              className="space-y-7 max-w-3xl"
            >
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
                          className={`text-left p-3.5 rounded-2xl transition-colors cursor-pointer ${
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
                  <div className="py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-ap-ink dark:text-ap-chalk">Appearance</div>
                      <div className="text-[11px] text-ap-muted dark:text-ap-muted-dark">
                        Light, Dark, or Auto switching to Dark around local sunset (~{sunsetLabel12h})
                      </div>
                    </div>
                    <div className="mr-pill-group self-start sm:self-auto max-w-full flex-wrap">
                      {(
                        [
                          { id: 'DAYTIME_ONLY', label: 'Light' },
                          { id: 'ALWAYS_MIDNIGHT_SLATE', label: 'Dark' },
                          { id: 'AUTO_MIDNIGHT_SLATE', label: 'Auto' },
                        ] as const
                      ).map((opt) => {
                        const isSelected =
                          opt.id === 'ALWAYS_MIDNIGHT_SLATE'
                            ? sundownPolicy === 'ALWAYS_MIDNIGHT_SLATE' ||
                              (sundownPolicy === 'DAYTIME_ONLY' && daytimePalette === 'TRACK_PINE')
                            : opt.id === 'DAYTIME_ONLY'
                              ? sundownPolicy === 'DAYTIME_ONLY' && daytimePalette !== 'TRACK_PINE'
                              : sundownPolicy === 'AUTO_MIDNIGHT_SLATE';
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() => {
                              if (opt.id !== 'ALWAYS_MIDNIGHT_SLATE' && onSelectDaytimePalette) {
                                onSelectDaytimePalette('DAYLIGHT');
                              }
                              onSelectSundownPolicy(opt.id);
                            }}
                            className="mr-pill-btn min-h-[44px] sm:min-h-[32px]"
                          >
                            {opt.label}
                          </button>
                        );
                      })}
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
                      className="ap-btn-secondary !min-h-[44px] sm:!min-h-[34px] !px-3.5 !py-1 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {isDark ? <Sun className="w-3.5 h-3.5 text-[#FBBF24]" /> : <Moon className="w-3.5 h-3.5" />}
                      <span>{isDark ? 'Dark Mode' : 'Light Mode'}</span>
                    </button>
                  </div>
                ) : null}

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
                        className={`${
                          seasonalPreference === 'auto' ? 'ap-btn-primary' : 'ap-btn-secondary'
                        } !min-h-[44px] sm:!min-h-[32px] !px-3 !py-1 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer`}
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
                            className={`${
                              isExplicit
                                ? 'ap-btn-primary'
                                : isAutoActive
                                  ? 'ap-btn-secondary ring-2 ring-[var(--ap-school-accent)]'
                                  : 'ap-btn-secondary'
                            } !min-h-[44px] sm:!min-h-[32px] !px-3 !py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer`}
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
                  <div className="py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-ap-ink dark:text-ap-chalk">Distance Units</div>
                      <div className="text-[11px] text-ap-muted dark:text-ap-muted-dark">
                        Applied across paces, splits, maps, and Gear Locker wear bars
                      </div>
                    </div>
                    <div className="mr-pill-group self-start sm:self-auto max-w-full flex-wrap">
                      {(['mi', 'km'] as const).map((u) => (
                        <button
                          key={u}
                          type="button"
                          aria-pressed={distanceUnit === u}
                          onClick={() => {
                            setDistanceUnit(u);
                            try {
                              localStorage.setItem('thresh_distance_unit_user_set', '1');
                            } catch {
                              // ignore
                            }
                          }}
                          className="mr-pill-btn min-h-[44px] sm:min-h-[32px]"
                        >
                          {u === 'mi' ? 'Miles (mi)' : 'Metric (km)'}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {onToggleAthleteViewMode && (
                  <div className="py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3">
                    <div className="min-w-0 flex-1">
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
                      className="mr-pill-group self-start sm:self-auto max-w-full flex-wrap"
                    >
                      <button
                        type="button"
                        data-testid={isSchoolAthleteMode ? undefined : 'toggle-athlete-view-mode-btn'}
                        aria-pressed={isSchoolAthleteMode}
                        onClick={() => {
                          if (!isSchoolAthleteMode) onToggleAthleteViewMode();
                        }}
                        className="mr-pill-btn min-h-[44px] sm:min-h-[32px]"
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
                        className="mr-pill-btn min-h-[44px] sm:min-h-[32px]"
                      >
                        Performance Analytics
                      </button>
                    </div>
                  </div>
                )}

                {onTogglePlainLanguage && (
                  <div className="py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-ap-ink dark:text-ap-chalk">Metrics Density</div>
                      <div className="text-[11px] text-ap-muted dark:text-ap-muted-dark">
                        Simple plain-English overview vs. full Pro physiological telemetry
                      </div>
                    </div>
                    <div
                      role="group"
                      aria-label="Metrics detail level"
                      data-testid="settings-density-toggle"
                      className="mr-pill-group self-start sm:self-auto max-w-full flex-wrap"
                    >
                      <button
                        type="button"
                        data-testid="density-mode-simple"
                        aria-pressed={plainLanguageMode}
                        onClick={() => {
                          if (!plainLanguageMode) onTogglePlainLanguage();
                        }}
                        className="mr-pill-btn min-h-[44px] sm:min-h-[32px]"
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
                        className="mr-pill-btn min-h-[44px] sm:min-h-[32px]"
                      >
                        Pro
                      </button>
                    </div>
                  </div>
                )}

                {/* Environment Filter */}
                <div className="py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-ap-ink dark:text-ap-chalk">Environment Filter</div>
                    <div className="text-[11px] text-ap-muted dark:text-ap-muted-dark">
                      Scope charts &amp; calendar to outdoor, indoor trainer, or all workouts
                    </div>
                  </div>
                  <div className="mr-pill-group self-start sm:self-auto max-w-full flex-wrap">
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
                        aria-pressed={envFilter === env.id}
                        onClick={() => setEnvFilter(env.id)}
                        className="mr-pill-btn min-h-[44px] sm:min-h-[32px]"
                      >
                        {env.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-ap-ink dark:text-ap-chalk">Text Size</div>
                    <div className="text-[11px] text-ap-muted dark:text-ap-muted-dark">
                      Scale cockpit readability for trackside sun or desktop density
                    </div>
                  </div>
                  <div className="mr-pill-group self-start sm:self-auto max-w-full flex-wrap">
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
                        aria-pressed={textScale === opt.id}
                        onClick={() => {
                          setSavedTextScale(opt.id);
                          setTextScale(opt.id);
                        }}
                        className="mr-pill-btn min-h-[44px] sm:min-h-[32px]"
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-ap-ink dark:text-ap-chalk">Install App</div>
                    <div className="text-[11px] text-ap-muted dark:text-ap-muted-dark">
                      Run MeetReady offline as a standalone desktop or mobile app
                    </div>
                  </div>
                  <div className="self-start sm:self-auto">
                    <PWAInstallButton variant="compact" />
                  </div>
                </div>
              </div>

              {/* Linked Sign-In Methods (Google, Apple, Email, Passkey) & Account Export */}
              <SettingsAccountSecuritySection
                onOpenWatchesTab={() => setActiveSection('connections')}
              />

              {/* Help, Tour, Sign Out & Reset Footer */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <div className="flex flex-wrap items-center gap-2">
                  {onOpenMetricsGuide && (
                    <button
                      type="button"
                      onClick={onOpenMetricsGuide}
                      className="ap-btn-secondary !min-h-[44px] sm:!min-h-[36px] !px-3.5 !py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <HelpCircle className="w-3.5 h-3.5" />
                      <span>Metrics &amp; Science Guide</span>
                    </button>
                  )}
                  {onReplayQuickTour && (
                    <button
                      type="button"
                      onClick={onReplayQuickTour}
                      className="ap-btn-secondary !min-h-[44px] sm:!min-h-[36px] !px-3.5 !py-1.5 text-xs font-semibold cursor-pointer"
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
                      className="mr-action-quiet !min-h-[44px] sm:!min-h-[36px] !px-3.5 text-xs font-medium !text-rose-700 dark:!text-rose-300 hover:!bg-rose-500/10 cursor-pointer"
                    >
                      Reset Local Data
                    </button>
                  )}
                  {onLogout && (
                    <button
                      type="button"
                      onClick={onLogout}
                      className="ap-btn-secondary !min-h-[44px] sm:!min-h-[36px] !px-4 text-xs font-semibold !bg-rose-500/10 !text-rose-700 dark:!text-rose-300 hover:!bg-rose-500/20 inline-flex items-center gap-1.5 cursor-pointer"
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
