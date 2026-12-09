import React, { useMemo, useRef, useState } from 'react';
import type { TeamSummaryWithRole } from '../../types';
import {
  parseExternalSchoolRosterInput,
  reconcileRosterWithExternalAthletes,
  type ExternalRosterSourcePlatform,
  type RosterReconcileItem,
} from '../../physiology/rosterExternalReconciler';
import { buildThreshSessionHeaders } from '../../utils/teamLifecycleApi';
import { CheckCircle2, Globe, Plus, RefreshCw, Upload, Users } from '../icons/PhosphorIcons';

export interface TeamRosterExternalReconcilerProps {
  activeTeam: TeamSummaryWithRole;
  myTeams: TeamSummaryWithRole[];
  originUrl: string;
  isDemoTeam: boolean;
  onTeamsUpdated: (teams: TeamSummaryWithRole[], nextActiveTeamId?: string | null) => void;
  onBannerMessage: (msg: { tone: 'success' | 'error'; text: string } | null) => void;
}

const SAMPLE_LISTS: Record<ExternalRosterSourcePlatform, string> = {
  ATHLETIC_NET: [
    'Name, GradYear, Gender, BestEventMark, ProfileUrl',
    'Maya Lin, 2027, Women, 1600m 5:04.2, https://www.athletic.net/athlete/11021',
    'Alex Rodriguez, 2027, Men, 400m 50.12, https://www.athletic.net/athlete/11044',
    'Chloe Kim, 2028, Women, High Jump 5-4, https://www.athletic.net/athlete/11092',
    'Marcus Holloway, 2027, Men, Shot Put 46-8, https://www.athletic.net/athlete/11103',
  ].join('\n'),
  MILESPLIT: [
    'Name | Year | Gender | Seed',
    'Elena Vance | 2028 | Women | 3200m 11:22.4',
    'Tyson Brooks | 2027 | Men | 110H 14.92',
    'Nora Callahan | 2029 | Women | Pole Vault 11-6',
  ].join('\n'),
  TFRRS: [
    'Name, Year, Gender, EventMark',
    'Jordan Hayes, So, Men, 800m 1:54.12',
    'Hannah Alvarez, Jr, Women, Discus 44.10m',
    'Devon Price, Fr, Men, Long Jump 7.04m',
  ].join('\n'),
};

