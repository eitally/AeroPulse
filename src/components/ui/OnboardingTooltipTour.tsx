import React, { useEffect, useState } from 'react';
import { ArrowRight, Check, X } from '../icons/PhosphorIcons';

export type OnboardingTourRole = 'COACH' | 'ATHLETE' | 'SCHOOL_ATHLETE' | 'PARENT';

interface TourStep {
  title: string;
  body: string;
  badge: string;
}

const TOUR_STEPS_BY_ROLE: Record<OnboardingTourRole, TourStep[]> = {
  SCHOOL_ATHLETE: [
    {
      badge: 'Team Practice',
      title: 'Today’s coach workout & target splits',
      body: 'Check your practice pod, target paces, and post-practice RPE check-in right from Home — no GPS watch needed.',
    },
    {
      badge: 'Next Meet & Bus RSVP',
      title: 'Confirm bus travel & meet events in 1 tap',
      body: 'View your race entries, bus departure time, and tap Going / Out / Late so your coach has an accurate roster.',
    },
    {
      badge: 'Team Chat & Splits',
      title: 'Message coaches & review timed splits',
      body: 'Parents stay CC’d automatically on direct coach messages, and your coach’s stopwatch splits appear in Training.',
    },
  ],
  ATHLETE: [
    {
      badge: 'Today · Plan & Post-Session',
      title: 'Workout details appear automatically after you train',
      body: 'Open MeetReady after a run to see your route map, zone breakdown, segment PRs, and a 1–10 RPE dot rail. Flip to Plan anytime for today’s splits.',
    },
    {
      badge: 'Visual Workout Editor',
      title: 'Drag blocks & customize paces before Send to Watch',
      body: 'Tap Customize on today’s workout to drag zone blocks into any order, override target paces, and send straight to your watch.',
    },
    {
      badge: 'Morning Readiness',
      title: 'Two rings: Recovery vs. 7-Day Run Impact',
      body: 'Outer ring tracks morning recovery (/100); inner ring flags when weekly running impact climbs above your normal 0.8–1.2× range.',
    },
  ],
  COACH: [
    {
      badge: 'Coach Workspace',
      title: 'Clipboard, Stopwatch & Meet Day in one console',
      body: 'Publish daily practice pods, time 8+ lanes watchlessly offline to 0.01s, and build meet lineups in 3 steps.',
    },
    {
      badge: 'Roster & Safety',
      title: 'Automatic SafeSport & Athletic Trainer guardrails',
      body: 'Minor comments automatically CC parents/guardians, weight metrics stay shielded on U18 views, and AT injury flags lock meet entries.',
    },
    {
      badge: 'Athletic.net & FinishLynx',
      title: 'Import rosters & export FAT heat sheets in 1 click',
      body: 'Sync Athletic.net rosters/PRs and export Hy-Tek / FinishLynx .evt files directly from your Meets tab.',
    },
  ],
  PARENT: [
    {
      badge: 'Family Hub',
      title: 'Next meet schedule, bus times & 1-tap RSVP',
      body: 'Confirm bus travel or parent pickup sign-out, check race times, and subscribe your phone calendar in one tap.',
    },
    {
      badge: 'Live Fan Stopwatch',
      title: 'Time splits from the bleachers',
      body: 'Tap Fan Stopwatch to record live lap splits for your athlete and share them right after the race.',
    },
    {
      badge: 'SafeSport Messaging',
      title: 'Direct coach chat with transparent guardian CC',
      body: 'Message coaches directly and receive weather or meet delay alerts automatically.',
    },
  ],
};

export function getOnboardingTourStorageKey(role: OnboardingTourRole): string {
  return `meetready_inline_tour_seen_v1_${role.toLowerCase()}`;
}

export function resetOnboardingTourSeen(role?: OnboardingTourRole): void {
  try {
    const roles: OnboardingTourRole[] = role
      ? [role]
      : ['ATHLETE', 'SCHOOL_ATHLETE', 'COACH', 'PARENT'];
    for (const r of roles) {
      localStorage.removeItem(getOnboardingTourStorageKey(r));
    }
  } catch {
    // ignore
  }
}

interface OnboardingTooltipTourProps {
  role: OnboardingTourRole;
  isDemoMode?: boolean;
  forceOpenToken?: number;
}

export const OnboardingTooltipTour: React.FC<OnboardingTooltipTourProps> = ({
  role,
  isDemoMode = false,
  forceOpenToken = 0,
}) => {
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [stepIdx, setStepIdx] = useState<number>(0);

  useEffect(() => {
    if (forceOpenToken > 0) {
      setStepIdx(0);
      setIsOpen(true);
      return;
    }
    if (isDemoMode) return;
    try {
      const seen = localStorage.getItem(getOnboardingTourStorageKey(role));
      if (!seen) {
        setStepIdx(0);
        setIsOpen(true);
      }
    } catch {
      // ignore
    }
  }, [role, isDemoMode, forceOpenToken]);

  if (!isOpen) return null;

  const steps = TOUR_STEPS_BY_ROLE[role];
  const step = steps[Math.min(stepIdx, steps.length - 1)];
  const isLast = stepIdx >= steps.length - 1;

  const dismiss = () => {
    try {
      localStorage.setItem(getOnboardingTourStorageKey(role), '1');
    } catch {
      // ignore
    }
    setIsOpen(false);
  };

  return (
    <aside
      data-testid="first-login-tooltip-tour"
      role="status"
      aria-live="polite"
      className="fixed bottom-[76px] md:bottom-4 left-3 right-3 sm:right-auto sm:w-[330px] z-20 rounded-xl bg-[#121413] text-[#F6F3EC] border border-[#D8FF2A]/50 shadow-2xl p-3.5 space-y-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="px-2 py-0.5 rounded font-mono text-[11px] font-extrabold uppercase bg-[#D8FF2A] text-[#121413]">
          {step.badge}
        </span>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss quick tour"
          className="text-[#A39E93] hover:text-white p-1 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="space-y-1">
        <h3 className="text-xs sm:text-sm font-extrabold leading-snug text-white">
          {step.title}
        </h3>
        <p className="text-xs text-[#D6D1C7] leading-relaxed">{step.body}</p>
      </div>

      <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/15">
        <span className="text-[11px] font-mono text-[#A39E93] tabular-nums">
          {stepIdx + 1} / {steps.length}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={dismiss}
            className="text-xs text-[#A39E93] hover:text-white px-2 py-1 cursor-pointer"
          >
            Skip
          </button>
          <button
            type="button"
            onClick={() => {
              if (isLast) dismiss();
              else setStepIdx((i) => i + 1);
            }}
            className="px-3 py-1.5 rounded-lg bg-[#D8FF2A] text-[#121413] text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
          >
            {isLast ? (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>Got it</span>
              </>
            ) : (
              <>
                <span>Next</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </>
            )}
          </button>
        </div>
      </div>
    </aside>
  );
};
