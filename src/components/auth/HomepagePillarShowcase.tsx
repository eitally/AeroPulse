import React, { useState } from 'react';

export interface HomepagePillarShowcaseProps {
  onEnterSampleDemo?: (
    preferredRole?: 'ATHLETE' | 'COACH' | 'SCHOOL_ATHLETE' | 'INDEPENDENT_ATHLETE'
  ) => void;
  onOpenFanView?: () => void;
  onOpenMeetCompanion?: (slug?: string) => void;
}

type CoachPane = 'sw' | 'plan' | 'chat' | 'inj' | 'sync';
type SoloPane = 'pmc' | 'asr' | 'dur' | 'morph';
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
    title: 'Dual-Engine Cardio + Orthopedic Load',
    desc: 'Catches shin and tendon overload spikes even when HRV and cardio feel fresh.',
  },
  {
    id: 'asr',
    title: 'Speed Reserve, Heat & Oval GPS Fusion',
    desc: '400m to Marathon pacing adjusted for dewpoint and snapped back to exact lanes.',
  },
  {
    id: 'dur',
    title: 'Fatigue-Sliced Durability & Kalman Trends',
    desc: 'Measure power and pace retention after 1,500 kJ with automatic outlier quarantine.',
  },
  {
    id: 'morph',
    title: 'Automatic Morning Workout Morph',
    desc: 'Adapts your daily session and syncs with Strava, Garmin, Wahoo, Polar, and COROS.',
  },
];

const SCHOOL_ITEMS: ReadonlyArray<{ id: SchoolPane; title: string; desc: string }> = [
  {
    id: 'wo',
    title: "Today's Workout Plan & Quick Check-In",
    desc: "See your pod's exact intervals or park run and tap to log RPE, sleep, or soreness.",
  },
  {
    id: 'meet',
    title: 'Meet Details, Heats & PR History',
    desc: 'Know your events, heat, lane, and seed times alongside verified career PRs.',
  },
  {
    id: 'bus',
    title: 'Bus Times & 1-Tap Meet RSVP',
    desc: 'Check dismissal times, bus departures, and confirm attendance in one tap.',
  },
  {
    id: 'ad',
    title: 'Built for Athletic Directors & District Safety',
    desc: 'COPPA 13+ hard gate, FERPA photo opt-out flags, U18 weight shielding, and mandatory guardian CC.',
  },
];

const PARENT_ITEMS: ReadonlyArray<{ id: ParentPane; title: string; desc: string }> = [
  {
    id: 'meet',
    title: 'Live Meet Tracking & Logistics',
    desc: 'Heat sheets, lanes, rolling weather delays, and 1-tap bus RSVPs.',
  },
  {
    id: 'fan',
    title: 'Standside Fan Stopwatch & Split Cards',
    desc: 'No-login multi-runner timing and shareable split cards from the bleachers.',
  },
  {
    id: 'chat',
    title: 'Family Hub & Parent/Guardian CC Chat',
    desc: 'Coach weather alerts, schedule updates, and live calendar subscriptions.',
  },
];