export const TeamRosterExternalReconciler: React.FC<TeamRosterExternalReconcilerProps> = ({
  activeTeam,
  myTeams,
  originUrl,
  isDemoTeam,
  onTeamsUpdated,
  onBannerMessage,
}) => {
  const [platform, setPlatform] = useState<ExternalRosterSourcePlatform>('ATHLETIC_NET');
  const [rawExternalInput, setRawExternalInput] = useState<string>('');
  const [isApplying, setIsApplying] = useState(false);
  const [linkedOverrides, setLinkedOverrides] = useState<Record<string, 'LINKED' | 'ADD_NEW'>>({});
  const fileRef = useRef<HTMLInputElement>(null);

  const report = useMemo(() => {
    if (!rawExternalInput.trim()) return null;
    const parsed = parseExternalSchoolRosterInput(rawExternalInput, platform);
    if (parsed.length === 0) return null;
    return reconcileRosterWithExternalAthletes(activeTeam.memberships, parsed, platform);
  }, [rawExternalInput, platform, activeTeam.memberships]);

  const importExternalItems = async (items: RosterReconcileItem[]) => {
    const rows = items
      .filter((i) => Boolean(i.externalAthlete))
      .map((i) => ({
        invitedName: i.externalAthlete!.fullName,
        squadGroup: 'Varsity',
        eventGroup: i.externalAthlete!.eventGroup,
        gradYear: i.externalAthlete!.gradYear,
        seedMarkOrFtp: i.externalAthlete!.bestMarkSummary,
      }));
    if (rows.length === 0) return;

    setIsApplying(true);
    onBannerMessage(null);
    try {
      if (isDemoTeam) {
        const nowIso = new Date().toISOString();
        const addedMemberships = rows.map((row, idx) => ({
          membershipId: `mem-ext-${Date.now()}-${idx}`,
          teamId: activeTeam.brand.teamId,
          role: 'ATHLETE' as const,
          invitedName: row.invitedName,
          squadGroup: row.squadGroup,
          eventGroup: row.eventGroup,
          graduationYear: row.gradYear,
          isMinorU18: false,
          status: 'INVITED' as const,
          invitedAt: nowIso,
          inviteToken: `demo-ext-${Date.now()}-${idx}`,
        }));
        const updatedTeam: TeamSummaryWithRole = {
          ...activeTeam,
          memberships: [...activeTeam.memberships, ...addedMemberships],
        };
        onTeamsUpdated(
          myTeams.map((t) =>
            t.brand.teamId === updatedTeam.brand.teamId ? updatedTeam : t
          ),
          updatedTeam.brand.teamId
        );
        onBannerMessage({
          tone: 'success',
          text: `Reconciled & imported ${rows.length} athlete${rows.length === 1 ? '' : 's'} from ${platform}.`,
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
            rows,
            sendEmailsNow: false,
          }),
        }
      );
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data.team) {
        onBannerMessage({
          tone: 'error',
          text: data.error || 'Could not import reconciled athletes.',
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
      onBannerMessage({
        tone: 'success',
        text: `Imported ${rows.length} missing ${platform} athlete${rows.length === 1 ? '' : 's'} into MeetReady.`,
      });
    } finally {
      setIsApplying(false);
    }
  };

  const applyMatchedMetadataUpdates = async () => {
    if (!report) return;
    const toSync = report.autoMatched.filter(
      (item) =>
        item.localMember &&
        item.externalAthlete &&
        ((!item.localMember.eventGroup && item.externalAthlete.eventGroup) ||
          (!item.localMember.graduationYear && item.externalAthlete.gradYear))
    );
    if (toSync.length === 0) {
      onBannerMessage({
        tone: 'success',
        text: 'All matched athletes already have up-to-date class year and event groups.',
      });
      return;
    }

    const updatedTeam: TeamSummaryWithRole = {
      ...activeTeam,
      memberships: activeTeam.memberships.map((m) => {
        const hit = toSync.find((s) => s.localMember?.membershipId === m.membershipId);
        if (!hit || !hit.externalAthlete) return m;
        return {
          ...m,
          eventGroup: m.eventGroup || hit.externalAthlete.eventGroup,
          graduationYear: m.graduationYear || hit.externalAthlete.gradYear,
        };
      }),
    };
    onTeamsUpdated(
      myTeams.map((t) =>
        t.brand.teamId === updatedTeam.brand.teamId ? updatedTeam : t
      ),
      updatedTeam.brand.teamId
    );
    onBannerMessage({
      tone: 'success',
      text: `Updated event group & class year metadata for ${toSync.length} matched athlete${toSync.length === 1 ? '' : 's'}.`,
    });
  };

  const missingToImport = useMemo(() => {
    if (!report) return [];
    const reviewAsNew = report.needsReview.filter(
      (item) => linkedOverrides[item.id] === 'ADD_NEW'
    );
    return [...report.unmatchedExternal, ...reviewAsNew];
  }, [report, linkedOverrides]);

  return (
    <details
      data-testid="roster-external-reconciler"
      className="pt-2.5 border-t border-[var(--mr-wb-hairline)] space-y-2.5"
    >
      <summary className="cursor-pointer select-none flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-ap-ink dark:text-ap-chalk">
        <span className="inline-flex items-center gap-1.5">
          <Globe className="w-3.5 h-3.5 text-ap-cobalt dark:text-ap-volt" />
          <span>Reconcile Manual / CSV Roster with Athletic.net, MileSplit or TFRRS</span>
        </span>
        <span className="font-mono text-2xs font-medium text-ap-muted dark:text-ap-muted-dark">
          Prevent duplicates &amp; import missing athletes
        </span>
      </summary>

      <div className="pt-2 space-y-2.5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div role="group" aria-label="Official roster source" className="mr-pill-group">
            {(
              [
                { id: 'ATHLETIC_NET', label: 'Athletic.net' },
                { id: 'MILESPLIT', label: 'MileSplit' },
                { id: 'TFRRS', label: 'TFRRS' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                data-testid={`reconcile-platform-${opt.id}`}
                aria-pressed={platform === opt.id}
                onClick={() => setPlatform(opt.id)}
                className="mr-pill-btn min-h-[44px] sm:min-h-[32px] cursor-pointer"
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <input
              ref={fileRef}
              type="file"
              accept=".csv,.tsv,.txt"
              aria-label="Upload external roster file"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = () => setRawExternalInput(String(reader.result || ''));
                reader.readAsText(file);
              }}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="ap-btn-secondary rounded-full min-h-[44px] sm:!min-h-[32px] px-3 text-2xs font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <Upload className="w-3 h-3" />
              <span>Load Export CSV</span>
            </button>
            <button
              type="button"
              data-testid="reconcile-load-sample-btn"
              onClick={() => setRawExternalInput(SAMPLE_LISTS[platform])}
              className="ap-btn-secondary rounded-full min-h-[44px] sm:!min-h-[32px] px-3 text-2xs font-mono cursor-pointer"
            >
              Load Sample School List
            </button>
          </div>
        </div>

        <textarea
          rows={3}
          data-testid="reconcile-external-textarea"
          value={rawExternalInput}
          onChange={(e) => setRawExternalInput(e.target.value)}
          placeholder={`Paste ${platform} school roster CSV or table rows (Name, GradYear, Gender, EventMark)...`}
          className="w-full rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] p-2.5 font-mono text-2xs text-ap-ink dark:text-ap-chalk"
        />

        {report && (
          <div data-testid="reconcile-report-summary" className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl ap-card-inset px-3 py-2 font-mono text-2xs">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-emerald-700 dark:text-emerald-300 font-semibold inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{report.autoMatched.length} Auto-Matched</span>
                </span>
                <span className="text-amber-700 dark:text-amber-300 font-semibold">
                  {report.needsReview.length} Needs Review
                </span>
                <span className="text-[#B83A24] dark:text-[#FCA5A5] font-semibold">
                  {report.unmatchedExternal.length} Missing from MeetReady
                </span>
                <span className="text-ap-muted dark:text-ap-muted-dark">
                  {report.localOnly.length} MeetReady Only
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {report.autoMatched.length > 0 && (
                  <button
                    type="button"
                    data-testid="reconcile-apply-metadata-btn"
                    onClick={() => void applyMatchedMetadataUpdates()}
                    className="ap-btn-secondary rounded-full min-h-[36px] px-3 text-2xs font-semibold cursor-pointer"
                  >
                    Sync Matched Metadata
                  </button>
                )}
                {missingToImport.length > 0 && (
                  <button
                    type="button"
                    data-testid="reconcile-import-missing-btn"
                    disabled={isApplying}
                    onClick={() => void importExternalItems(missingToImport)}
                    className="ap-btn-primary rounded-full min-h-[36px] px-3 text-2xs font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    {isApplying ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Plus className="w-3.5 h-3.5" />
                    )}
                    <span>Import {missingToImport.length} Missing Athletes</span>
                  </button>
                )}
              </div>
            </div>

            {report.needsReview.length > 0 && (
              <div className="space-y-1.5">
                <div className="font-mono text-2xs uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
                  Possible Name Matches ({report.needsReview.length})
                </div>
                {report.needsReview.map((item) => {
                  const status = linkedOverrides[item.id];
                  return (
                    <div
                      key={item.id}
                      className="rounded-xl border border-[var(--mr-wb-hairline)] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-2xs"
                    >
                      <div>
                        <span className="font-semibold text-ap-ink dark:text-ap-chalk">
                          {item.localMember?.invitedName}
                        </span>
                        <span className="mx-1.5 text-ap-muted">↔</span>
                        <span className="font-semibold ap-text-brand">
                          {item.externalAthlete?.fullName}
                        </span>
                        <span className="ml-2 font-mono text-ap-muted dark:text-ap-muted-dark">
                          ({Math.round(item.score * 100)}% · {item.matchReasons.join(', ')})
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setLinkedOverrides((prev) => ({ ...prev, [item.id]: 'LINKED' }))
                          }
                          className={`rounded-full px-2.5 py-1 font-semibold cursor-pointer ${
                            status === 'LINKED'
                              ? 'ap-status-prime'
                              : 'bg-[var(--mr-wb-inset)] text-ap-ink dark:text-ap-chalk'
                          }`}
                        >
                          {status === 'LINKED' ? 'Linked ✓' : 'Link Match'}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setLinkedOverrides((prev) => ({ ...prev, [item.id]: 'ADD_NEW' }))
                          }
                          className={`rounded-full px-2.5 py-1 font-semibold cursor-pointer ${
                            status === 'ADD_NEW'
                              ? 'ap-status-caution'
                              : 'bg-[var(--mr-wb-inset)] text-ap-muted dark:text-ap-muted-dark'
                          }`}
                        >
                          Import Separate
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {report.unmatchedExternal.length > 0 && (
              <div className="space-y-1">
                <div className="font-mono text-2xs uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark flex items-center gap-1">
                  <Users className="w-3 h-3" />
                  <span>Found on {platform} · Missing on MeetReady ({report.unmatchedExternal.length})</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {report.unmatchedExternal.map((item) => (
                    <span
                      key={item.id}
                      className="rounded-full bg-[var(--mr-wb-inset)] px-2.5 py-1 text-2xs text-ap-ink dark:text-ap-chalk"
                    >
                      {item.externalAthlete?.fullName}
                      {item.externalAthlete?.gradYear ? ` '${String(item.externalAthlete.gradYear).slice(-2)}` : ''}
                      {item.externalAthlete?.eventGroup ? ` · ${item.externalAthlete.eventGroup}` : ''}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </details>
  );
};
