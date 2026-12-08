export type FieldGuidePageId =
  | 'today'
  | 'activities'
  | 'calendar'
  | 'progress'
  | 'plans'
  | 'settings';

export type OnboardingTourRole = 'COACH' | 'ATHLETE' | 'SCHOOL_ATHLETE' | 'PARENT';

export type AnchorPlacement =
  | 'bottom-start'
  | 'bottom-end'
  | 'top-start'
  | 'top-end'
  | 'right-start'
  | 'left-start';

export interface FieldGuideStepSpec {
  id: string;
  anchorSelector: string;
  fallbackSelector?: string;
  preferredPlacement: AnchorPlacement;
  title: string;
  body: string;
  actionHint?: string;
  onEnterEvent?: {
    name: string;
    detail?: unknown;
  };
}

export const PAGE_FIELD_GUIDE_TITLES: Record<FieldGuidePageId, string> = {
  today: 'Today Guide',
  activities: 'Activities Guide',
  calendar: 'Calendar Guide',
  progress: 'Progress Guide',
  plans: 'Plans Guide',
  settings: 'Settings Guide',
};

export const PAGE_FIELD_GUIDE_STEPS: Record<FieldGuidePageId, FieldGuideStepSpec[]> = {
  today: [
    {
      id: 'today-readiness',
      anchorSelector: '[data-tour-anchor="today-morning-readiness"]',
      fallbackSelector: '[data-testid="today-readiness-panel"]',
      preferredPlacement: 'right-start',
      title: 'Engine vs. Lower-Leg Readiness',
      body: 'Read the outer emerald arc for systemic recovery (HRV within your normal corridor, sleep, resting HR) and the inner arc for 7-day running impact.',
      actionHint: 'When leg impact climbs above 1.30×, trim impact volume or swap to Bike below.',
    },
    {
      id: 'today-fitness-pmc',
      anchorSelector: '[data-tour-anchor="today-fitness-pmc"]',
      fallbackSelector: '[data-testid="today-readiness-panel"]',
      preferredPlacement: 'right-start',
      title: '42-Day Fitness, Strain & Load Focus',
      body: 'Scrub horizontally across the 42-day chart to inspect daily CTL base, ATL fatigue, Form, and Low / High / Anaerobic load focus bars.',
      actionHint: 'Keep weekly ramp between +0.5 and +4.0 CTL/wk inside the safe strain corridor.',
    },
    {
      id: 'today-zone-mix',
      anchorSelector: '[data-tour-anchor="today-zone-mix"]',
      fallbackSelector: '[data-testid="today-readiness-panel"]',
      preferredPlacement: 'left-start',
      title: '7-Day Zone Balance & Threshold Anchors',
      body: 'Hover any Z1–Z6 bar to compare minutes and percentage share—aim for 75–80% of weekly volume in relaxed Z1–Z2 aerobic work.',
      actionHint: 'Update your LT2 Pace or LTHR in Settings anytime to sharpen all target splits.',
    },
    {
      id: 'today-prescription',
      anchorSelector: '[data-tour-anchor="today-prescription"]',
      fallbackSelector: '[data-testid="today-plan-card"]',
      preferredPlacement: 'top-start',
      title: 'Time-Fit Scaling, Fueling & Watch Export',
      body: 'Tap 30m, 45m, or 60m to rescale today’s workout to your schedule while keeping target zone intensity intact, and check the session carb & hydration cue.',
      actionHint: 'Click Customize to edit blocks or Send to Watch for a calibrated .FIT file.',
    },
    {
      id: 'today-recent-sessions',
      anchorSelector: '[data-tour-anchor="today-recent-sessions"]',
      fallbackSelector: '[data-testid="today-recent-sessions-ledger"]',
      preferredPlacement: 'top-end',
      title: 'Recent Sessions & Execution Score',
      body: 'Review each completed workout’s zone skyline, TSS load, and 0–100% Execution Score comparing actual pacing and volume against your plan.',
      actionHint: 'Click any row to open its full 1Hz streams, splits, and GPS route in Activities.',
    },
  ],

  activities: [
    {
      id: 'activities-switcher',
      anchorSelector: '[data-tour-anchor="activities-view-switcher"]',
      preferredPlacement: 'bottom-end',
      title: 'Session Detail, Archive & Head-to-Head Compare',
      body: 'Use Session Detail for 1Hz stream and interval telemetry, All Workouts to filter multi-year logs or import .FIT/.ZIP archives, and Compare for A/B overlays.',
      actionHint: 'Click Log Race anytime to record official FAT or chip marks.',
    },
    {
      id: 'activities-kpis',
      anchorSelector: '[data-tour-anchor="activities-kpi-ribbon"]',
      fallbackSelector: '[data-testid="studio-kpi-ribbon"]',
      preferredPlacement: 'bottom-start',
      title: 'Execution Score, Efficiency & Cardiac Drift',
      body: 'Inspect Aerobic Efficiency (EF) output-per-heartbeat alongside Pa:Hr Drift (< 5.0% confirms strong steady-state durability; interval days show Rep HR Drift).',
      actionHint: 'Press j or k on desktop to step rapidly through sessions in the left rail.',
    },
    {
      id: 'activities-streams',
      anchorSelector: '[data-tour-anchor="activities-stream-chart"]',
      fallbackSelector: '[data-testid="studio-kpi-ribbon"]',
      preferredPlacement: 'bottom-start',
      title: 'Synchronized 1Hz Telemetry Timeline',
      body: 'Toggle Pace, HR, Power, and Cadence/Elevation channels—or switch between Stacked and Overlaid lanes—to see where pace faded or heart rate climbed.',
      actionHint: 'Scrub across the chart to trace your exact position on the splits and GPS map.',
    },
    {
      id: 'activities-intervals',
      anchorSelector: '[data-tour-anchor="activities-intervals-table"]',
      fallbackSelector: '[data-tour-anchor="activities-view-switcher"]',
      preferredPlacement: 'top-start',
      title: 'Auto-Detected Reps & Track Split Units',
      body: 'Switch interval detection between Auto, device Laps, and Plan steps, and toggle /400m, /200m, /km, or /mi for track-native split paces.',
      actionHint: 'Click any work rep row to zoom that exact segment on the chart and route map.',
    },
    {
      id: 'activities-checkin',
      anchorSelector: '[data-tour-anchor="activities-checkin-zones"]',
      fallbackSelector: '[data-tour-anchor="activities-view-switcher"]',
      preferredPlacement: 'top-start',
      title: 'Post-Session RPE, Gear Wear & Zone Time',
      body: 'Log 1–10 effort, leg feel, and shoe or bike used in two taps so foam wear and readiness models stay accurate.',
      actionHint: 'Flagging localized soreness unlocks a 1-click Z2 Bike swap for tomorrow.',
    },
  ],

  calendar: [
    {
      id: 'calendar-horizon',
      anchorSelector: '[data-tour-anchor="calendar-header-horizon"]',
      preferredPlacement: 'bottom-start',
      title: 'Season Horizon & Race Countdown',
      body: 'Track weeks remaining to your primary A-Race alongside your current training phase, or use < Today > and the search bar to locate any past or future workout.',
      actionHint: 'Filter by sport anytime when balancing running, cycling, and cross-training.',
    },
    {
      id: 'calendar-toolbar',
      anchorSelector: '[data-tour-anchor="calendar-toolbar-actions"]',
      preferredPlacement: 'bottom-end',
      title: 'Schedule Sessions, Density & AI Review',
      body: 'Click + Schedule to build a structured workout on any date, or open View to switch between Detailed and Compact cards and toggle morning HRV/sleep vitals.',
      actionHint: 'Open Actions for an instant AI Calendar Review of your weekly polarization.',
    },
    {
      id: 'calendar-week-ledger',
      anchorSelector: '[data-tour-anchor="calendar-weekly-summary"]',
      fallbackSelector: '[data-testid="calendar-mobile-week-strip"]',
      preferredPlacement: 'right-start',
      title: 'Weekly Done / Target Load & Projected Form',
      body: 'The left ledger tracks completed vs. full-week planned volume and TSS, projected end-of-week CTL ramp, and your 7-day Z1–Z6 zone balance bar.',
      actionHint: 'Use Copy Week to duplicate a great microcycle onto a future Monday.',
    },
    {
      id: 'calendar-cards',
      anchorSelector: '[data-tour-anchor="calendar-workout-cards"]',
      fallbackSelector: '[data-testid="calendar-mobile-week-strip"]',
      preferredPlacement: 'top-start',
      title: 'Drag-and-Drop Rescheduling & Quick Export',
      body: 'Completed workouts display their effort skyline and metrics (click to open in Activities), while planned workouts can be dragged across days when life shifts.',
      actionHint: 'Hover any planned card to edit steps or export .FIT / .ZWO files.',
    },
    {
      id: 'calendar-double-days',
      anchorSelector: '[data-tour-anchor="calendar-today-cell"]',
      fallbackSelector: '[data-tour-anchor="calendar-header-horizon"]',
      preferredPlacement: 'left-start',
      title: 'Double-Day Sessions & Prescribed vs. Actual',
      body: 'Hover any day cell and click + to add a second AM/PM run, lift, or cross-training spin on the same date.',
      actionHint: 'Hover the top effort stripe on scheduled days to preview interval steps.',
    },
  ],

  progress: [
    {
      id: 'progress-lenses',
      anchorSelector: '[data-tour-anchor="progress-lens-switcher"]',
      preferredPlacement: 'bottom-end',
      title: 'Three Focused Lenses on Long-Term Progress',
      body: 'Move cleanly between Summary & Consistency (volume, heatmap, PRs), Fitness & Trends (Banister PMC & VO2max/EF), and Curves & Lab (Critical Speed & Durability).',
      actionHint: 'Step through this guide to preview what each analytical lens unlocks.',
    },
    {
      id: 'progress-scope',
      anchorSelector: '[data-tour-anchor="progress-summary-kpis"]',
      fallbackSelector: '[data-tour-anchor="progress-race-outlook"]',
      preferredPlacement: 'bottom-start',
      title: 'Period Scope & Annual Mileage Pace',
      body: 'Slice your training totals across Week, Month, Year, or All Time and filter by sport to check weekly load consistency and annual goal progress.',
      actionHint: 'Click your underlined Longest session link to inspect that benchmark effort.',
      onEnterEvent: { name: 'thresh-progress-subview', detail: 'SUMMARY' },
    },
    {
      id: 'progress-heatmap-scatter',
      anchorSelector: '[data-tour-anchor="progress-consistency-and-scatter"]',
      fallbackSelector: '[data-tour-anchor="progress-race-outlook"]',
      preferredPlacement: 'top-start',
      title: 'Load-Scaled Consistency & Efficiency Scatter',
      body: 'Five tonal emerald steps reflect daily training load rather than simple checkmarks—click any day or volume bar to drill down, or switch the scatter plot to EF Trend.',
      actionHint: 'Click any scatter dot or Personal Record row to inspect or compare in Activities.',
      onEnterEvent: { name: 'thresh-progress-subview', detail: 'SUMMARY' },
    },
    {
      id: 'progress-pmc',
      anchorSelector: '[data-tour-anchor="progress-pmc-trends"]',
      fallbackSelector: '[data-tour-anchor="progress-lens-switcher"]',
      preferredPlacement: 'bottom-start',
      title: 'Banister Fitness, Form & Race Taper Projection',
      body: 'Toggle Load Bars and Ramp, and switch Projection on to model how your scheduled Calendar workouts carry Form (TSB) into race weekend.',
      actionHint: 'Target +5 to +15 Form on A-Race day for peak freshness without losing sharpness.',
      onEnterEvent: { name: 'thresh-progress-subview', detail: 'TRENDS' },
    },
    {
      id: 'progress-curves',
      anchorSelector: '[data-tour-anchor="progress-duration-curves"]',
      fallbackSelector: '[data-tour-anchor="progress-lens-switcher"]',
      preferredPlacement: 'bottom-start',
      title: 'Critical Speed Curve, Durability & Custom Lab',
      body: 'Track peak output from 5-second sprints to 2-hour endurance alongside deep-fatigue retention (0 → 2,000 kcal) and custom two-metric correlations below.',
      actionHint: 'Click any PR provenance workout in the table to jump straight to its 1Hz stream.',
      onEnterEvent: { name: 'thresh-progress-subview', detail: 'CURVES' },
    },
  ],

  plans: [
    {
      id: 'plans-mode',
      anchorSelector: '[data-tour-anchor="plans-mode-header"]',
      preferredPlacement: 'bottom-end',
      title: 'Periodized Goal Plan vs. Single Workout',
      body: 'Use Goal Plan to generate a full multi-week build with automatic deload and taper weeks, or switch to Single Workout to craft one custom interval session.',
      actionHint: 'Log a recent race via Log Race / PR so target paces anchor to real fitness.',
    },
    {
      id: 'plans-archetypes',
      anchorSelector: '[data-tour-anchor="plans-step1-archetypes"]',
      preferredPlacement: 'bottom-start',
      title: 'Discipline-Specific Training Archetypes',
      body: 'Filter across Road Run, Track Oval, Cycling, or Swim & Tri to pick an event blueprint auto-scaled to your current chronic training load (CTL).',
      actionHint: 'Track Oval plans unlock Speed-Reserve tuning for sprinter vs. distance profiles.',
    },
    {
      id: 'plans-schedule-fit',
      anchorSelector: '[data-tour-anchor="plans-step2-schedule"]',
      preferredPlacement: 'top-start',
      title: 'Anchor to Race Date & Weekly Availability',
      body: 'Choose Race Date to count backward from competition day, pick 3–7 active training days, and lock your preferred long-run or long-ride day.',
      actionHint: 'Keep Recommended Volume selected to avoid acute injury-risk spikes.',
    },
    {
      id: 'plans-load-arc',
      anchorSelector: '[data-tour-anchor="plans-step3-preview"]',
      preferredPlacement: 'top-start',
      title: 'Interactive Mesocycle Load Arc & Calendar Sync',
      body: 'Click any week bar in the Load Arc to inspect its structured workout skylines and fueling cues, fine-tune individual sessions, or click Start My Plan.',
      actionHint: 'Plans write cleanly to Calendar with 1-click Undo if your schedule changes.',
    },
    {
      id: 'plans-simulator',
      anchorSelector: '[data-tour-anchor="plans-targets-simulator"]',
      preferredPlacement: 'top-start',
      title: 'Target Races & Course/Weather Pacing Calculator',
      body: 'Add A/B target races to power Calendar countdowns, and open the Race Course & Weather Calculator below to adjust splits and g/hr fueling for hills and heat.',
      actionHint: 'Click Open Calculator before race week to build your course pacing plan.',
    },
  ],

  settings: [
    {
      id: 'settings-thresholds',
      anchorSelector: '[data-tour-anchor="settings-thresholds-grid"]',
      fallbackSelector: '[data-tour-anchor="settings-right-canvas"]',
      preferredPlacement: 'bottom-end',
      title: 'Single Source of Truth for Thresholds',
      body: 'Set your primary sport, LT2 Threshold Pace, Lactate Threshold HR, or Cycling FTP here—or import an official PR to derive them automatically.',
      actionHint: 'Saving updates every target split, zone skyline, and .FIT watch export sitewide.',
    },
    {
      id: 'settings-zones',
      anchorSelector: '[data-tour-anchor="settings-zones-table"]',
      fallbackSelector: '[data-tour-anchor="settings-right-canvas"]',
      preferredPlacement: 'top-start',
      title: 'Live Z1–Z6 Training Zone Preview & Auto-Calibration',
      body: 'Verify your Z2 conversational base and Z4 cruise threshold bands as you type, and review 5-axis empirical threshold updates below.',
      actionHint: 'Apply detected fitness breakthroughs in one click without manual math.',
      onEnterEvent: { name: 'mr:open-settings-section', detail: 'profile' },
    },
    {
      id: 'settings-gear',
      anchorSelector: '[data-tour-anchor="settings-gear-locker"]',
      fallbackSelector: '[data-tour-anchor="settings-right-canvas"]',
      preferredPlacement: 'bottom-start',
      title: 'Gear Locker & Foam Mileage Caps',
      body: 'Track daily trainers, carbon racers, track spikes, and bikes with custom retirement thresholds so cumulative wear updates after every session.',
      actionHint: 'Active shoes and bikes appear automatically in post-workout check-ins.',
      onEnterEvent: { name: 'mr:open-settings-section', detail: 'gear' },
    },
    {
      id: 'settings-watches',
      anchorSelector: '[data-tour-anchor="settings-watches-sync"]',
      fallbackSelector: '[data-tour-anchor="settings-right-canvas"]',
      preferredPlacement: 'bottom-start',
      title: 'Connected Watches, Strava & Archive Import',
      body: 'Manage Strava, Garmin, COROS, Wahoo, and Intervals.icu connections for automatic workout and overnight HRV/sleep sync, or export full JSON backups.',
      actionHint: 'Multi-source activities deduplicate automatically with strict privacy controls.',
      onEnterEvent: { name: 'mr:open-settings-section', detail: 'connections' },
    },
    {
      id: 'settings-themes',
      anchorSelector: '[data-tour-anchor="settings-display-themes"]',
      fallbackSelector: '[data-tour-anchor="settings-right-canvas"]',
      preferredPlacement: 'top-start',
      title: 'Design Themes, Sunset Policy & Metrics Density',
      body: 'Choose from five curated light/dark design atmospheres, configure automatic sunset dark mode, and switch between Simple and Pro physiology density.',
      actionHint: 'Click Replay Quick Tour anytime to revisit every page’s inline field guide.',
      onEnterEvent: { name: 'mr:open-settings-section', detail: 'display' },
    },
  ],
};

