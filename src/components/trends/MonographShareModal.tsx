import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Globe,
  ShieldCheck,
  Trash2,
  X,
} from '../icons/PhosphorIcons';
import type {
  AthleteProfile,
  CareerPrDepthRow,
  DistanceUnit,
  MonographEditionId,
  MonographModuleId,
  PlannedWorkoutEvent,
  PublicMonographConfig,
  UnifiedActivity,
} from '../../types';
import { useDialogFocusTrap } from '../../hooks/useDialogFocusTrap';
import { computeRetrospectiveHighlights } from '../../physiology/retrospectiveHighlightsEngine';
import {
  buildMonographPosterSvg,
  downloadPosterPngFromSvg,
  downloadSvgString,
} from '../../utils/monographPosterSvgEngine';
import {
  computeCareerWeeklyMosaic,
  resolveActivityDistanceMeters,
  resolveActivityIsoDate,
} from '../../physiology/retrospectiveEngine';
import { resolveAthleteAgeTier } from '../../physiology/ageAndComplianceEngine';

export interface MonographShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  activities: UnifiedActivity[];
  plannedEvents?: PlannedWorkoutEvent[];
  athleteProfile: AthleteProfile;
  distanceUnit: DistanceUnit;
  prRows: CareerPrDepthRow[];
  activeWeeklyStreak: number;
  avgGapLabel: string;
  editionLabel: string;
  totalDistanceMeters: number;
  runCount: number;
  elevGainMeters: number;
  locationLabel?: string;
}

const EDITION_OPTIONS: Array<{ id: MonographEditionId; label: string; sub: string }> = [
  { id: 'BROADSHEET', label: 'Olympic Broadsheet', sub: 'Stadium Chalk print plate' },
  { id: 'CHRONOGRAPH', label: 'Night Chronograph', sub: 'Track Asphalt dial + volt' },
  { id: 'CLAY_PLATE', label: 'Clay Terrain Plate', sub: 'Mondo Clay career ridge' },
];

const MODULE_OPTIONS: Array<{
  id: MonographModuleId;
  label: string;
  localOnly?: boolean;
}> = [
  { id: 'pr_chronometer', label: 'All-Time & 12-Mo PRs' },
  { id: 'track_laps', label: 'Track Laps (400m eq)' },
  { id: 'territory', label: 'States & Countries' },
  { id: 'hometown_streets', label: 'Unique Hometown Streets' },
  { id: 'official_placements', label: 'Official Race Placements' },
  { id: 'plan_compliance', label: 'Plan Compliance %' },
  { id: 'cross_sport', label: 'Cross-Sport & Lift PRs' },
  { id: 'negative_splits', label: 'Negative-Split Discipline' },
  { id: 'weather_extremes', label: 'Weather Extremes', localOnly: true },
  { id: 'local_segments', label: 'Segment PRs / KOMs / LL', localOnly: true },
];

const DEFAULT_MODULES: MonographModuleId[] = [
  'pr_chronometer',
  'track_laps',
  'territory',
  'hometown_streets',
  'official_placements',
  'plan_compliance',
  'cross_sport',
  'negative_splits',
];

function slugifyHandle(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
}

function isStravaActivityClient(act: UnifiedActivity): boolean {
  if (act.stravaId && String(act.stravaId).trim() !== '') return true;
  if (String(act.id || '').toLowerCase().includes('strava')) return true;
  return (act.sourceBadges || []).some((b) => String(b).toLowerCase().includes('strava'));
}

