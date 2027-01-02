import React, { useMemo, useState } from 'react';
import type {
  AthleteProfile,
  CareerPrDepthRow,
  TrainingPodMemberSnapshot,
  UnifiedActivity,
} from '../../types';
import { computeAthleteWmaAndPeers } from '../../physiology/wmaAgeGradingEngine';

export interface WmaAndPeerStandingPanelProps {
  activities: UnifiedActivity[];
  athleteProfile?: AthleteProfile | null;
  prRows: CareerPrDepthRow[];
  podMembers?: TrainingPodMemberSnapshot[];
  isMinorU18?: boolean;
  inBentoCard?: boolean;
  onOpenShareStudio?: () => void;
  onOpenAthleteHandle?: (handle: string) => void;
}

const SCALE_TICKS: Array<{ pct: number; label: string }> = [
  { pct: 60, label: 'Local' },
  { pct: 70, label: 'Regional' },
  { pct: 80, label: 'National' },
  { pct: 90, label: 'World' },
];

export const WmaAndPeerStandingPanel: React.FC<WmaAndPeerStandingPanelProps> = ({
  activities,
  athleteProfile,
  prRows,
  podMembers,
  isMinorU18 = false,
  inBentoCard = false,
  onOpenShareStudio,
  onOpenAthleteHandle,
}) => {
  const [scope, setScope] = useState<'ALL_TIME' | 'YTD'>('ALL_TIME');

  const result = useMemo(
    () =>
      computeAthleteWmaAndPeers({
        activities,
        athleteProfile,
        prRows,
        podMembers,
        isMinorU18,
      }),
    [activities, athleteProfile, prRows, podMembers, isMinorU18]
  );

  const pctToX = (pct: number) => Math.max(0, Math.min(100, ((pct - 50) / 50) * 100));

  const activeMarks = scope === 'YTD' ? result.ytdMarks : result.marks;

  // Automatically stagger nearby marks into vertical tiers so pins never collide.
  const staggeredMarks = useMemo(() => {
    const base = activeMarks.slice(0, 3).map((m, origIdx) => ({
      mark: m,
      origIdx,
      leftPct: pctToX(m.pct),
      tier: 0,
    }));
    base.sort((a, b) => a.leftPct - b.leftPct);
    const tierLastX: number[] = [];
    for (const item of base) {
      let assigned = 0;
      while (assigned < 3 && tierLastX[assigned] !== undefined && item.leftPct - tierLastX[assigned] < 28) {
        assigned += 1;
      }
      item.tier = assigned;
      tierLastX[assigned] = item.leftPct;
    }
    return base;
  }, [activeMarks]);

  if (result.marks.length === 0) return null;

  const pinPalette = ['#B83A24', '#1E4D36', '#57544D', '#0D9488'];

  return (
    <section
      data-testid="wma-peer-standing-panel"
      className={inBentoCard ? 'space-y-5' : 'pt-6 border-t border-[#CFC9BC] dark:border-[#2C312E] space-y-6'}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-2.5">
          <h2 className={inBentoCard ? 'font-sans text-lg font-extrabold tracking-tight' : 'font-sans text-xl sm:text-2xl font-extrabold tracking-tight'}>
            Age-graded &amp; peer standing
          </h2>
          <span className="font-mono text-[12px] text-[#57544D] dark:text-[#A39E93] tabular-nums">
            <span className="md:hidden">{result.sex} {result.age} · Age-graded</span>
            <span className="hidden md:inline" title="World Masters Athletics 2023 age-graded standard">
              {result.sex} {result.age} · Age-Graded (2023)
            </span>
          </span>
        </div>
        <div className="flex items-center gap-2">
          <div
            role="group"
            aria-label="Age-graded ruler timeframe"
            className="inline-flex p-0.5 rounded-full border border-[#CFC9BC] dark:border-[#2C312E] bg-[#EDE9DF] dark:bg-[#1A1D1B] text-[11px]"
          >
            <button
              type="button"
              data-testid="wma-scope-alltime"
              aria-pressed={scope === 'ALL_TIME'}
              onClick={() => setScope('ALL_TIME')}
              className={`min-h-[44px] sm:min-h-[26px] px-2.5 rounded-full font-bold whitespace-nowrap cursor-pointer ${
                scope === 'ALL_TIME'
                  ? 'bg-[#121413] text-[#F6F3EC] dark:bg-[#F6F3EC] dark:text-[#121413]'
                  : 'text-[#57544D] dark:text-[#A39E93]'
              }`}
            >
              All-Time
            </button>
            <button
              type="button"
              data-testid="wma-scope-ytd"
              aria-pressed={scope === 'YTD'}
              onClick={() => setScope('YTD')}
              className={`min-h-[44px] sm:min-h-[26px] px-2.5 rounded-full font-bold whitespace-nowrap cursor-pointer ${
                scope === 'YTD'
                  ? 'bg-[#B83A24] text-white'
                  : 'text-[#57544D] dark:text-[#A39E93]'
              }`}
            >
              YTD ({result.ytdMarks.length})
            </button>
          </div>
          {onOpenShareStudio && (
            <button
              type="button"
              onClick={onOpenShareStudio}
              className="min-h-[36px] text-xs font-bold text-[#121413] dark:text-[#D8FF2A] hover:underline cursor-pointer whitespace-nowrap"
            >
              Share Studio →
            </button>
          )}
        </div>
      </div>

      {/* Architectural 50%–100% WMA Ruler with Non-Overlapping Staggered Callout Chips */}
      <div className="space-y-2">
        {scope === 'YTD' && result.ytdMarks.length === 0 ? (
          <div className="h-24 flex items-center justify-center rounded-lg border border-dashed border-[#CFC9BC] dark:border-[#2C312E] px-4 text-center font-mono text-xs text-[#57544D] dark:text-[#A39E93]">
            No YTD distance marks logged yet this calendar year.
          </div>
        ) : (
        <div className="relative h-32">
          {/* Layer 1: Leader stems & baseline dots rendered strictly behind callout chips */}
          {staggeredMarks.map(({ mark: m, origIdx, leftPct, tier }) => {
            const pinColor = pinPalette[origIdx] || '#57544D';
            const stemHeight = tier === 0 ? 18 : tier === 1 ? 54 : 90;
            return (
              <div
                key={`stem-${m.bracketKey}`}
                className="absolute bottom-0 z-0 -translate-x-1/2 flex flex-col items-center pointer-events-none"
                style={{ left: `${leftPct}%` }}
              >
                <span
                  className="w-[2px]"
                  style={{ height: stemHeight, backgroundColor: pinColor }}
                />
                <span
                  className="w-3 h-3 rounded-full ring-2 ring-[#FDFCF9] dark:ring-[#171A18] -mt-1.5"
                  style={{ backgroundColor: pinColor }}
                />
              </div>
            );
          })}

          {/* Layer 2: Opaque callout chips rendered above all stems */}
          {staggeredMarks.map(({ mark: m, origIdx, leftPct, tier }) => {
            const pinColor = pinPalette[origIdx] || '#57544D';
            const stemHeight = tier === 0 ? 18 : tier === 1 ? 54 : 90;
            const translateClass =
              leftPct < 14
                ? 'translate-x-0 items-start'
                : leftPct > 86
                  ? '-translate-x-full items-end'
                  : '-translate-x-1/2 items-center';
            const chipAlign =
              leftPct < 14
                ? 'left-0'
                : leftPct > 86
                  ? 'right-0'
                  : 'left-1/2 -translate-x-1/2';
            return (
              <div
                key={`chip-${m.bracketKey}`}
                data-testid={`wma-mark-chip-${origIdx}`}
                className={`absolute z-10 flex flex-col ${translateClass}`}
                style={{ left: `${leftPct}%`, bottom: `${stemHeight + 4}px` }}
              >
                <span
                  className={`relative ${chipAlign} font-mono text-[13px] font-bold leading-none whitespace-nowrap px-2.5 py-1 rounded-md border bg-[#FDFCF9] dark:bg-[#1A1D1B] text-[#121413] dark:text-[#F6F3EC] tabular-nums shadow-xs`}
                  style={{ borderColor: pinColor }}
                >
                  {m.label} {m.displayTime} · {m.pct.toFixed(1)}%
                </span>
              </div>
            );
          })}
        </div>
        )}

        <div className="relative border-t-2 border-[#121413] dark:border-[#F6F3EC] pt-2">
          <div className="flex justify-between font-mono text-[12.5px] text-[#57544D] dark:text-[#A39E93] tabular-nums">
            <span className="font-semibold">50%</span>
            {SCALE_TICKS.map((t) => (
              <span key={t.pct} className="text-center leading-tight">
                <strong className="text-[#121413] dark:text-[#F6F3EC]">{t.label}</strong>
                <br />
                {t.pct}%
              </span>
            ))}
            <span className="font-semibold">100%</span>
          </div>
        </div>
      </div>

      {/* Completed Distances Ledger — Persistently Showing All-Time PR & YTD PR */}
      {result.completedDistanceRows.length > 0 && (
        <div data-testid="wma-distance-ledger" className="space-y-1.5">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-xs font-extrabold uppercase tracking-[0.04em] text-[#57544D] dark:text-[#A39E93]">
              Completed distances ({result.completedDistanceRows.length})
            </h3>
            <span className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93]">
              All-Time vs. YTD
            </span>
          </div>
          <div className="overflow-x-auto max-h-[220px] overflow-y-auto border-y border-[#CFC9BC] dark:border-[#2C312E]">
            <table className="w-full text-[11.5px] border-collapse tabular-nums">
              <thead className="sticky top-0 bg-[#FDFCF9] dark:bg-[#171A18] z-10">
                <tr className="text-left text-[10.5px] font-bold text-[#57544D] dark:text-[#A39E93] border-b border-[#CFC9BC] dark:border-[#2C312E]">
                  <th className="py-1.5 pr-2">Distance</th>
                  <th className="py-1.5 pr-2 text-right">All-Time PR</th>
                  <th className="py-1.5 text-right">YTD PR</th>
                </tr>
              </thead>
              <tbody>
                {result.completedDistanceRows.map((row) => (
                  <tr
                    key={row.bracketKey}
                    className="border-b border-black/[0.06] dark:border-white/[0.06] last:border-none"
                  >
                    <td className="py-1.5 pr-2 font-bold text-[#121413] dark:text-[#F6F3EC] whitespace-nowrap">
                      {row.label}
                    </td>
                    <td className="py-1.5 pr-2 text-right font-mono whitespace-nowrap">
                      <span className="text-[#121413] dark:text-[#F6F3EC] font-semibold">
                        {row.allTime.displayTime}
                      </span>{' '}
                      <span className="text-[#57544D] dark:text-[#A39E93]">
                        ({row.allTime.pct.toFixed(1)}%)
                      </span>
                    </td>
                    <td className="py-1.5 text-right font-mono whitespace-nowrap">
                      {row.ytd ? (
                        <>
                          <span className="text-[#1E4D36] dark:text-[#86EFAC] font-semibold">
                            {row.ytd.displayTime}
                          </span>{' '}
                          <span className="text-[#57544D] dark:text-[#A39E93]">
                            ({row.ytd.pct.toFixed(1)}%)
                          </span>
                        </>
                      ) : (
                        <span className="text-[#57544D] dark:text-[#A39E93]">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Connected Friends Peer Standing (Adult 18+ First-Party Only) */}
      {!result.cohortSuppressedForMinor && result.friendsStanding.length > 0 && (
        <div data-testid="connected-friends-standing" className="space-y-2.5">
          <h3 className="text-sm font-extrabold">
            Connected friends standing
          </h3>
          <div className="divide-y divide-[#CFC9BC] dark:divide-[#2C312E] border-t border-b border-[#CFC9BC] dark:border-[#2C312E]">
            {result.friendsStanding.map((f) => (
              <div
                key={f.memberId}
                className="py-2.5 grid grid-cols-12 items-center gap-2 text-xs tabular-nums"
              >
                <div className="col-span-5 sm:col-span-4 flex items-center gap-2.5 min-w-0">
                  <span className="font-mono text-[#57544D] dark:text-[#A39E93] w-4">
                    #{f.rank}
                  </span>
                  <span className="w-7 h-7 rounded-full bg-[#121413] dark:bg-[#F6F3EC] text-[#F6F3EC] dark:text-[#121413] font-mono text-[11px] font-bold inline-flex items-center justify-center shrink-0">
                    {f.initials}
                  </span>
                  {!f.isSelf && f.publicHandle ? (
                    <a
                      href={`/athlete/${f.publicHandle}`}
                      onClick={(e) => {
                        if (onOpenAthleteHandle) {
                          e.preventDefault();
                          onOpenAthleteHandle(f.publicHandle!);
                        }
                      }}
                      className="font-semibold truncate hover:underline decoration-[#B83A24] underline-offset-2"
                    >
                      {f.displayName}
                    </a>
                  ) : (
                    <span className={`truncate ${f.isSelf ? 'font-extrabold text-[#B83A24] dark:text-[#D8FF2A]' : 'font-semibold'}`}>
                      {f.isSelf ? `${f.displayName} (You)` : f.displayName}
                    </span>
                  )}
                </div>
                <div className="col-span-3 sm:col-span-3 text-right font-mono font-bold">
                  {f.wmaBestPct !== null ? `${f.wmaBestPct.toFixed(1)}% AG` : '—'}
                </div>
                <div className="col-span-4 sm:col-span-3 text-right font-mono text-[#57544D] dark:text-[#A39E93]">
                  {f.consistencyWeeks}w streak
                </div>
                <div className="hidden sm:block sm:col-span-2 text-right font-mono text-[#57544D] dark:text-[#A39E93]">
                  {f.durabilityDriftPct !== null ? `${f.durabilityDriftPct.toFixed(1)}% drift` : '—'}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Quiet Anonymous Cohort Bell Curves */}
      {result.cohortSuppressedForMinor ? (
        <p className="font-mono text-xs text-[#57544D] dark:text-[#A39E93]">
          Peer rankings are disabled on U18 athlete accounts under MeetReady SafeSport policy.
        </p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#CFC9BC] dark:divide-[#2C312E]">
          {result.cohortDistributions.map((dist) => {
            const needleX = 20 + dist.needleFrac * 200;
            return (
              <div key={dist.id} className="py-3 md:py-1.5 md:px-4 first:md:pl-0 last:md:pr-0 flex flex-col items-center text-center gap-1">
                <div className="text-[13px] font-medium text-[#57544D] dark:text-[#A39E93]">{dist.title}</div>
                <div className="font-sans text-2xl font-extrabold tracking-tight tabular-nums">
                  Top {dist.topPct}%
                </div>
                <svg viewBox="0 0 240 86" className="w-full max-w-[220px] h-auto" aria-hidden="true">
                  <path
                    d="M12,74 C52,74 78,22 120,22 C162,22 188,74 228,74 Z"
                    className="fill-[#EDE9DF] dark:fill-[#1E2220] stroke-[#CFC9BC] dark:stroke-[#2C312E]"
                    strokeWidth="1.2"
                  />
                  <line
                    x1={needleX}
                    x2={needleX}
                    y1={22}
                    y2={74}
                    stroke="#B83A24"
                    strokeWidth="2.5"
                  />
                  <text
                    x={needleX}
                    y={15}
                    textAnchor="middle"
                    fontSize="13.5"
                    fontWeight="700"
                    fontFamily="Archivo, sans-serif"
                    fill="#B83A24"
                  >
                    You
                  </text>
                </svg>
                <div className="font-mono text-[12px] text-[#57544D] dark:text-[#A39E93] tabular-nums">
                  {dist.caption}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
