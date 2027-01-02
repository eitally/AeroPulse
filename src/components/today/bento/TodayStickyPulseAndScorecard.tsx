import React, { useState } from 'react';
import { Check, X } from '../../icons/PhosphorIcons';
import { MobileBottomSheet } from '../../MobileBottomSheet';
import type {
  PodPulseMember,
  SessionScorecardData,
} from '../../../physiology/todayStickyLoopsEngine';

const RING_CLASS: Record<PodPulseMember['tone'], string> = {
  easy: 'ring-[#1E4D36] dark:ring-[#34D399]',
  hard: 'ring-[#B83A24] dark:ring-[#F07A65]',
  bike: 'ring-[#0284C7] dark:ring-[#38BDF8]',
  race: 'ring-[#D8FF2A] dark:ring-[#D8FF2A]',
};

const DOT_CLASS: Record<PodPulseMember['tone'], string> = {
  easy: 'bg-[#1E4D36] dark:bg-[#34D399]',
  hard: 'bg-[#B83A24] dark:bg-[#F07A65]',
  bike: 'bg-[#0284C7] dark:bg-[#38BDF8]',
  race: 'bg-[#D8FF2A]',
};

const REACTIONS = ['Smooth splits', 'Tough grind', 'Big PR'] as const;
const REACTION_KEY = 'thresh_pod_pulse_reactions_v1';
const DISMISS_KEY = 'thresh_scorecard_dismissed_v1';