const MonographShareModalInner: React.FC<Omit<MonographShareModalProps, 'isOpen'>> = ({
  onClose,
  activities,
  plannedEvents = [],
  athleteProfile,
  distanceUnit,
  prRows,
  activeWeeklyStreak,
  avgGapLabel,
  editionLabel,
  totalDistanceMeters,
  runCount,
  elevGainMeters,
  locationLabel,
}) => {
  const panelRef = useRef<HTMLDivElement | null>(null);
  useDialogFocusTrap(true, panelRef, onClose);

  const [edition, setEdition] = useState<MonographEditionId>('BROADSHEET');
  const [enabledModules, setEnabledModules] = useState<MonographModuleId[]>(DEFAULT_MODULES);
  const [isExporting, setIsExporting] = useState(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const ageTier = useMemo(
    () =>
      athleteProfile.birthMonthYear
        ? resolveAthleteAgeTier({ birthMonthYear: athleteProfile.birthMonthYear })
        : null,
    [athleteProfile.birthMonthYear]
  );
  const hasVerifiedAdultDob = Boolean(athleteProfile.birthMonthYear && ageTier && !ageTier.isMinorU18);
  const isMinorU18 = Boolean(ageTier?.isMinorU18);
  const canPublishPublic = hasVerifiedAdultDob;

  const [publishedConfig, setPublishedConfig] = useState<PublicMonographConfig | null>(null);
  const [stravaExcludedCount, setStravaExcludedCount] = useState<number>(0);
  const [handleInput, setHandleInput] = useState<string>(() =>
    slugifyHandle(athleteProfile.name || 'athlete')
  );
  const [displayNameInput, setDisplayNameInput] = useState<string>(athleteProfile.name || 'Athlete');
  const [locationInput, setLocationInput] = useState<string>(locationLabel || '');
  const [publicUnit, setPublicUnit] = useState<'mi' | 'km'>(distanceUnit);
  const [isPublishing, setIsPublishing] = useState(false);
  const [publishStatus, setPublishStatus] = useState<{ kind: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [copiedUrl, setCopiedUrl] = useState(false);

  const localFirstPartyActs = useMemo(
    () => activities.filter((a) => !isStravaActivityClient(a)),
    [activities]
  );
  const localStravaExcluded = activities.length - localFirstPartyActs.length;

  useEffect(() => {
    if (!canPublishPublic) return;
    if (typeof window !== 'undefined' && window.location.search.includes('demo=1')) return;
    let cancelled = false;
    fetch('/api/athlete/public-monograph', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        if (data.config) {
          setPublishedConfig(data.config);
          setHandleInput(data.config.handle);
          setDisplayNameInput(data.config.displayName);
          if (data.config.locationLabel) setLocationInput(data.config.locationLabel);
          if (data.config.defaultUnit === 'km' || data.config.defaultUnit === 'mi') {
            setPublicUnit(data.config.defaultUnit);
          }
          if (Array.isArray(data.config.enabledModules) && data.config.enabledModules.length > 0) {
            setEnabledModules(data.config.enabledModules);
          }
        }
        if (typeof data.stravaRecordsExcluded === 'number') {
          setStravaExcludedCount(data.stravaRecordsExcluded);
        }
      })
      .catch(() => {
        // Offline / unauthenticated local mode
      });
    return () => {
      cancelled = true;
    };
  }, [canPublishPublic]);

  const running = useMemo(
    () => activities.filter((a) => a.sportCategory === 'Running'),
    [activities]
  );

  const highlights = useMemo(
    () =>
      computeRetrospectiveHighlights(activities, {
        plannedEvents,
        athleteProfile,
        distanceUnit,
        includeStravaSegments: true,
      }),
    [activities, plannedEvents, athleteProfile, distanceUnit]
  );

  const cleanRoomGeoHighlights = useMemo(
    () =>
      computeRetrospectiveHighlights(localFirstPartyActs, {
        plannedEvents,
        athleteProfile: null,
        distanceUnit: publicUnit,
        includeStravaSegments: false,
      }),
    [localFirstPartyActs, plannedEvents, publicUnit]
  );

  const monthlyMeters12 = useMemo(() => {
    const latestYr = running.reduce(
      (mx, a) => Math.max(mx, Number(resolveActivityIsoDate(a).slice(0, 4)) || 0),
      new Date().getFullYear()
    );
    const out = Array(12).fill(0);
    for (const act of running) {
      const iso = resolveActivityIsoDate(act);
      if (Number(iso.slice(0, 4)) !== latestYr) continue;
      const m = Number(iso.slice(5, 7)) - 1;
      if (m >= 0 && m <= 11) out[m] += resolveActivityDistanceMeters(act);
    }
    return out;
  }, [running]);

  const careerTotalMeters = useMemo(
    () => running.reduce((s, a) => s + resolveActivityDistanceMeters(a), 0),
    [running]
  );

  const yearlyRidge = useMemo(() => {
    const byYr = new Map<number, number>();
    for (const act of running) {
      const y = Number(resolveActivityIsoDate(act).slice(0, 4));
      if (y > 1990) byYr.set(y, (byYr.get(y) || 0) + resolveActivityDistanceMeters(act));
    }
    return Array.from(byYr.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([, v]) => v);
  }, [running]);

  const weeklyTiers52 = useMemo(() => {
    const rows = computeCareerWeeklyMosaic(running, { sport: 'Running' });
    const latest = rows[0];
    return latest ? latest.cells.map((c) => c.tier) : [];
  }, [running]);

  const posterSvg = useMemo(
    () =>
      buildMonographPosterSvg(edition, {
        athleteName: displayNameInput || athleteProfile.name || 'Athlete',
        editionLabel,
        locationLabel: locationInput || undefined,
        totalDistanceMeters,
        runCount,
        elevGainMeters,
        activeWeeklyStreak,
        avgGapLabel,
        careerTotalMeters,
        distanceUnit,
        prRows,
        highlights,
        enabledModules,
        monthlyMeters12,
        weeklyTiers52,
        yearlyRidge,
      }),
    [
      edition,
      displayNameInput,
      athleteProfile.name,
      editionLabel,
      locationInput,
      totalDistanceMeters,
      runCount,
      elevGainMeters,
      activeWeeklyStreak,
      avgGapLabel,
      careerTotalMeters,
      distanceUnit,
      prRows,
      highlights,
      enabledModules,
      monthlyMeters12,
      weeklyTiers52,
      yearlyRidge,
    ]
  );

  const previewDataUrl = useMemo(
    () => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(posterSvg)}`,
    [posterSvg]
  );

  const toggleModule = (modId: MonographModuleId) => {
    setEnabledModules((prev) =>
      prev.includes(modId) ? prev.filter((id) => id !== modId) : [...prev, modId]
    );
  };

  const handleDownloadSvg = () => {
    const slug = slugifyHandle(displayNameInput || 'athlete') || 'athlete';
    downloadSvgString(posterSvg, `meetready-monograph-${slug}-${edition.toLowerCase()}.svg`);
    setExportNotice('Vector SVG saved locally.');
  };

  const handleDownloadPng = async () => {
    setIsExporting(true);
    setExportNotice(null);
    try {
      const slug = slugifyHandle(displayNameInput || 'athlete') || 'athlete';
      await downloadPosterPngFromSvg(
        posterSvg,
        `meetready-monograph-${slug}-${edition.toLowerCase()}.png`,
        2400,
        3000
      );
      setExportNotice('2400×3000 PNG saved locally.');
    } catch (err) {
      setExportNotice(err instanceof Error ? err.message : 'PNG export failed.');
    } finally {
      setIsExporting(false);
    }
  };

  const handlePublishPublicProfile = async () => {
    if (!canPublishPublic) return;
    const cleanHandle = slugifyHandle(handleInput);
    if (cleanHandle.length < 3) {
      setPublishStatus({ kind: 'err', text: 'Handle must be at least 3 letters or numbers.' });
      return;
    }
    setIsPublishing(true);
    setPublishStatus(null);
    try {
      const publicModules = enabledModules.filter(
        (m) => m !== 'local_segments' && m !== 'weather_extremes'
      );
      // Strip 100% of Strava records AND ALL raw GPS coordinates/polylines client-side BEFORE upload
      // (Strava §5.3 compliance + home-GPS privacy + keeps JSON payload tiny under Vercel 4.5 MB limit)
      const compactActivities = localFirstPartyActs.slice(0, 5000).map((act) => ({
        id: act.id,
        sourceBadges: act.sourceBadges,
        sportCategory: act.sportCategory,
        subType: act.subType,
        environment: act.environment,
        startDateLocal: act.startDateLocal,
        distanceMeters: act.distanceMeters,
        movingTimeSecs: act.movingTimeSecs,
        elevationGainMeters: act.elevationGainMeters,
        firstHalfEf: act.firstHalfEf,
        secondHalfEf: act.secondHalfEf,
        ...(act.officialRaceData
          ? {
              officialRaceData: {
                platform: act.officialRaceData.platform,
                meetName: act.officialRaceData.meetName,
                eventLabel: act.officialRaceData.eventLabel,
                eventDistanceMeters: act.officialRaceData.eventDistanceMeters,
                fatTimeSecs: act.officialRaceData.fatTimeSecs,
                displayFatTime: act.officialRaceData.displayFatTime,
                trackType: act.officialRaceData.trackType,
                placeFinish: act.officialRaceData.placeFinish,
                timingMethod: act.officialRaceData.timingMethod,
              },
            }
          : {}),
        ...(act.stopwatchFusionMeta ? { stopwatchFusionMeta: act.stopwatchFusionMeta } : {}),
      }));
      const geoAggregate = {
        statesVisited: cleanRoomGeoHighlights.territory.statesVisited,
        countriesVisited: cleanRoomGeoHighlights.territory.countriesVisited,
        totalCitiesOrAreas: cleanRoomGeoHighlights.territory.totalCitiesOrAreas,
        uniqueStreetMiles: cleanRoomGeoHighlights.hometownStreets.uniqueStreetMiles,
        uniqueStreetKm: cleanRoomGeoHighlights.hometownStreets.uniqueStreetKm,
        newRoadPct: cleanRoomGeoHighlights.hometownStreets.newRoadPct,
        hometownLabel: cleanRoomGeoHighlights.hometownStreets.hometownLabel,
      };
      const resp = await fetch('/api/athlete/public-monograph', {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          handle: cleanHandle,
          displayName: displayNameInput.trim().slice(0, 80) || athleteProfile.name || 'Athlete',
          locationLabel: locationInput.trim().slice(0, 60) || undefined,
          enabledModules: publicModules,
          defaultUnit: publicUnit,
          activities: compactActivities,
          plannedEvents: plannedEvents.slice(0, 450),
          geoAggregate,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        setPublishStatus({
          kind: 'err',
          text: data.error || 'Could not publish public profile.',
        });
        return;
      }
      setPublishedConfig(data.config || null);
      setStravaExcludedCount(localStravaExcluded + (data.stravaRecordsExcluded || 0));
      setHandleInput(data.config?.handle || cleanHandle);
      setPublishStatus({
        kind: 'ok',
        text: `Live at /athlete/${data.config?.handle || cleanHandle}`,
      });
    } catch {
      setPublishStatus({ kind: 'err', text: 'Network error while publishing profile.' });
    } finally {
      setIsPublishing(false);
    }
  };

  const handleRevokePublicProfile = async () => {
    setIsPublishing(true);
    setPublishStatus(null);
    try {
      const resp = await fetch('/api/athlete/public-monograph', {
        method: 'DELETE',
        credentials: 'include',
      });
      if (!resp.ok) {
        const data = await resp.json().catch(() => ({}));
        setPublishStatus({ kind: 'err', text: data.error || 'Failed to revoke link.' });
        return;
      }
      setPublishedConfig(null);
      setPublishStatus({ kind: 'ok', text: 'Public link revoked immediately.' });
    } catch {
      setPublishStatus({ kind: 'err', text: 'Network error revoking profile.' });
    } finally {
      setIsPublishing(false);
    }
  };

  const publicUrl =
    publishedConfig && typeof window !== 'undefined'
      ? `${window.location.origin}/athlete/${publishedConfig.handle}`
      : publishedConfig
        ? `/athlete/${publishedConfig.handle}`
        : '';

  const handleCopyLink = async () => {
    if (!publicUrl) return;
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // ignore
    }
  };

  const displayedExcluded = Math.max(localStravaExcluded, stravaExcludedCount);

  return (
    <div
      data-testid="monograph-share-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Monograph Share Studio"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        ref={panelRef}
        className="w-full max-w-[1040px] max-h-[94vh] overflow-y-auto bg-[#F6F3EC] dark:bg-[#121413] text-[#121413] dark:text-[#F6F3EC] border-2 border-[#121413] dark:border-[#2C312E]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-1 w-full bg-[#B83A24]" />
        <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3.5 border-b border-[#CFC9BC] dark:border-[#2C312E]">
          <div>
            <h2 className="font-sans text-base sm:text-lg font-extrabold tracking-tight">
              Monograph Share Studio
            </h2>
            <p className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums">
              4:5 Print Plates · 2400×3000 PNG &amp; Vector SVG · Rendered Locally
            </p>
          </div>
          <button
            type="button"
            data-testid="monograph-share-close"
            onClick={onClose}
            aria-label="Close Monograph Share Studio"
            className="min-h-[44px] min-w-[44px] rounded-full inline-flex items-center justify-center border border-[#CFC9BC] dark:border-[#2C312E] hover:bg-[#EDE9DF] dark:hover:bg-[#1E2220] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12">
          {/* Left: Live 4:5 Poster Preview */}
          <div className="lg:col-span-5 bg-[#EDE9DF] dark:bg-[#0B0D0C] p-4 sm:p-5 flex flex-col items-center justify-center border-b lg:border-b-0 lg:border-r border-[#CFC9BC] dark:border-[#2C312E] gap-3">
            <img
              data-testid="monograph-poster-preview"
              src={previewDataUrl}
              alt={`${edition} monograph poster preview`}
              className="w-full max-w-[300px] aspect-[4/5] border border-[#121413]/20 dark:border-white/10 bg-[#F6F3EC]"
            />
            <div className="flex flex-wrap items-center justify-center gap-2 w-full">
              <button
                type="button"
                data-testid="monograph-download-png"
                disabled={isExporting}
                onClick={handleDownloadPng}
                className="min-h-[44px] flex-1 px-4 rounded-lg bg-[#121413] dark:bg-[#F6F3EC] text-[#F6F3EC] dark:text-[#121413] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isExporting ? 'Rendering…' : 'PNG 2400×3000'}</span>
              </button>
              <button
                type="button"
                data-testid="monograph-download-svg"
                onClick={handleDownloadSvg}
                className="min-h-[44px] px-4 rounded-lg border border-[#121413] dark:border-[#CFC9BC] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <span>SVG</span>
              </button>
            </div>
            {exportNotice && (
              <p className="font-mono text-[11px] text-[#1E4D36] dark:text-[#D8FF2A]">
                {exportNotice}
              </p>
            )}
          </div>

          {/* Right: Edition Picker + Module Toggles + Public Clean-Room Profile */}
          <div className="lg:col-span-7 p-4 sm:p-6 space-y-5">
            <div className="space-y-2">
              <div className="font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-[#57544D] dark:text-[#A39E93]">
                Poster Edition
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {EDITION_OPTIONS.map((opt) => {
                  const active = edition === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`monograph-edition-${opt.id.toLowerCase()}`}
                      aria-pressed={active}
                      onClick={() => setEdition(opt.id)}
                      className={`min-h-[54px] px-3.5 py-2.5 rounded-xl text-left border cursor-pointer transition-colors ${
                        active
                          ? 'border-[#B83A24] bg-[#B83A24]/10 dark:bg-[#B83A24]/20'
                          : 'border-[#CFC9BC] dark:border-[#2C312E] hover:bg-[#EDE9DF] dark:hover:bg-[#1E2220]'
                      }`}
                    >
                      <div className="text-xs font-extrabold">{opt.label}</div>
                      <div className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93]">
                        {opt.sub}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <div className="font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-[#57544D] dark:text-[#A39E93]">
                Data Modules
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {MODULE_OPTIONS.map((mod) => {
                  const checked = enabledModules.includes(mod.id);
                  return (
                    <label
                      key={mod.id}
                      className="min-h-[44px] sm:min-h-[36px] px-2.5 py-1.5 rounded-md border border-[#CFC9BC] dark:border-[#2C312E] flex items-center justify-between gap-2 text-xs cursor-pointer hover:bg-[#EDE9DF] dark:hover:bg-[#1E2220]"
                    >
                      <span className="inline-flex items-center gap-2">
                        <input
                          type="checkbox"
                          data-testid={`monograph-module-${mod.id}`}
                          checked={checked}
                          onChange={() => toggleModule(mod.id)}
                          className="accent-[#B83A24] w-4 h-4"
                        />
                        <span className="font-semibold">{mod.label}</span>
                      </span>
                      {mod.localOnly && (
                        <span
                          title="Included in local PNG/SVG posters only — excluded from public profile URLs"
                          className="font-mono text-[10px] uppercase px-1.5 py-0.5 rounded bg-[#121413] text-[#F6F3EC] dark:bg-[#2C312E] shrink-0"
                        >
                          Poster only
                        </span>
                      )}
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Public Profile (/athlete/:handle) Section — Strictly Verified Adult 18+ Clean-Room */}
            <div className="pt-4 border-t-2 border-[#121413] dark:border-[#2C312E] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-2">
                  <Globe className="w-4 h-4 text-[#B83A24]" />
                  <h3 className="text-sm font-extrabold">Public Athlete Monograph</h3>
                </div>
                <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold uppercase text-[#1E4D36] dark:text-[#D8FF2A]">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Client-Filtered First-Party</span>
                </span>
              </div>

              {isMinorU18 ? (
                <div
                  data-testid="public-monograph-minor-blocked"
                  className="p-3 border border-[#B83A24] bg-[#B83A24]/5 text-xs text-[#121413] dark:text-[#F6F3EC]"
                >
                  Public profile links are disabled for U18 athlete accounts under MeetReady
                  SafeSport policy. Local 4:5 poster downloads remain available above.
                </div>
              ) : !hasVerifiedAdultDob ? (
                <div
                  data-testid="public-monograph-dob-required"
                  className="p-3 border border-[#CFC9BC] dark:border-[#2C312E] bg-[#EDE9DF] dark:bg-[#1A1D1B] text-xs text-[#121413] dark:text-[#F6F3EC]"
                >
                  Verify your birth month and year in Settings to confirm you are 18+ before
                  publishing a public profile link. Local 4:5 poster downloads remain available above.
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums">
                    Adult 18+ opt-in · Excludes all Strava records &amp; segments
                    {displayedExcluded > 0 ? ` (${displayedExcluded} filtered locally)` : ''} and
                    never uploads GPS routes or coordinates.
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <label className="space-y-1 text-[11px] font-mono">
                      <span className="text-[#57544D] dark:text-[#A39E93]">Handle</span>
                      <input
                        type="text"
                        maxLength={32}
                        data-testid="public-monograph-handle-input"
                        value={handleInput}
                        onChange={(e) => setHandleInput(e.target.value)}
                        placeholder="elliot-tally"
                        className="w-full min-h-[44px] sm:min-h-[36px] px-2.5 rounded-md bg-white dark:bg-[#1A1D1B] border border-[#CFC9BC] dark:border-[#2C312E] text-xs font-mono"
                      />
                    </label>
                    <label className="space-y-1 text-[11px] font-mono">
                      <span className="text-[#57544D] dark:text-[#A39E93]">Display Name</span>
                      <input
                        type="text"
                        maxLength={80}
                        data-testid="public-monograph-name-input"
                        value={displayNameInput}
                        onChange={(e) => setDisplayNameInput(e.target.value)}
                        className="w-full min-h-[44px] sm:min-h-[36px] px-2.5 rounded-md bg-white dark:bg-[#1A1D1B] border border-[#CFC9BC] dark:border-[#2C312E] text-xs font-sans font-semibold"
                      />
                    </label>
                    <label className="space-y-1 text-[11px] font-mono">
                      <span className="text-[#57544D] dark:text-[#A39E93]">Region / Unit</span>
                      <div className="flex gap-1">
                        <input
                          type="text"
                          maxLength={60}
                          value={locationInput}
                          onChange={(e) => setLocationInput(e.target.value)}
                          placeholder="Seattle, WA"
                          className="min-w-0 flex-1 min-h-[44px] sm:min-h-[36px] px-2 rounded-md bg-white dark:bg-[#1A1D1B] border border-[#CFC9BC] dark:border-[#2C312E] text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => setPublicUnit((u) => (u === 'mi' ? 'km' : 'mi'))}
                          className="min-h-[44px] sm:min-h-[36px] px-3 rounded-lg border border-[#CFC9BC] dark:border-[#2C312E] font-mono text-xs font-bold uppercase cursor-pointer"
                        >
                          {publicUnit}
                        </button>
                      </div>
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      data-testid="public-monograph-publish-btn"
                      disabled={isPublishing}
                      onClick={handlePublishPublicProfile}
                      className="min-h-[44px] px-4 rounded-lg bg-[#B83A24] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      {isPublishing
                        ? 'Publishing…'
                        : publishedConfig
                          ? 'Update Public Profile'
                          : 'Publish /athlete/' + (slugifyHandle(handleInput) || 'handle')}
                    </button>

                    {publishedConfig && (
                      <>
                        <button
                          type="button"
                          onClick={handleCopyLink}
                          className="min-h-[44px] px-4 rounded-lg border border-[#121413] dark:border-[#CFC9BC] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          {copiedUrl ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copiedUrl ? 'Copied' : 'Copy Link'}</span>
                        </button>
                        <a
                          href={`/athlete/${publishedConfig.handle}`}
                          target="_blank"
                          rel="noreferrer"
                          className="min-h-[44px] px-3 rounded-lg border border-[#CFC9BC] dark:border-[#2C312E] text-xs font-bold inline-flex items-center gap-1.5"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Open</span>
                        </a>
                        <button
                          type="button"
                          data-testid="public-monograph-revoke-btn"
                          disabled={isPublishing}
                          onClick={handleRevokePublicProfile}
                          className="min-h-[44px] px-4 rounded-lg border border-[#B83A24] text-[#B83A24] dark:text-[#FF7D66] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Revoke</span>
                        </button>
                      </>
                    )}
                  </div>

                  {publishStatus && (
                    <p
                      data-testid="public-monograph-status"
                      className={`font-mono text-[11px] ${
                        publishStatus.kind === 'ok'
                          ? 'text-[#1E4D36] dark:text-[#D8FF2A]'
                          : 'text-[#B83A24] dark:text-[#FF7D66]'
                      }`}
                    >
                      {publishStatus.text}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const MonographShareModal: React.FC<MonographShareModalProps> = (props) => {
  if (!props.isOpen) return null;
  const { isOpen: _open, ...rest } = props;
  return <MonographShareModalInner {...rest} />;
};
