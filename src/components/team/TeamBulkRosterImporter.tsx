import React, { useMemo, useRef, useState } from 'react';
import {
  Globe,
  Plus,
  RefreshCw,
  Send,
  Upload,
} from '../icons/PhosphorIcons';
import type { CoachEventGroup, TeamOrgType, TeamSummaryWithRole } from '../../types';
import {
  COACH_EVENT_GROUP_OPTIONS,
  parseBulkRosterCsvOrText,
} from '../../physiology/teamOnboardingEngine';
import { buildThreshSessionHeaders } from '../../utils/teamLifecycleApi';
import { TeamRosterExternalReconciler } from './TeamRosterExternalReconciler';

export interface TeamBulkRosterImporterProps {
  activeTeam: TeamSummaryWithRole;
  myTeams: TeamSummaryWithRole[];
  orgType: TeamOrgType;
  defaultSquadForImport: string;
  originUrl: string;
  resendConfigured: boolean;
  isSendingBulk: boolean;
  setIsSendingBulk: React.Dispatch<React.SetStateAction<boolean>>;
  onTeamsUpdated: (teams: TeamSummaryWithRole[], nextActiveTeamId?: string | null) => void;
  onOpenExternalSync?: () => void;
  onBannerMessage: (msg: { tone: 'success' | 'info' | 'error'; text: string } | null) => void;
}

