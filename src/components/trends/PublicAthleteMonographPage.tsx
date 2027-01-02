import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ExternalLink,
  ShareNetwork,
  ShieldCheck,
} from '../icons/PhosphorIcons';
import { AeroPulseLogo } from '../AeroPulseLogo';
import type {
  CuratedShareSummary,
  MonographModuleId,
  PublicMonographSnapshot,
  StoryDeckCardId,
} from '../../types';
import { formatDistance, formatPace } from '../../utils/formatters';
import {
  buildInstagramShareCaption,
  MEETREADY_INSTAGRAM_HANDLE,
  MEETREADY_INSTAGRAM_URL,
  shareCanvasForInstagram,
} from '../../utils/shareStudioCurator';
import {
  ensureShareStudioFontsReady,
  renderStoryDeckCard,
} from '../../utils/shareStudioCanvasEngine';
import {
  SculpturalTrackOvalGraphic,
  TerritoryTileMapGraphic,
} from './PublicTerritoryAndOvalGraphics';
import { CraftBadgeEmblem } from './CraftBadgeEmblem';

export interface PublicAthleteMonographPageProps {
  handle: string;
  onExit: () => void;
}

const MOSAIC_COLORS_CLASS: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'bg-[#E5E0D4] dark:bg-[#222624]',
  1: 'bg-[#A7DFC5] dark:bg-[#064E3B]',
  2: 'bg-[#49B98A] dark:bg-[#059669]',
  3: 'bg-[#1E7E57] dark:bg-[#10B981]',
  4: 'bg-[#1E4D36] dark:bg-[#34D399]',
};

