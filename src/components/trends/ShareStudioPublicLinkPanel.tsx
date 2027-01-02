import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Globe,
  ShieldCheck,
  Trash2,
} from '../icons/PhosphorIcons';
import type {
  AthleteProfile,
  DistanceUnit,
  MonographModuleId,
  PlannedWorkoutEvent,
  PublicMonographConfig,
  PublicShowcaseBadge,
  UnifiedActivity,
} from '../../types';
import { computeRetrospectiveHighlights } from '../../physiology/retrospectiveHighlightsEngine';
import {
  CRAFT_BADGE_TIER_LABELS,
  evaluateAllCraftBadges,
} from '../../physiology/craftBadgesEngine';
import { readSignatureBadgeIds } from '../../utils/badgeShowcaseStorage';
import { resolveAthleteAgeTier } from '../../physiology/ageAndComplianceEngine';

export interface ShareStudioPublicLinkPanelProps {
  activities: UnifiedActivity[];
  plannedEvents: PlannedWorkoutEvent[];
  athleteProfile: AthleteProfile;
  distanceUnit: DistanceUnit;
  enabledModules: MonographModuleId[];
  displayName: string;
  locationLabel: string;
  onSyncConfig: (patch: {
    displayName?: string;
    locationLabel?: string;
    enabledModules?: MonographModuleId[];
  }) => void;
}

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

