import React, { useId, useRef, useState } from 'react';
import { Check, Copy, Trophy, Upload, Users, X } from '../icons/PhosphorIcons';
import { COACH_EVENT_GROUP_OPTIONS } from '../../physiology/teamOnboardingEngine';
import { getTeamMonogramInitials } from '../../utils/teamBrandDom';
import { buildThreshSessionHeaders } from '../../utils/teamLifecycleApi';
import { markSessionActiveHint } from '../../utils/sessionHint';
import { getStoredCoachAttribution } from '../../utils/attribution';
import { emitFunnelEvent, type FunnelEventTier } from '../../utils/funnelTelemetry';
import { useModalDialog } from '../../hooks/useModalDialog';
import type {
  CoachComplexityTier,
  CoachEventGroup,
  TeamOrgType,
  TeamProgramDiscipline,
  TeamSummaryWithRole,
} from '../../types';

export interface CoachOnboardingWizardProps {
  isOpen: boolean;
  myTeams: TeamSummaryWithRole[];
  selfName?: string;
  isSampleDemoMode?: boolean;
  onClose: () => void;
  onSetComplexityTier: (tier: CoachComplexityTier) => void;
  onTeamCreated: (teams: TeamSummaryWithRole[], activeTeamId: string) => void;
  onOpenRosterStudio?: () => void;
}

const COLOR_PRESETS = [
  { id: 'mondo', label: 'Mondo Clay & Volt', primaryHex: '#B83A24', secondaryHex: '#D8FF2A' },
  { id: 'cobalt', label: 'Cobalt & Gold', primaryHex: '#1D4ED8', secondaryHex: '#F59E0B' },
  { id: 'crimson', label: 'Crimson & Slate', primaryHex: '#B91C1C', secondaryHex: '#1E293B' },
  { id: 'emerald', label: 'Pine & Copper', primaryHex: '#0F766E', secondaryHex: '#D97706' },
];

const ALLOWED_LOGO_MIMES = new Set(['image/png', 'image/webp', 'image/jpeg', 'image/jpg']);

async function processWizardLogoFile(file: File): Promise<string> {
  const mime = String(file.type || '').trim().toLowerCase();
  const name = String(file.name || '').trim().toLowerCase();
  if (mime.includes('svg') || name.endsWith('.svg')) {
    throw new Error('SVG files are blocked for security. Please upload a PNG, WebP, or JPEG logo.');
  }
  if (mime && !ALLOWED_LOGO_MIMES.has(mime)) {
    throw new Error('Please upload a PNG, WebP, or JPEG image.');
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read logo file.'));
    reader.onload = () => {
      const raw = String(reader.result || '');
      if (raw.trim().toLowerCase().startsWith('data:image/svg')) {
        reject(new Error('SVG files are blocked for security.'));
        return;
      }
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const maxDim = 128;
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(16, Math.round(img.width * scale));
        const h = Math.max(16, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(raw.slice(0, 80_000));
          return;
        }
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const webp = canvas.toDataURL('image/webp', 0.86);
        resolve(webp.startsWith('data:image/webp') && webp.length <= 64_000 ? webp : canvas.toDataURL('image/png'));
      };
      img.src = raw;
    };
    reader.readAsDataURL(file);
  });
}

const DISCOVERY_CHANNELS = [
  'Another Coach',
  'Track Meet / Banner',
  'Athletic.net / Clinic',
  'Web Search',
  'Social Media',
] as const;

