import React, { useEffect, useMemo, useState } from 'react';
import type { CoachEventGroup, TeamSummaryWithRole } from '../../types';
import {
  parseMeetTimeToSortMinutes,
  parseTrackSeedTimeToSecs,
  type MeetEntryRecord,
} from '../../physiology/meetDayOpsEngine';
import { parseFieldMarkToMeters } from '../../physiology/fieldEventsEngine';
import { eventMatchesCoachGroups } from '../../utils/meetDayScheduleHelpers';
import { AlertTriangle, Lock, Search } from '../icons/PhosphorIcons';

export interface StadiumTurnaroundArc {
  id: string;
  fromEvent: string;
  toEvent: string;
  fromPoint: { x: number; y: number };
  toPoint: { x: number; y: number };
  isTight: boolean;
  gapLabel: string;
}

export interface StadiumAthleteStagingSummary {
  athleteId: string;
  athleteName: string;
  entries: MeetEntryRecord[];
  activeEventCount: number;
  overNfhsLimit: boolean;
  isInjured: boolean;
  tightConflictCount: number;
  arcs: StadiumTurnaroundArc[];
  bestSeedMark: string | null;
  bestSeedSortScore: number;
  bibNumber?: string;
}

export interface StadiumStagingCanvasProps {
  meetTitle: string;
  entries: MeetEntryRecord[];
  activeTeam: TeamSummaryWithRole | null;
  allowedEventGroups?: CoachEventGroup[] | null;
  injuredMemberIds?: Set<string>;
  onScratchEntry?: (entryId: string) => void;
  onJumpToEntries?: () => void;
}

interface StationCoord {
  x: number;
  y: number;
  zone: 'TRACK' | 'FIELD';
}

const EVENT_COORDS: Record<string, StationCoord> = {
  '60m': { x: 255, y: 278, zone: 'TRACK' },
  '100m': { x: 245, y: 282, zone: 'TRACK' },
  '60mH': { x: 234, y: 282, zone: 'TRACK' },
  '100mH': { x: 228, y: 282, zone: 'TRACK' },
  '110mH': { x: 222, y: 282, zone: 'TRACK' },
  '200m': { x: 148, y: 120, zone: 'TRACK' },
  '300mH': { x: 168, y: 250, zone: 'TRACK' },
  '400m': { x: 356, y: 282, zone: 'TRACK' },
  '400mH': { x: 344, y: 282, zone: 'TRACK' },
  '800m': { x: 365, y: 80, zone: 'TRACK' },
  '1600m': { x: 472, y: 125, zone: 'TRACK' },
  '3200m': { x: 472, y: 235, zone: 'TRACK' },
  '4x100m': { x: 295, y: 282, zone: 'TRACK' },
  '4x200m': { x: 185, y: 95, zone: 'TRACK' },
  '4x400m': { x: 425, y: 282, zone: 'TRACK' },
  '4x800m': { x: 425, y: 80, zone: 'TRACK' },
  DMR: { x: 315, y: 80, zone: 'TRACK' },
  LJ: { x: 215, y: 188, zone: 'FIELD' },
  TJ: { x: 215, y: 214, zone: 'FIELD' },
  HJ: { x: 392, y: 145, zone: 'FIELD' },
  PV: { x: 392, y: 215, zone: 'FIELD' },
  SP: { x: 585, y: 105, zone: 'FIELD' },
  DISCUS: { x: 645, y: 180, zone: 'FIELD' },
  JAVELIN: { x: 585, y: 255, zone: 'FIELD' },
  HAMMER: { x: 645, y: 255, zone: 'FIELD' },
};

/**
 * Standard NFHS Outdoor Track Order of Events:
 * 4x800m -> 100mH/110mH -> 100m -> 4x200m -> 1600m -> 4x100m -> 400m -> 300mH -> 800m -> 200m -> 3200m -> 4x400m
 */
