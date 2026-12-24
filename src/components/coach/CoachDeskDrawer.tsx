import React, { useEffect, useId, useRef, useState } from 'react';
import {
  Activity,
  Calendar,
  ChevronDown,
  ChevronUp,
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
import { DESIGN_THEME_LIST } from '../../utils/designThemeEngine';
import { useOptionalSessionAuth, type SessionAuthContextValue } from '../../contexts/SessionAuthContext';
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
  const sessionAuth: Partial<SessionAuthContextValue> = useOptionalSessionAuth() ?? {};
  const {
    designTheme = 'sunlit',
    onSelectDesignTheme,
    sundownPolicy,
    onSelectSundownPolicy,
    sunsetLabel12h = '6:30 PM',
  } = sessionAuth;
  const [textScale, setTextScale] = useState<MeetReadyTextScale>(() => getSavedTextScale());
  const [showAppearance, setShowAppearance] = useState<boolean>(false);
  const [schoolAccentHex, setSchoolAccentHex] = useState<string>(
    () =>
      readSavedSchoolAccent(activeTeam?.brand.teamId) ||
      activeTeam?.brand.primaryHex ||
      SCHOOL_ACCENT_PRESETS[0].lightHex
  );

  useEffect(() => {
    const saved = readSavedSchoolAccent(activeTeam?.brand.teamId);
    const brandHex = saved || activeTeam?.brand.primaryHex || null;
    setSchoolAccentHex(brandHex || SCHOOL_ACCENT_PRESETS[0].lightHex);
    applyTeamSchoolTheme(brandHex);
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
        <div
          className={
            inline
              ? 'px-0.5 pt-0.5 md:px-1 md:pt-1 flex flex-wrap items-center justify-between gap-2.5 md:gap-3'
              : 'px-4 py-3 border-b border-[var(--mr-wb-hairline)] flex items-center justify-between gap-2'
          }
        >
          <div className="min-w-0 flex-1">
            <h2
              id={headingId}
              className={
                inline
                  ? 'font-sans font-bold tracking-[-0.02em] text-lg sm:text-2xl leading-tight text-ap-ink dark:text-ap-chalk truncate'
                  : 'text-sm sm:text-base font-bold tracking-tight truncate'
              }
            >
              Coach Desk
            </h2>
            <p className="text-xs text-ap-muted dark:text-ap-muted-dark truncate mt-0.5">
              Setup, imports, coach guide, and appearance
            </p>
          </div>
          {!inline && (
            <button
              type="button"
              aria-label="Close Coach Desk"
              onClick={onClose}
              className="mr-action-quiet rounded-full min-h-[44px] min-w-[44px] inline-flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div
          className={
            inline
              ? 'grid grid-cols-1 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] gap-4 lg:gap-5 items-start text-xs pb-24 md:pb-6'
              : 'flex-1 overflow-y-auto overscroll-contain p-4 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] space-y-5 text-xs'
          }
        >
          {/* LEFT SURFACE: Workspace, Themes, School Colors & Readability */}
          <div
            className={
              inline
                ? 'mr-mobile-flat-card md:mr-open-surface px-0.5 py-1 md:p-6 space-y-4 md:space-y-5 min-w-0'
                : 'space-y-4 min-w-0'
            }
          >
            {myTeams.length > 0 && (
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-ap-ink dark:text-ap-chalk">
                  Active Team / Workspace
                </label>
                <select
                  value={activeTeamId || ''}
                  onChange={(e) => {
                    onSelectActiveTeam(e.target.value || null);
                    onClose();
                  }}
                  aria-label="Select Team in Coach Workspace"
                  className="w-full min-h-[44px] sm:min-h-[40px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3.5 text-xs font-semibold text-ap-ink dark:text-ap-chalk cursor-pointer"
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
                  className="mr-mobile-flat-card md:rounded-2xl md:bg-[var(--mr-wb-inset)]/60 py-2.5 px-0.5 md:p-4 space-y-2.5 border-b border-[var(--mr-wb-hairline)] md:border-b-0"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <span className="text-2xs font-medium text-ap-muted dark:text-ap-muted-dark block">
                        Season &amp; Program Scope
                      </span>
                      <span className="text-xs font-bold text-ap-ink dark:text-ap-chalk">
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
                          className="ap-btn-secondary rounded-full !min-h-[44px] sm:!min-h-[36px] px-3.5 text-xs font-semibold cursor-pointer shrink-0"
                        >
                          Preview XC-Only Workspace
                        </button>
                      )}
                  </div>

                  {activeTeam.brand.programDiscipline === 'CROSS_COUNTRY' &&
                    onOpenExpandToTrack &&
                    (activeTeam.myRole === 'HEAD_COACH' || activeTeam.myRole === 'ORG_ADMIN') && (
                      <div className="pt-2.5 border-t border-[var(--mr-wb-hairline)] flex flex-wrap items-center justify-between gap-2">
                        <p className="text-2xs text-ap-muted dark:text-ap-muted-dark flex-1 min-w-44">
                          Ready for winter or spring Track? Roll XC runners into Distance, batch-mark spring-sport athletes Off-Season, and optionally invite your school&apos;s Track Head Coach.
                        </p>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            data-testid="desk-expand-to-track-btn"
                            onClick={onOpenExpandToTrack}
                            className="ap-btn-primary rounded-full !min-h-[44px] sm:!min-h-[40px] px-4 text-xs font-bold cursor-pointer"
                          >
                            Expand to Track &amp; Field
                          </button>
                          {isDemoTeam && onSetDemoProgramDiscipline && (
                            <button
                              type="button"
                              data-testid="demo-program-mode-combined"
                              onClick={() => onSetDemoProgramDiscipline('XC_AND_TRACK')}
                              className="mr-action-quiet rounded-full min-h-[44px] sm:min-h-0 text-2xs text-ap-muted dark:text-ap-muted-dark px-3 py-1 cursor-pointer"
                            >
                              Reset Demo
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                </div>
              )}

            {/* Closed-by-default Appearance & Metrics Disclosure */}
            <div className="pt-2 border-t border-[var(--mr-wb-hairline)]">
              <button
                type="button"
                data-testid="desk-appearance-metrics-toggle"
                aria-expanded={showAppearance}
                onClick={() => setShowAppearance((prev) => !prev)}
                className="w-full min-h-[48px] px-1 md:px-2 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-black/[0.025] dark:hover:bg-white/[0.03] rounded-xl transition-colors"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-ap-ink dark:text-ap-chalk">
                    Appearance &amp; Metrics
                  </div>
                  <div className="text-2xs text-ap-muted dark:text-ap-muted-dark truncate">
                    Themes, school colors, text size, and pro metrics
                  </div>
                </div>
                {showAppearance ? (
                  <ChevronUp className="w-4 h-4 text-ap-muted dark:text-ap-muted-dark shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-ap-muted dark:text-ap-muted-dark shrink-0" />
                )}
              </button>

              {showAppearance && (
                <div className="pt-2 space-y-4">
            {/* 5 Curated Modern Design Themes Gallery (Full Parity with Athlete Settings) */}
            {onSelectDesignTheme && (
              <div className="space-y-2">
                <div>
                  <div className="text-xs font-semibold text-ap-ink dark:text-ap-chalk">
                    Design Theme
                  </div>
                  <div className="text-2xs text-ap-muted dark:text-ap-muted-dark">
                    Fresh open-canvas atmosphere across Coach, Team, and Athlete views
                  </div>
                </div>
                <div className="divide-y divide-[var(--mr-wb-hairline)] md:divide-y-0 md:grid md:grid-cols-2 lg:grid-cols-3 md:gap-2">
                  {DESIGN_THEME_LIST.map((theme) => {
                    const active = designTheme === theme.id;
                    return (
                      <button
                        key={theme.id}
                        type="button"
                        data-testid={`desk-design-theme-${theme.id}`}
                        aria-pressed={active}
                        onClick={() => onSelectDesignTheme(theme.id)}
                        className={`w-full min-h-[46px] text-left px-1.5 py-2.5 md:p-3 rounded-none md:rounded-2xl flex md:block items-center justify-between gap-3 transition-colors cursor-pointer ${
                          active
                            ? 'bg-[var(--mr-wb-inset)]/60 md:ring-2 md:ring-[var(--ap-school-accent)] md:bg-[var(--mr-wb-inset)]/70'
                            : 'md:bg-[var(--mr-wb-inset)]/40 hover:bg-[var(--mr-wb-inset)]/60 md:hover:bg-[var(--mr-wb-inset)]/80'
                        }`}
                      >
                        <div className="text-xs font-semibold text-ap-ink dark:text-ap-chalk md:order-2 md:mt-1.5">
                          {theme.name}
                        </div>
                        <div className="flex items-center justify-between gap-2 md:order-1">
                          <div className="flex items-center gap-1">
                            {theme.previewSwatches.map((hex, i) => (
                              <span
                                key={i}
                                className="w-3.5 h-3.5 rounded-full"
                                style={{ backgroundColor: hex }}
                              />
                            ))}
                          </div>
                          {active && (
                            <span className="text-2xs font-semibold ap-text-brand">Active</span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="divide-y divide-[var(--mr-wb-hairline)]">
              {/* Light / Dark / Auto Appearance */}
              {onSelectSundownPolicy && (
                <div className="py-3.5 flex flex-col items-start sm:flex-row sm:items-center sm:justify-between gap-2.5">
                  <div>
                    <div className="font-semibold text-ap-ink dark:text-ap-chalk">Appearance</div>
                    <div className="text-2xs text-ap-muted dark:text-ap-muted-dark">
                      Auto switches to Dark mode around local sunset (~{sunsetLabel12h})
                    </div>
                  </div>
                  <div className="mr-segmented-control w-full sm:w-auto shrink-0">
                    {(
                      [
                        { id: 'DAYTIME_ONLY', label: 'Light' },
                        { id: 'ALWAYS_MIDNIGHT_SLATE', label: 'Dark' },
                        { id: 'AUTO_MIDNIGHT_SLATE', label: 'Auto' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={sundownPolicy === opt.id}
                        onClick={() => onSelectSundownPolicy(opt.id)}
                        className="mr-segmented-btn min-h-[44px] sm:min-h-[32px]"
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* School Color Theme */}
              <div className="py-3.5 space-y-2">
                <span className="text-xs font-semibold text-ap-ink dark:text-ap-chalk block">
                  School Accent Color
                </span>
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
                        className={`min-h-[44px] sm:min-h-[34px] px-3 rounded-full text-2xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                          active
                            ? 'bg-ap-ink text-ap-chalk dark:bg-ap-chalk dark:text-ap-ink shadow-xs'
                            : 'bg-[var(--mr-wb-inset)]/60 text-ap-ink dark:text-ap-chalk hover:bg-[var(--mr-wb-inset)]'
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

              {/* Physiology & Pro Metrics */}
              <div className="py-3.5 flex flex-col items-start sm:flex-row sm:items-center sm:justify-between gap-2.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 font-semibold text-ap-ink dark:text-ap-chalk">
                    <Activity className="w-3.5 h-3.5 ap-text-brand" />
                    <span>Physiology &amp; Pro Metrics</span>
                  </div>
                  <p className="text-2xs text-ap-muted dark:text-ap-muted-dark">
                    Show CTL / HRV / TSB telemetry badges or keep trackside views minimal.
                  </p>
                </div>
                <div
                  role="group"
                  aria-label="Coach Workspace Complexity"
                  className="mr-segmented-control w-full sm:w-auto shrink-0"
                >
                  <ActionTooltip tip="Plain clipboard language — hides CTL, TSB, D', VDOT, and TSS formulas for fast trackside scanning.">
                    <button
                      type="button"
                      data-testid="coach-complexity-essentials"
                      aria-pressed={complexityTier === 'ESSENTIALS'}
                      onClick={() => onSetComplexityTier('ESSENTIALS')}
                      className="mr-segmented-btn min-h-[44px] sm:min-h-[32px]"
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
                      className="mr-segmented-btn min-h-[44px] sm:min-h-[32px]"
                    >
                      Pro Metrics
                    </button>
                  </ActionTooltip>
                </div>
              </div>

              {/* Text Size */}
              <div className="py-3.5 flex flex-col items-start sm:flex-row sm:items-center sm:justify-between gap-2.5">
                <div className="min-w-0">
                  <div className="font-semibold text-ap-ink dark:text-ap-chalk">
                    Text Size (Trackside Readability)
                  </div>
                  <p className="text-2xs text-ap-muted dark:text-ap-muted-dark">
                    Scale buttons, roster rows, and splits for outdoor sunlight.
                  </p>
                </div>
                <div
                  role="group"
                  aria-label="Text Size Preference"
                  className="mr-segmented-control w-full sm:w-auto shrink-0"
                >
                  <ActionTooltip tip="Default comfortable desktop & mobile sizing (100%).">
                    <button
                      type="button"
                      data-testid="text-scale-standard-btn"
                      aria-pressed={textScale === 'standard'}
                      onClick={() => handleSelectTextScale('standard')}
                      className="mr-segmented-btn min-h-[44px] sm:min-h-[32px]"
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
                      className="mr-segmented-btn min-h-[44px] sm:min-h-[32px]"
                    >
                      Large (Trackside)
                    </button>
                  </ActionTooltip>
                </div>
              </div>
            </div>
                </div>
              )}
            </div>
          </div>

          {/* RIGHT SURFACE: Season Planning, Imports & Program Governance */}
          <div
            className={
              inline
                ? 'mr-mobile-flat-card md:mr-open-surface px-0.5 py-1 md:p-6 space-y-4 md:space-y-5 min-w-0'
                : 'space-y-4 min-w-0'
            }
          >
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-ap-ink dark:text-ap-chalk px-1">
                Season Planning &amp; External Sync
              </div>

              <div className="mr-mobile-divider-list border-t border-b border-[var(--mr-wb-hairline)] md:border-0">
                <button
                  type="button"
                  data-testid="coach-open-cohort-plan-builder"
                  onClick={() => {
                    onClose();
                    onOpenCohortPlanBuilder();
                  }}
                  className="w-full min-h-[48px] px-1 md:px-2.5 py-3 md:py-2.5 rounded-none md:rounded-xl hover:bg-black/[0.03] dark:hover:bg-white/[0.05] flex items-center justify-between gap-2 text-xs font-semibold transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2.5 min-w-0">
                    <Target className="w-4 h-4 ap-text-brand shrink-0" />
                    <span className="truncate">Build Cohort Season Plan</span>
                  </span>
                  <span className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark shrink-0">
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
                  className="w-full min-h-[48px] px-1 md:px-2.5 py-3 md:py-2.5 rounded-none md:rounded-xl hover:bg-black/[0.03] dark:hover:bg-white/[0.05] flex items-center justify-between gap-2 text-xs font-semibold transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2.5 min-w-0">
                    <Globe className="w-4 h-4 ap-text-brand shrink-0" weight="duotone" />
                    <span className="truncate">Athletic.net / TFRRS Sync</span>
                  </span>
                  <span className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark shrink-0">
                    Roster &amp; PRs →
                  </span>
                </button>
              </div>
            </div>

            <div className="space-y-1.5 pt-2">
              <div className="text-xs font-semibold text-ap-ink dark:text-ap-chalk px-1">
                Program Setup, Billing &amp; Governance
              </div>

              <div className="mr-mobile-divider-list border-t border-b border-[var(--mr-wb-hairline)] md:border-0">
                <button
                  type="button"
                  data-testid="coach-desk-open-team-admin-btn"
                  onClick={() => {
                    onClose();
                    onOpenTeamStaffTab();
                  }}
                  className="w-full min-h-[48px] px-1 md:px-2.5 py-3 md:py-2.5 rounded-none md:rounded-xl hover:bg-black/[0.03] dark:hover:bg-white/[0.05] flex items-center justify-between gap-2 text-xs font-semibold transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2.5 min-w-0">
                    <Users className="w-4 h-4 ap-text-brand shrink-0" />
                    <span className="truncate">Branding, QR Poster, PO &amp; Staff</span>
                  </span>
                  <span className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark shrink-0">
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
                  className="w-full min-h-[48px] px-1 md:px-2.5 py-3 md:py-2.5 rounded-none md:rounded-xl hover:bg-black/[0.03] dark:hover:bg-white/[0.05] flex items-center justify-between gap-2 text-xs font-semibold transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2.5 min-w-0">
                    <Calendar className="w-4 h-4 ap-text-brand shrink-0" />
                    <span className="truncate">60s Squad Setup Wizard</span>
                  </span>
                  <span className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark shrink-0">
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
                    className="w-full min-h-[48px] px-1 md:px-2.5 py-3 md:py-2.5 rounded-none md:rounded-xl hover:bg-black/[0.03] dark:hover:bg-white/[0.05] flex items-center justify-between gap-2 text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2.5 min-w-0">
                      <Layers className="w-4 h-4 ap-text-brand shrink-0" />
                      <span className="truncate">District Overview</span>
                    </span>
                    <span className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark shrink-0">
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
                    className="w-full min-h-[48px] px-1 md:px-2.5 py-3 md:py-2.5 rounded-none md:rounded-xl hover:bg-black/[0.03] dark:hover:bg-white/[0.05] flex items-center justify-between gap-2 text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2.5 min-w-0">
                      <HelpCircle className="w-4 h-4 ap-text-brand shrink-0" />
                      <span className="truncate">Illustrated Coach Guide</span>
                    </span>
                    <span className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark shrink-0">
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
                    className="w-full min-h-[48px] px-1 md:px-2.5 py-3 md:py-2.5 rounded-none md:rounded-xl hover:bg-black/[0.03] dark:hover:bg-white/[0.05] flex items-center justify-between gap-2 text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2.5 min-w-0">
                      <Shield className="w-4 h-4 ap-text-brand shrink-0" />
                      <span className="truncate">Personal Settings</span>
                    </span>
                    <span className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark shrink-0">
                      Settings
                    </span>
                  </button>
                )}

                <a
                  href="mailto:support@meetready.app?subject=MeetReady%20Coach%20Support"
                  data-testid="coach-desk-support-link"
                  className="w-full min-h-[48px] px-1 md:px-2.5 py-3 md:py-2.5 rounded-none md:rounded-xl hover:bg-black/[0.03] dark:hover:bg-white/[0.05] flex items-center justify-between gap-2 text-xs font-semibold transition-colors"
                >
                  <span className="inline-flex items-center gap-2.5 min-w-0">
                    <HelpCircle className="w-4 h-4 ap-text-brand shrink-0" />
                    <span className="truncate">Support (support@meetready.app)</span>
                  </span>
                  <ExternalLink className="w-3.5 h-3.5 text-ap-muted dark:text-ap-muted-dark shrink-0" />
                </a>
              </div>
            </div>
          </div>
        </div>
    </>
  );

  if (inline) {
    return (
      <section
        data-testid="coach-desk-drawer"
        aria-labelledby={headingId}
        className="space-y-4 text-ap-ink dark:text-ap-chalk"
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
