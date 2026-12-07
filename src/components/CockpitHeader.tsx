import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AeroPulseLogo } from './AeroPulseLogo';
import { formatPace } from '../utils/formatters';
import {
  getSavedTextScale,
  setSavedTextScale,
  type MeetReadyTextScale,
} from '../utils/textScale';
import type {
  DaytimePalette,
  EffectiveThemeVariant,
  SundownPolicy,
} from '../utils/sundownThemeEngine';
import {
  SEASONAL_PALETTES,
  SEASONAL_PALETTE_LIST,
  type SeasonEditionId,
  type SeasonalColorSchemePreference,
} from '../utils/seasonalThemeEngine';
import { TracksideLiveHeaderPill } from './TracksideLiveHeaderPill';
import { PWAInstallButton } from './PWAInstallButton';
import type { RosterTab } from './AthleteRosterModal';
import {
  HeartPulse,
  Calendar,
  Target,
  RefreshCw,
  Users,
  Database,
  Sun,
  Moon,
  ChevronDown,
  ChevronLeft,
  ClipboardText,
  Sliders,
  TrendingUp,
  Trophy,
  HelpCircle,
  LogOut,
  MessageSquare,
  X,
} from './icons/PhosphorIcons';
import type {
  ActiveTab,
  AthleteProfile,
  CoachWorkspaceSubTab,
  ConnectedAthleteRecord,
  DistanceUnit,
  EnvironmentFilter,
  SportCategory,
  TeamSummaryWithRole,
  ThreshUser,
  UnifiedActivity,
  UnifiedWellnessDay,
} from '../types';

const STAFF_TEAM_ROLES = new Set([
  'HEAD_COACH',
  'ASSISTANT_COACH',
  'ATHLETIC_TRAINER',
  'ORG_ADMIN',
]);

export function shouldShowCoachWorkspaceSwitch(params: {
  activeTab: ActiveTab;
  myTeams: TeamSummaryWithRole[];
  isSampleDemoMode: boolean;
  hasCoachOnboardingRole: boolean;
}): boolean {
  if (params.activeTab === 'coach' || params.isSampleDemoMode) return true;
  if (params.myTeams.length > 0) {
    return params.myTeams.some((t) => STAFF_TEAM_ROLES.has(t.myRole));
  }
  return params.hasCoachOnboardingRole;
}

export function shouldShowMobileAthleteSwitcher(params: {
  activeTab: ActiveTab;
  activeViewedAthleteId: string;
  myTeams: TeamSummaryWithRole[];
  combinedRoster: ConnectedAthleteRecord[];
  isSampleDemoMode: boolean;
}): boolean {
  if (params.activeTab === 'coach') return false;
  if (params.activeViewedAthleteId !== 'SELF') return true;
  if (params.myTeams.length === 0) return false;
  if (params.isSampleDemoMode) return true;
  if (params.myTeams.some((t) => STAFF_TEAM_ROLES.has(t.myRole))) return true;
  return params.combinedRoster.some(
    (a) => a.status === 'CONNECTED' && a.role === 'COACH_EDIT'
  );
}

export interface CockpitHeaderProps {
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  coachSubTab?: CoachWorkspaceSubTab;
  onSelectCoachSubTab?: (subTab: CoachWorkspaceSubTab) => void;
  activeTeam: TeamSummaryWithRole | null;
  myTeams: TeamSummaryWithRole[];
  activeTeamId: string | null;
  onSelectActiveTeam: (teamId: string | null) => void;
  onOpenRosterModalWithTab: (tab: RosterTab) => void;
  syncLiveTelemetry: (fullHistory?: boolean) => Promise<void>;
  isSyncing: boolean;
  latestWellness: UnifiedWellnessDay | null;
  envFilter: EnvironmentFilter;
  setEnvFilter: (env: EnvironmentFilter) => void;
  selectedSport: SportCategory | 'ALL';
  setSelectedSport: (sport: SportCategory | 'ALL') => void;
  lastProgressTab: ActiveTab;
  activeViewedAthleteId: string;
  setActiveViewedAthleteId: (id: string) => void;
  setSelectedActivity: (act: UnifiedActivity | null) => void;
  primaryAthleteDisplayName: string;
  primaryAthleteInitials: string;
  combinedRoster: ConnectedAthleteRecord[];
  anySourceConnected: boolean;
  onOpenDataSources: () => void;
  onOpenCoach: () => void;
  onOpenTeamMessages?: () => void;
  isDark: boolean;
  onToggleDark: () => void;
  activeThemeVariant?: EffectiveThemeVariant;
  daytimePalette?: DaytimePalette;
  onSelectDaytimePalette?: (palette: DaytimePalette) => void;
  sundownPolicy?: SundownPolicy;
  onSelectSundownPolicy?: (policy: SundownPolicy) => void;
  sunsetLabel12h?: string;
  seasonalPreference?: SeasonalColorSchemePreference;
  activeSeasonEdition?: SeasonEditionId;
  autoSeasonEdition?: SeasonEditionId;
  onSelectSeasonalPreference?: (pref: SeasonalColorSchemePreference) => void;
  currentUser: ThreshUser | null;
  effectiveActivities: UnifiedActivity[];
  effectiveAthleteProfile: AthleteProfile;
  onOpenProfileModal: () => void;
  onOpenGuide: () => void;
  onReplayQuickTour?: () => void;
  distanceUnit: DistanceUnit;
  setDistanceUnit: (unit: DistanceUnit) => void;
  isSampleDemoMode?: boolean;
  isParentMode?: boolean;
  isSchoolAthleteMode?: boolean;
  onToggleAthleteViewMode?: () => void;
  plainLanguageMode?: boolean;
  onTogglePlainLanguage?: () => void;
  fluidWorkbench?: boolean;
  onLogoutSession: () => void;
  onLogoutAndClearData: () => Promise<void>;
  isAccountMenuOpen?: boolean;
  setIsAccountMenuOpen?: React.Dispatch<React.SetStateAction<boolean>>;
  accountMenuRef?: React.RefObject<HTMLDivElement | null>;
  accountTriggerRef?: React.RefObject<HTMLButtonElement | null>;
}