export const ShareStudioPublicLinkPanel: React.FC<ShareStudioPublicLinkPanelProps> = ({
  activities,
  plannedEvents,
  athleteProfile,
  distanceUnit,
  enabledModules,
  displayName,
  locationLabel,
  onSyncConfig,
}) => {
  const ageTier = useMemo(
    () =>
      athleteProfile.birthMonthYear
        ? resolveAthleteAgeTier({ birthMonthYear: athleteProfile.birthMonthYear })
        : null,
    [athleteProfile.birthMonthYear]
  );
  const hasVerifiedAdultDob = Boolean(
    athleteProfile.birthMonthYear && ageTier && !ageTier.isMinorU18
  );
  const isMinorU18 = Boolean(ageTier?.isMinorU18);
  const canPublishPublic = hasVerifiedAdultDob;

  const [publishedConfig, setPublishedConfig] = useState<PublicMonographConfig | null>(null);
  const [stravaExcludedCount, setStravaExcludedCount] = useState<number>(0);
  const [handleInput, setHandleInput] = useState<string>(() =>
    slugifyHandle(displayName || athleteProfile.name || 'athlete')
  );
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
          if (data.config.defaultUnit === 'km' || data.config.defaultUnit === 'mi') {
            setPublicUnit(data.config.defaultUnit);
          }
          onSyncConfig({
            displayName: data.config.displayName,
            locationLabel: data.config.locationLabel,
            enabledModules:
              Array.isArray(data.config.enabledModules) && data.config.enabledModules.length > 0
                ? data.config.enabledModules
                : undefined,
          });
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
  }, [canPublishPublic, onSyncConfig]);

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
      // Strip 100% of Strava records AND raw GPS polylines client-side BEFORE upload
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
      const badgeEvals = evaluateAllCraftBadges({
        activities: localFirstPartyActs,
        plannedEvents,
        athleteProfile: null,
        distanceUnit: publicUnit,
      });
      const unlockedBadges = badgeEvals.filter((b) => b.unlocked);
      const pinnedIds = readSignatureBadgeIds();
      const pinnedBadges = pinnedIds
        .map((id) => unlockedBadges.find((b) => b.def.id === id))
        .filter((b): b is NonNullable<typeof b> => Boolean(b));
      const fallbackBadges = unlockedBadges
        .filter((b) => !pinnedIds.includes(b.def.id))
        .sort((a, b) => (b.tier || 1) - (a.tier || 1));
      const featuredBadges: PublicShowcaseBadge[] = [...pinnedBadges, ...fallbackBadges]
        .slice(0, 4)
        .map((b) => {
          const tier = (b.tier && b.tier >= 1 && b.tier <= 5 ? b.tier : 1) as 1 | 2 | 3 | 4 | 5;
          return {
            id: b.def.id,
            title: b.def.name,
            tier,
            tierLabel: b.tierLabel || CRAFT_BADGE_TIER_LABELS[tier] || 'Base',
            emblem: b.def.emblemKind,
            accentHex: b.def.accentHex || '#B83A24',
            evidenceSummary: (b.evidenceSummary || b.def.criteriaShort || '').slice(0, 80),
          };
        });
      const resp = await fetch('/api/athlete/public-monograph', {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          handle: cleanHandle,
          displayName: displayName.trim().slice(0, 80) || athleteProfile.name || 'Athlete',
          locationLabel: locationLabel.trim().slice(0, 60) || undefined,
          enabledModules: publicModules,
          defaultUnit: publicUnit,
          activities: compactActivities,
          plannedEvents: plannedEvents.slice(0, 450),
          geoAggregate,
          featuredBadges,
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
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-2">
          <Globe className="w-4 h-4 text-[#B83A24]" />
          <h3 className="text-sm font-extrabold">Public Athlete Recap Link</h3>
        </div>
        <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold uppercase text-[#1E4D36] dark:text-[#D8FF2A]">
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>Client-Filtered First-Party</span>
        </span>
      </div>

      <p className="text-xs text-[#57544D] dark:text-[#A39E93] leading-relaxed">
        Share a live interactive web link (<code className="font-mono">meetready.app/athlete/handle</code>) with your story deck, PR chronometer, consistency grid, track oval, and territory map.
      </p>

      {isMinorU18 ? (
        <div
          data-testid="public-monograph-minor-blocked"
          className="p-3.5 rounded-lg border border-[#B83A24] bg-[#B83A24]/5 text-xs text-[#121413] dark:text-[#F6F3EC]"
        >
          Public profile links are disabled for U18 athlete accounts under MeetReady SafeSport
          policy. Local PNG cards, stickers, and route-web posters remain available in the other tabs.
        </div>
      ) : !hasVerifiedAdultDob ? (
        <div
          data-testid="public-monograph-dob-required"
          className="p-3.5 rounded-lg border border-[#CFC9BC] dark:border-[#2C312E] bg-[#EDE9DF] dark:bg-[#1A1D1B] text-xs text-[#121413] dark:text-[#F6F3EC]"
        >
          Verify your birth month and year in Settings to confirm you are 18+ before publishing a
          public link. Local PNG cards, stickers, and route-web posters remain available in the other tabs.
        </div>
      ) : (
        <div className="space-y-3">
          <p className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums">
            Adult 18+ opt-in · Excludes all Strava records &amp; segments
            {displayedExcluded > 0 ? ` (${displayedExcluded} filtered locally)` : ''} and never
            uploads raw GPS coordinates.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="space-y-1 text-[11px] font-mono">
              <span className="text-[#57544D] dark:text-[#A39E93]">Public Handle</span>
              <input
                type="text"
                maxLength={32}
                data-testid="public-monograph-handle-input"
                value={handleInput}
                onChange={(e) => setHandleInput(e.target.value)}
                placeholder="elliot-tally"
                className="w-full min-h-[44px] px-3 rounded-lg bg-white dark:bg-[#1A1D1B] border border-[#CFC9BC] dark:border-[#2C312E] text-xs font-mono"
              />
            </label>
            <label className="space-y-1 text-[11px] font-mono">
              <span className="text-[#57544D] dark:text-[#A39E93]">Default Unit</span>
              <div className="flex gap-1.5">
                {(['mi', 'km'] as const).map((u) => (
                  <button
                    key={u}
                    type="button"
                    aria-pressed={publicUnit === u}
                    onClick={() => setPublicUnit(u)}
                    className={`flex-1 min-h-[44px] rounded-lg border font-mono text-xs font-bold uppercase cursor-pointer ${
                      publicUnit === u
                        ? 'bg-[#121413] dark:bg-[#F6F3EC] text-[#F6F3EC] dark:text-[#121413] border-[#121413] dark:border-[#F6F3EC]'
                        : 'border-[#CFC9BC] dark:border-[#2C312E]'
                    }`}
                  >
                    {u}
                  </button>
                ))}
              </div>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              data-testid="public-monograph-publish-btn"
              disabled={isPublishing}
              onClick={handlePublishPublicProfile}
              className="min-h-[44px] px-5 rounded-lg bg-[#B83A24] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {isPublishing
                ? 'Publishing…'
                : publishedConfig
                  ? 'Update Public Link'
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
                  className="min-h-[44px] px-3.5 rounded-lg border border-[#CFC9BC] dark:border-[#2C312E] text-xs font-bold inline-flex items-center gap-1.5"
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
  );
};
