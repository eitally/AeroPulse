import React from 'react';
import type { ActiveTab, CoachWorkspaceSubTab } from '../types';
import {
  Activity,
  HeartPulse,
  Calendar,
  Target,
  ClipboardText,
  Sliders,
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
      { id: 'WORKOUTS', label: 'Training', icon: Target, match: ['WORKOUTS', 'TRAINING_PLAN', 'STOPWATCH'] },
      { id: 'TEAM_PLAN', label: 'Meets', icon: Trophy, match: ['TEAM_PLAN'] },
      { id: 'ROSTER', label: 'Team', icon: Users, match: ['ROSTER'] },
      { id: 'DESK', label: 'Desk', icon: Sliders, match: ['DESK'] },
    ];

    return (
      <nav
        aria-label="Mobile primary workspaces"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 grid grid-cols-5 items-center min-h-[56px] px-1 ap-mobile-dock"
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
              className={`min-h-[46px] flex flex-col items-center justify-center transition-all active:opacity-70 cursor-pointer ${
                isActive
                  ? 'ap-nav-volt-active rounded-none'
                  : 'rounded-none text-ap-muted dark:text-ap-muted-dark'
              }`}
            >
              <Icon className="w-5 h-5" weight={isActive ? 'fill' : 'duotone'} />
              <span className="text-2xs tracking-tight mt-0.5 whitespace-nowrap">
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
              className={`min-h-[46px] flex flex-col items-center justify-center transition-all active:opacity-70 cursor-pointer ${
                isActive
                  ? 'ap-nav-volt-active rounded-none'
                  : 'rounded-none text-ap-muted dark:text-ap-muted-dark'
              }`}
            >
              <Icon className="w-5 h-5" weight={isActive ? 'fill' : 'duotone'} />
              <span className="text-2xs tracking-tight mt-0.5 whitespace-nowrap">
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
        { id: 'activities' as const, label: 'Activities', icon: Activity, match: ['activities'] },
        { id: 'calendar' as const, label: 'Calendar', icon: Calendar, match: ['calendar'] },
        { id: 'trends' as const, label: 'Progress', icon: TrendingUp, match: ['trends', 'curves', 'charts'] },
        { id: 'totals' as const, label: 'Plans', icon: Target, match: ['totals'] },
      ] as const);

  return (
    <nav
      aria-label="Mobile primary workspaces"
      className={`md:hidden fixed bottom-0 inset-x-0 z-40 grid ${
        isSchoolAthleteMode ? 'grid-cols-4 px-1.5' : 'grid-cols-5 px-1'
      } items-center min-h-[56px] ap-mobile-dock`}
    >
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const isActive = (tab.match as readonly string[]).includes(activeTab);
        return (
          <button
            key={tab.id}
            type="button"
            aria-current={isActive ? 'page' : undefined}
            onClick={() => onSelectTab(tab.id)}
            className={`min-h-[46px] flex flex-col items-center justify-center transition-all active:opacity-70 cursor-pointer ${
              isActive
                ? 'ap-nav-volt-active rounded-none'
                : 'rounded-none text-ap-muted dark:text-ap-muted-dark'
            }`}
          >
            <Icon className="w-5 h-5" weight={isActive ? 'fill' : 'duotone'} />
            <span className="text-2xs tracking-tight mt-0.5 whitespace-nowrap">
              {tab.label}
            </span>
          </button>
        );
      })}
    </nav>
  );
};
