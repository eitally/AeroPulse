import React, { useState, useEffect, useRef } from 'react';
import { AeroPulseLogo } from './AeroPulseLogo';
import { MobileBottomSheet } from './MobileBottomSheet';
import { openPageFieldGuide } from './ui/OnboardingTooltipTour';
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
import type {
  SeasonEditionId,
  SeasonalColorSchemePreference,
} from '../utils/seasonalThemeEngine';
import { TracksideLiveHeaderPill } from './TracksideLiveHeaderPill';
import type { RosterTab } from './AthleteRosterModal';
import {
  Activity,
  Award,
  HeartPulse,
  Calendar,
  Target,
  RefreshCw,
  Users,
  Sun,
  Moon,
  ChevronDown,
  ChevronLeft,
  ClipboardText,
  Compass,
  Sliders,
  Timer,
  TrendingUp,
  Trophy,
  HelpCircle,
  LogOut,
  MessageSquare,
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
  hasPersonalAthleteTelemetry?: boolean;
}): boolean {
  if (params.isSampleDemoMode) return true;
  const hasStaffTeam = params.myTeams.some((t) => STAFF_TEAM_ROLES.has(t.myRole));
  const isCoachStaff =
    params.myTeams.length > 0 ? hasStaffTeam : params.hasCoachOnboardingRole;
  if (!isCoachStaff) return false;
  // Never strand a coach/staff member who landed on an athlete tab
  if (params.activeTab !== 'coach') return true;
  const hasDualTeamRole = params.myTeams.some((t) => t.myRole === 'ATHLETE');
  if (params.hasPersonalAthleteTelemetry === undefined) {
    return true;
  }
  return Boolean(params.hasPersonalAthleteTelemetry || hasDualTeamRole);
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
  hasPersonalAthleteTelemetry?: boolean;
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
  hasPersonalAthleteTelemetry,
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
  const [mobileHelpExpanded, setMobileHelpExpanded] = useState(false);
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
      if (typeof window === 'undefined') return false;
      const savedRole =
        localStorage.getItem('thresh_onboarding_role') ||
        sessionStorage.getItem('thresh_onboarding_role');
      return savedRole === 'COACH';
    } catch {
      return false;
    }
  })();
  const hasStaffTeam = myTeams.some((t) => STAFF_TEAM_ROLES.has(t.myRole));
  void hasStaffTeam;
  const lastNonSettingsTabRef = useRef<ActiveTab>(activeTab === 'settings' ? 'fitness' : activeTab);
  useEffect(() => {
    if (activeTab !== 'settings') {
      lastNonSettingsTabRef.current = activeTab;
    }
  }, [activeTab]);
  const isCoachRoleView =
    activeTab === 'coach' || (activeTab === 'settings' && lastNonSettingsTabRef.current === 'coach');
  const isParentView = !isCoachRoleView && isParentMode;
  const isSchoolAthleteView = !isCoachRoleView && !isParentView && isSchoolAthleteMode;
  const isIndependentAthleteView = !isCoachRoleView && !isParentView && !isSchoolAthleteMode;
  const resolvedPersonalAthleteTelemetry =
    hasPersonalAthleteTelemetry !== undefined
      ? hasPersonalAthleteTelemetry
      : Boolean(anySourceConnected || effectiveActivities.length > 0);
  const showCoachSwitchInHeader = shouldShowCoachWorkspaceSwitch({
    activeTab,
    myTeams,
    isSampleDemoMode,
    hasCoachOnboardingRole,
    hasPersonalAthleteTelemetry: resolvedPersonalAthleteTelemetry,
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

  useEffect(() => {
    if (!isAccountMenuOpen || isMobileViewport) return;
    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!accountMenuRef.current?.contains(target)) {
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
      const container = accountMenuRef.current;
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
  }, [isAccountMenuOpen, isMobileViewport, accountMenuRef, accountTriggerRef, setIsAccountMenuOpen]);

  const activeFilterSummary = [
    envFilter === 'INDOOR' ? 'Indoor' : envFilter === 'OUTDOOR' ? 'Outdoor' : null,
    selectedSport !== 'ALL' ? selectedSport : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <header className="sticky top-0 z-40 w-full liquid-glass-header ap-header-safe">
      <div className={`ap-container ${fluidWorkbench ? 'ap-container-workbench px-3 md:px-5 py-1 md:py-1.5' : 'px-3 md:px-5 py-1 md:py-2'}`}>
        <div className="flex flex-nowrap items-center justify-between gap-2 min-w-0 min-h-[46px] md:min-h-0">
          {/* 1. Brand Wordmark — Ultra-clean left anchor (<768px 2-control bar + desktop badges) */}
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
              className="min-h-[44px] md:min-h-[36px] inline-flex items-center whitespace-nowrap shrink-0"
            >
              {activeTeam?.brand ? (
                <span className="inline-flex items-center gap-2 whitespace-nowrap min-w-0">
                  <AeroPulseLogo size="sm" mode="mark-only" teamBrand={activeTeam.brand} />
                  <span
                    data-testid="header-school-name"
                    className="text-sm font-extrabold tracking-tight text-ap-ink dark:text-ap-chalk whitespace-nowrap max-w-[180px] md:max-w-none truncate"
                  >
                    {activeTeam.brand.shortName || activeTeam.brand.name}
                  </span>
                </span>
              ) : (
                <>
                  <span className="inline-flex min-[360px]:hidden">
                    <AeroPulseLogo size="sm" mode="mark-only" teamBrand={null} />
                  </span>
                  <span className="hidden min-[360px]:inline-flex">
                    <AeroPulseLogo size="sm" mode="horizontal" teamBrand={null} />
                  </span>
                </>
              )}
            </a>

            {isIndependentAthleteView && !activeTeam && (
              <span
                data-testid="workspace-surface-badge"
                className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--mr-wb-inset)] text-ap-muted dark:text-ap-muted-dark font-sans text-xs font-medium whitespace-nowrap shrink-0"
                title="Individual Athlete Analytics Workspace"
              >
                <span
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{ backgroundColor: 'var(--ap-school-accent, #B83A24)' }}
                  aria-hidden="true"
                />
                <span>Personal</span>
              </span>
            )}

            {myTeams.length > 1 && Boolean(activeTeam) && activeTab !== 'coach' && (
              <div className="hidden xl:inline-flex items-center gap-1 rounded-full liquid-capsule-track px-2.5 py-1 shrink-0">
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
                  className="bg-transparent text-2xs font-mono font-bold text-ap-ink dark:text-ap-chalk cursor-pointer max-w-[148px] truncate rounded-full"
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
                className="hidden md:inline-flex min-h-[34px] items-center gap-1.5 px-3 py-1 rounded-full ap-status-caution text-2xs font-mono font-semibold transition-colors whitespace-nowrap cursor-pointer"
                title="Active viewport filter - click to reset to All Sports & Environments"
              >
                <span className="max-w-[120px] truncate">{activeFilterSummary}</span>
                <span aria-hidden="true">×</span>
              </button>
            )}
          </div>

          {/* 2. Center: Primary Workspace Nav (Coach 4 tabs: Home|Practice|Meets|Team · School Athlete: Home|Training|Meets|Calendar · Independent: Today|Activities|Calendar|Progress|Plans) */}
          <nav
            aria-label="Primary workspaces"
            className="hidden md:flex items-center justify-center gap-0.5 lg:gap-1.5 px-0.5 py-1 min-w-0 shrink"
          >
            {isCoachRoleView && onSelectCoachSubTab ? (
              (
                [
                  { id: 'CLIPBOARD', label: 'Home', icon: ClipboardText, match: ['CLIPBOARD'] },
                  { id: 'WORKOUTS', label: 'Practice', icon: Target, match: ['WORKOUTS', 'TRAINING_PLAN', 'STOPWATCH'] },
                  { id: 'TEAM_PLAN', label: 'Meets', icon: Trophy, match: ['TEAM_PLAN'] },
                  { id: 'ROSTER', label: 'Team', icon: Users, match: ['ROSTER'] },
                ] as const
              ).map((item) => {
                const NavIcon = item.icon;
                const isActive =
                  activeTab === 'coach' && (item.match as readonly string[]).includes(coachSubTab);
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-testid={`coach-subtab-${item.id.toLowerCase()}`}
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => {
                      if (activeTab !== 'coach') setActiveTab('coach');
                      onSelectCoachSubTab(item.id);
                    }}
                    className={`min-h-[40px] inline-flex items-center px-2 lg:px-3 py-1 text-xs lg:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ap-track-tab ${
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
                    className={`min-h-[40px] inline-flex items-center px-2.5 lg:px-3 py-1 text-xs lg:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ap-track-tab ${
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
                    className={`min-h-[40px] inline-flex items-center px-2 lg:px-3 py-1 text-xs lg:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ap-track-tab ${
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
                    id: 'activities',
                    label: 'Activities',
                    icon: Activity,
                    href: '#activities',
                    match: ['activities'],
                  },
                  {
                    id: 'calendar',
                    label: 'Calendar',
                    icon: Calendar,
                    href: '#calendar',
                    match: ['calendar', 'stopwatch'],
                  },
                  {
                    id: 'trends',
                    label: 'Progress',
                    icon: TrendingUp,
                    href: '#progress',
                    match: ['trends', 'curves', 'charts'],
                  },
                  {
                    id: 'totals',
                    label: 'Plans',
                    icon: Target,
                    href: '#plan-builder',
                    match: ['totals'],
                  },
                  {
                    id: 'explorer',
                    label: 'Explorer',
                    icon: Compass,
                    href: '#explorer',
                    match: ['explorer'],
                  },
                  {
                    id: 'badges',
                    label: 'Badges',
                    icon: Award,
                    href: '#badges',
                    match: ['badges'],
                  },
                  {
                    id: 'pods',
                    label: 'Pods',
                    icon: Users,
                    href: '#pods',
                    match: ['pods'],
                  },
                ] as const
              ).map((item) => {
                const NavIcon = item.icon;
                const isActive = (item.match as readonly string[]).includes(activeTab);
                const latestActIso = effectiveActivities[0]?.startDateLocal?.slice(0, 10) || '';
                let showDot = false;
                if (typeof window !== 'undefined' && !isActive) {
                  try {
                    if (item.id === 'explorer' && latestActIso) {
                      showDot = latestActIso > (window.localStorage.getItem('thresh_nav_seen_explorer_iso') || '');
                    } else if (item.id === 'badges' && effectiveActivities.length > 0) {
                      const seenCount = Number(window.localStorage.getItem('thresh_nav_seen_badges_act_count') || '0');
                      showDot = effectiveActivities.length > seenCount;
                    } else if (item.id === 'pods' && isSampleDemoMode) {
                      showDot = !window.localStorage.getItem('thresh_nav_seen_pods_iso');
                    }
                  } catch {
                    showDot = false;
                  }
                }
                return (
                  <a
                    key={item.id}
                    href={item.href}
                    data-testid={`nav-${item.id}`}
                    aria-current={isActive ? 'page' : undefined}
                    onClick={(e) => {
                      e.preventDefault();
                      try {
                        if (item.id === 'explorer') {
                          window.localStorage.setItem('thresh_nav_seen_explorer_iso', latestActIso || new Date().toISOString().slice(0, 10));
                        } else if (item.id === 'badges') {
                          window.localStorage.setItem('thresh_nav_seen_badges_act_count', String(effectiveActivities.length));
                        } else if (item.id === 'pods') {
                          window.localStorage.setItem('thresh_nav_seen_pods_iso', new Date().toISOString().slice(0, 10));
                        }
                      } catch {
                        // ignore
                      }
                      setActiveTab(item.id);
                    }}
                    className={`min-h-[40px] inline-flex items-center px-1.5 lg:px-2 xl:px-2.5 py-1 text-xs lg:text-[13px] xl:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ap-track-tab ${
                      isActive ? 'ap-nav-volt-active' : 'ap-track-tab-idle'
                    }`}
                  >
                    <span className="ap-track-tab-inner relative">
                      <NavIcon
                        className="hidden xl:inline w-4 h-4 shrink-0"
                        weight={isActive ? 'fill' : 'duotone'}
                      />
                      <span>{item.label}</span>
                      {showDot && (
                        <span
                          data-testid={`nav-dot-${item.id}`}
                          aria-label="New activity"
                          className="w-1.5 h-1.5 rounded-full bg-[#B83A24] dark:bg-[#D8FF2A] shrink-0"
                        />
                      )}
                    </span>
                  </a>
                );
              })
            )}
          </nav>

          {/* Right: Single Avatar/Menu Pill on <768px; Full Utility Cluster on md+ */}
          <div className="flex items-center gap-1.5 shrink-0">
            {isSyncing && (
              <span
                data-testid="header-silent-sync-indicator"
                role="status"
                aria-label="Syncing latest workouts in background"
                title="Syncing latest workouts in background"
                className="hidden md:inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--mr-wb-inset)] text-xs font-medium text-ap-muted dark:text-ap-muted-dark whitespace-nowrap shrink-0"
              >
                <RefreshCw className="w-3 h-3 animate-spin ap-text-brand" />
                <span className="hidden xl:inline">Syncing</span>
              </span>
            )}
            <span
              data-testid="header-today-date"
              className="hidden xl:inline-flex items-center px-2 py-1 whitespace-nowrap shrink-0 font-mono text-xs text-ap-muted dark:text-ap-muted-dark tabular-nums"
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
              <div className="hidden xl:flex min-h-[36px] items-center gap-1 rounded-full liquid-capsule-track px-2.5 py-1 min-w-0">
                <Users className="w-3.5 h-3.5 ap-text-brand shrink-0" weight="duotone" />
                <select
                  value={activeViewedAthleteId}
                  onChange={(e) => {
                    setActiveViewedAthleteId(e.target.value);
                    setSelectedActivity(null);
                  }}
                  aria-label="Switch Active Athlete Profile"
                  className="bg-transparent text-2xs font-mono font-semibold text-ap-ink dark:text-ap-chalk cursor-pointer pr-0.5 max-w-[84px] 2xl:max-w-[130px] truncate rounded-full"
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

            {activeTeam && onOpenTeamMessages && !isParentMode && (
              <button
                type="button"
                data-testid="open-team-messages-btn"
                onClick={onOpenTeamMessages}
                aria-label="Open Team Messaging"
                title="Open Team Chat & Announcements"
                className="hidden md:inline-flex min-h-[36px] w-auto items-center justify-center gap-1.5 !px-3 !py-1 rounded-full ap-btn-secondary text-xs font-semibold whitespace-nowrap cursor-pointer shrink-0"
              >
                <MessageSquare className="w-3.5 h-3.5 ap-text-brand" />
                <span className="hidden xl:inline">Chat</span>
                {(activeTeam.teamMessages?.length || 0) > 0 && (
                  <span
                    data-testid="header-team-chat-count"
                    className="px-1.5 py-0.5 rounded-full text-2xs font-mono font-bold leading-none bg-[var(--ap-inset-bg)] text-ap-ink dark:text-ap-chalk"
                  >
                    {activeTeam.teamMessages!.length}
                  </span>
                )}
              </button>
            )}

            {/* Desktop 1-Click Theme Toggle (moved inside Account/More sheet on <768px) */}
            <button
              type="button"
              onClick={onToggleDark}
              className="hidden md:inline-flex min-h-[36px] w-[36px] !p-0 items-center justify-center rounded-full ap-btn-secondary text-ap-ink dark:text-ap-chalk transition-colors cursor-pointer"
              title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            >
              {isDark ? (
                <Sun className="w-3.5 h-3.5 text-[#FBBF24]" weight="fill" />
              ) : (
                <Moon className="w-3.5 h-3.5 text-ap-ink dark:text-ap-chalk" weight="fill" />
              )}
            </button>

            {/* Unified Account, Preferences & More Menu Trigger */}
            <div className="relative" ref={accountMenuRef}>
              <button
                ref={accountTriggerRef}
                type="button"
                data-testid="header-account-menu-trigger"
                onClick={() => setIsAccountMenuOpen((prev) => !prev)}
                aria-label={`Account and menu (${primaryAthleteDisplayName})`}
                className="min-h-[44px] md:!min-h-[36px] inline-flex items-center gap-1.5 !pl-1.5 !pr-2.5 !py-1 rounded-full ap-btn-secondary text-xs font-semibold text-ap-ink dark:text-ap-chalk transition-colors cursor-pointer"
                aria-expanded={isAccountMenuOpen}
                aria-haspopup={isMobileViewport ? 'dialog' : 'menu'}
                title="Account, Preferences, Plans/Desk, Guide & Sign Out"
              >
                {currentUser?.picture ? (
                  <img
                    src={currentUser.picture}
                    alt=""
                    className="w-7 h-7 md:w-6 md:h-6 rounded-full object-cover shrink-0"
                  />
                ) : (
                  <span className="w-7 h-7 md:w-6 md:h-6 rounded-full bg-[#121413] text-[#F6F3EC] font-mono text-2xs font-bold flex items-center justify-center shrink-0">
                    {primaryAthleteInitials}
                  </span>
                )}
                <span className="hidden 2xl:inline max-w-[90px] truncate">
                  {currentUser?.name || primaryAthleteDisplayName}
                </span>
                <span className="md:hidden sr-only">Menu</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-ap-muted dark:text-ap-muted-dark transition-transform ${
                    isAccountMenuOpen ? 'rotate-180 ap-text-brand' : ''
                  }`}
                />
              </button>

              {isAccountMenuOpen && !isMobileViewport && (
                <div
                  role="menu"
                  aria-label="Account menu"
                  className="absolute right-0 mt-2 w-64 flex flex-col overflow-hidden rounded-2xl mr-open-surface border border-black/[0.08] dark:border-white/15 shadow-xl z-50 text-xs"
                >
                  {/* Compact Identity Header */}
                  <div className="flex items-center justify-between gap-2 px-3.5 py-3 border-b border-black/[0.06] dark:border-white/[0.08]">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {currentUser?.picture ? (
                        <img
                          src={currentUser.picture}
                          alt=""
                          className="w-8 h-8 rounded-full object-cover shrink-0"
                        />
                      ) : (
                        <div className="w-8 h-8 rounded-full bg-[#121413] text-[#F6F3EC] font-mono text-2xs font-bold flex items-center justify-center shrink-0">
                          {primaryAthleteInitials}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="font-semibold text-ap-ink dark:text-ap-chalk truncate">
                          {currentUser?.name || primaryAthleteDisplayName}
                        </div>
                        {currentUser?.email && (
                          <div className="text-xs text-ap-muted dark:text-ap-muted-dark truncate">
                            {currentUser.email}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Minimalist Actions: Workspace Switch, Desk, Settings, Help & Sign Out */}
                  <div className="p-1.5 space-y-0.5">
                    {showCoachSwitchInHeader &&
                      (activeTab === 'coach' || (!isSchoolAthleteMode && !isParentMode)) && (
                        <button
                          type="button"
                          role="menuitem"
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
                            setIsAccountMenuOpen(false);
                          }}
                          className="w-full min-h-[36px] flex items-center justify-between px-3 py-2 rounded-full hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-ap-ink dark:text-ap-chalk transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-2.5 font-medium">
                            {activeTab === 'coach' ? (
                              <ChevronLeft className="w-4 h-4 ap-text-brand" />
                            ) : (
                              <Users className="w-4 h-4 ap-text-brand" />
                            )}
                            <span>{activeTab === 'coach' ? 'Switch to Athlete' : 'Switch to Coach'}</span>
                          </span>
                        </button>
                      )}

                    {isCoachRoleView && onSelectCoachSubTab && (
                      <button
                        type="button"
                        role="menuitem"
                        data-testid="coach-subtab-desk"
                        aria-current={activeTab === 'coach' && coachSubTab === 'DESK' ? 'page' : undefined}
                        onClick={() => {
                          if (activeTab !== 'coach') setActiveTab('coach');
                          onSelectCoachSubTab('DESK');
                          setIsAccountMenuOpen(false);
                        }}
                        className={`w-full min-h-[36px] flex items-center justify-between px-3 py-2 rounded-full hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-ap-ink dark:text-ap-chalk transition-colors cursor-pointer ${
                          activeTab === 'coach' && coachSubTab === 'DESK'
                            ? 'bg-black/[0.04] dark:bg-white/[0.08] font-semibold'
                            : ''
                        }`}
                      >
                        <span className="flex items-center gap-2.5 font-medium">
                          <Sliders className="w-4 h-4 ap-text-brand" />
                          <span>Coach Desk</span>
                        </span>
                        {activeTab === 'coach' && coachSubTab === 'DESK' && (
                          <span className="text-2xs font-mono ap-text-brand font-bold">Active</span>
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      role="menuitem"
                      data-testid={
                        isSchoolAthleteView
                          ? 'account-menu-school-profile'
                          : 'account-menu-profile-zones'
                      }
                      onClick={() => {
                        onOpenProfileModal();
                        setIsAccountMenuOpen(false);
                      }}
                      className="w-full min-h-[36px] flex items-center justify-between px-3 py-2 rounded-full hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-ap-ink dark:text-ap-chalk transition-colors cursor-pointer"
                    >
                      <span className="flex items-center gap-2.5 font-medium">
                        <Sliders className="w-4 h-4 ap-text-brand" />
                        <span>
                          {isSchoolAthleteView ? 'Settings, Profile & Parents' : 'Settings & Profile'}
                        </span>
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
                        className="w-full min-h-[36px] flex items-center justify-between px-3 py-2 rounded-full hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-ap-ink dark:text-ap-chalk transition-colors cursor-pointer"
                      >
                        <span className="flex items-center gap-2.5 font-medium">
                          <HelpCircle className="w-4 h-4 text-ap-muted dark:text-ap-muted-dark" />
                          <span>{isCoachRoleView ? 'Coach Guide' : 'Help & Guide'}</span>
                        </span>
                      </button>
                    )}

                    {onReplayQuickTour && (
                      <button
                        type="button"
                        role="menuitem"
                        data-testid="replay-quick-tour-btn"
                        onClick={() => {
                          setIsAccountMenuOpen(false);
                          onReplayQuickTour();
                        }}
                        className="w-full min-h-[36px] flex items-center justify-between px-3 py-2 rounded-full hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-ap-ink dark:text-ap-chalk transition-colors cursor-pointer"
                      >
                        <span className="pl-6.5 font-normal text-ap-muted dark:text-ap-muted-dark">
                          Replay Quick Tour
                        </span>
                      </button>
                    )}

                    <div className="my-1 border-t border-black/[0.06] dark:border-white/[0.08]" />

                    <button
                      type="button"
                      role="menuitem"
                      aria-label="Back to Welcome / Sign Out"
                      onClick={onLogoutSession}
                      className="w-full min-h-[36px] flex items-center gap-2.5 px-3 py-2 rounded-full text-rose-700 dark:text-rose-300 hover:bg-rose-500/10 font-medium transition-colors cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" weight="bold" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Mobile (< 768px) Account & More Sheet */}
              <MobileBottomSheet
                isOpen={isAccountMenuOpen && isMobileViewport}
                onClose={() => {
                  setMobileHelpExpanded(false);
                  setIsAccountMenuOpen(false);
                }}
                title={currentUser?.name || primaryAthleteDisplayName}
                subtitle={
                  currentUser?.email ||
                  (isCoachRoleView
                    ? activeTeam?.brand?.name || 'Coach Workspace'
                    : isParentView
                      ? 'Parent Hub'
                      : isSchoolAthleteView
                        ? activeTeam?.brand?.name || 'Team Athlete'
                        : 'Personal Training')
                }
                testId="mobile-account-sheet"
                closeAriaLabel="Close account menu"
                footer={
                  <button
                    type="button"
                    aria-label="Back to Welcome / Sign Out"
                    onClick={() => {
                      setIsAccountMenuOpen(false);
                      onLogoutSession();
                    }}
                    className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 rounded-full text-sm font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-500/10 transition-colors cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" weight="bold" />
                    <span>Sign Out</span>
                  </button>
                }
              >
                <div className="space-y-4 text-sm">
                  {/* Workspace & Secondary Navigation */}
                  <div className="mr-mobile-divider-list">
                    {showCoachSwitchInHeader &&
                      (activeTab === 'coach' || (!isSchoolAthleteMode && !isParentMode)) && (
                        <button
                          type="button"
                          data-testid="mobile-sheet-toggle-coach-workspace"
                          onClick={() => {
                            if (activeTab !== 'coach' && activeViewedAthleteId !== 'SELF') {
                              setActiveViewedAthleteId('SELF');
                              setSelectedActivity(null);
                            }
                            setActiveTab(activeTab === 'coach' ? 'fitness' : 'coach');
                            setIsAccountMenuOpen(false);
                          }}
                          className="mr-mobile-divider-row w-full text-left cursor-pointer"
                        >
                          <span className="flex items-center gap-3 font-semibold text-ap-ink dark:text-ap-chalk">
                            {activeTab === 'coach' ? (
                              <ChevronLeft className="w-4 h-4 ap-text-brand shrink-0" />
                            ) : (
                              <Users className="w-4 h-4 ap-text-brand shrink-0" />
                            )}
                            <span>
                              {activeTab === 'coach'
                                ? 'Switch to Athlete View'
                                : activeTeam
                                  ? `Coach Workspace (${activeTeam.brand.shortName || activeTeam.brand.name})`
                                  : 'Switch to Coach Workspace'}
                            </span>
                          </span>
                        </button>
                      )}

                    {isCoachRoleView && onSelectCoachSubTab ? (
                      <button
                        type="button"
                        data-testid="mobile-sheet-coach-desk"
                        onClick={() => {
                          if (activeTab !== 'coach') setActiveTab('coach');
                          onSelectCoachSubTab('DESK');
                          setIsAccountMenuOpen(false);
                        }}
                        className="mr-mobile-divider-row w-full text-left cursor-pointer"
                      >
                        <span className="flex items-center gap-3 font-medium text-ap-ink dark:text-ap-chalk">
                          <Sliders className="w-4 h-4 ap-text-brand shrink-0" />
                          <span>Coach Desk</span>
                        </span>
                        {activeTab === 'coach' && coachSubTab === 'DESK' && (
                          <span className="text-xs font-mono ap-text-brand font-bold">
                            Active
                          </span>
                        )}
                      </button>
                    ) : !isParentMode && !isSchoolAthleteMode ? (
                      <>
                        <button
                          type="button"
                          data-testid="mobile-sheet-nav-badges"
                          onClick={() => {
                            try {
                              window.localStorage.setItem(
                                'thresh_nav_seen_badges_act_count',
                                String(effectiveActivities.length)
                              );
                            } catch {
                              // ignore
                            }
                            setActiveTab('badges');
                            setIsAccountMenuOpen(false);
                          }}
                          className="mr-mobile-divider-row w-full text-left cursor-pointer"
                        >
                          <span className="flex items-center gap-3 font-medium text-ap-ink dark:text-ap-chalk">
                            <Award className="w-4 h-4 ap-text-brand shrink-0" />
                            <span>Badges</span>
                          </span>
                          {activeTab === 'badges' && (
                            <span className="text-xs font-mono ap-text-brand font-bold">
                              Active
                            </span>
                          )}
                        </button>
                        <button
                          type="button"
                          data-testid="mobile-sheet-nav-explorer"
                          onClick={() => {
                            setActiveTab('explorer');
                            setIsAccountMenuOpen(false);
                          }}
                          className="mr-mobile-divider-row w-full text-left cursor-pointer"
                        >
                          <span className="flex items-center gap-3 font-medium text-ap-ink dark:text-ap-chalk">
                            <Compass className="w-4 h-4 ap-text-brand shrink-0" />
                            <span>Street Explorer</span>
                          </span>
                          {activeTab === 'explorer' && (
                            <span className="text-xs font-mono ap-text-brand font-bold">
                              Active
                            </span>
                          )}
                        </button>
                        <button
                          type="button"
                          data-testid="mobile-sheet-athlete-plans"
                          onClick={() => {
                            setActiveTab('totals');
                            setIsAccountMenuOpen(false);
                          }}
                          className="mr-mobile-divider-row w-full text-left cursor-pointer"
                        >
                          <span className="flex items-center gap-3 font-medium text-ap-ink dark:text-ap-chalk">
                            <Target className="w-4 h-4 ap-text-brand shrink-0" />
                            <span>Training Plans</span>
                          </span>
                          {activeTab === 'totals' && (
                            <span className="text-xs font-mono ap-text-brand font-bold">
                              Active
                            </span>
                          )}
                        </button>
                      </>
                    ) : null}

                    {hasActiveStopwatchPill &&
                      activeTab !== 'stopwatch' &&
                      !(activeTab === 'coach' && coachSubTab === 'STOPWATCH') && (
                        <button
                          type="button"
                          data-testid="mobile-sheet-resume-stopwatch"
                          onClick={() => {
                            if (activeTab === 'coach' && onSelectCoachSubTab) {
                              onSelectCoachSubTab('STOPWATCH');
                            } else {
                              setActiveTab('stopwatch');
                            }
                            setIsAccountMenuOpen(false);
                          }}
                          className="mr-mobile-divider-row w-full text-left cursor-pointer"
                        >
                          <span className="flex items-center gap-3 font-medium text-ap-ink dark:text-ap-chalk">
                            <Timer className="w-4 h-4 ap-text-brand shrink-0" />
                            <span>Resume Live Stopwatch</span>
                          </span>
                          <span className="px-2 py-0.5 rounded-full ap-status-prime text-2xs font-mono font-bold">
                            Live
                          </span>
                        </button>
                      )}

                    {activeTeam && onOpenTeamMessages && !isParentMode && (
                      <button
                        type="button"
                        data-testid="mobile-sheet-team-messages"
                        onClick={() => {
                          setIsAccountMenuOpen(false);
                          onOpenTeamMessages();
                        }}
                        className="mr-mobile-divider-row w-full text-left cursor-pointer"
                      >
                        <span className="flex items-center gap-3 font-medium text-ap-ink dark:text-ap-chalk">
                          <MessageSquare className="w-4 h-4 ap-text-brand shrink-0" />
                          <span>Team Chat &amp; Announcements</span>
                        </span>
                        {(activeTeam.teamMessages?.length || 0) > 0 && (
                          <span className="px-2 py-0.5 rounded-full text-2xs font-mono font-bold tabular-nums bg-[var(--ap-inset-bg)] text-ap-ink dark:text-ap-chalk">
                            {activeTeam.teamMessages!.length}
                          </span>
                        )}
                      </button>
                    )}

                    {myTeams.length > 1 && activeTab !== 'coach' && (
                      <div className="mr-mobile-divider-row">
                        <span className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark shrink-0">
                          Team
                        </span>
                        <select
                          value={activeTeamId || ''}
                          onChange={(e) => {
                            onSelectActiveTeam(e.target.value ? e.target.value : null);
                            setIsAccountMenuOpen(false);
                          }}
                          aria-label="Switch Active Team Workspace (Mobile)"
                          className="mr-input min-h-[44px] px-3 text-xs font-mono font-semibold max-w-[200px] truncate cursor-pointer"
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
                      <div className="mr-mobile-divider-row">
                        <span className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark shrink-0">
                          Athlete
                        </span>
                        <select
                          value={activeViewedAthleteId}
                          onChange={(e) => {
                            setActiveViewedAthleteId(e.target.value);
                            setSelectedActivity(null);
                            setIsAccountMenuOpen(false);
                          }}
                          aria-label="Switch Active Athlete Profile (Mobile)"
                          className="mr-input min-h-[44px] px-3 text-xs font-mono font-semibold max-w-[200px] truncate cursor-pointer"
                        >
                          <option
                            value="SELF"
                            className="bg-white dark:bg-ap-carbon text-ap-ink dark:text-ap-chalk"
                          >
                            {primaryAthleteDisplayName} (You)
                          </option>
                          {combinedRoster
                            .filter((a) => a.status === 'CONNECTED')
                            .map((a) => (
                              <option
                                key={a.id}
                                value={a.id}
                                className="bg-white dark:bg-ap-carbon text-ap-ink dark:text-ap-chalk"
                              >
                                {a.name}
                              </option>
                            ))}
                        </select>
                      </div>
                    )}

                    {(envFilter !== 'COMBINED' || selectedSport !== 'ALL') && (
                      <button
                        type="button"
                        onClick={() => {
                          setEnvFilter('COMBINED');
                          setSelectedSport('ALL');
                          setIsAccountMenuOpen(false);
                        }}
                        className="mr-mobile-divider-row w-full text-left cursor-pointer"
                      >
                        <span className="text-xs font-medium text-ap-ink dark:text-ap-chalk">
                          Reset Filter ({activeFilterSummary})
                        </span>
                        <span className="text-xs font-mono ap-text-brand font-semibold">Clear</span>
                      </button>
                    )}
                  </div>

                  {/* Display: Theme & Text Size */}
                  <div className="mr-mobile-divider-list pt-1 border-t border-[var(--mr-wb-hairline)]">
                    <div className="mr-mobile-divider-row">
                      <span className="text-sm font-medium text-ap-ink dark:text-ap-chalk">
                        Theme
                      </span>
                      <div
                        className="mr-segmented-control"
                        role="group"
                        aria-label="Theme mode"
                      >
                        <button
                          type="button"
                          data-testid="mobile-sheet-theme-light"
                          aria-pressed={!isDark}
                          onClick={() => {
                            if (isDark) onToggleDark();
                          }}
                          className="mr-segmented-btn"
                        >
                          <Sun className="w-3.5 h-3.5" weight={!isDark ? 'fill' : 'regular'} />
                          <span>Light</span>
                        </button>
                        <button
                          type="button"
                          data-testid="mobile-sheet-theme-dark"
                          aria-pressed={isDark}
                          onClick={() => {
                            if (!isDark) onToggleDark();
                          }}
                          className="mr-segmented-btn"
                        >
                          <Moon className="w-3.5 h-3.5" weight={isDark ? 'fill' : 'regular'} />
                          <span>Dark</span>
                        </button>
                      </div>
                    </div>

                    <div className="mr-mobile-divider-row">
                      <span className="text-sm font-medium text-ap-ink dark:text-ap-chalk">
                        Text Size
                      </span>
                      <div
                        className="mr-segmented-control"
                        role="group"
                        aria-label="Text size"
                      >
                        <button
                          type="button"
                          data-testid="mobile-sheet-text-scale-standard"
                          aria-pressed={textScale === 'standard'}
                          onClick={() => handleSelectTextScale('standard')}
                          className="mr-segmented-btn"
                        >
                          Standard
                        </button>
                        <button
                          type="button"
                          data-testid="mobile-sheet-text-scale-large"
                          aria-pressed={textScale === 'large'}
                          onClick={() => handleSelectTextScale('large')}
                          className="mr-segmented-btn"
                        >
                          Large
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Account, Preferences & Help */}
                  <div className="mr-mobile-divider-list pt-1 border-t border-[var(--mr-wb-hairline)]">
                    <button
                      type="button"
                      data-testid={
                        isSchoolAthleteView
                          ? 'account-menu-school-profile'
                          : 'account-menu-profile-zones'
                      }
                      onClick={() => {
                        setIsAccountMenuOpen(false);
                        onOpenProfileModal();
                      }}
                      className="mr-mobile-divider-row w-full text-left cursor-pointer"
                    >
                      <span className="flex items-center gap-3 font-medium text-ap-ink dark:text-ap-chalk">
                        <Sliders className="w-4 h-4 ap-text-brand shrink-0" />
                        <span>
                          {isSchoolAthleteView
                            ? 'Settings, Profile & Parents'
                            : 'Settings & Preferences'}
                        </span>
                      </span>
                    </button>

                    <button
                      type="button"
                      data-testid="mobile-sheet-help-guides-toggle"
                      aria-expanded={mobileHelpExpanded}
                      onClick={() => setMobileHelpExpanded((prev) => !prev)}
                      className="mr-mobile-divider-row w-full text-left cursor-pointer"
                    >
                      <span className="flex items-center gap-3 font-medium text-ap-ink dark:text-ap-chalk">
                        <HelpCircle className="w-4 h-4 text-ap-muted dark:text-ap-muted-dark shrink-0" />
                        <span>Help &amp; Guides</span>
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 text-ap-muted dark:text-ap-muted-dark transition-transform ${
                          mobileHelpExpanded ? 'rotate-180 ap-text-brand' : ''
                        }`}
                      />
                    </button>

                    {mobileHelpExpanded && (
                      <div className="pl-7 space-y-0.5 pb-1">
                        <button
                          type="button"
                          data-testid="mobile-sheet-page-guide"
                          onClick={() => {
                            setMobileHelpExpanded(false);
                            setIsAccountMenuOpen(false);
                            openPageFieldGuide();
                          }}
                          className="min-h-[44px] w-full flex items-center justify-between px-3 rounded-full text-left text-sm text-ap-ink dark:text-ap-chalk hover:bg-black/[0.04] dark:hover:bg-white/[0.06] cursor-pointer"
                        >
                          <span>Page Guide</span>
                          <span className="text-xs font-mono text-ap-muted dark:text-ap-muted-dark">
                            ?
                          </span>
                        </button>

                        {!isSchoolAthleteView && (
                          <button
                            type="button"
                            data-testid="mobile-sheet-reference-guide"
                            onClick={() => {
                              setMobileHelpExpanded(false);
                              setIsAccountMenuOpen(false);
                              onOpenGuide();
                            }}
                            className="min-h-[44px] w-full flex items-center px-3 rounded-full text-left text-sm text-ap-ink dark:text-ap-chalk hover:bg-black/[0.04] dark:hover:bg-white/[0.06] cursor-pointer"
                          >
                            <span>{isCoachRoleView ? 'Coach Guide' : 'Training Guide'}</span>
                          </button>
                        )}

                        {onReplayQuickTour && (
                          <button
                            type="button"
                            data-testid="replay-quick-tour-btn"
                            onClick={() => {
                              setMobileHelpExpanded(false);
                              setIsAccountMenuOpen(false);
                              onReplayQuickTour();
                            }}
                            className="min-h-[44px] w-full flex items-center px-3 rounded-full text-left text-sm text-ap-muted dark:text-ap-muted-dark hover:bg-black/[0.04] dark:hover:bg-white/[0.06] cursor-pointer"
                          >
                            <span>Replay Quick Tour</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </MobileBottomSheet>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
};