export const HomepagePillarShowcase: React.FC<HomepagePillarShowcaseProps> = ({
  onEnterSampleDemo,
  onOpenFanView,
  onOpenMeetCompanion,
}) => {
  const [coachPane, setCoachPane] = useState<CoachPane>('sw');
  const [soloPane, setSoloPane] = useState<SoloPane>('pmc');
  const [schoolPane, setSchoolPane] = useState<SchoolPane>('wo');
  const [parentPane, setParentPane] = useState<ParentPane>('meet');

  return (
    <div data-testid="splash-benefits-matrix" className="space-y-5 sm:space-y-6">
      {/* 1. FOR COACHES (Mondo Clay World · 5 Interactive Visual Panes) */}
      <section
        id="for-coaches"
        data-testid="splash-sample-card"
        aria-label="For Coaches"
        className="rounded-2xl border border-[#B83A24]/25 dark:border-[#B83A24]/40 border-t-4 border-t-[#B83A24] bg-white/95 dark:bg-ap-carbon/95 p-5 sm:p-7 shadow-sm space-y-5"
      >
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-1">
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-ap-ink dark:text-ap-chalk">
              For Coaches
            </h2>
            <p className="text-sm sm:text-base text-ap-muted dark:text-ap-muted-dark max-w-[56ch]">
              Run full team practices and Saturday invitationals without clipboards or spreadsheets.
            </p>
          </div>
          {onEnterSampleDemo && (
            <button
              type="button"
              onClick={() => onEnterSampleDemo('COACH')}
              className="min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-lg bg-[#B83A24] hover:bg-[#9E2E1A] text-[#F6F3EC] font-bold text-xs sm:text-sm cursor-pointer transition-colors"
            >
              Explore Coach Sample
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <div role="tablist" aria-label="Coach features" className="lg:col-span-5 flex flex-col gap-1.5">
            {COACH_ITEMS.map((item) => {
              const active = coachPane === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setCoachPane(item.id)}
                  className={`w-full min-h-[44px] text-left rounded-xl px-3.5 py-2.5 border-l-[3px] transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#F5E7E3] dark:bg-[#B83A24]/22 border-l-[#B83A24] text-ap-ink dark:text-ap-chalk'
                      : 'border-l-transparent hover:bg-ap-chalk dark:hover:bg-white/[0.04] text-ap-ink/90 dark:text-ap-chalk/85'
                  }`}
                >
                  <div className="text-sm font-extrabold leading-snug">{item.title}</div>
                  <div className="text-xs text-ap-muted dark:text-ap-muted-dark mt-0.5 leading-snug">
                    {item.desc}
                  </div>
                </button>
              );
            })}
          </div>

          <div
            data-testid="hero-static-product-preview"
            className="lg:col-span-7 rounded-xl border border-ap-frame/20 dark:border-white/15 bg-ap-chalk dark:bg-[#141715] p-4 sm:p-5 flex flex-col justify-between gap-3.5 min-h-[260px]"
          >
            {coachPane === 'sw' && (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-2xs font-bold uppercase tracking-wider text-[#B83A24] dark:text-[#FCA5A5]">
                    Trackside Stopwatch &amp; Field Sheet
                  </span>
                  <span className="px-2 py-0.5 rounded-md font-mono text-2xs font-bold ap-status-prime">
                    OFFLINE READY
                  </span>
                </div>
                <div className="rounded-xl bg-[#121413] text-[#F6F3EC] p-4 space-y-3 border border-white/10">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-mono text-3xl sm:text-4xl font-bold tabular-nums tracking-tight">
                      01:08.42
                    </span>
                    <span className="font-mono text-2xs uppercase tracking-wider text-[#D8FF2A]">
                      400m · Rep 4
                    </span>
                  </div>
                  <div className="divide-y divide-white/10 text-xs font-mono tabular-nums">
                    <div className="py-1.5 flex items-center justify-between gap-2">
                      <span className="font-sans font-semibold">Pod A · Varsity</span>
                      <span className="text-[#D8FF2A] font-bold">01:05.33</span>
                      <span className="text-[#A39E93]">01:03.37</span>
                    </div>
                    <div className="py-1.5 flex items-center justify-between gap-2">
                      <span className="font-sans font-semibold">Pod B · JV</span>
                      <span>01:06.75</span>
                      <span className="text-[#A39E93]">01:06.58</span>
                    </div>
                    <div className="py-1.5 flex items-center justify-between gap-2">
                      <span className="font-sans font-semibold">High Jump · Flight 1</span>
                      <span className="text-[#D8FF2A] font-bold">6&apos; 04.0&quot; PR</span>
                      <span className="text-[#A39E93]">O XO</span>
                    </div>
                  </div>
                </div>
                <p className="text-xs text-ap-muted dark:text-ap-muted-dark">
                  Splits and field marks save directly to each athlete&apos;s record and sync automatically when signal returns.
                </p>
              </>
            )}

            {coachPane === 'plan' && (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-2xs font-bold uppercase tracking-wider text-[#B83A24] dark:text-[#FCA5A5]">
                    Workout Builder · Auto-Scaled Pods
                  </span>
                  <span className="px-2 py-0.5 rounded-md font-mono text-2xs font-bold ap-status-prime">
                    3 PODS READY
                  </span>
                </div>
                <div className="rounded-lg bg-white dark:bg-ap-carbon border border-ap-frame/15 dark:border-white/10 px-3.5 py-2.5 font-mono text-xs font-bold text-ap-ink dark:text-ap-chalk">
                  2mi WU, 5x1000m @ CV (90s jog), 4x200m, 1mi CD
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  {[
                    { pod: 'Pod A · Varsity', split: '3:04', sub: 'per 1000m' },
                    { pod: 'Pod B · JV', split: '3:22', sub: 'per 1000m' },
                    { pod: 'Pod C · Frosh', split: '3:45', sub: 'per 1000m' },
                  ].map((p) => (
                    <div
                      key={p.pod}
                      className="rounded-lg bg-white dark:bg-ap-carbon border border-ap-frame/15 dark:border-white/10 p-3"
                    >
                      <div className="font-mono text-[10px] font-bold uppercase text-[#B83A24] dark:text-[#D8FF2A]">
                        {p.pod}
                      </div>
                      <div className="font-mono text-xl font-bold tabular-nums text-ap-ink dark:text-ap-chalk mt-1">
                        {p.split}
                      </div>
                      <div className="text-2xs text-ap-muted dark:text-ap-muted-dark">{p.sub}</div>
                    </div>
                  ))}
                </div>
                <p className="text-xs text-ap-muted dark:text-ap-muted-dark">
                  Supports off-track park runs with custom venues alongside interval workouts.
                </p>
              </>
            )}

            {coachPane === 'chat' && (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-2xs font-bold uppercase tracking-wider text-[#B83A24] dark:text-[#FCA5A5]">
                    Team Messaging
                  </span>
                  <span className="px-2 py-0.5 rounded-md font-mono text-2xs font-bold ap-status-prime">
                    PARENT/GUARDIAN CC
                  </span>
                </div>
                <div className="space-y-2.5 text-xs">
                  <div className="rounded-lg bg-white dark:bg-ap-carbon border border-ap-frame/15 dark:border-white/10 p-3 space-y-1">
                    <div className="flex justify-between font-mono text-[10px] font-bold">
                      <span className="text-[#B83A24] dark:text-[#D8FF2A]">WHOLE TEAM · WEATHER ALERT</span>
                      <span className="text-ap-muted dark:text-ap-muted-dark">2:10 PM</span>
                    </div>
                    <p className="text-ap-ink dark:text-ap-chalk">
                      Lightning hold cleared. Bus departs North Gate at 2:45 PM sharp. Bring spikes and rain shell.
                    </p>
                  </div>
                  <div className="rounded-lg bg-white dark:bg-ap-carbon border border-ap-frame/15 dark:border-white/10 p-3 space-y-1">
                    <div className="flex justify-between font-mono text-[10px] font-bold">
                      <span className="text-ap-ink dark:text-ap-chalk">DIRECT · MAYA CHEN (GUARDIAN CC INCLUDED)</span>
                      <span className="text-ap-muted dark:text-ap-muted-dark">3:05 PM</span>
                    </div>
                    <p className="text-ap-ink dark:text-ap-chalk">
                      Saw your shin soreness note. Switch to a 30m easy spin today and check in with ATC tomorrow.
                    </p>
                  </div>
                </div>
                <p className="text-xs text-ap-muted dark:text-ap-muted-dark">
                  Separate channels for Whole Team, Parents Only, Event Groups, and Coaching Staff.
                </p>
              </>
            )}

            {coachPane === 'inj' && (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-2xs font-bold uppercase tracking-wider text-[#B83A24] dark:text-[#FCA5A5]">
                    Athletic Trainer &amp; RTP Hub
                  </span>
                  <span className="px-2 py-0.5 rounded-md font-mono text-2xs font-bold ap-status-strained">
                    2 MODIFICATIONS
                  </span>
                </div>
                <div className="space-y-2 text-xs">
                  <div className="rounded-lg bg-white dark:bg-ap-carbon border border-ap-frame/15 dark:border-white/10 p-3 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-ap-ink dark:text-ap-chalk">Maya Chen</div>
                      <div className="text-ap-muted dark:text-ap-muted-dark">Right Medial Shin · No spikes; grass tempo or bike</div>
                    </div>
                    <span className="px-2 py-0.5 rounded-md font-mono text-2xs font-bold ap-status-caution shrink-0">
                      MODIFIED
                    </span>
                  </div>
                  <div className="rounded-lg bg-white dark:bg-ap-carbon border border-ap-frame/15 dark:border-white/10 p-3 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-ap-ink dark:text-ap-chalk">Devon Carter</div>
                      <div className="text-ap-muted dark:text-ap-muted-dark">Left Hamstring · ATC review before Friday relay</div>
                    </div>
                    <span className="px-2 py-0.5 rounded-md font-mono text-2xs font-bold ap-status-strained shrink-0">
                      OUT · STAGE 2
                    </span>
                  </div>
                  <div className="rounded-lg bg-white dark:bg-ap-carbon border border-ap-frame/15 dark:border-white/10 p-3 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-ap-ink dark:text-ap-chalk">Lucas Alvarez</div>
                      <div className="text-ap-muted dark:text-ap-muted-dark">Full clearance · RPE 6/10 · 8h sleep logged</div>
                    </div>
                    <span className="px-2 py-0.5 rounded-md font-mono text-2xs font-bold ap-status-prime shrink-0">
                      CLEARED
                    </span>
                  </div>
                </div>
                <p className="text-xs text-ap-muted dark:text-ap-muted-dark">
                  Injured athletes are flagged automatically inside meet entries so nobody is entered by mistake.
                </p>
              </>
            )}

            {coachPane === 'sync' && (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-2xs font-bold uppercase tracking-wider text-[#B83A24] dark:text-[#FCA5A5]">
                    3P Meet &amp; Results Integrations
                  </span>
                  <span className="px-2 py-0.5 rounded-md font-mono text-2xs font-bold ap-status-prime">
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
                      className="rounded-lg bg-white dark:bg-ap-carbon border border-ap-frame/15 dark:border-white/10 p-3 space-y-0.5"
                    >
                      <div className="font-bold text-ap-ink dark:text-ap-chalk">{title}</div>
                      <div className="text-ap-muted dark:text-ap-muted-dark">{copy}</div>
                    </div>
                  ))}
                </div>
                <p className="text-xs text-ap-muted dark:text-ap-muted-dark">
                  Works cleanly alongside your league&apos;s timing company and existing meet management software.
                </p>
              </>
            )}
          </div>
        </div>
      </section>

      {/* 2. FOR INDIVIDUAL ATHLETES (Track Asphalt World · Always Dark Identity · 4 Interactive Panes) */}
      <section
        id="for-individual-athletes"
        aria-label="For Individual Athletes"
        className="rounded-2xl border border-[#D8FF2A]/30 border-t-4 border-t-[#D8FF2A] bg-[#121413] dark:bg-[#0B0D0C] text-[#F6F3EC] p-5 sm:p-7 shadow-md space-y-5"
      >
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-1">
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#F6F3EC]">
              For Individual Athletes
            </h2>
            <p className="text-sm sm:text-base text-[#D4CFC5] max-w-[58ch]">
              Cardio fitness, orthopedic bone and tendon impact, durability, and race physics in one fast cockpit. Always free, zero ads.
            </p>
          </div>
          {onEnterSampleDemo && (
            <button
              type="button"
              onClick={() => onEnterSampleDemo('INDEPENDENT_ATHLETE')}
              className="min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-lg bg-[#D8FF2A] hover:brightness-95 text-[#121413] font-extrabold text-xs sm:text-sm cursor-pointer transition-all"
            >
              Independent Athlete Sample
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <div role="tablist" aria-label="Individual athlete analytics features" className="lg:col-span-5 flex flex-col gap-1.5">
            {SOLO_ITEMS.map((item) => {
              const active = soloPane === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSoloPane(item.id)}
                  className={`w-full min-h-[44px] text-left rounded-xl px-3.5 py-2.5 border-l-[3px] transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#D8FF2A]/12 border-l-[#D8FF2A] text-[#F6F3EC]'
                      : 'border-l-transparent hover:bg-white/[0.05] text-[#E6E1D7]'
                  }`}
                >
                  <div className="text-sm font-extrabold leading-snug">{item.title}</div>
                  <div className="text-xs text-[#A8A398] mt-0.5 leading-snug">{item.desc}</div>
                </button>
              );
            })}
          </div>

          <div className="lg:col-span-7 rounded-xl border border-white/15 bg-[#181B19] p-4 sm:p-5 flex flex-col justify-between gap-3.5 min-h-[260px]">
            {soloPane === 'pmc' && (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-2xs font-bold uppercase tracking-wider text-[#D8FF2A]">
                    Dual-Engine PMC + Bone Impact Guardrail
                  </span>
                  <span className="px-2 py-0.5 rounded-md font-mono text-2xs font-bold bg-[#B83A24]/30 text-[#FCA5A5]">
                    1.92x IMPACT SPIKE
                  </span>
                </div>
                <svg viewBox="0 0 560 148" fill="none" className="w-full h-auto" aria-hidden="true">
                  <g stroke="rgba(246,243,236,0.1)">
                    <line x1="0" y1="30" x2="560" y2="30" />
                    <line x1="0" y1="74" x2="560" y2="74" />
                    <line x1="0" y1="118" x2="560" y2="118" />
                  </g>
                  <rect x="370" y="12" width="186" height="42" fill="#B83A24" fillOpacity="0.22" rx="4" />
                  <text x="380" y="28" fill="#FCA5A5" fontFamily="monospace" fontSize="9" fontWeight="700">
                    ORTHOPEDIC GUARDRAIL (&gt;1.6x)
                  </text>
                  <path d="M 10 116 C 110 108, 220 96, 340 86 C 430 80, 490 74, 548 68" stroke="#34D399" strokeWidth="2.5" />
                  <path d="M 10 90 C 130 86, 250 92, 360 82 C 440 74, 500 74, 548 76" stroke="#D8FF2A" strokeWidth="1.8" strokeDasharray="4 3" />
                  <path d="M 10 124 C 120 120, 240 112, 330 102 C 390 90, 430 44, 480 32 C 510 24, 530 36, 548 32" stroke="#F07A65" strokeWidth="3" />
                  <circle cx="480" cy="32" r="5" fill="#B83A24" stroke="#F6F3EC" strokeWidth="2" />
                </svg>
                <div className="grid grid-cols-3 gap-2 font-mono">
                  <div className="rounded-lg bg-white/[0.04] border border-white/10 p-2.5">
                    <div className="text-[10px] text-[#A8A398]">CARDIO CTL / TSB</div>
                    <div className="text-sm sm:text-base font-bold text-[#34D399] tabular-nums">64 · +4</div>
                  </div>
                  <div className="rounded-lg bg-white/[0.04] border border-white/10 p-2.5">
                    <div className="text-[10px] text-[#A8A398]">7D IMPACT</div>
                    <div className="text-sm sm:text-base font-bold text-[#FCA5A5] tabular-nums">1.92x</div>
                  </div>
                  <div className="rounded-lg bg-white/[0.04] border border-white/10 p-2.5">
                    <div className="text-[10px] text-[#A8A398]">SHOE WEAR</div>
                    <div className="text-sm sm:text-base font-bold text-[#D8FF2A] tabular-nums">304 / 450 mi</div>
                  </div>
                </div>
              </>
            )}

            {soloPane === 'asr' && (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-2xs font-bold uppercase tracking-wider text-[#D8FF2A]">
                    Speed Reserve &amp; Hadley Heat Physics
                  </span>
                  <span className="px-2 py-0.5 rounded-md font-mono text-2xs font-bold bg-[#34D399]/15 text-[#34D399]">
                    VDOT 63.4
                  </span>
                </div>
                <div className="space-y-2 text-xs">
                  <div className="rounded-lg bg-white/[0.04] border border-white/10 p-3 flex items-center justify-between">
                    <span>Critical Velocity (CV)</span>
                    <span className="font-mono font-bold text-[#D8FF2A] tabular-nums">5:18/mi (5:26 heat-adj)</span>
                  </div>
                  <div className="rounded-lg bg-white/[0.04] border border-white/10 p-3 flex items-center justify-between">
                    <span>Threshold (LT2)</span>
                    <span className="font-mono font-bold tabular-nums">5:31/mi (5:39 heat-adj)</span>
                  </div>
                  <div className="rounded-lg bg-white/[0.04] border border-white/10 p-3 flex items-center justify-between">
                    <span>400m Top Speed (ASR Ceiling)</span>
                    <span className="font-mono font-bold text-[#FCA5A5] tabular-nums">:52.4 · 1.54x Reserve</span>
                  </div>
                </div>
                <p className="text-xs text-[#A8A398]">
                  Includes 400m oval GPS fusion to snap noisy watch tracks back to exact track lanes.
                </p>
              </>
            )}

            {soloPane === 'dur' && (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-2xs font-bold uppercase tracking-wider text-[#D8FF2A]">
                    Fatigue-Sliced Durability
                  </span>
                  <span className="px-2 py-0.5 rounded-md font-mono text-2xs font-bold bg-[#34D399]/15 text-[#34D399]">
                    97.6% RETENTION
                  </span>
                </div>
                <svg viewBox="0 0 560 124" fill="none" className="w-full h-auto" aria-hidden="true">
                  <path d="M 16 22 C 130 28, 280 54, 540 82" stroke="#F6F3EC" strokeWidth="2.5" />
                  <path d="M 16 32 C 130 40, 280 64, 540 92" stroke="#D8FF2A" strokeWidth="2.5" strokeDasharray="5 3" />
                  <text x="16" y="14" fill="#F6F3EC" fontFamily="monospace" fontSize="10">FRESH MMP CURVE</text>
                  <text x="300" y="112" fill="#D8FF2A" fontFamily="monospace" fontSize="10">AFTER 1,500 kJ / 60 MIN (-2.4% DRIFT)</text>
                </svg>
                <div className="rounded-lg bg-white/[0.04] border border-white/10 p-3 flex items-center justify-between text-xs">
                  <span>Fresh vs Fatigued 20m Power</span>
                  <span className="font-mono font-bold text-[#D8FF2A] tabular-nums">312 W vs 304 W (2.4% decoupling)</span>
                </div>
              </>
            )}

            {soloPane === 'morph' && (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-2xs font-bold uppercase tracking-wider text-[#D8FF2A]">
                    Automatic Morning Readiness Morph
                  </span>
                  <span className="px-2 py-0.5 rounded-md font-mono text-2xs font-bold bg-[#34D399]/15 text-[#34D399]">
                    READY 91/100
                  </span>
                </div>
                <div className="space-y-2.5 text-xs">
                  <div className="rounded-lg bg-white/[0.04] border border-white/10 p-3 space-y-1">
                    <div className="font-mono text-[10px] text-[#A8A398]">PLANNED SESSION</div>
                    <div className="font-bold text-sm">6 x 1000m @ CV (90s jog) on Track</div>
                  </div>
                  <div className="rounded-lg bg-[#D8FF2A]/10 border border-[#D8FF2A]/35 p-3 space-y-1">
                    <div className="font-mono text-[10px] font-bold text-[#D8FF2A]">ADAPTED FOR IMPACT GUARDRAIL</div>
                    <div className="font-bold text-sm">4 x 1000m on Grass + 20m Easy Spin</div>
                    <div className="text-[#D4CFC5]">Hits 94% aerobic stimulus while cutting peak tibial impact by 38%.</div>
                  </div>
                </div>
                <p className="text-xs text-[#A8A398]">
                  Push structured workouts directly to Strava, Garmin, Wahoo, Polar, or COROS.
                </p>
              </>
            )}
          </div>
        </div>
      </section>

      {/* 3. FOR SCHOOL & TEAM ATHLETES (Mondo Clay World · 4 Interactive Panes incl. AD Safety) */}
      <section
        id="for-school-athletes"
        aria-label="For School and Team Athletes"
        className="rounded-2xl border border-[#B83A24]/25 dark:border-[#B83A24]/40 border-t-4 border-t-[#B83A24] bg-white/95 dark:bg-ap-carbon/95 p-5 sm:p-7 shadow-sm space-y-5"
      >
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-1">
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-ap-ink dark:text-ap-chalk">
              For School &amp; Team Athletes
            </h2>
            <p className="text-sm sm:text-base text-ap-muted dark:text-ap-muted-dark max-w-[58ch]">
              Everything you need for practice and meet day in one simple view, with no GPS watch required.
            </p>
          </div>
          {onEnterSampleDemo && (
            <button
              type="button"
              onClick={() => onEnterSampleDemo('SCHOOL_ATHLETE')}
              className="min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-lg bg-[#B83A24] hover:bg-[#9E2E1A] text-[#F6F3EC] font-bold text-xs sm:text-sm cursor-pointer transition-colors"
            >
              School Athlete Sample
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <div role="tablist" aria-label="School athlete features" className="lg:col-span-5 flex flex-col gap-1.5">
            {SCHOOL_ITEMS.map((item) => {
              const active = schoolPane === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSchoolPane(item.id)}
                  className={`w-full min-h-[44px] text-left rounded-xl px-3.5 py-2.5 border-l-[3px] transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#F5E7E3] dark:bg-[#B83A24]/22 border-l-[#B83A24] text-ap-ink dark:text-ap-chalk'
                      : 'border-l-transparent hover:bg-ap-chalk dark:hover:bg-white/[0.04] text-ap-ink/90 dark:text-ap-chalk/85'
                  }`}
                >
                  <div className="text-sm font-extrabold leading-snug">{item.title}</div>
                  <div className="text-xs text-ap-muted dark:text-ap-muted-dark mt-0.5 leading-snug">
                    {item.desc}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="lg:col-span-7 rounded-xl border border-ap-frame/20 dark:border-white/15 bg-ap-chalk dark:bg-[#141715] p-4 sm:p-5 flex flex-col justify-between gap-3.5 min-h-[250px]">
            {schoolPane === 'wo' && (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-2xs font-bold uppercase tracking-wider text-[#B83A24] dark:text-[#FCA5A5]">
                    Today&apos;s Workout · No Watch Needed
                  </span>
                  <span className="px-2 py-0.5 rounded-md font-mono text-2xs font-bold ap-status-prime">
                    POD A · DISTANCE
                  </span>
                </div>
                <div className="rounded-lg bg-white dark:bg-ap-carbon border border-ap-frame/15 dark:border-white/10 p-3.5 space-y-1">
                  <div className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk">
                    Bramhall Park Threshold Progression
                  </div>
                  <p className="text-xs text-ap-muted dark:text-ap-muted-dark">
                    2mi warm-up, dynamic stretches, 3mi threshold (6:05/mi), 1mi cooldown.
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2.5 text-xs font-bold text-center">
                  <div className="rounded-lg bg-[#B83A24] text-[#F6F3EC] py-2.5 px-3">
                    I Did Today&apos;s Workout
                  </div>
                  <div className="rounded-lg bg-white dark:bg-ap-carbon border border-ap-frame/20 dark:border-white/15 text-ap-ink dark:text-ap-chalk py-2.5 px-3">
                    Log Sleep / Soreness
                  </div>
                </div>
                <p className="text-xs text-ap-muted dark:text-ap-muted-dark">
                  RPE sliders stay hidden until you tap to record your session.
                </p>
              </>
            )}

            {schoolPane === 'meet' && (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-2xs font-bold uppercase tracking-wider text-[#B83A24] dark:text-[#FCA5A5]">
                    Saturday Meet · Valley Classic
                  </span>
                  <span className="px-2 py-0.5 rounded-md font-mono text-2xs font-bold ap-status-prime">
                    2 EVENTS ASSIGNED
                  </span>
                </div>
                <div className="space-y-2 text-xs">
                  <div className="rounded-lg bg-white dark:bg-ap-carbon border border-ap-frame/15 dark:border-white/10 p-3 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-ap-ink dark:text-ap-chalk">Boys 1600m · Heat 1 · Alley 2</div>
                      <div className="text-ap-muted dark:text-ap-muted-dark">Seed 4:34.80 · Season PR 4:34.80</div>
                    </div>
                    <span className="font-mono font-bold text-[#B83A24] dark:text-[#D8FF2A] tabular-nums">4:15 PM</span>
                  </div>
                  <div className="rounded-lg bg-white dark:bg-ap-carbon border border-ap-frame/15 dark:border-white/10 p-3 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-ap-ink dark:text-ap-chalk">Boys 4x400m Relay · Leg #3</div>
                      <div className="text-ap-muted dark:text-ap-muted-dark">Lane 4 · Varsity A Squad</div>
                    </div>
                    <span className="font-mono font-bold text-[#B83A24] dark:text-[#D8FF2A] tabular-nums">5:50 PM</span>
                  </div>
                </div>
                <p className="text-xs text-ap-muted dark:text-ap-muted-dark">
                  Official FAT marks and hand-timed coach splits automatically build a verified career record.
                </p>
              </>
            )}

            {schoolPane === 'bus' && (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-2xs font-bold uppercase tracking-wider text-[#B83A24] dark:text-[#FCA5A5]">
                    Travel &amp; Attendance RSVP
                  </span>
                  <span className="px-2 py-0.5 rounded-md font-mono text-2xs font-bold ap-status-prime">
                    GOING · BUS
                  </span>
                </div>
                <div className="rounded-lg bg-white dark:bg-ap-carbon border border-ap-frame/15 dark:border-white/10 p-3.5 text-xs space-y-1">
                  <div className="font-bold text-ap-ink dark:text-ap-chalk">
                    Class Dismissal 1:15 PM · Bus Leaves North Gate 1:30 PM
                  </div>
                  <div className="text-ap-muted dark:text-ap-muted-dark">
                    Westmont Track Stadium · Estimated Return 6:40 PM
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2 text-xs font-bold text-center">
                  <div className="rounded-lg bg-[#1E4D36] text-[#F6F3EC] py-2 px-2">Riding Bus</div>
                  <div className="rounded-lg bg-white dark:bg-ap-carbon border border-ap-frame/20 dark:border-white/15 text-ap-ink dark:text-ap-chalk py-2 px-2">
                    With Parent
                  </div>
                  <div className="rounded-lg bg-white dark:bg-ap-carbon border border-ap-frame/20 dark:border-white/15 text-ap-ink dark:text-ap-chalk py-2 px-2">
                    Can&apos;t Attend
                  </div>
                </div>
                <p className="text-xs text-ap-muted dark:text-ap-muted-dark">
                  Coaches see updated bus headcounts and relay alternates immediately.
                </p>
              </>
            )}

            {schoolPane === 'ad' && (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-2xs font-bold uppercase tracking-wider text-[#B83A24] dark:text-[#FCA5A5]">
                    For Athletic Directors · Regulatory Safety
                  </span>
                  <span className="px-2 py-0.5 rounded-md font-mono text-2xs font-bold ap-status-prime">
                    DISTRICT READY
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  {[
                    ['COPPA 13+ Hard Gate', 'Immutable minor DOB lock and strict under-13 block on signup.'],
                    ['Mandatory Guardian CC', 'Server-enforced parent visibility on all minor direct messages.'],
                    ['FERPA Photo Controls', 'Directory opt-out warnings and zero third-party ad trackers.'],
                    ['U18 Weight Shielding', 'Body weight metrics hidden automatically for all minor athletes.'],
                  ].map(([title, copy]) => (
                    <div
                      key={title}
                      className="rounded-lg bg-white dark:bg-ap-carbon border border-ap-frame/15 dark:border-white/10 p-3 space-y-0.5"
                    >
                      <div className="font-bold text-ap-ink dark:text-ap-chalk">{title}</div>
                      <div className="text-ap-muted dark:text-ap-muted-dark">{copy}</div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </section>

      {/* 4. FOR PARENTS & FANS (Mondo Clay World · Own Top-Level Panel · Single Canonical Fan/Meet Actions) */}
      <section
        id="for-parents-and-fans"
        aria-label="For Parents and Fans"
        className="rounded-2xl border border-[#B83A24]/25 dark:border-[#B83A24]/40 border-t-4 border-t-[#B83A24] bg-white/95 dark:bg-ap-carbon/95 p-5 sm:p-7 shadow-sm space-y-5"
      >
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-1">
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-ap-ink dark:text-ap-chalk">
              For Parents &amp; Fans
            </h2>
            <p className="text-sm sm:text-base text-ap-muted dark:text-ap-muted-dark max-w-[58ch]">
              Follow every heat, time splits from the bleachers, and stay synced on bus calls and coach alerts. Free forever.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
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
              className="min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-lg bg-[#B83A24] hover:bg-[#9E2E1A] text-[#F6F3EC] font-bold text-xs sm:text-sm inline-flex items-center justify-center transition-colors"
            >
              Open Meet Companion
            </a>
            {onOpenFanView && (
              <button
                type="button"
                data-testid="open-fan-stopwatch-btn"
                onClick={onOpenFanView}
                className="min-h-[44px] sm:min-h-[40px] px-3.5 py-2 rounded-lg border border-ap-frame/25 dark:border-white/25 bg-ap-chalk dark:bg-ap-obsidian hover:bg-ap-inset dark:hover:bg-ap-turf text-ap-ink dark:text-ap-chalk font-bold text-xs sm:text-sm inline-flex items-center justify-center cursor-pointer transition-colors"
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
              className="min-h-[44px] sm:min-h-[40px] px-3.5 py-2 rounded-lg border border-ap-frame/25 dark:border-white/25 bg-ap-chalk dark:bg-ap-obsidian hover:bg-ap-inset dark:hover:bg-ap-turf text-ap-ink dark:text-ap-chalk font-bold text-xs sm:text-sm inline-flex items-center justify-center transition-colors"
            >
              Paste Heat Sheet
            </a>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <div role="tablist" aria-label="Parents and fans features" className="lg:col-span-5 flex flex-col gap-1.5">
            {PARENT_ITEMS.map((item) => {
              const active = parentPane === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setParentPane(item.id)}
                  className={`w-full min-h-[44px] text-left rounded-xl px-3.5 py-2.5 border-l-[3px] transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#F5E7E3] dark:bg-[#B83A24]/22 border-l-[#B83A24] text-ap-ink dark:text-ap-chalk'
                      : 'border-l-transparent hover:bg-ap-chalk dark:hover:bg-white/[0.04] text-ap-ink/90 dark:text-ap-chalk/85'
                  }`}
                >
                  <div className="text-sm font-extrabold leading-snug">{item.title}</div>
                  <div className="text-xs text-ap-muted dark:text-ap-muted-dark mt-0.5 leading-snug">
                    {item.desc}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="lg:col-span-7 rounded-xl border border-ap-frame/20 dark:border-white/15 bg-ap-chalk dark:bg-[#141715] p-4 sm:p-5 flex flex-col justify-between gap-3.5 min-h-[240px]">
            {parentPane === 'meet' && (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-2xs font-bold uppercase tracking-wider text-[#B83A24] dark:text-[#FCA5A5]">
                    Valley Classic Invitational · Live
                  </span>
                  <span className="px-2 py-0.5 rounded-md font-mono text-2xs font-bold ap-status-caution">
                    +10M DELAY
                  </span>
                </div>
                <div className="rounded-lg bg-[#121413] text-[#F6F3EC] px-3.5 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="px-2 py-0.5 rounded bg-[#D8FF2A] text-[#121413] font-mono text-[10px] font-bold">
                    NOW ON TRACK
                  </span>
                  <span className="font-bold">Girls 1600m · Heat 1 (Maya Chen · Alley 1)</span>
                </div>
                <div className="rounded-lg bg-white dark:bg-ap-carbon border border-ap-frame/15 dark:border-white/10 p-3 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-bold text-ap-ink dark:text-ap-chalk">Boys 400m · Heat 2 · Lane 4</div>
                    <div className="text-ap-muted dark:text-ap-muted-dark">Est. start 4:25 PM · Bus return 6:40 PM</div>
                  </div>
                  <span className="px-2 py-0.5 rounded-md font-mono text-2xs font-bold ap-status-prime shrink-0">
                    RSVP GOING
                  </span>
                </div>
                <p className="text-xs text-ap-muted dark:text-ap-muted-dark">
                  Works for both home and visiting schools with zero login required on meet day.
                </p>
              </>
            )}

            {parentPane === 'fan' && (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-2xs font-bold uppercase tracking-wider text-[#B83A24] dark:text-[#FCA5A5]">
                    Standside Fan Stopwatch
                  </span>
                  <span className="px-2 py-0.5 rounded-md font-mono text-2xs font-bold ap-status-prime">
                    SHAREABLE SPLIT CARD
                  </span>
                </div>
                <div className="rounded-xl bg-[#121413] text-[#F6F3EC] p-4 space-y-3 border border-white/10">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-mono text-3xl font-bold tabular-nums">04:58.6</span>
                    <span className="font-mono text-2xs text-[#D8FF2A] uppercase">1600m · 4 Splits</span>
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
                        className={`rounded-md p-2 ${
                          highlight ? 'bg-[#D8FF2A]/15 text-[#D8FF2A]' : 'bg-white/[0.06] text-[#F6F3EC]'
                        }`}
                      >
                        <div className="text-[10px] opacity-75">{lap}</div>
                        <div className="font-bold">{split}</div>
                      </div>
                    ))}
                  </div>
                </div>
                <p className="text-xs text-ap-muted dark:text-ap-muted-dark">
                  Save and text a crisp portrait split card before official results even post.
                </p>
              </>
            )}

            {parentPane === 'chat' && (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-2xs font-bold uppercase tracking-wider text-[#B83A24] dark:text-[#FCA5A5]">
                    Family Hub · Parents Channel
                  </span>
                  <span className="px-2 py-0.5 rounded-md font-mono text-2xs font-bold ap-status-prime">
                    EMAIL OR GOOGLE
                  </span>
                </div>
                <div className="space-y-2 text-xs">
                  <div className="rounded-lg bg-white dark:bg-ap-carbon border border-ap-frame/15 dark:border-white/10 p-3 space-y-1">
                    <div className="font-mono text-[10px] font-bold text-[#B83A24] dark:text-[#D8FF2A]">
                      COACH MORALES · MEET LOGISTICS
                    </div>
                    <p className="text-ap-ink dark:text-ap-chalk">
                      South lot parking opens at 2:00 PM. Our team tent is set up near the 200m start.
                    </p>
                  </div>
                  <div className="rounded-lg bg-white dark:bg-ap-carbon border border-ap-frame/15 dark:border-white/10 p-3 space-y-1">
                    <div className="font-mono text-[10px] font-bold text-ap-ink dark:text-ap-chalk">
                      LIVE CALENDAR SUBSCRIPTION
                    </div>
                    <p className="text-ap-muted dark:text-ap-muted-dark">
                      Subscribe once to Apple or Google Calendar so every schedule change updates automatically.
                    </p>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
