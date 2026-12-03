import React, { useMemo } from 'react';
import type { ConnectedAthleteRecord, TeamSummaryWithRole } from '../../types';
import { getLocalDateIso, shiftIsoDate } from '../../physiology/trainingProductivityEngine';
import { ShieldCheck, Users } from '../icons/PhosphorIcons';

export interface DesktopLiveDossierRailProps {
  athletes: ConnectedAthleteRecord[];
  activeTeam: TeamSummaryWithRole | null;
  hoveredAthleteId: string | null;
  pinnedAthleteId: string | null;
  onTogglePin: (athleteId: string) => void;
  onInspectAthlete?: (athleteId: string) => void;
  onOpenMessaging?: (athleteMembershipId?: string) => void;
  complexityTier?: 'ESSENTIALS' | 'PRO';
  title?: string;
}

function resolveMemberIdFromAthlete(ath: ConnectedAthleteRecord): string {
  return ath.id.startsWith('team-mem-') ? ath.id.slice('team-mem-'.length) : ath.id;
}

/**
 * Sticky desktop Live Dossier Rail (Horizon Studio Pillar).
 * Updates on hover-intent or click without modal whiplash, pinning via button or `P`,
 * and surfaces real 7d check-ins, RTP restrictions, FERPA photo release, and Guardian CC status.
 */
