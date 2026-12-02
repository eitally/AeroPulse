import React, { useEffect, useId, useRef, useState } from 'react';
import {
  Activity,
  Calendar,
  ExternalLink,
  Globe,
  HelpCircle,
  Layers,
  Shield,
  Target,
  Users,
  X,
} from '../icons/PhosphorIcons';
import { useModalDialog } from '../../hooks/useModalDialog';
import {
  getSavedTextScale,
  setSavedTextScale,
  type MeetReadyTextScale,
} from '../../utils/textScale';
import {
  applyTeamSchoolTheme,
  SCHOOL_ACCENT_PRESETS,
} from '../../utils/teamThemeEngine';
import { buildThreshSessionHeaders } from '../../utils/teamLifecycleApi';
import { ActionTooltip } from '../ui/ActionTooltip';
import type {
  CoachComplexityTier,
  TeamProgramDiscipline,
  TeamSummaryWithRole,
} from '../../types';

const SCHOOL_ACCENT_STORAGE_KEY = 'meetready_school_accent_v1';

function readSavedSchoolAccent(teamId?: string | null): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SCHOOL_ACCENT_STORAGE_KEY);
    if (!raw) return null;
    if (raw.startsWith('{')) {
      const map = JSON.parse(raw) as Record<string, string>;
      return (teamId && map[teamId]) || map.default || null;
    }
    return raw;
  } catch {
    return null;
  }
}

function saveSchoolAccentLocally(hex: string, teamId?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(SCHOOL_ACCENT_STORAGE_KEY);
    let map: Record<string, string> = {};
    if (raw && raw.startsWith('{')) {
      map = JSON.parse(raw) as Record<string, string>;
    }
    map.default = hex;
    if (teamId) map[teamId] = hex;
    window.localStorage.setItem(SCHOOL_ACCENT_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore quota errors
  }
}

export interface CoachDeskDrawerProps {
  isOpen: boolean;
  inline?: boolean;
  onClose: () => void;
  activeTeam: TeamSummaryWithRole | null;
  myTeams: TeamSummaryWithRole[];
  activeTeamId: string | null;
  isDemoTeam?: boolean;
  onSelectActiveTeam: (teamId: string | null) => void;
  onTeamsUpdated?: (teams: TeamSummaryWithRole[], nextActiveTeamId?: string | null) => void;
  onOpenExpandToTrack?: () => void;
  onSetDemoProgramDiscipline?: (next: TeamProgramDiscipline) => void;
  complexityTier: CoachComplexityTier;
  onSetComplexityTier: (tier: CoachComplexityTier) => void;
  onOpenWizard: () => void;
  onOpenCohortPlanBuilder: () => void;
  onOpenExternalSync: () => void;
  onOpenDistrictOverview?: () => void;
  onOpenCoachGuide?: () => void;
  onOpenTeamStaffTab: () => void;
  onOpenProfileModal?: () => void;
}