export const ROLE_FIELD_GUIDE_STEPS: Record<Exclude<OnboardingTourRole, 'ATHLETE'>, FieldGuideStepSpec[]> = {
  COACH: [
    {
      id: 'coach-home',
      anchorSelector: '[data-testid="coach-subtab-clipboard"]',
      preferredPlacement: 'bottom-start',
      title: 'Practice Clipboard & Squad Triage',
      body: 'Start on Home to see today’s practice pods, readiness flags, and unlogged check-ins before athletes step onto the oval.',
    },
    {
      id: 'coach-training',
      anchorSelector: '[data-testid="coach-subtab-workouts"]',
      preferredPlacement: 'bottom-start',
      title: 'Auto-Scaled Workouts & Trackside Stopwatch',
      body: 'Assign one workout template and MeetReady scales every athlete’s 200m–1600m split targets from their personal PR or VDOT.',
    },
    {
      id: 'coach-meets',
      anchorSelector: '[data-testid="coach-subtab-team_plan"]',
      preferredPlacement: 'bottom-start',
      title: 'Meet Lineups, Heats & Hy-Tek Exports',
      body: 'Build Saturday heat sheets, optimize 4×400m relay orders, and export Athletic.net / Hy-Tek entries with U18 SafeSport guardrails enforced.',
    },
    {
      id: 'coach-team',
      anchorSelector: '[data-testid="coach-subtab-roster"]',
      preferredPlacement: 'bottom-end',
      title: 'Roster Invites, Injury Hub & Coach Desk',
      body: 'Share your 6-character team code or QR poster under Team, and manage staff roles, school branding, and PO billing under Desk.',
    },
  ],
  SCHOOL_ATHLETE: [
    {
      id: 'school-home',
      anchorSelector: '[data-testid="school-athlete-nav-fitness"]',
      preferredPlacement: 'bottom-start',
      title: 'Today’s Practice Pod & Personal Target Splits',
      body: 'Check your assigned workout group and exact 400m / mile paces scaled to your latest track or XC marks.',
    },
    {
      id: 'school-training',
      anchorSelector: '[data-testid="school-athlete-nav-school_workouts"]',
      preferredPlacement: 'bottom-start',
      title: '20-Second Post-Practice Check-In',
      body: 'Tap 1–10 effort and leg feel after practice so your coach can adjust tomorrow’s load before soreness turns into injury.',
    },
    {
      id: 'school-meets',
      anchorSelector: '[data-testid="school-athlete-nav-school_meets"]',
      preferredPlacement: 'bottom-start',
      title: 'Meet Heat Assignments & Warm-Up Windows',
      body: 'Check your upcoming events, relay legs, bus departure times, and personal-best progression in one clean sheet.',
    },
    {
      id: 'school-calendar',
      anchorSelector: '[data-testid="school-athlete-nav-calendar"]',
      preferredPlacement: 'bottom-end',
      title: 'Full Season Practice & Meet Calendar',
      body: 'Preview upcoming team practices, invitational weekends, and championship taper weeks across the season.',
    },
  ],
  PARENT: [
    {
      id: 'parent-hub',
      anchorSelector: '[data-testid="parent-nav-fitness"]',
      preferredPlacement: 'bottom-start',
      title: 'Family Meet Hub & Logistics',
      body: 'See upcoming meet dates, venue maps, bus departure times, and your athlete’s scheduled events in plain English.',
    },
    {
      id: 'parent-calendar',
      anchorSelector: '[data-testid="parent-nav-calendar"]',
      preferredPlacement: 'bottom-start',
      title: 'Subscribe to Team Practice & Meet Calendar',
      body: 'Sync practice times and Saturday invitationals directly to Apple, Google, or Outlook Calendar.',
    },
    {
      id: 'parent-account',
      anchorSelector: '[data-testid="header-account-menu-trigger"]',
      preferredPlacement: 'bottom-end',
      title: 'SafeSport CC Transparency & Photo Preferences',
      body: 'Every direct coach note automatically CCs you, and you can manage FERPA photo-release preferences anytime in Settings.',
    },
  ],
};
