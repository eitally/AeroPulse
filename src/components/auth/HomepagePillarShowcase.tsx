import React, { useState } from 'react';
import {
  type HomepageSeasonEdition,
  getHomepageSeasonEdition,
} from './homepageSeasonalThemes';
import { CraftBadgeEmblem } from '../trends/CraftBadgeEmblem';

export interface HomepagePillarShowcaseProps {
  edition?: HomepageSeasonEdition;
  isDark?: boolean;
  onEnterSampleDemo?: (
    preferredRole?: 'ATHLETE' | 'COACH' | 'SCHOOL_ATHLETE' | 'INDEPENDENT_ATHLETE'
  ) => void;
  onOpenFanView?: () => void;
  onOpenMeetCompanion?: (slug?: string) => void;
}

type CoachPane = 'sw' | 'plan' | 'chat' | 'inj' | 'sync';
type SoloPane = 'pmc' | 'badges' | 'explorer' | 'pods';
type SchoolPane = 'wo' | 'meet' | 'bus' | 'ad';
type ParentPane = 'meet' | 'fan' | 'chat';

const COACH_ITEMS: ReadonlyArray<{ id: CoachPane; title: string; desc: string }> = [
  {
    id: 'sw',
    title: 'Offline Stopwatch & Field Sheets',
    desc: 'Multi-runner oval splits, relays, and live jump, vault, and throw sheets.',
  },
  {
    id: 'plan',
    title: 'Visual Workout Planner & Pace Pods',
    desc: 'Write shorthand once and auto-scale splits across Varsity, JV, and Frosh pods.',
  },
  {
    id: 'chat',
    title: 'Team Chat with Parent/Guardian CC',
    desc: 'Announcements, event-group channels, and transparent family messaging.',
  },
  {
    id: 'inj',
    title: 'Injury & Readiness Tracking',
    desc: 'Athletic trainer return-to-play status linked directly to meet lineups.',
  },
  {
    id: 'sync',
    title: 'Hy-Tek, Athletic.net & FinishLynx Sync',
    desc: 'Import heat sheets, export entries, and pull verified official marks automatically.',
  },
];

const SOLO_ITEMS: ReadonlyArray<{ id: SoloPane; title: string; desc: string }> = [
  {
    id: 'pmc',
    title: 'Fitness, Freshness & Impact Guardrails',
    desc: 'Track cardio fitness (CTL), freshness (Form), and bone impact spikes in one fast cockpit.',
  },
  {
    id: 'badges',
    title: '112 Craft & PR Badges + Share Studio',
    desc: 'Evolve 5-tier metallic medals across mileage, consistency, and PRs, then export 9:16 share cards.',
  },
  {
    id: 'explorer',
    title: 'Street Explorer & Career Retrospective',
    desc: 'Map every hometown street you cover, track 52-week mosaics, and compare All-Time vs. YTD age-graded PRs.',
  },
  {
    id: 'pods',
    title: 'Private Training Pods & Workout Recipes',
    desc: 'Train with 4 to 20 friends, share auto-scaled workout links, and sync Strava, Garmin, Wahoo, Polar, and COROS.',
  },
];

const SCHOOL_ITEMS: ReadonlyArray<{ id: SchoolPane; title: string; shortDesc: string }> = [
  {
    id: 'wo',
    title: "Today's Workout Plan & Quick Check-In",
    shortDesc: 'Pod splits, park runs & 1-tap RPE/sleep log.',
  },
  {
    id: 'meet',
    title: 'Meet Details, Heats & PR History',
    shortDesc: 'Assigned events, lanes & verified PR ledger.',
  },
  {
    id: 'bus',
    title: 'Bus Times & 1-Tap Meet RSVP',
    shortDesc: 'Dismissal, departures & instant attendance.',
  },
  {
    id: 'ad',
    title: 'Built for Athletic Directors & District Safety',
    shortDesc: 'COPPA 13+, FERPA, U18 shield & Guardian CC.',
  },
];

const PARENT_ITEMS: ReadonlyArray<{ id: ParentPane; title: string; shortDesc: string }> = [
  {
    id: 'meet',
    title: 'Live Meet Tracking & Logistics',
    shortDesc: 'Heats, lanes, weather delays & bus calls.',
  },
  {
    id: 'fan',
    title: 'Standside Fan Stopwatch & Split Cards',
    shortDesc: 'No-login bleacher timing & shareable splits.',
  },
  {
    id: 'chat',
    title: 'Family Hub & Parent/Guardian CC Chat',
    shortDesc: 'Coach alerts & auto-sync .ICS calendars.',
  },
];

const WORKOUT_INTERVAL_BARS: ReadonlyArray<{ label: string; heightPct: number; tone: string }> = [
  { label: 'WU', heightPct: 36, tone: 'bg-[#0D9488]' },
  { label: '1K', heightPct: 84, tone: 'bg-[#B83A24]' },
  { label: 'R', heightPct: 24, tone: 'bg-[#94A3B8]/55' },
  { label: '1K', heightPct: 84, tone: 'bg-[#B83A24]' },
  { label: 'R', heightPct: 24, tone: 'bg-[#94A3B8]/55' },
  { label: '1K', heightPct: 84, tone: 'bg-[#B83A24]' },
  { label: 'R', heightPct: 24, tone: 'bg-[#94A3B8]/55' },
  { label: '1K', heightPct: 84, tone: 'bg-[#B83A24]' },
  { label: 'R', heightPct: 24, tone: 'bg-[#94A3B8]/55' },
  { label: '1K', heightPct: 84, tone: 'bg-[#B83A24]' },
  { label: '200', heightPct: 98, tone: 'bg-[#1E4D36] dark:bg-[#D8FF2A]' },
  { label: '200', heightPct: 98, tone: 'bg-[#1E4D36] dark:bg-[#D8FF2A]' },
  { label: '200', heightPct: 98, tone: 'bg-[#1E4D36] dark:bg-[#D8FF2A]' },
  { label: '200', heightPct: 98, tone: 'bg-[#1E4D36] dark:bg-[#D8FF2A]' },
  { label: 'CD', heightPct: 30, tone: 'bg-[#0D9488]' },
];

