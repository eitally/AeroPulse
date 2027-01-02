import React, { useMemo } from 'react';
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
  onOpenShareStudio,
  onOpenAthleteHandle,
}) => {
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

  if (result.marks.length === 0) return null;

  const pctToX = (pct: number) => Math.max(0, Math.min(100, ((pct - 50) / 50) * 100));

  return (
    <section
      data-testid="wma-peer-standing-panel"
      className="pt-6 border-t border-[#CFC9BC] dark:border-[#2C312E] space-y-7"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-3">
          <h2 className="font-sans text-xl sm:text-2xl font-extrabold tracking-tight">
            Age-graded &amp; peer standing
          </h2>
          <span className="font-mono text-xs text-[#57544D] dark:text-[#A39E93] tabular-nums">
            <span className="md:hidden">{result.sex} {result.age} · Age-graded</span>
            <span className="hidden md:inline">{result.sex} {result.age} · WMA 2023</span>
          </span>
        </div>
        {onOpenShareStudio && (
          <button
            type="button"
            onClick={onOpenShareStudio}
            className="min-h-[36px] text-xs font-bold text-[#121413] dark:text-[#D8FF2A] hover:underline cursor-pointer"
          >
            Export in Share Studio →
          </button>
        )}
      </div>

      {/* Architectural 50%–100% WMA Ruler */}
      <div className="space-y-2">
        <div className="relative h-20">
          {result.marks.slice(0, 3).map((m, idx) => {
            const leftPct = pctToX(m.pct);
            const pinColor = idx === 0 ? '#B83A24' : idx === 1 ? '#1E4D36' : '#57544D';
            return (
              <div
                key={m.bracketKey}
                className="absolute bottom-0 -translate-x-1/2 flex flex-col items-center"
                style={{ left: `${leftPct}%` }}
              >
                <span className="font-mono text-[11px] font-bold whitespace-nowrap mb-1 tabular-nums">
                  {m.label} {m.displayTime} → {m.pct.toFixed(1)}%
                </span>
                <span className="w-3 h-3 rounded-full" style={{ backgroundColor: pinColor }} />
                <span
                  className="w-[2px]"
                  style={{ height: idx === 0 ? 34 : 20, backgroundColor: pinColor }}
                />
              </div>
            );
          })}
        </div>

        <div className="relative border-t-2 border-[#121413] dark:border-[#F6F3EC] pt-2">
          <div className="flex justify-between font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums">
            <span>50%</span>
            {SCALE_TICKS.map((t) => (
              <span key={t.pct} className="text-center">
                <strong className="text-[#121413] dark:text-[#F6F3EC]">{t.label}</strong>
                <br />
                {t.pct}%
              </span>
            ))}
            <span>100%</span>
          </div>
        </div>
      </div>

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
                  {f.wmaBestPct !== null ? `${f.wmaBestPct.toFixed(1)}% WMA` : '—'}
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
              <div key={dist.id} className="py-4 md:py-2 md:px-6 first:md:pl-0 last:md:pr-0 flex flex-col items-center text-center gap-1.5">
                <div className="text-xs text-[#57544D] dark:text-[#A39E93]">{dist.title}</div>
                <div className="font-sans text-2xl font-extrabold tracking-tight tabular-nums">
                  Top {dist.topPct}%
                </div>
                <svg viewBox="0 0 240 84" className="w-full max-w-[240px] h-auto" aria-hidden="true">
                  <path
                    d="M12,72 C52,72 78,18 120,18 C162,18 188,72 228,72 Z"
                    className="fill-[#EDE9DF] dark:fill-[#1E2220] stroke-[#CFC9BC] dark:stroke-[#2C312E]"
                    strokeWidth="1.2"
                  />
                  <line
                    x1={needleX}
                    x2={needleX}
                    y1={20}
                    y2={72}
                    stroke="#B83A24"
                    strokeWidth="2.5"
                  />
                  <text
                    x={needleX}
                    y={14}
                    textAnchor="middle"
                    fontSize="12"
                    fontWeight="700"
                    fontFamily="Archivo, sans-serif"
                    fill="#B83A24"
                  >
                    You
                  </text>
                </svg>
                <div className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums">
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