export const NFHS_MEET_ORDER: Readonly<Record<string, number>> = {
  '4X800M': 1,
  DMR: 1,
  '60MH': 2,
  '100MH': 2,
  '110MH': 2,
  '60M': 3,
  '100M': 3,
  '4X200M': 4,
  '1600M': 5,
  '4X100M': 6,
  '400M': 7,
  '300MH': 8,
  '400MH': 8,
  '800M': 9,
  '200M': 10,
  '3200M': 11,
  '4X400M': 12,
};

export function getStationCoordForEvent(eventCode: string): StationCoord {
  const exact = EVENT_COORDS[eventCode] || EVENT_COORDS[eventCode.trim()];
  if (exact) return exact;
  const upper = eventCode.trim().toUpperCase();
  for (const [k, v] of Object.entries(EVENT_COORDS)) {
    if (k.toUpperCase() === upper) return v;
  }
  return { x: 300, y: 180, zone: 'TRACK' };
}

function resolveBestSeedForEntries(entries: MeetEntryRecord[]): {
  bestSeedMark: string | null;
  bestSeedSortScore: number;
} {
  let bestTrackSecs = Number.POSITIVE_INFINITY;
  let bestTrackMark: string | null = null;
  let bestFieldMeters = -1;
  let bestFieldMark: string | null = null;

  for (const e of entries) {
    if (!e.seedMark || !e.seedMark.trim()) continue;
    const zone = getStationCoordForEvent(e.eventCode).zone;
    if (zone === 'FIELD') {
      const m = parseFieldMarkToMeters(e.seedMark);
      if (m !== null && m > bestFieldMeters) {
        bestFieldMeters = m;
        bestFieldMark = `${e.eventCode} ${e.seedMark.trim()}`;
      }
    } else {
      const secs = parseTrackSeedTimeToSecs(e.seedMark);
      if (secs !== null && secs < bestTrackSecs) {
        bestTrackSecs = secs;
        bestTrackMark = `${e.eventCode} ${e.seedMark.trim()}`;
      }
    }
  }

  if (bestTrackMark !== null) {
    return { bestSeedMark: bestTrackMark, bestSeedSortScore: bestTrackSecs };
  }
  if (bestFieldMark !== null) {
    // Field athletes sorted farthest/highest first right after track marks when mixed, or directly when filtered to FIELD
    return { bestSeedMark: bestFieldMark, bestSeedSortScore: 1_000_000 - bestFieldMeters };
  }
  return { bestSeedMark: null, bestSeedSortScore: Number.POSITIVE_INFINITY };
}

/**
 * Computes per-athlete NFHS 4-event counts and turnaround conflict Bezier arcs across track & field.
 * Excludes scratched entries, honors optional coach `allowedEventGroups`, excludes `isAlternate` entries
 * from turnaround arcs, and uses canonical `NFHS_MEET_ORDER` when explicit clock times are absent.
 */