export const HomepagePillarShowcase: React.FC<HomepagePillarShowcaseProps> = ({
  edition = getHomepageSeasonEdition('track'),
  isDark = false,
  onEnterSampleDemo,
  onOpenFanView,
  onOpenMeetCompanion,
}) => {
  const [coachPane, setCoachPane] = useState<CoachPane>('sw');
  const [soloPane, setSoloPane] = useState<SoloPane>('pmc');
  const [schoolPane, setSchoolPane] = useState<SchoolPane>('wo');
  const [parentPane, setParentPane] = useState<ParentPane>('meet');

  const ctaStyle: React.CSSProperties = {
    backgroundColor: isDark ? edition.ctaBgDark : edition.ctaBg,
    color: isDark ? edition.ctaTextDark : edition.ctaText,
    ...(isDark && edition.id !== 'championship'
      ? { border: '1px solid rgba(255, 255, 255, 0.16)' }
      : {}),
  };
  const accentTextStyle: React.CSSProperties = {
    color: isDark ? edition.accentTextDark : edition.accentTextLight,
  };

  return (
    <div data-testid="splash-benefits-matrix" className="w-full">
      {/* BAND 1: FOR COACHES (Full-Bleed Stadium Chalk Editorial Index + Hardware Stopwatch Console) */}
      <section
        id="for-coaches"
        data-testid="splash-sample-card"
        aria-label="For Coaches"
        className="scroll-mt-20 w-full bg-ap-chalk dark:bg-[#121413] border-b border-ap-frame/20 dark:border-white/15"
      >
        <div className="max-w-[1400px] w-full mx-auto px-4 sm:px-8 xl:px-10 py-10 sm:py-14 space-y-7">
          <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-ap-frame/20 dark:border-white/15">
            <div className="space-y-1.5">
              <h2 className="font-display uppercase text-3xl sm:text-4xl xl:text-[42px] font-extrabold leading-[0.95] tracking-tight text-ap-ink dark:text-ap-chalk">
                For Coaches
              </h2>
              <p className="text-sm sm:text-base text-ap-muted dark:text-ap-muted-dark max-w-[60ch]">
                Run full team practices and Saturday invitationals without clipboards or spreadsheets.
              </p>
            </div>
            {onEnterSampleDemo && (
              <button
                type="button"
                onClick={() => onEnterSampleDemo('COACH')}
                style={ctaStyle}
                className="min-h-[44px] sm:min-h-[42px] px-5 py-2 rounded-md hover:opacity-90 font-bold text-xs sm:text-sm cursor-pointer transition-opacity"
              >
                Explore Coach Sample
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 xl:gap-9 items-stretch">
            {/* Editorial Feature Index (Zero 01..05 numbering, zero pill boxes) */}
            <div
              role="tablist"
              aria-label="Coach features"
              className="lg:col-span-5 flex flex-col divide-y divide-ap-frame/15 dark:divide-white/10 border-y border-ap-frame/15 dark:border-white/10"
            >
              {COACH_ITEMS.map((item) => {
                const active = coachPane === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setCoachPane(item.id)}
                    style={
                      active
                        ? {
                            backgroundColor: edition.activeBgTint,
                            borderLeftColor: isDark ? edition.accentTextDark : edition.activeBorderColor,
                          }
                        : undefined
                    }
                    className={`w-full flex-1 min-h-[54px] text-left px-3.5 py-3.5 border-l-[3px] flex items-start gap-3 transition-colors cursor-pointer ${
                      active
                        ? 'text-ap-ink dark:text-ap-chalk'
                        : 'border-l-transparent hover:bg-ap-inset/70 dark:hover:bg-white/[0.03] text-ap-ink/85 dark:text-ap-chalk/80'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-extrabold leading-snug">{item.title}</div>
                      <div className="text-xs text-ap-muted dark:text-ap-muted-dark mt-0.5 leading-snug">
                        {item.desc}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Direct Trackside Hardware Console (Zero outer white card cage) */}
            <div
              data-testid="hero-static-product-preview"
              className="lg:col-span-7 flex flex-col gap-3"
            >
              {coachPane === 'sw' && (
                <>
                  <div className="flex items-center justify-between gap-2 pb-1">
                    <span style={accentTextStyle} className="font-mono text-2xs font-bold uppercase tracking-wider">
                      Trackside Stopwatch &amp; Field Sheet
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-mono text-2xs font-bold text-[#1E4D36] dark:text-[#86EFAC]">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#1E4D36] dark:bg-[#86EFAC]" aria-hidden="true" />
                      OFFLINE READY
                    </span>
                  </div>

                  <div className="flex-1 rounded-md bg-[#121413] text-[#F6F3EC] p-4 sm:p-5 border border-white/10 flex flex-col justify-between gap-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-white/10">
                      <div>
                        <div className="font-mono text-2xs uppercase tracking-wider text-[#A39E93]">
                          Master Clock · Running
                        </div>
                        <span className="font-mono text-3xl sm:text-4xl xl:text-[42px] font-bold tabular-nums tracking-tight text-[#D8FF2A]">
                          01:08.42
                        </span>
                      </div>
                      <div className="text-right font-mono tabular-nums">
                        <div className="text-2xs uppercase tracking-wider text-[#D8FF2A] font-bold">
                          400m · Rep 4 of 6
                        </div>
                        <div className="text-2xs text-[#A39E93] mt-0.5">
                          Target 01:06.0 · 90s Rest
                        </div>
                      </div>
                    </div>

                    <div className="divide-y divide-white/10 text-xs font-mono tabular-nums">
                      <div className="py-2 flex items-center justify-between gap-2">
                        <span className="font-sans font-semibold text-[#F6F3EC]">Pod A · Varsity (6)</span>
                        <span className="text-[#D8FF2A] font-bold">01:05.33</span>
                        <span className="text-[#86EFAC]">-0.67s</span>
                        <span className="text-[#A39E93] hidden sm:inline">Prev 01:03.37</span>
                      </div>
                      <div className="py-2 flex items-center justify-between gap-2">
                        <span className="font-sans font-semibold text-[#F6F3EC]">Pod B · JV (9)</span>
                        <span className="text-[#F6F3EC] font-bold">01:06.75</span>
                        <span className="text-[#FCD34D]">+0.75s</span>
                        <span className="text-[#A39E93] hidden sm:inline">Prev 01:06.58</span>
                      </div>
                      <div className="py-2 flex items-center justify-between gap-2">
                        <span className="font-sans font-semibold text-[#F6F3EC]">Pod C · Frosh (8)</span>
                        <span className="text-[#F6F3EC] font-bold">01:12.42</span>
                        <span className="text-[#86EFAC]">-0.58s</span>
                        <span className="text-[#A39E93] hidden sm:inline">Prev 01:13.10</span>
                      </div>
                      <div className="py-2 flex items-center justify-between gap-2">
                        <span className="font-sans font-semibold text-[#F6F3EC]">High Jump · Flight 1</span>
                        <span className="text-[#D8FF2A] font-bold">6&apos; 04.0&quot; PR</span>
                        <span className="text-[#86EFAC]">O XO</span>
                        <span className="text-[#A39E93] hidden sm:inline">Bar 6&apos; 06&quot;</span>
                      </div>
                      <div className="py-2 flex items-center justify-between gap-2">
                        <span className="font-sans font-semibold text-[#F6F3EC]">Shot Put · Ring B</span>
                        <span className="text-[#F6F3EC] font-bold">48&apos; 07.5&quot;</span>
                        <span className="text-[#A39E93]">Trial 3</span>
                        <span className="text-[#86EFAC] hidden sm:inline">SB +1&apos;02&quot;</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ap-muted dark:text-ap-muted-dark">
                    <span>Splits and marks sync to 3-Zone Athlete Dossiers and FERPA-safe 9:16 Team Meet Recap Cards.</span>
                    <span className="font-mono text-2xs font-bold text-[#1E4D36] dark:text-[#86EFAC]">
                      23 MARKS QUEUED · AUTO-SYNC
                    </span>
                  </div>
                </>
              )}

              {coachPane === 'plan' && (
                <>
                  <div className="flex items-center justify-between gap-2 pb-1">
                    <span style={accentTextStyle} className="font-mono text-2xs font-bold uppercase tracking-wider">
                      Workout Builder · Auto-Scaled Pods
                    </span>
                    <span className="font-mono text-2xs font-bold text-[#1E4D36] dark:text-[#86EFAC]">
                      3 PODS READY
                    </span>
                  </div>

                  <div className="rounded-md bg-ap-chalk dark:bg-[#121413] border border-ap-frame/15 dark:border-white/10 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-ap-ink dark:text-ap-chalk">
                      2mi WU, 5x1000m @ CV (90s jog), 4x200m, 1mi CD
                    </span>
                    <span className="font-mono text-2xs text-ap-muted dark:text-ap-muted-dark tabular-nums">
                      6.6 MI TOTAL
                    </span>
                  </div>

                  <div className="flex-1 rounded-md bg-ap-chalk dark:bg-[#121413] border border-ap-frame/15 dark:border-white/10 p-3.5 flex flex-col justify-between gap-3">
                    <div className="flex items-center justify-between gap-2 font-mono text-2xs text-ap-muted dark:text-ap-muted-dark">
                      <span className="font-bold uppercase text-ap-ink dark:text-ap-chalk">
                        Structured Effort Profile
                      </span>
                      <span>Z2 WU · Z4 CV REPS · Z5 200M STRIDES</span>
                    </div>
                    <div className="grid grid-cols-[repeat(15,minmax(0,1fr))] items-end gap-1.5 h-24 pt-2" aria-hidden="true">
                      {WORKOUT_INTERVAL_BARS.map((bar, idx) => (
                        <div key={`${bar.label}-${idx}`} className="flex flex-col items-center justify-end h-full gap-1">
                          <div
                            className={`w-full rounded-t-xs ${bar.tone}`}
                            style={{ height: `${bar.heightPct}%` }}
                          />
                          <span className="font-mono text-2xs leading-none text-ap-muted dark:text-ap-muted-dark hidden sm:inline">
                            {bar.label === 'R' ? '' : bar.label}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {[
                      { pod: 'Pod A · Varsity', split: '3:04', lap: '73.6s / 400m', sub: '10 athletes' },
                      { pod: 'Pod B · JV', split: '3:22', lap: '80.8s / 400m', sub: '14 athletes' },
                      { pod: 'Pod C · Frosh', split: '3:45', lap: '90.0s / 400m', sub: '12 athletes' },
                    ].map((p) => (
                      <div
                        key={p.pod}
                        className="rounded-md bg-ap-chalk dark:bg-[#121413] border border-ap-frame/15 dark:border-white/10 p-3"
                      >
                        <div style={accentTextStyle} className="font-mono text-2xs font-bold uppercase">
                          {p.pod}
                        </div>
                        <div className="flex items-baseline justify-between gap-1 mt-1">
                          <span className="font-mono text-xl font-bold tabular-nums text-ap-ink dark:text-ap-chalk">
                            {p.split}
                          </span>
                          <span className="font-mono text-2xs tabular-nums text-ap-muted dark:text-ap-muted-dark">
                            {p.lap}
                          </span>
                        </div>
                        <div className="text-2xs text-ap-muted dark:text-ap-muted-dark mt-0.5">
                          per 1000m · {p.sub}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}

              {coachPane === 'chat' && (
                <>
                  <div className="flex items-center justify-between gap-2 pb-1">
                    <span style={accentTextStyle} className="font-mono text-2xs font-bold uppercase tracking-wider">
                      Team Messaging · SafeSport Channels
                    </span>
                    <span className="font-mono text-2xs font-bold text-[#1E4D36] dark:text-[#86EFAC]">
                      PARENT/GUARDIAN CC
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5 font-mono text-2xs font-bold">
                    <span style={ctaStyle} className="px-2.5 py-1 rounded">#whole-team</span>
                    <span className="px-2.5 py-1 rounded bg-ap-chalk dark:bg-[#121413] border border-ap-frame/20 dark:border-white/15 text-ap-ink dark:text-ap-chalk">
                      #parents-only
                    </span>
                    <span className="px-2.5 py-1 rounded bg-ap-chalk dark:bg-[#121413] border border-ap-frame/20 dark:border-white/15 text-ap-ink dark:text-ap-chalk">
                      #distance
                    </span>
                    <span className="px-2.5 py-1 rounded bg-ap-chalk dark:bg-[#121413] border border-ap-frame/20 dark:border-white/15 text-ap-ink dark:text-ap-chalk">
                      #coaching-staff
                    </span>
                  </div>

                  <div className="flex-1 flex flex-col justify-between gap-2.5 text-xs">
                    <div className="rounded-md bg-ap-chalk dark:bg-[#121413] border border-ap-frame/15 dark:border-white/10 p-3 space-y-1">
                      <div className="flex justify-between font-mono text-2xs font-bold">
                        <span style={accentTextStyle}>WHOLE TEAM · WEATHER ALERT</span>
                        <span className="text-ap-muted dark:text-ap-muted-dark tabular-nums">2:10 PM</span>
                      </div>
                      <p className="text-ap-ink dark:text-ap-chalk">
                        Lightning hold cleared. Bus departs North Gate at 2:45 PM sharp. Bring spikes and rain shell.
                      </p>
                    </div>
                    <div className="rounded-md bg-ap-chalk dark:bg-[#121413] border border-ap-frame/15 dark:border-white/10 p-3 space-y-1">
                      <div className="flex flex-wrap justify-between gap-1 font-mono text-2xs font-bold">
                        <span className="text-ap-ink dark:text-ap-chalk">
                          DIRECT · MAYA CHEN · GUARDIAN CC: L. CHEN
                        </span>
                        <span className="text-ap-muted dark:text-ap-muted-dark tabular-nums">3:05 PM</span>
                      </div>
                      <p className="text-ap-ink dark:text-ap-chalk">
                        Saw your shin soreness note. Switch to a 30m easy spin today and check in with ATC tomorrow.
                      </p>
                    </div>
                    <div className="rounded-md bg-ap-chalk dark:bg-[#121413] border border-ap-frame/15 dark:border-white/10 p-3 space-y-1">
                      <div className="flex justify-between font-mono text-2xs font-bold">
                        <span className="text-[#1E4D36] dark:text-[#86EFAC]">PARENTS ONLY · VOLUNTEER TIMERS</span>
                        <span className="text-ap-muted dark:text-ap-muted-dark tabular-nums">3:18 PM</span>
                      </div>
                      <p className="text-ap-ink dark:text-ap-chalk">
                        Two parent helpers signed up for the Long Jump tape. Meet packet link posted to Family Hub.
                      </p>
                    </div>
                  </div>
                </>
              )}

              {coachPane === 'inj' && (
                <>
                  <div className="flex items-center justify-between gap-2 pb-1">
                    <span style={accentTextStyle} className="font-mono text-2xs font-bold uppercase tracking-wider">
                      Athletic Trainer &amp; RTP Hub
                    </span>
                    <span className="font-mono text-2xs font-bold text-[#B83A24] dark:text-[#FCA5A5]">
                      2 MODIFIED · 1 OUT
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 font-mono text-center">
                    <div className="rounded-md bg-ap-chalk dark:bg-[#121413] border border-ap-frame/15 dark:border-white/10 py-2 px-2">
                      <div className="text-base font-bold text-[#1E4D36] dark:text-[#86EFAC] tabular-nums">38</div>
                      <div className="text-2xs text-ap-muted dark:text-ap-muted-dark">CLEARED</div>
                    </div>
                    <div className="rounded-md bg-ap-chalk dark:bg-[#121413] border border-ap-frame/15 dark:border-white/10 py-2 px-2">
                      <div className="text-base font-bold text-[#92400E] dark:text-[#FCD34D] tabular-nums">2</div>
                      <div className="text-2xs text-ap-muted dark:text-ap-muted-dark">MODIFIED</div>
                    </div>
                    <div className="rounded-md bg-ap-chalk dark:bg-[#121413] border border-ap-frame/15 dark:border-white/10 py-2 px-2">
                      <div className="text-base font-bold text-[#B83A24] dark:text-[#FCA5A5] tabular-nums">1</div>
                      <div className="text-2xs text-ap-muted dark:text-ap-muted-dark">LINEUP LOCKED</div>
                    </div>
                  </div>

                  <div className="flex-1 flex flex-col justify-between gap-2 text-xs">
                    {[
                      ['Maya Chen · Distance', 'Right Medial Shin · No spikes; grass tempo or bike', 'MODIFIED', 'ap-status-caution'],
                      ['Devon Carter · Sprints', 'Left Hamstring · Locked from Friday 4x400m relay', 'OUT · STAGE 2', 'ap-status-strained'],
                      ['Jordan Patel · Jumps', 'Patellar Tendon · Approach drills only, no full takeoff', 'MODIFIED', 'ap-status-caution'],
                      ['Lucas Alvarez · Distance', 'Full clearance · RPE 6/10 · 8h sleep logged', 'CLEARED', 'ap-status-prime'],
                    ].map(([name, note, badge, tone]) => (
                      <div
                        key={name}
                        className="rounded-md bg-ap-chalk dark:bg-[#121413] border border-ap-frame/15 dark:border-white/10 p-2.5 flex items-center justify-between gap-2"
                      >
                        <div>
                          <div className="font-bold text-ap-ink dark:text-ap-chalk">{name}</div>
                          <div className="text-ap-muted dark:text-ap-muted-dark">{note}</div>
                        </div>
                        <span className={`px-2 py-0.5 rounded font-mono text-2xs font-bold shrink-0 ${tone}`}>
                          {badge}
                        </span>
                      </div>
                    ))}
                  </div>
                </>
              )}

              {coachPane === 'sync' && (
                <>
                  <div className="flex items-center justify-between gap-2 pb-1">
                    <span style={accentTextStyle} className="font-mono text-2xs font-bold uppercase tracking-wider">
                      3P Meet &amp; Results Integrations
                    </span>
                    <span className="font-mono text-2xs font-bold text-[#1E4D36] dark:text-[#86EFAC]">
                      2-WAY INTEROP
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    {[
                      ['Hy-Tek Meet Manager', 'Import and export .HY3 / .EV3 entries with NFHS 4-event checks.'],
                      ['Athletic.net & TFRRS', 'Sync official season PRs and verified meet results automatically.'],
                      ['FinishLynx & FieldLynx', 'Parse lynx.evt heat sheets and ingest .LIF / .LFF official marks.'],
                      ['CSV & Calendar Feeds', 'Bulk roster uploads and live subscribed .ICS calendars for families.'],
                    ].map(([title, copy]) => (
                      <div
                        key={title}
                        className="rounded-md bg-ap-chalk dark:bg-[#121413] border border-ap-frame/15 dark:border-white/10 p-3 space-y-0.5"
                      >
                        <div className="font-bold text-ap-ink dark:text-ap-chalk">{title}</div>
                        <div className="text-ap-muted dark:text-ap-muted-dark">{copy}</div>
                      </div>
                    ))}
                  </div>

                  <div className="flex-1 rounded-md bg-[#121413] text-[#F6F3EC] p-3.5 border border-white/10 font-mono text-2xs space-y-1.5 flex flex-col justify-center">
                    <div className="text-[#A39E93] uppercase font-bold tracking-wider">
                      Recent Meet Interop Log
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate">valley_classic_entries.hy3</span>
                      <span className="text-[#86EFAC] shrink-0">42 ENTRIES · 0 NFHS CONFLICTS</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate">lynx_1600m_heat1.lif</span>
                      <span className="text-[#D8FF2A] shrink-0">14 FAT MARKS RECONCILED</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate">athletic_net_season_prs.csv</span>
                      <span className="text-[#86EFAC] shrink-0">68 CAREER PRS SYNCED</span>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* BAND 2: FOR INDIVIDUAL ATHLETES (Full-Bleed Track Asphalt Dark Lab · FLIPPED Left Visual / Right Controls) */}
      <section
        id="for-individual-athletes"
        aria-label="For Individual Athletes"
        className="scroll-mt-20 w-full bg-[#121413] dark:bg-[#0A0C0B] text-[#F6F3EC] border-b border-white/15"
      >
        <div className="max-w-[1400px] w-full mx-auto px-4 sm:px-8 xl:px-10 py-11 sm:py-16 space-y-7">
          <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-white/15">
            <div className="space-y-1.5">
              <h2 className="font-display uppercase text-3xl sm:text-4xl xl:text-[42px] font-extrabold leading-[0.95] tracking-tight text-[#F6F3EC]">
                For Individual Athletes
              </h2>
              <p className="text-sm sm:text-base text-[#D4CFC5] max-w-[62ch]">
                Fitness &amp; freshness trends, 112 craft &amp; PR badges, street explorer, share cards, and private training pods. Always free, zero ads.
              </p>
            </div>
            {onEnterSampleDemo && (
              <button
                type="button"
                onClick={() => onEnterSampleDemo('INDEPENDENT_ATHLETE')}
                className="min-h-[44px] sm:min-h-[42px] px-5 py-2 rounded-md bg-[#D8FF2A] hover:bg-[#C8EF1E] text-[#121413] font-extrabold text-xs sm:text-sm cursor-pointer transition-colors"
              >
                Explore Analytics
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 xl:gap-9 items-stretch">
            {/* LEFT 7 COLUMNS (Flipped Rhythm!): Recessed Dark Telemetry Lab */}
            <div className="lg:col-span-7 order-2 lg:order-1 rounded-lg border border-white/15 bg-[#181B19] p-4 sm:p-6 flex flex-col gap-3.5">
              {soloPane === 'pmc' && (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-2xs font-bold uppercase tracking-wider text-[#D8FF2A]">
                      Dual-Engine PMC + Bone Impact Guardrail
                    </span>
                    <span className="px-2 py-0.5 rounded font-mono text-2xs font-bold bg-[#B83A24]/35 text-[#FCA5A5]">
                      1.92x IMPACT SPIKE
                    </span>
                  </div>

                  <div className="flex-1 rounded-md bg-[#111312] border border-white/10 p-3.5 flex flex-col justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-4 font-mono text-2xs text-[#A8A398]">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-0.5 bg-[#34D399]" /> Cardio CTL
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-0.5 bg-[#D8FF2A]" /> Form TSB
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-0.5 bg-[#F07A65]" /> 7d Bone Impact
                      </span>
                    </div>
                    <svg viewBox="0 0 560 176" fill="none" className="w-full h-auto" aria-hidden="true">
                      <g stroke="rgba(246,243,236,0.1)">
                        <line x1="28" y1="24" x2="552" y2="24" />
                        <line x1="28" y1="68" x2="552" y2="68" />
                        <line x1="28" y1="112" x2="552" y2="112" />
                        <line x1="28" y1="152" x2="552" y2="152" />
                      </g>
                      <g fill="#A8A398" fontFamily="monospace" fontSize="9">
                        <text x="0" y="27">2.0x</text>
                        <text x="0" y="71">1.5x</text>
                        <text x="0" y="115">1.0x</text>
                        <text x="28" y="168">W-6</text>
                        <text x="155" y="168">W-4</text>
                        <text x="286" y="168">W-2</text>
                        <text x="412" y="168">W-1</text>
                        <text x="516" y="168">TODAY</text>
                      </g>
                      <rect x="360" y="12" width="192" height="46" fill="#B83A24" fillOpacity="0.24" rx="4" />
                      <text x="370" y="29" fill="#FCA5A5" fontFamily="monospace" fontSize="9.5" fontWeight="700">
                        ORTHOPEDIC GUARDRAIL (&gt;1.6x)
                      </text>
                      <path d="M 32 132 C 130 124, 240 112, 348 100 C 430 92, 492 84, 548 78" stroke="#34D399" strokeWidth="2.5" />
                      <path d="M 32 106 C 145 100, 260 108, 366 96 C 444 88, 502 86, 548 90" stroke="#D8FF2A" strokeWidth="1.8" strokeDasharray="4 3" />
                      <path d="M 32 140 C 138 134, 250 126, 338 114 C 398 102, 434 50, 482 34 C 512 24, 532 42, 548 36" stroke="#F07A65" strokeWidth="3" />
                      <circle cx="482" cy="34" r="5" fill="#B83A24" stroke="#F6F3EC" strokeWidth="2" />
                    </svg>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5 font-mono">
                    <div className="rounded-md bg-white/[0.04] border border-white/10 p-2.5">
                      <div className="text-2xs text-[#A8A398]">CARDIO CTL / TSB</div>
                      <div className="text-sm sm:text-base font-bold text-[#34D399] tabular-nums">64 · +4</div>
                    </div>
                    <div className="rounded-md bg-white/[0.04] border border-white/10 p-2.5">
                      <div className="text-2xs text-[#A8A398]">7D IMPACT</div>
                      <div className="text-sm sm:text-base font-bold text-[#FCA5A5] tabular-nums">1.92x</div>
                    </div>
                    <div className="rounded-md bg-white/[0.04] border border-white/10 p-2.5">
                      <div className="text-2xs text-[#A8A398]">SHOE WEAR</div>
                      <div className="text-sm sm:text-base font-bold text-[#D8FF2A] tabular-nums">304 / 450 mi</div>
                    </div>
                  </div>
                </>
              )}

              {soloPane === 'badges' && (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-2xs font-bold uppercase tracking-wider text-[#D8FF2A]">
                      112 Craft &amp; PR Badges · 5-Tier Metallic Medals
                    </span>
                    <span className="px-2 py-0.5 rounded font-mono text-2xs font-bold bg-[#D8FF2A]/15 text-[#D8FF2A]">
                      SHARE STUDIO 9:16
                    </span>
                  </div>

                  <div className="flex-1 grid grid-cols-1 sm:grid-cols-12 gap-3 items-stretch">
                    <div className="sm:col-span-7 grid grid-cols-3 gap-2">
                      {[
                        { kind: 'TROPHY_PR' as const, accent: '#D8FF2A', tier: 5 as const, label: '5K PR', sub: 'Obsidian V' },
                        { kind: 'OVAL_RING' as const, accent: '#34D399', tier: 3 as const, label: 'Track Oval', sub: 'Gold III' },
                        { kind: 'SUN_RISE' as const, accent: '#F07A65', tier: 2 as const, label: 'Dawn Crew', sub: 'Silver II' },
                      ].map((m) => (
                        <div
                          key={m.label}
                          className="rounded-md bg-[#111312] border border-white/10 p-3 flex flex-col items-center justify-center gap-2 text-center"
                        >
                          <CraftBadgeEmblem
                            kind={m.kind}
                            accentHex={m.accent}
                            unlocked
                            tier={m.tier}
                            size={54}
                            showTierPip
                          />
                          <div>
                            <div className="text-xs font-extrabold text-[#F6F3EC] leading-tight">
                              {m.label}
                            </div>
                            <div className="font-mono text-2xs text-[#A8A398] mt-0.5">
                              {m.sub}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="sm:col-span-5 rounded-md bg-gradient-to-br from-[#B83A24] via-[#8E2A18] to-[#121413] border border-white/15 p-3.5 flex flex-col justify-between text-center">
                      <div className="font-mono text-2xs font-bold uppercase tracking-wider text-[#F6F3EC]/85">
                        9:16 PR Share Card
                      </div>
                      <div className="py-2">
                        <div className="font-display text-4xl font-extrabold leading-none text-[#D8FF2A] tabular-nums">
                          17:58
                        </div>
                        <div className="font-mono text-2xs font-bold uppercase text-white mt-1">
                          5K · New Personal Record
                        </div>
                        <div className="font-mono text-2xs text-[#F6F3EC]/80 mt-0.5">
                          Age-Graded 78.4% · QR Verified
                        </div>
                      </div>
                      <div className="font-mono text-2xs text-[#F6F3EC]/75">
                        MeetReady · @meetready.app
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5 font-mono">
                    <div className="rounded-md bg-white/[0.04] border border-white/10 p-2.5">
                      <div className="text-2xs text-[#A8A398]">CATALOG</div>
                      <div className="text-sm sm:text-base font-bold text-[#F6F3EC] tabular-nums">112 Medals</div>
                    </div>
                    <div className="rounded-md bg-white/[0.04] border border-white/10 p-2.5">
                      <div className="text-2xs text-[#A8A398]">EVOLUTION</div>
                      <div className="text-sm sm:text-base font-bold text-[#D8FF2A] tabular-nums">5 Metal Tiers</div>
                    </div>
                    <div className="rounded-md bg-white/[0.04] border border-white/10 p-2.5">
                      <div className="text-2xs text-[#A8A398]">SHOWCASE</div>
                      <div className="text-sm sm:text-base font-bold text-[#34D399] tabular-nums">Signature 4</div>
                    </div>
                  </div>
                </>
              )}

              {soloPane === 'explorer' && (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-2xs font-bold uppercase tracking-wider text-[#D8FF2A]">
                      Street Explorer &amp; 52-Week Career Mosaic
                    </span>
                    <span className="px-2 py-0.5 rounded font-mono text-2xs font-bold bg-[#34D399]/15 text-[#34D399]">
                      142.8 NEW MI
                    </span>
                  </div>

                  <div className="flex-1 rounded-md bg-[#111312] border border-white/10 p-3.5 flex flex-col justify-between gap-3">
                    <svg viewBox="0 0 560 112" fill="none" className="w-full h-auto" aria-hidden="true">
                      <g stroke="rgba(246,243,236,0.08)" strokeWidth="1">
                        <path d="M0 24 H560 M0 56 H560 M0 88 H560 M70 0 V112 M175 0 V112 M280 0 V112 M385 0 V112 M490 0 V112" />
                      </g>
                      <path d="M24 88 C92 78, 120 34, 210 38 C286 41, 318 82, 412 68 C470 59, 504 28, 540 24" stroke="#34D399" strokeWidth="3" strokeLinecap="round" />
                      <path d="M40 32 L160 32 L210 76 L340 76 L385 40 L520 40" stroke="#D8FF2A" strokeWidth="2" strokeLinecap="round" strokeDasharray="6 4" />
                      <path d="M120 100 C180 60, 260 60, 320 20 C390 24, 420 92, 512 84" stroke="#F07A65" strokeWidth="2.2" strokeLinecap="round" />
                      <circle cx="210" cy="38" r="5" fill="#D8FF2A" />
                      <circle cx="412" cy="68" r="4.5" fill="#34D399" />
                    </svg>
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between font-mono text-2xs text-[#A8A398]">
                        <span>52-WEEK CONSISTENCY MOSAIC</span>
                        <span className="text-[#34D399] font-bold">18 WK STREAK</span>
                      </div>
                      <div className="grid grid-cols-13 gap-1" aria-hidden="true">
                        {[
                          1,2,3,2,4,3,2,1,3,4,4,2,3,
                          2,3,4,4,3,2,2,3,4,3,4,4,2,
                        ].map((tier, idx) => (
                          <span
                            key={idx}
                            className={`h-2.5 rounded-[2px] ${
                              tier === 4
                                ? 'bg-[#34D399]'
                                : tier === 3
                                  ? 'bg-[#10B981]'
                                  : tier === 2
                                    ? 'bg-[#059669]'
                                    : 'bg-[#064E3B]'
                            }`}
                          />
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5 font-mono">
                    <div className="rounded-md bg-white/[0.04] border border-white/10 p-2.5">
                      <div className="text-2xs text-[#A8A398]">STREETS</div>
                      <div className="text-sm sm:text-base font-bold text-[#34D399] tabular-nums">64.2% Mapped</div>
                    </div>
                    <div className="rounded-md bg-white/[0.04] border border-white/10 p-2.5">
                      <div className="text-2xs text-[#A8A398]">AGE-GRADED PR</div>
                      <div className="text-sm sm:text-base font-bold text-[#D8FF2A] tabular-nums">78.4% AG</div>
                    </div>
                    <div className="rounded-md bg-white/[0.04] border border-white/10 p-2.5">
                      <div className="text-2xs text-[#A8A398]">SHOE ROTATION</div>
                      <div className="text-sm sm:text-base font-bold text-[#F6F3EC] tabular-nums">304 / 450 mi</div>
                    </div>
                  </div>
                </>
              )}

              {soloPane === 'pods' && (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-2xs font-bold uppercase tracking-wider text-[#D8FF2A]">
                      Private Training Pods · Auto-Scaled Recipes
                    </span>
                    <span className="px-2 py-0.5 rounded font-mono text-2xs font-bold bg-[#34D399]/15 text-[#34D399]">
                      INVITE ONLY · 18+
                    </span>
                  </div>

                  <div className="flex-1 flex flex-col justify-between gap-2.5 text-xs">
                    <div className="rounded-md bg-[#111312] border border-white/10 p-3 space-y-2">
                      <div className="flex items-center justify-between font-mono text-2xs">
                        <span className="text-[#D8FF2A] font-bold">SEATTLE FALL MARATHON CREW (8)</span>
                        <span className="text-[#A8A398]">NEXT RACE: OCT 18</span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 font-mono text-2xs tabular-nums">
                        <div className="rounded bg-white/[0.04] p-2">
                          <div className="text-[#F6F3EC] font-bold">Elliot T.</div>
                          <div className="text-[#34D399]">78.4% AG · 18w</div>
                        </div>
                        <div className="rounded bg-white/[0.04] p-2">
                          <div className="text-[#F6F3EC] font-bold">Claire M.</div>
                          <div className="text-[#34D399]">76.1% AG · 14w</div>
                        </div>
                        <div className="rounded bg-white/[0.04] p-2">
                          <div className="text-[#F6F3EC] font-bold">Devon R.</div>
                          <div className="text-[#D8FF2A]">74.8% AG · 11w</div>
                        </div>
                      </div>
                    </div>

                    <div className="rounded-md bg-[#D8FF2A]/10 border border-[#D8FF2A]/35 p-3 space-y-1.5">
                      <div className="flex items-center justify-between gap-2 font-mono text-2xs font-bold">
                        <span className="text-[#D8FF2A]">SHARED RECIPE · MONA FARTLEK</span>
                        <span className="text-[#34D399]">meetready.app/w/mona-fartlek</span>
                      </div>
                      <div className="font-bold text-sm text-[#F6F3EC]">
                        2x90s, 4x60s, 4x30s, 4x15s (equal float)
                      </div>
                      <div className="text-[#D4CFC5]">
                        Every friend sees their own auto-scaled pace splits with one click.
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-2xs text-[#A8A398]">
                    <span>SYNC YOUR DEVICES</span>
                    <span className="text-[#F6F3EC]">STRAVA · GARMIN · WAHOO · POLAR · COROS</span>
                  </div>
                </>
              )}
            </div>

            {/* RIGHT 5 COLUMNS: Clean Hairline Index (Zero Decorative Numbering) */}
            <div
              role="tablist"
              aria-label="Individual athlete analytics features"
              className="lg:col-span-5 order-1 lg:order-2 flex flex-col divide-y divide-white/10 border-y border-white/10"
            >
              {SOLO_ITEMS.map((item) => {
                const active = soloPane === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setSoloPane(item.id)}
                    className={`w-full flex-1 min-h-[58px] text-left px-3.5 py-4 border-l-[3px] flex items-start gap-3 transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#D8FF2A]/[0.09] border-l-[#D8FF2A] text-[#F6F3EC]'
                        : 'border-l-transparent hover:bg-white/[0.04] text-[#E6E1D7]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-extrabold leading-snug">{item.title}</div>
                      <div className="text-xs text-[#A8A398] mt-0.5 leading-snug">{item.desc}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* BAND 3: FULL-BLEED BROADSHEET 2-COLUMN SPLIT (For School & Team Athletes | For Parents & Fans) */}
      <div className="w-full bg-[#EDE9DF] dark:bg-[#151816]">
        <div className="max-w-[1400px] w-full mx-auto px-4 sm:px-8 xl:px-10">
          <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-ap-frame/20 dark:divide-white/15">
            {/* LEFT HALF: FOR SCHOOL & TEAM ATHLETES */}
            <section
              id="for-school-athletes"
              aria-label="For School and Team Athletes"
              className="scroll-mt-20 py-10 sm:py-14 lg:pr-8 xl:pr-10 flex flex-col gap-5"
            >
              <div className="space-y-1">
                <h2 className="font-display uppercase text-3xl sm:text-[34px] font-extrabold leading-[0.95] tracking-tight text-ap-ink dark:text-ap-chalk">
                  For School &amp; Team Athletes
                </h2>
                <p className="text-sm text-ap-muted dark:text-ap-muted-dark max-w-[48ch]">
                  Everything you need for practice and meet day in one simple view, with no GPS watch required.
                </p>
              </div>

              {/* Aligned Single-Row Action Strip */}
              <div className="flex flex-wrap items-center gap-2 min-h-[44px] sm:min-h-[38px]">
                {onEnterSampleDemo && (
                  <button
                    type="button"
                    data-testid="try-school-athlete-sample-btn"
                    onClick={() => onEnterSampleDemo('SCHOOL_ATHLETE')}
                    style={ctaStyle}
                    className="min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-lg hover:opacity-90 font-bold text-xs sm:text-sm cursor-pointer transition-opacity shrink-0"
                  >
                    School Athlete Sample
                  </button>
                )}
              </div>

              {/* 2x2 Architectural Detent Grid */}
              <div
                role="tablist"
                aria-label="School athlete features"
                className="grid grid-cols-1 sm:grid-cols-2 gap-px bg-ap-frame/20 dark:bg-white/15 border border-ap-frame/20 dark:border-white/15 rounded-md overflow-hidden"
              >
                {SCHOOL_ITEMS.map((item) => {
                  const active = schoolPane === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setSchoolPane(item.id)}
                      className={`min-h-[52px] text-left px-3.5 py-2.5 transition-colors cursor-pointer ${
                        active
                          ? 'bg-ap-ink text-[#F6F3EC] dark:bg-[#222725] dark:text-[#F6F3EC] border-l-[3px] border-l-[#B83A24] dark:border-l-[#D8FF2A]'
                          : 'bg-white dark:bg-[#1A1D1B] hover:bg-ap-chalk dark:hover:bg-[#222624] text-ap-ink dark:text-ap-chalk'
                      }`}
                    >
                      <div className="text-xs font-extrabold leading-snug">{item.title}</div>
                      <div
                        className={`text-2xs mt-0.5 leading-snug ${
                          active
                            ? 'text-[#D4CFC5] dark:text-[#C5C2BA]'
                            : 'text-ap-muted dark:text-ap-muted-dark'
                        }`}
                      >
                        {item.shortDesc}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* School Athlete Specimen Frame */}
              <div className="flex-1 rounded-lg border border-ap-frame/20 dark:border-white/15 bg-white dark:bg-[#1A1D1B] p-4 sm:p-5 flex flex-col gap-3">
                {schoolPane === 'wo' && (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <span style={accentTextStyle} className="font-mono text-2xs font-bold uppercase tracking-wider">
                        Today&apos;s Workout · No Watch Needed
                      </span>
                      <span className="px-2 py-0.5 rounded font-mono text-2xs font-bold ap-status-prime">
                        POD A · DISTANCE
                      </span>
                    </div>

                    <div className="flex-1 rounded-md bg-ap-chalk dark:bg-[#121413] border border-ap-frame/15 dark:border-white/10 p-3.5 flex flex-col justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk">
                            Bramhall Park Threshold Progression
                          </div>
                          <span className="font-mono text-2xs font-bold text-ap-muted dark:text-ap-muted-dark tabular-nums">
                            3:30 PM
                          </span>
                        </div>
                        <p className="text-xs text-ap-muted dark:text-ap-muted-dark">
                          2mi warm-up, dynamic stretches, 3mi threshold (6:05/mi), 1mi cooldown.
                        </p>
                      </div>

                      <div className="grid grid-cols-3 gap-2 font-mono text-2xs tabular-nums">
                        <div className="rounded bg-white dark:bg-[#1A1D1B] p-2 border border-ap-frame/15 dark:border-white/10">
                          <div className="text-ap-muted dark:text-ap-muted-dark">TARGET PACE</div>
                          <div className="font-bold text-ap-ink dark:text-ap-chalk text-xs mt-0.5">6:05 / mi</div>
                        </div>
                        <div className="rounded bg-white dark:bg-[#1A1D1B] p-2 border border-ap-frame/15 dark:border-white/10">
                          <div className="text-ap-muted dark:text-ap-muted-dark">VENUE</div>
                          <div className="font-bold text-ap-ink dark:text-ap-chalk text-xs mt-0.5">Bramhall Loop</div>
                        </div>
                        <div className="rounded bg-white dark:bg-[#1A1D1B] p-2 border border-ap-frame/15 dark:border-white/10">
                          <div className="text-ap-muted dark:text-ap-muted-dark">STREAK</div>
                          <div className="font-bold text-[#1E4D36] dark:text-[#86EFAC] text-xs mt-0.5">4 / 4 LOGGED</div>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 text-xs font-bold text-center">
                      <div style={ctaStyle} className="rounded-md py-2.5 px-3">
                        I Did Today&apos;s Workout
                      </div>
                      <div className="rounded-md bg-ap-chalk dark:bg-[#121413] border border-ap-frame/20 dark:border-white/15 text-ap-ink dark:text-ap-chalk py-2.5 px-3">
                        Log Sleep / Soreness
                      </div>
                    </div>
                  </>
                )}

                {schoolPane === 'meet' && (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <span style={accentTextStyle} className="font-mono text-2xs font-bold uppercase tracking-wider">
                        Saturday Meet · Valley Classic
                      </span>
                      <span className="px-2 py-0.5 rounded font-mono text-2xs font-bold ap-status-prime">
                        2 EVENTS ASSIGNED
                      </span>
                    </div>

                    <div className="flex-1 flex flex-col justify-between gap-2.5 text-xs">
                      <div className="rounded-md bg-ap-chalk dark:bg-[#121413] border border-ap-frame/15 dark:border-white/10 p-3 flex items-center justify-between gap-2">
                        <div>
                          <div className="font-bold text-ap-ink dark:text-ap-chalk">Boys 1600m · Heat 1 · Alley 2</div>
                          <div className="text-ap-muted dark:text-ap-muted-dark">Seed 4:34.80 · Goal 4:30</div>
                        </div>
                        <span style={accentTextStyle} className="font-mono font-bold tabular-nums shrink-0">
                          4:15 PM
                        </span>
                      </div>
                      <div className="rounded-md bg-ap-chalk dark:bg-[#121413] border border-ap-frame/15 dark:border-white/10 p-3 flex items-center justify-between gap-2">
                        <div>
                          <div className="font-bold text-ap-ink dark:text-ap-chalk">Boys 4x400m Relay · Leg #3</div>
                          <div className="text-ap-muted dark:text-ap-muted-dark">Lane 4 · Varsity A Squad</div>
                        </div>
                        <span style={accentTextStyle} className="font-mono font-bold tabular-nums shrink-0">
                          5:50 PM
                        </span>
                      </div>
                      <div className="rounded-md bg-[#121413] text-[#F6F3EC] p-3 border border-white/10 space-y-2.5">
                        <div className="grid grid-cols-3 gap-2 font-mono text-center tabular-nums">
                          <div>
                            <div className="text-2xs text-[#A39E93]">800M PR</div>
                            <div className="text-sm font-bold">2:01.4</div>
                          </div>
                          <div>
                            <div className="text-2xs text-[#D8FF2A]">1600M PR</div>
                            <div className="text-sm font-bold text-[#D8FF2A]">4:34.8</div>
                          </div>
                          <div>
                            <div className="text-2xs text-[#A39E93]">3200M PR</div>
                            <div className="text-sm font-bold">9:58.2</div>
                          </div>
                        </div>
                        <div className="flex items-center justify-center">
                          <span className="px-2.5 py-1 rounded-full bg-[#D8FF2A]/15 border border-[#D8FF2A]/40 font-mono text-2xs font-bold text-[#D8FF2A]">
                            Milestone Unlocked · Varsity Sub-4:35
                          </span>
                        </div>
                      </div>
                    </div>
                  </>
                )}

                {schoolPane === 'bus' && (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <span style={accentTextStyle} className="font-mono text-2xs font-bold uppercase tracking-wider">
                        Travel &amp; Attendance RSVP
                      </span>
                      <span className="px-2 py-0.5 rounded font-mono text-2xs font-bold ap-status-prime">
                        GOING · BUS #1
                      </span>
                    </div>

                    <div className="flex-1 rounded-md bg-ap-chalk dark:bg-[#121413] border border-ap-frame/15 dark:border-white/10 p-3.5 flex flex-col justify-between gap-3 text-xs">
                      <div>
                        <div className="font-bold text-ap-ink dark:text-ap-chalk">
                          Westmont Track Stadium · Valley Classic
                        </div>
                        <div className="text-ap-muted dark:text-ap-muted-dark mt-0.5">
                          Clear 68°F · Bring uniform, spikes, and water jug
                        </div>
                      </div>
                      <div className="grid grid-cols-4 gap-1.5 font-mono text-2xs tabular-nums">
                        {[
                          ['1:15 PM', 'Dismiss'],
                          ['1:30 PM', 'Bus Out'],
                          ['2:15 PM', 'Warm-Up'],
                          ['6:40 PM', 'Return'],
                        ].map(([time, step]) => (
                          <div
                            key={step}
                            className="rounded bg-white dark:bg-[#1A1D1B] border border-ap-frame/15 dark:border-white/10 p-2 text-center"
                          >
                            <div className="font-bold text-ap-ink dark:text-ap-chalk">{time}</div>
                            <div className="text-ap-muted dark:text-ap-muted-dark">{step}</div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-xs font-bold text-center">
                      <div className="rounded-md bg-[#1E4D36] text-[#F6F3EC] py-2.5 px-2">Riding Bus</div>
                      <div className="rounded-md bg-ap-chalk dark:bg-[#121413] border border-ap-frame/20 dark:border-white/15 text-ap-ink dark:text-ap-chalk py-2.5 px-2">
                        With Parent
                      </div>
                      <div className="rounded-md bg-ap-chalk dark:bg-[#121413] border border-ap-frame/20 dark:border-white/15 text-ap-ink dark:text-ap-chalk py-2.5 px-2">
                        Can&apos;t Attend
                      </div>
                    </div>
                  </>
                )}

                {schoolPane === 'ad' && (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <span style={accentTextStyle} className="font-mono text-2xs font-bold uppercase tracking-wider">
                        For Athletic Directors · Regulatory Safety
                      </span>
                      <span className="px-2 py-0.5 rounded font-mono text-2xs font-bold ap-status-prime">
                        DISTRICT READY
                      </span>
                    </div>

                    <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                      {[
                        ['COPPA 13+ Hard Gate', 'Immutable minor DOB lock & under-13 signup block.'],
                        ['Mandatory Guardian CC', 'Server-enforced parent visibility on U18 DMs.'],
                        ['FERPA Photo Controls', 'Directory opt-out flags & zero ad trackers.'],
                        ['U18 Weight Shielding', 'Body weight hidden automatically for minors.'],
                      ].map(([title, copy]) => (
                        <div
                          key={title}
                          className="rounded-md bg-ap-chalk dark:bg-[#121413] border border-ap-frame/15 dark:border-white/10 p-2.5 flex flex-col justify-center space-y-0.5"
                        >
                          <div className="font-bold text-ap-ink dark:text-ap-chalk">{title}</div>
                          <div className="text-ap-muted dark:text-ap-muted-dark">{copy}</div>
                        </div>
                      ))}
                    </div>

                    <a
                      href="/for-athletic-directors"
                      className="min-h-[44px] rounded-md bg-[#121413] hover:bg-[#1E2220] text-[#F6F3EC] px-3 py-2 flex flex-wrap items-center justify-between gap-2 font-mono text-2xs transition-colors"
                    >
                      <span className="font-bold text-[#D8FF2A]">PROCUREMENT READY</span>
                      <span className="text-[#D4CFC5] underline underline-offset-2">
                        Schools &amp; ADs Overview &rarr;
                      </span>
                    </a>
                  </>
                )}
              </div>
            </section>

            {/* RIGHT HALF: FOR PARENTS & FANS */}
            <section
              id="for-parents-and-fans"
              aria-label="For Parents and Fans"
              className="scroll-mt-20 py-10 sm:py-14 lg:pl-8 xl:pl-10 flex flex-col gap-5"
            >
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="space-y-1">
                  <h2 className="font-display uppercase text-3xl sm:text-[34px] font-extrabold leading-[0.95] tracking-tight text-ap-ink dark:text-ap-chalk">
                    For Parents &amp; Fans
                  </h2>
                  <p className="text-sm text-ap-muted dark:text-ap-muted-dark max-w-[48ch]">
                    Follow every heat, time splits from the bleachers, and stay synced on bus calls. Free forever.
                  </p>
                </div>
              </div>

              {/* Canonical Parent & Fan Action Strip */}
              <div className="flex flex-wrap items-center gap-2 min-h-[44px] sm:min-h-[38px]">
                <a
                  href="/meet/valley-classic-2026"
                  data-testid="open-meet-companion-btn"
                  onClick={(e) => {
                    if (
                      onOpenMeetCompanion &&
                      !e.metaKey &&
                      !e.ctrlKey &&
                      !e.shiftKey &&
                      !e.altKey
                    ) {
                      e.preventDefault();
                      onOpenMeetCompanion('valley-classic-2026');
                    }
                  }}
                  style={ctaStyle}
                  className="min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-lg hover:opacity-90 font-bold text-xs sm:text-sm inline-flex items-center justify-center transition-opacity"
                >
                  Open Meet Companion
                </a>
                {onOpenFanView && (
                  <button
                    type="button"
                    data-testid="open-fan-stopwatch-btn"
                    onClick={onOpenFanView}
                    className="min-h-[44px] sm:min-h-[38px] px-3.5 py-2 rounded-lg border border-ap-frame/25 dark:border-white/25 bg-white dark:bg-[#1A1D1B] hover:bg-ap-chalk dark:hover:bg-[#222624] text-ap-ink dark:text-ap-chalk font-bold text-xs sm:text-sm inline-flex items-center justify-center cursor-pointer transition-colors"
                    title="Time multiple runners from the stands with no login required"
                  >
                    Fan Stopwatch
                  </button>
                )}
                <a
                  href="/meet/new"
                  data-testid="open-meet-companion-new-btn"
                  onClick={(e) => {
                    if (
                      onOpenMeetCompanion &&
                      !e.metaKey &&
                      !e.ctrlKey &&
                      !e.shiftKey &&
                      !e.altKey
                    ) {
                      e.preventDefault();
                      onOpenMeetCompanion('new');
                    }
                  }}
                  className="min-h-[44px] sm:min-h-[38px] px-2.5 py-2 text-xs sm:text-sm font-bold text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk hover:underline inline-flex items-center justify-center transition-colors"
                >
                  Paste Heat Sheet →
                </a>
              </div>

              {/* 3-Column Horizontal Detent Strip */}
              <div
                role="tablist"
                aria-label="Parents and fans features"
                className="grid grid-cols-1 sm:grid-cols-3 gap-px bg-ap-frame/20 dark:bg-white/15 border border-ap-frame/20 dark:border-white/15 rounded-md overflow-hidden"
              >
                {PARENT_ITEMS.map((item) => {
                  const active = parentPane === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setParentPane(item.id)}
                      className={`min-h-[52px] text-left px-3 py-2.5 transition-colors cursor-pointer ${
                        active
                          ? 'bg-ap-ink text-[#F6F3EC] dark:bg-[#222725] dark:text-[#F6F3EC] border-l-[3px] border-l-[#B83A24] dark:border-l-[#D8FF2A]'
                          : 'bg-white dark:bg-[#1A1D1B] hover:bg-ap-chalk dark:hover:bg-[#222624] text-ap-ink dark:text-ap-chalk'
                      }`}
                    >
                      <div className="text-xs font-extrabold leading-snug">{item.title}</div>
                      <div
                        className={`text-2xs mt-0.5 leading-snug ${
                          active
                            ? 'text-[#D4CFC5] dark:text-[#C5C2BA]'
                            : 'text-ap-muted dark:text-ap-muted-dark'
                        }`}
                      >
                        {item.shortDesc}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Parents & Fans Specimen Frame */}
              <div className="flex-1 rounded-lg border border-ap-frame/20 dark:border-white/15 bg-white dark:bg-[#1A1D1B] p-4 sm:p-5 flex flex-col gap-3">
                {parentPane === 'meet' && (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <span style={accentTextStyle} className="font-mono text-2xs font-bold uppercase tracking-wider">
                        Valley Classic Invitational · Live
                      </span>
                      <span className="px-2 py-0.5 rounded font-mono text-2xs font-bold ap-status-caution">
                        +10M DELAY
                      </span>
                    </div>

                    <div className="flex-1 flex flex-col justify-between gap-2.5 text-xs">
                      <div className="rounded-md bg-[#121413] text-[#F6F3EC] px-3.5 py-3 flex flex-wrap items-center justify-between gap-2">
                        <span className="px-2 py-0.5 rounded bg-[#D8FF2A] text-[#121413] font-mono text-2xs font-bold">
                          NOW ON TRACK
                        </span>
                        <span className="font-bold">Girls 1600m · Heat 1 (Maya Chen · Alley 1)</span>
                      </div>
                      <div className="rounded-md bg-ap-chalk dark:bg-[#121413] border border-ap-frame/15 dark:border-white/10 p-3 flex items-center justify-between gap-2">
                        <div>
                          <div className="font-bold text-ap-ink dark:text-ap-chalk">Boys 400m · Heat 2 · Lane 4</div>
                          <div className="text-ap-muted dark:text-ap-muted-dark">Est. start 4:25 PM · Bus return 6:40 PM</div>
                        </div>
                        <span className="px-2 py-0.5 rounded font-mono text-2xs font-bold ap-status-prime shrink-0">
                          RSVP GOING
                        </span>
                      </div>
                      <div className="rounded-md bg-ap-chalk dark:bg-[#121413] border border-ap-frame/15 dark:border-white/10 p-2.5 flex items-center justify-between gap-2">
                        <span className="font-semibold text-ap-ink dark:text-ap-chalk">
                          Field Live · High Jump Flight 1 (Bar at 6&apos; 02&quot;)
                        </span>
                        <span className="font-mono text-2xs font-bold text-ap-muted dark:text-ap-muted-dark">
                          ZERO LOGIN
                        </span>
                      </div>
                    </div>
                  </>
                )}

                {parentPane === 'fan' && (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <span style={accentTextStyle} className="font-mono text-2xs font-bold uppercase tracking-wider">
                        Standside Fan Stopwatch
                      </span>
                      <span className="px-2 py-0.5 rounded font-mono text-2xs font-bold ap-status-prime">
                        SHAREABLE SPLIT CARD
                      </span>
                    </div>

                    <div className="flex-1 rounded-md bg-[#121413] text-[#F6F3EC] p-4 border border-white/10 flex flex-col justify-between gap-3">
                      <div className="flex items-baseline justify-between gap-2">
                        <div>
                          <div className="font-mono text-2xs text-[#A39E93] uppercase">
                            Maya Chen · Girls 1600m
                          </div>
                          <span className="font-mono text-3xl font-bold tabular-nums text-[#D8FF2A]">
                            04:58.6
                          </span>
                        </div>
                        <div className="text-right font-mono text-2xs">
                          <div className="text-[#86EFAC] font-bold">NEW PR · -2.8s</div>
                          <div className="text-[#A39E93]">NEGATIVE SPLIT</div>
                        </div>
                      </div>
                      <div className="grid grid-cols-4 gap-2 text-center font-mono text-xs tabular-nums">
                        {[
                          ['400m', ':74.1', false],
                          ['800m', ':75.3', false],
                          ['1200m', ':76.0', false],
                          ['1600m', ':73.2', true],
                        ].map(([lap, split, highlight]) => (
                          <div
                            key={String(lap)}
                            className={`rounded p-2 ${
                              highlight ? 'bg-[#D8FF2A]/15 text-[#D8FF2A]' : 'bg-white/[0.06] text-[#F6F3EC]'
                            }`}
                          >
                            <div className="text-2xs opacity-80">{lap}</div>
                            <div className="font-bold">{split}</div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <p className="text-xs text-ap-muted dark:text-ap-muted-dark">
                      Export a crisp portrait split card to text family before official results even post.
                    </p>
                  </>
                )}

                {parentPane === 'chat' && (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <span style={accentTextStyle} className="font-mono text-2xs font-bold uppercase tracking-wider">
                        Family Hub · Parents Channel
                      </span>
                      <span className="px-2 py-0.5 rounded font-mono text-2xs font-bold ap-status-prime">
                        EMAIL OR GOOGLE
                      </span>
                    </div>

                    <div className="flex-1 flex flex-col justify-between gap-2.5 text-xs">
                      <div className="rounded-md bg-ap-chalk dark:bg-[#121413] border border-ap-frame/15 dark:border-white/10 p-3 space-y-1">
                        <div className="flex justify-between font-mono text-2xs font-bold">
                          <span style={accentTextStyle}>COACH MORALES · MEET LOGISTICS</span>
                          <span className="text-ap-muted dark:text-ap-muted-dark tabular-nums">1:40 PM</span>
                        </div>
                        <p className="text-ap-ink dark:text-ap-chalk">
                          South lot parking opens at 2:00 PM. Our team tent is set up near the 200m start.
                        </p>
                      </div>
                      <div className="rounded-md bg-ap-chalk dark:bg-[#121413] border border-ap-frame/15 dark:border-white/10 p-3 space-y-1">
                        <div className="flex justify-between font-mono text-2xs font-bold">
                          <span className="text-ap-ink dark:text-ap-chalk">LIVE .ICS CALENDAR SUBSCRIPTION</span>
                          <span className="text-[#1E4D36] dark:text-[#86EFAC]">AUTO-SYNCED</span>
                        </div>
                        <p className="text-ap-muted dark:text-ap-muted-dark">
                          Subscribe once to Apple or Google Calendar so every delay and bus change updates automatically.
                        </p>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
};