export const PublicAthleteMonographPage: React.FC<PublicAthleteMonographPageProps> = ({
  handle,
  onExit,
}) => {
  const [snapshot, setSnapshot] = useState<PublicMonographSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [viewerUnit, setViewerUnit] = useState<'mi' | 'km' | null>(null);
  const [selectedYear, setSelectedYear] = useState<number | 'ALL'>('ALL');
  const [activeCardIdx, setActiveCardIdx] = useState(0);
  const [isLedgerOpen, setIsLedgerOpen] = useState(false);
  const [shareNotice, setShareNotice] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [hoveredCurveIdx, setHoveredCurveIdx] = useState<number | null>(null);
  const [hoveredMosaic, setHoveredMosaic] = useState<{
    year: number;
    weekIndex: number;
    startDateIso: string;
    distanceMeters: number;
    sessionCount: number;
    hasOfficialRace: boolean;
  } | null>(null);

  const fetchSnapshot = useCallback(() => {
    setRetryCount((c) => c + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 12_000);
    setLoading(true);
    setErrorMsg(null);
    fetch(`/api/public/athlete/${encodeURIComponent(handle)}`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || 'Public athlete recap not found.');
        }
        return res.json() as Promise<{ snapshot: PublicMonographSnapshot }>;
      })
      .then((data) => {
        if (!controller.signal.aborted) {
          setSnapshot(data.snapshot);
          if (data.snapshot.availableYears.length > 0) {
            setSelectedYear(data.snapshot.availableYears[0]);
          }
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setErrorMsg(
            err instanceof Error && err.name === 'AbortError'
              ? 'Request timed out. Please retry.'
              : err instanceof Error
                ? err.message
                : 'Unable to load profile.'
          );
          setLoading(false);
        }
      })
      .finally(() => {
        window.clearTimeout(timeoutId);
      });
    return () => {
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, [handle, retryCount]);

  const unit = viewerUnit || snapshot?.config.defaultUnit || 'mi';
  const unitLabel = unit === 'km' ? 'km' : 'mi';
  const unitFactor = unit === 'km' ? 1000 : 1609.344;

  const enabledModules = useMemo<Set<MonographModuleId>>(
    () => new Set((snapshot?.config.enabledModules || []).filter((m) => m !== 'local_segments')),
    [snapshot?.config.enabledModules]
  );
  const has = useCallback((m: MonographModuleId) => enabledModules.has(m), [enabledModules]);

  const activeYearRow = useMemo(() => {
    if (!snapshot || selectedYear === 'ALL') return null;
    return snapshot.yearlySummaries.find((y) => y.year === selectedYear) || null;
  }, [snapshot, selectedYear]);

  const displayDistanceMeters = activeYearRow
    ? activeYearRow.distanceMeters
    : snapshot?.totalDistanceMeters || 0;
  const displayRunCount = activeYearRow
    ? activeYearRow.runCount
    : snapshot?.firstPartyActivityCount || 0;
  const displayAvgPace = activeYearRow
    ? activeYearRow.avgPaceSecsPerKm
    : snapshot?.avgPaceSecsPerKm || null;
  const totalDisplay =
    displayDistanceMeters >= unitFactor * 100
      ? Math.round(displayDistanceMeters / unitFactor).toLocaleString()
      : (displayDistanceMeters / unitFactor).toFixed(1);

  const deckCards = useMemo<StoryDeckCardId[]>(() => {
    if (!snapshot) return ['VOLUME_COVER'];
    const cards: StoryDeckCardId[] = ['VOLUME_COVER'];
    if (has('pr_chronometer') && snapshot.prMatrix.some((p) => p.allTimeDisplay)) {
      cards.push('BREAKTHROUGH_PR');
    }
    if (snapshot.mosaicYears.length > 0) cards.push('CONSISTENCY');
    if (
      (has('track_laps') && snapshot.highlights.trackLaps.lifetimeLaps400m > 0) ||
      (has('territory') &&
        (snapshot.highlights.territory.statesVisited.length > 0 ||
          snapshot.highlights.territory.countriesVisited.length > 0))
    ) {
      cards.push('TRACK_TERRITORY');
    }
    return cards;
  }, [snapshot, has]);

  const activeMosaicRow = useMemo(() => {
    if (!snapshot || snapshot.mosaicYears.length === 0) return null;
    if (selectedYear !== 'ALL') {
      const exact = snapshot.mosaicYears.find((y) => y.year === selectedYear);
      if (exact) return exact;
    }
    return snapshot.mosaicYears[0];
  }, [snapshot, selectedYear]);

  const curveGeometry = useMemo(() => {
    const pts = snapshot?.trailing365Series || [];
    if (pts.length < 2) return null;
    const W = 920;
    const H = 220;
    const pL = 54;
    const pR = 20;
    const pT = 18;
    const pB = 30;
    const maxV = Math.max(1, ...pts.map((p) => p.valueMeters));
    const xOf = (i: number) => pL + (i / (pts.length - 1)) * (W - pL - pR);
    const yOf = (v: number) => H - pB - (v / maxV) * (H - pT - pB);
    const pathD = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(p.valueMeters).toFixed(1)}`)
      .join(' ');
    const areaD = `${pathD} L${xOf(pts.length - 1).toFixed(1)},${H - pB} L${pL},${H - pB} Z`;
    return { W, H, pL, pR, pT, pB, maxV, pts, xOf, yOf, pathD, areaD };
  }, [snapshot?.trailing365Series]);

  const handleShareHeroCard = async () => {
    if (!snapshot) return;
    const activeCardId = deckCards[activeCardIdx % deckCards.length] || 'VOLUME_COVER';
    const topPrs = snapshot.prMatrix
      .filter((r) => r.allTimeDisplay)
      .slice(0, 3)
      .map((r) => ({
        label: r.label.toUpperCase(),
        displayTime: r.allTimeDisplay!,
        isOfficialFat: Boolean(r.allTimeSource && r.allTimeSource.toUpperCase().includes('FAT')),
        is12MoPr: r.isMatchedIn12Mo,
        deltaLabel: r.isMatchedIn12Mo ? '12-MO PR' : null,
        sourceLabel: r.allTimeSource || 'MeetReady',
      }));

    const synthSummary: CuratedShareSummary = {
      athleteName: snapshot.config.displayName,
      locationLabel: snapshot.config.locationLabel || '',
      periodLabel: selectedYear === 'ALL' ? 'All Time' : String(selectedYear),
      periodShortTag: selectedYear === 'ALL' ? 'ALL TIME' : String(selectedYear),
      distanceUnit: unit,
      unitUpper: unitLabel.toUpperCase(),
      unitWordUpper: unit === 'km' ? 'KILOMETERS' : 'MILES',
      totalDistanceMeters: displayDistanceMeters,
      displayDistanceNumber: totalDisplay,
      careerDistanceMeters: snapshot.totalDistanceMeters,
      runCount: displayRunCount,
      activeDaysCount: activeMosaicRow
        ? activeMosaicRow.cells.reduce((s, c) => s + c.sessionCount, 0)
        : displayRunCount,
      elevGainMeters: snapshot.highlights.elevationEquivalents.annualElevGainMeters,
      elevGainDisplay:
        snapshot.highlights.elevationEquivalents.annualElevGainMeters >= 100
          ? unit === 'km'
            ? `+${Math.round(snapshot.highlights.elevationEquivalents.annualElevGainMeters).toLocaleString()} M`
            : `+${Math.round(snapshot.highlights.elevationEquivalents.annualElevGainMeters * 3.28084).toLocaleString()} FT`
          : null,
      rainierMultiples: snapshot.highlights.elevationEquivalents.rainierMultiples,
      avgPaceLabel: displayAvgPace ? formatPace(displayAvgPace, unit) : '—',
      activeWeeklyStreak: snapshot.activeWeeklyStreak,
      longestWeeklyStreak: snapshot.activeWeeklyStreak,
      earnedPersonaBadge:
        snapshot.activeWeeklyStreak >= 2
          ? `${snapshot.activeWeeklyStreak} WEEKS UNBROKEN`
          : `${displayRunCount} SESSIONS VERIFIED`,
      heroPr: topPrs[0] || null,
      topPrs,
      fastestYearNote: null,
      nonZeroHighlights: [],
      availableStoryCards: deckCards,
      elevationProfile32: Array(32).fill(0.35),
      monthlyMeters12: Array(12).fill(0),
      weeklyCells52: (activeMosaicRow?.cells || []).map((c) => ({
        tier: c.tier,
        hasOfficialRace: c.hasOfficialRace,
      })),
      trackLaps400m:
        snapshot.highlights.trackLaps.ytdLaps400m || snapshot.highlights.trackLaps.lifetimeLaps400m,
      trackOvalDistanceLabel: `${(
        ((snapshot.highlights.trackLaps.ytdLaps400m || snapshot.highlights.trackLaps.lifetimeLaps400m) *
          400) /
        unitFactor
      ).toFixed(1)} ${unitLabel.toUpperCase()} ON THE TRACK`,
      statesVisited: snapshot.highlights.territory.statesVisited,
      countriesVisited: snapshot.highlights.territory.countriesVisited,
      uniqueStreetLabel:
        snapshot.highlights.hometownStreets.uniqueStreetMiles >= 1
          ? `${unit === 'km' ? snapshot.highlights.hometownStreets.uniqueStreetKm : snapshot.highlights.hometownStreets.uniqueStreetMiles} ${unitLabel.toUpperCase()} STREETS`
          : null,
      newRoadPct: snapshot.highlights.hometownStreets.newRoadPct,
      negativeSplitPct: snapshot.highlights.negativeSplitPct,
      routePolylines: [],
      highlights: { ...snapshot.highlights, localStravaSegments: null },
    };

    try {
      await ensureShareStudioFontsReady();
      const canvas = document.createElement('canvas');
      renderStoryDeckCard(canvas, activeCardId, synthSummary, { includeIgTag: true });
      const res = await shareCanvasForInstagram(canvas, {
        filename: `meetready-${snapshot.config.handle}-${activeCardId.toLowerCase()}.png`,
        caption: buildInstagramShareCaption(synthSummary),
        title: `${snapshot.config.displayName} · MeetReady`,
        preferWebShare: true,
      });
      if (res.method === 'DOWNLOADED') {
        setShareNotice(`Card saved · tag ${MEETREADY_INSTAGRAM_HANDLE}`);
        setTimeout(() => setShareNotice(null), 3000);
      }
    } catch {
      setShareNotice('Could not export card.');
    }
  };

  if (loading) {
    return (
      <div
        role="status"
        className="min-h-screen bg-[#121413] text-[#F6F3EC] flex items-center justify-center font-mono text-xs"
      >
        Loading athlete recap…
      </div>
    );
  }

  if (errorMsg || !snapshot) {
    return (
      <div className="min-h-screen bg-[#F6F3EC] dark:bg-[#121413] text-[#121413] dark:text-[#F6F3EC] flex flex-col items-center justify-center gap-4 px-6 text-center">
        <AeroPulseLogo surface="on-light" size="sm" />
        <h1 className="font-sans text-2xl font-extrabold tracking-tight">Profile Unavailable</h1>
        <p className="font-mono text-xs text-[#57544D] dark:text-[#A39E93] max-w-md">
          {errorMsg || 'This public athlete recap has been revoked or does not exist.'}
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={fetchSnapshot}
            className="min-h-[44px] px-5 rounded-full border border-[#121413] dark:border-[#CFC9BC] text-xs font-bold cursor-pointer"
          >
            Retry
          </button>
          <button
            type="button"
            onClick={onExit}
            className="min-h-[44px] px-5 rounded-full bg-[#121413] dark:bg-[#F6F3EC] text-[#F6F3EC] dark:text-[#121413] text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to MeetReady</span>
          </button>
        </div>
      </div>
    );
  }

  const chronometerPrs = snapshot.prMatrix.filter((r) => r.allTimeDisplay).slice(0, 4);
  const yearTabs: Array<number | 'ALL'> = [...snapshot.availableYears.slice(0, 3), 'ALL'];
  const currentCardId = deckCards[activeCardIdx % deckCards.length] || 'VOLUME_COVER';
  const showTrackCard =
    has('track_laps') &&
    (snapshot.highlights.trackLaps.ytdLaps400m > 0 ||
      snapshot.highlights.trackLaps.lifetimeLaps400m > 0);
  const showTerritoryCard =
    has('territory') &&
    (snapshot.highlights.territory.statesVisited.length > 0 ||
      snapshot.highlights.territory.countriesVisited.length > 0);

  const renderPreviewCardFace = (cid: StoryDeckCardId) => {
    if (cid === 'VOLUME_COVER') {
      return (
        <div className="w-full h-full bg-[#B83A24] text-white p-4 flex flex-col justify-between relative overflow-hidden">
          <svg
            aria-hidden="true"
            viewBox="0 0 180 320"
            className="absolute inset-0 w-full h-full opacity-25 pointer-events-none"
          >
            {[0, 1, 2, 3].map((lane) => (
              <ellipse
                key={lane}
                cx="165"
                cy="30"
                rx={55 + lane * 14}
                ry={95 + lane * 16}
                fill="none"
                stroke="#F6F3EC"
                strokeWidth="1.5"
              />
            ))}
          </svg>
          <div className="relative font-mono text-[10px] font-bold tracking-[0.08em] opacity-90">
            {selectedYear === 'ALL' ? 'CAREER' : selectedYear}
          </div>
          <div className="relative text-center">
            <div className="font-['Barlow_Condensed',sans-serif] text-5xl font-extrabold leading-none tracking-tight">
              {totalDisplay}
            </div>
            <div className="font-mono text-[10px] font-bold uppercase tracking-[0.08em] mt-1">
              {unit === 'km' ? 'Kilometers' : 'Miles'}
            </div>
          </div>
          <div className="relative text-center font-mono text-[9px] opacity-85 truncate">
            {displayRunCount} runs · MeetReady
          </div>
        </div>
      );
    }
    if (cid === 'BREAKTHROUGH_PR') {
      const top = chronometerPrs[0];
      return (
        <div className="w-full h-full bg-[#121413] text-[#F6F3EC] p-4 flex flex-col justify-between border border-[#2C312E]">
          <div className="font-mono text-[9px] uppercase text-[#D8FF2A] font-bold tracking-[0.08em]">
            {top?.isMatchedIn12Mo ? '12-Mo PR' : 'PR Clock'}
          </div>
          <div className="text-center">
            <div className="font-['Barlow_Condensed',sans-serif] text-4xl font-extrabold text-[#D8FF2A] leading-none">
              {top?.allTimeDisplay || '—'}
            </div>
            <div className="font-mono text-[10px] uppercase mt-1 text-[#D6D1C7]">
              {top?.label || 'Personal Record'}
            </div>
          </div>
          <div className="space-y-1 font-mono text-[9px] text-[#A39E93] tabular-nums">
            {chronometerPrs.slice(1, 3).map((p) => (
              <div key={p.bracketKey} className="flex justify-between">
                <span>{p.label}</span>
                <span className="text-[#F6F3EC] font-bold">{p.allTimeDisplay}</span>
              </div>
            ))}
          </div>
        </div>
      );
    }
    if (cid === 'CONSISTENCY') {
      return (
        <div className="w-full h-full bg-[#F6F3EC] text-[#121413] p-4 flex flex-col justify-between">
          <div className="font-mono text-[9px] uppercase text-[#57544D] tracking-[0.06em]">
            Consistency
          </div>
          <div className="text-center">
            <div className="font-['Barlow_Condensed',sans-serif] text-4xl font-extrabold leading-none">
              {snapshot.activeWeeklyStreak >= 2 ? snapshot.activeWeeklyStreak : displayRunCount}
            </div>
            <div className="font-['Barlow_Condensed',sans-serif] text-xl font-extrabold uppercase leading-tight">
              {snapshot.activeWeeklyStreak >= 2 ? 'Weeks Unbroken' : 'Runs Logged'}
            </div>
          </div>
          <div className="grid grid-cols-13 gap-[2px]">
            {(activeMosaicRow?.cells || []).slice(0, 39).map((c) => (
              <span
                key={c.weekIndex}
                className={`h-2 rounded-[1px] ${MOSAIC_COLORS_CLASS[c.tier]}`}
              />
            ))}
          </div>
        </div>
      );
    }
    return (
      <div className="w-full h-full bg-[#1E4D36] text-white p-4 flex flex-col justify-between">
        <div className="font-mono text-[9px] uppercase tracking-[0.06em] text-[#D8FF2A]">
          Track &amp; Territory
        </div>
        <div className="text-center">
          <div className="font-['Barlow_Condensed',sans-serif] text-4xl font-extrabold leading-none">
            {showTrackCard
              ? `${(snapshot.highlights.trackLaps.ytdLaps400m || snapshot.highlights.trackLaps.lifetimeLaps400m).toLocaleString()}`
              : `${snapshot.highlights.territory.statesVisited.length}`}
          </div>
          <div className="font-mono text-[10px] uppercase mt-1">
            {showTrackCard ? 'Track Laps' : 'States Logged'}
          </div>
        </div>
        <div className="text-center font-mono text-[9px] opacity-85">
          {snapshot.highlights.territory.statesVisited.length} st ·{' '}
          {snapshot.highlights.territory.countriesVisited.length} ct
        </div>
      </div>
    );
  };

  return (
    <div
      data-testid="public-athlete-monograph-page"
      className="min-h-screen bg-[#F6F3EC] dark:bg-[#121413] text-[#121413] dark:text-[#F6F3EC] font-sans"
    >
      {/* Slim Track Asphalt Top Nav */}
      <header className="bg-[#121413] text-[#F6F3EC] border-b border-[#2C312E]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onExit}
              className="min-h-[44px] inline-flex items-center gap-2 cursor-pointer hover:opacity-85 shrink-0"
            >
              <AeroPulseLogo surface="on-dark" size="sm" />
            </button>
            <span className="hidden sm:inline font-mono text-xs text-[#A39E93] truncate">
              @{snapshot.config.handle}
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {/* Year / All-Time Segmented Switcher */}
            <div
              role="group"
              aria-label="Year filter"
              className="hidden md:inline-flex items-center rounded-full bg-[#1C201E] p-1 font-mono text-[11px]"
            >
              {yearTabs.map((yr) => {
                const active = selectedYear === yr;
                return (
                  <button
                    key={String(yr)}
                    type="button"
                    data-testid={`public-year-${String(yr).toLowerCase()}`}
                    aria-pressed={active}
                    onClick={() => setSelectedYear(yr)}
                    className={`min-h-[30px] px-3 rounded-full font-bold uppercase cursor-pointer ${
                      active ? 'bg-[#D8FF2A] text-[#121413]' : 'text-[#D6D1C7] hover:text-white'
                    }`}
                  >
                    {yr === 'ALL' ? 'All Time' : yr}
                  </button>
                );
              })}
            </div>

            {/* Unit Switcher */}
            <div
              role="group"
              aria-label="Display unit"
              className="inline-flex rounded-full bg-[#1C201E] p-0.5 font-mono text-[11px]"
            >
              {(['mi', 'km'] as const).map((u) => (
                <button
                  key={u}
                  type="button"
                  data-testid={`public-unit-${u}`}
                  aria-pressed={unit === u}
                  onClick={() => setViewerUnit(u)}
                  className={`min-h-[32px] px-2.5 rounded-full font-bold uppercase cursor-pointer ${
                    unit === u ? 'bg-[#F6F3EC] text-[#121413]' : 'text-[#D6D1C7]'
                  }`}
                >
                  {u}
                </button>
              ))}
            </div>

            <button
              type="button"
              data-testid="public-share-card-btn"
              onClick={handleShareHeroCard}
              className="min-h-[40px] px-3.5 rounded-full border border-[#3C423F] hover:bg-[#1E2220] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ShareNetwork className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Share Card</span>
            </button>
          </div>
        </div>
      </header>

      {/* Dark Editorial Hero Split + Interactive Story Card Deck Carousel */}
      <section className="relative bg-[#121413] text-[#F6F3EC] overflow-hidden py-10 sm:py-16 border-b border-[#2C312E]">
        <div
          aria-hidden="true"
          className="absolute right-0 top-1/2 -translate-y-1/2 w-[520px] h-[520px] rounded-full bg-[#B83A24]/25 blur-[110px] pointer-events-none"
        />
        <div className="relative max-w-[1200px] mx-auto px-4 sm:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          {/* Left Identity & Big Volume */}
          <div className="lg:col-span-7 space-y-4">
            <div className="inline-flex flex-wrap items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-[0.1em] text-[#A39E93]">
              {snapshot.config.locationLabel && <span>{snapshot.config.locationLabel}</span>}
              {snapshot.config.disciplineLabel && <span>· {snapshot.config.disciplineLabel}</span>}
              <span className="inline-flex items-center gap-1 text-[#D8FF2A]">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Verified First-Party</span>
              </span>
            </div>

            <div className="space-y-1">
              <h1 className="font-['Barlow_Condensed',sans-serif] text-5xl sm:text-7xl font-extrabold uppercase tracking-[-0.015em] leading-[0.9] text-white">
                {snapshot.config.displayName}
              </h1>
              <div className="font-['Barlow_Condensed',sans-serif] text-5xl sm:text-7xl font-extrabold uppercase tracking-[-0.02em] leading-[0.92] text-[#F6F3EC] tabular-nums">
                {totalDisplay} <span className="text-[#D8FF2A]">{unitLabel.toUpperCase()}</span>
              </div>
            </div>

            <p className="font-mono text-xs text-[#D6D1C7] tabular-nums">
              {[
                `${displayRunCount} ${displayRunCount === 1 ? 'run' : 'runs'}`,
                snapshot.highlights.elevationEquivalents.annualElevGainMeters >= 100
                  ? unit === 'km'
                    ? `+${Math.round(snapshot.highlights.elevationEquivalents.annualElevGainMeters).toLocaleString()} m`
                    : `+${Math.round(snapshot.highlights.elevationEquivalents.annualElevGainMeters * 3.28084).toLocaleString()} ft`
                  : null,
                snapshot.activeWeeklyStreak >= 2 ? `${snapshot.activeWeeklyStreak}-wk streak` : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>

            {has('pr_chronometer') && chronometerPrs.length > 0 && (
              <div
                data-testid="public-pr-chronometer"
                className="flex flex-wrap items-center gap-2 pt-2"
              >
                {chronometerPrs.map((row) => (
                  <div
                    key={row.bracketKey}
                    className={`px-3 py-2 rounded-full border font-mono text-xs tabular-nums ${
                      row.isMatchedIn12Mo
                        ? 'border-[#D8FF2A] bg-[#D8FF2A]/10 text-[#D8FF2A] font-bold'
                        : 'border-[#2C312E] bg-[#1A1D1B] text-[#F6F3EC]'
                    }`}
                  >
                    <span className="text-[#A39E93] mr-1.5">{row.label}</span>
                    <span className="font-bold">{row.allTimeDisplay}</span>
                    {row.isMatchedIn12Mo && <span className="ml-1">★</span>}
                  </div>
                ))}
              </div>
            )}

            {shareNotice && (
              <p role="status" className="font-mono text-[11px] text-[#D8FF2A]">
                {shareNotice}
              </p>
            )}
          </div>

          {/* Right: Interactive Peekable 9:16 Story Card Deck Carousel */}
          <div className="lg:col-span-5 flex flex-col items-center gap-4">
            <div
              data-testid="public-story-carousel"
              className="relative w-full max-w-[340px] h-[290px] flex items-center justify-center"
            >
              {deckCards.map((cid, idx) => {
                const offset = idx - activeCardIdx;
                if (Math.abs(offset) > 2) return null;
                const isActive = offset === 0;
                const translateX = offset * 56;
                const rotateDeg = offset * 5;
                const scale = isActive ? 1 : 0.88 - Math.abs(offset) * 0.04;
                const zIndex = 20 - Math.abs(offset);
                return (
                  <button
                    key={cid}
                    type="button"
                    aria-label={`View ${cid.replace('_', ' ').toLowerCase()} card`}
                    onClick={() => setActiveCardIdx(idx)}
                    style={{
                      transform: `translateX(${translateX}px) rotate(${rotateDeg}deg) scale(${scale})`,
                      zIndex,
                    }}
                    className={`absolute w-[154px] h-[270px] rounded-xl overflow-hidden shadow-2xl transition-transform duration-300 cursor-pointer ${
                      isActive ? 'ring-2 ring-[#D8FF2A]/70' : 'opacity-85 hover:opacity-100'
                    }`}
                  >
                    {renderPreviewCardFace(cid)}
                  </button>
                );
              })}
            </div>

            {deckCards.length > 1 && (
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  aria-label="Previous card"
                  onClick={() =>
                    setActiveCardIdx((i) => (i - 1 + deckCards.length) % deckCards.length)
                  }
                  className="min-h-[38px] min-w-[38px] rounded-full border border-[#3C423F] inline-flex items-center justify-center cursor-pointer hover:bg-[#1E2220]"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <div className="flex items-center gap-1.5">
                  {deckCards.map((cid, idx) => (
                    <button
                      key={cid}
                      type="button"
                      aria-label={`Select card ${idx + 1}`}
                      onClick={() => setActiveCardIdx(idx)}
                      className={`h-1.5 rounded-full transition-all cursor-pointer ${
                        idx === activeCardIdx ? 'w-5 bg-[#D8FF2A]' : 'w-1.5 bg-[#57544D]'
                      }`}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  aria-label="Next card"
                  onClick={() => setActiveCardIdx((i) => (i + 1) % deckCards.length)}
                  className="min-h-[38px] min-w-[38px] rounded-full border border-[#3C423F] inline-flex items-center justify-center cursor-pointer hover:bg-[#1E2220]"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Lower Stadium Chalk Editorial Canvas */}
      <main className="max-w-[1200px] mx-auto px-4 sm:px-8 py-10 space-y-6">
        {snapshot.featuredBadges && snapshot.featuredBadges.length > 0 && (
          <section
            data-testid="public-signature-trophy-case"
            className="bg-white/80 dark:bg-[#171A18] border border-[#CFC9BC] dark:border-[#2C312E] rounded-xl p-5 space-y-4"
          >
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-[#57544D] dark:text-[#A39E93]">
                Signature Trophy Case
              </h2>
              <span className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums">
                {snapshot.featuredBadges.length} featured
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {snapshot.featuredBadges.map((b) => (
                <div
                  key={b.id}
                  className="rounded-xl border border-[#CFC9BC]/80 dark:border-[#2C312E] bg-[#F6F3EC]/70 dark:bg-[#121413] p-3.5 flex items-center gap-3 min-w-0"
                >
                  <div className="shrink-0">
                    <CraftBadgeEmblem
                      kind={b.emblem}
                      accentHex={b.accentHex}
                      unlocked
                      tier={b.tier}
                      size={52}
                      showTierPip={b.tier > 1}
                    />
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      <span className="text-sm font-extrabold tracking-tight truncate">
                        {b.title}
                      </span>
                      {b.tier > 1 && (
                        <span className="px-1.5 py-0.5 rounded bg-[#121413] text-[#D8FF2A] dark:bg-[#D8FF2A] dark:text-[#121413] font-mono text-[10px] font-bold uppercase leading-none shrink-0">
                          {b.tierLabel}
                        </span>
                      )}
                    </div>
                    {b.evidenceSummary && (
                      <p className="text-[11px] font-mono text-[#57544D] dark:text-[#A39E93] truncate">
                        {b.evidenceSummary}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {/* Module 1: 52-Week Consistency Heatmap */}
          {activeMosaicRow && (
            <section className="bg-white/75 dark:bg-[#171A18] border border-[#CFC9BC] dark:border-[#2C312E] rounded-xl p-5 flex flex-col justify-between gap-4">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-[#57544D] dark:text-[#A39E93]">
                  52-Week Consistency · {activeMosaicRow.year}
                </h2>
              </div>
              <div className="grid grid-cols-13 gap-1.5">
                {activeMosaicRow.cells.map((cell) => (
                  <div
                    key={cell.weekIndex}
                    tabIndex={cell.sessionCount > 0 ? 0 : -1}
                    aria-label={`Week ${cell.weekIndex + 1}: ${formatDistance(cell.distanceMeters, unit, 1)}`}
                    onMouseEnter={() =>
                      setHoveredMosaic({
                        year: activeMosaicRow.year,
                        weekIndex: cell.weekIndex,
                        startDateIso: cell.startDateIso,
                        distanceMeters: cell.distanceMeters,
                        sessionCount: cell.sessionCount,
                        hasOfficialRace: cell.hasOfficialRace,
                      })
                    }
                    onFocus={() =>
                      setHoveredMosaic({
                        year: activeMosaicRow.year,
                        weekIndex: cell.weekIndex,
                        startDateIso: cell.startDateIso,
                        distanceMeters: cell.distanceMeters,
                        sessionCount: cell.sessionCount,
                        hasOfficialRace: cell.hasOfficialRace,
                      })
                    }
                    onMouseLeave={() => setHoveredMosaic(null)}
                    onBlur={() => setHoveredMosaic(null)}
                    className={`relative aspect-square rounded-[3px] ${MOSAIC_COLORS_CLASS[cell.tier]}`}
                  >
                    {cell.hasOfficialRace && (
                      <span className="absolute inset-0 flex items-center justify-center text-[8px] text-[#B83A24] leading-none">
                        ◆
                      </span>
                    )}
                  </div>
                ))}
              </div>
              <div className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums min-h-[16px]">
                {hoveredMosaic
                  ? `${hoveredMosaic.startDateIso} · ${formatDistance(hoveredMosaic.distanceMeters, unit, 1)} (${hoveredMosaic.sessionCount} run${hoveredMosaic.sessionCount === 1 ? '' : 's'})`
                  : '■ Run Volume   ◆ Official Meet'}
              </div>
            </section>
          )}

          {/* Module 2: Sculptural Track Oval */}
          {showTrackCard && (
            <section className="bg-white/75 dark:bg-[#171A18] border border-[#CFC9BC] dark:border-[#2C312E] rounded-xl p-5">
              <SculpturalTrackOvalGraphic
                ytdLaps400m={snapshot.highlights.trackLaps.ytdLaps400m}
                lifetimeLaps400m={snapshot.highlights.trackLaps.lifetimeLaps400m}
                unit={unit}
                peakMonthLabel={snapshot.highlights.trackLaps.peakMonthLabel}
                peakMonthLaps={snapshot.highlights.trackLaps.peakMonthLaps}
              />
            </section>
          )}

          {/* Module 3: Aggregate US Territory Tile Map */}
          {showTerritoryCard && (
            <section className="bg-white/75 dark:bg-[#171A18] border border-[#CFC9BC] dark:border-[#2C312E] rounded-xl p-5">
              <TerritoryTileMapGraphic
                statesVisited={snapshot.highlights.territory.statesVisited}
                countriesVisited={snapshot.highlights.territory.countriesVisited}
              />
            </section>
          )}
        </div>

        {/* Non-Zero Additional Highlights Strip */}
        {(snapshot.highlights.hometownStreets.uniqueStreetMiles >= 1 ||
          (has('plan_compliance') && snapshot.highlights.planCompliance.compliancePct !== null) ||
          (has('negative_splits') && snapshot.highlights.negativeSplitPct !== null) ||
          (has('official_placements') &&
            (snapshot.highlights.officialPlacements.wins > 0 ||
              snapshot.highlights.officialPlacements.podiums > 0))) && (
          <div className="flex flex-wrap items-center gap-2.5">
            {has('hometown_streets') && snapshot.highlights.hometownStreets.uniqueStreetMiles >= 1 && (
              <span className="px-3.5 py-2 rounded-full bg-white dark:bg-[#171A18] border border-[#CFC9BC] dark:border-[#2C312E] font-mono text-xs font-bold tabular-nums">
                {unit === 'km'
                  ? `${snapshot.highlights.hometownStreets.uniqueStreetKm} km`
                  : `${snapshot.highlights.hometownStreets.uniqueStreetMiles} mi`}{' '}
                Streets · {snapshot.highlights.hometownStreets.newRoadPct}% new
              </span>
            )}
            {has('negative_splits') && snapshot.highlights.negativeSplitPct !== null && (
              <span className="px-3.5 py-2 rounded-full bg-white dark:bg-[#171A18] border border-[#CFC9BC] dark:border-[#2C312E] font-mono text-xs font-bold tabular-nums">
                {snapshot.highlights.negativeSplitPct}% Negative Splits
              </span>
            )}
            {has('plan_compliance') && snapshot.highlights.planCompliance.compliancePct !== null && (
              <span className="px-3.5 py-2 rounded-full bg-white dark:bg-[#171A18] border border-[#CFC9BC] dark:border-[#2C312E] font-mono text-xs font-bold tabular-nums">
                {snapshot.highlights.planCompliance.compliancePct}% Plan Compliance
              </span>
            )}
            {has('official_placements') &&
              (snapshot.highlights.officialPlacements.wins > 0 ||
                snapshot.highlights.officialPlacements.podiums > 0) && (
                <span className="px-3.5 py-2 rounded-full bg-[#1E4D36] text-white font-mono text-xs font-bold tabular-nums">
                  {snapshot.highlights.officialPlacements.wins} Win
                  {snapshot.highlights.officialPlacements.wins === 1 ? '' : 's'} ·{' '}
                  {snapshot.highlights.officialPlacements.podiums} Podium
                  {snapshot.highlights.officialPlacements.podiums === 1 ? '' : 's'}
                </span>
              )}
          </div>
        )}

        {/* Collapsible Full PR & Season Ledger Drawer */}
        <section className="rounded-xl overflow-hidden border border-[#121413] dark:border-[#2C312E]">
          <button
            type="button"
            data-testid="public-ledger-toggle"
            aria-expanded={isLedgerOpen}
            onClick={() => setIsLedgerOpen((o) => !o)}
            className="w-full min-h-[50px] px-5 bg-[#121413] text-[#F6F3EC] font-mono text-xs font-bold uppercase tracking-[0.06em] flex items-center justify-between cursor-pointer hover:bg-[#1C201E]"
          >
            <span>Full PR &amp; Season Ledger</span>
            {isLedgerOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>

          {isLedgerOpen && (
            <div className="bg-white/80 dark:bg-[#171A18] p-5 sm:p-6 space-y-8">
              {curveGeometry && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-sm font-extrabold tracking-tight">Rolling 365-Day Volume</h3>
                    <span className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums">
                      {hoveredCurveIdx !== null && curveGeometry.pts[hoveredCurveIdx]
                        ? `${curveGeometry.pts[hoveredCurveIdx].date} · ${formatDistance(curveGeometry.pts[hoveredCurveIdx].valueMeters, unit, 0)} / 365d`
                        : `Hover curve for daily trailing ${unitLabel}`}
                    </span>
                  </div>
                  <svg
                    viewBox={`0 0 ${curveGeometry.W} ${curveGeometry.H}`}
                    className="w-full h-auto touch-pan-y"
                    onMouseLeave={() => setHoveredCurveIdx(null)}
                    onMouseMove={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const relX = ((e.clientX - rect.left) / rect.width) * curveGeometry.W;
                      const frac = Math.min(
                        1,
                        Math.max(
                          0,
                          (relX - curveGeometry.pL) /
                            (curveGeometry.W - curveGeometry.pL - curveGeometry.pR)
                        )
                      );
                      setHoveredCurveIdx(Math.round(frac * (curveGeometry.pts.length - 1)));
                    }}
                  >
                    <path d={curveGeometry.areaD} fill="#B83A24" opacity="0.12" />
                    <path d={curveGeometry.pathD} fill="none" stroke="#B83A24" strokeWidth="2.5" />
                    {hoveredCurveIdx !== null && curveGeometry.pts[hoveredCurveIdx] && (
                      <circle
                        cx={curveGeometry.xOf(hoveredCurveIdx)}
                        cy={curveGeometry.yOf(curveGeometry.pts[hoveredCurveIdx].valueMeters)}
                        r="5"
                        fill="#B83A24"
                        stroke="#F6F3EC"
                        strokeWidth="2"
                      />
                    )}
                  </svg>
                </div>
              )}

              {has('pr_chronometer') && snapshot.prMatrix.length > 0 && (
                <div className="overflow-x-auto space-y-2">
                  <h3 className="text-sm font-extrabold tracking-tight">
                    All-Time &amp; 12-Mo Personal Records
                  </h3>
                  <table className="w-full min-w-[540px] text-left border-collapse tabular-nums">
                    <thead>
                      <tr className="border-b border-[#121413] dark:border-[#2C312E] font-mono text-[11px] uppercase text-[#57544D] dark:text-[#A39E93]">
                        <th className="py-2 pr-3">Event</th>
                        <th className="py-2 pr-3">All-Time</th>
                        <th className="py-2 pr-3">Date / Source</th>
                        <th className="py-2 pr-3">12-Mo Best</th>
                        <th className="py-2 text-right">Runs ≥ Dist</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#CFC9BC] dark:divide-[#2C312E] text-xs">
                      {snapshot.prMatrix.map((row) => (
                        <tr key={row.bracketKey}>
                          <td className="py-2 pr-3 font-bold">{row.label}</td>
                          <td className="py-2 pr-3 font-mono font-bold">{row.allTimeDisplay || '—'}</td>
                          <td className="py-2 pr-3 font-mono text-[#57544D] dark:text-[#A39E93]">
                            {row.allTimeDate || '—'} {row.allTimeSource ? `· ${row.allTimeSource}` : ''}
                          </td>
                          <td className="py-2 pr-3 font-mono">
                            {row.trailing12MoDisplay || '—'}{' '}
                            {row.isMatchedIn12Mo && (
                              <span className="text-[#1E4D36] dark:text-[#86EFAC] font-bold">★</span>
                            )}
                          </td>
                          <td className="py-2 text-right font-mono">{row.lifetimeRunsAtOrAboveDistance}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {snapshot.yearlySummaries.length > 0 && (
                <div className="overflow-x-auto space-y-2">
                  <h3 className="text-sm font-extrabold tracking-tight">Year-by-Year Progression</h3>
                  <table className="w-full min-w-[420px] text-left border-collapse tabular-nums">
                    <thead>
                      <tr className="border-b border-[#121413] dark:border-[#2C312E] font-mono text-[11px] uppercase text-[#57544D] dark:text-[#A39E93]">
                        <th className="py-2 pr-3">Year</th>
                        <th className="py-2 pr-3">Volume</th>
                        <th className="py-2 pr-3">Avg Pace</th>
                        <th className="py-2 text-right">Runs</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#CFC9BC] dark:divide-[#2C312E] text-xs font-mono">
                      {snapshot.yearlySummaries.map((yr) => (
                        <tr key={yr.year}>
                          <td className="py-2 pr-3 font-bold">{yr.year}</td>
                          <td className="py-2 pr-3">{formatDistance(yr.distanceMeters, unit, 0)}</td>
                          <td className="py-2 pr-3">
                            {yr.avgPaceSecsPerKm ? formatPace(yr.avgPaceSecsPerKm, unit) : '—'}
                          </td>
                          <td className="py-2 text-right">{yr.runCount}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Clean Footer */}
        <footer className="pt-4 border-t border-[#CFC9BC] dark:border-[#2C312E] flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>Published with MeetReady · Verified First-Party Telemetry · 0 Strava GPS Coordinates</span>
            <a
              href={MEETREADY_INSTAGRAM_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-bold text-[#B83A24] dark:text-[#D8FF2A] hover:underline"
            >
              <span>{MEETREADY_INSTAGRAM_HANDLE}</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
          <button
            type="button"
            onClick={onExit}
            className="min-h-[44px] px-4 rounded-full bg-[#121413] dark:bg-[#F6F3EC] text-[#F6F3EC] dark:text-[#121413] font-bold text-xs cursor-pointer"
          >
            Open MeetReady
          </button>
        </footer>
      </main>
    </div>
  );
};