export function buildStadiumAthleteStagingSummaries(
  entries: MeetEntryRecord[],
  injuredMemberIds?: Set<string>,
  allowedEventGroups?: CoachEventGroup[] | null
): StadiumAthleteStagingSummary[] {
  const byAthlete = new Map<string, { athleteName: string; entries: MeetEntryRecord[] }>();
  for (const entry of entries) {
    if (entry.scratched) continue;
    if (!eventMatchesCoachGroups(entry.eventCode, allowedEventGroups)) continue;
    const existing = byAthlete.get(entry.athleteId);
    if (existing) {
      existing.entries.push(entry);
    } else {
      byAthlete.set(entry.athleteId, { athleteName: entry.athleteName, entries: [entry] });
    }
  }

  const out: StadiumAthleteStagingSummary[] = [];
  for (const [athleteId, group] of byAthlete.entries()) {
    const sorted = [...group.entries].sort((a, b) => {
      const ma = parseMeetTimeToSortMinutes(a.eventStartTime || '');
      const mb = parseMeetTimeToSortMinutes(b.eventStartTime || '');
      if (ma !== null && mb !== null && ma !== mb) return ma - mb;
      const ordA = NFHS_MEET_ORDER[a.eventCode.trim().toUpperCase()] ?? 99;
      const ordB = NFHS_MEET_ORDER[b.eventCode.trim().toUpperCase()] ?? 99;
      if (ordA !== ordB) return ordA - ordB;
      return a.eventCode.localeCompare(b.eventCode);
    });

    const activeSorted = sorted.filter((e) => !e.isAlternate);
    const activeEventCount = activeSorted.length;

    const arcs: StadiumTurnaroundArc[] = [];
    let tightConflictCount = 0;
    for (let i = 0; i < activeSorted.length - 1; i += 1) {
      const a = activeSorted[i];
      const b = activeSorted[i + 1];
      const minsA = parseMeetTimeToSortMinutes(a.eventStartTime || '');
      const minsB = parseMeetTimeToSortMinutes(b.eventStartTime || '');
      let isTight = false;
      let gapLabel = `${a.eventCode} → ${b.eventCode}`;
      if (minsA !== null && minsB !== null) {
        const diff = Math.abs(minsB - minsA);
        isTight = diff <= 25;
        gapLabel = isTight
          ? `⚠ ${diff}m turnaround (${a.eventCode} → ${b.eventCode})`
          : `✓ ${diff}m gap (${a.eventCode} → ${b.eventCode})`;
      } else {
        const ordA = NFHS_MEET_ORDER[a.eventCode.trim().toUpperCase()];
        const ordB = NFHS_MEET_ORDER[b.eventCode.trim().toUpperCase()];
        if (ordA !== undefined && ordB !== undefined) {
          const stepDiff = Math.abs(ordB - ordA);
          isTight = stepDiff <= 1;
          gapLabel = isTight
            ? `⚠ Back-to-back NFHS order (${a.eventCode} → ${b.eventCode})`
            : `✓ Staggered NFHS order (${a.eventCode} → ${b.eventCode})`;
        } else {
          isTight = false;
          gapLabel = `Field overlap check (${a.eventCode} ↔ ${b.eventCode})`;
        }
      }
      if (isTight) tightConflictCount += 1;
      arcs.push({
        id: `${athleteId}-${a.id}-${b.id}`,
        fromEvent: a.eventCode,
        toEvent: b.eventCode,
        fromPoint: getStationCoordForEvent(a.eventCode),
        toPoint: getStationCoordForEvent(b.eventCode),
        isTight,
        gapLabel,
      });
    }

    const { bestSeedMark, bestSeedSortScore } = resolveBestSeedForEntries(activeSorted);
    const bibNumber = sorted.find((e) => Boolean(e.bibNumber))?.bibNumber;

    out.push({
      athleteId,
      athleteName: group.athleteName,
      entries: sorted,
      activeEventCount,
      overNfhsLimit: activeEventCount > 4,
      isInjured: Boolean(injuredMemberIds?.has(athleteId)),
      tightConflictCount,
      arcs,
      bestSeedMark,
      bestSeedSortScore,
      bibNumber,
    });
  }

  return out.sort(
    (a, b) => b.tightConflictCount - a.tightConflictCount || a.athleteName.localeCompare(b.athleteName)
  );
}

/**
 * Interactive Stadium Staging Canvas (Stadium Table Pillar).
 * Displays a 400m 8-lane oval + 6 field sectors, clickable Magnetic Race-Bib Tokens,
 * NFHS Turnaround Conflict Bezier Arcs, honest Seed Sorting, and a right-hand Vernier Inspector.
 */