export const CoachDeskDrawer: React.FC<CoachDeskDrawerProps> = ({
  isOpen,
  inline = false,
  onClose,
  activeTeam,
  myTeams,
  activeTeamId,
  isDemoTeam = false,
  onSelectActiveTeam,
  onTeamsUpdated,
  onOpenExpandToTrack,
  onSetDemoProgramDiscipline,
  complexityTier,
  onSetComplexityTier,
  onOpenWizard,
  onOpenCohortPlanBuilder,
  onOpenExternalSync,
  onOpenDistrictOverview,
  onOpenCoachGuide,
  onOpenTeamStaffTab,
  onOpenProfileModal,
}) => {
  const headingId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const [textScale, setTextScale] = useState<MeetReadyTextScale>(() => getSavedTextScale());
  const [schoolAccentHex, setSchoolAccentHex] = useState<string>(
    () =>
      readSavedSchoolAccent(activeTeam?.brand.teamId) ||
      activeTeam?.brand.primaryHex ||
      SCHOOL_ACCENT_PRESETS[0].lightHex
  );

  useEffect(() => {
    const saved = readSavedSchoolAccent(activeTeam?.brand.teamId);
    const resolved = saved || activeTeam?.brand.primaryHex || SCHOOL_ACCENT_PRESETS[0].lightHex;
    setSchoolAccentHex(resolved);
    applyTeamSchoolTheme(resolved);
  }, [activeTeam?.brand.teamId, activeTeam?.brand.primaryHex]);

  const handleSelectTextScale = (next: MeetReadyTextScale) => {
    setTextScale(next);
    setSavedTextScale(next);
  };

  const handleSelectSchoolAccent = (hex: string) => {
    setSchoolAccentHex(hex);
    applyTeamSchoolTheme(hex);
    saveSchoolAccentLocally(hex, activeTeam?.brand.teamId);

    if (activeTeam) {
      const updatedTeam: TeamSummaryWithRole = {
        ...activeTeam,
        brand: {
          ...activeTeam.brand,
          primaryHex: hex,
        },
      };
      if (onTeamsUpdated) {
        onTeamsUpdated(
          myTeams.map((t) =>
            t.brand.teamId === updatedTeam.brand.teamId ? updatedTeam : t
          ),
          updatedTeam.brand.teamId
        );
      }
      const isDemo =
        activeTeam.brand.teamId.startsWith('demo_') ||
        activeTeam.brand.teamId.startsWith('demo-');
      if (!isDemo && typeof fetch === 'function') {
        void fetch(`/api/teams/${encodeURIComponent(activeTeam.brand.teamId)}`, {
          method: 'PUT',
          credentials: 'include',
          headers: buildThreshSessionHeaders(),
          body: JSON.stringify({
            name: activeTeam.brand.name,
            shortName: activeTeam.brand.shortName,
            mascotOrMotto: activeTeam.brand.mascotOrMotto || '',
            orgType: activeTeam.brand.orgType,
            primarySport: activeTeam.brand.primarySport,
            primaryHex: hex,
            secondaryHex: activeTeam.brand.secondaryHex,
            defaultSafeSportShield: activeTeam.brand.defaultSafeSportShield,
            enableParentGuardianCc: activeTeam.brand.enableParentGuardianCc,
            coachDisplayName: activeTeam.brand.coachDisplayName,
          }),
        })
          .then(async (resp) => {
            if (!resp.ok || !onTeamsUpdated) return;
            const data = (await resp.json().catch(() => ({}))) as {
              ok?: boolean;
              team?: TeamSummaryWithRole;
            };
            if (data.ok && data.team) {
              onTeamsUpdated(
                myTeams.map((t) =>
                  t.brand.teamId === data.team!.brand.teamId ? data.team! : t
                ),
                data.team.brand.teamId
              );
            }
          })
          .catch(() => {
            // Local persistence already succeeded
          });
      }
    }
  };

  useModalDialog({
    isOpen: isOpen && !inline,
    onClose,
    dialogRef,
  });

  if (!isOpen) return null;

  const canSeeDistrictOverview = Boolean(
    onOpenDistrictOverview &&
      myTeams.some((t) => t.myRole === 'HEAD_COACH' || t.myRole === 'ORG_ADMIN')
  );

  const deskContent = (
    <>
        <div className="px-4 py-3 border-b border-ap-frame/15 dark:border-ap-edge-dark flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 id={headingId} className="text-sm sm:text-base font-extrabold tracking-tight truncate">
              Coach Desk &amp; Team Admin
            </h2>
            <p className="text-2xs text-ap-muted dark:text-ap-muted-dark truncate">
              Setup, imports, school colors, season blocks, and governance
            </p>
          </div>
          {!inline && (
            <button
              type="button"
              aria-label="Close Coach Desk"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] rounded-xl ap-card-inset inline-flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className={inline ? 'p-4 space-y-4 text-xs max-w-3xl' : 'flex-1 overflow-y-auto p-4 space-y-4 text-xs'}>
          {myTeams.length > 0 && (
            <div className="rounded-xl ap-card-inset p-3 space-y-1.5">
              <label className="block text-2xs font-mono uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark font-bold">
                Active Team / Workspace
              </label>
              <select
                value={activeTeamId || ''}
                onChange={(e) => {
                  onSelectActiveTeam(e.target.value || null);
                  onClose();
                }}
                aria-label="Select Team in Coach Workspace"
                className="w-full min-h-[44px] rounded-xl border border-ap-frame/25 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-3 text-xs font-semibold text-ap-ink dark:text-ap-chalk"
              >
                {myTeams.map((t) => (
                  <option key={t.brand.teamId} value={t.brand.teamId}>
                    {t.brand.name} ({t.brand.joinCode})
                  </option>
                ))}
                <option value="">Personal Mode</option>
              </select>
            </div>
          )}

          {activeTeam &&
            (isDemoTeam ||
              (activeTeam.brand.programDiscipline === 'CROSS_COUNTRY' &&
                (activeTeam.myRole === 'HEAD_COACH' || activeTeam.myRole === 'ORG_ADMIN'))) && (
              <div
                data-testid="desk-program-discipline-card"
                className="rounded-xl ap-card-inset p-3 space-y-2.5 border border-ap-frame/15 dark:border-ap-edge-dark"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <span className="text-2xs font-mono uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark font-bold block">
                      Season &amp; Program Scope
                    </span>
                    <span className="text-xs font-extrabold text-ap-ink dark:text-ap-chalk">
                      {activeTeam.brand.programDiscipline === 'CROSS_COUNTRY'
                        ? 'Cross Country Program'
                        : activeTeam.brand.programDiscipline === 'TRACK_FIELD'
                          ? 'Track & Field Program'
                          : 'Cross Country + Track & Field Program'}
                    </span>
                  </div>
                  {isDemoTeam &&
                    onSetDemoProgramDiscipline &&
                    activeTeam.brand.programDiscipline !== 'CROSS_COUNTRY' && (
                      <button
                        type="button"
                        data-testid="demo-program-mode-xc"
                        onClick={() => onSetDemoProgramDiscipline('CROSS_COUNTRY')}
                        className="min-h-9 px-3 rounded-lg ap-btn-secondary text-xs font-bold cursor-pointer shrink-0"
                      >
                        Preview XC-Only Workspace
                      </button>
                    )}
                </div>

                {activeTeam.brand.programDiscipline === 'CROSS_COUNTRY' &&
                  onOpenExpandToTrack &&
                  (activeTeam.myRole === 'HEAD_COACH' || activeTeam.myRole === 'ORG_ADMIN') && (
                    <div className="pt-2 border-t border-ap-frame/15 dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
                      <p className="text-2xs text-ap-muted dark:text-ap-muted-dark flex-1 min-w-44">
                        Ready for winter or spring Track? Roll XC runners into Distance, batch-mark spring-sport athletes Off-Season, and optionally invite your school&apos;s Track Head Coach.
                      </p>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          data-testid="desk-expand-to-track-btn"
                          onClick={onOpenExpandToTrack}
                          className="min-h-10 px-3.5 rounded-lg bg-[#1E4D36] text-[#F6F3EC] text-xs font-bold cursor-pointer"
                        >
                          Expand to Track &amp; Field →
                        </button>
                        {isDemoTeam && onSetDemoProgramDiscipline && (
                          <button
                            type="button"
                            data-testid="demo-program-mode-combined"
                            onClick={() => onSetDemoProgramDiscipline('XC_AND_TRACK')}
                            className="text-2xs font-semibold text-ap-muted dark:text-ap-muted-dark hover:underline cursor-pointer"
                          >
                            Reset Demo
                          </button>
                        )}
                      </div>
                    </div>
                  )}
              </div>
            )}

          <div className="rounded-xl ap-card-inset p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold">
                <Activity className="w-3.5 h-3.5 ap-text-brand" />
                <span>Physiology &amp; Pro Metrics</span>
              </span>
              <span className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                {complexityTier === 'PRO' ? 'Pro Mode' : 'Simple Mode'}
              </span>
            </div>
            <p className="text-2xs text-ap-muted dark:text-ap-muted-dark">
              Show CTL / HRV / TSB telemetry badges &amp; Track Physics drawers or keep trackside views minimal.
            </p>
            <div
              role="group"
              aria-label="Coach Workspace Complexity"
              className="grid grid-cols-2 gap-1 p-1 rounded-xl liquid-capsule-track text-xs font-semibold"
            >
              <ActionTooltip tip="Plain clipboard language — hides CTL, TSB, D', VDOT, and TSS formulas for fast trackside scanning.">
                <button
                  type="button"
                  data-testid="coach-complexity-essentials"
                  aria-pressed={complexityTier === 'ESSENTIALS'}
                  onClick={() => onSetComplexityTier('ESSENTIALS')}
                  className={`min-h-[44px] sm:min-h-[36px] px-3 py-1 rounded-lg cursor-pointer transition-colors ${
                    complexityTier === 'ESSENTIALS'
                      ? 'liquid-capsule-active text-ap-ink dark:text-white font-bold'
                      : 'text-ap-ink dark:text-ap-chalk'
                  }`}
                >
                  Simple
                </button>
              </ActionTooltip>
              <ActionTooltip tip="Full sports-science telemetry — displays CTL/TSB load badges, D' balance, CV pace zones, and TSS estimates.">
                <button
                  type="button"
                  data-testid="coach-complexity-pro"
                  aria-pressed={complexityTier === 'PRO'}
                  onClick={() => onSetComplexityTier('PRO')}
                  className={`min-h-[44px] sm:min-h-[36px] px-3 py-1 rounded-lg cursor-pointer transition-colors ${
                    complexityTier === 'PRO'
                      ? 'liquid-capsule-active text-ap-ink dark:text-white font-bold'
                      : 'text-ap-ink dark:text-ap-chalk'
                  }`}
                >
                  Pro Metrics
                </button>
              </ActionTooltip>
            </div>
          </div>

          <div className="rounded-xl ap-card-inset p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold">
                <span>Text Size (Trackside Readability)</span>
              </span>
              <span className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                {textScale === 'large' ? 'Large (112%)' : 'Standard'}
              </span>
            </div>
            <p className="text-2xs text-ap-muted dark:text-ap-muted-dark">
              Scale all buttons, roster rows, and splits larger for quick reading in outdoor sunlight.
            </p>
            <div
              role="group"
              aria-label="Text Size Preference"
              className="grid grid-cols-2 gap-1 p-1 rounded-xl liquid-capsule-track text-xs font-semibold"
            >
              <ActionTooltip tip="Default comfortable desktop & mobile sizing (100%).">
                <button
                  type="button"
                  data-testid="text-scale-standard-btn"
                  aria-pressed={textScale === 'standard'}
                  onClick={() => handleSelectTextScale('standard')}
                  className={`min-h-[44px] sm:min-h-[36px] px-3 py-1 rounded-lg cursor-pointer transition-colors ${
                    textScale === 'standard'
                      ? 'liquid-capsule-active text-ap-ink dark:text-white font-bold'
                      : 'text-ap-ink dark:text-ap-chalk'
                  }`}
                >
                  Standard
                </button>
              </ActionTooltip>
              <ActionTooltip tip="Enlarges text across the entire workspace by 12.5% for easy arm's-length reading at the track.">
                <button
                  type="button"
                  data-testid="text-scale-large-btn"
                  aria-pressed={textScale === 'large'}
                  onClick={() => handleSelectTextScale('large')}
                  className={`min-h-[44px] sm:min-h-[36px] px-3 py-1 rounded-lg cursor-pointer transition-colors ${
                    textScale === 'large'
                      ? 'liquid-capsule-active text-ap-ink dark:text-white font-bold'
                      : 'text-ap-ink dark:text-ap-chalk'
                  }`}
                >
                  Large (Trackside)
                </button>
              </ActionTooltip>
            </div>
          </div>

          <div className="rounded-xl ap-card-inset p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold">School Color Theme</span>
              <span className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                1 Primary Accent
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {SCHOOL_ACCENT_PRESETS.map((preset) => {
                const active = schoolAccentHex.toLowerCase() === preset.lightHex.toLowerCase();
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`school-accent-preset-${preset.id}`}
                    aria-pressed={active}
                    onClick={() => handleSelectSchoolAccent(preset.lightHex)}
                    className={`min-h-[44px] sm:min-h-[36px] px-2.5 rounded-lg text-2xs font-semibold inline-flex items-center gap-1.5 cursor-pointer border ${
                      active
                        ? 'bg-ap-ink text-ap-chalk dark:bg-ap-chalk dark:text-ap-ink border-transparent'
                        : 'bg-white dark:bg-ap-carbon border-ap-frame/20 dark:border-ap-edge-dark text-ap-ink dark:text-ap-chalk'
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: preset.lightHex }}
                    />
                    <span>{preset.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-2xs font-mono uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark font-bold px-1">
              Season Planning &amp; External Sync
            </div>

            <button
              type="button"
              data-testid="coach-open-cohort-plan-builder"
              onClick={() => {
                onClose();
                onOpenCohortPlanBuilder();
              }}
              className="w-full min-h-[46px] px-3.5 py-2 rounded-xl ap-btn-secondary flex items-center justify-between gap-2 text-xs font-semibold cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                <Target className="w-4 h-4 ap-text-brand" />
                <span>Build Cohort Season Plan</span>
              </span>
              <span className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                12-Week Arc →
              </span>
            </button>

            <button
              type="button"
              data-testid="coach-open-external-sync-btn"
              onClick={() => {
                onClose();
                onOpenExternalSync();
              }}
              className="w-full min-h-[46px] px-3.5 py-2 rounded-xl ap-btn-secondary flex items-center justify-between gap-2 text-xs font-semibold cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                <Globe className="w-4 h-4 ap-text-brand" weight="duotone" />
                <span>Athletic.net / TFRRS Sync</span>
              </span>
              <span className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                Roster &amp; PRs →
              </span>
            </button>
          </div>

          <div className="space-y-2">
            <div className="text-2xs font-mono uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark font-bold px-1">
              Program Setup, Billing &amp; Governance
            </div>

            <button
              type="button"
              data-testid="coach-desk-open-team-admin-btn"
              onClick={() => {
                onClose();
                onOpenTeamStaffTab();
              }}
              className="w-full min-h-[46px] px-3.5 py-2 rounded-xl ap-btn-secondary flex items-center justify-between gap-2 text-xs font-semibold cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                <Users className="w-4 h-4 ap-text-brand" />
                <span>Branding, QR Poster, PO &amp; Staff</span>
              </span>
              <span className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                Team →
              </span>
            </button>

            <button
              type="button"
              data-testid="coach-open-wizard-btn"
              onClick={() => {
                onClose();
                onOpenWizard();
              }}
              className="w-full min-h-[46px] px-3.5 py-2 rounded-xl ap-btn-secondary flex items-center justify-between gap-2 text-xs font-semibold cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                <Calendar className="w-4 h-4 ap-text-brand" />
                <span>60s Squad Setup Wizard</span>
              </span>
              <span className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                {activeTeam ? activeTeam.brand.joinCode : 'New Team'}
              </span>
            </button>

            {canSeeDistrictOverview && (
              <button
                type="button"
                data-testid="coach-open-district-ad-btn"
                onClick={() => {
                  onClose();
                  onOpenDistrictOverview?.();
                }}
                className="w-full min-h-[46px] px-3.5 py-2 rounded-xl ap-btn-secondary flex items-center justify-between gap-2 text-xs font-semibold cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <Layers className="w-4 h-4 ap-text-brand" />
                  <span>District Overview</span>
                </span>
                <span className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                  AD Rollup →
                </span>
              </button>
            )}

            {onOpenCoachGuide && (
              <button
                type="button"
                data-testid="coach-open-guide-btn"
                onClick={() => {
                  onClose();
                  onOpenCoachGuide();
                }}
                className="w-full min-h-[46px] px-3.5 py-2 rounded-xl ap-btn-secondary flex items-center justify-between gap-2 text-xs font-semibold cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <HelpCircle className="w-4 h-4 ap-text-brand" />
                  <span>Illustrated Coach Guide</span>
                </span>
                <span className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                  Help →
                </span>
              </button>
            )}

            {onOpenProfileModal && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenProfileModal();
                }}
                className="w-full min-h-[46px] px-3.5 py-2 rounded-xl ap-card-inset flex items-center justify-between gap-2 text-xs font-semibold cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <Shield className="w-4 h-4 ap-text-brand" />
                  <span>Coach / Athlete Zones &amp; Profile</span>
                </span>
                <span className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                  Profile →
                </span>
              </button>
            )}

            <a
              href="mailto:support@meetready.app?subject=MeetReady%20Coach%20Support"
              data-testid="coach-desk-support-link"
              className="w-full min-h-[46px] px-3.5 py-2 rounded-xl ap-card-inset flex items-center justify-between gap-2 text-xs font-semibold hover:underline"
            >
              <span className="inline-flex items-center gap-2">
                <HelpCircle className="w-4 h-4 ap-text-brand" />
                <span>Support (support@meetready.app)</span>
              </span>
              <ExternalLink className="w-3.5 h-3.5 text-ap-muted dark:text-ap-muted-dark shrink-0" />
            </a>
          </div>
        </div>
    </>
  );

  if (inline) {
    return (
      <section
        data-testid="coach-desk-drawer"
        aria-labelledby={headingId}
        className="rounded-2xl liquid-glass text-ap-ink dark:text-ap-chalk overflow-hidden"
      >
        {deskContent}
      </section>
    );
  }

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={headingId}
      tabIndex={-1}
      data-testid="coach-desk-drawer"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex justify-end bg-black/60"
    >
      <div className="w-full max-w-md h-full bg-ap-chalk dark:bg-ap-obsidian text-ap-ink dark:text-ap-chalk border-l border-ap-frame/20 dark:border-ap-edge-dark shadow-2xl flex flex-col overflow-hidden">
        {deskContent}
      </div>
    </div>
  );
};
