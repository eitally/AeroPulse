import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ShieldCheck } from '../icons/PhosphorIcons';
import { AeroPulseLogo } from '../AeroPulseLogo';
import type { MonographModuleId, PublicMonographSnapshot } from '../../types';
import { formatDistance, formatPace } from '../../utils/formatters';

export interface PublicAthleteMonographPageProps {
  handle: string;
  onExit: () => void;
}

const MOSAIC_COLORS_CLASS: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'bg-[#EAE5D9] dark:bg-[#222624]',
  1: 'bg-[#C8E9D8] dark:bg-[#064E3B]',
  2: 'bg-[#6ED4A8] dark:bg-[#059669]',
  3: 'bg-[#10A876] dark:bg-[#10B981]',
  4: 'bg-[#065F46] dark:bg-[#34D399]',
};

export const PublicAthleteMonographPage: React.FC<PublicAthleteMonographPageProps> = ({
  handle,
  onExit,
}) => {
  const [snapshot, setSnapshot] = useState<PublicMonographSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [viewerUnit, setViewerUnit] = useState<'mi' | 'km' | null>(null);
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
  const [hoveredLapIdx, setHoveredLapIdx] = useState<number | null>(null);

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
          throw new Error(data.error || 'Public athlete monograph not found.');
        }
        return res.json() as Promise<{ snapshot: PublicMonographSnapshot }>;
      })
      .then((data) => {
        if (!controller.signal.aborted) {
          setSnapshot(data.snapshot);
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
  const enabledModules = useMemo<Set<MonographModuleId>>(
    () => new Set((snapshot?.config.enabledModules || []).filter((m) => m !== 'local_segments')),
    [snapshot?.config.enabledModules]
  );
  const has = (m: MonographModuleId) => enabledModules.has(m);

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
    const minV = 0;
    const xOf = (i: number) => pL + (i / (pts.length - 1)) * (W - pL - pR);
    const yOf = (v: number) => H - pB - ((v - minV) / (maxV - minV)) * (H - pT - pB);
    const pathD = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(p.valueMeters).toFixed(1)}`)
      .join(' ');
    const areaD = `${pathD} L${xOf(pts.length - 1).toFixed(1)},${H - pB} L${pL},${H - pB} Z`;
    return { W, H, pL, pR, pT, pB, maxV, pts, xOf, yOf, pathD, areaD };
  }, [snapshot?.trailing365Series]);

  if (loading) {
    return (
      <div
        role="status"
        className="min-h-screen bg-[#F6F3EC] dark:bg-[#121413] text-[#121413] dark:text-[#F6F3EC] flex items-center justify-center font-mono text-xs"
      >
        Loading athlete monograph…
      </div>
    );
  }

  if (errorMsg || !snapshot) {
    return (
      <div className="min-h-screen bg-[#F6F3EC] dark:bg-[#121413] text-[#121413] dark:text-[#F6F3EC] flex flex-col items-center justify-center gap-4 px-6 text-center">
        <AeroPulseLogo surface="on-light" size="sm" />
        <h1 className="font-sans text-2xl font-extrabold tracking-tight">Profile Unavailable</h1>
        <p className="font-mono text-xs text-[#57544D] dark:text-[#A39E93] max-w-md">
          {errorMsg || 'This public athlete monograph has been revoked or does not exist.'}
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

  const chronometerPrs = snapshot.prMatrix.slice(0, 5);
  const maxLap = Math.max(1, ...snapshot.highlights.trackLaps.monthlyLaps.map((m) => m.laps));
  const unitLabel = unit === 'km' ? 'km' : 'mi';
  const unitFactor = unit === 'km' ? 1000 : 1609.344;
  const totalDisplay = Math.round(snapshot.totalDistanceMeters / unitFactor).toLocaleString();
  const deadliftLbs = snapshot.highlights.crossSport.strengthPrs.deadliftLbs;
  const strengthLabel = deadliftLbs
    ? unit === 'km'
      ? `${Math.round(deadliftLbs * 0.453592)} kg DL`
      : `${deadliftLbs} lb DL`
    : `${snapshot.highlights.crossSport.strengthSessions}×`;

  return (
    <div
      data-testid="public-athlete-monograph-page"
      className="min-h-screen bg-[#F6F3EC] dark:bg-[#121413] text-[#121413] dark:text-[#F6F3EC] font-sans"
    >
      {/* Top Minimal Masthead */}
      <header className="bg-[#B83A24] text-white border-b border-black/15">
        <div className="max-w-[1160px] mx-auto px-4 sm:px-8 h-14 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onExit}
            className="min-h-[44px] inline-flex items-center gap-2 text-xs font-bold cursor-pointer hover:opacity-85"
          >
            <AeroPulseLogo surface="on-dark" size="sm" />
          </button>
          <div className="flex items-center gap-3">
            <div role="group" aria-label="Display unit" className="inline-flex rounded-full bg-black/20 p-0.5 font-mono text-[11px]">
              {(['mi', 'km'] as const).map((u) => (
                <button
                  key={u}
                  type="button"
                  data-testid={`public-unit-${u}`}
                  aria-pressed={unit === u}
                  onClick={() => setViewerUnit(u)}
                  className={`min-h-[32px] px-2.5 rounded-full font-bold uppercase cursor-pointer ${
                    unit === u ? 'bg-white text-[#121413]' : 'text-white'
                  }`}
                >
                  {u}
                </button>
              ))}
            </div>
            <span className="hidden sm:inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-white">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>First-Party Monograph</span>
            </span>
          </div>
        </div>
      </header>

      {/* Hero: Mondo Clay Stadium Poster */}
      <section className="relative bg-[#B83A24] text-white overflow-hidden pb-20 sm:pb-24 pt-10 sm:pt-14">
        <svg
          aria-hidden="true"
          viewBox="0 0 1200 420"
          className="absolute inset-0 w-full h-full pointer-events-none opacity-20"
          preserveAspectRatio="xMaxYMid slice"
        >
          {[0, 1, 2, 3].map((lane) => (
            <ellipse
              key={lane}
              cx="1040"
              cy="220"
              rx={280 + lane * 44}
              ry={160 + lane * 30}
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="4"
            />
          ))}
        </svg>

        <div className="relative max-w-[1160px] mx-auto px-4 sm:px-8 flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="space-y-2">
            <div className="font-mono text-[11px] font-bold uppercase tracking-[0.1em] text-white">
              @{snapshot.config.handle}
              {snapshot.config.locationLabel ? ` · ${snapshot.config.locationLabel}` : ''}
              {snapshot.config.disciplineLabel ? ` · ${snapshot.config.disciplineLabel}` : ''}
            </div>
            <h1 className="text-4xl sm:text-6xl font-black tracking-[-0.03em] leading-[0.95] uppercase text-white">
              {snapshot.config.displayName}
            </h1>
            <p className="font-mono text-xs text-white tabular-nums">
              {snapshot.firstPartyActivityCount} verified first-party &amp; official activities · 0 Strava records · 0 GPS routes
            </p>
          </div>
          <div className="md:text-right tabular-nums">
            <div className="text-5xl sm:text-7xl font-black tracking-[-0.04em] leading-none text-white">
              {totalDisplay}
            </div>
            <div className="font-mono text-xs uppercase tracking-[0.08em] mt-1 text-white">
              Career {unitLabel} · Avg {snapshot.avgPaceSecsPerKm ? formatPace(snapshot.avgPaceSecsPerKm, unit) : '—'} ·{' '}
              {snapshot.activeWeeklyStreak}-wk streak
            </div>
          </div>
        </div>
      </section>

      {/* Overlapping Track Asphalt 5-Column PR Chronometer */}
      <main className="max-w-[1160px] mx-auto px-4 sm:px-8 pb-16">
        {has('pr_chronometer') && chronometerPrs.length > 0 && (
          <section
            data-testid="public-pr-chronometer"
            className="-mt-12 relative z-10 bg-[#121413] text-[#F6F3EC] border-2 border-[#121413] dark:border-[#2C312E] grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-[#2C312E]"
          >
            {chronometerPrs.map((row) => (
              <div key={row.bracketKey} className="p-4 sm:p-5 space-y-1.5 tabular-nums">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#A39E93]">
                    {row.label}
                  </span>
                  {row.isMatchedIn12Mo && (
                    <span className="font-mono text-[11px] font-bold text-[#D8FF2A]">★ 12MO</span>
                  )}
                </div>
                <div className="text-2xl sm:text-3xl font-black tracking-tight text-[#F6F3EC]">
                  {row.allTimeDisplay || '—'}
                </div>
                <div className="font-mono text-[11px] text-[#A39E93]">
                  12-mo:{' '}
                  <span className={row.isMatchedIn12Mo ? 'text-[#D8FF2A] font-bold' : 'text-[#D6D1C7]'}>
                    {row.trailing12MoDisplay || '—'}
                  </span>
                  {!row.isMatchedIn12Mo &&
                    row.trailing12MoDeltaSecs !== null &&
                    row.trailing12MoDeltaSecs > 0 && (
                      <span> (+{row.trailing12MoDeltaSecs}s)</span>
                    )}
                </div>
              </div>
            ))}
          </section>
        )}

        {/* Rolling 365-Day Curve */}
        {curveGeometry && (
          <section className="mt-10 pt-6 border-t-2 border-[#121413] dark:border-[#F6F3EC] space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-lg font-extrabold tracking-tight">Rolling 365-Day Volume</h2>
              <span className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums">
                Hover curve for exact daily trailing {unitLabel}
              </span>
            </div>
            <div className="relative bg-white/60 dark:bg-[#171A18] border border-[#CFC9BC] dark:border-[#2C312E] p-3">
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
                {[0, 0.5, 1].map((t) => {
                  const y =
                    curveGeometry.H -
                    curveGeometry.pB -
                    t * (curveGeometry.H - curveGeometry.pT - curveGeometry.pB);
                  return (
                    <g key={t}>
                      <line
                        x1={curveGeometry.pL}
                        x2={curveGeometry.W - curveGeometry.pR}
                        y1={y}
                        y2={y}
                        className="stroke-[#CFC9BC] dark:stroke-[#2C312E]"
                        strokeDasharray="4 4"
                      />
                      <text
                        x={curveGeometry.pL - 8}
                        y={y + 4}
                        textAnchor="end"
                        fontSize="11"
                        fontFamily="JetBrains Mono, monospace"
                        className="fill-[#57544D] dark:fill-[#A39E93]"
                      >
                        {Math.round((curveGeometry.maxV * t) / unitFactor)}
                      </text>
                    </g>
                  );
                })}
                <path d={curveGeometry.areaD} fill="#B83A24" opacity="0.12" />
                <path d={curveGeometry.pathD} fill="none" stroke="#B83A24" strokeWidth="2.5" />
                {hoveredCurveIdx !== null && curveGeometry.pts[hoveredCurveIdx] && (
                  <g>
                    <line
                      x1={curveGeometry.xOf(hoveredCurveIdx)}
                      x2={curveGeometry.xOf(hoveredCurveIdx)}
                      y1={curveGeometry.pT}
                      y2={curveGeometry.H - curveGeometry.pB}
                      className="stroke-[#121413] dark:stroke-[#F6F3EC]"
                      strokeDasharray="3 3"
                    />
                    <circle
                      cx={curveGeometry.xOf(hoveredCurveIdx)}
                      cy={curveGeometry.yOf(curveGeometry.pts[hoveredCurveIdx].valueMeters)}
                      r="5"
                      fill="#B83A24"
                      stroke="#F6F3EC"
                      strokeWidth="2"
                    />
                  </g>
                )}
              </svg>
              {hoveredCurveIdx !== null && curveGeometry.pts[hoveredCurveIdx] && (
                <div className="mt-2 sm:mt-0 sm:absolute sm:top-3 sm:right-3 bg-[#121413] text-[#F6F3EC] px-3 py-1.5 font-mono text-[11px] tabular-nums rounded">
                  {curveGeometry.pts[hoveredCurveIdx].date} ·{' '}
                  {formatDistance(curveGeometry.pts[hoveredCurveIdx].valueMeters, unit, 0)} / 365d
                </div>
              )}
            </div>
          </section>
        )}

        {/* Weekly Mosaic */}
        {snapshot.mosaicYears.length > 0 && (
          <section className="mt-10 pt-6 border-t-2 border-[#121413] dark:border-[#F6F3EC] space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-lg font-extrabold tracking-tight">Career Weekly Mosaic</h2>
              <div className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums">
                {hoveredMosaic
                  ? `${hoveredMosaic.startDateIso} · ${formatDistance(hoveredMosaic.distanceMeters, unit, 1)} · ${hoveredMosaic.sessionCount} run${hoveredMosaic.sessionCount === 1 ? '' : 's'}${hoveredMosaic.hasOfficialRace ? ' · ◆ Official Meet' : ''}`
                  : 'Hover or focus a week for summary · ◆ = Official Meet'}
              </div>
            </div>
            <div className="space-y-1.5 overflow-x-auto pb-1">
              {snapshot.mosaicYears.map((yrRow) => (
                <div key={yrRow.year} className="flex items-center gap-2 min-w-[640px]">
                  <span className="w-10 font-mono text-[11px] font-bold tabular-nums text-[#57544D] dark:text-[#A39E93] shrink-0">
                    {yrRow.year}
                  </span>
                  <div className="grid grid-cols-52 gap-[2px] flex-1">
                    {yrRow.cells.map((cell) => (
                      <div
                        key={`${yrRow.year}-${cell.weekIndex}`}
                        tabIndex={cell.sessionCount > 0 ? 0 : -1}
                        aria-label={`Week ${cell.weekIndex + 1} ${yrRow.year}: ${formatDistance(cell.distanceMeters, unit, 1)}`}
                        onMouseEnter={() =>
                          setHoveredMosaic({
                            year: yrRow.year,
                            weekIndex: cell.weekIndex,
                            startDateIso: cell.startDateIso,
                            distanceMeters: cell.distanceMeters,
                            sessionCount: cell.sessionCount,
                            hasOfficialRace: cell.hasOfficialRace,
                          })
                        }
                        onFocus={() =>
                          setHoveredMosaic({
                            year: yrRow.year,
                            weekIndex: cell.weekIndex,
                            startDateIso: cell.startDateIso,
                            distanceMeters: cell.distanceMeters,
                            sessionCount: cell.sessionCount,
                            hasOfficialRace: cell.hasOfficialRace,
                          })
                        }
                        onMouseLeave={() => setHoveredMosaic(null)}
                        onBlur={() => setHoveredMosaic(null)}
                        className={`relative h-3.5 rounded-[1px] ${MOSAIC_COLORS_CLASS[cell.tier]}`}
                      >
                        {cell.hasOfficialRace && (
                          <span className="absolute inset-0 flex items-center justify-center text-[7px] text-[#B83A24] leading-none">
                            ◆
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Highlights Grid */}
        <section className="mt-10 pt-6 border-t-2 border-[#121413] dark:border-[#F6F3EC] grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {has('track_laps') && (
            <div className="border-b md:border-b-0 md:border-r border-[#CFC9BC] dark:border-[#2C312E] pb-5 md:pb-0 md:pr-5 space-y-2.5">
              <div className="font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-[#57544D] dark:text-[#A39E93]">
                Track Laps (400m eq)
              </div>
              <div className="text-3xl font-black tabular-nums">
                {snapshot.highlights.trackLaps.ytdLaps400m.toLocaleString()}{' '}
                <span className="text-xs font-mono font-normal text-[#57544D] dark:text-[#A39E93]">
                  YTD · {snapshot.highlights.trackLaps.lifetimeLaps400m.toLocaleString()} career
                </span>
              </div>
              <div className="grid grid-cols-12 gap-1 h-16 items-end pt-2">
                {snapshot.highlights.trackLaps.monthlyLaps.map((m, idx) => (
                  <div
                    key={m.label}
                    onMouseEnter={() => setHoveredLapIdx(idx)}
                    onMouseLeave={() => setHoveredLapIdx(null)}
                    className="h-full flex flex-col justify-end cursor-crosshair"
                  >
                    <div
                      className={`w-full transition-colors ${
                        hoveredLapIdx === idx ? 'bg-[#121413] dark:bg-[#D8FF2A]' : 'bg-[#B83A24]'
                      }`}
                      style={{
                        height: `${m.laps > 0 ? Math.max(10, (m.laps / maxLap) * 100) : 4}%`,
                        opacity: m.laps > 0 ? 1 : 0.25,
                      }}
                    />
                  </div>
                ))}
              </div>
              <div className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums">
                {hoveredLapIdx !== null
                  ? `${snapshot.highlights.trackLaps.monthlyLaps[hoveredLapIdx].label}: ${snapshot.highlights.trackLaps.monthlyLaps[hoveredLapIdx].laps} laps`
                  : snapshot.highlights.trackLaps.peakMonthLabel
                    ? `Peak: ${snapshot.highlights.trackLaps.peakMonthLabel} (${snapshot.highlights.trackLaps.peakMonthLaps})`
                    : 'No track sessions logged'}
              </div>
            </div>
          )}

          {has('territory') && (
            <div className="border-b md:border-b-0 lg:border-r border-[#CFC9BC] dark:border-[#2C312E] pb-5 md:pb-0 lg:pr-5 space-y-2.5">
              <div className="font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-[#57544D] dark:text-[#A39E93]">
                States &amp; Countries
              </div>
              <div className="text-3xl font-black tabular-nums">
                {snapshot.highlights.territory.statesVisited.length}{' '}
                {snapshot.highlights.territory.statesVisited.length === 1 ? 'State' : 'States'} ·{' '}
                {snapshot.highlights.territory.countriesVisited.length}{' '}
                {snapshot.highlights.territory.countriesVisited.length === 1 ? 'Country' : 'Countries'}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {snapshot.highlights.territory.statesVisited.map((st) => (
                  <span
                    key={st}
                    className="px-1.5 py-0.5 border border-[#121413] dark:border-[#CFC9BC] font-mono text-[11px] font-bold"
                  >
                    {st}
                  </span>
                ))}
              </div>
              {snapshot.highlights.territory.countriesVisited.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {snapshot.highlights.territory.countriesVisited.map((ct) => (
                    <span
                      key={ct}
                      className="px-1.5 py-0.5 bg-[#121413] dark:bg-[#F6F3EC] text-[#F6F3EC] dark:text-[#121413] font-mono text-[11px] font-bold"
                    >
                      {ct}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {has('hometown_streets') && (
            <div className="space-y-2.5">
              <div className="font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-[#57544D] dark:text-[#A39E93]">
                Hometown Streets ({snapshot.highlights.hometownStreets.hometownLabel})
              </div>
              <div className="text-3xl font-black tabular-nums">
                {unit === 'km'
                  ? `${snapshot.highlights.hometownStreets.uniqueStreetKm} km`
                  : `${snapshot.highlights.hometownStreets.uniqueStreetMiles} mi`}
              </div>
              <p className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums">
                {snapshot.highlights.hometownStreets.newRoadPct}% unique road segments · Aggregate only (0 coordinates published)
              </p>
            </div>
          )}

          {has('official_placements') && snapshot.highlights.officialPlacements.totalRaces > 0 && (
            <div className="border-t border-[#CFC9BC] dark:border-[#2C312E] pt-4 space-y-2">
              <div className="font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-[#57544D] dark:text-[#A39E93]">
                Official Placements
              </div>
              <div className="text-2xl font-black tabular-nums">
                {snapshot.highlights.officialPlacements.wins}{' '}
                {snapshot.highlights.officialPlacements.wins === 1 ? 'Win' : 'Wins'} ·{' '}
                {snapshot.highlights.officialPlacements.podiums}{' '}
                {snapshot.highlights.officialPlacements.podiums === 1 ? 'Podium' : 'Podiums'}
              </div>
              <div className="space-y-1 text-xs font-mono tabular-nums">
                {snapshot.highlights.officialPlacements.rows.slice(0, 4).map((r, idx) => (
                  <div key={r.activityId || `row-${idx}`} className="flex justify-between gap-2">
                    <span className="truncate">{r.eventName}</span>
                    <span className="font-bold shrink-0">{r.placeFinish} · {r.displayTime}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {(has('plan_compliance') || has('negative_splits')) && (
            <div className="border-t border-[#CFC9BC] dark:border-[#2C312E] pt-4 space-y-2">
              <div className="font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-[#57544D] dark:text-[#A39E93]">
                Discipline &amp; Execution
              </div>
              <div className="grid grid-cols-2 gap-3 tabular-nums">
                {has('plan_compliance') && (
                  <div>
                    <div className="text-2xl font-black">
                      {snapshot.highlights.planCompliance.compliancePct !== null
                        ? `${snapshot.highlights.planCompliance.compliancePct}%`
                        : '—'}
                    </div>
                    <div className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93]">Plan Compliance</div>
                  </div>
                )}
                {has('negative_splits') && (
                  <div>
                    <div className="text-2xl font-black">
                      {snapshot.highlights.negativeSplitPct !== null
                        ? `${snapshot.highlights.negativeSplitPct}%`
                        : '—'}
                    </div>
                    <div className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93]">Negative Splits</div>
                  </div>
                )}
              </div>
            </div>
          )}

          {has('cross_sport') && (
            <div className="border-t border-[#CFC9BC] dark:border-[#2C312E] pt-4 space-y-2">
              <div className="font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-[#57544D] dark:text-[#A39E93]">
                Cross-Sport &amp; Strength
              </div>
              <div className="grid grid-cols-2 gap-2 font-mono text-xs tabular-nums">
                <div>
                  <span className="text-[#57544D] dark:text-[#A39E93]">Bike:</span>{' '}
                  <strong>{formatDistance(snapshot.highlights.crossSport.cyclingMeters, unit, 0)}</strong>
                </div>
                <div>
                  <span className="text-[#57544D] dark:text-[#A39E93]">Swim:</span>{' '}
                  <strong>{Math.round(snapshot.highlights.crossSport.swimmingMeters).toLocaleString()} m</strong>
                </div>
                <div>
                  <span className="text-[#57544D] dark:text-[#A39E93]">Strength:</span>{' '}
                  <strong>{strengthLabel}</strong>
                </div>
                <div>
                  <span className="text-[#57544D] dark:text-[#A39E93]">Hike:</span>{' '}
                  <strong>{snapshot.highlights.crossSport.rainierEquivalents}× Rainier</strong>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* PR Table */}
        {has('pr_chronometer') && snapshot.prMatrix.length > 0 && (
          <section className="mt-10 pt-6 border-t-2 border-[#121413] dark:border-[#F6F3EC] space-y-3 overflow-x-auto">
            <h2 className="text-lg font-extrabold tracking-tight">All-Time &amp; 12-Mo Personal Records</h2>
            <table className="w-full min-w-[600px] text-left border-collapse tabular-nums">
              <thead>
                <tr className="border-b border-[#121413] dark:border-[#F6F3EC] font-mono text-[11px] uppercase tracking-[0.06em] text-[#57544D] dark:text-[#A39E93]">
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
                    <td className="py-2.5 pr-3 font-bold">{row.label}</td>
                    <td className="py-2.5 pr-3 font-mono font-bold">{row.allTimeDisplay || '—'}</td>
                    <td className="py-2.5 pr-3 font-mono text-[#57544D] dark:text-[#A39E93]">
                      {row.allTimeDate || '—'} {row.allTimeSource ? `· ${row.allTimeSource}` : ''}
                    </td>
                    <td className="py-2.5 pr-3 font-mono">
                      {row.trailing12MoDisplay || '—'}{' '}
                      {row.isMatchedIn12Mo ? (
                        <span className="text-[#1E4D36] dark:text-[#86EFAC] font-bold">★</span>
                      ) : row.trailing12MoDeltaSecs !== null && row.trailing12MoDeltaSecs > 0 ? (
                        <span className="text-[#57544D] dark:text-[#A39E93]">(+{row.trailing12MoDeltaSecs}s)</span>
                      ) : null}
                    </td>
                    <td className="py-2.5 text-right font-mono">{row.lifetimeRunsAtOrAboveDistance}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        {/* Yearly Progression */}
        {snapshot.yearlySummaries.length > 0 && (
          <section className="mt-10 pt-6 border-t-2 border-[#121413] dark:border-[#F6F3EC] space-y-3 overflow-x-auto">
            <h2 className="text-lg font-extrabold tracking-tight">Year-by-Year Progression</h2>
            <table className="w-full min-w-[460px] text-left border-collapse tabular-nums">
              <thead>
                <tr className="border-b border-[#121413] dark:border-[#F6F3EC] font-mono text-[11px] uppercase tracking-[0.06em] text-[#57544D] dark:text-[#A39E93]">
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
          </section>
        )}

        <footer className="mt-14 pt-5 border-t border-[#CFC9BC] dark:border-[#2C312E] flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="inline-flex items-center gap-2 font-mono text-[#57544D] dark:text-[#A39E93]">
            <span>Published with MeetReady · Clean-Room First-Party Telemetry</span>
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
