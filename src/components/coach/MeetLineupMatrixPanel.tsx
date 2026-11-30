import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  Search,
  Shield,
} from '../icons/PhosphorIcons';
import type {
  CoachEventGroup,
  ConnectedAthleteRecord,
  TeamEventRsvpRecord,
  TeamSummaryWithRole,
} from '../../types';
import {
  inferDivisionFromSquadGroup,
  type MeetEntryRecord,
} from '../../physiology/meetDayOpsEngine';
import {
  buildCarryOverMeetEntries,
  isAthleteInjuredForMeet,
  resolveMatrixEventColumns,
} from '../../utils/meetLineupMatrixHelpers';

export interface MeetLineupMatrixPanelProps {
  meetTitle: string;
  activeTeam: TeamSummaryWithRole | null;
  connectedAthletes: ConnectedAthleteRecord[];
  entries: MeetEntryRecord[];
  previousMeetTitle?: string;
  previousMeetEntries?: MeetEntryRecord[];
  allowedEventGroups?: CoachEventGroup[] | null;
  meetRsvpsByMemberId?: Record<string, TeamEventRsvpRecord>;
  onEntriesChange: (nextEntries: MeetEntryRecord[]) => void;
}

export const MeetLineupMatrixPanel: React.FC<MeetLineupMatrixPanelProps> = ({
  meetTitle,
  activeTeam,
  connectedAthletes,
  entries,
  previousMeetTitle,
  previousMeetEntries = [],
  allowedEventGroups,
  meetRsvpsByMemberId = {},
  onEntriesChange,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [hideUnavailable, setHideUnavailable] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const eventColumns = useMemo(
    () => resolveMatrixEventColumns(allowedEventGroups),
    [allowedEventGroups]
  );

  const rosterRows = useMemo(() => {
    const memberships = (activeTeam?.memberships || []).filter(
      (m) => m.role === 'ATHLETE' && m.status !== 'REVOKED' && m.status !== 'ALUMNI'
    );
    const injuryCases = activeTeam?.injuryCases || [];
    const query = searchQuery.trim().toLowerCase();

    const rows = memberships.map((m) => {
      const elig = isAthleteInjuredForMeet(m, injuryCases);
      const rsvp = meetRsvpsByMemberId[m.membershipId];
      const memberEntries = entries.filter(
        (e) =>
          !e.scratched &&
          (e.athleteId === m.membershipId ||
            e.athleteId === `team-mem-${m.membershipId}` ||
            e.athleteName.trim().toLowerCase() === m.invitedName.trim().toLowerCase())
      );
      const activeEventCodes = new Set(memberEntries.map((e) => e.eventCode));
      return {
        membership: m,
        injured: elig.injured,
        injuryReason: elig.reason,
        rsvpStatus: rsvp?.status,
        activeEventCodes,
        totalEventCount: activeEventCodes.size,
      };
    });

    return rows
      .filter((r) => {
        if (query && !r.membership.invitedName.toLowerCase().includes(query)) {
          return false;
        }
        if (
          allowedEventGroups &&
          allowedEventGroups.length > 0 &&
          r.membership.eventGroup &&
          !allowedEventGroups.includes(r.membership.eventGroup) &&
          r.totalEventCount === 0
        ) {
          return false;
        }
        if (hideUnavailable && (r.injured || r.rsvpStatus === 'OUT' || r.rsvpStatus === 'MEET_CONFLICT')) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.injured !== b.injured) return a.injured ? 1 : -1;
        return a.membership.invitedName.localeCompare(b.membership.invitedName);
      });
  }, [
    activeTeam?.memberships,
    activeTeam?.injuryCases,
    entries,
    searchQuery,
    allowedEventGroups,
    hideUnavailable,
    meetRsvpsByMemberId,
  ]);

  const handleToggleCell = (
    membershipId: string,
    athleteName: string,
    squadGroup: string | undefined,
    genderDivision: 'M' | 'F' | 'NONBINARY' | undefined,
    eventCode: string,
    isInjured: boolean
  ) => {
    if (isInjured) return;
    const exists = entries.find(
      (e) =>
        !e.scratched &&
        e.eventCode === eventCode &&
        (e.athleteId === membershipId ||
          e.athleteId === `team-mem-${membershipId}` ||
          e.athleteName.trim().toLowerCase() === athleteName.trim().toLowerCase())
    );
    if (exists) {
      onEntriesChange(entries.filter((e) => e.id !== exists.id));
    } else {
      const next: MeetEntryRecord = {
        id: `mtx-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        athleteId: membershipId,
        athleteName,
        eventCode,
        seedMark: '',
        division: inferDivisionFromSquadGroup(squadGroup) || 'Varsity',
        genderDivision,
        scratched: false,
      };
      onEntriesChange([...entries, next]);
    }
  };

  const handleCarryOverLastMeet = () => {
    const source = previousMeetEntries.length > 0 ? previousMeetEntries : entries;
    const result = buildCarryOverMeetEntries({
      previousEntries: source,
      activeTeam,
      connectedAthletes,
    });
    if (result.entries.length === 0) {
      setFeedback('No eligible entries found in the prior meet to carry over.');
      return;
    }
    onEntriesChange(result.entries);
    const exclNote =
      result.excludedInjuredNames.length > 0
        ? ` Auto-excluded injured: ${result.excludedInjuredNames.join(', ')}.`
        : '';
    setFeedback(
      `Carried over ${result.entries.length} entries from ${previousMeetTitle || 'previous meet'}.${exclNote}`
    );
  };

  return (
    <section
      data-testid="meet-lineup-matrix-panel"
      className="rounded-2xl liquid-glass p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div>
          <h3 className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk">
            Scalable Roster × Event Matrix · {meetTitle}
          </h3>
          <p className="text-2xs text-ap-muted dark:text-ap-muted-dark">
            1-click lineup planning for 50–100+ athletes. Events carry over week-to-week unless overridden, and injured athletes are locked out automatically until cleared.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="meet-lineup-carryover-btn"
            onClick={handleCarryOverLastMeet}
            className="ap-btn-primary !min-h-[36px] px-3 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>
              {previousMeetTitle
                ? `Carry Over from ${previousMeetTitle}`
                : 'Auto-Populate / Carry Over Lineup'}
            </span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          data-testid="meet-lineup-matrix-feedback"
          className="rounded-xl ap-status-prime px-3 py-2 text-2xs font-semibold flex items-center gap-1.5"
        >
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Compact Filter Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="w-3.5 h-3.5 text-ap-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            data-testid="meet-lineup-search-input"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={`Search ${rosterRows.length} athletes…`}
            className="w-full min-h-[34px] rounded-lg border border-ap-frame/25 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon pl-8 pr-2.5 text-xs"
          />
        </div>

        <label className="inline-flex items-center gap-1.5 text-2xs font-semibold text-ap-muted dark:text-ap-muted-dark cursor-pointer">
          <input
            type="checkbox"
            checked={hideUnavailable}
            onChange={(e) => setHideUnavailable(e.target.checked)}
            className="rounded"
          />
          <span>Hide injured / out athletes</span>
        </label>
      </div>

      {/* High-Density Scrollable Athlete × Event Matrix */}
      <div className="overflow-x-auto rounded-xl border border-ap-frame/15 dark:border-ap-edge-dark">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-ap-inset/70 dark:bg-ap-turf/60 border-b border-ap-frame/15 dark:border-ap-edge-dark">
              <th className="sticky left-0 z-10 bg-ap-inset dark:bg-ap-turf px-3 py-2 font-bold text-ap-ink dark:text-ap-chalk min-w-[175px]">
                Athlete ({rosterRows.length})
              </th>
              <th className="px-2 py-2 font-mono text-[10px] font-bold text-center text-ap-muted dark:text-ap-muted-dark whitespace-nowrap">
                NFHS
              </th>
              {eventColumns.map((code) => (
                <th
                  key={code}
                  className="px-2 py-2 font-mono text-[11px] font-bold text-center text-ap-ink dark:text-ap-chalk whitespace-nowrap"
                >
                  {code}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-ap-frame/10 dark:divide-white/10">
            {rosterRows.map((row) => {
              const overLimit = row.totalEventCount > 4;
              return (
                <tr
                  key={row.membership.membershipId}
                  data-testid={`matrix-row-${row.membership.membershipId}`}
                  className={
                    row.injured
                      ? 'bg-rose-500/[0.06] opacity-75'
                      : 'hover:bg-ap-inset/35 dark:hover:bg-white/[0.03]'
                  }
                >
                  <td className="sticky left-0 z-10 bg-white dark:bg-ap-carbon px-3 py-2">
                    <div className="font-bold text-ap-ink dark:text-ap-chalk leading-tight">
                      {row.membership.invitedName}
                    </div>
                    <div className="flex flex-wrap items-center gap-1 mt-0.5 text-[10px] font-mono">
                      {row.injured ? (
                        <span
                          data-testid={`matrix-injured-lock-${row.membership.membershipId}`}
                          className="inline-flex items-center gap-0.5 text-rose-700 dark:text-rose-300 font-bold"
                        >
                          <Shield className="w-3 h-3" />
                          <span>Injured — Cleared RTP required</span>
                        </span>
                      ) : row.rsvpStatus === 'OUT' || row.rsvpStatus === 'MEET_CONFLICT' ? (
                        <span className="inline-flex items-center gap-0.5 text-amber-700 dark:text-amber-300 font-bold">
                          <AlertTriangle className="w-3 h-3" />
                          <span>RSVP: {row.rsvpStatus === 'OUT' ? 'Out' : 'Conflict'}</span>
                        </span>
                      ) : (
                        <span className="text-ap-muted dark:text-ap-muted-dark">
                          {row.membership.squadGroup || row.membership.eventGroup || 'Active'}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-2 py-2 text-center font-mono tabular-nums">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                        overLimit
                          ? 'ap-status-strained'
                          : row.totalEventCount === 4
                            ? 'ap-status-caution'
                            : 'ap-card-inset text-ap-ink dark:text-ap-chalk'
                      }`}
                    >
                      {row.totalEventCount}/4
                    </span>
                  </td>
                  {eventColumns.map((code) => {
                    const checked = row.activeEventCodes.has(code);
                    return (
                      <td key={code} className="px-1.5 py-1.5 text-center">
                        <button
                          type="button"
                          disabled={row.injured}
                          data-testid={`matrix-cell-${row.membership.membershipId}-${code}`}
                          aria-pressed={checked}
                          aria-label={`${row.membership.invitedName} in ${code}`}
                          title={
                            row.injured
                              ? row.injuryReason || 'Injured — cannot enter until cleared'
                              : checked
                                ? `Remove ${row.membership.invitedName} from ${code}`
                                : `Enter ${row.membership.invitedName} in ${code}`
                          }
                          onClick={() =>
                            handleToggleCell(
                              row.membership.membershipId,
                              row.membership.invitedName,
                              row.membership.squadGroup,
                              row.membership.genderDivision,
                              code,
                              row.injured
                            )
                          }
                          className={`w-7 h-7 rounded-md inline-flex items-center justify-center font-mono text-xs font-black transition-colors ${
                            row.injured
                              ? 'bg-stone-200/70 dark:bg-white/10 text-stone-400 cursor-not-allowed'
                              : checked
                                ? 'bg-[var(--ap-school-accent)] text-white cursor-pointer'
                                : 'border border-ap-frame/30 dark:border-white/25 hover:border-[var(--ap-school-accent)] text-transparent hover:text-ap-muted cursor-pointer'
                          }`}
                        >
                          {row.injured ? '—' : checked ? '✓' : '·'}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
};