export const TeamBulkRosterImporter: React.FC<TeamBulkRosterImporterProps> = ({
  activeTeam,
  myTeams,
  orgType,
  defaultSquadForImport,
  originUrl,
  resendConfigured,
  isSendingBulk,
  setIsSendingBulk,
  onTeamsUpdated,
  onOpenExternalSync,
  onBannerMessage,
}) => {
  const [rawRosterInput, setRawRosterInput] = useState('');
  const [quickAddName, setQuickAddName] = useState('');
  const [quickAddGroup, setQuickAddGroup] = useState<CoachEventGroup | ''>('');
  const csvFileInputRef = useRef<HTMLInputElement | null>(null);

  const handleQuickAddAthlete = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = quickAddName.trim();
    if (!activeTeam || !cleanName) return;
    const rows = parseBulkRosterCsvOrText(
      cleanName,
      activeTeam.brand.orgType || orgType,
      defaultSquadForImport
    ).map((row) => ({
      ...row,
      ...(quickAddGroup ? { eventGroup: quickAddGroup } : {}),
    }));
    if (rows.length === 0) return;

    const isDemo =
      activeTeam.brand.teamId.startsWith('demo_team_') ||
      activeTeam.brand.teamId.startsWith('demo-team-');
    if (isDemo) {
      const nowIso = new Date().toISOString();
      const added = rows[0];
      const nextMember = {
        membershipId: `mem_quick_${Date.now()}`,
        teamId: activeTeam.brand.teamId,
        role: 'ATHLETE' as const,
        squadGroup: added.squadGroup || defaultSquadForImport || 'Varsity',
        eventGroup: quickAddGroup || undefined,
        invitedName: added.invitedName,
        isMinorU18: added.isMinorU18,
        status: 'INVITED' as const,
        sharingTier: 'FULL_STREAMS' as const,
        invitedAt: nowIso,
      };
      const updatedTeam: TeamSummaryWithRole = {
        ...activeTeam,
        totalInvited: activeTeam.totalInvited + 1,
        memberships: [...activeTeam.memberships, nextMember],
      };
      onTeamsUpdated(
        myTeams.map((t) =>
          t.brand.teamId === updatedTeam.brand.teamId ? updatedTeam : t
        ),
        updatedTeam.brand.teamId
      );
      setQuickAddName('');
      onBannerMessage({
        tone: 'success',
        text: `Added ${cleanName} to your roster — copy or text their Magic Join Link below.`,
      });
      return;
    }

    setIsSendingBulk(true);
    onBannerMessage(null);
    try {
      const resp = await fetch(
        `/api/teams/${encodeURIComponent(activeTeam.brand.teamId)}/invites/bulk`,
        {
          method: 'POST',
          credentials: 'include',
          headers: buildThreshSessionHeaders(),
          body: JSON.stringify({
            origin: originUrl,
            rows,
            sendEmailsNow: false,
          }),
        }
      );
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        onBannerMessage({
          tone: 'error',
          text: data.error || 'Failed to add athlete.',
        });
        return;
      }
      const updatedTeam = data.team as TeamSummaryWithRole;
      onTeamsUpdated(
        myTeams.map((t) =>
          t.brand.teamId === updatedTeam.brand.teamId ? updatedTeam : t
        ),
        updatedTeam.brand.teamId
      );
      setQuickAddName('');
      onBannerMessage({
        tone: 'success',
        text: `Added ${cleanName} to your roster with a ready-to-share Magic Join Link.`,
      });
    } catch {
      onBannerMessage({
        tone: 'error',
        text: 'Network error adding athlete.',
      });
    } finally {
      setIsSendingBulk(false);
    }
  };

  const parsedRosterPreview = useMemo(
    () =>
      parseBulkRosterCsvOrText(
        rawRosterInput,
        activeTeam?.brand.orgType || orgType,
        defaultSquadForImport
      ),
    [rawRosterInput, activeTeam?.brand.orgType, orgType, defaultSquadForImport]
  );

  const handleSendBulkInvites = async () => {
    if (!activeTeam || parsedRosterPreview.length === 0) return;
    setIsSendingBulk(true);
    onBannerMessage(null);
    try {
      if (
        activeTeam.brand.teamId.startsWith('demo_') ||
        activeTeam.brand.teamId.startsWith('demo-')
      ) {
        const nowIso = new Date().toISOString();
        const added = parsedRosterPreview.map((row, idx) => ({
          membershipId: `mem-csv-${Date.now()}-${idx}`,
          teamId: activeTeam.brand.teamId,
          role: 'ATHLETE' as const,
          invitedName: row.invitedName,
          invitedEmail: row.invitedEmail,
          invitedPhone: row.invitedPhone,
          squadGroup: row.squadGroup || defaultSquadForImport,
          eventGroup: row.eventGroup,
          graduationYear: row.graduationYear,
          isMinorU18: row.isMinorU18,
          parentGuardianEmail: row.parentGuardianEmail,
          status: 'INVITED' as const,
          invitedAt: nowIso,
          inviteToken: `demo-csv-${Date.now()}-${idx}`,
        }));
        const updatedTeam: TeamSummaryWithRole = {
          ...activeTeam,
          memberships: [...activeTeam.memberships, ...added],
        };
        onTeamsUpdated(
          myTeams.map((t) =>
            t.brand.teamId === updatedTeam.brand.teamId ? updatedTeam : t
          ),
          updatedTeam.brand.teamId
        );
        setRawRosterInput('');
        onBannerMessage({
          tone: 'success',
          text: `Imported ${added.length} athletes from CSV into ${activeTeam.brand.shortName}.`,
        });
        return;
      }
      const resp = await fetch(
        `/api/teams/${encodeURIComponent(activeTeam.brand.teamId)}/invites/bulk`,
        {
          method: 'POST',
          credentials: 'include',
          headers: buildThreshSessionHeaders(),
          body: JSON.stringify({
            origin: originUrl,
            rows: parsedRosterPreview,
            sendEmailsNow: true,
          }),
        }
      );
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        onBannerMessage({
          tone: 'error',
          text: data.error || 'Failed to add roster invites.',
        });
        return;
      }
      const updatedTeam = data.team as TeamSummaryWithRole;
      onTeamsUpdated(
        myTeams.map((t) =>
          t.brand.teamId === updatedTeam.brand.teamId ? updatedTeam : t
        ),
        updatedTeam.brand.teamId
      );
      setRawRosterInput('');
      onBannerMessage({
        tone: 'success',
        text: data.emailedCount > 0
          ? `Added ${data.addedCount} athletes and dispatched ${data.emailedCount} branded invite email(s).`
          : `Added ${data.addedCount} athletes with personalized Magic Join Links ready to copy, text (SMS), or email!`,
      });
    } catch {
      onBannerMessage({
        tone: 'error',
        text: 'Network error sending bulk roster invites.',
      });
    } finally {
      setIsSendingBulk(false);
    }
  };

  return (
    <div className="mr-open-surface p-4 sm:p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h4 className="text-sm font-bold text-ap-ink dark:text-ap-chalk">
            Invite or Import Athletes (CSV, Email or SMS)
          </h4>
          <span
            className={`px-2.5 py-0.5 rounded-full text-2xs font-mono font-bold ${
              resendConfigured ? 'ap-status-prime' : 'ap-status-info'
            }`}
          >
            {resendConfigured
              ? 'Direct Email Active'
              : 'Magic Link, Email & SMS Ready'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenExternalSync && (
            <button
              type="button"
              onClick={onOpenExternalSync}
              className="ap-btn-secondary rounded-full min-h-[44px] sm:!min-h-[36px] px-3.5 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5 text-ap-cobalt dark:text-ap-volt" />
              <span>Athletic.net / TFRRS Sync</span>
            </button>
          )}
          <input
            ref={csvFileInputRef}
            type="file"
            aria-label="Upload roster CSV or text file"
            accept=".csv,.tsv,.txt"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const reader = new FileReader();
              reader.onload = () => setRawRosterInput(String(reader.result || ''));
              reader.readAsText(file);
            }}
          />
          <button
            type="button"
            data-testid="import-roster-csv-btn"
            onClick={() => csvFileInputRef.current?.click()}
            className="ap-btn-secondary rounded-full min-h-[44px] sm:!min-h-[36px] px-3.5 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import Roster CSV</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setRawRosterInput(
                [
                  'Name, Email, Phone, Squad, GradYear, ParentEmail, SeedMark',
                  'Liam OConnor, liam.xc@example.edu, 650-555-0142, Varsity, 2027, parent.oconnor@example.com, 16:48 5K',
                  'Sofia Martinez, sofia.run@example.edu, 650-555-0188, Varsity, 2028, parent.martinez@example.com, 5:09 1600m',
                  'Ethan Patel, ethan.jv@example.edu, 650-555-0194, Junior Varsity, 2029, parent.patel@example.com, 19:15 5K',
                ].join('\n')
              )
            }
            className="ap-btn-secondary rounded-full min-h-[44px] sm:!min-h-[36px] px-3.5 py-1.5 text-xs font-mono cursor-pointer"
          >
            Sample CSV
          </button>
        </div>
      </div>

      <form
        onSubmit={(e) => void handleQuickAddAthlete(e)}
        data-testid="roster-quick-add-form"
        className="flex flex-wrap items-center gap-2 rounded-xl ap-card-inset p-2.5"
      >
        <input
          type="text"
          data-testid="roster-quick-add-name-input"
          value={quickAddName}
          onChange={(e) => setQuickAddName(e.target.value)}
          placeholder="Quick Add 1 Athlete (e.g. Jordan Hayes)"
          aria-label="Quick add single athlete name"
          className="flex-1 min-w-[180px] min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 text-xs font-semibold text-ap-ink dark:text-ap-chalk"
        />
        <select
          aria-label="Quick add athlete event group"
          value={quickAddGroup}
          onChange={(e) => setQuickAddGroup(e.target.value as CoachEventGroup | '')}
          className="min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5 text-xs font-mono text-ap-ink dark:text-ap-chalk"
        >
          <option value="">Any Group</option>
          {COACH_EVENT_GROUP_OPTIONS.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.shortLabel}
            </option>
          ))}
        </select>
        <button
          type="submit"
          data-testid="roster-quick-add-submit-btn"
          disabled={isSendingBulk || !quickAddName.trim()}
          className="ap-btn-primary rounded-full min-h-[44px] sm:!min-h-[36px] px-4 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add</span>
        </button>
      </form>

      <p className="text-2xs text-ap-muted dark:text-ap-muted-dark">
        Or paste a whole list below — <strong>just names (one per line)</strong> works! Emails, phone numbers, and seed times are all optional.
      </p>

      <textarea
        rows={3}
        value={rawRosterInput}
        aria-label="Paste spreadsheet rows or athlete email list for roster import"
        onChange={(e) => setRawRosterInput(e.target.value)}
        placeholder={`Name, Email, Phone, Squad, GradYear, ParentEmail, SeedMark\nMaya Chen, maya@school.edu, 650-555-0119, Varsity, 2027, parent@family.com, 18:05 5K`}
        className="w-full rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] p-3 text-xs font-mono text-ap-ink dark:text-ap-chalk"
      />

      {parsedRosterPreview.length > 0 && (
        <div className="space-y-3">
          <div className="overflow-x-auto rounded-xl border border-[var(--mr-wb-hairline)]">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[var(--mr-wb-inset)] text-2xs font-mono uppercase text-ap-muted dark:text-ap-muted-dark">
                <tr>
                  <th className="py-2 px-3">Athlete</th>
                  <th className="py-2 px-3">Email</th>
                  <th className="py-2 px-3">Phone (SMS)</th>
                  <th className="py-2 px-3">Squad</th>
                  <th className="py-2 px-3">Seed Mark</th>
                  <th className="py-2 px-3">Safeguarding</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--mr-wb-hairline)]">
                {parsedRosterPreview.slice(0, 12).map((row, idx) => (
                  <tr key={`${row.invitedName}-${idx}`}>
                    <td className="py-2 px-3 font-semibold">{row.invitedName}</td>
                    <td className="py-2 px-3 font-mono text-2xs">
                      {row.invitedEmail || '—'}
                    </td>
                    <td className="py-2 px-3 font-mono text-2xs">
                      {row.invitedPhone || '—'}
                    </td>
                    <td className="py-2 px-3">{row.squadGroup}</td>
                    <td className="py-2 px-3 font-mono text-2xs text-emerald-700 dark:text-emerald-300">
                      {row.seedMarkOrFtp || 'Auto'}
                    </td>
                    <td className="py-2 px-3">
                      <div className="flex flex-wrap gap-1">
                        {row.isMinorU18 && (
                          <span className="px-2 py-0.5 rounded-full text-2xs font-mono ap-status-prime">
                            Safe-Sport Shield
                          </span>
                        )}
                        {row.parentGuardianEmail && (
                          <span className="px-2 py-0.5 rounded-full text-2xs font-mono ap-status-info">
                            CC: {row.parentGuardianEmail}
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-mono text-ap-muted dark:text-ap-muted-dark">
              {parsedRosterPreview.length > 12
                ? `Showing 12 of ${parsedRosterPreview.length} preview rows · `
                : ''}
              Ready to import <strong>{parsedRosterPreview.length}</strong> athlete
              {parsedRosterPreview.length === 1 ? '' : 's'} into{' '}
              <strong>{activeTeam.brand.shortName}</strong>
            </span>
            <button
              type="button"
              disabled={isSendingBulk}
              onClick={handleSendBulkInvites}
              className="ap-btn-primary text-xs cursor-pointer"
            >
              {isSendingBulk ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              <span>
                {resendConfigured
                  ? `Import & Email ${parsedRosterPreview.length} Team Invites`
                  : `Import ${parsedRosterPreview.length} Athletes & Generate Magic Links`}
              </span>
            </button>
          </div>
        </div>
      )}

      <TeamRosterExternalReconciler
        activeTeam={activeTeam}
        myTeams={myTeams}
        originUrl={originUrl}
        isDemoTeam={
          activeTeam.brand.teamId.startsWith('demo_') ||
          activeTeam.brand.teamId.startsWith('demo-')
        }
        onTeamsUpdated={onTeamsUpdated}
        onBannerMessage={(msg) => onBannerMessage(msg)}
      />
    </div>
  );
};
