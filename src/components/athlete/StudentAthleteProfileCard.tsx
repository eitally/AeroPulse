import React, { useMemo, useState } from 'react';
import type { AthleteProfile, TeamSummaryWithRole } from '../../types';
import { updateMemberContactsApi } from '../../utils/teamLifecycleApi';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Plus,
  ShieldCheck,
  Sliders,
  Trash,
  Users,
  X,
} from '../icons/PhosphorIcons';

export interface StudentAthleteProfileCardProps {
  athleteProfile: AthleteProfile;
  userEmail?: string;
  activeTeam: TeamSummaryWithRole;
  myTeams: TeamSummaryWithRole[];
  onTeamsUpdated?: (teams: TeamSummaryWithRole[], activeId?: string | null) => void;
  onOpenDataSources?: () => void;
  onSwitchToAdvancedZones: () => void;
  onClose: () => void;
}

export const StudentAthleteProfileCard: React.FC<StudentAthleteProfileCardProps> = ({
  athleteProfile,
  userEmail,
  activeTeam,
  myTeams,
  onTeamsUpdated,
  onOpenDataSources,
  onSwitchToAdvancedZones,
  onClose,
}) => {
  const isDemoTeam = Boolean(
    activeTeam.brand.teamId.startsWith('demo_') ||
      activeTeam.brand.teamId.startsWith('demo-')
  );
  const myMembership = useMemo(
    () =>
      activeTeam.memberships.find((m) => m.membershipId === activeTeam.myMembershipId) ||
      activeTeam.memberships.find((m) => m.role === 'ATHLETE') ||
      null,
    [activeTeam.memberships, activeTeam.myMembershipId]
  );

  const initialGuardians = useMemo(() => {
    const existing = (myMembership?.guardians || []).map((g) => ({
      name: g.name || '',
      email: g.email || '',
      phone: g.phone || '',
    }));
    if (existing.length > 0) return existing;
    if (myMembership?.parentGuardianEmail) {
      return [{ name: '', email: myMembership.parentGuardianEmail, phone: '' }];
    }
    return [{ name: '', email: '', phone: '' }];
  }, [myMembership]);

  const [guardianRows, setGuardianRows] = useState(initialGuardians);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSaveGuardians = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!myMembership) return;
    setSaving(true);
    setSavedMsg(null);
    setErrorMsg(null);
    const guardians = guardianRows
      .map((row) => ({
        name: row.name.trim() || undefined,
        email: row.email.trim() || undefined,
        phone: row.phone.trim() || undefined,
      }))
      .filter((g) => Boolean(g.name || g.email || g.phone));
    const primaryEmail = guardians.find((g) => g.email)?.email;

    try {
      if (isDemoTeam) {
        const updated: TeamSummaryWithRole = {
          ...activeTeam,
          memberships: activeTeam.memberships.map((m) =>
            m.membershipId === myMembership.membershipId
              ? {
                  ...m,
                  parentGuardianEmail: primaryEmail,
                  guardians: guardians.length > 0 ? guardians : undefined,
                }
              : m
          ),
        };
        onTeamsUpdated?.(
          myTeams.map((t) => (t.brand.teamId === updated.brand.teamId ? updated : t)),
          updated.brand.teamId
        );
      } else {
        const res = await updateMemberContactsApi(
          activeTeam.brand.teamId,
          myMembership.membershipId,
          {
            parentGuardianEmail: primaryEmail || null,
            guardians,
          }
        );
        if (res.team) {
          onTeamsUpdated?.(
            myTeams.map((t) => (t.brand.teamId === res.team!.brand.teamId ? res.team! : t)),
            res.team.brand.teamId
          );
        }
      }
      setSavedMsg(
        `Saved ${guardians.length} parent / guardian contact${guardians.length === 1 ? '' : 's'}.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to save parent / guardian contacts.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      data-testid="student-athlete-profile-card"
      className="space-y-4 text-xs"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <h2 className="text-lg font-extrabold text-ap-ink dark:text-ap-chalk">
            {myMembership?.invitedName || athleteProfile.name || 'My Athlete Profile'}
          </h2>
          <p className="text-xs text-ap-muted dark:text-ap-muted-dark">
            {activeTeam.brand.name}
            {myMembership?.squadGroup ? ` · ${myMembership.squadGroup}` : ''}
            {myMembership?.graduationYear ? ` · Class of ${myMembership.graduationYear}` : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Athlete Profile modal"
          className="min-h-10 min-w-10 rounded-xl ap-card-inset inline-flex items-center justify-center cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Athlete Attributes Summary */}
      <div className="rounded-xl ap-card-inset p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div>
          <span className="text-2xs font-mono uppercase text-ap-muted dark:text-ap-muted-dark block">
            Email
          </span>
          <span className="font-semibold text-ap-ink dark:text-ap-chalk">
            {myMembership?.invitedEmail || userEmail || 'Signed-in account'}
          </span>
        </div>
        <div>
          <span className="text-2xs font-mono uppercase text-ap-muted dark:text-ap-muted-dark block">
            {activeTeam.brand.programDiscipline === 'CROSS_COUNTRY'
              ? 'Squad Pod'
              : 'Squad & Event Group'}
          </span>
          <span className="font-semibold text-ap-ink dark:text-ap-chalk">
            {myMembership?.squadGroup || 'Varsity'}
            {activeTeam.brand.programDiscipline !== 'CROSS_COUNTRY' && myMembership?.eventGroup
              ? ` · ${myMembership.eventGroup.replace('_', ' ')}`
              : ''}
          </span>
        </div>
      </div>

      {/* Parents / Guardians Multi-Contact Editor */}
      <section
        data-testid="school-home-guardian-card"
        className="rounded-xl border border-ap-frame/15 dark:border-white/10 p-3.5 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-extrabold text-ap-ink dark:text-ap-chalk">
            <Users className="w-4 h-4 ap-text-brand shrink-0" />
            <span>Parents / Guardians</span>
          </div>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg ap-status-prime font-mono text-2xs font-bold">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span>SafeSport CC</span>
          </span>
        </div>

        {savedMsg && (
          <div
            role="status"
            className="rounded-lg ap-status-prime px-3 py-1.5 text-2xs font-semibold flex items-center gap-1.5"
          >
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>{savedMsg}</span>
          </div>
        )}
        {errorMsg && (
          <div
            role="alert"
            data-testid="school-home-guardian-error"
            className="rounded-lg ap-status-strained px-3 py-1.5 text-2xs font-semibold flex items-center gap-1.5"
          >
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={(e) => void handleSaveGuardians(e)} className="space-y-2.5">
          {guardianRows.map((row, idx) => (
            <div
              key={idx}
              data-testid={`school-home-guardian-row-${idx}`}
              className="rounded-xl ap-card-inset p-2.5 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-2xs font-mono font-bold uppercase text-ap-muted dark:text-ap-muted-dark">
                  Parent / Guardian #{idx + 1}
                </span>
                {guardianRows.length > 1 && (
                  <button
                    type="button"
                    data-testid={`school-home-remove-guardian-${idx}`}
                    onClick={() => setGuardianRows((prev) => prev.filter((_, i) => i !== idx))}
                    className="min-h-8 px-1.5 inline-flex items-center gap-1 text-2xs font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                  >
                    <Trash className="w-3 h-3" />
                    <span>Remove</span>
                  </button>
                )}
              </div>
              <input
                type="text"
                value={row.name}
                onChange={(e) =>
                  setGuardianRows((prev) =>
                    prev.map((r, i) => (i === idx ? { ...r, name: e.target.value } : r))
                  )
                }
                placeholder="Parent / Guardian Full Name"
                className="w-full min-h-10 rounded-lg border border-ap-frame/20 dark:border-white/15 bg-white dark:bg-[#141715] px-2.5"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="email"
                  value={row.email}
                  onChange={(e) =>
                    setGuardianRows((prev) =>
                      prev.map((r, i) => (i === idx ? { ...r, email: e.target.value } : r))
                    )
                  }
                  placeholder="Parent Email (gets meet & coach CC)"
                  className="min-h-10 rounded-lg border border-ap-frame/20 dark:border-white/15 bg-white dark:bg-[#141715] px-2.5"
                />
                <input
                  type="tel"
                  value={row.phone}
                  onChange={(e) =>
                    setGuardianRows((prev) =>
                      prev.map((r, i) => (i === idx ? { ...r, phone: e.target.value } : r))
                    )
                  }
                  placeholder="Parent Mobile Phone"
                  className="min-h-10 rounded-lg border border-ap-frame/20 dark:border-white/15 bg-white dark:bg-[#141715] px-2.5"
                />
              </div>
            </div>
          ))}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              data-testid="school-home-add-guardian-btn"
              onClick={() =>
                setGuardianRows((prev) => [...prev, { name: '', email: '', phone: '' }])
              }
              className="ap-btn-secondary min-h-10 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Parent / Guardian</span>
            </button>
            <button
              type="submit"
              disabled={saving}
              data-testid="school-home-save-guardian-btn"
              className="ap-btn-primary min-h-10 px-4 rounded-lg text-xs font-bold cursor-pointer"
            >
              {saving ? 'Saving…' : 'Save Contacts'}
            </button>
          </div>
        </form>
      </section>

      {/* Optional GPS Watch Connection & Advanced Zones */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-ap-frame/15 dark:border-white/10">
        {onOpenDataSources && (
          <button
            type="button"
            data-testid="student-profile-connect-watch-btn"
            onClick={() => {
              onClose();
              onOpenDataSources();
            }}
            className="ap-btn-secondary min-h-10 px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Database className="w-3.5 h-3.5 text-[#1E4D36] dark:text-[#86efac]" />
            <span>Connect GPS Watch (Strava / Garmin)</span>
          </button>
        )}
        <button
          type="button"
          onClick={onSwitchToAdvancedZones}
          className="text-2xs font-semibold text-ap-muted dark:text-ap-muted-dark hover:underline inline-flex items-center gap-1 cursor-pointer ml-auto"
        >
          <Sliders className="w-3.5 h-3.5" />
          <span>Advanced Pace &amp; HR Zones</span>
        </button>
      </div>
    </div>
  );
};