export const DesktopLiveDossierRail: React.FC<DesktopLiveDossierRailProps> = ({
  athletes,
  activeTeam,
  hoveredAthleteId,
  pinnedAthleteId,
  onTogglePin,
  onInspectAthlete,
  onOpenMessaging,
  complexityTier = 'ESSENTIALS',
  title = 'Selected Athlete',
}) => {
  const cleanTitle = title.replace(/^§\s*/, '');
  const todayIso = useMemo(() => getLocalDateIso(), []);

  const targetAthlete = useMemo<ConnectedAthleteRecord | null>(() => {
    if (athletes.length === 0) return null;
    if (pinnedAthleteId) {
      const pinned = athletes.find((a) => a.id === pinnedAthleteId);
      if (pinned) return pinned;
    }
    if (hoveredAthleteId) {
      const hovered = athletes.find((a) => a.id === hoveredAthleteId);
      if (hovered) return hovered;
    }
    const flagged = athletes.find(
      (a) =>
        a.teamMemberStatus === 'INJURED' ||
        (a.sessionCheckIns || []).some((c) => c.painFlag)
    );
    return flagged || athletes[0];
  }, [athletes, pinnedAthleteId, hoveredAthleteId]);

  const membership = useMemo(() => {
    if (!targetAthlete || !activeTeam) return null;
    const memId = resolveMemberIdFromAthlete(targetAthlete);
    return (
      (activeTeam.memberships || []).find(
        (m) => m.membershipId === memId || m.membershipId === targetAthlete.id
      ) || null
    );
  }, [targetAthlete, activeTeam]);

  const injuryCase = useMemo(() => {
    if (!targetAthlete || !activeTeam?.injuryCases) return null;
    const memId = resolveMemberIdFromAthlete(targetAthlete);
    return (
      activeTeam.injuryCases.find(
        (c) => c.membershipId === memId && (c.rtpStage === 'OUT' || c.rtpStage === 'MODIFIED')
      ) || null
    );
  }, [targetAthlete, activeTeam]);

  const last7DaysCheckIns = useMemo(() => {
    const checkIns = targetAthlete?.sessionCheckIns || [];
    const byDate = new Map(checkIns.map((c) => [String(c.date || '').slice(0, 10), c]));
    return Array.from({ length: 7 }, (_, idx) => {
      const iso = shiftIsoDate(todayIso, idx - 6);
      return { iso, record: byDate.get(iso) || null };
    });
  }, [targetAthlete, todayIso]);

  const isPinned = Boolean(targetAthlete && pinnedAthleteId === targetAthlete.id);
  const loggedCount = last7DaysCheckIns.filter((d) => Boolean(d.record)).length;
  const guardianCount =
    (membership?.guardians || []).filter((g) => Boolean(g.email || g.name || g.phone)).length ||
    (membership?.parentGuardianEmail ? 1 : 0);

  const guardianEmails = useMemo(() => {
    const set = new Set<string>();
    if (membership?.parentGuardianEmail) {
      set.add(membership.parentGuardianEmail.trim().toLowerCase());
    }
    for (const g of membership?.guardians || []) {
      if (g.email) set.add(g.email.trim().toLowerCase());
    }
    return set;
  }, [membership]);

  const linkedParentFollowerCount = useMemo(() => {
    if (!membership || !activeTeam?.memberships) return 0;
    return activeTeam.memberships.filter((m) => {
      if (m.role !== 'PARENT_FOLLOWER' || m.status === 'REVOKED') return false;
      if (m.assignedAthleteMembershipIds?.includes(membership.membershipId)) return true;
      const em = m.invitedEmail?.trim().toLowerCase();
      return Boolean(em && guardianEmails.has(em));
    }).length;
  }, [activeTeam?.memberships, membership, guardianEmails]);

  const isGuardianVerified =
    membership?.parentConsentStatus === 'ACKNOWLEDGED' || linkedParentFollowerCount > 0;
  const effectiveGuardianCount = Math.max(guardianCount, linkedParentFollowerCount);
  const targetMembershipId = targetAthlete
    ? membership?.membershipId || resolveMemberIdFromAthlete(targetAthlete)
    : undefined;

  const latestWellness = targetAthlete?.wellnessDays?.[targetAthlete.wellnessDays.length - 1];
  const hasRealActivities = Boolean(
    targetAthlete?.activities && targetAthlete.activities.length > 0
  );
  const ctlVal = latestWellness ? Math.round(latestWellness.ctl) : 0;
  const tsbVal = latestWellness ? Math.round(latestWellness.ctl - latestWellness.atl) : 0;

  return (
    <aside
      data-testid="desktop-live-dossier-rail"
      aria-label="Live Athlete Dossier"
      onKeyDown={(e) => {
        if (
          targetAthlete &&
          !e.metaKey &&
          !e.ctrlKey &&
          !e.altKey &&
          e.key.toLowerCase() === 'p'
        ) {
          e.preventDefault();
          onTogglePin(targetAthlete.id);
        }
      }}
      className="hidden lg:flex flex-col rounded-xl border border-ap-frame/15 dark:border-ap-edge-dark bg-white/90 dark:bg-ap-carbon/85 p-4 sm:p-5 shadow-sm space-y-3.5"
    >
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-ap-frame/15 dark:border-ap-edge-dark">
        <span className="text-xs font-bold tracking-tight ap-text-brand">
          {cleanTitle}
        </span>
        {targetAthlete && (
          <button
            type="button"
            data-testid="dossier-pin-btn"
            aria-pressed={isPinned}
            onClick={() => onTogglePin(targetAthlete.id)}
            className={`min-h-[32px] px-3 py-1 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
              isPinned
                ? 'bg-[#1E4D36] text-white dark:bg-[#D8FF2A] dark:text-[#121413]'
                : 'border border-ap-frame/20 dark:border-ap-edge-dark bg-[#F6F3EC] dark:bg-ap-turf text-ap-ink dark:text-ap-chalk hover:border-[#B83A24]/50'
            }`}
          >
            {isPinned ? 'Pinned ✓' : 'Pin (P)'}
          </button>
        )}
      </div>

      {!targetAthlete ? (
        <p className="text-xs text-ap-muted dark:text-ap-muted-dark py-4">
          Hover or select an athlete row to inspect readiness, SafeSport guardian links, and RTP status.
        </p>
      ) : (
        <>
          <div className="space-y-1">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3
                  data-testid="dossier-athlete-name"
                  className="text-base font-extrabold text-ap-ink dark:text-ap-chalk truncate"
                >
                  {targetAthlete.name}
                </h3>
                <div className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                  {[
                    membership?.eventGroup || targetAthlete.eventGroup,
                    membership?.squadGroup,
                    membership?.graduationYear ? `'${String(membership.graduationYear).slice(-2)}` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ') || 'Roster Athlete'}
                </div>
              </div>
              <span
                className={`px-2.5 py-0.5 rounded-md font-mono text-[10px] font-bold uppercase shrink-0 ${
                  injuryCase?.rtpStage === 'OUT' || targetAthlete.teamMemberStatus === 'INJURED'
                    ? 'ap-status-strained'
                    : injuryCase?.rtpStage === 'MODIFIED'
                      ? 'ap-status-caution'
                      : 'ap-status-prime'
                }`}
              >
                {injuryCase?.rtpStage ||
                  (targetAthlete.teamMemberStatus === 'INJURED' ? 'INJURED' : 'CLEARED')}
              </span>
            </div>
          </div>

          {/* 7-Day Real Check-In Strip */}
          <div className="rounded-lg bg-[#F6F3EC]/80 dark:bg-ap-turf/60 px-3 py-2.5 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-mono">
              <span className="text-ap-muted dark:text-ap-muted-dark uppercase">7d Check-Ins</span>
              <strong className="tabular-nums text-ap-ink dark:text-ap-chalk">
                {loggedCount}/7 logged
              </strong>
            </div>
            <div className="flex items-center gap-1.5" aria-label={`${loggedCount} of 7 days checked in`}>
              {last7DaysCheckIns.map((day) => (
                <span
                  key={day.iso}
                  title={`${day.iso}: ${
                    day.record
                      ? day.record.painFlag
                        ? `Pain flagged (${day.record.painArea || 'General'})`
                        : `RPE ${day.record.rpe ?? '—'}`
                      : 'No check-in'
                  }`}
                  className={`w-3 h-3 rounded-full border ${
                    day.record
                      ? day.record.painFlag
                        ? 'bg-[#B83A24] border-[#B83A24]'
                        : 'bg-[#1E4D36] border-[#1E4D36] dark:bg-[#D8FF2A] dark:border-[#D8FF2A]'
                      : 'border-ap-frame/25 dark:border-white/25 bg-transparent'
                  }`}
                />
              ))}
            </div>
          </div>

          {/* Real Telemetry / Watchless Readiness Summary (Honors Simple Mode!) */}
          <div className="space-y-1 text-xs">
            <div className="font-mono text-[11px] text-ap-muted dark:text-ap-muted-dark uppercase">
              {complexityTier === 'PRO' ? 'Load & Availability' : 'Readiness & Availability'}
            </div>
            <div className="font-mono text-xs font-bold tabular-nums text-ap-ink dark:text-ap-chalk">
              {complexityTier === 'PRO' && (hasRealActivities || ctlVal > 0)
                ? `CTL ${ctlVal} · TSB ${tsbVal >= 0 ? `+${tsbVal}` : tsbVal}`
                : injuryCase
                  ? `Modified — ${injuryCase.bodyRegion}`
                  : `Ready · ${loggedCount}/7 check-ins logged`}
            </div>
            {injuryCase && (
              <p className="text-2xs text-[#8F2A18] dark:text-[#FCA5A5] font-medium">
                {injuryCase.bodyRegion}:{' '}
                {injuryCase.restrictions || injuryCase.coachGuidance || injuryCase.rtpStage}
              </p>
            )}
          </div>

          {/* SafeSport Guardian CC & FERPA Flags */}
          <div className="border-t border-ap-frame/12 dark:border-ap-edge-dark pt-2.5 space-y-1.5 text-2xs">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-ap-muted dark:text-ap-muted-dark">
                <Users className="w-3.5 h-3.5 shrink-0" />
                <span>SafeSport Parent CC</span>
              </span>
              <span className="font-mono font-bold tabular-nums text-ap-ink dark:text-ap-chalk">
                {effectiveGuardianCount > 0
                  ? isGuardianVerified
                    ? `${effectiveGuardianCount} Verified`
                    : `${effectiveGuardianCount} On File (Pending)`
                  : 'Unlinked'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-ap-muted dark:text-ap-muted-dark">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>FERPA Photo Release</span>
              </span>
              <span
                className={`font-mono font-bold ${
                  membership?.photoReleaseOptOut
                    ? 'text-[#92400E] dark:text-amber-300'
                    : 'text-[#1E4D36] dark:text-emerald-300'
                }`}
              >
                {membership?.photoReleaseOptOut ? 'OPT-OUT' : 'Cleared'}
              </span>
            </div>
          </div>

          <div className="pt-2.5 border-t border-ap-frame/12 dark:border-ap-edge-dark flex flex-wrap items-center justify-between gap-2">
            {onInspectAthlete && (
              <button
                type="button"
                data-testid="dossier-inspect-athlete-btn"
                onClick={() => onInspectAthlete(targetAthlete.id)}
                className="min-h-[34px] px-3 py-1.5 rounded-lg ap-btn-primary text-xs font-semibold cursor-pointer"
              >
                Inspect Athlete →
              </button>
            )}
            {onOpenMessaging && (
              <button
                type="button"
                data-testid="dossier-message-btn"
                onClick={() => onOpenMessaging(targetMembershipId)}
                className="min-h-[34px] px-3 py-1.5 rounded-lg ap-btn-secondary text-xs font-semibold cursor-pointer"
              >
                Parent-CC Note
              </button>
            )}
          </div>
        </>
      )}
    </aside>
  );
};
