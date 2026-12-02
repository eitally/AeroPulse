import React, { useId, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardPaste,
  Copy,
  Search,
  ShieldCheck,
  Trophy,
  UserPlus,
  Users,
  X,
} from '../icons/PhosphorIcons';
import { useModalDialog } from '../../hooks/useModalDialog';
import { buildThreshSessionHeaders } from '../../utils/teamLifecycleApi';
import type { CoachEventGroup, TeamMembershipRecord, TeamSummaryWithRole } from '../../types';

export interface ExpandToTrackWizardModalProps {
  isOpen: boolean;
  activeTeam: TeamSummaryWithRole;
  myTeams: TeamSummaryWithRole[];
  isDemoMode?: boolean;
  onClose: () => void;
  onTeamsUpdated: (teams: TeamSummaryWithRole[], nextActiveTeamId?: string | null) => void;
}

export const ExpandToTrackWizardModal: React.FC<ExpandToTrackWizardModalProps> = ({
  isOpen,
  activeTeam,
  myTeams,
  isDemoMode = false,
  onClose,
  onTeamsUpdated,
}) => {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const headingId = useId();
  useModalDialog({ isOpen, onClose, dialogRef });

  const activeXcAthletes = useMemo(
    () =>
      activeTeam.memberships.filter(
        (m) =>
          m.role === 'ATHLETE' &&
          m.status !== 'REVOKED' &&
          m.status !== 'ALUMNI' &&
          m.status !== 'OFF_SEASON'
      ),
    [activeTeam.memberships]
  );

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [offSeasonIds, setOffSeasonIds] = useState<Set<string>>(() => new Set());
  const [rolloverSearch, setRolloverSearch] = useState<string>('');
  const [rolloverSquadFilter, setRolloverSquadFilter] = useState<'ALL' | 'VARSITY' | 'JV' | 'FROSH_SOPH'>('ALL');
  const [showPasteSignup, setShowPasteSignup] = useState<boolean>(false);
  const [pasteSignupText, setPasteSignupText] = useState<string>('');
  const [pasteMatchNotice, setPasteMatchNotice] = useState<string | null>(null);
  const [leadershipMode, setLeadershipMode] = useState<'SAME_COACH' | 'INVITE_TRACK_HEAD'>(
    'SAME_COACH'
  );
  const [xcCoachTitle, setXcCoachTitle] = useState<string>('Head XC / Distance Coach');
  const [scopeXcCoachToDistance, setScopeXcCoachToDistance] = useState<boolean>(true);
  const [trackHeadName, setTrackHeadName] = useState<string>('');
  const [trackHeadEmail, setTrackHeadEmail] = useState<string>('');
  const [trackHeadTitle, setTrackHeadTitle] = useState<string>('Head Track & Field Coach');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [resultSummary, setResultSummary] = useState<{
    rolledOverCount: number;
    offSeasonCount: number;
    trackCoachInviteUrl?: string;
    trackCoachName?: string;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  if (!isOpen) return null;

  const isHeadCoach = activeTeam.myRole === 'HEAD_COACH';
  const originUrl =
    typeof window !== 'undefined' ? window.location.origin : 'https://meetready.app';
  const trackJoinUrl = `${originUrl}/join/${activeTeam.brand.slug}?season=track`;

  const toggleOffSeason = (membershipId: string) => {
    setOffSeasonIds((prev) => {
      const next = new Set(prev);
      if (next.has(membershipId)) next.delete(membershipId);
      else next.add(membershipId);
      return next;
    });
  };

  const filteredXcAthletes = useMemo(() => {
    const q = rolloverSearch.trim().toLowerCase();
    return activeXcAthletes.filter((ath) => {
      if (rolloverSquadFilter !== 'ALL') {
        const sq = (ath.squadGroup || '').toLowerCase();
        const isFs = /\b(?:frosh|fresh|soph|f\/s|novice)\b/.test(sq);
        const isJv = !isFs && /\b(?:jv|junior\s*varsity|dev|open)\b/.test(sq);
        if (rolloverSquadFilter === 'FROSH_SOPH' && !isFs) return false;
        if (rolloverSquadFilter === 'JV' && !isJv) return false;
        if (rolloverSquadFilter === 'VARSITY' && (isFs || isJv)) return false;
      }
      if (!q) return true;
      return `${ath.invitedName} ${ath.squadGroup || ''} ${ath.graduationYear || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [activeXcAthletes, rolloverSearch, rolloverSquadFilter]);

  const applyBatchToFiltered = (markOffSeason: boolean) => {
    setOffSeasonIds((prev) => {
      const next = new Set(prev);
      for (const ath of filteredXcAthletes) {
        if (markOffSeason) next.add(ath.membershipId);
        else next.delete(ath.membershipId);
      }
      return next;
    });
    setPasteMatchNotice(null);
  };

  const handleApplyPastedSignupList = () => {
    const rawLines = pasteSignupText
      .split(/[\r\n,;]+/)
      .map((s) => s.trim().toLowerCase().replace(/[^a-z\s]/g, '').replace(/\s+/g, ' '))
      .filter((s) => s.length >= 2);
    if (rawLines.length === 0) return;

    const matchedIds = new Set<string>();
    for (const ath of activeXcAthletes) {
      const normName = ath.invitedName.trim().toLowerCase().replace(/[^a-z\s]/g, '').replace(/\s+/g, ' ');
      const parts = normName.split(' ').filter(Boolean);
      const last = parts[parts.length - 1] || '';
      const first = parts[0] || '';
      const isMatch = rawLines.some((line) => {
        if (line === normName || line.includes(normName) || normName.includes(line)) return true;
        if (first.length >= 2 && last.length >= 3 && line.includes(first) && line.includes(last)) {
          return true;
        }
        return false;
      });
      if (isMatch) matchedIds.add(ath.membershipId);
    }

    const nextOff = new Set<string>();
    for (const ath of activeXcAthletes) {
      if (!matchedIds.has(ath.membershipId)) {
        nextOff.add(ath.membershipId);
      }
    }
    setOffSeasonIds(nextOff);
    setPasteMatchNotice(
      `Matched ${matchedIds.size} of ${activeXcAthletes.length} XC runners from sign-up list · ${nextOff.size} marked Off-Season.`
    );
    setShowPasteSignup(false);
  };

  const handleCopy = (key: string, value: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(value).catch(() => {});
    }
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((k) => (k === key ? null : k)), 1800);
  };

  const handleConfirmExpand = async () => {
    if (leadershipMode === 'INVITE_TRACK_HEAD' && !trackHeadName.trim()) {
      setErrorText('Enter the Track & Field Head Coach name, or choose "I also lead Track & Field".');
      return;
    }
    setSubmitting(true);
    setErrorText(null);

    const offSeasonList = Array.from(offSeasonIds);
    const inviteTrackHead = leadershipMode === 'INVITE_TRACK_HEAD' && isHeadCoach;

    try {
      if (isDemoMode || activeTeam.brand.teamId.startsWith('demo')) {
        const nowIso = new Date().toISOString();
        const offSet = new Set(offSeasonList);
        let rolled = 0;
        let off = 0;
        const nextMemberships: TeamMembershipRecord[] = activeTeam.memberships.map((m) => {
          if (m.role === 'ATHLETE' && m.status !== 'REVOKED' && m.status !== 'ALUMNI') {
            if (offSet.has(m.membershipId)) {
              off += 1;
              return { ...m, status: 'OFF_SEASON' as const };
            }
            rolled += 1;
            return { ...m, eventGroup: m.eventGroup || ('DISTANCE' as CoachEventGroup) };
          }
          if (m.membershipId === activeTeam.myMembershipId && inviteTrackHead) {
            return {
              ...m,
              coachSpecialtyTitle: xcCoachTitle.trim() || 'Head XC / Distance Coach',
              ...(scopeXcCoachToDistance
                ? { coachEventGroups: ['DISTANCE'] as CoachEventGroup[] }
                : {}),
            };
          }
          return m;
        });

        let demoInviteUrl: string | undefined;
        if (inviteTrackHead && trackHeadName.trim()) {
          demoInviteUrl = `${originUrl}/join/${activeTeam.brand.slug}?t=demo_cohead_${Date.now()}`;
          nextMemberships.push({
            membershipId: `mem_cohead_${Date.now()}`,
            teamId: activeTeam.brand.teamId,
            role: 'HEAD_COACH',
            squadGroup: 'Coaching Staff',
            coachSpecialtyTitle: trackHeadTitle.trim() || 'Head Track & Field Coach',
            invitedName: trackHeadName.trim(),
            ...(trackHeadEmail.trim() ? { invitedEmail: trackHeadEmail.trim().toLowerCase() } : {}),
            isMinorU18: false,
            status: 'INVITED',
            magicJoinUrl: demoInviteUrl,
            invitedAt: nowIso,
          });
        }

        const updatedTeam: TeamSummaryWithRole = {
          ...activeTeam,
          brand: {
            ...activeTeam.brand,
            programDiscipline: 'XC_AND_TRACK',
          },
          memberships: nextMemberships,
        };
        onTeamsUpdated(
          myTeams.map((t) => (t.brand.teamId === updatedTeam.brand.teamId ? updatedTeam : t)),
          updatedTeam.brand.teamId
        );
        setResultSummary({
          rolledOverCount: rolled,
          offSeasonCount: off,
          ...(demoInviteUrl ? { trackCoachInviteUrl: demoInviteUrl } : {}),
          ...(inviteTrackHead ? { trackCoachName: trackHeadName.trim() } : {}),
        });
        setStep(3);
        return;
      }

      const resp = await fetch(
        `/api/teams/${encodeURIComponent(activeTeam.brand.teamId)}/expand-to-track`,
        {
          method: 'POST',
          credentials: 'include',
          headers: buildThreshSessionHeaders(),
          body: JSON.stringify({
            offSeasonMembershipIds: offSeasonList,
            ...(inviteTrackHead
              ? {
                  xcCoachTitle: xcCoachTitle.trim() || 'Head XC / Distance Coach',
                  scopeXcCoachToDistance,
                  trackHeadCoachName: trackHeadName.trim(),
                  trackHeadCoachEmail: trackHeadEmail.trim() || undefined,
                  trackHeadCoachTitle: trackHeadTitle.trim() || 'Head Track & Field Coach',
                }
              : {}),
          }),
        }
      );
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.ok || !data.team) {
        setErrorText(
          typeof data?.error === 'string' && data.error.trim()
            ? data.error
            : 'Could not expand team to Track & Field.'
        );
        return;
      }
      const nextTeams: TeamSummaryWithRole[] = Array.isArray(data.teams)
        ? data.teams
        : myTeams.map((t) => (t.brand.teamId === data.team.brand.teamId ? data.team : t));
      onTeamsUpdated(nextTeams, data.team.brand.teamId);
      setResultSummary({
        rolledOverCount: Number(data.rolledOverCount || 0),
        offSeasonCount: Number(data.offSeasonCount || 0),
        ...(data.trackCoachInviteUrl ? { trackCoachInviteUrl: data.trackCoachInviteUrl } : {}),
        ...(inviteTrackHead ? { trackCoachName: trackHeadName.trim() } : {}),
      });
      setStep(3);
    } catch {
      setErrorText('Network error while expanding to Track & Field. Please retry.');
    } finally {
      setSubmitting(false);
    }
  };

  const carryingCount = activeXcAthletes.length - offSeasonIds.size;

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={headingId}
      tabIndex={-1}
      data-testid="expand-to-track-wizard-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
    >
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl liquid-glass bg-white dark:bg-ap-obsidian border border-ap-edge p-5 sm:p-6 space-y-4 shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2 py-0.5 rounded font-mono text-2xs font-bold bg-[#1E4D36] text-[#F6F3EC] uppercase">
                Season Handoff
              </span>
              <span className="font-mono text-2xs font-bold text-ap-muted dark:text-ap-muted-dark uppercase">
                Step {step} of 3
              </span>
            </div>
            <h2 id={headingId} className="text-lg font-extrabold text-ap-ink dark:text-ap-chalk">
              {step === 1
                ? 'Roll Over Your XC Roster for Track'
                : step === 2
                  ? 'Track & Field Leadership Handoff'
                  : 'Track & Field Is Unlocked'}
            </h2>
            <p className="text-xs text-ap-muted dark:text-ap-muted-dark">
              {step === 1
                ? '100% of fall training logs, VDOT PRs, injury history, and Parent/Guardian CCs stay intact.'
                : step === 2
                  ? 'Keep coaching the whole program or bring in your school’s Track & Field Head Coach as Co-Head Coach.'
                  : `${activeTeam.brand.name} is now active for Cross Country + Track & Field.`}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close Expand to Track wizard"
            data-testid="expand-to-track-close-btn"
            onClick={onClose}
            className="min-h-10 min-w-10 rounded-xl ap-card-inset inline-flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Step 1: XC Athlete Rollover (Batch-Friendly for 75+ Runner Rosters) */}
        {step === 1 && (
          <div className="space-y-3">
            {/* Summary + Fast Batch Actions */}
            <div className="rounded-xl ap-card-inset p-3 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 ap-text-brand shrink-0" />
                  <span className="font-bold text-ap-ink dark:text-ap-chalk">
                    {carryingCount} running Track (Distance) · {offSeasonIds.size} Off-Season
                  </span>
                </div>
                <button
                  type="button"
                  data-testid="expand-paste-signup-toggle"
                  onClick={() => setShowPasteSignup((v) => !v)}
                  className="min-h-8 px-2.5 rounded-lg ap-btn-secondary text-2xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  <span>{showPasteSignup ? 'Hide Paste List' : 'Paste Track Sign-Up List'}</span>
                </button>
              </div>

              {showPasteSignup && (
                <div
                  data-testid="expand-paste-signup-panel"
                  className="rounded-lg bg-white dark:bg-[#141715] border border-ap-frame/20 dark:border-white/15 p-2.5 space-y-2"
                >
                  <p className="text-2xs text-ap-muted dark:text-ap-muted-dark">
                    Paste names from a Google Form or Track interest sheet (one per line or comma-separated). Matched XC runners stay active in Distance; everyone else is automatically marked Off-Season.
                  </p>
                  <textarea
                    data-testid="expand-paste-signup-textarea"
                    rows={3}
                    value={pasteSignupText}
                    onChange={(e) => setPasteSignupText(e.target.value)}
                    placeholder={'Maya Chen\nEthan Patel\nSofia Rodriguez'}
                    className="w-full rounded-lg border border-ap-frame/20 dark:border-white/15 bg-ap-chalk dark:bg-[#121413] p-2 font-mono text-xs"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowPasteSignup(false)}
                      className="min-h-8 px-2.5 text-2xs font-semibold text-ap-muted cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      data-testid="expand-apply-signup-btn"
                      disabled={!pasteSignupText.trim()}
                      onClick={handleApplyPastedSignupList}
                      className="min-h-8 px-3 rounded-lg bg-[#1E4D36] text-[#F6F3EC] text-2xs font-bold disabled:opacity-45 cursor-pointer"
                    >
                      Auto-Match Roster
                    </button>
                  </div>
                </div>
              )}

              {pasteMatchNotice && (
                <div
                  role="status"
                  data-testid="expand-paste-match-notice"
                  className="rounded-lg ap-status-prime px-2.5 py-1.5 text-2xs font-bold"
                >
                  {pasteMatchNotice}
                </div>
              )}

              {activeXcAthletes.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-ap-frame/15 dark:border-white/10">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-ap-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="search"
                        aria-label="Filter XC roster"
                        value={rolloverSearch}
                        onChange={(e) => setRolloverSearch(e.target.value)}
                        placeholder={`Filter ${activeXcAthletes.length} runners…`}
                        className="h-8 w-40 rounded-lg border border-ap-frame/20 dark:border-white/15 bg-white dark:bg-[#141715] pl-7 pr-2 text-2xs"
                      />
                    </div>
                    {(
                      [
                        { id: 'ALL', label: 'All' },
                        { id: 'VARSITY', label: 'Varsity' },
                        { id: 'JV', label: 'JV' },
                        { id: 'FROSH_SOPH', label: 'Frosh/Soph' },
                      ] as const
                    ).map((sq) => (
                      <button
                        key={sq.id}
                        type="button"
                        onClick={() => setRolloverSquadFilter(sq.id)}
                        className={`min-h-7 px-2 rounded-md text-2xs font-bold cursor-pointer ${
                          rolloverSquadFilter === sq.id
                            ? 'bg-ap-ink text-[#F6F3EC] dark:bg-[#D8FF2A] dark:text-[#121413]'
                            : 'bg-white dark:bg-[#141715] border border-ap-frame/15 dark:border-white/15 text-ap-muted'
                        }`}
                      >
                        {sq.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      data-testid="expand-batch-keep-filtered"
                      onClick={() => applyBatchToFiltered(false)}
                      className="min-h-8 px-2.5 rounded-md bg-white dark:bg-[#141715] border border-ap-frame/20 dark:border-white/15 text-2xs font-bold text-ap-ink dark:text-ap-chalk hover:border-ap-frame/30 cursor-pointer"
                    >
                      {rolloverSquadFilter === 'ALL' && !rolloverSearch.trim()
                        ? 'Keep All Active'
                        : `Keep Shown (${filteredXcAthletes.length})`}
                    </button>
                    <button
                      type="button"
                      data-testid="expand-batch-offseason-filtered"
                      onClick={() => applyBatchToFiltered(true)}
                      className="min-h-8 px-2.5 rounded-md bg-white dark:bg-[#141715] border border-ap-frame/20 dark:border-white/15 text-2xs font-bold text-ap-muted hover:text-ap-ink dark:hover:text-ap-chalk cursor-pointer"
                    >
                      {rolloverSquadFilter === 'ALL' && !rolloverSearch.trim()
                        ? 'Mark All Off-Season'
                        : `Off-Season Shown (${filteredXcAthletes.length})`}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {activeXcAthletes.length === 0 ? (
              <div className="rounded-xl ap-card-inset p-5 text-center text-xs text-ap-muted dark:text-ap-muted-dark">
                No active XC athletes on the roster yet. Continue to configure Track leadership and share your spring join link.
              </div>
            ) : (
              <div
                data-testid="expand-track-rollover-list"
                className="max-h-56 overflow-y-auto rounded-xl border border-ap-frame/15 dark:border-white/10 divide-y divide-ap-frame/10 dark:divide-white/10"
              >
                {filteredXcAthletes.map((ath) => {
                  const isOffSeason = offSeasonIds.has(ath.membershipId);
                  return (
                    <div
                      key={ath.membershipId}
                      className="px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs bg-white dark:bg-[#141715]"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-ap-ink dark:text-ap-chalk truncate">
                          {ath.invitedName}
                        </div>
                        <div className="text-2xs text-ap-muted dark:text-ap-muted-dark">
                          {ath.squadGroup}
                          {ath.seedMarkOrFtp ? ` · ${ath.seedMarkOrFtp}` : ''}
                        </div>
                      </div>
                      <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-ap-chalk dark:bg-[#121413] border border-ap-frame/15 dark:border-white/15 font-mono text-2xs font-bold">
                        <button
                          type="button"
                          aria-pressed={!isOffSeason}
                          onClick={() => {
                            if (isOffSeason) toggleOffSeason(ath.membershipId);
                          }}
                          className={`min-h-7 px-2.5 rounded cursor-pointer ${
                            !isOffSeason
                              ? 'bg-[#B83A24] text-[#F6F3EC] dark:bg-[#D8FF2A] dark:text-[#121413]'
                              : 'text-ap-muted dark:text-ap-muted-dark'
                          }`}
                        >
                          Distance (Track)
                        </button>
                        <button
                          type="button"
                          data-testid={`expand-offseason-toggle-${ath.membershipId}`}
                          aria-pressed={isOffSeason}
                          onClick={() => {
                            if (!isOffSeason) toggleOffSeason(ath.membershipId);
                          }}
                          className={`min-h-7 px-2.5 rounded cursor-pointer ${
                            isOffSeason
                              ? 'bg-ap-ink text-[#F6F3EC] dark:bg-white/15 dark:text-white'
                              : 'text-ap-muted dark:text-ap-muted-dark'
                          }`}
                        >
                          Off-Season
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex justify-end pt-1">
              <button
                type="button"
                data-testid="expand-track-step1-next"
                onClick={() => setStep(2)}
                className="ap-btn-primary !min-h-[44px] px-5 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>Next: Track Leadership</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Step 2: Same Coach vs Co-Head Coach Handoff */}
        {step === 2 && (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                data-testid="expand-leadership-same"
                aria-pressed={leadershipMode === 'SAME_COACH'}
                onClick={() => {
                  setLeadershipMode('SAME_COACH');
                  setErrorText(null);
                }}
                className={`rounded-xl border p-3.5 text-left space-y-1 cursor-pointer transition-colors ${
                  leadershipMode === 'SAME_COACH'
                    ? 'border-[var(--ap-school-accent)] bg-[var(--ap-school-accent-tint)]'
                    : 'ap-card-inset border-ap-frame/20 dark:border-white/15'
                }`}
              >
                <div className="font-extrabold text-sm text-ap-ink dark:text-ap-chalk flex items-center gap-1.5">
                  <Trophy className="w-4 h-4 ap-text-brand shrink-0" />
                  <span>I Also Lead Track &amp; Field</span>
                </div>
                <p className="text-2xs text-ap-muted dark:text-ap-muted-dark leading-relaxed">
                  Stay Head Coach and immediately unlock Sprints, Hurdles, Jumps, Pole Vault, Throws, Relays, and Field Events.
                </p>
              </button>

              <button
                type="button"
                disabled={!isHeadCoach}
                data-testid="expand-leadership-cohead"
                aria-pressed={leadershipMode === 'INVITE_TRACK_HEAD'}
                onClick={() => {
                  setLeadershipMode('INVITE_TRACK_HEAD');
                  setErrorText(null);
                }}
                className={`rounded-xl border p-3.5 text-left space-y-1 transition-colors ${
                  !isHeadCoach
                    ? 'opacity-50 cursor-not-allowed ap-card-inset border-ap-frame/15'
                    : leadershipMode === 'INVITE_TRACK_HEAD'
                      ? 'border-[var(--ap-school-accent)] bg-[var(--ap-school-accent-tint)] cursor-pointer'
                      : 'ap-card-inset border-ap-frame/20 dark:border-white/15 cursor-pointer'
                }`}
              >
                <div className="font-extrabold text-sm text-ap-ink dark:text-ap-chalk flex items-center gap-1.5">
                  <UserPlus className="w-4 h-4 ap-text-brand shrink-0" />
                  <span>Invite Track Head Coach</span>
                </div>
                <p className="text-2xs text-ap-muted dark:text-ap-muted-dark leading-relaxed">
                  Add your school&apos;s Track Head Coach as Co-Head Coach while you stay Head XC / Distance Coach.
                </p>
              </button>
            </div>

            {leadershipMode === 'INVITE_TRACK_HEAD' && isHeadCoach && (
              <div
                data-testid="expand-cohead-fields"
                className="rounded-xl ap-card-inset p-4 space-y-3 border border-ap-frame/15 dark:border-white/10"
              >
                <div className="flex items-center gap-2 text-xs font-extrabold text-ap-ink dark:text-ap-chalk">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>Co-Head Coach Governance (Neither Coach Loses Access)</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="block space-y-1">
                    <span className="font-bold text-ap-ink dark:text-ap-chalk">
                      Track Head Coach Name
                    </span>
                    <input
                      type="text"
                      data-testid="expand-track-coach-name"
                      value={trackHeadName}
                      onChange={(e) => setTrackHeadName(e.target.value)}
                      placeholder="e.g. Coach Marcus Davis"
                      className="w-full min-h-10 rounded-lg border border-ap-frame/20 dark:border-white/15 bg-white dark:bg-[#141715] px-3 text-xs"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="font-bold text-ap-ink dark:text-ap-chalk">
                      Track Coach Email (Optional)
                    </span>
                    <input
                      type="email"
                      data-testid="expand-track-coach-email"
                      value={trackHeadEmail}
                      onChange={(e) => setTrackHeadEmail(e.target.value)}
                      placeholder="mdavis@school.edu"
                      className="w-full min-h-10 rounded-lg border border-ap-frame/20 dark:border-white/15 bg-white dark:bg-[#141715] px-3 text-xs"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="block space-y-1">
                    <span className="font-bold text-ap-ink dark:text-ap-chalk">
                      Their Display Title
                    </span>
                    <input
                      type="text"
                      value={trackHeadTitle}
                      onChange={(e) => setTrackHeadTitle(e.target.value)}
                      className="w-full min-h-10 rounded-lg border border-ap-frame/20 dark:border-white/15 bg-white dark:bg-[#141715] px-3 text-xs"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="font-bold text-ap-ink dark:text-ap-chalk">
                      Your Display Title
                    </span>
                    <input
                      type="text"
                      value={xcCoachTitle}
                      onChange={(e) => setXcCoachTitle(e.target.value)}
                      className="w-full min-h-10 rounded-lg border border-ap-frame/20 dark:border-white/15 bg-white dark:bg-[#141715] px-3 text-xs"
                    />
                  </label>
                </div>

                <label className="inline-flex items-center gap-2 font-semibold text-ap-ink dark:text-ap-chalk cursor-pointer">
                  <input
                    type="checkbox"
                    checked={scopeXcCoachToDistance}
                    onChange={(e) => setScopeXcCoachToDistance(e.target.checked)}
                  />
                  <span>Default my spring Coach Lens to Distance (can still view All Team anytime)</span>
                </label>
              </div>
            )}

            {errorText && (
              <div role="alert" className="rounded-xl ap-status-strained px-3 py-2 text-xs font-bold">
                {errorText}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="ap-btn-secondary !min-h-[44px] px-4 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>
              <button
                type="button"
                disabled={submitting}
                data-testid="expand-track-confirm-btn"
                onClick={() => void handleConfirmExpand()}
                className="ap-btn-primary !min-h-[44px] px-5 text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {submitting ? 'Expanding Program…' : 'Unlock Track & Field Now →'}
              </button>
            </div>
          </div>
        )}

        {/* Step 3: Unlocked + Onboarding Kit */}
        {step === 3 && resultSummary && (
          <div data-testid="expand-track-success" className="space-y-4 text-xs">
            <div className="rounded-xl ap-status-prime p-3.5 flex items-start gap-2.5">
              <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <div className="font-extrabold text-sm">
                  {activeTeam.brand.name} is now XC + Track &amp; Field
                </div>
                <div>
                  {resultSummary.rolledOverCount} XC athlete
                  {resultSummary.rolledOverCount === 1 ? '' : 's'} carried into Distance
                  {resultSummary.offSeasonCount > 0
                    ? ` · ${resultSummary.offSeasonCount} marked Off-Season`
                    : ''}
                  . All training history &amp; Parent CCs preserved.
                </div>
              </div>
            </div>

            {resultSummary.trackCoachInviteUrl && (
              <div className="rounded-xl ap-card-inset p-3.5 space-y-2 border border-ap-frame/15 dark:border-white/10">
                <div className="font-extrabold text-ap-ink dark:text-ap-chalk">
                  Co-Head Coach Invite Link for {resultSummary.trackCoachName || 'Track Head Coach'}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <code className="flex-1 min-w-0 truncate rounded-lg bg-white dark:bg-[#141715] border border-ap-frame/20 dark:border-white/15 px-2.5 py-2 font-mono text-2xs">
                    {resultSummary.trackCoachInviteUrl}
                  </code>
                  <button
                    type="button"
                    onClick={() => handleCopy('cohead', resultSummary.trackCoachInviteUrl!)}
                    className="ap-btn-primary !min-h-10 px-3 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedKey === 'cohead' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedKey === 'cohead' ? 'Copied' : 'Copy Coach Link'}</span>
                  </button>
                </div>
              </div>
            )}

            <div className="rounded-xl ap-card-inset p-3.5 space-y-2 border border-ap-frame/15 dark:border-white/10">
              <div className="font-extrabold text-ap-ink dark:text-ap-chalk">
                Onboard Incoming Sprinters, Hurdlers, Jumpers &amp; Throwers
              </div>
              <p className="text-2xs text-ap-muted dark:text-ap-muted-dark">
                Share this link at the winter/spring Track interest meeting — returning XC runners don&apos;t need to re-join.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <code className="flex-1 min-w-0 truncate rounded-lg bg-white dark:bg-[#141715] border border-ap-frame/20 dark:border-white/15 px-2.5 py-2 font-mono text-2xs">
                  {trackJoinUrl}
                </code>
                <button
                  type="button"
                  onClick={() => handleCopy('join', trackJoinUrl)}
                  className="ap-btn-secondary !min-h-10 px-3 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiedKey === 'join' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedKey === 'join' ? 'Copied' : 'Copy Athlete Link'}</span>
                </button>
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                data-testid="expand-track-done-btn"
                onClick={onClose}
                className="ap-btn-primary !min-h-[44px] px-5 text-xs font-bold cursor-pointer"
              >
                Done — Open XC + Track Workspace
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