export const StadiumStagingCanvas: React.FC<StadiumStagingCanvasProps> = ({
  meetTitle,
  entries,
  allowedEventGroups,
  injuredMemberIds,
  onScratchEntry,
  onJumpToEntries,
}) => {
  const [zoneFilter, setZoneFilter] = useState<'ALL' | 'TRACK' | 'FIELD'>('ALL');
  const [sortBySeed, setSortBySeed] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [pendingScratchId, setPendingScratchId] = useState<string | null>(null);

  const scopedEntries = useMemo(
    () =>
      entries.filter(
        (e) => !e.scratched && eventMatchesCoachGroups(e.eventCode, allowedEventGroups)
      ),
    [entries, allowedEventGroups]
  );

  const summaries = useMemo(
    () => buildStadiumAthleteStagingSummaries(scopedEntries, injuredMemberIds, allowedEventGroups),
    [scopedEntries, injuredMemberIds, allowedEventGroups]
  );

  const visibleSummaries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = summaries.filter((s) => {
      if (
        zoneFilter !== 'ALL' &&
        !s.entries.some((e) => getStationCoordForEvent(e.eventCode).zone === zoneFilter)
      ) {
        return false;
      }
      if (!q) return true;
      if (s.athleteName.toLowerCase().includes(q)) return true;
      return s.entries.some(
        (e) =>
          e.eventCode.toLowerCase().includes(q) ||
          (e.seedMark && e.seedMark.toLowerCase().includes(q))
      );
    });
    if (!sortBySeed) return filtered;
    return [...filtered].sort(
      (a, b) =>
        a.bestSeedSortScore - b.bestSeedSortScore || a.athleteName.localeCompare(b.athleteName)
    );
  }, [summaries, zoneFilter, searchQuery, sortBySeed]);

  const [selectedAthleteId, setSelectedAthleteId] = useState<string>(
    () => visibleSummaries[0]?.athleteId || ''
  );

  const activeSummary = useMemo(
    () =>
      visibleSummaries.find((s) => s.athleteId === selectedAthleteId) ||
      visibleSummaries[0] ||
      null,
    [visibleSummaries, selectedAthleteId]
  );

  useEffect(() => {
    setPendingScratchId(null);
  }, [activeSummary?.athleteId]);

  const activeEventsOnMap = useMemo(() => {
    const counts = new Map<string, number>();
    for (const e of scopedEntries) {
      if (zoneFilter !== 'ALL' && getStationCoordForEvent(e.eventCode).zone !== zoneFilter) continue;
      counts.set(e.eventCode, (counts.get(e.eventCode) || 0) + 1);
    }
    return Array.from(counts.entries());
  }, [scopedEntries, zoneFilter]);

  const totalConflicts = summaries.reduce((acc, s) => acc + s.tightConflictCount, 0);

  return (
    <div data-testid="stadium-staging-canvas" className="space-y-4">
      {/* Top Mechanical Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-ap-frame/15 dark:border-ap-edge-dark">
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Filter stadium zones" className="mr-detent-bank">
            {(['ALL', 'TRACK', 'FIELD'] as const).map((z) => (
              <button
                key={z}
                type="button"
                data-testid={`stadium-zone-filter-${z.toLowerCase()}`}
                aria-pressed={zoneFilter === z}
                onClick={() => setZoneFilter(z)}
                className={`mr-detent-btn min-h-[44px] sm:min-h-[34px] px-3 font-mono text-2xs font-bold uppercase ${
                  zoneFilter === z
                    ? 'bg-ap-obsidian text-ap-chalk dark:bg-ap-chalk dark:text-ap-obsidian'
                    : ''
                }`}
              >
                {z === 'ALL' ? 'Full Stadium' : z === 'TRACK' ? '400m Oval' : 'Field Sectors'}
              </button>
            ))}
          </div>

          <button
            type="button"
            data-testid="stadium-autoseed-btn"
            aria-pressed={sortBySeed}
            onClick={() => setSortBySeed((prev) => !prev)}
            className={`min-h-[44px] sm:min-h-[34px] px-3 rounded-[2px] font-mono text-2xs font-bold uppercase cursor-pointer border ${
              sortBySeed
                ? 'mr-ink-stamp border-transparent'
                : 'border-ap-frame/25 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon text-ap-ink dark:text-ap-chalk'
            }`}
          >
            {sortBySeed ? 'Sorted by Seed ✓' : 'Sort by Seed'}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs font-mono">
          <span
            className={
              totalConflicts > 0
                ? 'text-[#92400E] dark:text-amber-300 font-bold'
                : 'text-[#1E4D36] dark:text-emerald-300 font-bold'
            }
          >
            {totalConflicts > 0
              ? `⚠ ${totalConflicts} Tight Turnaround${totalConflicts === 1 ? '' : 's'}`
              : '✓ Zero Turnaround Clashes'}
          </span>
          {onJumpToEntries && (
            <button
              type="button"
              onClick={onJumpToEntries}
              className="mr-bracket-action min-h-[44px] sm:min-h-[34px]"
            >
              [ Edit Entries → ]
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left 8 cols: 400m Oval + Tangential 110mH Chute + 6 Field Sectors + Magnetic Race-Bib Tokens */}
        <div className="lg:col-span-8 space-y-4">
          <div className="border border-ap-frame/20 dark:border-ap-edge-dark bg-ap-surface-warm dark:bg-ap-obsidian p-3 rounded-xl">
            <svg
              data-testid="stadium-staging-svg"
              viewBox="0 0 720 340"
              role="img"
              aria-label={`Interactive stadium staging diagram for ${meetTitle}`}
              className="w-full h-auto block"
            >
              {/* Mondo Clay Track Surface + Tangential 110mH Extended Straightaway Chute */}
              <rect
                x="70"
                y="44"
                width="460"
                height="252"
                rx="126"
                fill="#B83A24"
                fillOpacity="0.11"
              />
              <rect
                data-testid="stadium-110h-chute"
                x="14"
                y="259.6"
                width="390"
                height="36.4"
                rx="2"
                fill="#B83A24"
                fillOpacity="0.11"
              />
              {/* Infield Pine Green Inner Field */}
              <rect
                x="106.4"
                y="80.4"
                width="387.2"
                height="179.2"
                rx="89.6"
                fill="#1E4D36"
                fillOpacity="0.08"
              />

              {/* 8 Concentric Track Lanes */}
              {[0, 1, 2, 3, 4, 5, 6, 7].map((lane) => {
                const inset = lane * 5.2;
                return (
                  <rect
                    key={lane}
                    x={70 + inset}
                    y={44 + inset}
                    width={460 - inset * 2}
                    height={252 - inset * 2}
                    rx={126 - inset}
                    fill="none"
                    stroke="currentColor"
                    strokeOpacity={lane === 0 || lane === 7 ? 0.38 : 0.14}
                    strokeWidth={lane === 0 || lane === 7 ? 1.3 : 0.7}
                  />
                );
              })}

              {/* Tangential 110mH Extended Straightaway Chute Lane Lines (flush left of bottom straight) */}
              {[0, 1, 2, 3, 4, 5, 6, 7].map((lane) => {
                const y = (296 - lane * 5.2).toFixed(1);
                const isEdge = lane === 0 || lane === 7;
                return (
                  <line
                    key={`chute-lane-${lane}`}
                    x1="14"
                    y1={y}
                    x2="196"
                    y2={y}
                    stroke="currentColor"
                    strokeOpacity={isEdge ? 0.38 : 0.14}
                    strokeWidth={isEdge ? 1.3 : 0.7}
                  />
                );
              })}
              {/* Chute Left Cap + 110H Chute & Finish Chalk Marks */}
              <line
                x1="14"
                y1="259.6"
                x2="14"
                y2="296"
                stroke="currentColor"
                strokeOpacity="0.38"
                strokeWidth="1.3"
              />
              <line
                x1="28"
                y1="259.6"
                x2="28"
                y2="296"
                stroke="currentColor"
                strokeOpacity="0.55"
                strokeWidth="1.5"
                strokeDasharray="3 2"
              />
              <text x="16" y="311" fontSize="8.5" fontFamily="monospace" fontWeight="700" fill="currentColor" opacity="0.65">
                110H CHUTE
              </text>
              <line
                x1="404"
                y1="259.6"
                x2="404"
                y2="296"
                stroke="currentColor"
                strokeOpacity="0.65"
                strokeWidth="2.2"
              />
              <text x="404" y="311" textAnchor="middle" fontSize="8.5" fontFamily="monospace" fontWeight="700" fill="currentColor" opacity="0.68">
                FINISH
              </text>

              {/* Infield Long/Triple Jump Runway */}
              <rect
                x="145"
                y="182"
                width="140"
                height="40"
                fill="none"
                stroke="currentColor"
                strokeOpacity="0.24"
                strokeDasharray="3 3"
              />
              <text x="152" y="176" fontSize="9" fontFamily="monospace" fill="currentColor" opacity="0.65">
                LJ / TJ SAND PITS
              </text>

              {/* Infield HJ Apron + PV Runway */}
              <circle
                cx="392"
                cy="145"
                r="24"
                fill="none"
                stroke="currentColor"
                strokeOpacity="0.24"
                strokeDasharray="3 3"
              />
              <line
                x1="340"
                y1="215"
                x2="435"
                y2="215"
                stroke="currentColor"
                strokeOpacity="0.28"
                strokeWidth="2"
              />
              <text x="372" y="114" fontSize="9" fontFamily="monospace" fill="currentColor" opacity="0.65">
                HJ / PV
              </text>

              {/* Outer Throws Sectors (SP / Discus / Javelin / Hammer) */}
              <path
                d="M 585 105 L 690 65 M 585 105 L 690 145"
                stroke="currentColor"
                strokeOpacity="0.28"
                fill="none"
              />
              <path
                d="M 645 180 L 705 148 M 645 180 L 705 212"
                stroke="currentColor"
                strokeOpacity="0.28"
                fill="none"
              />
              <path
                d="M 585 255 L 690 220 M 585 255 L 690 295"
                stroke="currentColor"
                strokeOpacity="0.28"
                fill="none"
              />
              <text x="580" y="54" fontSize="9" fontFamily="monospace" fill="currentColor" opacity="0.65">
                THROWS SECTORS
              </text>

              {/* Turnaround Conflict Bezier Arcs for Selected Athlete */}
              {activeSummary?.arcs.map((arc) => {
                const midX = (arc.fromPoint.x + arc.toPoint.x) / 2;
                const midY = Math.min(arc.fromPoint.y, arc.toPoint.y) - 44;
                return (
                  <g key={arc.id} data-testid="stadium-conflict-arc">
                    <path
                      d={`M ${arc.fromPoint.x} ${arc.fromPoint.y} Q ${midX} ${midY} ${arc.toPoint.x} ${arc.toPoint.y}`}
                      fill="none"
                      className={
                        arc.isTight
                          ? 'stroke-[#B83A24] dark:stroke-[#F07A65]'
                          : 'stroke-[#1E4D36] dark:stroke-[#34D399]'
                      }
                      strokeWidth={arc.isTight ? '2.5' : '1.75'}
                      strokeDasharray={arc.isTight ? '5 3' : undefined}
                    />
                  </g>
                );
              })}

              {/* Event Station Pins */}
              {activeEventsOnMap.map(([eventCode, count]) => {
                const pos = getStationCoordForEvent(eventCode);
                const selectedInEvent = Boolean(
                  activeSummary?.entries.some((e) => e.eventCode === eventCode)
                );
                return (
                  <g key={eventCode} transform={`translate(${pos.x}, ${pos.y})`}>
                    <rect
                      x="-26"
                      y="-11"
                      width="52"
                      height="22"
                      rx="2"
                      fill={selectedInEvent ? '#B83A24' : '#121413'}
                      stroke="#F6F3EC"
                      strokeWidth="1"
                    />
                    <text
                      x="0"
                      y="3.5"
                      textAnchor="middle"
                      fontSize="9.5"
                      fontWeight="700"
                      fontFamily="monospace"
                      fill="#FFFFFF"
                    >
                      {eventCode} ({count})
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Magnetic Race-Bib Tokens */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-2xs font-mono uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
                Magnetic Race-Bib Tokens ({visibleSummaries.length}
                {summaries.length !== visibleSummaries.length ? ` of ${summaries.length}` : ''})
              </span>
              <label className="relative flex items-center">
                <Search className="w-3.5 h-3.5 text-ap-muted dark:text-ap-muted-dark absolute left-2.5 pointer-events-none" />
                <input
                  type="search"
                  data-testid="stadium-athlete-search-input"
                  aria-label="Filter staging athletes or events"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter athlete or event…"
                  className="min-h-[44px] sm:min-h-[34px] pl-8 pr-2.5 rounded-[2px] border border-ap-frame/25 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon text-xs text-ap-ink dark:text-ap-chalk placeholder:text-ap-muted dark:placeholder:text-ap-muted-dark"
                />
              </label>
            </div>
            {visibleSummaries.length === 0 ? (
              <div className="border border-dashed border-ap-frame/25 dark:border-ap-edge-dark p-4 text-xs text-ap-muted dark:text-ap-muted-dark">
                {searchQuery.trim()
                  ? `No athletes matching “${searchQuery.trim()}” in this staging scope.`
                  : 'No entries in this zone yet. Add entries in Meet Entries & Heats or Roster × Event Matrix.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2">
                {visibleSummaries.map((ath, idx) => {
                  const selected = activeSummary?.athleteId === ath.athleteId;
                  const pips = Array.from({ length: 4 }, (_, i) => i < ath.activeEventCount);
                  return (
                    <button
                      key={ath.athleteId}
                      type="button"
                      data-testid={`stadium-bib-token-${ath.athleteId}`}
                      aria-pressed={selected}
                      onClick={() => setSelectedAthleteId(ath.athleteId)}
                      className={`mr-bib-token min-h-[44px] ${
                        ath.isInjured ? 'mr-bib-injured' : ''
                      } p-2.5 text-left space-y-1 transition-colors focus-visible:ring-2 focus-visible:ring-[var(--ap-school-accent)] ${
                        selected ? 'ring-2 ring-[var(--ap-school-accent)]' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] font-bold text-ap-muted dark:text-ap-muted-dark tabular-nums truncate">
                          {sortBySeed
                            ? ath.bestSeedMark
                              ? `SEED · ${ath.bestSeedMark}`
                              : 'UNSEEDED'
                            : ath.bibNumber
                              ? `BIB ${ath.bibNumber}`
                              : `BIB ${idx + 101}`}
                        </span>
                        <span className="font-mono text-[10px] font-bold tabular-nums shrink-0">
                          {pips.map((filled, pi) => (
                            <span
                              key={pi}
                              className={
                                filled
                                  ? ath.overNfhsLimit
                                    ? 'text-[#9E2E1A] dark:text-[#F07A65]'
                                    : 'text-[#1E4D36] dark:text-[#34D399]'
                                  : 'text-ap-frame/25 dark:text-white/25'
                              }
                            >
                              ■
                            </span>
                          ))}{' '}
                          {ath.activeEventCount}/4
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-extrabold text-ap-ink dark:text-ap-chalk truncate">
                          {ath.athleteName}
                        </span>
                        {ath.isInjured && (
                          <Lock
                            className="w-3.5 h-3.5 text-[#9E2E1A] dark:text-[#F07A65] shrink-0"
                            aria-label="RTP Restricted"
                          />
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1 font-mono text-[10px]">
                        {ath.entries.map((e) => (
                          <span
                            key={e.id}
                            className="px-1.5 py-0.5 bg-ap-inset dark:bg-ap-turf text-ap-ink dark:text-ap-chalk rounded-[2px]"
                          >
                            {e.eventCode}
                            {e.isAlternate ? ' (Alt)' : ''}
                            {e.seedMark ? ` · ${e.seedMark}` : ''}
                          </span>
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right 4 cols: Vernier Athlete Staging Inspector */}
        <aside
          data-testid="stadium-vernier-inspector"
          aria-label="Vernier Athlete Staging Inspector"
          className="lg:col-span-4 border-t-2 border-ap-ink dark:border-ap-chalk/40 border-b border-ap-frame/15 dark:border-ap-edge-dark bg-ap-surface-warm/70 dark:bg-ap-carbon/65 p-4 space-y-3"
        >
          <div className="font-mono text-[11px] font-bold uppercase tracking-wider ap-text-brand">
            § Vernier Staging Inspector
          </div>
          {!activeSummary ? (
            <p className="text-xs text-ap-muted dark:text-ap-muted-dark">
              Select a race bib to inspect NFHS 4-event compliance and turnaround timing.
            </p>
          ) : (
            <>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-extrabold text-ap-ink dark:text-ap-chalk">
                    {activeSummary.athleteName}
                  </h3>
                  <div className="font-mono text-2xs text-ap-muted dark:text-ap-muted-dark tabular-nums">
                    NFHS Rule 4-2: {activeSummary.activeEventCount}/4 active events
                  </div>
                </div>
                {activeSummary.overNfhsLimit && (
                  <span className="px-2 py-0.5 ap-status-strained font-mono text-[10px] font-bold">
                    OVER CAP
                  </span>
                )}
              </div>

              {activeSummary.isInjured && (
                <div
                  role="alert"
                  data-testid="stadium-inspector-rtp-warning"
                  className="rounded-[2px] ap-status-strained px-3 py-2 text-xs font-semibold flex items-start gap-2"
                >
                  <Lock className="w-4 h-4 shrink-0 mt-0.5 text-[#9E2E1A] dark:text-[#F07A65]" />
                  <div>
                    <div className="font-bold uppercase font-mono text-[11px]">
                      Injured / RTP Restriction Active
                    </div>
                    <p className="text-2xs leading-snug">
                      Confirm Athletic Trainer clearance before racing or scratch restricted entries below.
                    </p>
                  </div>
                </div>
              )}

              {activeSummary.arcs.length > 0 && (
                <div className="space-y-1 border-y border-ap-frame/15 dark:border-ap-edge-dark py-2">
                  {activeSummary.arcs.map((arc) => (
                    <div
                      key={arc.id}
                      className={`text-2xs font-mono font-bold flex items-center gap-1.5 ${
                        arc.isTight
                          ? 'text-[#9E2E1A] dark:text-[#F07A65]'
                          : 'text-[#1E4D36] dark:text-[#34D399]'
                      }`}
                    >
                      {arc.isTight && <AlertTriangle className="w-3.5 h-3.5 shrink-0" />}
                      <span>{arc.gapLabel}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="divide-y divide-ap-frame/12 dark:divide-ap-edge-dark">
                {activeSummary.entries.map((entry) => {
                  const canScratch = Boolean(
                    onScratchEntry && eventMatchesCoachGroups(entry.eventCode, allowedEventGroups)
                  );
                  const isConfirming = pendingScratchId === entry.id;
                  return (
                    <div key={entry.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-extrabold text-ap-ink dark:text-ap-chalk">
                          {entry.eventCode}
                          {entry.isAlternate ? ' (Alt)' : ''}
                        </div>
                        <div className="font-mono text-2xs text-ap-muted dark:text-ap-muted-dark">
                          {[
                            entry.seedMark ? `Seed ${entry.seedMark}` : 'No seed',
                            entry.officialHeat ? `H${entry.officialHeat}` : '',
                            entry.officialLaneOrHip || '',
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      </div>
                      {canScratch &&
                        (isConfirming ? (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              data-testid={`stadium-confirm-scratch-${entry.id}`}
                              onClick={() => {
                                setPendingScratchId(null);
                                onScratchEntry?.(entry.id);
                              }}
                              className="mr-bracket-action min-h-[44px] sm:min-h-[34px] text-[#9E2E1A] dark:text-[#F07A65] underline"
                            >
                              [ Confirm Scratch? ]
                            </button>
                            <button
                              type="button"
                              onClick={() => setPendingScratchId(null)}
                              className="mr-bracket-action min-h-[44px] sm:min-h-[34px] text-ap-muted dark:text-ap-muted-dark"
                            >
                              [ Cancel ]
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            data-testid={`stadium-scratch-${entry.id}`}
                            onClick={() => setPendingScratchId(entry.id)}
                            className="mr-bracket-action min-h-[44px] sm:min-h-[34px] text-[#9E2E1A] dark:text-[#F07A65] shrink-0"
                          >
                            [ Scratch ]
                          </button>
                        ))}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </aside>
      </div>
    </div>
  );
};
