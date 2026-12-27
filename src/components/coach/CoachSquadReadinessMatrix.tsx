import React, { useMemo } from 'react';
import type { ConnectedAthleteRecord, TeamEventRsvpRecord } from '../../types';

export type AthleteReadinessDotState = 'READY' | 'SORE' | 'PAIN' | 'MISSING';

interface MatrixAthleteItem {
  id: string;
  name: string;
  state: AthleteReadinessDotState;
}

interface MatrixGroupBucket {
  key: string;
  label: string;
  athletes: MatrixAthleteItem[];
}

function classifyMatrixGroup(eventGroup?: string, isXcOnlyTeam?: boolean): { key: string; label: string } {
  if (isXcOnlyTeam) return { key: 'DISTANCE', label: 'Distance' };
  switch (eventGroup) {
    case 'SPRINTS':
      return { key: 'SPRINTS', label: 'Sprints' };
    case 'HURDLES':
      return { key: 'HURDLES', label: 'Hurdles' };
    case 'MID_DISTANCE':
      return { key: 'MID_DIST', label: 'Mid-dist' };
    case 'JUMPS':
    case 'POLE_VAULT':
    case 'THROWS':
      return { key: 'FIELD', label: 'Jumps & throws' };
    default:
      return { key: 'DISTANCE', label: 'Distance' };
  }
}

const GROUP_ORDER = ['SPRINTS', 'HURDLES', 'MID_DIST', 'DISTANCE', 'FIELD'];

/**
 * Trackside Atelier v5.0 — 80-dot Squad Readiness Matrix by Event Group.
 * Shows honest checked-in denominators (e.g. 54 / 80) and dashed hollow rings for missing replies.
 */
export const CoachSquadReadinessMatrix: React.FC<{
  athletes: ConnectedAthleteRecord[];
  flaggedStatusById: ReadonlyMap<string, 'RED' | 'AMBER'>;
  todayRsvpsByMemberId?: Record<string, TeamEventRsvpRecord>;
  isXcOnlyTeam?: boolean;
  onSelectAthlete?: (athleteId: string) => void;
}> = ({
  athletes,
  flaggedStatusById,
  todayRsvpsByMemberId = {},
  isXcOnlyTeam = false,
  onSelectAthlete,
}) => {
  const { groups, counts, checkedInTotal } = useMemo(() => {
    const byKey = new Map<string, MatrixGroupBucket>();
    const tally = { READY: 0, SORE: 0, PAIN: 0, MISSING: 0 };

    for (const ath of athletes) {
      const memId = ath.id.startsWith('team-mem-') ? ath.id.slice('team-mem-'.length) : ath.id;
      const rsvp = todayRsvpsByMemberId[memId] || todayRsvpsByMemberId[ath.id];
      const flag = flaggedStatusById.get(ath.id);

      let state: AthleteReadinessDotState = 'MISSING';
      if (flag === 'RED') state = 'PAIN';
      else if (flag === 'AMBER') state = 'SORE';
      else if (
        rsvp?.status === 'GOING' ||
        (ath.sessionCheckIns && ath.sessionCheckIns.length > 0) ||
        (ath.wellnessDays && ath.wellnessDays.length > 0)
      ) {
        state = 'READY';
      } else {
        state = 'MISSING';
      }

      tally[state] += 1;
      const bucketMeta = classifyMatrixGroup(ath.eventGroup, isXcOnlyTeam);
      let bucket = byKey.get(bucketMeta.key);
      if (!bucket) {
        bucket = { key: bucketMeta.key, label: bucketMeta.label, athletes: [] };
        byKey.set(bucketMeta.key, bucket);
      }
      bucket.athletes.push({ id: ath.id, name: ath.name, state });
    }

    const ordered = GROUP_ORDER.map((k) => byKey.get(k)).filter(
      (b): b is MatrixGroupBucket => Boolean(b && b.athletes.length > 0)
    );

    return {
      groups: ordered,
      counts: tally,
      checkedInTotal: tally.READY + tally.SORE + tally.PAIN,
    };
  }, [athletes, flaggedStatusById, todayRsvpsByMemberId, isXcOnlyTeam]);

  if (athletes.length === 0) return null;

  return (
    <section
      data-testid="coach-squad-readiness-matrix"
      aria-label="Squad readiness by event group"
      className="py-5 border-b border-[#CFC9BC] dark:border-[#2C312E] space-y-3"
    >
      <div className="flex items-baseline justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <h2 className="text-[16px] font-bold tracking-[-0.01em] text-[#121413] dark:text-[#F6F3EC]">
            Squad readiness by event group
          </h2>
          <p className="text-[13px] text-[#524E46] dark:text-[#A39E93]">
            Each circle is one athlete. Dashed rings have not checked in yet today.
          </p>
        </div>
        <div className="font-display font-extrabold text-[28px] sm:text-[32px] leading-none tabular-nums text-[#121413] dark:text-[#F6F3EC] shrink-0">
          {checkedInTotal} / {athletes.length}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-[#524E46] dark:text-[#A39E93] tabular-nums">
        <span className="inline-flex items-center gap-1.5">
          <i className="w-2.5 h-2.5 rounded-full bg-[#1E4D36] dark:bg-[#86EFAC] inline-block" aria-hidden="true" />
          Ready ({counts.READY})
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="w-2.5 h-2.5 rounded-full bg-[#9A6414] dark:bg-[#FBBF24] inline-block" aria-hidden="true" />
          Sore ({counts.SORE})
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="w-2.5 h-2.5 rounded-full bg-[#B83A24] dark:bg-[#F07A65] inline-block" aria-hidden="true" />
          Pain ({counts.PAIN})
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="w-2.5 h-2.5 rounded-full border border-dashed border-[#938C7E] inline-block" aria-hidden="true" />
          No reply ({counts.MISSING})
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-x-6 gap-y-5 pt-2">
        {groups.map((grp) => (
          <div key={grp.key} className="space-y-2.5 min-w-0">
            <div className="flex items-baseline justify-start gap-1.5 text-[13px] font-bold text-[#121413] dark:text-[#F6F3EC] whitespace-nowrap">
              <span>{grp.label}</span>
              <span className="font-medium text-[#524E46] dark:text-[#A39E93] tabular-nums">
                {grp.athletes.length}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-[7px] w-fit">
              {grp.athletes.map((ath) => {
                const dotClass =
                  ath.state === 'PAIN'
                    ? 'bg-[#B83A24] ring-2 ring-[#F6F3EC] dark:ring-[#121413] outline outline-[1.5px] outline-[#B83A24]'
                    : ath.state === 'SORE'
                      ? 'bg-[#9A6414]'
                      : ath.state === 'READY'
                        ? 'bg-[#3D7057] dark:bg-[#86EFAC]'
                        : 'bg-transparent border-[1.5px] border-dashed border-[#938C7E]';
                const label = `${ath.name}: ${ath.state.toLowerCase()}`;
                return (
                  <button
                    key={ath.id}
                    type="button"
                    aria-label={label}
                    title={label}
                    onClick={() => onSelectAthlete?.(ath.id)}
                    className={`w-3 h-3 rounded-full block cursor-pointer transition-transform hover:scale-125 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B83A24] ${dotClass}`}
                  />
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
};
