import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  HelpCircle,
  LogOut,
  MessageSquare,
  RefreshCw,
  Shield,
  Sliders,
  Sun,
  Moon,
  Trophy,
  Users,
  Database,
} from './icons/PhosphorIcons';
import { SettingsConnectionsSection } from './settings/SettingsConnectionsSection';
import { SettingsAccountSecuritySection } from './settings/SettingsAccountSecuritySection';
import { useSessionAuth } from '../contexts/SessionAuthContext';
import { useTelemetryWorkspace } from '../contexts/TelemetryWorkspaceContext';
import { useTeamCoach } from '../contexts/TeamCoachContext';
import { StudentAthleteProfileCard } from './athlete/StudentAthleteProfileCard';
import { STANDARD_ZONE_COLORS } from '../physiology/zoneColors';
import { buildCompleteAthleteProfile } from '../utils/telemetryStorage';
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
import { DESIGN_THEME_LIST } from '../utils/designThemeEngine';
import {
  SEASONAL_PALETTES,
  SEASONAL_PALETTE_LIST,
} from '../utils/seasonalThemeEngine';
import { PWAInstallButton } from './PWAInstallButton';
import { PageGuideTrigger } from './ui/PageGuideTrigger';
import type { AthleteProfile, DistanceUnit } from '../types';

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
  | 'account'
  | 'profile'
  | 'connections'
  | 'display'
  | 'teams';

export interface ProfileSettingsPageProps {
  initialSection?: ProfileSettingsSectionId;
  onBack?: () => void;
  backLabel?: string;
  onOpenCoachDesk?: () => void;
}

function isValidSectionId(raw: unknown): raw is ProfileSettingsSectionId {
  return (
    raw === 'account' ||
    raw === 'profile' ||
    raw === 'connections' ||
    raw === 'display' ||
    raw === 'teams'
  );
}

