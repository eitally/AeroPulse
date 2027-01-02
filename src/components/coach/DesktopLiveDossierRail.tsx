import React, { Suspense, useMemo, useState } from 'react';
import type { ConnectedAthleteRecord, TeamSummaryWithRole } from '../../types';
import { getLocalDateIso, shiftIsoDate } from '../../physiology/trainingProductivityEngine';
import { Download, ShieldCheck, Users, X } from '../icons/PhosphorIcons';

const CraftBadgeEmblemLazy = React.lazy(() =>
  import('../trends/CraftBadgeEmblem').then((m) => ({ default: m.CraftBadgeEmblem }))
);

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
  requireSelection?: boolean;
  onClose?: () => void;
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
  requireSelection = false,
  onClose,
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
    if (requireSelection) return null;
    const flagged = athletes.find(
      (a) =>
        a.teamMemberStatus === 'INJURED' ||
        (a.sessionCheckIns || []).some((c) => c.painFlag)
    );
    return flagged || athletes[0];
  }, [athletes, pinnedAthleteId, hoveredAthleteId, requireSelection]);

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
  const [shareNote, setShareNote] = useState<string | null>(null);

  const seedMark = (membership?.seedMarkOrFtp || '').trim();
  const canSharePrCard = Boolean(seedMark && !membership?.photoReleaseOptOut);

  const handleShareAthletePrCard = async () => {
    if (!targetAthlete || !seedMark || membership?.photoReleaseOptOut) return;
    const [{ ensureShareStudioFontsReady, renderTeamHighlightCard }, { downloadBlob, exportCanvasAsPngBlob }] =
      await Promise.all([
        import('../../utils/shareStudioCanvasEngine'),
        import('../../utils/shareStudioCurator'),
      ]);
    await ensureShareStudioFontsReady();
    const parts = seedMark.split(/\s+/);
    const hasPrefix = parts.length >= 2 && /[a-z]/i.test(parts[0]);
    const eventLabel = hasPrefix
      ? parts[0]
      : (membership?.eventGroup || targetAthlete.eventGroup || 'Track').replace(/_/g, ' ');
    const mark = hasPrefix ? parts.slice(1).join(' ') : seedMark;
    const canvas = document.createElement('canvas');
    const teamName = activeTeam?.brand?.name || 'MeetReady Team';
    renderTeamHighlightCard(canvas, {
      teamName,
      schoolMonogram: (activeTeam?.brand?.shortName || teamName).slice(0, 2).toUpperCase(),
      accentHex: activeTeam?.brand?.primaryHex || '#B83A24',
      eventTitle: 'Athlete Personal Best',
      headline: `${targetAthlete.name.split(' ')[0]} · PR SPOTLIGHT`,
      highlights: [
        {
          mark,
          eventLabel,
          athleteName: targetAthlete.name,
          subline: membership?.squadGroup || undefined,
          tier: 3,
        },
      ],
      includeIgTag: true,
    });
    const blob = await exportCanvasAsPngBlob(canvas);
    downloadBlob(blob, `meetready-pr-${targetAthlete.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`);
    setShareNote('9:16 PR card saved.');
    window.setTimeout(() => setShareNote(null), 2500);
  };

  if (requireSelection && !targetAthlete) return null;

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
      className="hidden lg:flex flex-col mr-open-surface p-5 space-y-4"
    >
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--mr-wb-hairline)]">
        <span className="text-xs font-semibold tracking-tight ap-text-brand">
          {cleanTitle}
        </span>
        <div className="flex items-center gap-1.5">
          {targetAthlete && !requireSelection && (
            <button
              type="button"
              data-testid="dossier-pin-btn"
              aria-pressed={isPinned}
              onClick={() => onTogglePin(targetAthlete.id)}
              className={`min-h-[30px] px-3 py-1 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                isPinned
                  ? 'bg-[var(--ap-school-accent)] text-[var(--ap-school-accent-ink)]'
                  : 'bg-[var(--mr-wb-inset)] text-ap-ink dark:text-ap-chalk hover:bg-black/[0.08] dark:hover:bg-white/[0.12]'
              }`}
            >
              {isPinned ? 'Pinned ✓' : 'Pin (P)'}
            </button>
          )}
          {onClose && (
            <button
              type="button"
              aria-label="Close athlete preview"
              onClick={onClose}
              className="mr-action-quiet rounded-full min-h-[30px] min-w-[30px] inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {!targetAthlete ? (
        <p className="text-xs text-ap-muted dark:text-ap-muted-dark py-4">
          Select an athlete to inspect.
        </p>
      ) : (
        <>
          <div className="space-y-1.5">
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
                className={`inline-flex items-center gap-1.5 text-xs font-semibold shrink-0 ${
                  injuryCase?.rtpStage === 'OUT' || targetAthlete.teamMemberStatus === 'INJURED'
                    ? 'text-[#9E2E1A] dark:text-[#FCA5A5]'
                    : injuryCase?.rtpStage === 'MODIFIED'
                      ? 'text-[#92400E] dark:text-[#FCD34D]'
                      : 'text-[#1E4D36] dark:text-[#6EE7B7]'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`w-2 h-2 rounded-full ${
                    injuryCase?.rtpStage === 'OUT' || targetAthlete.teamMemberStatus === 'INJURED'
                      ? 'bg-[#B83A24] dark:bg-[#F87171]'
                      : injuryCase?.rtpStage === 'MODIFIED'
                        ? 'bg-amber-500 dark:bg-amber-400'
                        : 'bg-[#1E4D36] dark:bg-[#34D399]'
                  }`}
                />
                {injuryCase?.rtpStage === 'MODIFIED'
                  ? 'Modified'
                  : injuryCase?.rtpStage === 'OUT' || targetAthlete.teamMemberStatus === 'INJURED'
                    ? 'Injured'
                    : injuryCase?.rtpStage || 'Cleared'}
              </span>
            </div>
            {injuryCase && (
              <p
                data-testid="dossier-injury-restriction"
                className="text-2xs text-[#8F2A18] dark:text-[#FCA5A5] font-medium"
              >
                {injuryCase.bodyRegion}:{' '}
                {injuryCase.restrictions || injuryCase.coachGuidance || injuryCase.rtpStage}
              </p>
            )}
          </div>

          {/* 7-Day Real Check-In Strip */}
          <div className="pt-3 border-t border-[var(--mr-wb-hairline)] space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-ap-muted dark:text-ap-muted-dark font-medium">7-day check-ins</span>
              <strong className="font-mono tabular-nums text-ap-ink dark:text-ap-chalk">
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
                        : `RPE ${day.record.rpe ?? '-'}`
                      : 'No check-in'
                  }`}
                  className={`w-3 h-3 rounded-full ${
                    day.record
                      ? day.record.painFlag
                        ? 'bg-[#B83A24]'
                        : 'bg-[#1E4D36] dark:bg-[#D8FF2A]'
                      : 'bg-[var(--mr-wb-inset)]'
                  }`}
                />
              ))}
            </div>
          </div>

          {/* Pro Load Telemetry Summary (hidden in Essentials mode to avoid repeating check-ins/restrictions) */}
          {complexityTier === 'PRO' && (hasRealActivities || ctlVal > 0) && (
            <div className="pt-3 border-t border-[var(--mr-wb-hairline)] space-y-1 text-xs">
              <div className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">
                Load &amp; availability
              </div>
              <div className="font-mono text-xs font-bold tabular-nums text-ap-ink dark:text-ap-chalk">
                {`CTL ${ctlVal} · TSB ${tsbVal >= 0 ? `+${tsbVal}` : tsbVal}`}
              </div>
            </div>
          )}

          {/* Season PR & Earned Team Medals (Haute Horlogerie Shields — lazy-loaded for precache safety) */}
          {(seedMark || loggedCount >= 3) && (
            <div className="pt-2.5 border-t border-[var(--mr-wb-hairline)] space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-ap-muted dark:text-ap-muted-dark">
                  Earned Team Medals
                </span>
                {seedMark && (
                  <span className="font-mono text-xs font-bold text-[#121413] dark:text-[#F6F3EC] tabular-nums">
                    {seedMark}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-3 gap-1.5 text-center">
                <Suspense fallback={null}>
                  {seedMark && (
                    <div className="rounded-lg border border-[#E2DDD1] dark:border-[#2C312E] bg-[#FDFCF9] dark:bg-[#171A18] p-1.5 flex flex-col items-center gap-0.5">
                      <CraftBadgeEmblemLazy kind="TROPHY_PR" accentHex="#B83A24" unlocked tier={3} size={34} />
                      <span className="font-mono text-[11px] font-semibold text-ap-ink dark:text-ap-chalk truncate max-w-full">
                        Season PR
                      </span>
                    </div>
                  )}
                  <div className="rounded-lg border border-[#E2DDD1] dark:border-[#2C312E] bg-[#FDFCF9] dark:bg-[#171A18] p-1.5 flex flex-col items-center gap-0.5">
                    <CraftBadgeEmblemLazy
                      kind="SPLIT_DOTS"
                      accentHex="#1E4D36"
                      unlocked={loggedCount >= 3}
                      tier={loggedCount >= 6 ? 3 : loggedCount >= 4 ? 2 : 1}
                      size={34}
                    />
                    <span className="font-mono text-[11px] font-semibold text-ap-ink dark:text-ap-chalk truncate max-w-full">
                      Check-Ins
                    </span>
                  </div>
                  <div className="rounded-lg border border-[#E2DDD1] dark:border-[#2C312E] bg-[#FDFCF9] dark:bg-[#171A18] p-1.5 flex flex-col items-center gap-0.5">
                    <CraftBadgeEmblemLazy
                      kind="STAR_MARK"
                      accentHex="#0D9488"
                      unlocked={!injuryCase}
                      tier={loggedCount >= 5 ? 2 : 1}
                      size={34}
                    />
                    <span className="font-mono text-[11px] font-semibold text-ap-ink dark:text-ap-chalk truncate max-w-full">
                      Cleared
                    </span>
                  </div>
                </Suspense>
              </div>
            </div>
          )}

          {/* Parent copied & Photo permission */}
          <div className="border-t border-[var(--mr-wb-hairline)] pt-2.5 space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-ap-muted dark:text-ap-muted-dark">
                <Users className="w-3.5 h-3.5 shrink-0" />
                <span>Parent copied</span>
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
                <span>Photo permission</span>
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

          <div className="pt-2.5 border-t border-[var(--mr-wb-hairline)] flex flex-wrap items-center gap-2">
            {onInspectAthlete && (
              <button
                type="button"
                data-testid="dossier-inspect-athlete-btn"
                onClick={() => onInspectAthlete(targetAthlete.id)}
                className="min-h-[36px] flex-1 px-3 py-1.5 ap-btn-secondary text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                View Profile →
              </button>
            )}
            {onOpenMessaging && (
              <button
                type="button"
                data-testid="dossier-message-btn"
                onClick={() => onOpenMessaging(targetMembershipId)}
                className="min-h-[36px] flex-1 px-3 py-1.5 ap-btn-secondary text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                Message
              </button>
            )}
            {canSharePrCard && (
              <button
                type="button"
                data-testid="dossier-share-pr-btn"
                onClick={() => void handleShareAthletePrCard()}
                className="min-h-[36px] w-full px-3 py-1.5 rounded-full bg-[#B83A24] hover:bg-[#9E2E1A] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Share 9:16 PR Card</span>
              </button>
            )}
            {shareNote && (
              <p className="w-full font-mono text-xs text-[#1E4D36] dark:text-[#86EFAC]">
                {shareNote}
              </p>
            )}
          </div>
        </>
      )}
    </aside>
  );
};