export const CoachOnboardingWizard: React.FC<CoachOnboardingWizardProps> = ({
  isOpen,
  myTeams,
  selfName,
  isSampleDemoMode = false,
  onClose,
  onSetComplexityTier,
  onTeamCreated,
  onOpenRosterStudio,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [programDiscipline, setProgramDiscipline] = useState<TeamProgramDiscipline>('XC_AND_TRACK');
  const [teamName, setTeamName] = useState<string>('');
  const [districtName, setDistrictName] = useState<string>('');
  const [externalTeamUrl, setExternalTeamUrl] = useState<string>('');
  const [orgType, setOrgType] = useState<TeamOrgType>('HIGH_SCHOOL');
  const [colorPresetId, setColorPresetId] = useState<string>('mondo');
  const [primaryHex, setPrimaryHex] = useState<string>(COLOR_PRESETS[0].primaryHex);
  const [secondaryHex, setSecondaryHex] = useState<string>(COLOR_PRESETS[0].secondaryHex);
  const [logoDataUrl, setLogoDataUrl] = useState<string>('');
  const [logoError, setLogoError] = useState<string | null>(null);
  const [preferredTier, setPreferredTier] = useState<CoachComplexityTier>('ESSENTIALS');
  const [selectedGroups, setSelectedGroups] = useState<CoachEventGroup[]>([
    'SPRINTS',
    'HURDLES',
    'DISTANCE',
    'JUMPS',
    'THROWS',
  ]);
  const isXcOnlySetup = programDiscipline === 'CROSS_COUNTRY';

  const applyColorPreset = (presetId: string) => {
    const preset = COLOR_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setColorPresetId(preset.id);
    setPrimaryHex(preset.primaryHex);
    setSecondaryHex(preset.secondaryHex);
  };

  const handleSelectProgramDiscipline = (next: TeamProgramDiscipline) => {
    setProgramDiscipline(next);
    if (next === 'CROSS_COUNTRY') {
      setSelectedGroups(['DISTANCE']);
      if (colorPresetId !== 'custom') applyColorPreset('emerald');
    } else {
      setSelectedGroups((prev) =>
        prev.length <= 1 ? ['SPRINTS', 'HURDLES', 'DISTANCE', 'JUMPS', 'THROWS'] : prev
      );
      if (colorPresetId === 'emerald') applyColorPreset('mondo');
    }
  };

  const handleLogoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLogoError(null);
    try {
      const dataUrl = await processWizardLogoFile(file);
      setLogoDataUrl(dataUrl);
    } catch (err) {
      setLogoError(err instanceof Error ? err.message : 'Unable to upload logo.');
    }
  };
  const [creating, setCreating] = useState<boolean>(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [createdTeam, setCreatedTeam] = useState<TeamSummaryWithRole | null>(null);
  const [copiedCode, setCopiedCode] = useState<boolean>(false);
  const [discoveryChannel, setDiscoveryChannel] = useState<string>('');
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const headingId = useId();

  useModalDialog({ isOpen, onClose, dialogRef });

  if (!isOpen) return null;

  const toggleGroup = (g: CoachEventGroup) => {
    setSelectedGroups((prev) =>
      prev.includes(g) ? prev.filter((x) => x !== g) : [...prev, g]
    );
  };

  const handleSelectAllGroups = () => {
    setSelectedGroups(COACH_EVENT_GROUP_OPTIONS.map((o) => o.id));
  };

  const handleCreateTeam = async () => {
    const trimmed =
      teamName.trim() ||
      (isXcOnlySetup ? 'Varsity Cross Country' : 'Varsity Track & Field');
    const trimmedDistrict = districtName.trim().slice(0, 80);
    const shortName =
      trimmed.replace(/[^A-Za-z0-9 ]/g, '').trim().slice(0, 12).toUpperCase() ||
      (isXcOnlySetup ? 'SQUAD XC' : 'SQUAD TF');
    const originUrl = typeof window !== 'undefined' ? window.location.origin : '';
    const defaultSafeSportShield = orgType === 'HIGH_SCHOOL' || orgType === 'RUNNING_CLUB';

    setCreating(true);
    setErrorText(null);
    onSetComplexityTier(orgType === 'COLLEGIATE' && preferredTier === 'PRO' ? 'PRO' : preferredTier);

    try {
      const trimmedExternalUrl = externalTeamUrl.trim();
      if (isSampleDemoMode) {
        const nowIso = new Date().toISOString();
        let externalSync: TeamSummaryWithRole['brand']['externalSync'] | undefined;
        if (trimmedExternalUrl) {
          try {
            const { parseExternalTeamUrl } = await import('../../utils/athleticNetAndTfrrsEngine');
            const parsed = parseExternalTeamUrl(trimmedExternalUrl);
            if (parsed) {
              externalSync = {
                platform: parsed.platform,
                athleticNetSchoolId: parsed.athleticNetSchoolId,
                athleticNetSportSlug: parsed.athleticNetSportSlug,
                athleticNetUrl: parsed.platform === 'ATHLETIC_NET' ? parsed.canonicalUrl : undefined,
                tfrrsTeamUrl: parsed.platform === 'TFRRS' ? parsed.canonicalUrl : undefined,
                tfrrsTeamCode: parsed.tfrrsTeamCode,
                enablePublicParentHub: true,
              };
            }
          } catch {
            // Optional best-effort parse
          }
        }
        const demoTeamId = `demo-team-${Date.now()}`;
        const slugBase =
          trimmed
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '') || 'demo-team';
        const joinPrefix =
          shortName.replace(/[^A-Z0-9]/gi, '').slice(0, 4).toUpperCase() || 'DEMO';
        const resolvedCoach = selfName || 'Head Coach';
        const created: TeamSummaryWithRole = {
          brand: {
            teamId: demoTeamId,
            slug: slugBase,
            joinCode: `${joinPrefix}-26`,
            name: trimmed,
            shortName,
            ...(trimmedDistrict ? { districtName: trimmedDistrict } : {}),
            orgType,
            primarySport: 'Running',
            programDiscipline,
            ...(logoDataUrl ? { logoDataUrl } : {}),
            primaryHex,
            secondaryHex,
            defaultSafeSportShield,
            enableParentGuardianCc: orgType === 'HIGH_SCHOOL',
            coachDisplayName: resolvedCoach,
            ...(externalSync ? { externalSync } : {}),
            createdAt: nowIso,
          },
          myMembershipId: 'mem_demo_coach',
          myRole: 'HEAD_COACH',
          mySquadGroup: 'Varsity',
          totalInvited: 1,
          openedCount: 0,
          activeCount: 1,
          watchConnectedCount: 0,
          broadcastWorkouts: [],
          memberships: [
            {
              membershipId: 'mem_demo_coach',
              teamId: demoTeamId,
              role: 'HEAD_COACH',
              squadGroup: 'Varsity',
              ...(isXcOnlySetup
                ? {
                    coachSpecialtyTitle: 'Head Cross Country Coach',
                    coachEventGroups: ['DISTANCE'] as CoachEventGroup[],
                  }
                : {}),
              invitedName: resolvedCoach,
              isMinorU18: false,
              status: 'ACTIVE',
              sharingTier: 'FULL_STREAMS',
              invitedAt: nowIso,
              joinedAt: nowIso,
            },
          ],
        };
        setCreatedTeam(created);
        onTeamCreated([...myTeams, created], created.brand.teamId);
        setStep(3);
        return;
      }

      const resp = await fetch('/api/teams', {
        method: 'POST',
        credentials: 'include',
        headers: buildThreshSessionHeaders(),
        body: JSON.stringify({
          origin: originUrl,
          name: trimmed,
          shortName,
          ...(trimmedDistrict ? { districtName: trimmedDistrict } : {}),
          orgType,
          primarySport: 'Running',
          programDiscipline,
          ...(logoDataUrl ? { logoDataUrl } : {}),
          primaryHex,
          secondaryHex,
          defaultSafeSportShield,
          enableParentGuardianCc: orgType === 'HIGH_SCHOOL',
          coachDisplayName: selfName || 'Head Coach',
          eventGroups: selectedGroups,
          attribution: getStoredCoachAttribution(discoveryChannel || undefined),
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (resp.ok && data?.ok && data.team) {
        markSessionActiveHint();
        let created = data.team as TeamSummaryWithRole;
        if (trimmedExternalUrl) {
          try {
            const syncResp = await fetch(
              `/api/teams/${encodeURIComponent(created.brand.teamId)}/external-sync/config`,
              {
                method: 'POST',
                credentials: 'include',
                headers: buildThreshSessionHeaders(),
                body: JSON.stringify({ teamUrl: trimmedExternalUrl }),
              }
            );
            const syncData = await syncResp.json().catch(() => ({}));
            if (syncResp.ok && syncData?.ok && syncData.team) {
              created = syncData.team as TeamSummaryWithRole;
            }
          } catch {
            // Optional link connect; coach can retry from Team Settings
          }
        }
        const telemetryTier: FunnelEventTier =
          orgType === 'CYCLING_CLUB' ? 'RUNNING_CLUB' : orgType;
        emitFunnelEvent('team_created', {
          role: 'COACH',
          tier: telemetryTier,
        });
        setCreatedTeam(created);
        onTeamCreated([...myTeams, created], created.brand.teamId);
        setStep(3);
      } else {
        setErrorText(
          typeof data?.error === 'string' && data.error.trim()
            ? data.error
            : 'Could not create team on server. Sign in as a verified coach or retry.'
        );
      }
    } catch {
      setErrorText('Network error while creating your team. Check your connection and retry.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={headingId}
      tabIndex={-1}
      data-testid="coach-onboarding-wizard"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
    >
      <div className="w-full max-w-xl max-h-[92dvh] overflow-y-auto rounded-2xl liquid-glass bg-white dark:bg-ap-obsidian border border-ap-edge p-4 sm:p-5 space-y-3.5 shadow-2xl">
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id={headingId} className="text-lg font-extrabold text-ap-ink dark:text-ap-chalk">
                {step === 1
                  ? 'Name Your Program & Choose Discipline'
                  : step === 2
                    ? 'Select Track & Field Event Groups'
                    : isXcOnlySetup
                      ? 'Your Cross Country Clipboard Is Ready'
                      : 'Your Team Clipboard Is Ready'}
              </h2>
              <span className="ap-lane-badge">
                <span className="ap-lane-badge-inner">
                  {isXcOnlySetup
                    ? `Step ${step === 3 ? 2 : 1} of 2`
                    : `Step ${step} of 3`}
                </span>
              </span>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close setup wizard"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] rounded-xl ap-card-inset inline-flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {step === 1 && (
          <div className="space-y-3 text-xs">
            <div className="space-y-1.5">
              <span className="block font-bold text-ap-ink dark:text-ap-chalk">
                What Are You Coaching First?
              </span>
              <div
                role="group"
                aria-label="Program discipline"
                className="grid grid-cols-1 sm:grid-cols-3 gap-2"
              >
                {(
                  [
                    {
                      id: 'CROSS_COUNTRY',
                      label: 'Cross Country',
                      hint: 'XC-only workspace · expand to Track anytime',
                    },
                    {
                      id: 'XC_AND_TRACK',
                      label: 'XC + Track & Field',
                      hint: 'Year-round distance, sprints & field',
                    },
                    {
                      id: 'TRACK_FIELD',
                      label: 'Track & Field',
                      hint: 'Sprints, hurdles, distance, jumps, throws',
                    },
                  ] as const
                ).map((opt) => {
                  const active = programDiscipline === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`wizard-discipline-${opt.id.toLowerCase()}`}
                      aria-pressed={active}
                      onClick={() => handleSelectProgramDiscipline(opt.id)}
                      className={`min-h-14 rounded-xl border p-2.5 text-left transition-colors cursor-pointer ${
                        active
                          ? opt.id === 'CROSS_COUNTRY'
                            ? 'bg-[#1E4D36] text-[#F6F3EC] border-transparent'
                            : 'bg-ap-ink text-[#F6F3EC] dark:bg-[#D8FF2A] dark:text-[#121413] border-transparent'
                          : 'ap-card-inset border-ap-frame/20 dark:border-ap-edge-dark text-ap-ink dark:text-ap-chalk'
                      }`}
                    >
                      <div className="font-extrabold text-xs">{opt.label}</div>
                      <div className={`text-2xs mt-0.5 leading-snug ${active ? 'opacity-85' : 'text-ap-muted dark:text-ap-muted-dark'}`}>
                        {opt.hint}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="block space-y-1">
              <span className="font-bold text-ap-ink dark:text-ap-chalk">School or Club Name</span>
              <input
                type="text"
                data-testid="wizard-team-name-input"
                value={teamName}
                onChange={(e) => setTeamName(e.target.value)}
                placeholder={
                  isXcOnlySetup
                    ? 'e.g. Oakridge High Cross Country'
                    : 'e.g. Oakridge High Track & Field'
                }
                className="w-full min-h-[44px] rounded-xl border border-ap-frame/25 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-3 font-semibold text-ap-ink dark:text-ap-chalk"
              />
            </label>

            <label className="block space-y-1">
              <span className="font-bold text-ap-ink dark:text-ap-chalk">
                District Name{' '}
                <span className="font-normal text-ap-muted dark:text-ap-muted-dark">(optional)</span>
              </span>
              <input
                type="text"
                data-testid="wizard-district-name-input"
                maxLength={80}
                value={districtName}
                onChange={(e) => setDistrictName(e.target.value)}
                placeholder="e.g. San Jose Unified School District"
                className="w-full min-h-[44px] rounded-xl border border-ap-frame/25 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-3 font-semibold text-ap-ink dark:text-ap-chalk"
              />
            </label>

            <label className="block space-y-1">
              <span className="font-bold text-ap-ink dark:text-ap-chalk">
                Athletic.net or TFRRS Team URL{' '}
                <span className="font-normal text-ap-muted dark:text-ap-muted-dark">(optional)</span>
              </span>
              <input
                type="url"
                data-testid="wizard-external-team-url-input"
                value={externalTeamUrl}
                onChange={(e) => setExternalTeamUrl(e.target.value)}
                placeholder={
                  isXcOnlySetup
                    ? 'https://www.athletic.net/team/1073/cross-country'
                    : 'https://www.athletic.net/team/1073/track-and-field-outdoor'
                }
                className="w-full min-h-[44px] rounded-xl border border-ap-frame/25 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-3 font-semibold text-ap-ink dark:text-ap-chalk"
              />
              <span className="block text-2xs text-ap-muted dark:text-ap-muted-dark">
                Connects your official meet schedule &amp; automatic post-meet results reminders.
              </span>
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="block space-y-1">
                <span className="font-bold text-ap-ink dark:text-ap-chalk">Program Level</span>
                <select
                  value={orgType}
                  onChange={(e) => {
                    const next = e.target.value as TeamOrgType;
                    setOrgType(next);
                    if (next === 'COLLEGIATE') setPreferredTier('PRO');
                    else setPreferredTier('ESSENTIALS');
                  }}
                  className="w-full min-h-[44px] rounded-xl border border-ap-frame/25 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-3 font-semibold text-ap-ink dark:text-ap-chalk"
                >
                  <option value="HIGH_SCHOOL">
                    {isXcOnlySetup ? 'High School Cross Country' : 'High School Track & Field'}
                  </option>
                  <option value="RUNNING_CLUB">
                    {isXcOnlySetup ? 'Youth / Community Running Club' : 'Youth / Community Track Club'}
                  </option>
                  <option value="COLLEGIATE">
                    {isXcOnlySetup ? 'Collegiate Cross Country' : 'Collegiate T&F / XC'}
                  </option>
                  <option value="COACH_SQUAD">Private Coaching Group</option>
                </select>
              </label>

              <label className="block space-y-1">
                <span className="font-bold text-ap-ink dark:text-ap-chalk">Coach View Complexity</span>
                <select
                  value={preferredTier}
                  onChange={(e) => setPreferredTier(e.target.value as CoachComplexityTier)}
                  className="w-full min-h-[44px] rounded-xl border border-ap-frame/25 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-3 font-semibold text-ap-ink dark:text-ap-chalk"
                >
                  <option value="ESSENTIALS">Simple Clipboard (Recommended)</option>
                  <option value="PRO">Full Sports Science (CTL/TSB/VDOT)</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
              <div className="sm:col-span-7 space-y-1.5">
                <span className="block font-bold text-ap-ink dark:text-ap-chalk">
                  Team Colors (Preset or Custom)
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {COLOR_PRESETS.map((p) => {
                    const selected = p.id === colorPresetId;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => applyColorPreset(p.id)}
                        className={`min-h-9 px-2.5 rounded-lg border text-2xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                          selected
                            ? 'border-ap-cobalt dark:border-ap-volt ring-2 ring-ap-volt/50'
                            : 'border-ap-frame/20 dark:border-ap-edge-dark'
                        }`}
                      >
                        <span
                          className="w-3 h-3 rounded-full inline-block shrink-0"
                          style={{ backgroundColor: p.primaryHex }}
                        />
                        <span>{p.label}</span>
                      </button>
                    );
                  })}
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <label className="inline-flex items-center gap-1.5 rounded-lg ap-card-inset px-2 py-1 text-2xs font-mono font-bold cursor-pointer">
                    <input
                      type="color"
                      data-testid="wizard-primary-color-input"
                      aria-label="Custom primary team color"
                      value={primaryHex}
                      onChange={(e) => {
                        setPrimaryHex(e.target.value);
                        setColorPresetId('custom');
                      }}
                      className="w-5 h-5 rounded border-0 bg-transparent cursor-pointer p-0"
                    />
                    <span>Primary {primaryHex.toUpperCase()}</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 rounded-lg ap-card-inset px-2 py-1 text-2xs font-mono font-bold cursor-pointer">
                    <input
                      type="color"
                      data-testid="wizard-secondary-color-input"
                      aria-label="Custom secondary team color"
                      value={secondaryHex}
                      onChange={(e) => {
                        setSecondaryHex(e.target.value);
                        setColorPresetId('custom');
                      }}
                      className="w-5 h-5 rounded border-0 bg-transparent cursor-pointer p-0"
                    />
                    <span>Accent {secondaryHex.toUpperCase()}</span>
                  </label>
                </div>
              </div>

              <div className="sm:col-span-5 space-y-1.5">
                <span className="block font-bold text-ap-ink dark:text-ap-chalk">
                  Team Logo{' '}
                  <span className="font-normal text-ap-muted dark:text-ap-muted-dark">(optional)</span>
                </span>
                <div className="rounded-xl ap-card-inset p-2.5 flex items-center gap-2.5">
                  <div
                    className="w-10 h-10 rounded-lg border border-ap-frame/20 dark:border-white/15 flex items-center justify-center overflow-hidden shrink-0 font-mono text-xs font-extrabold"
                    style={{
                      backgroundColor: logoDataUrl ? '#FFFFFF' : primaryHex,
                      color: secondaryHex,
                    }}
                  >
                    {logoDataUrl ? (
                      <img
                        src={logoDataUrl}
                        alt="Uploaded team logo preview"
                        data-testid="wizard-logo-preview"
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      teamName.trim()
                        ? getTeamMonogramInitials(undefined, teamName)
                        : isXcOnlySetup
                          ? 'XC'
                          : 'TF'
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <label className="min-h-8 px-2.5 rounded-lg ap-btn-secondary text-2xs font-bold inline-flex items-center gap-1 cursor-pointer">
                        <Upload className="w-3 h-3" />
                        <span>{logoDataUrl ? 'Change' : 'Upload PNG/JPG'}</span>
                        <input
                          type="file"
                          data-testid="wizard-logo-upload-input"
                          accept="image/png,image/webp,image/jpeg"
                          onChange={(e) => void handleLogoFileChange(e)}
                          className="sr-only"
                        />
                      </label>
                      {logoDataUrl && (
                        <button
                          type="button"
                          onClick={() => setLogoDataUrl('')}
                          className="text-2xs font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                    <div className="text-2xs text-ap-muted dark:text-ap-muted-dark leading-tight">
                      PNG, WebP, or JPG crest
                    </div>
                  </div>
                </div>
                {logoError && (
                  <p role="alert" className="text-2xs font-semibold text-rose-600 dark:text-rose-400">
                    {logoError}
                  </p>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="block font-bold text-ap-ink dark:text-ap-chalk">
                How&apos;d you hear about MeetReady?{' '}
                <span className="font-normal text-ap-muted dark:text-ap-muted-dark">(optional)</span>
              </span>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Discovery source">
                {DISCOVERY_CHANNELS.map((channel) => {
                  const active = discoveryChannel === channel;
                  return (
                    <button
                      key={channel}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        setDiscoveryChannel((prev) => (prev === channel ? '' : channel))
                      }
                      className={`min-h-[44px] sm:min-h-[34px] px-3 py-1 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                        active
                          ? 'liquid-capsule-active text-ap-ink dark:text-white border-ap-frame/40 dark:border-ap-volt/60'
                          : 'border-ap-frame/20 dark:border-ap-edge-dark text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-white'
                      }`}
                    >
                      {channel}
                    </button>
                  );
                })}
              </div>
            </div>

            {errorText && isXcOnlySetup && (
              <div
                role="alert"
                data-testid="wizard-create-error"
                className="ap-status-strained rounded-xl px-3.5 py-2.5 text-xs font-medium"
              >
                {errorText}
              </div>
            )}

            <div className="flex justify-end pt-2">
              {isXcOnlySetup ? (
                <button
                  type="button"
                  disabled={creating}
                  data-testid="wizard-create-team-btn"
                  onClick={() => void handleCreateTeam()}
                  className="ap-btn-primary !min-h-[44px] px-5 py-2 text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {creating ? 'Creating XC Team…' : 'Create Cross Country Team →'}
                </button>
              ) : (
                <button
                  type="button"
                  data-testid="wizard-step1-next-btn"
                  onClick={() => setStep(2)}
                  className="ap-btn-primary !min-h-[44px] px-5 py-2 text-xs font-bold cursor-pointer"
                >
                  Next: Event Groups →
                </button>
              )}
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-ap-muted dark:text-ap-muted-dark">
                Select every discipline your staff coaches this season:
              </span>
              <button
                type="button"
                onClick={handleSelectAllGroups}
                className="min-h-[44px] sm:min-h-[32px] px-2 font-mono text-2xs font-bold text-ap-cobalt dark:text-ap-volt underline cursor-pointer"
              >
                Select All 8
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {COACH_EVENT_GROUP_OPTIONS.map((opt) => {
                const active = selectedGroups.includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleGroup(opt.id)}
                    className={`min-h-[44px] px-2.5 py-2 rounded-xl border text-xs font-bold text-left cursor-pointer ${
                      active
                        ? 'bg-ap-cobalt text-white border-ap-cobalt dark:bg-ap-volt dark:text-ap-volt-ink dark:border-ap-volt'
                        : 'ap-card-inset text-ap-ink dark:text-ap-chalk border-ap-frame/20 dark:border-ap-edge-dark'
                    }`}
                  >
                    {opt.shortLabel}
                  </button>
                );
              })}
            </div>

            {errorText && (
              <div
                role="alert"
                data-testid="wizard-create-error"
                className="ap-status-strained rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs font-medium"
              >
                <span>{errorText}</span>
                <button
                  type="button"
                  data-testid="wizard-retry-btn"
                  disabled={creating}
                  onClick={() => void handleCreateTeam()}
                  className="ap-btn-secondary !min-h-[44px] sm:!min-h-[32px] px-3 py-1 text-xs font-bold shrink-0 cursor-pointer disabled:opacity-50"
                >
                  Retry
                </button>
              </div>
            )}

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="ap-btn-secondary !min-h-[44px] px-4 py-2 text-xs font-bold cursor-pointer"
              >
                ← Back
              </button>
              <button
                type="button"
                data-testid="wizard-create-team-btn"
                disabled={creating}
                onClick={() => void handleCreateTeam()}
                className="ap-btn-primary !min-h-[44px] px-5 py-2 text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {creating ? 'Creating Team…' : 'Create Team & Get Invite Code ✓'}
              </button>
            </div>
          </div>
        )}

        {step === 3 && createdTeam && (
          <div className="space-y-4 text-xs">
            <div className="rounded-xl bg-ap-obsidian text-ap-chalk border border-ap-edge p-4 space-y-2">
              <div className="flex items-center gap-2 text-ap-volt font-bold">
                <Trophy className="w-4 h-4" />
                <span>{createdTeam.brand.name}</span>
              </div>
              <div className="text-2xs text-ap-muted-dark">
                Share this team join code at today&apos;s meeting so athletes can join in 15 seconds (watch optional):
              </div>
              <div className="flex items-center justify-between gap-2 bg-ap-carbon border border-ap-edge rounded-lg px-3 py-2">
                <span
                  data-testid="wizard-created-join-code"
                  className="font-mono text-lg font-extrabold tracking-widest text-ap-volt"
                >
                  {createdTeam.brand.joinCode}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(createdTeam.brand.joinCode);
                    setCopiedCode(true);
                  }}
                  className="min-h-[44px] sm:min-h-[34px] px-3 rounded-lg bg-ap-turf text-ap-chalk font-mono text-2xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiedCode ? <Check className="w-3.5 h-3.5 text-ap-volt" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedCode ? 'Copied' : 'Copy Code'}</span>
                </button>
              </div>
              <div
                data-testid="wizard-pilot-reassurance-badge"
                className="inline-flex items-center gap-1.5 rounded-lg bg-ap-carbon border border-ap-edge px-2.5 py-1 text-2xs font-mono font-semibold text-ap-volt"
              >
                $0 Founding Season Pilot · Students &amp; Parents Free Forever
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              {onOpenRosterStudio && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenRosterStudio();
                  }}
                  className="ap-btn-secondary !min-h-[44px] px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Import CSV / Athletic.net</span>
                </button>
              )}
              <button
                type="button"
                data-testid="wizard-finish-btn"
                onClick={onClose}
                className="ap-btn-primary !min-h-[44px] px-5 py-2 text-xs font-bold cursor-pointer ml-auto"
              >
                Open Coach Clipboard →
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
