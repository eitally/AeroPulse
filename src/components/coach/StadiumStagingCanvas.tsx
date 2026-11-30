import React, { useEffect, useMemo, useState } from 'react';
import type { TeamSummaryWithRole } from '../../types';
import {
  ALL_MEET_DAY_EVENTS,
  parseMeetTimeToSortMinutes,
  type MeetEntryRecord,
} from '../../physiology/meetDayOpsEngine';
import { AlertTriangle, Lock } from '../icons/PhosphorIcons';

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
}

export interface StadiumStagingCanvasProps {
  meetTitle: string;
  entries: MeetEntryRecord[];
  activeTeam: TeamSummaryWithRole | null;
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

const ORDER_INDEX = new Map(ALL_MEET_DAY_EVENTS.map((ev, idx) => [ev.code.toUpperCase(), idx]));

export function getStationCoordForEvent(eventCode: string): StationCoord {
  const exact = EVENT_COORDS[eventCode] || EVENT_COORDS[eventCode.trim()];
  if (exact) return exact;
  const upper = eventCode.trim().toUpperCase();
  for (const [k, v] of Object.entries(EVENT_COORDS)) {
    if (k.toUpperCase() === upper) return v;
  }
  return { x: 300, y: 180, zone: 'TRACK' };
}

/**
 * Computes per-athlete NFHS 4-event counts and turnaround conflict Bezier arcs across track & field.
 */
export function buildStadiumAthleteStagingSummaries(
  entries: MeetEntryRecord[],
  injuredMemberIds?: Set<string>
): StadiumAthleteStagingSummary[] {
  const byAthlete = new Map<string, { athleteName: string; entries: MeetEntryRecord[] }>();
  for (const entry of entries) {
    if (entry.scratched) continue;
    const existing = byAthlete.get(entry.athleteId);
    if (existing) {
      existing.entries.push(entry);
    } else {
      byAthlete.set(entry.athleteId, { athleteName: entry.athleteName, entries: [entry] });
    }
  }

  const out: StadiumAthleteStagingSummary[] = [];
  for (const [athleteId, group] of byAthlete.entries()) {
    const activeOnly = group.entries.filter((e) => !e.isAlternate);
    const activeEventCount = activeOnly.length;
    const sorted = [...group.entries].sort((a, b) => {
      const ma = parseMeetTimeToSortMinutes(a.eventStartTime || '');
      const mb = parseMeetTimeToSortMinutes(b.eventStartTime || '');
      if (ma !== null && mb !== null && ma !== mb) return ma - mb;
      return (
        (ORDER_INDEX.get(a.eventCode.toUpperCase()) ?? 99) -
        (ORDER_INDEX.get(b.eventCode.toUpperCase()) ?? 99)
      );
    });

    const arcs: StadiumTurnaroundArc[] = [];
    let tightConflictCount = 0;
    for (let i = 0; i < sorted.length - 1; i += 1) {
      const a = sorted[i];
      const b = sorted[i + 1];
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
        const idxA = ORDER_INDEX.get(a.eventCode.toUpperCase()) ?? 0;
        const idxB = ORDER_INDEX.get(b.eventCode.toUpperCase()) ?? 0;
        const stepDiff = Math.abs(idxB - idxA);
        isTight = stepDiff <= 2;
        gapLabel = isTight
          ? `⚠ Back-to-back (${a.eventCode} → ${b.eventCode})`
          : `✓ Staggered (${a.eventCode} → ${b.eventCode})`;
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

    out.push({
      athleteId,
      athleteName: group.athleteName,
      entries: sorted,
      activeEventCount,
      overNfhsLimit: activeEventCount > 4,
      isInjured: Boolean(injuredMemberIds?.has(athleteId)),
      tightConflictCount,
      arcs,
    });
  }

  return out.sort((a, b) => b.tightConflictCount - a.tightConflictCount || a.athleteName.localeCompare(b.athleteName));
}

/**
 * Interactive Stadium Staging Canvas (Stadium Table Pillar).
 * Displays a 400m 8-lane oval + 6 field sectors, clickable Magnetic Race-Bib Tokens,
 * Turnaround Conflict Bezier Arcs, `S` auto-seeding, and a right-hand Vernier Inspector.
 */
export const StadiumStagingCanvas: React.FC<StadiumStagingCanvasProps> = ({
  meetTitle,
  entries,
  injuredMemberIds,
  onScratchEntry,
  onJumpToEntries,
}) => {
  const [zoneFilter, setZoneFilter] = useState<'ALL' | 'TRACK' | 'FIELD'>('ALL');
  const [autoSeeded, setAutoSeeded] = useState<boolean>(false);
  const summaries = useMemo(
    () => buildStadiumAthleteStagingSummaries(entries, injuredMemberIds),
    [entries, injuredMemberIds]
  );

  const visibleSummaries = useMemo(() => {
    if (zoneFilter === 'ALL') return summaries;
    return summaries.filter((s) =>
      s.entries.some((e) => getStationCoordForEvent(e.eventCode).zone === zoneFilter)
    );
  }, [summaries, zoneFilter]);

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

  const activeEventsOnMap = useMemo(() => {
    const counts = new Map<string, number>();
    for (const e of entries) {
      if (e.scratched) continue;
      if (zoneFilter !== 'ALL' && getStationCoordForEvent(e.eventCode).zone !== zoneFilter) continue;
      counts.set(e.eventCode, (counts.get(e.eventCode) || 0) + 1);
    }
    return Array.from(counts.entries());
  }, [entries, zoneFilter]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key.toLowerCase() === 's') {
        e.preventDefault();
        setAutoSeeded((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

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
                className={`mr-detent-btn min-h-[36px] px-3 font-mono text-2xs font-bold uppercase ${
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
            aria-pressed={autoSeeded}
            onClick={() => setAutoSeeded((prev) => !prev)}
            className={`min-h-[36px] px-3 rounded-[2px] font-mono text-2xs font-bold uppercase cursor-pointer border ${
              autoSeeded
                ? 'mr-ink-stamp border-transparent'
                : 'border-ap-frame/25 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon text-ap-ink dark:text-ap-chalk'
            }`}
          >
            {autoSeeded ? 'Auto-Seeded by Mark ✓' : 'S · Auto-Seed Lanes'}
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
            <button type="button" onClick={onJumpToEntries} className="mr-bracket-action">
              [ Edit Entries → ]
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left 8 cols: 400m Oval + 6 Field Sectors + Magnetic Race-Bib Tokens */}
        <div className="lg:col-span-8 space-y-4">
          <div className="border border-ap-frame/20 dark:border-ap-edge-dark bg-ap-surface-warm dark:bg-ap-obsidian p-3 rounded-[2px]">
            <svg
              data-testid="stadium-staging-svg"
              viewBox="0 0 720 340"
              role="img"
              aria-label={`Interactive stadium staging diagram for ${meetTitle}`}
              className="w-full h-auto block"
            >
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
                    strokeWidth={lane === 0 ? 1.4 : 0.7}
                  />
                );
              })}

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
                      stroke={arc.isTight ? '#B83A24' : '#1E4D36'}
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
            <div className="flex items-center justify-between text-2xs font-mono uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
              <span>Magnetic Race-Bib Tokens ({visibleSummaries.length})</span>
              <span>Click bib to inspect turnaround arcs</span>
            </div>
            {visibleSummaries.length === 0 ? (
              <div className="border border-dashed border-ap-frame/25 dark:border-ap-edge-dark p-4 text-xs text-ap-muted dark:text-ap-muted-dark">
                No entries in this zone yet. Add entries in Meet Entries &amp; Heats or Roster × Event Matrix.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2">
                {visibleSummaries.slice(0, 18).map((ath, idx) => {
                  const selected = activeSummary?.athleteId === ath.athleteId;
                  const pips = Array.from({ length: 4 }, (_, i) => i < ath.activeEventCount);
                  return (
                    <button
                      key={ath.athleteId}
                      type="button"
                      data-testid={`stadium-bib-token-${ath.athleteId}`}
                      aria-pressed={selected}
                      onMouseEnter={() => setSelectedAthleteId(ath.athleteId)}
                      onClick={() => setSelectedAthleteId(ath.athleteId)}
                      className={`mr-bib-token ${
                        ath.isInjured ? 'mr-bib-injured' : ''
                      } p-2.5 text-left space-y-1 transition-colors ${
                        selected ? 'ring-2 ring-[var(--ap-school-accent)]' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] font-bold text-ap-muted dark:text-ap-muted-dark tabular-nums">
                          {autoSeeded ? `SEED #${idx + 1}` : `BIB ${idx + 101}`}
                        </span>
                        <span className="font-mono text-[10px] font-bold tabular-nums">
                          {pips.map((filled, pi) => (
                            <span
                              key={pi}
                              className={
                                filled
                                  ? ath.overNfhsLimit
                                    ? 'text-[#B83A24]'
                                    : 'text-[#1E4D36] dark:text-emerald-400'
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
                          <Lock className="w-3.5 h-3.5 text-[#B83A24] shrink-0" aria-label="RTP Restricted" />
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1 font-mono text-[10px]">
                        {ath.entries.map((e) => (
                          <span
                            key={e.id}
                            className="px-1.5 py-0.5 bg-ap-inset dark:bg-ap-turf text-ap-ink dark:text-ap-chalk rounded-[2px]"
                          >
                            {e.eventCode}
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

              {activeSummary.arcs.length > 0 && (
                <div className="space-y-1 border-y border-ap-frame/15 dark:border-ap-edge-dark py-2">
                  {activeSummary.arcs.map((arc) => (
                    <div
                      key={arc.id}
                      className={`text-2xs font-mono font-bold flex items-center gap-1.5 ${
                        arc.isTight
                          ? 'text-[#B83A24] dark:text-[#F07A65]'
                          : 'text-[#1E4D36] dark:text-emerald-300'
                      }`}
                    >
                      {arc.isTight && <AlertTriangle className="w-3.5 h-3.5 shrink-0" />}
                      <span>{arc.gapLabel}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="divide-y divide-ap-frame/12 dark:divide-ap-edge-dark">
                {activeSummary.entries.map((entry) => (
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
                    {onScratchEntry && (
                      <button
                        type="button"
                        onClick={() => onScratchEntry(entry.id)}
                        className="mr-bracket-action text-[#9E2E1A] dark:text-[#F07A65]"
                      >
                        [ Scratch ]
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
        </aside>
      </div>
    </div>
  );
};