function readJsonMap(key: string): Record<string, string> {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

/* -------------------------------------------------------------------------- */
/* #2 Pod Pulse — Quiet 52px Crew Avatar Ring Strip (No Infinite Feed!)       */
/* -------------------------------------------------------------------------- */
export const TodayPodPulseStrip: React.FC<{
  members: PodPulseMember[];
  compact?: boolean;
  initialReactions?: Record<string, string>;
  onPersistReaction?: (memberId: string, reaction: string) => void;
  onLoadPodWorkout?: (title: string, syntax: string) => void;
  onOpenPods?: () => void;
}> = ({ members, compact = false, initialReactions, onPersistReaction, onLoadPodWorkout, onOpenPods }) => {
  const [selected, setSelected] = useState<PodPulseMember | null>(null);
  const [reactions, setReactions] = useState<Record<string, string>>(() =>
    typeof window !== 'undefined' ? readJsonMap(REACTION_KEY) : {}
  );
  const mergedReactions = initialReactions ? { ...reactions, ...initialReactions } : reactions;

  if (members.length === 0) return null;

  const setReaction = (memberId: string, reaction: string) => {
    const nextVal = mergedReactions[memberId] === reaction ? '' : reaction;
    setReactions((prev) => {
      const next = { ...prev };
      if (!nextVal) delete next[memberId];
      else next[memberId] = nextVal;
      try {
        localStorage.setItem(REACTION_KEY, JSON.stringify(next));
      } catch {
        // ignore quota errors
      }
      return next;
    });
    onPersistReaction?.(memberId, nextVal);
  };

  return (
    <>
      <div
        data-testid="today-pod-pulse-strip"
        className={`flex items-center gap-2.5 overflow-x-auto no-scrollbar ${
          compact
            ? 'py-1.5'
            : 'rounded-2xl bg-[#FDFCF9] dark:bg-[#1A1D1B] border border-[#E2DDD1] dark:border-[#2A2F2D] px-3 py-2.5'
        }`}
      >
        <div className="shrink-0 flex flex-col leading-none pr-1.5 border-r border-[#E6E1D6] dark:border-[#2A2F2D]">
          <span className="text-[9.5px] font-bold uppercase tracking-[0.08em] text-[#57544D] dark:text-[#A39E93] whitespace-nowrap">
            Pod Pulse
          </span>
          <span className="text-[10px] font-mono tabular-nums text-[#121413] dark:text-[#F6F3EC] mt-0.5 whitespace-nowrap">
            {members.length} active
          </span>
        </div>

        <div className="flex items-center gap-2.5 py-1 px-0.5 shrink-0">
          {members.map((m) => {
            const reacted = Boolean(mergedReactions[m.memberId]);
            return (
              <button
                key={m.memberId}
                type="button"
                data-testid={`pod-pulse-avatar-${m.memberId}`}
                onClick={() => setSelected(m)}
                aria-label={`${m.displayName}: ${m.stamp}`}
                className={`relative w-9 h-9 rounded-full bg-[#EDE9DF] dark:bg-[#262B28] ring-2 ${RING_CLASS[m.tone]} ring-offset-2 ring-offset-[#FDFCF9] dark:ring-offset-[#1A1D1B] inline-flex items-center justify-center text-[11px] font-bold text-[#121413] dark:text-[#F6F3EC] cursor-pointer shrink-0 transition-transform hover:scale-105`}
              >
                <span className="relative z-10">{m.initials}</span>
                {(m.hasUnread || reacted) && (
                  <span
                    aria-hidden="true"
                    className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-[#FDFCF9] dark:border-[#1A1D1B] ${
                      reacted ? 'bg-[#1E4D36] dark:bg-[#34D399]' : DOT_CLASS[m.tone]
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>

        {!compact && onOpenPods && (
          <button
            type="button"
            onClick={onOpenPods}
            className="ml-auto min-h-[28px] px-2.5 rounded-full bg-[#EDE9DF] dark:bg-[#262B28] text-[10.5px] font-semibold text-[#524E46] dark:text-[#C8C2B6] whitespace-nowrap cursor-pointer shrink-0"
          >
            Pods ›
          </button>
        )}
      </div>

      <MobileBottomSheet
        isOpen={Boolean(selected)}
        onClose={() => setSelected(null)}
        testId="pod-pulse-detail-sheet"
        title={selected?.displayName || 'Crew Update'}
        subtitle={selected ? `${selected.stamp} · ${selected.timeAgo}` : undefined}
      >
        {selected && (
          <div className="space-y-4">
            <div className="rounded-xl bg-[#EDE9DF]/70 dark:bg-[#1E2220] p-3 space-y-1">
              <div className="text-[13px] font-bold text-[#121413] dark:text-[#F6F3EC]">
                {selected.summaryLine}
              </div>
              <div className="text-[11.5px] font-mono tabular-nums text-[#57544D] dark:text-[#A39E93]">
                {selected.splitsSummary}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[#57544D] dark:text-[#A39E93]">
                Trackside reaction
              </div>
              <div className="flex flex-wrap gap-2">
                {REACTIONS.map((rx) => {
                  const active = mergedReactions[selected.memberId] === rx;
                  return (
                    <button
                      key={rx}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setReaction(selected.memberId, rx)}
                      className={`min-h-[38px] px-3 rounded-full border text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-[#1E4D36] text-[#F6F3EC] border-[#1E4D36] dark:bg-[#34D399] dark:text-[#121413]'
                          : 'border-[#CFC9BC] dark:border-[#2C312E] text-[#121413] dark:text-[#F6F3EC]'
                      }`}
                    >
                      {active && <Check className="w-3.5 h-3.5" />}
                      {rx}
                    </button>
                  );
                })}
              </div>
            </div>

            {onLoadPodWorkout && (
              <button
                type="button"
                data-testid="pod-pulse-run-workout-btn"
                onClick={() => {
                  onLoadPodWorkout(selected.workoutTitle, selected.workoutSyntax);
                  setSelected(null);
                }}
                className="w-full min-h-[44px] rounded-full bg-[#B83A24] text-white text-[12.5px] font-bold cursor-pointer whitespace-nowrap"
              >
                Run Their Workout (Auto-Scaled)
              </button>
            )}
          </div>
        )}
      </MobileBottomSheet>
    </>
  );
};

/* -------------------------------------------------------------------------- */
/* #1 Post-Run Session Scorecard (Dismissible 24–48h Instant Sync Payoff)     */
/* -------------------------------------------------------------------------- */
export const TodaySessionScorecardTile: React.FC<{
  scorecard: SessionScorecardData | null;
  onOpenActivityById?: (id: string) => void;
  onOpenDebrief?: () => void;
}> = ({ scorecard, onOpenActivityById, onOpenDebrief }) => {
  const [dismissedId, setDismissedId] = useState<string>(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) || '';
    } catch {
      return '';
    }
  });

  if (!scorecard || dismissedId === scorecard.activityId) return null;

  const dismiss = () => {
    setDismissedId(scorecard.activityId);
    try {
      localStorage.setItem(DISMISS_KEY, scorecard.activityId);
    } catch {
      // ignore
    }
  };

  return (
    <article
      data-testid="today-session-scorecard"
      className="rounded-2xl bg-[#FDFCF9] dark:bg-[#1A1D1B] border border-[#E2DDD1] dark:border-[#2A2F2D] p-3 space-y-2"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex items-center gap-2 flex-wrap">
          <span className="px-2 py-0.5 rounded-full bg-[#1E4D36]/12 dark:bg-[#34D399]/18 text-[#1E4D36] dark:text-[#86EFAC] font-mono text-[10.5px] font-bold tabular-nums whitespace-nowrap">
            {scorecard.executionScore}/100 · {scorecard.gradeLabel}
          </span>
          <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[#57544D] dark:text-[#A39E93] whitespace-nowrap">
            Last Run
          </span>
        </div>
        <button
          type="button"
          aria-label="Dismiss session scorecard"
          onClick={dismiss}
          className="w-6 h-6 rounded-full inline-flex items-center justify-center text-[#57544D] dark:text-[#A39E93] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="min-w-0">
        <div className="text-[13px] font-semibold text-[#121413] dark:text-[#F6F3EC] truncate">
          {scorecard.title}
        </div>
        <div className="text-[11px] font-mono tabular-nums text-[#57544D] dark:text-[#A39E93] flex flex-wrap items-center gap-x-1.5 mt-0.5">
          <span>{scorecard.distanceLabel}</span>
          <span>·</span>
          <span>{scorecard.splitTag}</span>
          <span>·</span>
          <span className="text-[#1E4D36] dark:text-[#86EFAC]">{scorecard.newStreetLabel}</span>
          <span>·</span>
          <span>{scorecard.badgeDeltaLine}</span>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onOpenDebrief?.()}
          className="min-h-[30px] px-3 rounded-full bg-[#121413] dark:bg-[#F6F3EC] text-[#F6F3EC] dark:text-[#121413] text-[11px] font-semibold cursor-pointer whitespace-nowrap"
        >
          Debrief
        </button>
        {onOpenActivityById && (
          <button
            type="button"
            onClick={() => onOpenActivityById(scorecard.activityId)}
            className="min-h-[30px] px-3 rounded-full bg-[#EDE9DF] dark:bg-[#262B28] text-[#121413] dark:text-[#F6F3EC] text-[11px] font-semibold cursor-pointer whitespace-nowrap"
          >
            Splits &amp; Share ›
          </button>
        )}
      </div>
    </article>
  );
};
