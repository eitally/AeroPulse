import React from 'react';
import type { ActiveTab, CoachWorkspaceSubTab } from '../types';
import {
  Activity,
  HeartPulse,
  Calendar,
  Target,
  ClipboardText,
  TrendingUp,
  Trophy,
  Users,
} from './icons/PhosphorIcons';

export interface MobileDockProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  lastProgressTab?: ActiveTab;
  coachSubTab?: CoachWorkspaceSubTab;
  onSelectCoachSubTab?: (subTab: CoachWorkspaceSubTab) => void;
  isParentMode?: boolean;
  isSchoolAthleteMode?: boolean;
}

export const MobileDock: React.FC<MobileDockProps> = ({
  activeTab,
  onSelectTab,
  coachSubTab = 'CLIPBOARD',
  onSelectCoachSubTab,
  isParentMode = false,
  isSchoolAthleteMode = false,
}) => {
  // Suppress bottom navigation during Stopwatch so a dedicated thumb-zone timing bar owns the bottom edge (RT-25)
  if (activeTab === 'stopwatch' || (activeTab === 'coach' && coachSubTab === 'STOPWATCH')) {
    return null;
  }

  if (activeTab === 'coach' && onSelectCoachSubTab) {
    const coachTabs: ReadonlyArray<{
      id: CoachWorkspaceSubTab;
      label: string;
      icon: typeof ClipboardText;
      match: CoachWorkspaceSubTab[];
    }> = [
      { id: 'CLIPBOARD', label: 'Home', icon: ClipboardText, match: ['CLIPBOARD'] },
      { id: 'WORKOUTS', label: 'Practice', icon: Target, match: ['WORKOUTS', 'TRAINING_PLAN', 'STOPWATCH'] },
      { id: 'TEAM_PLAN', label: 'Meets', icon: Trophy, match: ['TEAM_PLAN'] },
      { id: 'ROSTER', label: 'Team', icon: Users, match: ['ROSTER'] },
    ];

    return (
      <nav
        aria-label="Mobile primary workspaces"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 grid grid-cols-4 items-center min-h-[56px] px-1.5 ap-mobile-dock"
      >
        {coachTabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = tab.match.includes(coachSubTab);
          return (
            <button
              key={tab.id}
              type="button"
              data-testid={`mobile-dock-coach-${tab.id.toLowerCase()}`}
              aria-current={isActive ? 'page' : undefined}
              onClick={() => onSelectCoachSubTab(tab.id)}
              className={`min-h-[46px] mx-1 rounded-full flex flex-col items-center justify-center transition-colors active:opacity-70 cursor-pointer ${
                isActive
                  ? 'ap-nav-volt-active'
                  : 'text-ap-muted dark:text-ap-muted-dark'
              }`}
            >
              <Icon className="w-5 h-5 shrink-0" weight={isActive ? 'fill' : 'duotone'} />
              <span className="text-2xs tabular-nums tracking-tight mt-0.5 whitespace-nowrap">
                {tab.label}
              </span>
            </button>
          );
        })}
      </nav>
    );
  }

  if (isParentMode) {
    const parentTabs = [
      {
        id: 'fitness' as const,
        label: 'Family Hub',
        icon: Users,
        match: ['fitness', 'school_workouts', 'school_meets'],
      },
      {
        id: 'calendar' as const,
        label: 'Calendar',
        icon: Calendar,
        match: ['calendar'],
      },
    ] as const;

    return (
      <nav
        aria-label="Mobile primary workspaces"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 grid grid-cols-2 items-center min-h-[56px] px-2 ap-mobile-dock"
      >
        {parentTabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = (tab.match as readonly string[]).includes(activeTab);
          return (
            <button
              key={tab.id}
              type="button"
              data-testid={`mobile-dock-parent-${tab.id}`}
              aria-current={isActive ? 'page' : undefined}
              onClick={() => onSelectTab(tab.id)}
              className={`min-h-[46px] mx-1 rounded-full flex flex-col items-center justify-center transition-colors active:opacity-70 cursor-pointer ${
                isActive
                  ? 'ap-nav-volt-active'
                  : 'text-ap-muted dark:text-ap-muted-dark'
              }`}
            >
              <Icon className="w-5 h-5 shrink-0" weight={isActive ? 'fill' : 'duotone'} />
              <span className="text-2xs tabular-nums tracking-tight mt-0.5 whitespace-nowrap">
                {tab.label}
              </span>
            </button>
          );
        })}
      </nav>
    );
  }

  const tabs = isSchoolAthleteMode
    ? ([
        { id: 'fitness' as const, label: 'Home', icon: HeartPulse, match: ['fitness'] },
        { id: 'school_workouts' as const, label: 'Training', icon: Target, match: ['school_workouts', 'activities'] },
        { id: 'school_meets' as const, label: 'Meets', icon: Trophy, match: ['school_meets'] },
        { id: 'calendar' as const, label: 'Calendar', icon: Calendar, match: ['calendar'] },
      ] as const)
    : ([
        { id: 'fitness' as const, label: 'Today', icon: HeartPulse, match: ['fitness'] },
        { id: 'activities' as const, label: 'Runs', icon: Activity, match: ['activities'] },
        { id: 'calendar' as const, label: 'Calendar', icon: Calendar, match: ['calendar'] },
        { id: 'trends' as const, label: 'Progress', icon: TrendingUp, match: ['trends', 'curves', 'charts'] },
      ] as const);

  return (
    <nav
      aria-label="Mobile primary workspaces"
      className="md:hidden fixed bottom-0 inset-x-0 z-40 grid grid-cols-4 px-1.5 items-center min-h-[56px] ap-mobile-dock"
    >
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const isActive = (tab.match as readonly string[]).includes(activeTab);
        return (
          <button
            key={tab.id}
            type="button"
            data-testid={
              isSchoolAthleteMode
                ? `mobile-dock-school-${tab.id}`
                : `mobile-dock-athlete-${tab.id}`
            }
            aria-current={isActive ? 'page' : undefined}
            onClick={() => onSelectTab(tab.id)}
            className={`min-h-[46px] flex flex-col items-center justify-center rounded-full mx-1 transition-colors active:opacity-70 cursor-pointer ${
              isActive
                ? 'ap-nav-volt-active'
                : 'text-ap-muted dark:text-ap-muted-dark'
            }`}
          >
            <Icon className="w-5 h-5 shrink-0" weight={isActive ? 'fill' : 'duotone'} />
            <span className="text-2xs tabular-nums tracking-tight mt-0.5 whitespace-nowrap">
              {tab.label}
            </span>
          </button>
        );
      })}
    </nav>
  );
};