export const CockpitHeader: React.FC<CockpitHeaderProps> = ({
  activeTab,
  setActiveTab,
  coachSubTab = 'CLIPBOARD',
  onSelectCoachSubTab,
  activeTeam,
  myTeams,
  activeTeamId,
  onSelectActiveTeam,
  onOpenRosterModalWithTab,
  syncLiveTelemetry,
  isSyncing,
  latestWellness: _latestWellness,
  envFilter,
  setEnvFilter,
  selectedSport,
  setSelectedSport,
  lastProgressTab: _lastProgressTab,
  activeViewedAthleteId,
  setActiveViewedAthleteId,
  setSelectedActivity,
  primaryAthleteDisplayName,
  primaryAthleteInitials,
  isDark,
  onToggleDark,
  activeThemeVariant = isDark ? 'TRACK_PINE' : 'DAYLIGHT',
  daytimePalette = isDark ? 'TRACK_PINE' : 'DAYLIGHT',
  onSelectDaytimePalette,
  sundownPolicy = 'AUTO_MIDNIGHT_SLATE',
  onSelectSundownPolicy,
  sunsetLabel12h = '6:00 PM',
  seasonalPreference = 'auto',
  activeSeasonEdition = 'track',
  autoSeasonEdition = 'track',
  onSelectSeasonalPreference,
  combinedRoster,
  anySourceConnected,
  onOpenDataSources,
  onOpenCoach: _onOpenCoach,
  onOpenTeamMessages,
  currentUser,
  effectiveActivities,
  effectiveAthleteProfile,
  onOpenProfileModal,
  onOpenGuide,
  onReplayQuickTour,
  distanceUnit,
  setDistanceUnit,
  isSampleDemoMode = false,
  isParentMode = false,
  isSchoolAthleteMode = false,
  onToggleAthleteViewMode,
  plainLanguageMode = false,
  onTogglePlainLanguage,
  fluidWorkbench = false,
  onLogoutSession,
  onLogoutAndClearData,
  isAccountMenuOpen: controlledOpen,
  setIsAccountMenuOpen: controlledSetOpen,
  accountMenuRef: controlledMenuRef,
  accountTriggerRef: controlledTriggerRef,
}) => {
  const [internalOpen, setInternalOpen] = useState(false);
  const [textScale, setTextScale] = useState<MeetReadyTextScale>(() => getSavedTextScale());
  const internalMenuRef = useRef<HTMLDivElement>(null);
  const internalTriggerRef = useRef<HTMLButtonElement>(null);
  const todayHeaderDate = new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(new Date());

  const handleSelectTextScale = (next: MeetReadyTextScale) => {
    setTextScale(next);
    setSavedTextScale(next);
  };

  const hasCoachOnboardingRole = (() => {
    try {
      return (
        typeof window !== 'undefined' &&
        (localStorage.getItem('thresh_onboarding_role') === 'COACH' ||
          sessionStorage.getItem('thresh_onboarding_role') === 'COACH')
      );
    } catch {
      return false;
    }
  })();
  const hasStaffTeam = myTeams.some((t) => STAFF_TEAM_ROLES.has(t.myRole));
  const isCoachRoleView = activeTab === 'coach';
  const isParentView = !isCoachRoleView && isParentMode;
  const isSchoolAthleteView = !isCoachRoleView && !isParentView && isSchoolAthleteMode;
  const isIndependentAthleteView = !isCoachRoleView && !isParentView && !isSchoolAthleteMode;
  const showCoachSwitchInHeader = shouldShowCoachWorkspaceSwitch({
    activeTab,
    myTeams,
    isSampleDemoMode,
    hasCoachOnboardingRole,
  });
  const showMobileAthleteSwitcher = shouldShowMobileAthleteSwitcher({
    activeTab,
    activeViewedAthleteId,
    myTeams,
    combinedRoster,
    isSampleDemoMode,
  });

  const hasStoredStopwatchSession = () => {
    try {
      const raw = window.localStorage.getItem('thresh_trackside_stopwatch_v1');
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      const laps = parsed?.athleteLapTimestampsSecs;
      const hasRecordedSplits = Boolean(
        laps &&
          typeof laps === 'object' &&
          Object.values(laps).some((arr) => Array.isArray(arr) && arr.length > 0)
      );
      return Boolean(
        parsed &&
          (parsed.isRunning || Number(parsed.accumulatedMs || 0) > 0 || hasRecordedSplits)
      );
    } catch {
      return false;
    }
  };
  const [hasActiveStopwatchPill, setHasActiveStopwatchPill] = useState<boolean>(hasStoredStopwatchSession);
  useEffect(() => {
    const refresh = () => setHasActiveStopwatchPill(hasStoredStopwatchSession());
    window.addEventListener('thresh:trackside-stopwatch-sync', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener('thresh:trackside-stopwatch-sync', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);
  const isAccountMenuOpen = controlledOpen !== undefined ? controlledOpen : internalOpen;
  const setIsAccountMenuOpen = controlledSetOpen || setInternalOpen;
  const accountMenuRef = controlledMenuRef || internalMenuRef;
  const accountTriggerRef = controlledTriggerRef || internalTriggerRef;
  const mobileSheetRef = useRef<HTMLDivElement | null>(null);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(max-width: 639px)').matches
      : false
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 639px)');
    const sync = () => setIsMobileViewport(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);

  useEffect(() => {
    if (!isAccountMenuOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as Node;
      const inTrigger = Boolean(accountMenuRef.current?.contains(target));
      const inMobileSheet = Boolean(mobileSheetRef.current?.contains(target));
      if (!inTrigger && !inMobileSheet) {
        setIsAccountMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setIsAccountMenuOpen(false);
        window.requestAnimationFrame(() => {
          accountTriggerRef.current?.focus();
        });
        return;
      }
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
      const container = mobileSheetRef.current || accountMenuRef.current;
      if (!container) return;
      const items = Array.from(
        container.querySelectorAll<HTMLElement>(
          '[role="menuitem"]:not([disabled]), [role="menuitemradio"]:not([disabled])'
        )
      );
      if (items.length === 0) return;
      e.preventDefault();
      const activeIdx = items.indexOf(document.activeElement as HTMLElement);
      if (e.key === 'Home') {
        items[0].focus();
      } else if (e.key === 'End') {
        items[items.length - 1].focus();
      } else if (e.key === 'ArrowDown') {
        const nextIdx = activeIdx < 0 ? 0 : (activeIdx + 1) % items.length;
        items[nextIdx].focus();
      } else if (e.key === 'ArrowUp') {
        const prevIdx = activeIdx <= 0 ? items.length - 1 : activeIdx - 1;
        items[prevIdx].focus();
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isAccountMenuOpen, accountMenuRef, accountTriggerRef, setIsAccountMenuOpen]);

  return (
    <header className="sticky top-0 z-40 w-full liquid-glass-header ap-header-safe">
      <div className={`ap-container ${fluidWorkbench ? 'ap-container-workbench py-1 sm:py-1.5' : 'py-1.5 sm:py-2'}`}>
        <div className="flex flex-nowrap items-center justify-between gap-1.5 sm:gap-2 min-w-0">
          {/* 1. Brand Wordmark — Single non-truncating School/Club name next to mark-only crest */}
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 shrink-0">
            <a
              href={activeTab === 'coach' ? '#coach' : '#fitness'}
              aria-label={
                activeTeam?.brand
                  ? `${activeTeam.brand.shortName || activeTeam.brand.name} on MeetReady Home`
                  : 'MeetReady Home'
              }
              onClick={(e) => {
                e.preventDefault();
                if (activeTab === 'coach' && onSelectCoachSubTab) {
                  onSelectCoachSubTab('CLIPBOARD');
                } else {
                  setActiveTab('fitness');
                }
              }}
              className="min-h-[44px] sm:min-h-[36px] inline-flex items-center whitespace-nowrap shrink-0"
            >
              {activeTeam?.brand ? (
                <span className="inline-flex items-center gap-2 whitespace-nowrap">
                  <AeroPulseLogo size="sm" mode="mark-only" teamBrand={activeTeam.brand} />
                  <span
                    data-testid="header-school-name"
                    className="hidden sm:inline text-xs sm:text-sm font-extrabold tracking-tight text-ap-ink dark:text-ap-chalk whitespace-nowrap"
                  >
                    {activeTeam.brand.shortName || activeTeam.brand.name}
                  </span>
                </span>
              ) : (
                <>
                  <span className="inline-flex min-[380px]:hidden">
                    <AeroPulseLogo size="sm" mode="mark-only" teamBrand={null} />
                  </span>
                  <span className="hidden min-[380px]:inline-flex">
                    <AeroPulseLogo size="sm" mode="horizontal" teamBrand={null} />
                  </span>
                </>
              )}
            </a>

            {isIndependentAthleteView && !activeTeam && (
              <span
                data-testid="workspace-surface-badge"
                className="hidden sm:inline-flex items-center gap-1.5 px-2 py-0.5 border border-[var(--ap-card-border)] text-ap-ink dark:text-ap-chalk font-mono text-[11px] font-bold uppercase tracking-wider whitespace-nowrap shrink-0 rounded"
                title="Individual Athlete Analytics Workspace"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-[#B83A24]" aria-hidden="true" />
                <span>Personal</span>
              </span>
            )}

            {showCoachSwitchInHeader && (activeTab === 'coach' || (!isSchoolAthleteMode && !isParentMode)) && (
              <button
                type="button"
                data-testid="toggle-coach-workspace"
                aria-label={
                  activeTab === 'coach'
                    ? 'Return to My Training'
                    : activeTeam
                      ? `Open Coach Workspace (${activeTeam.brand.shortName || activeTeam.brand.name})`
                      : 'Open Coach Workspace'
                }
                onClick={() => {
                  if (activeTab !== 'coach' && activeViewedAthleteId !== 'SELF') {
                    setActiveViewedAthleteId('SELF');
                    setSelectedActivity(null);
                  }
                  setActiveTab(activeTab === 'coach' ? 'fitness' : 'coach');
                }}
                className={`min-h-[44px] sm:min-h-[34px] inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  activeTab === 'coach'
                    ? 'bg-ap-ink text-ap-chalk dark:bg-ap-chalk dark:text-ap-ink'
                    : 'text-ap-ink dark:text-ap-chalk hover:bg-[#EDE9DF] dark:hover:bg-[#242826]'
                }`}
                title={
                  activeTab === 'coach'
                    ? 'Switch back to your personal Athlete view'
                    : 'Open Coach Workspace (Home, Training, Meets, Team & Desk)'
                }
              >
                {activeTab === 'coach' ? (
                  <>
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span className="lg:hidden">My View</span>
                    <span className="hidden lg:inline">Athlete</span>
                  </>
                ) : (
                  <>
                    <Users className="w-3.5 h-3.5 ap-text-brand" />
                    <span>Coach</span>
                  </>
                )}
              </button>
            )}

            {myTeams.length > 1 && activeTab !== 'coach' && (
              <div className="hidden xl:inline-flex items-center gap-1 rounded-xl liquid-capsule-track px-2 py-1 shrink-0">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{
                    backgroundColor:
                      activeTeam?.brand.primaryHex ||
                      (isDark ? 'var(--ap-school-accent-dark)' : 'var(--ap-school-accent)'),
                  }}
                />
                <select
                  value={activeTeamId || ''}
                  onChange={(e) =>
                    onSelectActiveTeam(e.target.value ? e.target.value : null)
                  }
                  aria-label="Switch Active Team Workspace"
                  className="bg-transparent text-2xs font-mono font-bold text-ap-ink dark:text-ap-chalk cursor-pointer max-w-[148px] truncate rounded"
                >
                  {myTeams.map((t) => (
                    <option
                      key={t.brand.teamId}
                      value={t.brand.teamId}
                      className="bg-white dark:bg-ap-carbon text-ap-ink dark:text-ap-chalk"
                    >
                      {t.brand.shortName || t.brand.name}
                    </option>
                  ))}
                  <option
                    value=""
                    className="bg-white dark:bg-ap-carbon text-ap-ink dark:text-ap-chalk"
                  >
                    Personal
                  </option>
                </select>
              </div>
            )}

            {(envFilter !== 'COMBINED' || selectedSport !== 'ALL') && (
              <button
                type="button"
                onClick={() => {
                  setEnvFilter('COMBINED');
                  setSelectedSport('ALL');
                }}
                className="min-h-[44px] sm:min-h-[34px] inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl ap-status-caution text-2xs font-mono font-semibold transition-colors whitespace-nowrap cursor-pointer"
                title="Active viewport filter — click to reset to All Sports & Environments"
              >
                <span className="max-w-[120px] truncate">
                  {[
                    envFilter === 'INDOOR'
                      ? 'Indoor'
                      : envFilter === 'OUTDOOR'
                        ? 'Outdoor'
                        : null,
                    selectedSport !== 'ALL' ? selectedSport : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
                <span aria-hidden="true">×</span>
              </button>
            )}
          </div>

          {/* 2. Center: Primary Workspace Nav (Coach 5 tabs: Home|Training|Meets|Team|Desk · School Athlete: Home|Workouts|Meets|Calendar · Independent: Today|Calendar|Progress|Plans) */}
          <nav
            aria-label="Primary workspaces"
            className="hidden md:flex items-center justify-center gap-0.5 lg:gap-1.5 px-0.5 py-1 min-w-0 shrink"
          >
            {activeTab === 'coach' && onSelectCoachSubTab ? (
              (
                [
                  { id: 'CLIPBOARD', label: 'Home', icon: ClipboardText, match: ['CLIPBOARD'] },
                  { id: 'WORKOUTS', label: 'Training', icon: Target, match: ['WORKOUTS', 'TRAINING_PLAN', 'STOPWATCH'] },
                  { id: 'TEAM_PLAN', label: 'Meets', icon: Trophy, match: ['TEAM_PLAN'] },
                  { id: 'ROSTER', label: 'Team', icon: Users, match: ['ROSTER'] },
                  { id: 'DESK', label: 'Desk', icon: Sliders, match: ['DESK'] },
                ] as const
              ).map((item) => {
                const NavIcon = item.icon;
                const isActive = (item.match as readonly string[]).includes(coachSubTab);
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-testid={`coach-subtab-${item.id.toLowerCase()}`}
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => onSelectCoachSubTab(item.id)}
                    className={`min-h-[40px] inline-flex items-center px-2 lg:px-3 py-1 text-xs lg:text-sm font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ap-track-tab ${
                      isActive ? 'ap-nav-volt-active' : 'ap-track-tab-idle'
                    }`}
                  >
                    <span className="ap-track-tab-inner">
                      <NavIcon
                        className="hidden lg:inline w-4 h-4 shrink-0"
                        weight={isActive ? 'fill' : 'duotone'}
                      />
                      <span>{item.label}</span>
                    </span>
                  </button>
                );
              })
            ) : isParentMode ? (
              (
                [
                  {
                    id: 'fitness',
                    label: 'Family Hub',
                    icon: Users,
                    href: '#today',
                    match: ['fitness', 'school_workouts', 'school_meets'],
                  },
                  {
                    id: 'calendar',
                    label: 'Calendar',
                    icon: Calendar,
                    href: '#calendar',
                    match: ['calendar'],
                  },
                ] as const
              ).map((item) => {
                const NavIcon = item.icon;
                const isActive = (item.match as readonly string[]).includes(activeTab);
                return (
                  <a
                    key={item.id}
                    href={item.href}
                    data-testid={`parent-nav-${item.id}`}
                    aria-current={isActive ? 'page' : undefined}
                    onClick={(e) => {
                      e.preventDefault();
                      setActiveTab(item.id);
                    }}
                    className={`min-h-[40px] inline-flex items-center px-2.5 lg:px-3 py-1 text-xs lg:text-sm font-semibold transition-all whitespace-nowrap shrink-0 ap-track-tab ${
                      isActive ? 'ap-nav-volt-active' : 'ap-track-tab-idle'
                    }`}
                  >
                    <span className="ap-track-tab-inner">
                      <NavIcon
                        className="w-4 h-4 shrink-0"
                        weight={isActive ? 'fill' : 'duotone'}
                      />
                      <span>{item.label}</span>
                    </span>
                  </a>
                );
              })
            ) : isSchoolAthleteMode ? (
              (
                [
                  { id: 'fitness', label: 'Home', icon: HeartPulse, href: '#today', match: ['fitness'] },
                  { id: 'school_workouts', label: 'Training', icon: Target, href: '#workouts', match: ['school_workouts', 'activities'] },
                  { id: 'school_meets', label: 'Meets', icon: Trophy, href: '#meets', match: ['school_meets'] },
                  { id: 'calendar', label: 'Calendar', icon: Calendar, href: '#calendar', match: ['calendar'] },
                ] as const
              ).map((item) => {
                const NavIcon = item.icon;
                const isActive = (item.match as readonly string[]).includes(activeTab);
                return (
                  <a
                    key={item.id}
                    href={item.href}
                    data-testid={`school-athlete-nav-${item.id}`}
                    aria-current={isActive ? 'page' : undefined}
                    onClick={(e) => {
                      e.preventDefault();
                      setActiveTab(item.id);
                    }}
                    className={`min-h-[40px] inline-flex items-center px-2 lg:px-3 py-1 text-xs lg:text-sm font-semibold transition-all whitespace-nowrap shrink-0 ap-track-tab ${
                      isActive ? 'ap-nav-volt-active' : 'ap-track-tab-idle'
                    }`}
                  >
                    <span className="ap-track-tab-inner">
                      <NavIcon
                        className="w-4 h-4 shrink-0"
                        weight={isActive ? 'fill' : 'duotone'}
                      />
                      <span>{item.label}</span>
                    </span>
                  </a>
                );
              })
            ) : (
              (
                [
                  {
                    id: 'fitness',
                    label: 'Today',
                    icon: HeartPulse,
                    href: '#today',
                    match: ['fitness'],
                  },
                  {
                    id: 'calendar',
                    label: 'Calendar',
                    icon: Calendar,
                    href: '#calendar',
                    match: ['calendar', 'activities', 'stopwatch'],
                  },
                  {
                    id: 'curves',
                    label: 'Progress',
                    icon: TrendingUp,
                    href: '#progress',
                    match: ['curves', 'trends', 'charts'],
                  },
                  {
                    id: 'totals',
                    label: 'Plans',
                    icon: Target,
                    href: '#plan-builder',
                    match: ['totals'],
                  },
                ] as const
              ).map((item) => {
                const NavIcon = item.icon;
                const isActive = (item.match as readonly string[]).includes(activeTab);
                return (
                  <a
                    key={item.id}
                    href={item.href}
                    aria-current={isActive ? 'page' : undefined}
                    onClick={(e) => {
                      e.preventDefault();
                      setActiveTab(item.id);
                    }}
                    className={`min-h-[40px] inline-flex items-center px-2 lg:px-3 py-1 text-xs lg:text-sm font-semibold transition-all whitespace-nowrap shrink-0 ap-track-tab ${
                      isActive ? 'ap-nav-volt-active' : 'ap-track-tab-idle'
                    }`}
                  >
                    <span className="ap-track-tab-inner">
                      <NavIcon
                        className="w-4 h-4 shrink-0"
                        weight={isActive ? 'fill' : 'duotone'}
                      />
                      <span>{item.label}</span>
                    </span>
                  </a>
                );
              })
            )}
          </nav>

          {/* Right: Compact Utility Cluster (zero overlap/squishing at all widths) */}
          <div className="flex items-center gap-1.5 shrink-0">
            <span
              data-testid="header-today-date"
              className="hidden sm:inline-flex items-center px-2 py-1 whitespace-nowrap shrink-0 font-mono text-[11px] text-ap-muted dark:text-ap-muted-dark tabular-nums"
              title={`Today: ${todayHeaderDate}`}
            >
              {todayHeaderDate}
            </span>

            {activeTab !== 'stopwatch' && !(activeTab === 'coach' && coachSubTab === 'STOPWATCH') && (
              <div className="hidden md:inline-flex shrink-0">
                <TracksideLiveHeaderPill
                  onOpenTracksidePad={() => {
                    if (activeTab === 'coach' && onSelectCoachSubTab) {
                      onSelectCoachSubTab('STOPWATCH');
                    } else {
                      setActiveTab('stopwatch');
                    }
                  }}
                  showIdleLauncher={false}
                />
              </div>
            )}

            {/* Athlete Context Switcher — shown only in Personal mode when inspecting another athlete */}
            {activeViewedAthleteId !== 'SELF' && activeTab !== 'coach' && (
              <div className="hidden xl:flex min-h-[36px] items-center gap-1 rounded-xl liquid-capsule-track px-2 py-1 border border-ap-frame/25 dark:border-white/20 min-w-0">
                <Users className="w-3.5 h-3.5 ap-text-brand shrink-0" weight="duotone" />
                <select
                  value={activeViewedAthleteId}
                  onChange={(e) => {
                    setActiveViewedAthleteId(e.target.value);
                    setSelectedActivity(null);
                  }}
                  aria-label="Switch Active Athlete Profile"
                  className="bg-transparent text-2xs font-mono font-semibold text-ap-ink dark:text-ap-chalk cursor-pointer pr-0.5 max-w-[84px] 2xl:max-w-[130px] truncate rounded"
                >
                  <option value="SELF" className="bg-white dark:bg-ap-carbon text-ap-ink dark:text-ap-chalk">
                    {primaryAthleteDisplayName} (You)
                  </option>
                  {combinedRoster
                    .filter((a) => a.status === 'CONNECTED')
                    .map((a) => (
                      <option key={a.id} value={a.id} className="bg-white dark:bg-ap-carbon text-ap-ink dark:text-ap-chalk">
                        {a.name} ({a.role === 'COACH_EDIT' ? 'Coach' : 'Teammate'})
                      </option>
                    ))}
                </select>
              </div>
            )}

            {activeTeam && onOpenTeamMessages && (
              <button
                type="button"
                data-testid="open-team-messages-btn"
                onClick={onOpenTeamMessages}
                aria-label="Open Team Messaging"
                title="Open Team Chat & Announcements"
                className="min-h-[44px] sm:min-h-[36px] w-auto inline-flex items-center justify-center gap-1.5 px-2.5 py-1 rounded-lg ap-btn-secondary text-xs font-semibold whitespace-nowrap cursor-pointer shrink-0"
              >
                <MessageSquare className="w-4 h-4 sm:w-3.5 sm:h-3.5 ap-text-brand" />
                <span className="hidden xl:inline">Chat</span>
                {(activeTeam.teamMessages?.length || 0) > 0 && (
                  <span
                    data-testid="header-team-chat-count"
                    className="px-1.5 py-0.5 rounded-full text-2xs font-mono font-bold leading-none bg-[#EDE9DF] text-[#121413] dark:bg-[#242826] dark:text-[#F6F3EC]"
                  >
                    {activeTeam.teamMessages!.length}
                  </span>
                )}
              </button>
            )}

            {/* Desktop Simple | Pro Density & Language Toggle */}
            {onTogglePlainLanguage && !isParentView && activeTab !== 'coach' && (
              <div
                role="group"
                aria-label="Metrics detail level"
                data-testid="header-density-toggle"
                className="hidden lg:inline-flex items-center p-0.5 rounded-md border border-[var(--mr-wb-hairline)] bg-[var(--mr-wb-inset)] shrink-0"
                title="Switch between Simple plain-English metrics and Pro telemetry density"
              >
                <button
                  type="button"
                  data-testid="density-mode-simple"
                  aria-pressed={plainLanguageMode}
                  onClick={() => {
                    if (!plainLanguageMode) onTogglePlainLanguage();
                  }}
                  className={`px-2 py-0.5 rounded text-[11px] font-mono font-bold transition-colors cursor-pointer ${
                    plainLanguageMode
                      ? 'bg-[#121413] text-[#F6F3EC] dark:bg-[#F6F3EC] dark:text-[#121413]'
                      : 'text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk'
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
                  className={`px-2 py-0.5 rounded text-[11px] font-mono font-bold transition-colors cursor-pointer ${
                    !plainLanguageMode
                      ? 'bg-[#B83A24] text-white'
                      : 'text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk'
                  }`}
                >
                  Pro
                </button>
              </div>
            )}

            {/* 1-Click Theme Toggle (AI Coach lives exclusively inside Independent Athlete Analytics view) */}
            <button
              type="button"
              onClick={onToggleDark}
              className="min-h-[44px] w-[44px] sm:min-h-[36px] sm:w-[36px] inline-flex items-center justify-center rounded-lg ap-card-inset hover:border-ap-frame/35 dark:hover:border-white/30 text-ap-ink dark:text-ap-chalk transition-all cursor-pointer"
              title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            >
              {isDark ? (
                <Sun className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-[#FBBF24]" weight="fill" />
              ) : (
                <Moon className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-ap-ink dark:text-ap-chalk" weight="fill" />
              )}
            </button>

            {/* Unified Account, Preferences & Logout Menu */}
            <div className="relative" ref={accountMenuRef}>
              <button
                ref={accountTriggerRef}
                type="button"
                data-testid="header-account-menu-trigger"
                onClick={() => setIsAccountMenuOpen((prev) => !prev)}
                aria-label={`Account and preferences menu (${primaryAthleteDisplayName})`}
                className="min-h-[44px] sm:min-h-[36px] inline-flex items-center gap-1.5 sm:gap-2 pl-2 sm:pl-1.5 pr-2 sm:pr-2.5 py-1 rounded-lg ap-card-inset hover:border-ap-frame/35 dark:hover:border-white/30 text-xs font-semibold text-ap-ink dark:text-ap-chalk transition-all cursor-pointer"
                aria-expanded={isAccountMenuOpen}
                aria-haspopup="menu"
                title="Account, Profile Zones, Data Sources, Guide & Log Out"
              >
                {currentUser?.picture ? (
                  <img
                    src={currentUser.picture}
                    alt=""
                    className="w-6 h-6 rounded-md object-cover border border-ap-frame/25 shrink-0"
                  />
                ) : (
                  <span className="w-6 h-6 rounded-md bg-[#121413] text-[#F6F3EC] border border-ap-frame/30 font-mono text-2xs font-bold flex items-center justify-center">
                    {primaryAthleteInitials}
                  </span>
                )}
                <span className="hidden 2xl:inline max-w-[90px] truncate">
                  {currentUser?.name || primaryAthleteDisplayName}
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-ap-muted dark:text-ap-muted-dark transition-transform ${
                    isAccountMenuOpen ? 'rotate-180 ap-text-brand' : ''
                  }`}
                />
              </button>

              {isAccountMenuOpen && (() => {
                const isTeamColorActive = Boolean(activeTeam?.brand?.primaryHex);
                const accountMenuContent = (
                  <div
                    ref={isMobileViewport ? mobileSheetRef : undefined}
                    role="menu"
                    aria-label="Account and workspace settings"
                    className={
                      isMobileViewport
                        ? 'fixed inset-x-2 bottom-2 max-h-[84dvh] flex flex-col overflow-hidden rounded-2xl bg-white dark:bg-ap-carbon border border-ap-frame dark:border-white/25 shadow-2xl z-[60] text-xs'
                        : 'absolute right-0 mt-2 w-[20rem] max-h-[82vh] flex flex-col overflow-hidden rounded-2xl bg-white dark:bg-ap-carbon border border-ap-frame dark:border-white/25 shadow-2xl z-50 text-xs'
                    }
                    style={
                      isMobileViewport
                        ? { marginBottom: 'env(safe-area-inset-bottom, 0px)' }
                        : undefined
                    }
                  >
                    {/* Mobile Sheet Drag Pill */}
                    <div className="sm:hidden flex justify-center pt-2 pb-1 shrink-0" aria-hidden="true">
                      <span className="w-9 h-1 rounded-full bg-ap-frame/25 dark:bg-white/25" />
                    </div>

                    {/* Pinned Account Identity & Connection Summary */}
                    <div className="shrink-0 flex items-center justify-between gap-2 px-3 pt-1.5 sm:pt-3 pb-2.5 border-b border-ap-frame/15 dark:border-white/10">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {currentUser?.picture ? (
                          <img
                            src={currentUser.picture}
                            alt=""
                            className="w-9 h-9 rounded-xl object-cover border border-ap-frame/40 shrink-0"
                          />
                        ) : (
                          <div className="w-9 h-9 rounded-xl bg-[#121413] text-[#F6F3EC] border border-ap-frame/30 font-mono text-xs font-bold flex items-center justify-center shrink-0">
                            {primaryAthleteInitials}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="font-bold text-ap-ink dark:text-ap-chalk truncate">
                            {currentUser?.name || primaryAthleteDisplayName}
                          </div>
                          {currentUser?.email && (
                            <div className="text-2xs text-ap-muted dark:text-ap-muted-dark truncate">
                              {currentUser.email}
                            </div>
                          )}
                          <div className="text-2xs font-mono text-[#1E4D36] dark:text-[#86efac] flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#1E4D36] dark:bg-[#4ade80]" />
                            <span className="truncate">
                              {isCoachRoleView
                                ? `Coach · ${activeTeam?.brand.shortName || activeTeam?.brand.name || 'Workspace'}`
                                : isParentView
                                  ? `Parent & Family · ${activeTeam?.brand.shortName || activeTeam?.brand.name || 'Team'}`
                                  : isSchoolAthleteView
                                    ? `${activeTeam?.brand.shortName || activeTeam?.brand.name || 'School'} Athlete`
                                    : `${effectiveActivities.length.toLocaleString()} workouts synced`}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {isIndependentAthleteView && (
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              syncLiveTelemetry(true);
                              setIsAccountMenuOpen(false);
                            }}
                            disabled={isSyncing}
                            className="min-h-[44px] sm:min-h-[34px] px-2.5 py-1.5 rounded-xl bg-[#C23800]/12 dark:bg-[#FC4C02]/15 hover:bg-[#C23800]/20 dark:hover:bg-[#FC4C02]/25 ap-text-strava font-mono text-2xs font-semibold flex items-center gap-1 shrink-0 transition-colors cursor-pointer"
                            title="Initiate a full Strava history sync in the background"
                          >
                            <RefreshCw className={`w-3 h-3 ${isSyncing ? 'animate-spin' : ''}`} />
                            <span>{isSyncing ? 'Syncing...' : 'Sync'}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setIsAccountMenuOpen(false)}
                          aria-label="Close account menu"
                          className="sm:hidden min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-ap-muted dark:text-ap-muted-dark hover:bg-ap-inset dark:hover:bg-white/10 cursor-pointer"
                        >
                          <X className="w-4 h-4" weight="bold" />
                        </button>
                      </div>
                    </div>

                    {/* Scrollable Menu Sections */}
                    <div className="flex-1 overflow-y-auto overscroll-contain p-3 space-y-3">

                  {/* Section 1: Role-Scoped Account & Workspace Actions */}
                  <div className="space-y-1">
                    <div className="px-2 text-2xs font-mono uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
                      {isCoachRoleView
                        ? 'Coach Controls'
                        : isParentView
                          ? 'Parent & Family Account'
                          : isSchoolAthleteView
                            ? 'Team Athlete Account'
                            : 'Athlete & Connections'}
                    </div>
                    {isSchoolAthleteView && (
                      <>
                        <button
                          type="button"
                          role="menuitem"
                          data-testid="account-menu-school-profile"
                          onClick={() => {
                            onOpenProfileModal();
                            setIsAccountMenuOpen(false);
                          }}
                          className="w-full min-h-[44px] sm:min-h-[38px] flex items-center justify-between px-2.5 py-2 rounded-xl hover:bg-ap-inset dark:hover:bg-white/5 text-ap-ink dark:text-ap-chalk transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-2 font-medium">
                            <Users className="w-4 h-4 ap-text-brand" />
                            <span>My Profile &amp; Parents</span>
                          </span>
                          <span className="font-mono text-2xs font-bold ap-text-brand">Edit</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          data-testid="account-menu-school-watch"
                          onClick={() => {
                            onOpenDataSources();
                            setIsAccountMenuOpen(false);
                          }}
                          className="w-full min-h-[44px] sm:min-h-[38px] flex items-center justify-between px-2.5 py-2 rounded-xl hover:bg-ap-inset dark:hover:bg-white/5 text-ap-ink dark:text-ap-chalk transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-2 font-medium">
                            <Database className="w-4 h-4 text-[#1E4D36] dark:text-[#86efac]" />
                            <span>Connect Watch (Strava / Garmin)</span>
                          </span>
                          <span className="font-mono text-2xs text-[#1E4D36] dark:text-[#86efac]">
                            {anySourceConnected ? 'Active ●' : 'Optional'}
                          </span>
                        </button>
                      </>
                    )}
                    {isIndependentAthleteView && (
                      <button
                        type="button"
                        role="menuitem"
                        data-testid="account-menu-data-sources"
                        onClick={() => {
                          onOpenDataSources();
                          setIsAccountMenuOpen(false);
                        }}
                        className="w-full min-h-[44px] sm:min-h-[38px] flex items-center justify-between px-2.5 py-2 rounded-xl hover:bg-ap-inset dark:hover:bg-white/5 text-ap-ink dark:text-ap-chalk transition-colors cursor-pointer"
                      >
                        <span className="flex items-center gap-2 font-medium">
                          <Database className="w-4 h-4 text-[#1E4D36] dark:text-[#86efac]" />
                          <span>Data Sources (Strava, Garmin &amp; Intervals)</span>
                        </span>
                        <span className="font-mono text-2xs text-[#1E4D36] dark:text-[#86efac]">
                          {anySourceConnected ? 'Active ●' : 'Connect'}
                        </span>
                      </button>
                    )}

                    {isIndependentAthleteView && (
                      <button
                        type="button"
                        role="menuitem"
                        data-testid="account-menu-profile-zones"
                        onClick={() => {
                          onOpenProfileModal();
                          setIsAccountMenuOpen(false);
                        }}
                        className="w-full min-h-[44px] sm:min-h-[38px] flex items-center justify-between px-2.5 py-2 rounded-xl hover:bg-ap-inset dark:hover:bg-white/5 text-ap-ink dark:text-ap-chalk transition-colors cursor-pointer"
                      >
                        <span className="flex items-center gap-2 font-medium">
                          <Sliders className="w-4 h-4 ap-text-brand" />
                          <span>Profile, Gear Locker &amp; Settings</span>
                        </span>
                        <span className="font-mono text-2xs font-bold ap-text-brand bg-[var(--ap-school-accent-tint)] px-2 py-0.5 rounded-md">
                          {effectiveAthleteProfile.primarySport === 'Running'
                            ? formatPace(
                                Math.max(
                                  150,
                                  Math.round(effectiveAthleteProfile.thresholdPaceSecsPerKm || 250)
                                ),
                                distanceUnit
                              )
                            : `${effectiveAthleteProfile.ftp}W`}
                        </span>
                      </button>
                    )}

                    {onToggleAthleteViewMode && !isCoachRoleView && !isParentView && (
                      <button
                        type="button"
                        role="menuitem"
                        data-testid="toggle-athlete-view-mode-btn"
                        onClick={() => {
                          onToggleAthleteViewMode();
                          setIsAccountMenuOpen(false);
                        }}
                        className="w-full min-h-[44px] sm:min-h-[38px] flex items-center justify-between px-2.5 py-2 rounded-xl hover:bg-ap-inset dark:hover:bg-white/5 text-ap-ink dark:text-ap-chalk transition-colors cursor-pointer"
                      >
                        <span className="flex items-center gap-2 font-medium">
                          <TrendingUp className="w-4 h-4 ap-text-brand" />
                          <span>
                            {isSchoolAthleteMode
                              ? 'Switch to Performance Analytics'
                              : 'Switch to Simple Team View'}
                          </span>
                        </span>
                        <span className="font-mono text-2xs font-bold ap-text-brand">
                          {isSchoolAthleteMode ? 'Pro' : 'Team'}
                        </span>
                      </button>
                    )}

                    {onSelectCoachSubTab &&
                      (isCoachRoleView ||
                        (isIndependentAthleteView && (isSampleDemoMode || hasStaffTeam))) && (
                      <button
                        type="button"
                        role="menuitem"
                        data-testid="account-menu-coach-setup"
                        onClick={() => {
                          setActiveTab('coach');
                          onSelectCoachSubTab('DESK');
                          setIsAccountMenuOpen(false);
                        }}
                        className="w-full min-h-[44px] sm:min-h-[38px] flex items-center justify-between px-2.5 py-2 rounded-xl hover:bg-ap-inset dark:hover:bg-white/5 text-ap-ink dark:text-ap-chalk transition-colors cursor-pointer"
                      >
                        <span className="flex items-center gap-2 font-medium">
                          <ClipboardText className="w-4 h-4 ap-text-brand" />
                          <span>{isCoachRoleView ? 'Coach Desk & Team Setup' : 'Coach & Team Setup'}</span>
                        </span>
                        <span className="font-mono text-2xs text-ap-muted dark:text-ap-muted-dark">
                          {myTeams.length > 0
                            ? `${myTeams.length} team${myTeams.length === 1 ? '' : 's'}`
                            : 'Open'}
                        </span>
                      </button>
                    )}

                    {myTeams.length > 0 && activeTab !== 'coach' && (
                      <div className="min-h-[44px] sm:min-h-[36px] flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl ap-card-inset">
                        <span className="font-medium text-ap-ink dark:text-ap-chalk shrink-0">
                          Workspace
                        </span>
                        <select
                          value={activeTeamId || ''}
                          onChange={(e) => {
                            onSelectActiveTeam(e.target.value ? e.target.value : null);
                            setIsAccountMenuOpen(false);
                          }}
                          aria-label="Switch Active Team Workspace (Account Menu)"
                          data-testid="account-menu-workspace-select"
                          className="bg-transparent text-2xs font-mono font-bold text-ap-ink dark:text-ap-chalk cursor-pointer max-w-[140px] truncate rounded"
                        >
                          {myTeams.map((t) => (
                            <option
                              key={t.brand.teamId}
                              value={t.brand.teamId}
                              className="bg-white dark:bg-ap-carbon text-ap-ink dark:text-ap-chalk"
                            >
                              {t.brand.shortName || t.brand.name}
                            </option>
                          ))}
                          <option
                            value=""
                            className="bg-white dark:bg-ap-carbon text-ap-ink dark:text-ap-chalk"
                          >
                            Personal Mode
                          </option>
                        </select>
                      </div>
                    )}

                    <button
                      type="button"
                      role="menuitem"
                      data-testid="open-roster-modal"
                      onClick={() => {
                        onOpenRosterModalWithTab('CONNECT_INVITE');
                        setIsAccountMenuOpen(false);
                      }}
                      className="w-full min-h-[44px] sm:min-h-[38px] flex items-center justify-between px-2.5 py-2 rounded-xl hover:bg-ap-inset dark:hover:bg-white/5 text-ap-ink dark:text-ap-chalk transition-colors cursor-pointer"
                    >
                      <span className="flex items-center gap-2 font-medium">
                        <Users className="w-4 h-4 ap-text-brand" />
                        <span>
                          {isCoachRoleView
                            ? 'Team Connections & Privacy'
                            : isSchoolAthleteView
                              ? 'My Team & Privacy'
                              : 'Account, Teams & Privacy'}
                        </span>
                      </span>
                      <span className="font-mono text-2xs text-ap-muted dark:text-ap-muted-dark">
                        {myTeams.length > 0
                          ? `${myTeams.length} team${myTeams.length === 1 ? '' : 's'}`
                          : 'Privacy'}
                      </span>
                    </button>

                    {!isSchoolAthleteView && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          onOpenGuide();
                          setIsAccountMenuOpen(false);
                        }}
                        className="w-full min-h-[44px] sm:min-h-[38px] flex items-center justify-between px-2.5 py-2 rounded-xl hover:bg-ap-inset dark:hover:bg-white/5 text-ap-ink dark:text-ap-chalk transition-colors cursor-pointer"
                      >
                        <span className="flex items-center gap-2 font-medium">
                          <HelpCircle className="w-4 h-4 ap-ink-amber" />
                          <span>
                            {isCoachRoleView ? 'Coach Guide' : 'User Guide & Metrics Glossary'}
                          </span>
                        </span>
                        <span className="font-mono text-2xs text-ap-muted dark:text-ap-muted-dark">
                          Help
                        </span>
                      </button>
                    )}
                  </div>

                  {/* Section 2: Quick Display Preferences (Units, Modality, Theme) */}
                  <div className="space-y-2 pt-2 border-t border-ap-frame/15 dark:border-white/10">
                    <div className="px-2 text-2xs font-mono uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
                      Display Preferences
                    </div>

                    {/* Text Size (Trackside Readability) */}
                    <div className="flex items-center justify-between px-2">
                      <span className="text-ap-muted dark:text-ap-muted-dark font-medium">
                        Text Size
                      </span>
                      <div className="flex items-center gap-0.5 p-0.5 rounded-lg liquid-capsule-track text-2xs">
                        {(
                          [
                            { id: 'standard', label: 'Standard', tip: 'Default readable scale (100%)' },
                            { id: 'large', label: 'Large', tip: 'Enlarge all text by 12.5% for outdoor trackside scanning' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            role="menuitemradio"
                            aria-checked={textScale === opt.id}
                            title={opt.tip}
                            data-testid={`header-text-scale-${opt.id}`}
                            onClick={() => handleSelectTextScale(opt.id)}
                            className={`min-h-[44px] sm:min-h-[34px] px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                              textScale === opt.id
                                ? 'liquid-capsule-active text-ap-ink dark:text-ap-chalk'
                                : 'text-ap-muted dark:text-ap-muted-dark'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Modality Filter — Independent Performance Analytics only */}
                    {isIndependentAthleteView && (
                      <div className="flex items-center justify-between px-2">
                        <span className="text-ap-muted dark:text-ap-muted-dark font-medium">
                          Environment
                        </span>
                        <div className="flex items-center gap-0.5 p-0.5 rounded-lg liquid-capsule-track text-2xs">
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
                              role="menuitemradio"
                              aria-checked={envFilter === env.id}
                              onClick={() => setEnvFilter(env.id)}
                              className={`min-h-[44px] sm:min-h-[32px] px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                                envFilter === env.id
                                  ? 'liquid-capsule-active text-ap-ink dark:text-ap-chalk font-semibold'
                                  : 'text-ap-muted dark:text-ap-muted-dark'
                              }`}
                            >
                              {env.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Distance Units Row */}
                    <div className="flex items-center justify-between px-2">
                      <span className="text-ap-muted dark:text-ap-muted-dark font-medium">
                        Distance Units
                      </span>
                      <div className="flex items-center gap-0.5 p-0.5 rounded-lg liquid-capsule-track font-mono text-2xs">
                        {(['mi', 'km'] as const).map((u) => (
                          <button
                            key={u}
                            type="button"
                            role="menuitemradio"
                            aria-checked={distanceUnit === u}
                            onClick={() => {
                              setDistanceUnit(u);
                              try {
                                localStorage.setItem('thresh_distance_unit_user_set', '1');
                              } catch {
                                // ignore
                              }
                            }}
                            className={`min-h-[44px] sm:min-h-[32px] px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                              distanceUnit === u
                                ? 'liquid-capsule-active text-ap-ink dark:text-ap-chalk font-semibold'
                                : 'text-ap-muted dark:text-ap-muted-dark'
                            }`}
                          >
                            {u}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Unified Light / Dark / Auto Appearance Control */}
                    {onSelectDaytimePalette && onSelectSundownPolicy && (
                      <div className="px-2 pt-1.5 space-y-2 border-t border-ap-frame/15 dark:border-white/10">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className="text-ap-muted dark:text-ap-muted-dark font-medium"
                            title={`Auto switches to Midnight Slate around local sunset (~${sunsetLabel12h})`}
                          >
                            Appearance
                          </span>
                          <div className="flex items-center gap-0.5 p-0.5 rounded-lg liquid-capsule-track text-2xs">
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
                                role="menuitemradio"
                                aria-checked={sundownPolicy === opt.id}
                                onClick={() => onSelectSundownPolicy(opt.id)}
                                className={`min-h-[44px] sm:min-h-[32px] px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                                  sundownPolicy === opt.id
                                    ? 'liquid-capsule-active text-ap-ink dark:text-ap-chalk font-semibold'
                                    : 'text-ap-muted dark:text-ap-muted-dark'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {sundownPolicy !== 'ALWAYS_MIDNIGHT_SLATE' && (
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-ap-muted dark:text-ap-muted-dark font-medium">
                              Daytime Tint
                            </span>
                            <div className="flex items-center gap-0.5 p-0.5 rounded-lg liquid-capsule-track text-2xs">
                              {(
                                [
                                  { id: 'DAYLIGHT', label: 'Daylight' },
                                  { id: 'TRACK_PINE', label: 'Track Pine' },
                                ] as const
                              ).map((opt) => (
                                <button
                                  key={opt.id}
                                  type="button"
                                  role="menuitemradio"
                                  aria-checked={daytimePalette === opt.id}
                                  onClick={() => onSelectDaytimePalette(opt.id)}
                                  className={`min-h-[44px] sm:min-h-[32px] px-2 py-1 rounded-md transition-all cursor-pointer ${
                                    daytimePalette === opt.id
                                      ? 'liquid-capsule-active text-ap-ink dark:text-ap-chalk font-semibold'
                                      : 'text-ap-muted dark:text-ap-muted-dark'
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {onSelectSeasonalPreference && (
                          <div
                            data-testid="appearance-seasonal-scheme"
                            className="pt-1.5 space-y-1.5 border-t border-ap-frame/10 dark:border-white/10"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className="text-ap-muted dark:text-ap-muted-dark font-medium"
                                title="Seasonal accent color scheme for unbranded & personal workspaces"
                              >
                                {isTeamColorActive ? 'Personal Color Scheme' : 'Color Scheme'}
                              </span>
                              <button
                                type="button"
                                role="menuitemradio"
                                aria-checked={seasonalPreference === 'auto'}
                                data-testid="seasonal-scheme-auto"
                                onClick={() => onSelectSeasonalPreference('auto')}
                                className={`min-h-[44px] sm:min-h-[30px] px-2.5 py-1 rounded-md text-2xs transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                                  seasonalPreference === 'auto'
                                    ? 'liquid-capsule-active text-ap-ink dark:text-ap-chalk font-semibold'
                                    : 'liquid-capsule-track text-ap-muted dark:text-ap-muted-dark'
                                }`}
                              >
                                <span
                                  aria-hidden="true"
                                  className="w-2 h-2 rounded-full shrink-0 border border-black/15 dark:border-white/25"
                                  style={{
                                    backgroundColor: isDark
                                      ? SEASONAL_PALETTES[autoSeasonEdition].swatchDarkHex
                                      : SEASONAL_PALETTES[autoSeasonEdition].swatchHex,
                                  }}
                                />
                                <span>
                                  Auto · {SEASONAL_PALETTES[autoSeasonEdition].shortLabel}
                                </span>
                              </button>
                            </div>
                            <div
                              role="group"
                              aria-label="Seasonal color schemes"
                              className={`grid grid-cols-4 gap-0.5 p-0.5 rounded-lg liquid-capsule-track text-2xs transition-opacity ${
                                isTeamColorActive ? 'opacity-70' : ''
                              }`}
                            >
                              {SEASONAL_PALETTE_LIST.map((ed) => {
                                const isExplicit = seasonalPreference === ed.id;
                                const isAutoActive =
                                  seasonalPreference === 'auto' && activeSeasonEdition === ed.id;
                                return (
                                  <button
                                    key={ed.id}
                                    type="button"
                                    role="menuitemradio"
                                    aria-checked={isExplicit}
                                    data-testid={`seasonal-scheme-${ed.id}`}
                                    title={`${ed.label} (${ed.seasonWindow})`}
                                    onClick={() => onSelectSeasonalPreference(ed.id)}
                                    className={`min-h-[44px] sm:min-h-[32px] px-1 py-1 rounded-md transition-all cursor-pointer inline-flex items-center justify-center gap-1 whitespace-nowrap ${
                                      isExplicit
                                        ? 'liquid-capsule-active text-ap-ink dark:text-ap-chalk font-semibold'
                                        : isAutoActive
                                          ? 'text-ap-ink dark:text-ap-chalk font-semibold underline decoration-2 underline-offset-4'
                                          : 'text-ap-muted dark:text-ap-muted-dark'
                                    }`}
                                  >
                                    <span
                                      aria-hidden="true"
                                      className="w-2 h-2 rounded-full shrink-0 border border-black/15 dark:border-white/25"
                                      style={{
                                        backgroundColor: isDark ? ed.swatchDarkHex : ed.swatchHex,
                                      }}
                                    />
                                    <span>{ed.shortLabel}</span>
                                  </button>
                                );
                              })}
                            </div>
                            {isTeamColorActive && (
                              <p
                                data-testid="seasonal-scheme-team-override-note"
                                className="flex items-center gap-1.5 text-[11px] leading-snug text-ap-muted dark:text-ap-muted-dark"
                              >
                                <span
                                  aria-hidden="true"
                                  className="w-2 h-2 rounded-full shrink-0 border border-black/15 dark:border-white/25"
                                  style={{ backgroundColor: activeTeam!.brand.primaryHex }}
                                />
                                <span>
                                  School color active in team view; seasonal colors apply in
                                  Personal mode.
                                </span>
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="px-2 pt-0.5">
                      <PWAInstallButton variant="compact" />
                    </div>
                  </div>

                  {/* Section 3: Session & Logout Controls */}
                  <div className="pt-2 border-t border-ap-frame/15 dark:border-white/10 space-y-1">
                    {onReplayQuickTour && (
                      <button
                        type="button"
                        role="menuitem"
                        data-testid="replay-quick-tour-btn"
                        onClick={() => {
                          setIsAccountMenuOpen(false);
                          onReplayQuickTour();
                        }}
                        className="w-full min-h-[44px] sm:min-h-[36px] flex items-center justify-between px-2.5 py-1.5 rounded-xl hover:bg-ap-inset dark:hover:bg-ap-turf text-ap-ink dark:text-ap-chalk font-semibold text-xs transition-colors cursor-pointer"
                      >
                        <span>Replay Quick Tour</span>
                        <span className="font-mono text-2xs text-ap-muted dark:text-ap-muted-dark">
                          Tips
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      aria-label="Back to Welcome / Sign Out"
                      onClick={onLogoutSession}
                      className="w-full min-h-[44px] sm:min-h-[38px] flex items-center justify-between px-2.5 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-700 dark:text-rose-300 font-semibold transition-colors cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <LogOut className="w-4 h-4" weight="bold" />
                        <span>Sign Out</span>
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={onLogoutAndClearData}
                      className="w-full min-h-[44px] sm:min-h-[34px] flex items-center justify-between px-2.5 py-1.5 rounded-xl hover:bg-rose-500/10 text-rose-700 dark:text-rose-300 text-2xs transition-colors cursor-pointer"
                    >
                      <span>Disconnect All Credentials &amp; Reset</span>
                      <span className="font-mono text-2xs">Reset</span>
                    </button>
                  </div>
                  </div>
                </div>
                );
                if (isMobileViewport && typeof document !== 'undefined') {
                  return createPortal(
                    <>
                      <div
                        aria-hidden="true"
                        onClick={() => setIsAccountMenuOpen(false)}
                        className="fixed inset-0 bg-black/35 z-[55]"
                      />
                      {accountMenuContent}
                    </>,
                    document.body
                  );
                }
                return accountMenuContent;
              })()}
            </div>
          </div>
        </div>

        {/* Mobile (< md) Context Strip: shown ONLY during live timing, multi-team, viewing another athlete, or non-demo coach roster switching (reclaims ~56px above the fold for solo/demo athletes!) */}
        {activeTab !== 'stopwatch' &&
          !(activeTab === 'coach' && coachSubTab === 'STOPWATCH') &&
          (hasActiveStopwatchPill ||
            (activeTab !== 'coach' &&
              ((myTeams.length > 1 && !isSampleDemoMode && !isSchoolAthleteMode && !isParentMode) ||
                (showMobileAthleteSwitcher && !isSampleDemoMode && !isSchoolAthleteMode && !isParentMode) ||
                activeViewedAthleteId !== 'SELF'))) && (
          <div className="md:hidden mt-2 pt-2 border-t border-ap-frame/15 dark:border-white/10 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {hasActiveStopwatchPill && (
              <div className="inline-flex shrink-0">
                <TracksideLiveHeaderPill
                  onOpenTracksidePad={() => {
                    if (activeTab === 'coach' && onSelectCoachSubTab) {
                      onSelectCoachSubTab('STOPWATCH');
                    } else {
                      setActiveTab('stopwatch');
                    }
                  }}
                  showIdleLauncher={false}
                />
              </div>
            )}
            {myTeams.length > 1 && activeTab !== 'coach' && (
              <div className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl liquid-capsule-track px-2.5 shrink-0">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{
                    backgroundColor:
                      activeTeam?.brand.primaryHex ||
                      (isDark ? 'var(--ap-school-accent-dark)' : 'var(--ap-school-accent)'),
                  }}
                />
                <select
                  value={activeTeamId || ''}
                  onChange={(e) =>
                    onSelectActiveTeam(e.target.value ? e.target.value : null)
                  }
                  aria-label="Switch Active Team Workspace (Mobile)"
                  className="min-h-[44px] sm:min-h-[34px] bg-transparent text-xs font-mono font-bold text-ap-ink dark:text-ap-chalk max-w-[110px] truncate rounded cursor-pointer"
                >
                  {myTeams.map((t) => (
                    <option
                      key={t.brand.teamId}
                      value={t.brand.teamId}
                      className="bg-white dark:bg-ap-carbon text-ap-ink dark:text-ap-chalk"
                    >
                      {t.brand.shortName || t.brand.name}
                    </option>
                  ))}
                  <option
                    value=""
                    className="bg-white dark:bg-ap-carbon text-ap-ink dark:text-ap-chalk"
                  >
                    Personal Mode
                  </option>
                </select>
              </div>
            )}

            {showMobileAthleteSwitcher && !isSchoolAthleteMode && !isParentMode && (
              <div className="min-h-[44px] inline-flex items-center gap-1 rounded-xl liquid-capsule-track px-2.5 shrink-0">
                <Users className="w-3.5 h-3.5 ap-text-brand shrink-0" weight="duotone" />
                <select
                  value={activeViewedAthleteId}
                  onChange={(e) => {
                    setActiveViewedAthleteId(e.target.value);
                    setSelectedActivity(null);
                  }}
                  aria-label="Switch Active Athlete Profile (Mobile)"
                  className="min-h-[44px] sm:min-h-[34px] bg-transparent text-xs font-mono font-semibold text-ap-ink dark:text-ap-chalk max-w-[125px] truncate rounded cursor-pointer"
                >
                  <option value="SELF" className="bg-white dark:bg-ap-carbon text-ap-ink dark:text-ap-chalk">
                    {primaryAthleteDisplayName} (You)
                  </option>
                  {combinedRoster
                    .filter((a) => a.status === 'CONNECTED')
                    .map((a) => (
                      <option key={a.id} value={a.id} className="bg-white dark:bg-ap-carbon text-ap-ink dark:text-ap-chalk">
                        {a.name}
                      </option>
                    ))}
                </select>
              </div>
            )}
          </div>
        )}
      </div>
    </header>
  );
};
