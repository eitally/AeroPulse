import React, { useMemo, useState } from 'react';
import type {
  TeamSeasonCode,
  TeamSeasonRecord,
  TeamSummaryWithRole,
} from '../../types';
import {
  createTeamSeasonApi,
  updateTeamSeasonApi,
} from '../../utils/teamLifecycleApi';
import { Calendar, CheckCircle2, ChevronDown, ChevronUp, Plus, Users } from '../icons/PhosphorIcons';

export interface TeamSeasonManagerPanelProps {
  activeTeam: TeamSummaryWithRole;
  myTeams: TeamSummaryWithRole[];
  isDemoTeam: boolean;
  onTeamsUpdated: (teams: TeamSummaryWithRole[], nextActiveTeamId?: string | null) => void;
}

const SEASON_CODE_LABELS: Record<TeamSeasonCode, string> = {
  FALL_XC: 'Fall Cross Country',
  WINTER_INDOOR: 'Indoor Winter Track',
  SPRING_TRACK: 'Spring Outdoor Track',
  SUMMER_CLUB: 'Summer Club / Postseason',
  CUSTOM: 'Custom Season',
};

export const TeamSeasonManagerPanel: React.FC<TeamSeasonManagerPanelProps> = ({
  activeTeam,
  myTeams,
  isDemoTeam,
  onTeamsUpdated,
}) => {
  const [newLabel, setNewLabel] = useState('Spring 2027 Track & Field');
  const [newCode, setNewCode] = useState<TeamSeasonCode>('SPRING_TRACK');
  const [archiveCurrent, setArchiveCurrent] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [expandedRosterId, setExpandedRosterId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(
    null
  );

  const seasons = useMemo<TeamSeasonRecord[]>(() => {
    if (Array.isArray(activeTeam.seasons) && activeTeam.seasons.length > 0) {
      return activeTeam.seasons;
    }
    const athletes = activeTeam.memberships.filter(
      (m) => m.status !== 'REVOKED'
    );
    return [
      {
        seasonId: activeTeam.activeSeasonId || `season-current-${activeTeam.brand.teamId}`,
        label: activeTeam.brand.seasonLabel || 'Active 2026 Season',
        seasonCode:
          activeTeam.brand.programDiscipline === 'CROSS_COUNTRY' ? 'FALL_XC' : 'SPRING_TRACK',
        programDiscipline: activeTeam.brand.programDiscipline || 'TRACK_FIELD',
        startDate: activeTeam.brand.createdAt?.slice(0, 10),
        isActive: true,
        rosterSnapshot: athletes.map((m) => ({
          membershipId: m.membershipId,
          invitedName: m.invitedName,
          role: m.role,
          squadGroup: m.squadGroup || 'Varsity',
          eventGroup: m.eventGroup,
          gradYear: m.graduationYear,
          status: m.status,
          seedMarkOrFtp: m.seedMarkOrFtp,
        })),
        totalAthletes: athletes.filter((m) => m.role === 'ATHLETE').length,
        createdAt: activeTeam.brand.createdAt,
      },
    ];
  }, [activeTeam]);

  const activeSeason = seasons.find((s) => s.isActive) || null;
  const historicalSeasons = seasons.filter((s) => !s.isActive);

  const handleToggleActive = async (season: TeamSeasonRecord) => {
    const nextIsActive = !season.isActive;
    setIsSaving(true);
    setFeedback(null);
    try {
      if (isDemoTeam) {
        const nowIso = new Date().toISOString();
        const snapshot = activeTeam.memberships
          .filter((m) => m.status !== 'REVOKED')
          .map((m) => ({
            membershipId: m.membershipId,
            invitedName: m.invitedName,
            role: m.role,
            squadGroup: m.squadGroup || 'Varsity',
            eventGroup: m.eventGroup,
            gradYear: m.graduationYear,
            status: m.status,
            seedMarkOrFtp: m.seedMarkOrFtp,
          }));
        const nextSeasons = seasons.map((s) => {
          if (s.seasonId === season.seasonId) {
            return {
              ...s,
              isActive: nextIsActive,
              ...(nextIsActive
                ? { archivedAt: undefined }
                : {
                    archivedAt: nowIso,
                    rosterSnapshot: s.rosterSnapshot.length > 0 ? s.rosterSnapshot : snapshot,
                    totalAthletes:
                      s.rosterSnapshot.filter((r) => r.role === 'ATHLETE').length ||
                      snapshot.filter((r) => r.role === 'ATHLETE').length,
                  }),
            };
          }
          if (nextIsActive && s.isActive) {
            return {
              ...s,
              isActive: false,
              archivedAt: nowIso,
              rosterSnapshot: snapshot,
              totalAthletes: snapshot.filter((r) => r.role === 'ATHLETE').length,
            };
          }
          return s;
        });
        const updatedTeam: TeamSummaryWithRole = {
          ...activeTeam,
          brand: {
            ...activeTeam.brand,
            seasonLabel: nextIsActive ? season.label : activeTeam.brand.seasonLabel,
          },
          seasons: nextSeasons,
          activeSeasonId: nextIsActive ? season.seasonId : undefined,
        };
        onTeamsUpdated(
          myTeams.map((t) =>
            t.brand.teamId === updatedTeam.brand.teamId ? updatedTeam : t
          ),
          updatedTeam.brand.teamId
        );
        setFeedback({
          tone: 'success',
          text: nextIsActive
            ? `Activated "${season.label}".`
            : `Marked "${season.label}" inactive with ${season.totalAthletes} athletes persisted in season history.`,
        });
        return;
      }

      const res = await updateTeamSeasonApi({
        teamId: activeTeam.brand.teamId,
        seasonId: season.seasonId,
        isActive: nextIsActive,
      });
      if (res.teams && res.teams.length > 0) {
        onTeamsUpdated(res.teams, activeTeam.brand.teamId);
      } else if (res.team) {
        onTeamsUpdated(
          myTeams.map((t) => (t.brand.teamId === res.team!.brand.teamId ? res.team! : t)),
          res.team.brand.teamId
        );
      }
      setFeedback({
        tone: 'success',
        text: nextIsActive
          ? `Activated "${season.label}".`
          : `Archived "${season.label}" with persisted historical roster.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Unable to update season status.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleCreateSeason = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newLabel.trim();
    if (clean.length < 2) return;
    setIsSaving(true);
    setFeedback(null);
    try {
      const programDiscipline =
        newCode === 'FALL_XC'
          ? 'CROSS_COUNTRY'
          : newCode === 'WINTER_INDOOR' || newCode === 'SPRING_TRACK'
            ? 'TRACK_FIELD'
            : activeTeam.brand.programDiscipline || 'XC_AND_TRACK';

      if (isDemoTeam) {
        const nowIso = new Date().toISOString();
        const snapshot = activeTeam.memberships
          .filter((m) => m.status !== 'REVOKED')
          .map((m) => ({
            membershipId: m.membershipId,
            invitedName: m.invitedName,
            role: m.role,
            squadGroup: m.squadGroup || 'Varsity',
            eventGroup: m.eventGroup,
            gradYear: m.graduationYear,
            status: m.status,
            seedMarkOrFtp: m.seedMarkOrFtp,
          }));
        const created: TeamSeasonRecord = {
          seasonId: `season-demo-${Date.now()}`,
          label: clean,
          seasonCode: newCode,
          programDiscipline,
          startDate: nowIso.slice(0, 10),
          isActive: true,
          rosterSnapshot: snapshot,
          totalAthletes: snapshot.filter((m) => m.role === 'ATHLETE').length,
          createdAt: nowIso,
        };
        const updatedSeasons = [
          created,
          ...seasons.map((s) =>
            archiveCurrent && s.isActive
              ? {
                  ...s,
                  isActive: false,
                  archivedAt: nowIso,
                  rosterSnapshot: snapshot,
                  totalAthletes: snapshot.filter((m) => m.role === 'ATHLETE').length,
                }
              : s
          ),
        ];
        const updatedTeam: TeamSummaryWithRole = {
          ...activeTeam,
          brand: {
            ...activeTeam.brand,
            seasonLabel: clean,
            programDiscipline,
          },
          seasons: updatedSeasons,
          activeSeasonId: created.seasonId,
        };
        onTeamsUpdated(
          myTeams.map((t) =>
            t.brand.teamId === updatedTeam.brand.teamId ? updatedTeam : t
          ),
          updatedTeam.brand.teamId
        );
        setShowCreateForm(false);
        setFeedback({
          tone: 'success',
          text: `Started "${clean}"${archiveCurrent ? ' and archived previous season roster.' : '.'}`,
        });
        return;
      }

      const res = await createTeamSeasonApi({
        teamId: activeTeam.brand.teamId,
        label: clean,
        seasonCode: newCode,
        programDiscipline,
        setActive: true,
        archiveCurrentActive: archiveCurrent,
      });
      if (res.teams && res.teams.length > 0) {
        onTeamsUpdated(res.teams, activeTeam.brand.teamId);
      } else if (res.team) {
        onTeamsUpdated(
          myTeams.map((t) => (t.brand.teamId === res.team!.brand.teamId ? res.team! : t)),
          res.team.brand.teamId
        );
      }
      setShowCreateForm(false);
      setFeedback({
        tone: 'success',
        text: `Started "${clean}" with historical roster persisted.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Unable to start season.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section
      data-testid="team-season-manager"
      className="mr-open-surface p-4 sm:p-5 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Calendar className="w-4 h-4 ap-text-brand shrink-0" />
          <h3 className="text-sm font-bold text-ap-ink dark:text-ap-chalk">
            Seasons &amp; Historical Rosters
          </h3>
          {activeSeason ? (
            <span
              data-testid="active-season-status-pill"
              className="px-2.5 py-0.5 rounded-full font-mono text-2xs font-bold ap-status-prime inline-flex items-center gap-1"
            >
              <CheckCircle2 className="w-3 h-3" />
              <span>Active · {activeSeason.label}</span>
            </span>
          ) : (
            <span
              data-testid="active-season-status-pill"
              className="px-2.5 py-0.5 rounded-full font-mono text-2xs font-bold ap-status-caution"
            >
              Off-Season / Inactive
            </span>
          )}
        </div>

        <button
          type="button"
          data-testid="season-new-toggle-btn"
          onClick={() => setShowCreateForm((prev) => !prev)}
          className="ap-btn-secondary rounded-full min-h-[44px] sm:!min-h-[34px] px-3.5 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5 ap-text-brand" />
          <span>{showCreateForm ? 'Close' : 'Start Next Season'}</span>
        </button>
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-xl px-3 py-2 text-xs font-semibold ${
            feedback.tone === 'error' ? 'ap-status-strained' : 'ap-status-prime'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {showCreateForm && (
        <form
          onSubmit={(e) => void handleCreateSeason(e)}
          data-testid="season-create-form"
          className="rounded-xl ap-card-inset p-3 grid grid-cols-1 sm:grid-cols-12 gap-2 items-end text-xs"
        >
          <label className="sm:col-span-5 flex flex-col gap-1 font-mono text-2xs text-ap-muted dark:text-ap-muted-dark">
            <span>New Season Label</span>
            <input
              type="text"
              data-testid="season-new-label-input"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder="e.g. Indoor Winter 2026-2027"
              className="min-h-[42px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5 text-xs font-sans font-semibold text-ap-ink dark:text-ap-chalk"
            />
          </label>

          <label className="sm:col-span-4 flex flex-col gap-1 font-mono text-2xs text-ap-muted dark:text-ap-muted-dark">
            <span>Season Type</span>
            <select
              aria-label="New season type"
              value={newCode}
              onChange={(e) => setNewCode(e.target.value as TeamSeasonCode)}
              className="min-h-[42px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5 text-xs text-ap-ink dark:text-ap-chalk"
            >
              {(Object.keys(SEASON_CODE_LABELS) as TeamSeasonCode[]).map((code) => (
                <option key={code} value={code}>
                  {SEASON_CODE_LABELS[code]}
                </option>
              ))}
            </select>
          </label>

          <div className="sm:col-span-3 flex items-center justify-end gap-2">
            <label className="inline-flex items-center gap-1.5 text-2xs text-ap-muted dark:text-ap-muted-dark cursor-pointer">
              <input
                type="checkbox"
                checked={archiveCurrent}
                onChange={(e) => setArchiveCurrent(e.target.checked)}
              />
              <span>Archive current</span>
            </label>
            <button
              type="submit"
              data-testid="season-create-submit-btn"
              disabled={isSaving}
              className="ap-btn-primary rounded-full min-h-[42px] sm:min-h-[36px] px-4 text-xs font-bold cursor-pointer"
            >
              {isSaving ? 'Saving…' : 'Activate'}
            </button>
          </div>
        </form>
      )}

      {/* Active + Historical Season Rows */}
      <div className="divide-y divide-[var(--mr-wb-hairline)]">
        {seasons.map((season) => {
          const isExpanded = expandedRosterId === season.seasonId;
          const athleteRows = season.rosterSnapshot.filter((r) => r.role === 'ATHLETE');
          return (
            <div
              key={season.seasonId}
              data-testid={`season-row-${season.seasonId}`}
              className="py-2.5 first:pt-1 last:pb-1 space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-ap-ink dark:text-ap-chalk">
                      {season.label}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full font-mono text-2xs font-bold ${
                        season.isActive
                          ? 'ap-status-prime'
                          : 'bg-[var(--mr-wb-inset)] text-ap-muted dark:text-ap-muted-dark'
                      }`}
                    >
                      {season.isActive ? 'ACTIVE' : 'INACTIVE'}
                    </span>
                    <span className="font-mono text-2xs text-ap-muted dark:text-ap-muted-dark tabular-nums">
                      {athleteRows.length || season.totalAthletes} athletes saved
                    </span>
                  </div>
                  <div className="font-mono text-2xs text-ap-muted dark:text-ap-muted-dark">
                    {SEASON_CODE_LABELS[season.seasonCode]}
                    {season.startDate ? ` · Started ${season.startDate}` : ''}
                    {season.archivedAt ? ` · Archived ${season.archivedAt.slice(0, 10)}` : ''}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-testid={`season-view-roster-btn-${season.seasonId}`}
                    aria-expanded={isExpanded}
                    onClick={() =>
                      setExpandedRosterId((prev) =>
                        prev === season.seasonId ? null : season.seasonId
                      )
                    }
                    className="rounded-full bg-[var(--mr-wb-inset)] px-3 py-1.5 text-2xs font-semibold text-ap-ink dark:text-ap-chalk inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Users className="w-3 h-3" />
                    <span>Persisted Roster</span>
                    {isExpanded ? (
                      <ChevronUp className="w-3 h-3" />
                    ) : (
                      <ChevronDown className="w-3 h-3" />
                    )}
                  </button>

                  <button
                    type="button"
                    data-testid={`season-toggle-active-btn-${season.seasonId}`}
                    disabled={isSaving}
                    onClick={() => void handleToggleActive(season)}
                    className={`rounded-full min-h-[36px] px-3 text-2xs font-semibold cursor-pointer ${
                      season.isActive
                        ? 'ap-btn-secondary'
                        : 'ap-btn-primary'
                    }`}
                  >
                    {season.isActive ? 'Mark Inactive' : 'Reactivate'}
                  </button>
                </div>
              </div>

              {isExpanded && (
                <div
                  data-testid={`season-roster-snapshot-${season.seasonId}`}
                  className="rounded-xl ap-card-inset p-3 space-y-1.5"
                >
                  {athleteRows.length === 0 ? (
                    <p className="text-2xs text-ap-muted dark:text-ap-muted-dark">
                      No athletes persisted in this season snapshot.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-1.5">
                      {athleteRows.map((ath) => (
                        <div
                          key={`${season.seasonId}-${ath.membershipId}`}
                          className="rounded-lg bg-[var(--mr-wb-surface)] px-2.5 py-1.5 flex items-center justify-between gap-2 text-2xs"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-ap-ink dark:text-ap-chalk truncate">
                              {ath.invitedName}
                            </div>
                            <div className="font-mono text-ap-muted dark:text-ap-muted-dark">
                              {ath.eventGroup || ath.squadGroup}
                              {ath.gradYear ? ` · '${String(ath.gradYear).slice(-2)}` : ''}
                            </div>
                          </div>
                          {ath.seedMarkOrFtp && (
                            <span className="font-mono font-semibold ap-text-brand shrink-0">
                              {ath.seedMarkOrFtp}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {historicalSeasons.length > 0 && (
        <p className="text-2xs text-ap-muted dark:text-ap-muted-dark">
          Historical seasons remain readable by both coaches and rostered athletes across season rollovers.
        </p>
      )}
    </section>
  );
};
