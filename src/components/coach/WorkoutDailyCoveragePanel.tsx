import React, { useMemo } from 'react';
import type {
  CoachEventGroup,
  ConnectedAthleteRecord,
  TeamBroadcastWorkout,
  TeamSummaryWithRole,
} from '../../types';
import { normalizeCoachEventGroup } from '../../physiology/teamOnboardingEngine';
import { AlertTriangle, CheckCircle2, Users } from '../icons/PhosphorIcons';

export interface WorkoutDailyCoveragePanelProps {
  workoutDate: string;
  activeTeam: TeamSummaryWithRole | null;
  connectedAthletes: ConnectedAthleteRecord[];
  audienceMode: 'ALL' | CoachEventGroup | 'INDIVIDUAL';
  selectedAthleteIds: string[];
  onSelectUnassignedAthlete: (athleteId: string) => void;
  onSelectAllUnassigned: (athleteIds: string[]) => void;
}

function normalizeMemId(rawId: string): string {
  return rawId.startsWith('team-mem-') ? rawId.slice('team-mem-'.length) : rawId;
}

function broadcastCoversMember(
  bw: TeamBroadcastWorkout,
  athleteId: string,
  eventGroup?: CoachEventGroup
): boolean {
  const cleanMemId = normalizeMemId(athleteId);
  const ids = bw.targetMembershipIds || [];
  const groups = bw.targetEventGroups || [];
  if (ids.length === 0 && groups.length === 0) return true;
  if (ids.includes(cleanMemId) || ids.includes(athleteId)) return true;
  if (eventGroup && groups.includes(eventGroup)) return true;
  return false;
}

