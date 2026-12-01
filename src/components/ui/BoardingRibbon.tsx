import React from 'react';
import type { TeamEventRsvpStatus, TeamEventTravelMode } from '../../types';

export interface BoardingRibbonProps {
  variant: 'athlete-home' | 'family-hub';
  eventId: string;
  status?: TeamEventRsvpStatus;
  travelMode?: TeamEventTravelMode;
  hasBus?: boolean;
  isParentRole?: boolean;
  allowParentPickup?: boolean;
  disabled?: boolean;
  onSelect: (status: TeamEventRsvpStatus, travelMode?: TeamEventTravelMode) => void;
}

interface RibbonStation {
  id: string;
  label: string;
  shortTag: string;
  status: TeamEventRsvpStatus;
  travelMode?: TeamEventTravelMode;
  testId: string;
  active: boolean;
  tone: 'out' | 'late' | 'going' | 'bus';
}

/**
 * Single-gesture horizontal Boarding Ribbon (Horizon Studio Pillar).
 * Combines attendance RSVP + transport choice into one continuous rail while preserving
 * existing Playwright and unit test selectors across Athlete Home and Family Hub.
 */
export const BoardingRibbon: React.FC<BoardingRibbonProps> = ({
  variant,
  eventId,
  status,
  travelMode,
  hasBus = true,
  isParentRole = false,
  allowParentPickup = false,
  disabled = false,
  onSelect,
}) => {
  const stations: RibbonStation[] =
    variant === 'athlete-home'
      ? [
          {
            id: 'out',
            label: "Can't Make It",
            shortTag: 'OUT',
            status: 'OUT',
            testId: 'school-home-rsvp-out',
            active: status === 'OUT',
            tone: 'out',
          },
          {
            id: 'late',
            label: 'Arriving Late',
            shortTag: 'LATE',
            status: 'LATE',
            testId: 'school-home-rsvp-late',
            active: status === 'LATE',
            tone: 'late',
          },
          ...(hasBus
            ? [
                {
                  id: 'own',
                  label: 'Going · Parent / Own Ride',
                  shortTag: 'OWN RIDE',
                  status: 'GOING' as const,
                  travelMode: 'PARENT_PICKUP' as const,
                  testId: 'school-home-bus-no',
                  active:
                    status === 'GOING' &&
                    (travelMode === 'PARENT_PICKUP' || travelMode === 'SELF_TRAVEL'),
                  tone: 'going' as const,
                },
                {
                  id: 'bus',
                  label: 'Going · Team Bus',
                  shortTag: 'TEAM BUS',
                  status: 'GOING' as const,
                  travelMode: 'TEAM_BUS' as const,
                  testId: 'school-home-bus-yes',
                  active: status === 'GOING' && (!travelMode || travelMode === 'TEAM_BUS'),
                  tone: 'bus' as const,
                },
              ]
            : [
                {
                  id: 'going',
                  label: 'Going ✓',
                  shortTag: 'GOING',
                  status: 'GOING' as const,
                  testId: 'school-home-rsvp-going',
                  active: status === 'GOING',
                  tone: 'going' as const,
                },
              ]),
        ]
      : [
          {
            id: 'out',
            label: 'Out',
            shortTag: 'OUT',
            status: 'OUT',
            testId: `family-rsvp-${eventId}-out`,
            active: status === 'OUT',
            tone: 'out',
          },
          {
            id: 'conflict',
            label: 'Conflict',
            shortTag: 'CONFLICT',
            status: 'MEET_CONFLICT',
            testId: `family-rsvp-${eventId}-meet_conflict`,
            active: status === 'MEET_CONFLICT',
            tone: 'out',
          },
          {
            id: 'late',
            label: 'Late',
            shortTag: 'LATE',
            status: 'LATE',
            testId: `family-rsvp-${eventId}-late`,
            active: status === 'LATE',
            tone: 'late',
          },
          {
            id: 'going',
            label: hasBus ? 'Going · Bus / Ride' : 'Going ✓',
            shortTag: 'GOING',
            status: 'GOING',
            travelMode:
              travelMode === 'PARENT_PICKUP'
                ? hasBus
                  ? 'TEAM_BUS'
                  : 'SELF_TRAVEL'
                : travelMode,
            testId: `family-rsvp-${eventId}-going`,
            active: status === 'GOING' && !(isParentRole && travelMode === 'PARENT_PICKUP'),
            tone: 'going',
          },
          ...(allowParentPickup && isParentRole
            ? [
                {
                  id: 'pickup',
                  label:
                    travelMode === 'PARENT_PICKUP'
                      ? '✓ Signed Out w/ Parent'
                      : '1-Tap Parent Pickup Sign-Out',
                  shortTag: 'PICKUP',
                  status: 'GOING' as const,
                  travelMode: 'PARENT_PICKUP' as const,
                  testId: `family-parent-signout-${eventId}`,
                  active: status === 'GOING' && travelMode === 'PARENT_PICKUP',
                  tone: 'bus' as const,
                },
              ]
            : []),
        ];

  const gridClass =
    variant === 'athlete-home'
      ? stations.length === 3
        ? 'grid grid-cols-1 sm:grid-cols-3'
        : 'grid grid-cols-2'
      : stations.length >= 5
        ? 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5'
        : 'grid grid-cols-2 sm:grid-cols-4';

  return (
    <div
      data-testid="boarding-ribbon"
      role="group"
      aria-label="Meet attendance and transport boarding ribbon"
      className={`${gridClass} items-stretch gap-px bg-ap-frame/20 dark:bg-ap-edge-dark border border-ap-frame/20 dark:border-ap-edge-dark rounded-[2px] overflow-hidden`}
    >
      {stations.map((st, idx) => (
        <button
          key={st.id}
          type="button"
          disabled={disabled}
          data-testid={st.testId}
          aria-pressed={st.active}
          onClick={() => onSelect(st.status, st.travelMode)}
          className={`flex-1 min-h-[44px] sm:min-h-[38px] px-2.5 py-1.5 text-left sm:text-center font-mono text-2xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-colors ${
            variant === 'family-hub' && idx === stations.length - 1 && stations.length % 2 === 1
              ? 'col-span-2 sm:col-span-1'
              : ''
          } ${
            st.active
              ? st.tone === 'out'
                ? 'bg-[#B83A24] text-white'
                : st.tone === 'late'
                  ? 'bg-amber-500 text-ap-obsidian'
                  : 'bg-[#1E4D36] text-white'
              : 'bg-ap-inset dark:bg-ap-turf text-ap-ink dark:text-ap-chalk hover:bg-ap-chalk dark:hover:bg-ap-carbon'
          }`}
        >
          <span className="block whitespace-normal leading-tight sm:truncate">{st.label}</span>
        </button>
      ))}
    </div>
  );
};
