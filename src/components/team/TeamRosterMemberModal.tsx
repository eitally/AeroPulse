import React, { useEffect, useState } from 'react';
import type {
  CoachEventGroup,
  TeamMemberRole,
  TeamMembershipRecord,
  TeamSummaryWithRole,
} from '../../types';
import { COACH_EVENT_GROUP_OPTIONS } from '../../physiology/teamOnboardingEngine';
import {
  PROFILE_ELIGIBLE_EVENT_GROUPS,
  resolveAthleteEligibleEvents,
} from '../../utils/meetPlannerHelpers';
import { Check, Copy, ShieldCheck, X } from '../icons/PhosphorIcons';

const DEFAULT_TRAINING_PODS = [
  'Pod A — Varsity',
  'Pod B — JV / Dev',
  'Sprint / Speed Pod',
  'Mid-Distance Pod',
  'Distance Pack 1',
  'Distance Pack 2',
  'Jumps / Vault Pod',
  'Throws Pod',
] as const;

export interface TeamRosterMemberModalProps {
  member: TeamMembershipRecord;
  activeTeam: TeamSummaryWithRole;
  existingPods: string[];
  canManageGovernance: boolean;
  isSelfRow: boolean;
  isBusy: boolean;
  joinLink: string;
  copiedId: string | null;
  copyingParentLinkId: string | null;
  onClose: () => void;
  onCopyText: (key: string, value: string) => void;
  onCopyParentConsentLink: (membershipId: string) => void;
  onSaveMember: (payload: {
    eventGroup: CoachEventGroup | null;
    eligibleEventCodes?: string[];
    squadGroup: string;
    status?: 'ACTIVE' | 'INJURED' | 'OFF_SEASON' | 'ALUMNI' | 'REVOKED';
    role?: Extract<TeamMemberRole, 'ATHLETE' | 'ASSISTANT_COACH' | 'ORG_ADMIN' | 'ATHLETIC_TRAINER'>;
    coachEventGroups?: CoachEventGroup[];
    photoReleaseOptOut: boolean;
    invitedPhone: string | null;
    parentGuardianEmail: string | null;
    guardians: Array<{ name?: string; email?: string; phone?: string }>;
    emergencyContact: { name: string; phone: string; relationship?: string } | null;
    coachPublicEmail?: string | null;
    canManageMeetLinks: boolean;
  }) => Promise<void> | void;
}