export const WorkoutDailyCoveragePanel: React.FC<WorkoutDailyCoveragePanelProps> = ({
  workoutDate,
  activeTeam,
  connectedAthletes,
  audienceMode,
  selectedAthleteIds,
  onSelectUnassignedAthlete,
  onSelectAllUnassigned,
}) => {
  const analysis = useMemo(() => {
    if (connectedAthletes.length === 0) {
      return {
        excusedOrInjured: [] as Array<{ id: string; name: string; reason: string }>,
        coveredByExisting: [] as Array<{ id: string; name: string; workoutName: string }>,
        coveredByDraft: [] as ConnectedAthleteRecord[],
        unassignedActive: [] as ConnectedAthleteRecord[],
        draftSelectedCount: 0,
      };
    }

    const outMemberIds = new Set<string>();
    const outReasonById = new Map<string, string>();

    for (const c of activeTeam?.injuryCases || []) {
      if (c.rtpStage === 'OUT') {
        const clean = normalizeMemId(c.membershipId);
        outMemberIds.add(clean);
        outReasonById.set(clean, 'Injured / OUT');
      }
    }
    const dayAttendanceMap = activeTeam?.attendanceByDate?.[workoutDate] || {};
    for (const att of Object.values(dayAttendanceMap)) {
      if (att.status === 'ABSENT' || att.status === 'EXCUSED') {
        const clean = normalizeMemId(att.membershipId);
        outMemberIds.add(clean);
        outReasonById.set(
          clean,
          att.status === 'EXCUSED' ? 'Excused absence' : 'Absent on date'
        );
      }
    }

    const dayBroadcasts = (activeTeam?.broadcastWorkouts || []).filter(
      (bw) => bw.date === workoutDate && !bw.isOfficialMeet
    );

    const draftGroup = normalizeCoachEventGroup(audienceMode);
    const selectedSet = new Set(selectedAthleteIds.map(normalizeMemId));

    const matchesDraft = (ath: ConnectedAthleteRecord): boolean => {
      if (audienceMode === 'ALL') return true;
      if (audienceMode === 'INDIVIDUAL') {
        return selectedSet.has(normalizeMemId(ath.id));
      }
      return Boolean(draftGroup && ath.eventGroup === draftGroup);
    };

    const excusedOrInjured: Array<{ id: string; name: string; reason: string }> = [];
    const coveredByExisting: Array<{ id: string; name: string; workoutName: string }> = [];
    const coveredByDraft: ConnectedAthleteRecord[] = [];
    const unassignedActive: ConnectedAthleteRecord[] = [];

    for (const ath of connectedAthletes) {
      const cleanId = normalizeMemId(ath.id);
      if (outMemberIds.has(cleanId)) {
        excusedOrInjured.push({
          id: ath.id,
          name: ath.name,
          reason: outReasonById.get(cleanId) || 'Excused / Injured',
        });
        continue;
      }

      const existingBw = dayBroadcasts.find((bw) =>
        broadcastCoversMember(bw, ath.id, ath.eventGroup)
      );
      const inDraft = matchesDraft(ath);

      if (inDraft) {
        coveredByDraft.push(ath);
      } else if (existingBw) {
        coveredByExisting.push({
          id: ath.id,
          name: ath.name,
          workoutName: existingBw.name,
        });
      } else {
        unassignedActive.push(ath);
      }
    }

    return {
      excusedOrInjured,
      coveredByExisting,
      coveredByDraft,
      unassignedActive,
      draftSelectedCount: coveredByDraft.length,
    };
  }, [
    activeTeam?.injuryCases,
    activeTeam?.attendanceByDate,
    activeTeam?.broadcastWorkouts,
    connectedAthletes,
    workoutDate,
    audienceMode,
    selectedAthleteIds,
  ]);

  if (connectedAthletes.length === 0) return null;

  const activeEligibleTotal = connectedAthletes.length - analysis.excusedOrInjured.length;
  const coveredTotal = analysis.coveredByDraft.length + analysis.coveredByExisting.length;
  const coveragePct =
    activeEligibleTotal > 0 ? Math.round((coveredTotal / activeEligibleTotal) * 100) : 100;

  return (
    <div
      data-testid="workout-daily-coverage-panel"
      className="pt-2 border-t border-[var(--mr-wb-hairline)] space-y-1.5 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <Users className="w-3.5 h-3.5 ap-text-brand shrink-0" />
          <span className="hidden sm:inline font-mono text-2xs font-bold uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
            Roster coverage · {workoutDate}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 font-mono text-2xs tabular-nums">
          <span className="font-semibold text-ap-ink dark:text-ap-chalk">
            Assigned: {analysis.draftSelectedCount}
          </span>
          <span className="text-ap-muted dark:text-ap-muted-dark">·</span>
          <span
            data-testid="workout-coverage-unassigned-count"
            className={`font-semibold inline-flex items-center gap-1 ${
              analysis.unassignedActive.length === 0
                ? 'text-emerald-700 dark:text-emerald-300'
                : 'text-[#B83A24] dark:text-[#FCA5A5]'
            }`}
          >
            {analysis.unassignedActive.length === 0 ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>Covers all {activeEligibleTotal} athletes</span>
              </>
            ) : (
              <>
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{analysis.unassignedActive.length} unassigned</span>
              </>
            )}
          </span>
        </div>
      </div>

      {/* Coverage progress bar */}
      <div className="h-1.5 w-full rounded-full bg-[var(--mr-wb-inset)] overflow-hidden">
        <div
          className={`h-full transition-all duration-300 ${
            analysis.unassignedActive.length === 0
              ? 'bg-[#1E4D36] dark:bg-emerald-400'
              : 'bg-[#B83A24] dark:bg-[#D8FF2A]'
          }`}
          style={{ width: `${Math.min(100, coveragePct)}%` }}
        />
      </div>

      {/* Affected athletes preview (collapsed by default for compact trackside footprint) */}
      {analysis.coveredByDraft.length > 0 && (
        <details className="text-2xs text-ap-muted dark:text-ap-muted-dark leading-relaxed">
          <summary className="cursor-pointer font-semibold text-ap-ink dark:text-ap-chalk select-none">
            Show {analysis.coveredByDraft.length} targeted athlete
            {analysis.coveredByDraft.length === 1 ? '' : 's'}
          </summary>
          <div className="pt-1">
            {analysis.coveredByDraft
              .slice(0, 8)
              .map((a) => `${a.name}${a.eventGroup ? ` (${a.eventGroup})` : ''}`)
              .join(', ')}
            {analysis.coveredByDraft.length > 8
              ? ` +${analysis.coveredByDraft.length - 8} more`
              : ''}
          </div>
        </details>
      )}

      {/* Unassigned athletes actionable reconciliation */}
      {analysis.unassignedActive.length > 0 && (
        <div className="rounded-xl ap-card-inset p-2.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-2xs font-semibold text-ap-ink dark:text-ap-chalk">
              Active athletes without a workout yet on {workoutDate}:
            </span>
            <button
              type="button"
              data-testid="workout-assign-all-unassigned-btn"
              onClick={() =>
                onSelectAllUnassigned(analysis.unassignedActive.map((a) => a.id))
              }
              className="rounded-full bg-[var(--mr-wb-surface)] border border-[var(--mr-wb-hairline-strong)] hover:border-[var(--ap-school-accent,#B83A24)] px-3 py-1 text-2xs font-semibold ap-text-brand cursor-pointer"
            >
              Target All Unassigned ({analysis.unassignedActive.length})
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {analysis.unassignedActive.map((ath) => (
              <button
                key={ath.id}
                type="button"
                data-testid={`unassigned-athlete-chip-${normalizeMemId(ath.id)}`}
                onClick={() => onSelectUnassignedAthlete(ath.id)}
                className="rounded-full border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] hover:border-[var(--ap-school-accent,#B83A24)] px-2.5 py-1 text-2xs font-medium text-ap-ink dark:text-ap-chalk inline-flex items-center gap-1 cursor-pointer"
              >
                <span>+ {ath.name}</span>
                {ath.eventGroup && (
                  <span className="font-mono opacity-65">{ath.eventGroup}</span>
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Already covered + Injured/Excused exclusions */}
      {(analysis.coveredByExisting.length > 0 || analysis.excusedOrInjured.length > 0) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-2xs text-ap-muted dark:text-ap-muted-dark">
          {analysis.coveredByExisting.length > 0 && (
            <span>
              Already assigned today: <strong className="font-mono">{analysis.coveredByExisting.length}</strong>{' '}
              ({analysis.coveredByExisting.slice(0, 4).map((c) => c.name).join(', ')}
              {analysis.coveredByExisting.length > 4 ? '…' : ''})
            </span>
          )}
          {analysis.excusedOrInjured.length > 0 && (
            <span>
              Excluded (Injured / Excused):{' '}
              {analysis.excusedOrInjured.map((e) => `${e.name} (${e.reason})`).join(', ')}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