export interface MobileSamplePreviewStripProps {
  onConnect: () => void;
  onExit: () => void;
  onDismiss: () => void;
}

export const MobileSamplePreviewStrip: React.FC<MobileSamplePreviewStripProps> = ({
  onConnect,
  onExit,
  onDismiss,
}) => (
  <div
    data-testid="mobile-sample-preview-strip"
    role="status"
    aria-live="polite"
    className="md:hidden h-9 max-h-[36px] mx-2 mt-1 px-3 rounded-full bg-[var(--mr-wb-inset)] flex items-center justify-between gap-2 whitespace-nowrap overflow-hidden"
  >
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ap-ink dark:text-ap-chalk shrink-0">
      <span
        className="w-1.5 h-1.5 rounded-full shrink-0"
        style={{ backgroundColor: 'var(--ap-school-accent, #B83A24)' }}
        aria-hidden="true"
      />
      <span>Sample</span>
    </span>
    <div className="flex items-center gap-1 shrink-0">
      <button
        type="button"
        onClick={onConnect}
        className="h-7 px-2.5 rounded-full bg-[var(--ap-school-accent)] text-[var(--ap-school-accent-ink)] text-xs font-bold whitespace-nowrap cursor-pointer"
      >
        Connect
      </button>
      <button
        type="button"
        aria-label="Exit Demo"
        onClick={onExit}
        className="h-7 px-2 rounded-full text-xs font-medium text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk whitespace-nowrap cursor-pointer"
      >
        Exit
      </button>
      <button
        type="button"
        aria-label="Dismiss sample preview banner"
        onClick={onDismiss}
        className="h-7 w-7 inline-flex items-center justify-center rounded-full text-xs text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk cursor-pointer"
      >
        ×
      </button>
    </div>
  </div>
);