export const TeamRosterMemberModal: React.FC<TeamRosterMemberModalProps> = ({
  member,
  activeTeam,
  existingPods,
  canManageGovernance,
  isSelfRow,
  isBusy,
  joinLink,
  copiedId,
  copyingParentLinkId,
  onClose,
  onCopyText,
  onCopyParentConsentLink,
  onSaveMember,
}) => {
  const isStaffMember =
    member.role === 'HEAD_COACH' ||
    member.role === 'ASSISTANT_COACH' ||
    member.role === 'ATHLETIC_TRAINER' ||
    member.role === 'ORG_ADMIN';

  const [eventGroup, setEventGroup] = useState<string>(member.eventGroup || '');
  const [eligibleEventCodes, setEligibleEventCodes] = useState<string[]>(() =>
    resolveAthleteEligibleEvents(member)
  );
  const [podChoice, setPodChoice] = useState<string>(member.squadGroup || '');
  const [customPodInput, setCustomPodInput] = useState<string>('');
  const [status, setStatus] = useState<string>(
    member.status === 'INVITED' || member.status === 'OPENED' ? '' : member.status
  );
  const [role, setRole] = useState<string>(
    member.role === 'ASSISTANT_COACH' ||
      member.role === 'ORG_ADMIN' ||
      member.role === 'ATHLETIC_TRAINER'
      ? member.role
      : 'ATHLETE'
  );
  const [coachGroups, setCoachGroups] = useState<CoachEventGroup[]>(
    member.coachEventGroups || []
  );
  const [photoOptOut, setPhotoOptOut] = useState<boolean>(Boolean(member.photoReleaseOptOut));

  const [contactPhone, setContactPhone] = useState(member.invitedPhone || '');
  const [guardian1Name, setGuardian1Name] = useState(member.guardians?.[0]?.name || '');
  const [guardian1Email, setGuardian1Email] = useState(
    member.guardians?.[0]?.email || member.parentGuardianEmail || ''
  );
  const [guardian1Phone, setGuardian1Phone] = useState(member.guardians?.[0]?.phone || '');
  const [guardian2Email, setGuardian2Email] = useState(member.guardians?.[1]?.email || '');
  const [guardian2Phone, setGuardian2Phone] = useState(member.guardians?.[1]?.phone || '');
  const [iceName, setIceName] = useState(member.emergencyContact?.name || '');
  const [icePhone, setIcePhone] = useState(member.emergencyContact?.phone || '');
  const [iceRel, setIceRel] = useState(member.emergencyContact?.relationship || '');
  const [coachPubEmail, setCoachPubEmail] = useState(member.coachPublicEmail || '');
  const [affiliateLinksAllowed, setAffiliateLinksAllowed] = useState(
    Boolean(member.canManageMeetLinks)
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const podOptions = Array.from(
    new Set([
      ...(member.squadGroup ? [member.squadGroup] : []),
      ...existingPods,
      ...DEFAULT_TRAINING_PODS,
    ])
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedPod =
      podChoice === '__CUSTOM__'
        ? customPodInput.trim() || member.squadGroup || ''
        : podChoice;

    const guardians = [
      {
        name: guardian1Name.trim() || undefined,
        email: guardian1Email.trim() || undefined,
        phone: guardian1Phone.trim() || undefined,
      },
      {
        email: guardian2Email.trim() || undefined,
        phone: guardian2Phone.trim() || undefined,
      },
    ].filter((g) => Boolean(g.name || g.email || g.phone));

    const emergencyContact =
      iceName.trim() && icePhone.trim()
        ? {
            name: iceName.trim(),
            phone: icePhone.trim(),
            ...(iceRel.trim() ? { relationship: iceRel.trim() } : {}),
          }
        : null;

    void onSaveMember({
      eventGroup: (eventGroup || null) as CoachEventGroup | null,
      ...(!isStaffMember ? { eligibleEventCodes } : {}),
      squadGroup: resolvedPod,
      ...(status
        ? { status: status as 'ACTIVE' | 'INJURED' | 'OFF_SEASON' | 'ALUMNI' | 'REVOKED' }
        : {}),
      ...(canManageGovernance && !isSelfRow && member.status === 'ACTIVE' && member.role !== 'HEAD_COACH'
        ? {
            role: role as Extract<
              TeamMemberRole,
              'ATHLETE' | 'ASSISTANT_COACH' | 'ORG_ADMIN' | 'ATHLETIC_TRAINER'
            >,
          }
        : {}),
      ...(member.role === 'ASSISTANT_COACH' || role === 'ASSISTANT_COACH'
        ? { coachEventGroups: coachGroups }
        : {}),
      photoReleaseOptOut: photoOptOut,
      invitedPhone: contactPhone.trim() || null,
      parentGuardianEmail: guardian1Email.trim() || null,
      guardians,
      emergencyContact,
      ...(isStaffMember ? { coachPublicEmail: coachPubEmail.trim() || null } : {}),
      canManageMeetLinks: affiliateLinksAllowed,
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Edit ${member.invitedName}`}
      data-testid="roster-member-edit-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-3 sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        data-testid="roster-contacts-editor"
        onSubmit={handleSubmit}
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-ap-carbon border border-ap-frame/25 dark:border-white/20 shadow-2xl p-4 sm:p-5 space-y-4 text-xs"
      >
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-ap-frame/15 dark:border-white/10">
          <div className="min-w-0">
            <h3 className="text-base font-extrabold text-ap-ink dark:text-ap-chalk truncate">
              {member.invitedName}
            </h3>
            <p className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark truncate">
              {member.invitedEmail || 'No email on file'} · {member.role.replace(/_/g, ' ')}
              {member.isMinorU18 ? ' · U18 SafeSport' : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close edit modal"
            className="mr-action-quiet rounded-full min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] !p-0 inline-flex items-center justify-center text-ap-ink dark:text-ap-chalk cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Section 1: Event Group & Training Pod Assignment */}
        <div className="space-y-2.5">
          <div className="text-2xs font-mono font-bold uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
            Training Group, Pod &amp; Status
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {!isStaffMember && activeTeam.brand.programDiscipline !== 'CROSS_COUNTRY' && (
              <label className="space-y-1">
                <span className="block text-2xs font-semibold text-ap-muted dark:text-ap-muted-dark">
                  Event Group
                </span>
                <select
                  data-testid="modal-event-group-select"
                  value={eventGroup}
                  onChange={(e) => setEventGroup(e.target.value)}
                  className="w-full min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5 text-xs"
                >
                  <option value="">All Events</option>
                  {COACH_EVENT_GROUP_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.shortLabel}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label className="space-y-1">
              <span className="block text-2xs font-semibold text-ap-muted dark:text-ap-muted-dark">
                Training Pod
              </span>
              <select
                data-testid="modal-training-pod-select"
                value={podChoice}
                onChange={(e) => setPodChoice(e.target.value)}
                className="w-full min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5 text-xs font-semibold"
              >
                <option value="">Unassigned</option>
                {podOptions.map((pod) => (
                  <option key={pod} value={pod}>
                    {pod}
                  </option>
                ))}
                <option value="__CUSTOM__">+ Create Custom Pod…</option>
              </select>
            </label>

            {!isSelfRow && (
              <label className="space-y-1">
                <span className="block text-2xs font-semibold text-ap-muted dark:text-ap-muted-dark">
                  Roster Status
                </span>
                <select
                  data-testid="modal-status-select"
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="w-full min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5 text-xs"
                >
                  {(member.status === 'INVITED' || member.status === 'OPENED') && (
                    <option value="">
                      {member.status === 'OPENED' ? 'Link Opened (Pending)' : 'Invited (Pending)'}
                    </option>
                  )}
                  <option value="ACTIVE">Joined (Active)</option>
                  <option value="INJURED">Injured</option>
                  <option value="OFF_SEASON">Off-Season</option>
                  <option value="ALUMNI">Alumni</option>
                  <option value="REVOKED">Remove from Roster</option>
                </select>
              </label>
            )}
          </div>

          {podChoice === '__CUSTOM__' && (
            <input
              type="text"
              data-testid="modal-custom-pod-input"
              value={customPodInput}
              onChange={(e) => setCustomPodInput(e.target.value)}
              placeholder="New Training Pod name (e.g. Pod A — Sub-5:00 Mile)"
              className="w-full min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 text-xs"
            />
          )}

          {!isStaffMember && activeTeam.brand.programDiscipline !== 'CROSS_COUNTRY' && (
            <div
              data-testid="modal-eligible-events-section"
              className="rounded-xl ap-card-inset p-3 space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-2xs font-mono font-bold uppercase tracking-wider text-ap-ink dark:text-ap-chalk">
                    Eligible Meet Events ({eligibleEventCodes.length})
                  </div>
                  <div className="text-2xs text-ap-muted dark:text-ap-muted-dark">
                    Auto-selected in Meet Planning so you only handle exceptions and injury scratches.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setEligibleEventCodes(
                      resolveAthleteEligibleEvents({
                        ...member,
                        eventGroup: (eventGroup || undefined) as CoachEventGroup | undefined,
                        eligibleEventCodes: undefined,
                      })
                    )
                  }
                  className="mr-action-quiet rounded-full min-h-[44px] sm:min-h-[30px] text-2xs font-bold ap-text-brand cursor-pointer"
                >
                  Reset to Group Defaults
                </button>
              </div>
              <div className="space-y-1.5">
                {PROFILE_ELIGIBLE_EVENT_GROUPS.map((grp) => (
                  <div key={grp.groupLabel} className="flex flex-wrap items-center gap-1">
                    <span className="font-mono text-2xs text-ap-muted dark:text-ap-muted-dark w-24 shrink-0">
                      {grp.groupLabel}
                    </span>
                    {grp.codes.map((code) => {
                      const selected = eligibleEventCodes.includes(code);
                      return (
                        <button
                          key={code}
                          type="button"
                          data-testid={`modal-eligible-event-${code.toLowerCase()}`}
                          aria-pressed={selected}
                          onClick={() =>
                            setEligibleEventCodes((prev) =>
                              prev.includes(code)
                                ? prev.filter((c) => c !== code)
                                : [...prev, code]
                            )
                          }
                          className={`min-h-[44px] min-w-[44px] sm:min-h-[30px] sm:min-w-0 px-3 py-0.5 rounded-full font-mono text-2xs font-bold cursor-pointer transition-colors ${
                            selected
                              ? 'bg-ap-ink text-[#F6F3EC] dark:bg-[#D8FF2A] dark:text-[#121413]'
                              : 'ap-btn-secondary'
                          }`}
                        >
                          {code}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          )}

          {canManageGovernance &&
            !isSelfRow &&
            member.status === 'ACTIVE' &&
            member.role !== 'HEAD_COACH' &&
            member.role !== 'PARENT_FOLLOWER' && (
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <label className="inline-flex items-center gap-2 text-2xs font-semibold">
                  <span className="text-ap-muted dark:text-ap-muted-dark">Role:</span>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                    className="min-h-[44px] sm:min-h-[34px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2 text-xs"
                  >
                    <option value="ATHLETE">Athlete</option>
                    <option value="ASSISTANT_COACH">Assistant Coach</option>
                    <option value="ORG_ADMIN">Org / Athletic Admin</option>
                    <option value="ATHLETIC_TRAINER">Athletic Trainer</option>
                  </select>
                </label>
              </div>
            )}

          {(member.role === 'ASSISTANT_COACH' || role === 'ASSISTANT_COACH') && (
            <div className="space-y-1">
              <span className="block text-2xs font-semibold text-ap-muted dark:text-ap-muted-dark">
                Coached Event Groups
              </span>
              <div className="flex flex-wrap gap-1.5">
                {COACH_EVENT_GROUP_OPTIONS.map((opt) => {
                  const active = coachGroups.includes(opt.id);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        setCoachGroups((prev) =>
                          active ? prev.filter((g) => g !== opt.id) : [...prev, opt.id]
                        )
                      }
                      className={`min-h-[44px] sm:min-h-[32px] px-3 rounded-full text-2xs font-mono cursor-pointer ${
                        active
                          ? 'bg-[var(--ap-school-accent)] text-[var(--ap-school-accent-ink)] font-bold'
                          : 'ap-btn-secondary'
                      }`}
                    >
                      {opt.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {!isStaffMember && (
            <label className="inline-flex items-center gap-2 text-2xs font-semibold cursor-pointer pt-1">
              <input
                type="checkbox"
                data-testid={`roster-photo-optout-toggle-${member.membershipId}`}
                checked={photoOptOut}
                onChange={(e) => setPhotoOptOut(e.target.checked)}
              />
              <span>FERPA No Public Photos (exclude from meet photo albums)</span>
            </label>
          )}
        </div>

        {/* Section 2: Contacts, Guardians & Emergency Info */}
        <div className="space-y-2.5 pt-3 border-t border-[var(--mr-wb-hairline)]">
          <div className="text-2xs font-mono font-bold uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
            Contacts, Guardians &amp; Emergency (ICE)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="tel"
              value={contactPhone}
              onChange={(e) => setContactPhone(e.target.value)}
              placeholder="Member phone (coach-only)"
              className="min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5"
            />
            {isStaffMember ? (
              <input
                type="email"
                value={coachPubEmail}
                onChange={(e) => setCoachPubEmail(e.target.value)}
                placeholder="Coach public email (visible to families)"
                className="sm:col-span-2 min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5"
              />
            ) : (
              <>
                <input
                  type="text"
                  value={guardian1Name}
                  onChange={(e) => setGuardian1Name(e.target.value)}
                  placeholder="Guardian 1 Name"
                  className="min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5"
                />
                <input
                  type="email"
                  value={guardian1Email}
                  onChange={(e) => setGuardian1Email(e.target.value)}
                  placeholder="Guardian 1 Email (auto-links Family Hub)"
                  className="min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5"
                />
              </>
            )}
          </div>

          {!isStaffMember && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="tel"
                value={guardian1Phone}
                onChange={(e) => setGuardian1Phone(e.target.value)}
                placeholder="Guardian 1 Phone"
                className="min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5"
              />
              <input
                type="email"
                value={guardian2Email}
                onChange={(e) => setGuardian2Email(e.target.value)}
                placeholder="Guardian 2 Email (co-parent)"
                className="min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5"
              />
              <input
                type="tel"
                value={guardian2Phone}
                onChange={(e) => setGuardian2Phone(e.target.value)}
                placeholder="Guardian 2 Phone"
                className="min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="text"
              value={iceName}
              onChange={(e) => setIceName(e.target.value)}
              placeholder="Emergency Contact Name (ICE)"
              className="min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5"
            />
            <input
              type="tel"
              value={icePhone}
              onChange={(e) => setIcePhone(e.target.value)}
              placeholder="Emergency Contact Phone"
              className="min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5"
            />
            <input
              type="text"
              value={iceRel}
              onChange={(e) => setIceRel(e.target.value)}
              placeholder="Relationship (e.g. Aunt / Neighbor)"
              className="min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5"
            />
          </div>

          <label className="inline-flex items-center gap-2 text-2xs cursor-pointer">
            <input
              type="checkbox"
              checked={affiliateLinksAllowed}
              onChange={(e) => setAffiliateLinksAllowed(e.target.checked)}
            />
            <span>Allow member to attach Meet Live Timing URLs (Team Affiliate)</span>
          </label>
        </div>

        {/* Footer Actions: Quick Invite Links + Save */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--mr-wb-hairline)]">
          <div className="flex flex-wrap items-center gap-1.5">
            {member.role === 'ATHLETE' && (
              <button
                type="button"
                onClick={() => onCopyText(member.membershipId, joinLink)}
                className="ap-btn-secondary rounded-full !min-h-[44px] sm:!min-h-[34px] px-3 text-2xs font-mono inline-flex items-center gap-1 cursor-pointer"
              >
                {copiedId === member.membershipId ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-600" />
                    <span>Copied Link</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    <span>Copy Join Link</span>
                  </>
                )}
              </button>
            )}
            {member.isMinorU18 && member.role === 'ATHLETE' && (
              <button
                type="button"
                disabled={copyingParentLinkId === member.membershipId}
                onClick={() => onCopyParentConsentLink(member.membershipId)}
                className="ap-btn-secondary rounded-full !min-h-[44px] sm:!min-h-[34px] px-3 text-2xs font-mono inline-flex items-center gap-1 cursor-pointer"
              >
                <ShieldCheck className="w-3 h-3" />
                <span>
                  {copiedId === `parent-${member.membershipId}`
                    ? 'Parent Link Copied ✓'
                    : 'Parent Consent Link'}
                </span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="mr-action-quiet rounded-full min-h-[44px] sm:min-h-[38px] px-3.5 text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isBusy}
              data-testid="roster-contacts-save-btn"
              className="ap-btn-primary rounded-full !min-h-[44px] sm:!min-h-[38px] px-4 text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {isBusy ? 'Saving…' : 'Save Changes'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