export const ProfileSettingsPage: React.FC<ProfileSettingsPageProps> = ({
  initialSection = 'account',
  onBack,
  backLabel = 'Back to Today',
  onOpenCoachDesk,
}) => {
  const {
    currentUser,
    onUserUpdated,
    isSampleDemoMode,
    connectionStatus,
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
    latestWellness,
    latestWeightKg,
    handleSaveProfileOverride,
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

  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(max-width: 767px)').matches
      : false
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 767px)');
    const sync = () => setIsMobileViewport(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);

  const [requestedSectionOnMount] = useState<ProfileSettingsSectionId | null>(() => {
    try {
      const requested = window.sessionStorage.getItem('mr_settings_initial_section');
      if (isValidSectionId(requested)) {
        window.sessionStorage.removeItem('mr_settings_initial_section');
        return requested;
      }
      if (window.sessionStorage.getItem('mr_settings_focus_anchor') === 'age') {
        return 'account';
      }
    } catch {
      // ignore
    }
    return null;
  });

  const [activeSection, setActiveSection] = useState<ProfileSettingsSectionId>(
    requestedSectionOnMount || initialSection
  );
  // iOS-style mobile index -> sub-screen: start on index list unless explicitly deep-linked
  const [mobileActiveSection, setMobileActiveSection] = useState<ProfileSettingsSectionId | null>(
    requestedSectionOnMount
  );

  const selectSection = (next: ProfileSettingsSectionId) => {
    setActiveSection(next);
    setMobileActiveSection(next);
  };

  useEffect(() => {
    const onOpenSection = (ev: Event) => {
      const detail = (ev as CustomEvent<ProfileSettingsSectionId>).detail;
      if (isValidSectionId(detail)) {
        setActiveSection(detail);
        setMobileActiveSection(detail);
      }
    };
    window.addEventListener('mr:open-settings-section', onOpenSection);
    return () => window.removeEventListener('mr:open-settings-section', onOpenSection);
  }, []);

  // --- Profile & Threshold Form State ---
  const [primarySport, setPrimarySport] = useState<ProfilePrimarySport>(
    effectiveAthleteProfile.primarySport || 'Running'
  );
  const [showMultisportFields, setShowMultisportFields] = useState<boolean>(
    effectiveAthleteProfile.primarySport === 'Triathlon' ||
      effectiveAthleteProfile.primarySport === 'Hybrid'
  );
  const [showZonesTable, setShowZonesTable] = useState(false);
  const [showMoreDisplay, setShowMoreDisplay] = useState(false);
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
    const shownSection = isMobileViewport ? mobileActiveSection : activeSection;
    if (shownSection !== 'account') return;
    try {
      if (window.sessionStorage.getItem('mr_settings_focus_anchor') === 'age') {
        window.sessionStorage.removeItem('mr_settings_focus_anchor');
        window.setTimeout(() => {
          document.getElementById('settings-age-verification')?.scrollIntoView({
            behavior: 'smooth',
            block: 'center',
          });
          document
            .querySelector<HTMLInputElement>('[data-testid="settings-birth-month-input"]')
            ?.focus();
        }, 120);
      }
    } catch {
      // ignore
    }
  }, [activeSection, mobileActiveSection, isMobileViewport]);

  // --- Teams & Invite State ---
  const [joinQuery, setJoinQuery] = useState('');
  const [joinRole, setJoinRole] = useState<'COACH_EDIT' | 'FRIEND_VIEW'>('COACH_EDIT');
  const [copiedCode, setCopiedCode] = useState(false);

  // --- Display Text Scale State ---
  const [textScale, setTextScale] = useState<MeetReadyTextScale>(() => getSavedTextScale());

  const coachesAndPeers = useMemo(
    () => combinedRoster.filter((r) => r.status === 'CONNECTED'),
    [combinedRoster]
  );
  const hasTeamsOrConnections = myTeams.length > 0 || coachesAndPeers.length > 0;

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

  const showRunFields =
    showMultisportFields ||
    primarySport === 'Running' ||
    primarySport === 'Triathlon' ||
    primarySport === 'Hybrid';
  const showBikeFields =
    showMultisportFields ||
    primarySport === 'Cycling' ||
    primarySport === 'Triathlon' ||
    primarySport === 'Hybrid';
  const showSwimFields =
    showMultisportFields || primarySport === 'Swimming' || primarySport === 'Triathlon';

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
          : 'Age verified (18+). Training Pods and age-graded benchmarks are unlocked.'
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
        birthMonthYear: persistedDob || effectiveAthleteProfile.birthMonthYear,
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
      setSaveFeedback('Training zones saved.');
      window.setTimeout(() => setSaveFeedback(null), 4000);
    } finally {
      setIsSavingProfile(false);
    }
  };

  const initials = useMemo(() => {
    const parts = (currentUser?.name || primaryAthleteDisplayName || 'AT')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    return ((parts[0]?.[0] || '') + (parts[1]?.[0] || parts[0]?.[1] || '')).toUpperCase() || 'AT';
  }, [currentUser?.name, primaryAthleteDisplayName]);

  // Live 1-line summaries for mobile index & desktop sidebar
  const connectedWatchNames = useMemo(() => {
    const names: string[] = [];
    if (connectionStatus.stravaConnected) names.push('Strava');
    if (intervalsConnected) names.push('Intervals.icu');
    if (connectionStatus.garminConnected) names.push('Garmin');
    if (connectionStatus.corosConnected) names.push('COROS');
    if (connectionStatus.wahooConnected) names.push('Wahoo');
    if (connectionStatus.polarConnected) names.push('Polar');
    return names;
  }, [connectionStatus, intervalsConnected]);

  const themeNameShort =
    DESIGN_THEME_LIST.find((t) => t.id === designTheme)?.name.split(' ')[0] || 'Sunlit';
  const appearanceShort =
    sundownPolicy === 'ALWAYS_MIDNIGHT_SLATE' ||
    (sundownPolicy === 'DAYTIME_ONLY' && daytimePalette === 'TRACK_PINE')
      ? 'Dark'
      : sundownPolicy === 'DAYTIME_ONLY'
        ? 'Light'
        : 'System';

  const sectionItems = useMemo(() => {
    const items: Array<{
      id: ProfileSettingsSectionId;
      label: string;
      summary: string;
      icon: typeof Shield;
    }> = [
      {
        id: 'account',
        label: 'Account & Age',
        summary: isAgeVerified
          ? ageCompliance.isMinorU18
            ? 'U18 SafeSport · Sign-in'
            : 'Verified 18+ · Sign-in'
          : 'Verify age (18+) · Sign-in',
        icon: Shield,
      },
      {
        id: 'profile',
        label: 'Training Zones',
        summary:
          primarySport === 'Cycling'
            ? `Cycling · FTP ${parsedFtp}W · Threshold HR ${parsedLthr}`
            : primarySport === 'Swimming'
              ? `Swimming · CSS ${swimCssInput} · Threshold HR ${parsedLthr}`
              : `${primarySport} · ${ltPaceInput}/${distanceUnit} · Threshold HR ${parsedLthr}`,
        icon: Trophy,
      },
      {
        id: 'connections',
        label: 'Watches & Sync',
        summary:
          connectedWatchNames.length > 0
            ? `${connectedWatchNames.join(', ')} · ${effectiveActivities.length} sessions`
            : `Not connected · ${effectiveActivities.length} sessions`,
        icon: Database,
      },
      {
        id: 'display',
        label: 'Display',
        summary: `${themeNameShort} · ${appearanceShort} · ${distanceUnit}`,
        icon: Sliders,
      },
    ];
    if (hasTeamsOrConnections) {
      items.push({
        id: 'teams',
        label: 'Teams & Privacy',
        summary: activeTeam
          ? `${activeTeam.brand.shortName || activeTeam.brand.name} · ${myTeams.length} team${myTeams.length === 1 ? '' : 's'}`
          : `${coachesAndPeers.length} connected`,
        icon: Users,
      });
    }
    return items;
  }, [
    isAgeVerified,
    ageCompliance.isMinorU18,
    primarySport,
    parsedFtp,
    parsedLthr,
    swimCssInput,
    ltPaceInput,
    distanceUnit,
    connectedWatchNames,
    effectiveActivities.length,
    themeNameShort,
    appearanceShort,
    hasTeamsOrConnections,
    activeTeam,
    myTeams.length,
    coachesAndPeers.length,
  ]);

  const effectiveRenderedSection: ProfileSettingsSectionId | null = isMobileViewport
    ? mobileActiveSection
    : activeSection;

  const activeSectionMeta = sectionItems.find((s) => s.id === effectiveRenderedSection) || sectionItems[0];

  const renderSectionContent = (section: ProfileSettingsSectionId) => {
    if (section === 'account') {
      return (
        <div data-testid="settings-account-panel" className="space-y-6 max-w-3xl">
          <div>
            <h2 className="text-base font-semibold text-ap-ink dark:text-ap-chalk">
              Account &amp; Age
            </h2>
            <p className="text-xs text-ap-muted dark:text-ap-muted-dark mt-0.5">
              Age verification, linked sign-in methods, data export, and account controls.
            </p>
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
                  Required for Training Pods (18+), age-graded benchmarks, and U18 SafeSport protections. Month &amp; year only.
                </p>
              </div>
              <span
                className={`self-start sm:self-auto shrink-0 px-2.5 py-0.5 rounded-full font-mono text-[11px] font-bold border ${
                  isAgeVerified
                    ? ageCompliance.isMinorU18
                      ? 'border-[#E5CD8F] bg-[#FAF3DF] text-[#8A4A06] dark:bg-[#F59E0B]/20 dark:text-[#FCD34D]'
                      : 'border-[#A9CBB8] bg-[#E4EFE9] text-[#1E4D36] dark:bg-[#1E4D36]/35 dark:text-[#86EFAC]'
                    : 'border-[#B83A24]/40 bg-[#B83A24]/10 text-[#B83A24] dark:text-[#F07A65]'
                }`}
              >
                {isAgeVerified
                  ? ageCompliance.isMinorU18
                    ? 'U18 Protected'
                    : 'Verified 18+'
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

          <SettingsAccountSecuritySection onOpenWatchesTab={() => selectSection('connections')} />

          {/* Solo Athlete Compact Join Team / Link Coach + Strava Shield */}
          {!hasTeamsOrConnections && (
            <div className="pt-4 border-t border-[var(--mr-wb-hairline)] space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5">
                <div>
                  <h3 className="text-sm font-semibold text-ap-ink dark:text-ap-chalk">
                    Join a Team or Link a Coach
                  </h3>
                  <p className="text-[11px] text-ap-muted dark:text-ap-muted-dark">
                    Optional — paste an invite code to connect with a club, school, or coach.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(selfInviteCode);
                    setCopiedCode(true);
                    window.setTimeout(() => setCopiedCode(false), 2000);
                  }}
                  className="self-start sm:self-auto mr-action-quiet !min-h-[36px] !px-2.5 text-[11px] font-mono cursor-pointer whitespace-nowrap"
                >
                  Your Code: <strong className="text-ap-ink dark:text-ap-chalk">{selfInviteCode}</strong>{' '}
                  ({copiedCode ? 'Copied' : 'Copy'})
                </button>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!joinQuery.trim()) return;
                  onAddFollowByInviteOrName(joinQuery.trim(), joinRole, 'Running');
                  setJoinQuery('');
                }}
                className="flex flex-col sm:flex-row sm:items-center gap-2"
              >
                <input
                  type="text"
                  value={joinQuery}
                  onChange={(e) => setJoinQuery(e.target.value)}
                  placeholder="Enter invite code or coach name…"
                  className="flex-1 min-h-[44px] sm:min-h-[36px] px-3 rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] text-xs text-ap-ink dark:text-ap-chalk"
                />
                <div className="flex items-center gap-2">
                  <select
                    value={joinRole}
                    onChange={(e) => setJoinRole(e.target.value as 'COACH_EDIT' | 'FRIEND_VIEW')}
                    aria-label="Connection permission role"
                    className="flex-1 sm:flex-none min-h-[44px] sm:min-h-[36px] px-2.5 rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] text-xs text-ap-ink dark:text-ap-chalk"
                  >
                    <option value="COACH_EDIT">Coach</option>
                    <option value="FRIEND_VIEW">Teammate</option>
                  </select>
                  <button
                    type="submit"
                    className="ap-btn-primary !min-h-[44px] sm:!min-h-[36px] !px-4 text-xs font-bold cursor-pointer"
                  >
                    Connect
                  </button>
                </div>
              </form>
              <label className="pt-1 flex items-center justify-between gap-3 text-xs cursor-pointer">
                <span className="text-ap-ink dark:text-ap-chalk">
                  Strava clean-room shield (redact raw Strava data from peers &amp; AI)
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
                  className="w-4 h-4 accent-[#B83A24] shrink-0 cursor-pointer"
                />
              </label>
            </div>
          )}

          {/* Help, Tour, Sign Out & Reset Footer */}
          <div className="pt-4 border-t border-[var(--mr-wb-hairline)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {onOpenMetricsGuide && (
                <button
                  type="button"
                  onClick={onOpenMetricsGuide}
                  className="ap-btn-secondary !min-h-[44px] sm:!min-h-[36px] !px-3.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                  <span>Science Guide</span>
                </button>
              )}
              {onReplayQuickTour && (
                <button
                  type="button"
                  onClick={onReplayQuickTour}
                  className="ap-btn-secondary !min-h-[44px] sm:!min-h-[36px] !px-3.5 text-xs font-semibold cursor-pointer"
                >
                  Quick Tour
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {onLogoutAndClearData && (
                <button
                  type="button"
                  onClick={onLogoutAndClearData}
                  className="mr-action-quiet !min-h-[44px] sm:!min-h-[36px] !px-3 text-xs font-medium !text-rose-700 dark:!text-rose-300 hover:!bg-rose-500/10 cursor-pointer"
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
      );
    }

    if (section === 'profile') {
      return (
        <form onSubmit={handleSaveProfile} className="space-y-5 max-w-3xl">
          <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-[var(--mr-wb-hairline)]">
            <div>
              <h2 className="text-base font-semibold text-ap-ink dark:text-ap-chalk">
                Training Zones
              </h2>
              <p className="text-xs text-ap-muted dark:text-ap-muted-dark mt-0.5">
                Thresholds driving paces, HR zones, power targets, and race equivalents.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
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

          {/* Primary Sport */}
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
                    onClick={() => {
                      setPrimarySport(sp);
                      if (sp === 'Triathlon' || sp === 'Hybrid') setShowMultisportFields(true);
                    }}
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

          {/* Sport-Adaptive Threshold Grid */}
          <div data-tour-anchor="settings-thresholds-grid" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {showRunFields && (
              <label className="space-y-1.5 block">
                <span className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark block">
                  LT2 Threshold Pace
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
            )}

            <label className="space-y-1.5 block">
              <span className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark block">
                Lactate Threshold HR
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
              <span className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark block">
                Max Heart Rate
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
              <span className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark block">
                Resting HR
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

            {showBikeFields && (
              <>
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
                  <span className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark block">
                    Indoor Trainer FTP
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
              </>
            )}

            {showSwimFields && (
              <label className="space-y-1.5 block">
                <span className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark block">
                  Swim CSS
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
            )}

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
          </div>

          {primarySport !== 'Triathlon' && primarySport !== 'Hybrid' && (
            <button
              type="button"
              data-testid="settings-toggle-multisport-fields"
              onClick={() => setShowMultisportFields((p) => !p)}
              className="mr-action-quiet !min-h-[40px] sm:!min-h-[32px] !px-2.5 -ml-2.5 text-xs font-semibold cursor-pointer"
            >
              {showMultisportFields
                ? '− Hide other sport fields'
                : primarySport === 'Running'
                  ? '+ Show Cycling & Swim fields'
                  : '+ Show Running & other sport fields'}
            </button>
          )}

          {/* Collapsed Z1-Z6 Zones Disclosure */}
          <div data-tour-anchor="settings-zones-table" className="pt-2 border-t border-[var(--mr-wb-hairline)] space-y-2">
            <button
              type="button"
              data-testid="settings-toggle-zones-table"
              aria-expanded={showZonesTable}
              onClick={() => setShowZonesTable((p) => !p)}
              className="w-full min-h-[44px] flex items-center justify-between gap-2 text-xs font-semibold text-ap-ink dark:text-ap-chalk cursor-pointer"
            >
              <span>{showZonesTable ? 'Hide Z1–Z6 training zones' : 'Show Z1–Z6 training zones'}</span>
              {showZonesTable ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>

            {showZonesTable && (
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
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="submit"
              data-testid="settings-save-profile-btn"
              disabled={isSavingProfile}
              className="ap-btn-primary min-h-[44px] sm:min-h-[40px] px-5 py-2 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{isSavingProfile ? 'Saving…' : 'Save Zones'}</span>
            </button>
            {saveFeedback && (
              <span className="text-xs font-semibold text-[#1E4D36] dark:text-[#86efac]">
                {saveFeedback}
              </span>
            )}
          </div>
        </form>
      );
    }

    if (section === 'connections') {
      return (
        <div data-tour-anchor="settings-watches-sync">
          <SettingsConnectionsSection onOpenSignInMethods={() => selectSection('account')} />
        </div>
      );
    }

    if (section === 'display') {
      return (
        <div
          data-testid="settings-display-panel"
          data-tour-anchor="settings-display-themes"
          className="space-y-5 max-w-3xl"
        >
          <div>
            <h2 className="text-base font-semibold text-ap-ink dark:text-ap-chalk inline-flex items-center gap-2">
              <Sliders className="w-4 h-4 ap-text-brand" />
              <span>Display</span>
            </h2>
            <p className="text-xs text-ap-muted dark:text-ap-muted-dark mt-0.5">
              Appearance, theme, units, and metrics density.
            </p>
          </div>

          {/* Compact Horizontal Theme Swatches */}
          {onSelectDesignTheme && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-ap-ink dark:text-ap-chalk">
                Theme
              </div>
              <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
                {DESIGN_THEME_LIST.map((theme) => {
                  const active = designTheme === theme.id;
                  return (
                    <button
                      key={theme.id}
                      type="button"
                      data-testid={`design-theme-${theme.id}`}
                      aria-pressed={active}
                      onClick={() => onSelectDesignTheme(theme.id)}
                      className={`shrink-0 min-h-[42px] px-3 rounded-full inline-flex items-center gap-2 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                        active
                          ? 'ring-2 ring-[var(--ap-school-accent)] bg-[var(--mr-wb-inset)] text-ap-ink dark:text-ap-chalk'
                          : 'bg-[var(--mr-wb-inset)]/45 text-ap-muted dark:text-ap-muted-dark hover:bg-[var(--mr-wb-inset)]/80'
                      }`}
                    >
                      <span className="inline-flex items-center gap-0.5">
                        {theme.previewSwatches.map((hex, i) => (
                          <span
                            key={i}
                            className="w-3 h-3 rounded-full border border-black/10 dark:border-white/15"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </span>
                      <span>{theme.name.split(' ')[0]}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06] text-xs">
            {/* Appearance */}
            {onSelectSundownPolicy ? (
              <div className="py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3">
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-ap-ink dark:text-ap-chalk">Appearance</div>
                  <div className="text-[11px] text-ap-muted dark:text-ap-muted-dark">
                    Auto switches at sunset (~{sunsetLabel12h})
                  </div>
                </div>
                <div className="mr-pill-group self-start sm:self-auto max-w-full flex-wrap">
                  {(
                    [
                      { id: 'DAYTIME_ONLY', label: 'Light' },
                      { id: 'ALWAYS_MIDNIGHT_SLATE', label: 'Dark' },
                      { id: 'AUTO_MIDNIGHT_SLATE', label: 'System' },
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
                <div className="font-semibold text-ap-ink dark:text-ap-chalk">Appearance</div>
                <button
                  type="button"
                  onClick={onToggleDark}
                  className="ap-btn-secondary !min-h-[44px] sm:!min-h-[34px] !px-3.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {isDark ? <Sun className="w-3.5 h-3.5 text-[#FBBF24]" /> : <Moon className="w-3.5 h-3.5" />}
                  <span>{isDark ? 'Dark' : 'Light'}</span>
                </button>
              </div>
            ) : null}

            {/* Distance Units */}
            {setDistanceUnit && (
              <div className="py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3">
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-ap-ink dark:text-ap-chalk">Distance Units</div>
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

            {/* Metrics Density */}
            {onTogglePlainLanguage && (
              <div className="py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3">
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-ap-ink dark:text-ap-chalk">Metrics Density</div>
                  <div className="text-[11px] text-ap-muted dark:text-ap-muted-dark">
                    Plain-English summary vs. full telemetry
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
          </div>

          {/* Collapsible More Display Options */}
          <div className="pt-2 border-t border-[var(--mr-wb-hairline)]">
            <button
              type="button"
              data-testid="settings-more-display-toggle"
              aria-expanded={showMoreDisplay}
              onClick={() => setShowMoreDisplay((p) => !p)}
              className="w-full min-h-[44px] flex items-center justify-between gap-2 text-xs font-semibold text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk cursor-pointer"
            >
              <span>More display options</span>
              {showMoreDisplay ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>

            {showMoreDisplay && (
              <div className="pt-1 divide-y divide-black/[0.05] dark:divide-white/[0.06] text-xs">
                {onSelectSeasonalPreference && (
                  <div data-testid="appearance-seasonal-scheme" className="py-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-semibold text-ap-ink dark:text-ap-chalk">
                          {activeTeam?.brand?.primaryHex ? 'Personal Seasonal Accent' : 'Seasonal Accent'}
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

                <div className="py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-ap-ink dark:text-ap-chalk">Text Size</div>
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

                {onToggleAthleteViewMode && (
                  <div className="py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-ap-ink dark:text-ap-chalk">
                        Team Athlete Workspace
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
                        Simple Team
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
                        Analytics
                      </button>
                    </div>
                  </div>
                )}

                <div className="py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-ap-ink dark:text-ap-chalk">Install App</div>
                  </div>
                  <div className="self-start sm:self-auto">
                    <PWAInstallButton variant="compact" />
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      );
    }

    // Section 5: Teams & Privacy (conditional)
    return (
      <div data-testid="settings-teams-panel" className="space-y-6 max-w-3xl">
        <div className="pb-3 border-b border-[var(--mr-wb-hairline)]">
          <h2 className="text-base font-bold text-ap-ink dark:text-ap-chalk inline-flex items-center gap-2">
            <Users className="w-4 h-4 text-[#B83A24]" />
            <span>Teams &amp; Privacy</span>
          </h2>
          <p className="text-xs text-ap-muted dark:text-ap-muted-dark mt-0.5">
            Active workspace, team memberships, and telemetry sharing controls.
          </p>
        </div>

        {/* Team Memberships */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[11px] font-mono font-bold uppercase tracking-[0.08em] text-ap-muted dark:text-ap-muted-dark">
              Memberships ({myTeams.length})
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {onOpenCoachDesk && (
                <button
                  type="button"
                  data-testid="settings-open-coach-desk-btn"
                  onClick={onOpenCoachDesk}
                  className="ap-btn-primary !min-h-[44px] sm:!min-h-[34px] !px-3.5 text-xs font-semibold cursor-pointer"
                >
                  Open Coach Desk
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
            </div>
          </div>

          {myTeams.length > 0 && (
            <div className="border-t border-b border-[var(--mr-wb-hairline)] divide-y divide-[var(--mr-wb-hairline)]">
              {myTeams.map((team) => {
                const isActive = activeTeamId === team.brand.teamId;
                return (
                  <div
                    key={team.brand.teamId}
                    className="py-3 flex flex-wrap items-center justify-between gap-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-ap-ink dark:text-ap-chalk flex flex-wrap items-center gap-2">
                        <span>{team.brand.name}</span>
                        <span className="font-mono text-[11px] uppercase text-ap-muted dark:text-ap-muted-dark">
                          {team.myRole.replace(/_/g, ' ')}
                        </span>
                      </div>
                      <div className="text-[11px] text-ap-muted dark:text-ap-muted-dark">
                        {team.memberships.length} members
                        {team.brand.joinCode ? ` · Code ${team.brand.joinCode}` : ''}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {onOpenTeamMessages && (
                        <button
                          type="button"
                          onClick={() => {
                            onSelectActiveTeam(team.brand.teamId);
                            onOpenTeamMessages('ALL_TEAM');
                          }}
                          className="ap-btn-secondary !min-h-[44px] sm:!min-h-[34px] !px-3 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <MessageSquare className="w-3.5 h-3.5 text-[#B83A24]" />
                          <span>Chat</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onSelectActiveTeam(isActive ? null : team.brand.teamId)}
                        className={`${
                          isActive ? 'ap-btn-primary' : 'ap-btn-secondary'
                        } !min-h-[44px] sm:!min-h-[34px] !px-3.5 text-xs font-semibold cursor-pointer`}
                      >
                        {isActive ? 'Active' : 'Switch'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Compact Connections Summary (Replaces 80-person inline roster list) */}
        <div className="rounded-2xl bg-[var(--mr-wb-inset)]/55 p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
            <div className="min-w-0">
              <div className="text-xs font-bold text-ap-ink dark:text-ap-chalk">
                {coachesAndPeers.length} connected coach{coachesAndPeers.length === 1 ? '' : 'es'} &amp; teammates
              </div>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(selfInviteCode);
                  setCopiedCode(true);
                  window.setTimeout(() => setCopiedCode(false), 2000);
                }}
                className="text-[11px] font-mono text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk cursor-pointer"
              >
                Your code: <strong className="text-ap-ink dark:text-ap-chalk">{selfInviteCode}</strong>{' '}
                ({copiedCode ? 'Copied' : 'Tap to copy'})
              </button>
            </div>
            <button
              type="button"
              data-testid="open-roster-modal"
              onClick={handleOpenRosterModal}
              className="self-start sm:self-auto shrink-0 ap-btn-secondary !min-h-[44px] sm:!min-h-[36px] !px-3.5 text-xs font-semibold cursor-pointer"
            >
              Manage Connections &amp; Privacy
            </button>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!joinQuery.trim()) return;
              onAddFollowByInviteOrName(joinQuery.trim(), joinRole, 'Running');
              setJoinQuery('');
            }}
            className="flex flex-col sm:flex-row sm:items-center gap-2 pt-1"
          >
            <input
              type="text"
              value={joinQuery}
              onChange={(e) => setJoinQuery(e.target.value)}
              placeholder="Enter coach invite code or athlete name…"
              className="flex-1 min-h-[44px] sm:min-h-[36px] px-3 rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] text-xs text-ap-ink dark:text-ap-chalk"
            />
            <div className="flex items-center gap-2">
              <select
                value={joinRole}
                onChange={(e) => setJoinRole(e.target.value as 'COACH_EDIT' | 'FRIEND_VIEW')}
                aria-label="Connection permission role"
                className="flex-1 sm:flex-none min-h-[44px] sm:min-h-[36px] px-2.5 rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] text-xs text-ap-ink dark:text-ap-chalk"
              >
                <option value="COACH_EDIT">Coach Access</option>
                <option value="FRIEND_VIEW">Teammate View</option>
              </select>
              <button
                type="submit"
                className="ap-btn-primary !min-h-[44px] sm:!min-h-[36px] !px-4 text-xs font-bold cursor-pointer"
              >
                Connect
              </button>
            </div>
          </form>
        </div>

        {/* Sharing Privacy Toggles */}
        <div className="space-y-2">
          <div className="text-[11px] font-mono font-bold uppercase tracking-[0.08em] text-ap-muted dark:text-ap-muted-dark inline-flex items-center gap-1.5">
            <Shield className="w-3.5 h-3.5 text-[#1E4D36]" />
            <span>Sharing Privacy</span>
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
                className="w-4 h-4 accent-[#B83A24] shrink-0 cursor-pointer"
              />
            </label>
            <label className="py-2.5 flex items-center justify-between gap-3 cursor-pointer">
              <span className="text-ap-ink dark:text-ap-chalk">
                Allow connected coaches to assign &amp; edit calendar workouts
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
                className="w-4 h-4 accent-[#B83A24] shrink-0 cursor-pointer"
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
                className="w-4 h-4 accent-[#B83A24] shrink-0 cursor-pointer"
              />
            </label>
          </div>
        </div>

        {/* Embedded Guardian Card (no modal X, no dead zones link) */}
        {activeTeam && (
          <div className="pt-4 border-t border-[var(--mr-wb-hairline)]">
            <StudentAthleteProfileCard
              embedded={true}
              athleteProfile={effectiveAthleteProfile}
              activeTeam={activeTeam}
              myTeams={myTeams}
              userEmail={currentUser?.email}
              onTeamsUpdated={onTeamsUpdated}
              onSwitchToAdvancedZones={() => selectSection('profile')}
              onClose={() => (onBack ? onBack() : handleOpenTodayTab())}
            />
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      data-testid="profile-settings-page"
      className="px-3 sm:px-0 pt-2 sm:pt-0 pb-28 md:pb-8 space-y-4"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {currentUser?.picture ? (
            <img
              src={currentUser.picture}
              alt=""
              className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl object-cover shadow-xs shrink-0"
            />
          ) : (
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-[#121413] text-[#F6F3EC] font-mono text-xs font-bold flex items-center justify-center shrink-0">
              {initials}
            </div>
          )}
          <div className="min-w-0">
            <h1 className="font-sans font-bold tracking-[-0.02em] text-lg sm:text-2xl leading-none text-ap-ink dark:text-ap-chalk truncate">
              {isMobileViewport && mobileActiveSection
                ? activeSectionMeta.label
                : currentUser?.name || primaryAthleteDisplayName}
            </h1>
            <p className="mt-1 text-xs text-ap-muted dark:text-ap-muted-dark truncate">
              {isMobileViewport && mobileActiveSection
                ? activeSectionMeta.summary
                : `${currentUser?.email ? `${currentUser.email} · ` : ''}${effectiveAthleteProfile.primarySport || 'Endurance'} · ${effectiveActivities.length.toLocaleString()} sessions`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <PageGuideTrigger pageId="settings" />
          {isMobileViewport && mobileActiveSection ? (
            <button
              type="button"
              data-testid="settings-mobile-back-to-index"
              onClick={() => setMobileActiveSection(null)}
              className="ap-btn-secondary !min-h-[44px] !px-3.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Settings</span>
            </button>
          ) : (
            <button
              type="button"
              data-testid="settings-back-to-workspace-btn"
              onClick={() => (onBack ? onBack() : handleOpenTodayTab())}
              className="ap-btn-secondary !min-h-[44px] sm:!min-h-[36px] !px-3.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{backLabel}</span>
            </button>
          )}
        </div>
      </div>

      {/* Mobile: iOS-Style Index List -> Focused Sub-Screen */}
      {isMobileViewport ? (
        mobileActiveSection === null ? (
          <nav
            data-testid="settings-mobile-index"
            aria-label="Profile and settings sections"
            className="mr-open-surface rounded-2xl divide-y divide-[var(--mr-wb-hairline)] overflow-hidden"
          >
            {sectionItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`settings-nav-${item.id}`}
                  onClick={() => selectSection(item.id)}
                  className="w-full min-h-[64px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-black/[0.03] dark:hover:bg-white/[0.04] transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-[var(--mr-wb-inset)] inline-flex items-center justify-center shrink-0 text-ap-ink dark:text-ap-chalk">
                      <Icon className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-ap-ink dark:text-ap-chalk leading-tight">
                        {item.label}
                      </div>
                      <div className="text-xs text-ap-muted dark:text-ap-muted-dark truncate mt-0.5">
                        {item.summary}
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-ap-muted dark:text-ap-muted-dark shrink-0" />
                </button>
              );
            })}
          </nav>
        ) : (
          <div
            data-tour-anchor="settings-right-canvas"
            className="mr-open-surface p-4 space-y-6 min-w-0"
          >
            {renderSectionContent(mobileActiveSection)}
          </div>
        )
      ) : (
        /* Desktop: Clean 2-Column Sidebar + Content Canvas */
        <div className="grid grid-cols-[248px_minmax(0,1fr)] gap-5 items-start min-h-[560px]">
          <nav
            aria-label="Profile and settings sections"
            className="flex flex-col gap-1.5"
          >
            {sectionItems.map((item) => {
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`settings-nav-${item.id}`}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => selectSection(item.id)}
                  className={`w-full min-h-[44px] text-left px-3.5 py-2.5 rounded-2xl transition-colors cursor-pointer ${
                    active
                      ? 'mr-open-surface text-ap-ink dark:text-ap-chalk font-semibold'
                      : 'text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk hover:bg-black/[0.03] dark:hover:bg-white/[0.04] font-medium'
                  }`}
                >
                  <div className="text-[13px] leading-tight">{item.label}</div>
                  <div className="mt-0.5 text-[11px] font-normal text-ap-muted dark:text-ap-muted-dark truncate">
                    {item.summary}
                  </div>
                </button>
              );
            })}
          </nav>

          <div
            data-tour-anchor="settings-right-canvas"
            className="mr-open-surface p-7 space-y-6 min-w-0"
          >
            {renderSectionContent(activeSection)}
          </div>
        </div>
      )}
    </div>
  );
};
