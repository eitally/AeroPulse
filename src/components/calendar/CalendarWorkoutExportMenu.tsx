import React from 'react';
import { Download, ShareNetwork } from '../icons/PhosphorIcons';
import type { AthleteProfile, PlannedWorkoutEvent } from '../../types';
import { CalendarWatchPushItems } from './CalendarWatchPushItems';

export interface CalendarWorkoutExportMenuProps {
  event: PlannedWorkoutEvent;
  athleteProfile?: AthleteProfile;
  athleteFtp: number;
  onExportFit: (ev: PlannedWorkoutEvent) => void;
  onExportZwo: (ev: PlannedWorkoutEvent) => void;
  onExportErg: (ev: PlannedWorkoutEvent) => void;
  onShare: (ev: PlannedWorkoutEvent) => void;
  onPushResult: (message: string, pushed: boolean) => void;
}

export const CalendarWorkoutExportMenu: React.FC<CalendarWorkoutExportMenuProps> = ({
  event: ev,
  athleteProfile,
  athleteFtp,
  onExportFit,
  onExportZwo,
  onExportErg,
  onShare,
  onPushResult,
}) => (
  <details className="relative inline-block">
    <summary className="list-none inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--mr-wb-surface)] text-ap-ink dark:text-ap-chalk text-2xs font-mono font-semibold hover:opacity-85 transition-opacity cursor-pointer select-none">
      <Download className="w-3 h-3" weight="bold" />
      <span>Export ▾</span>
    </summary>
    <div className="absolute right-0 bottom-full mb-1 z-30 w-44 rounded-xl liquid-glass p-1 space-y-0.5 shadow-xl border border-[var(--mr-wb-hairline-strong)]">
      <CalendarWatchPushItems
        options={{
          name: ev.name,
          sport: ev.sportCategory,
          workoutSyntax: ev.workoutSyntax || '',
          description: ev.description,
          ftpWatts: athleteProfile?.ftp || athleteFtp || 280,
          lthrBpm: athleteProfile?.lthr || 170,
          thresholdPaceSecsPerKm: athleteProfile?.thresholdPaceSecsPerKm || 250,
          dateIso: ev.date.slice(0, 10),
        }}
        onPushResult={onPushResult}
      />
      <button
        type="button"
        data-testid="calendar-export-fit"
        onClick={() => onExportFit(ev)}
        className="w-full min-h-[34px] flex items-center gap-1.5 px-2.5 py-1 rounded-full text-left text-2xs font-mono font-semibold text-ap-ink dark:text-ap-chalk hover:bg-[var(--mr-wb-inset)] cursor-pointer"
        title="Download Garmin .FIT workout file"
      >
        <Download className="w-3 h-3" weight="bold" />
        <span>.FIT</span>
      </button>
      <button
        type="button"
        data-testid="calendar-export-zwo"
        onClick={() => onExportZwo(ev)}
        className="w-full min-h-[34px] flex items-center gap-1.5 px-2.5 py-1 rounded-full text-left text-2xs font-mono font-semibold text-ap-ink dark:text-ap-chalk hover:bg-[var(--mr-wb-inset)] cursor-pointer"
        title="Download Zwift .ZWO workout file"
      >
        <Download className="w-3 h-3" weight="bold" />
        <span>.ZWO</span>
      </button>
      {ev.sportCategory === 'Cycling' && (
        <button
          type="button"
          data-testid="calendar-export-erg"
          onClick={() => onExportErg(ev)}
          className="w-full min-h-[34px] flex items-center gap-1.5 px-2.5 py-1 rounded-full text-left text-2xs font-mono font-semibold text-ap-ink dark:text-ap-chalk hover:bg-[var(--mr-wb-inset)] cursor-pointer"
          title="Download TrainerRoad .ERG workout file"
        >
          <Download className="w-3 h-3" weight="bold" />
          <span>.ERG</span>
        </button>
      )}
      <button
        type="button"
        data-testid="calendar-share-workout"
        onClick={() => onShare(ev)}
        className="w-full min-h-[34px] flex items-center gap-1.5 px-2.5 py-1 rounded-full text-left text-2xs font-mono font-semibold text-ap-ink dark:text-ap-chalk hover:bg-[var(--mr-wb-inset)] cursor-pointer"
        title="Share interactive preview or PNG card"
      >
        <ShareNetwork className="w-3 h-3" weight="bold" />
        <span>Share</span>
      </button>
    </div>
  </details>
);
