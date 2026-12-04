import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useModalDialog } from '../hooks/useModalDialog';
import {
  Activity,
  ArrowRight,
  Award,
  BarChart3,
  Bike,
  Bot,
  Calendar,
  CalendarPlus,
  CheckCircle2,
  ChevronRight,
  Compass,
  Cpu,
  Database,
  Eye,
  FileText,
  Footprints,
  Gauge,
  HeartPulse,
  HelpCircle,
  Layers,
  LineChart,
  Lock,
  Map,
  Radar,
  RefreshCw,
  Scale,
  Search,
  Shield,
  ShieldCheck,
  Sliders,
  Sparkles,
  Target,
  TrendingUp,
  Trophy,
  Upload,
  Users,
  X,
  Zap,
} from './icons/PhosphorIcons';

export interface UserGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialChapter?: UserGuideChapterId;
  onNavigateTab: (
    tab: 'fitness' | 'calendar' | 'activities' | 'totals' | 'curves' | 'trends' | 'charts'
  ) => void;
  onOpenCoachWorkspace?: (subTab?: import('../types').CoachWorkspaceSubTab) => void;
  onOpenDataSources: () => void;
  onOpenRosterModal: () => void;
  onOpenProfileModal: () => void;
  onOpenOfficialRaceModal: () => void;
  onOpenAICoach: (prompt?: string) => void;
}

export type UserGuideChapterId =
  | 'ch1-quickstart'
  | 'ch2-sync'
  | 'ch3-pmc'
  | 'ch4-calendar'
  | 'ch5-activities'
  | 'ch6-lab'
  | 'ch7-coaching'
  | 'ch8-scholastic'
  | 'glossary';

type ChapterId = UserGuideChapterId;

interface GuideFeatureCard {
  id: string;
  chapterId: Exclude<ChapterId, 'glossary'>;
  badge: string;
  badgeColor: string;
  title: string;
  summary: string;
  bullets: string[];
  formulaOrSyntax?: string;
  figureSrc?: string;
  figureCaption?: string;
  ctaLabel: string;
  onAction: () => void;
}

interface GlossaryEntry {
  code: string;
  name: string;
  category: 'Load & PMC' | 'Power & Pace' | 'Autonomic & Recovery' | 'Garmin Load Focus';
  formula: string;
  benchmark: string;
  colorHex: string;
  explanation: string;
}

const GLOSSARY_ENTRIES: GlossaryEntry[] = [
  {
    code: 'CTL',
    name: 'Chronic Training Load (Fitness)',
    category: 'Load & PMC',
    formula: 'CTL_t = CTL_{t-1} + (TSS_t - CTL_{t-1}) / 42',
    benchmark: '40–70 Competitive · 75–115+ Elite Endurance',
    colorHex: '#0ea5e9',
    explanation:
      '42-day exponentially weighted moving average (EWMA) of your daily Training Stress Score (TSS). Represents chronic aerobic base and structural durability.',
  },
  {
    code: 'ATL',
    name: 'Acute Training Load (Fatigue)',
    category: 'Load & PMC',
    formula: 'ATL_t = ATL_{t-1} + (TSS_t - ATL_{t-1}) / 7',
    benchmark: '7-day short-term physiological strain',
    colorHex: '#a855f7',
    explanation:
      '7-day EWMA of daily training load. Responds rapidly to high-volume blocks, intervals, and races, quantifying immediate muscular and autonomic fatigue.',
  },
  {
    code: 'TSB',
    name: 'Training Stress Balance (Form)',
    category: 'Load & PMC',
    formula: 'TSB_t = CTL_t - ATL_t',
    benchmark: 'Optimal Build: -10 to -25 · Peak Race Freshness: +5 to +20',
    colorHex: '#10b981',
    explanation:
      'The net balance between long-term Fitness (CTL) and short-term Fatigue (ATL). MeetReady plots five distinct Form zones from Transition (> +25) down to High Risk (< -30).',
  },
  {
    code: 'Ramp Rate',
    name: 'Weekly CTL Ramp Rate',
    category: 'Load & PMC',
    formula: 'Ramp_t = CTL_t - CTL_{t-7}',
    benchmark: '+3.0 to +5.5 CTL/wk Productive · > +7.0 CTL/wk Overreach Warning',
    colorHex: '#f59e0b',
    explanation:
      'Measures how quickly your chronic fitness is climbing week-over-week. Sustained ramps above +7.5 CTL/wk elevate injury and autonomic overreaching risk.',
  },
  {
    code: 'Garmin Load Focus',
    name: 'Low Aerobic / High Aerobic / Anaerobic Stack',
    category: 'Garmin Load Focus',
    formula: 'Chronological Per-Activity Load Stack (Z1-Z2 vs Z3-Z4 vs Z5-Z7)',
    benchmark: 'Low Aerobic (#0D9488) · High Aerobic (#EA580C) · Anaerobic (#7C3AED)',
    colorHex: '#0D9488',
    explanation:
      'Each workout is classified into Garmin Training Load Focus categories using time-in-zone, Intensity Factor (IF), Variability Index (VI), and title semantics. Multi-workout days stack chronologically.',
  },
  {
    code: 'NP / IF / TSS',
    name: 'Normalized Power, Intensity Factor & Training Stress',
    category: 'Power & Pace',
    formula: 'NP = [mean(P_{30s}^4)]^{1/4} · IF = NP/FTP · TSS = (t·NP·IF)/(FTP·3600)×100',
    benchmark: 'IF 0.65–0.75 Endurance · 0.85–0.94 Sweet Spot · >=1.00 Threshold/Race',
    colorHex: '#6366f1',
    explanation:
      'Coggan physiological cost model weighting surges to the 4th power (matching blood lactate accumulation curves) and scaling against your Outdoor or Indoor FTP.',
  },
  {
    code: 'EF & Pa:Hr',
    name: 'Efficiency Factor & Aerobic Decoupling',
    category: 'Power & Pace',
    formula: 'EF = NP / HR_{avg} · Decoupling (%) = ((EF_{1st} - EF_{2nd}) / EF_{1st}) × 100',
    benchmark: '< 3.5% Locked-In Aerobic Durability · > 5.0% Cardiac Drift Warning',
    colorHex: '#14b8a6',
    explanation:
      'Quantifies cardiovascular drift between the first and second halves of a steady session. Decoupling under 3.5% confirms strong mitochondrial endurance at that output.',
  },
  {
    code: "CP & W'",
    name: 'Critical Power & Anaerobic Work Capacity',
    category: 'Power & Pace',
    formula: "P(t) = CP + W' / t   |   W'_{bal}(t) = W' - ∫ max(0, P - CP)·exp(-(t-u)/τ) du",
    benchmark: "CP: Asymptotic sustainable ceiling · W': 12–28 kJ matchbook",
    colorHex: '#ec4899',
    explanation:
      "2-parameter Monod-Scherrer hyperbolic model separating your sustainable aerobic ceiling (CP) from your finite supra-threshold battery (W' in kilojoules), tracked at 1Hz via Skiba W' Balance.",
  },
  {
    code: 'VDOT',
    name: 'Daniels Aerobic Running Index & Riegel Predictor',
    category: 'Power & Pace',
    formula: 'T_2 = T_1 × (D_2 / D_1)^{1.06} · Oxygen Cost + %VO2max Sustainability',
    benchmark: 'VDOT 50–60 Sub-Elite · 65–78+ Collegiate / National Class',
    colorHex: '#f97316',
    explanation:
      'Derived from verified Fully Automatic Timing (FAT) track/XC/road results or peak running efforts to project equivalent 800m, 1500m, Mile, 5K, 10K, Half, and Marathon marks.',
  },
  {
    code: 'HRV CV (7d)',
    name: '7-Day Heart Rate Variability Coefficient of Variation',
    category: 'Autonomic & Recovery',
    formula: 'CV_{7d} = (σ_{rMSSD,7d} / μ_{rMSSD,7d}) × 100%',
    benchmark: '2.0%–6.5% Stable Parasympathetic · > 8.5% Autonomic Instability',
    colorHex: '#22c55e',
    explanation:
      'Tracks both your morning rMSSD (ms) relative to your 60-day normal corridor and day-to-day stability (CV%). Used by the Daily Readiness Morphing Engine to modulate workout intensity.',
  },
  {
    code: 'kJ/kg & kcal Durability',
    name: 'Spikes, Shoe & Fatigue-Sliced Durability',
    category: 'Power & Pace',
    formula: 'Retention(%) = GAP_{20m}(@ 1,500 kcal or 30 kJ/kg) / GAP_{20m}(Fresh) × 100%',
    benchmark: '>= 95% Resilient · 90–94% Well-Conditioned · < 88% Glycogen Fragile',
    colorHex: '#0d9488',
    explanation:
      'Measures how well your Grade-Adjusted Pace (Running 500–2,000 kcal) or secondary cycling power (10–40 kJ/kg) holds up under late-race fatigue, paired with track spike and running shoe mileage durability.',
  },
  {
    code: '3-Channel Ortho ACWR',
    name: 'Central, Eccentric Impact & Concentric Torque Load',
    category: 'Autonomic & Recovery',
    formula: 'Impact_ACWR = Impact_{7d} / Impact_{28d}  |  Guardrail >= 1.28x',
    benchmark: '< 1.18x Optimal · 1.18–1.28x Elevated · > 1.28x Zero-Impact Bike/Pool Swap',
    colorHex: '#d97706',
    explanation:
      'Separates systemic cardiorespiratory load from tibial/Achilles eccentric running impact and concentric cycling torque so high impact spikes can be morphed to zero-impact rides before injury.',
  },
  {
    code: 'NCAA Track Index',
    name: 'NCAA Indoor 200m Flat / Banked / Altitude Conversion (v2.3)',
    category: 'Power & Pace',
    formula: 'T_{indexed} = T_{raw} × Factor_{facility} - Allowance_{altitude(>=3000ft)}',
    benchmark: "Men's Mile Flat->Banked ×0.9869 · Women's Mile Flat->Banked ×0.9882",
    colorHex: '#f59e0b',
    explanation:
      'Applies official NCAA turn-radius facility indexing and elevation hypoxia allowances (>= 3,000 ft) to compare indoor flat, banked, and outdoor marks against HS & NCAA D1/D2/D3 standards.',
  },
  {
    code: '1Hz No-Lap Detector',
    name: 'Unstructured Interval Bimodal Hysteresis Detector (v2.3)',
    category: 'Power & Pace',
    formula: 'Entry = min(Ref_{LT}, P_{50} + 0.42(P_{92} - P_{50})) · Exit = 0.88 × Entry',
    benchmark: 'Recovers >= 18s work reps (200m–3200m) when athlete forgot to press Lap',
    colorHex: '#3b82f6',
    explanation:
      'Scans 5-second smoothed 1Hz velocity or power streams using empirical quantile hysteresis to extract true WORK and float reps even when the watch Lap button was never pressed.',
  },
];

export const UserGuideModal: React.FC<UserGuideModalProps> = ({
  isOpen,
  onClose,
  initialChapter,
  onNavigateTab,
  onOpenCoachWorkspace,
  onOpenDataSources,
  onOpenRosterModal,
  onOpenProfileModal,
  onOpenOfficialRaceModal,
  onOpenAICoach,
}) => {
  const [activeChapter, setActiveChapter] = useState<ChapterId>(initialChapter || 'ch1-quickstart');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [completedChecklist, setCompletedChecklist] = useState<Record<string, boolean>>({
    step1: false,
    step2: false,
    step3: false,
  });

  useEffect(() => {
    if (isOpen && initialChapter) {
      setActiveChapter(initialChapter);
    }
  }, [isOpen, initialChapter]);

  const dialogRef = React.useRef<HTMLDivElement | null>(null);

  useModalDialog({
    isOpen,
    onClose,
    dialogRef,
  });

  const triggerAndClose = (callback: () => void) => {
    onClose();
    callback();
  };

  const chapters: {
    id: ChapterId;
    number: string;
    shortTitle: string;
    fullTitle: string;
    subtitle: string;
    icon: React.ComponentType<{
      className?: string;
      weight?: 'thin' | 'light' | 'regular' | 'bold' | 'fill' | 'duotone';
    }>;
    accentClass: string;
  }[] = [
    {
      id: 'ch1-quickstart',
      number: '01',
      shortTitle: 'Quick Start & Vision',
      fullTitle: 'Ch 1 · Quick Start & Why MeetReady',
      subtitle:
        'Track & field splits, VDOT pace pods, Critical Speed, spikes & shoe durability, meet operations, and SafeSport/FERPA readiness—with cycling cross-training built in.',
      icon: Sparkles,
      accentClass: 'text-sky-500 bg-sky-500/12 border-sky-500/30',
    },
    {
      id: 'ch2-sync',
      number: '02',
      shortTitle: 'Sync, Strava & .FIT',
      fullTitle: 'Ch 2 · Track Telemetry, Sync Windows & Optional Hardware',
      subtitle:
        'Sign in with Google, Passkey, Email, or optional Strava; choose sync windows (90d / 6mo / All / Identity Only), add Garmin/Polar/Intervals.icu/Wahoo, or drop .FIT track files.',
      icon: Database,
      accentClass: 'text-orange-500 bg-orange-500/12 border-orange-500/30',
    },
    {
      id: 'ch3-pmc',
      number: '03',
      shortTitle: 'PMC & Garmin Load',
      fullTitle: 'Ch 3 · Fitness (CTL), Fatigue (ATL), Form & Garmin Load Focus',
      subtitle:
        'Master the Banister Performance Management Chart, Form (TSB) zones, Ramp Rate, and Daily Stacked Garmin Load Focus bars.',
      icon: HeartPulse,
      accentClass: 'text-emerald-500 bg-emerald-500/12 border-emerald-500/30',
    },
    {
      id: 'ch4-calendar',
      number: '04',
      shortTitle: 'Calendar & Builder',
      fullTitle: 'Ch 4 · Training Calendar, Effort Skylines & Track Builder',
      subtitle:
        'Navigate the 8-column training calendar, Effort Zone Skylines (Z1–Z6), Track & Endurance Workout Builder, and 3:1 Periodized Block Generator.',
      icon: Calendar,
      accentClass: 'text-indigo-500 bg-indigo-500/12 border-indigo-500/30',
    },
    {
      id: 'ch5-activities',
      number: '05',
      shortTitle: '1Hz Streams & Map',
      fullTitle: 'Ch 5 · Activity Inspector, 1Hz Streams & Route Segments',
      subtitle:
        "Inspect 1Hz Power/HR/Pace/Cadence/W' Balance streams, Aerobic Decoupling (Pa:Hr), GPS segments, and Side-by-Side Workout Overlays.",
      icon: Activity,
      accentClass: 'text-cyan-500 bg-cyan-500/12 border-cyan-500/30',
    },
    {
      id: 'ch6-lab',
      number: '06',
      shortTitle: 'Lab, Curves & Gear',
      fullTitle: 'Ch 6 · Lab & Goals: Pace/Power Curves, Spikes & Benchmarks',
      subtitle:
        "Explore Critical Speed (CS/D') & VDOT pace curves, spikes & shoe durability, 7d HRV CV, EF vs. Decoupling, and 2-Athlete Comparator—plus secondary cycling CP/W'.",
      icon: LineChart,
      accentClass: 'text-fuchsia-500 bg-fuchsia-500/12 border-fuchsia-500/30',
    },
    {
      id: 'ch7-coaching',
      number: '07',
      shortTitle: 'Roster, Privacy & AI',
      fullTitle: 'Ch 7 · Coaching Roster, 6:00 AM Triage, Privacy Shield & Gemini AI',
      subtitle:
        'Manage Coach-Edit vs. Friend-View connections, 6:00 AM Exception Triage, Clean-Room Privacy Shield, and the Gemini AI Coach.',
      icon: Bot,
      accentClass: 'text-amber-500 bg-amber-500/12 border-amber-500/30',
    },
    {
      id: 'ch8-scholastic',
      number: '08',
      shortTitle: 'HS & College Pack',
      fullTitle: 'Ch 8 · High School & Collegiate Team Pack (v2.3)',
      subtitle:
        'Auto-scaled VDOT Pacing Pods, Watchless Split Pad, NCAA Track Indexing, Recruiting Standards, Safe-Sport Shield, Shin BSI Guardrail & 20h CARA Audit.',
      icon: Trophy,
      accentClass: 'text-emerald-500 bg-emerald-500/12 border-emerald-500/30',
    },
    {
      id: 'glossary',
      number: '09',
      shortTitle: 'Physiology Glossary',
      fullTitle: 'Interactive Physiological Glossary & Color Legend',
      subtitle:
        "Complete mathematical formulas, physiological benchmarks, and color codes for CTL, ATL, TSB, Durability, Ortho ACWR, NCAA Index, CP/W', VDOT, and HRV CV.",
      icon: HelpCircle,
      accentClass: 'text-teal-500 bg-teal-500/12 border-teal-500/30',
    },
  ];

  const featureCards: GuideFeatureCard[] = useMemo(
    () => [
      // Chapter 1
      {
        id: 'c1-1',
        chapterId: 'ch1-quickstart',
        badge: 'PILLAR 1 · TRACK & XC PHYSIOLOGY',
        badgeColor: 'text-sky-600 dark:text-sky-400 bg-sky-500/10 border-sky-500/25',
        title: "VDOT Pace Pods, Critical Speed (CS/D') & Banister Load Physics",
        summary:
          "MeetReady computes Jack Daniels VDOT training paces, 42-day CTL, 7-day ATL, Form (TSB), Critical Speed (CS/D'), and Aerobic Decoupling (Pa:Hr)—plus secondary cycling CP/W' for cross-training.",
        bullets: [
          'Track & XC VDOT pace zones (E, M, T, I, R), threshold pace, LTHR, plus optional Outdoor/Indoor cycling FTP.',
          'High-performance interactive uPlot PMC with brush zoom, custom date windows (7D to ALL), and meet PR pins.',
          '14-Day Autonomic Readiness Ledger correlating HRV rMSSD, Resting HR, Sleep Score, and SafeSport/FERPA guardrails.',
        ],
        formulaOrSyntax: "VDOT = VO2(v) / %VO2max(t)  |  D(t) = CS·t + D′  |  TSB_t = CTL_{t-1} - ATL_{t-1}",
        ctaLabel: 'Try It Live: Open Load & Readiness →',
        onAction: () => triggerAndClose(() => onNavigateTab('fitness')),
      },
      {
        id: 'c1-2',
        chapterId: 'ch1-quickstart',
        badge: 'PILLAR 2 · TODAY PLAN & POST-SESSION',
        badgeColor: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/25',
        title: '2-Tab Today View, Drag-and-Drop Workout Editor & Strava-Style Post-Session',
        summary:
          'Today opens straight to Post-Session after you complete a workout, and gives you an editable visual block workout + Morning Readiness dual-ring baseline before you train.',
        bullets: [
          'Plan Tab: Leads with your prescribed workout, live 400m/800m/mile target splits, graphical drag-and-drop Workout Editor with per-zone custom paces, direct Send to Watch (.FIT), and an optional low-impact bike alternative when leg impact is elevated.',
          'Post-Session Tab: Square interactive GPS map, HR/Pace/Power zones, PR-sorted Segments, 1–10 tactile dot-rail RPE & Legs check-in, multi-session Brick detection, and 1-tap Shareable Run Cards.',
          'Morning Readiness: Dual concentric rings (Recovery /100 + Run Impact vs. 0.8–1.2× normal), Starter Volt High Impact badge, scrollable 7D/30D Volume spline with day dots, and expanded 7-Day Load & Zones.',
        ],
        formulaOrSyntax: '- 12m Warm-up · 3× 8m Threshold Z4 (custom pace) · 8m Cool-down',
        ctaLabel: 'Try It Live: Open Today View →',
        onAction: () => triggerAndClose(() => onNavigateTab('fitness')),
      },
      {
        id: 'c1-3',
        chapterId: 'ch1-quickstart',
        badge: 'PILLAR 3 · MEET OPS & OFFICIAL FAT MARKS',
        badgeColor: 'text-orange-600 dark:text-orange-400 bg-orange-500/10 border-orange-500/25',
        title: 'Official FAT Track/XC Marks, Spikes Durability & GPS Splits',
        summary:
          'Unifies verified 0.01s Fully Automatic Timing (FAT) track, field, and XC meet results with watchless stopwatch splits, spikes & shoe durability tracking, and GPS segments.',
        bullets: [
          'Log official Athletic.net, TFRRS, MileSplit, and RunSignup marks with NCAA facility indexing and VDOT calculation.',
          'Track spikes, racing flats, and daily trainer mileage durability alongside Outdoor vs. Indoor/Cross-Train filters.',
          'Interactive Leaflet route maps with color-coded pace, HR, grade, and optional cycling power overlays.',
        ],
        ctaLabel: 'Try It Live: Log Official Race Result →',
        onAction: () => triggerAndClose(() => onOpenOfficialRaceModal()),
      },

      // Chapter 2
      {
        id: 'c2-1',
        chapterId: 'ch2-sync',
        badge: 'STEP 1 & 2 · ATHLETIC.NET + STRAVA + AUTO-SYNC',
        badgeColor: 'text-orange-600 dark:text-orange-400 bg-orange-500/10 border-orange-500/25',
        title: 'Athletic.net PR Import, Strava Sync & Silent Background Auto-Sync',
        summary:
          'Import historical track/XC marks straight from Athletic.net or TFRRS during Step 2 onboarding, connect Strava or optional watches, and let MeetReady sync silently in the background.',
        bullets: [
          'Athletic.net / TFRRS Import: Paste your profile URL (or copy-paste results table) in Step 2 to hydrate historical PRs and auto-calibrate VDOT training paces immediately.',
          'Silent Background Auto-Sync: Connected data sources automatically refresh on app refocus (2-minute debounce) and every 10 minutes while open—no manual Sync clicks needed.',
          'Optional Hardware & First-Login Tour: Add Garmin, Polar, Intervals.icu, or Wahoo anytime, and replay the role-specific 3-step tooltip tour from the Account menu.',
        ],
        ctaLabel: 'Try It Live: Open Data Sources & Sync Policy →',
        onAction: () => triggerAndClose(() => onOpenDataSources()),
      },
      {
        id: 'c2-2',
        chapterId: 'ch2-sync',
        badge: '1HZ BINARY PARSER & DEXIE ARCHIVE',
        badgeColor: 'text-sky-600 dark:text-sky-400 bg-sky-500/10 border-sky-500/25',
        title: 'Drag-and-Drop .FIT / .GPX / .TCX Import & Local IndexedDB Backup',
        summary:
          'Drop raw Garmin, COROS, Polar, or Wahoo files directly into the browser. A dedicated Web Worker parses 1Hz track and road streams off the main thread and stores them permanently in IndexedDB.',
        bullets: [
          'Zero-latency 1Hz stream extraction (Pace, Velocity, Heart Rate, Cadence, Altitude, Lat/Lng, and cycling Watts).',
          "Computes VDOT/GAP, Critical Speed (CS/D'), 7-zone buckets, rTSS/TSS, and Mean Maximal curves locally.",
          'One-click JSON Archive Export & Import ensures your historical database survives any deployment.',
        ],
        ctaLabel: 'Try It Live: Import .FIT or Manage Archive →',
        onAction: () => triggerAndClose(() => onOpenDataSources()),
      },
      {
        id: 'c2-3',
        chapterId: 'ch2-sync',
        badge: 'PACE ZONES, SPIKES & GEAR',
        badgeColor: 'text-indigo-600 dark:text-indigo-400 bg-indigo-500/10 border-indigo-500/25',
        title: 'Calibrating VDOT, Threshold Pace, LTHR & Optional Cross-Train FTP',
        summary:
          'Keep your running VDOT/Critical Speed pace zones, Friel LTHR heart-rate tables, and spikes/shoe mileage accurate—with optional Outdoor/Indoor cycling FTP for cross-training days.',
        bullets: [
          "Configure Threshold Pace (min/mi or min/km), Critical Speed (CS / D'), LTHR, and optional Outdoor/Indoor cycling FTP (W).",
          'Track shoe & spike rotation durability (Daily Trainers, Racing Flats, Track Spikes) with automated mileage alerts.',
          'Live zone preview automatically recalculates pace, BPM, and optional wattage boundaries as you type.',
        ],
        ctaLabel: 'Try It Live: Edit Athlete Profile & Zones →',
        onAction: () => triggerAndClose(() => onOpenProfileModal()),
      },

      // Chapter 3
      {
        id: 'c3-1',
        chapterId: 'ch3-pmc',
        badge: 'BANISTER IMPULSE-RESPONSE PMC',
        badgeColor: 'text-sky-600 dark:text-sky-400 bg-sky-500/10 border-sky-500/25',
        title: 'Reading Fitness (CTL), Fatigue (ATL) & Form (TSB) Zones',
        summary:
          'The upper canvas of the PMC tracks your 42-day Fitness (cyan line), 7-day Fatigue (purple line), and Future Planned Workout projections (dashed trajectory).',
        bullets: [
          'Optimal Training Zone (TSB -10 to -25, Emerald): Productive overload where chronic fitness grows fastest.',
          'Fresh / Race Ready Zone (TSB +5 to +25, Blue): Fatigue has shed faster than fitness during a taper.',
          'High Risk / Overreaching (TSB < -30, Red): Excessive acute strain; schedule a recovery microcycle.',
        ],
        formulaOrSyntax: 'CTL_t = CTL_{t-1} + (TSS_t - CTL_{t-1})/42  |  ATL_t = ATL_{t-1} + (TSS_t - ATL_{t-1})/7',
        ctaLabel: 'Try It Live: Inspect Interactive PMC →',
        onAction: () => triggerAndClose(() => onNavigateTab('fitness')),
      },
      {
        id: 'c3-2',
        chapterId: 'ch3-pmc',
        badge: 'GARMIN TRAINING LOAD FOCUS STACK',
        badgeColor: 'text-fuchsia-600 dark:text-fuchsia-400 bg-fuchsia-500/10 border-fuchsia-500/25',
        title: 'Daily Stacked Garmin Load Focus Bars (Low / High / Anaerobic)',
        summary:
          'Every daily load bar on the PMC is segmented by workout and color-coded by its physiological stimulus—even when you perform two or three workouts on the same day.',
        bullets: [
          'Low Aerobic (#0D9488 Aerobic Teal): Z1–Z2 Recovery, Endurance Base, Warmups, and Cooldowns.',
          'High Aerobic (#EA580C Vermilion): Z3–Z4 Tempo, Sweet Spot, Lactate Threshold, and Marathon Pace.',
          'Anaerobic (#7C3AED Deep Violet): Z5–Z6 VO2max repeats, Track 200m–800m intervals, Sprints, and Crit/Zwift Races.',
          'Multi-Activity Stacking: Morning, afternoon, and evening sessions stack chronologically from bottom to top; hover any day to inspect each individual workout’s load and focus badge.',
        ],
        formulaOrSyntax: 'Stack(day) = ∑_{i=1..k} Segment(Activity_i, FocusColor_i, Load_i)',
        ctaLabel: 'Try It Live: Hover Stacked Load Bars →',
        onAction: () => triggerAndClose(() => onNavigateTab('fitness')),
      },
      {
        id: 'c3-3',
        chapterId: 'ch3-pmc',
        badge: 'RAMP RATE & MILESTONE PINS',
        badgeColor: 'text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/25',
        title: '7-Day CTL Ramp Rate Sub-Chart & Breakthrough Badges',
        summary:
          'Switch the lower sub-chart between Form (TSB) and Weekly Ramp Rate (CTL/wk), and toggle interactive breakthrough pins on the main curve.',
        bullets: [
          'Target +3.0 to +5.5 CTL/wk during build blocks; > +7.0 CTL/wk triggers an overreach alert.',
          'Milestone Pins highlight eFTP breakthroughs, Official Race PRs, and Peak Power marks directly on the timeline.',
          'Click any activity in the tooltip or milestone bar to jump straight into the 1Hz Activity Inspector.',
        ],
        ctaLabel: 'Try It Live: View Ramp Rate & Milestones →',
        onAction: () => triggerAndClose(() => onNavigateTab('fitness')),
      },

      // Chapter 4
      {
        id: 'c4-1',
        chapterId: 'ch4-calendar',
        badge: '8-COLUMN TRAINING CALENDAR',
        badgeColor: 'text-indigo-600 dark:text-indigo-400 bg-indigo-500/10 border-indigo-500/25',
        title: 'Effort Zone Skylines (Z1–Z6) & Weekly Load Compliance',
        summary:
          'The 8-column desktop layout displays Monday–Sunday cells alongside a dedicated Weekly Summary Ledger comparing completed vs. planned mileage, TSS, and duration.',
        bullets: [
          'Each completed or planned session renders a miniature Z1–Z6 Effort Skyline bar chart proportional to rep/interval duration and zone height.',
          'Inline readiness indicators show morning HRV rMSSD, TSB, and SafeSport check-ins inside each calendar day header.',
          'Click any completed workout to inspect 1Hz telemetry, or click "+ Plan" on any date to schedule a track or XC workout.',
        ],
        ctaLabel: 'Try It Live: Open Training Calendar →',
        onAction: () => triggerAndClose(() => onNavigateTab('calendar')),
      },
      {
        id: 'c4-2',
        chapterId: 'ch4-calendar',
        badge: 'TRACK & INTERVALS WORKOUT BUILDER',
        badgeColor: 'text-sky-600 dark:text-sky-400 bg-sky-500/10 border-sky-500/25',
        title: 'Plain-Text Track & Endurance Workout Parser & Auto-TSS Estimator',
        summary:
          'Write track repeats or aerobic workouts using clean plain-text shorthand and watch the visual Effort Skyline, total distance, and estimated TSS update on every keystroke.',
        bullets: [
          'Supports pace & distance syntax (`- 6x400m 108% Pace / 90s jog`, `- 3x1mi @ T-Pace`), zone codes (`- 45m Z2`), plus secondary cycling targets (`- 20m 90% FTP`, `- 5m 310W`).',
          'One-click preset templates for Track 400m Repeats, Threshold Cruise, 5K/10K Specific, and Cycling Sweet Spot cross-training.',
          'Project planned workouts onto the PMC to preview your future CTL and Form on championship meet day.',
        ],
        formulaOrSyntax: '- 15m Easy Warmup\n- 6x400m 108% Pace / 90s jog\n- 10m Easy Cooldown',
        ctaLabel: 'Try It Live: Build a Structured Workout →',
        onAction: () => triggerAndClose(() => onNavigateTab('calendar')),
      },
      {
        id: 'c4-3',
        chapterId: 'ch4-calendar',
        badge: 'MESOCYCLE BLOCK GENERATOR',
        badgeColor: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/25',
        title: 'Multi-Week 3:1 Periodized Track/XC Block & Taper Builder',
        summary:
          'Generate a complete 4-to-8-week polarized, threshold, or championship track/XC training block anchored to your Championship Meet date with automatic overload and taper weeks.',
        bullets: [
          'Applies a physiological 3:1 loading rhythm (3 progressive build weeks followed by 1 deload week at -30% volume).',
          'Final 10–14 days automatically transition into a championship taper that preserves speed openers while shedding ATL.',
          'Pushes the entire mesocycle to your calendar (or a coached squad’s event groups) in one transaction.',
        ],
        ctaLabel: 'Try It Live: Generate Periodized Block →',
        onAction: () => triggerAndClose(() => onNavigateTab('calendar')),
      },

      // Chapter 5
      {
        id: 'c5-1',
        chapterId: 'ch5-activities',
        badge: '4-WORKSPACE ACTIVITY LOG',
        badgeColor: 'text-cyan-600 dark:text-cyan-400 bg-cyan-500/10 border-cyan-500/25',
        title: '1Hz Telemetry Canvas, Lap Table & Aerobic Decoupling (Pa:Hr)',
        summary:
          'Inspect second-by-second Power, Heart Rate, Pace, Cadence, Grade, and Skiba W’ Balance traces with synchronized crosshair scrubbing and brush zoom.',
        bullets: [
          'Automatic work/recovery interval detection showing average watts, NP, HR, stride length, and per-lap decoupling.',
          'First-Half vs. Second-Half Efficiency Factor (EF) audit flags cardiac drift when Pa:Hr exceeds 5.0%.',
          '7-Zone Power, Heart Rate, and Pace distribution histograms with exact time-in-zone percentages.',
        ],
        formulaOrSyntax: 'Pa:Hr (%) = ((EF_{1st Half} - EF_{2nd Half}) / EF_{1st Half}) × 100',
        ctaLabel: 'Try It Live: Open Activity Inspector →',
        onAction: () => triggerAndClose(() => onNavigateTab('activities')),
      },
      {
        id: 'c5-2',
        chapterId: 'ch5-activities',
        badge: 'GPS ROUTE MAP & SEGMENT PRS',
        badgeColor: 'text-orange-600 dark:text-orange-400 bg-orange-500/10 border-orange-500/25',
        title: 'Interactive Leaflet Route Map, Segment Leaderboard & Multi-Workout Overlay',
        summary:
          'Switch seamlessly between the Activity Log, full-bleed GPS Route Explorer, Strava Segment PR matrix, and 2-Workout Overlay Comparator.',
        bullets: [
          'Color-code GPS tracks by Power Zone, Heart Rate Zone, or Grade % and click any Strava segment to zoom to its exact lat/lng bounds.',
          'Benchmark Segment History tracks your elapsed time, W/kg, and HR progression across repeat ascents or track loops.',
          'Compare 2 Workouts mode overlays any two historical sessions on a normalized time/distance axis.',
        ],
        ctaLabel: 'Try It Live: Explore Routes & Segments →',
        onAction: () => triggerAndClose(() => onNavigateTab('activities')),
      },

      // Chapter 6
      {
        id: 'c6-1',
        chapterId: 'ch6-lab',
        badge: "PACE & POWER CURVES (CS/D' · CP/W')",
        badgeColor: 'text-fuchsia-600 dark:text-fuchsia-400 bg-fuchsia-500/10 border-fuchsia-500/25',
        title: 'Mean Maximal Pace/Power Envelope & Track/Endurance Phenotype Radar',
        summary:
          'Compare Track, Road/XC, and All-Season pace curves alongside optional cycling power envelopes from 5 seconds to 3 hours and a 6-axis physiological phenotype radar.',
        bullets: [
          "Solves Critical Speed (CS / D') for track & XC running and Monod-Scherrer Critical Power (CP / W') for secondary cycling cross-training.",
          '6-Axis Radar benchmarks Speed/Neuromuscular 5s, Glycolytic 1m, VO2max 5m, Threshold 20m, Stamina 60m, and Fatigue Durability.',
          'Toggle between Running Pace (min/km or min/mi), Grade-Adjusted Pace (GAP), and optional Cycling Watts / W/kg.',
        ],
        ctaLabel: 'Try It Live: Open Power & Pace Curves →',
        onAction: () => triggerAndClose(() => onNavigateTab('curves')),
      },
      {
        id: 'c6-2',
        chapterId: 'ch6-lab',
        badge: 'BIOMETRICS, SPIKES & GOALS',
        badgeColor: 'text-teal-600 dark:text-teal-400 bg-teal-500/10 border-teal-500/25',
        title: '7d HRV CV, Spikes/Shoe Durability, VDOT Predictor & Custom Lab',
        summary:
          'Monitor autonomic stability in Biometrics, track spikes & running shoe mileage in Goals & Totals, or build dual-metric regressions in Benchmarks.',
        bullets: [
          'Biometrics Tab: 60-day HRV normal corridor, 7-day HRV Coefficient of Variation (CV%), Sleep Debt, and EF vs. Pa:Hr scatter quadrant.',
          'Goals & Totals Tab: Track/XC & Road mileage pacing, VDOT + Riegel race equivalency table, and spikes/running shoe (plus secondary bike) wear alerts.',
          'Benchmarks Tab: 2-Athlete Side-by-Side Comparator and Custom Dual-Axis Time-Series / Scatter Chart Builder.',
        ],
        ctaLabel: 'Try It Live: Open Biometrics & Trends →',
        onAction: () => triggerAndClose(() => onNavigateTab('trends')),
      },

      // Chapter 7: Team Onboarding, Triage, Workouts, Stopwatch & Sync (Coach Workflow)
      {
        id: 'c7-1',
        chapterId: 'ch7-coaching',
        badge: 'STEP 1 · ONBOARD A TEAM',
        badgeColor: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/25',
        title: 'Create Team Workspace, Locker-Room QR & CSV Invites in 3 Fields',
        summary:
          'Open Coach Workspace → Roster, select High School, Collegiate, or Club, enter your team name, and immediately share your Join Code or printable QR poster.',
        bullets: [
          'High School teams automatically enable U18 Safe-Sport Weight Shield and Parent CC defaults.',
          'Invite or import rosters via spreadsheet paste, .CSV upload, or native SMS/Email links—or let athletes join themselves with your 6-character Team Code.',
          'Assign Event Groups (Sprints, 800m/Mile, 3000m/3200m+) so daily workouts scale per runner.',
        ],
        figureSrc: '/docs/figures/coach-fig-01-team-onboarding.webp',
        figureCaption: 'Simplified Team Setup, Join Code, QR Poster, and Roster table in Coach Roster.',
        ctaLabel: 'Open Coach Roster & Setup →',
        onAction: () =>
          triggerAndClose(() =>
            onOpenCoachWorkspace ? onOpenCoachWorkspace('ROSTER') : onOpenRosterModal()
          ),
      },
      {
        id: 'c7-2',
        chapterId: 'ch7-coaching',
        badge: 'STEP 2 · PERFORMANCE & SAFETY',
        badgeColor: 'text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/25',
        title: '2-Tap Athlete Check-Ins, Morning Squad Triage & Safe-Sport Protection',
        summary:
          'Catch shin splints, illness, and high strain early without scrolling spreadsheet logs. Any athlete flagging pain auto-swaps to low-impact recovery and surfaces in Squad Triage.',
        bullets: [
          'Review 7-day compliance dots, RPE check-ins, and Safe-Sport traffic lights in Squad Triage (7d).',
          'Click Inspect on any flagged runner to review readiness & recent load, then click Back to Coach Roster.',
          'Collegiate teams also see rolling 7-day 20-Hour Weekly / 3.0-Hour Comp Day CARA compliance cards.',
        ],
        figureSrc: '/docs/figures/coach-fig-02-safety-squad-triage.webp',
        figureCaption: 'Morning Squad Triage showing shin pain safety swap, 7d adherence dots, and Inspect.',
        ctaLabel: 'Open Squad Triage →',
        onAction: () =>
          triggerAndClose(() =>
            onOpenCoachWorkspace ? onOpenCoachWorkspace('ROSTER') : onOpenRosterModal()
          ),
      },
      {
        id: 'c7-3',
        chapterId: 'ch7-coaching',
        badge: 'STEP 3 · WORKOUTS & PLANS',
        badgeColor: 'text-sky-600 dark:text-sky-400 bg-sky-500/10 border-sky-500/25',
        title: 'Clipboard Multi-Set Shorthand, VDOT Pace Pods & Cohort Plans',
        summary:
          'Type practice shorthand once to auto-generate Warm-up, Cooldown, and VDOT Pace Pods across Sprints, Mid-Distance, Distance, or Individual runners.',
        bullets: [
          'Expand Schedule, Time & Venue to set AM/PM doubles or practice locations (School Track, XC Park, Weight Room).',
          'Use Build Cohort Plan to publish Rolling 1W, Rolling 2W, or Full Block schedules straight to event groups.',
          'Export any Clipboard session cleanly to .FIT, .ZWO, or .ERG, or stage straight into Trackside Stopwatch.',
        ],
        formulaOrSyntax: '2x200m R + 4x800m CV + 2x200m R',
        figureSrc: '/docs/figures/coach-fig-03-clipboard-workout-pods.webp',
        figureCaption: 'Coach Clipboard shorthand parser building Pods A–C targets and calendar pushes.',
        ctaLabel: 'Open Coach Clipboard →',
        onAction: () =>
          triggerAndClose(() =>
            onOpenCoachWorkspace ? onOpenCoachWorkspace('CLIPBOARD') : onNavigateTab('totals')
          ),
      },
      {
        id: 'c7-4',
        chapterId: 'ch7-coaching',
        badge: 'STEP 4 · POST-WORKOUT REVIEW',
        badgeColor: 'text-indigo-600 dark:text-indigo-400 bg-indigo-500/10 border-indigo-500/25',
        title: 'Watchless 0.01s Trackside Splits, Strain (ATL/TSB) & NFHS Record Boards',
        summary:
          'Capture official spiked splits when athletes leave watches in their bag, then inspect post-workout Fitness (CTL), Strain (ATL), and Form (TSB) in one click.',
        bullets: [
          'Trackside Stopwatch saves splits and training load straight to team members even offline.',
          'Inspect any runner to examine 1Hz stream decoupling (Pa:Hr), aerobic efficiency, and Banister load curves.',
          'Expand Relay Optimizer & NFHS FAT Top Times inside Clipboard for DMR / 4x400m lineups.',
        ],
        figureSrc: '/docs/figures/coach-fig-05-trackside-stopwatch.webp',
        figureCaption: 'Watchless Trackside Stopwatch capturing 0.01s splits against VDOT pod targets.',
        ctaLabel: 'Open Trackside Stopwatch →',
        onAction: () =>
          triggerAndClose(() =>
            onOpenCoachWorkspace ? onOpenCoachWorkspace('STOPWATCH') : onOpenRosterModal()
          ),
      },

      // Chapter 8: Athletic.net, TFRRS, NCAA Conversions & Parent Hub
      {
        id: 'c8-0',
        chapterId: 'ch8-scholastic',
        badge: 'STEP 5 · ATHLETIC.NET & TFRRS',
        badgeColor: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/25',
        title: 'Athletic.net / TFRRS Sync (.ics Feeds, Paste Import & 1-Click Bookmarklet)',
        summary:
          'Import High School XC/Track or Collegiate TFRRS rosters, non-5K XC course schedules, and whole-team meet results cleanly into MeetReady.',
        bullets: [
          'Connect a live .ics / webcal:// calendar URL or paste roster/meet tables from Athletic.net, TFRRS CSV, or Hy-Tek.',
          'Resolves non-5K California HS XC courses automatically (Crystal Springs 2.95 mi → 4,748m, Montgomery Hill 2.74 mi → 4,410m).',
          'Filter multi-school meet results to your team keyword and match "Last, First" athletes to calibrate VDOT.',
        ],
        figureSrc: '/docs/figures/coach-fig-07-athleticnet-parent-hub.webp',
        figureCaption: 'Clean-Room Public Parent Hub sharing meet schedules and official marks without private telemetry.',
        ctaLabel: 'Open Athletic.net / TFRRS Sync →',
        onAction: () =>
          triggerAndClose(() =>
            onOpenCoachWorkspace ? onOpenCoachWorkspace('ROSTER') : onOpenRosterModal()
          ),
      },
      {
        id: 'c8-1',
        chapterId: 'ch8-scholastic',
        badge: 'GOOGLE GEMINI AI & CONNECTIONS',
        badgeColor: 'text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/25',
        title: 'Clean-Room Parent Hub (/team/<slug>) & 1:1 Invite Connections',
        summary:
          'Share meet schedules and official FAT marks with parents while strictly hiding emails, phone numbers, GPS routes, HRV, sleep, RPE, pain flags, and weight.',
        bullets: [
          'Generate your read-only /team/<slug> Parent Hub link inside Athletic.net / TFRRS Sync or Roster.',
          'Use Connections & Privacy in the account menu for 1:1 personal invite codes and outbound Strava visibility tiers.',
          'Ask Gemini AI Coach anytime for physiological modulation or split strategy grounded in your team or personal data.',
        ],
        ctaLabel: 'Open Connections & Privacy →',
        onAction: () => triggerAndClose(() => onOpenRosterModal()),
      },
      {
        id: 'c8-2',
        chapterId: 'ch8-scholastic',
        badge: 'NCAA TRACK INDEXING & RECRUITING',
        badgeColor: 'text-sky-600 dark:text-sky-400 bg-sky-500/10 border-sky-500/25',
        title: 'Official NCAA Flat/Banked/Altitude Track Converter & Recruiting Matrix',
        summary:
          'Converts indoor 200m flat, 200m banked, and 400m outdoor track marks with official NCAA multipliers and altitude allowances (>= 3,000 ft), plus live recruiting standard bars.',
        bullets: [
          'Supports Men’s and Women’s standards across 800m, 1500m, 1600m, Mile, 3000m, 3200m, 5000m, and 10000m.',
          'Displays exact seconds-to-qualify and progress bars for HS State, HS Nationals, NCAA D3, NCAA D2, NCAA D1 Walk-On, and NCAA D1 Scholarship.',
          'Includes GPS-to-Official Chip/FAT Rubber-Banding and shareable THV-... Verified Race Passports.',
        ],
        ctaLabel: 'Try It Live: Open NCAA Converter & Race Logger →',
        onAction: () => triggerAndClose(() => onOpenOfficialRaceModal()),
      },
      {
        id: 'c8-3',
        chapterId: 'ch8-scholastic',
        badge: '1HZ NO-LAP RECOVERY & AI COACH',
        badgeColor: 'text-indigo-600 dark:text-indigo-400 bg-indigo-500/10 border-indigo-500/25',
        title: '1Hz Unstructured Interval Auto-Detection & AI Coaching Drawer',
        summary:
          'Recovers crisp work and float reps from 1Hz streams even when an athlete forgot to press Lap, or ask Gemini AI Coach to explain post-session trends.',
        bullets: [
          'Detects unstructured reps down to 18s (200m–3200m) and zooms the Activity Inspector straight to that rep.',
          'AI Coach drawer grounds answers in CTL, TSB, HRV rMSSD, eFTP, and VDOT using Clean-Room privacy isolation.',
        ],
        ctaLabel: 'Ask AI Coach →',
        onAction: () => triggerAndClose(() => onOpenAICoach()),
      },
    ],
    []
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredFeatureCards = useMemo(() => {
    if (!normalizedQuery) {
      return featureCards.filter((card) => card.chapterId === activeChapter);
    }
    return featureCards.filter(
      (card) =>
        card.title.toLowerCase().includes(normalizedQuery) ||
        card.summary.toLowerCase().includes(normalizedQuery) ||
        card.badge.toLowerCase().includes(normalizedQuery) ||
        card.bullets.some((b) => b.toLowerCase().includes(normalizedQuery)) ||
        (card.formulaOrSyntax && card.formulaOrSyntax.toLowerCase().includes(normalizedQuery))
    );
  }, [featureCards, activeChapter, normalizedQuery]);

  const filteredGlossary = useMemo(() => {
    if (!normalizedQuery) return GLOSSARY_ENTRIES;
    return GLOSSARY_ENTRIES.filter(
      (g) =>
        g.code.toLowerCase().includes(normalizedQuery) ||
        g.name.toLowerCase().includes(normalizedQuery) ||
        g.category.toLowerCase().includes(normalizedQuery) ||
        g.explanation.toLowerCase().includes(normalizedQuery) ||
        g.formula.toLowerCase().includes(normalizedQuery)
    );
  }, [normalizedQuery]);

  if (!isOpen) return null;

  const activeChapterMeta = chapters.find((c) => c.id === activeChapter) || chapters[0];

  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-slate-950/75 p-0 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="thresh-user-guide-title"
        className="liquid-glass w-full max-w-6xl rounded-t-3xl sm:rounded-3xl border border-slate-200/80 dark:border-slate-800/90 shadow-2xl overflow-hidden flex flex-col max-h-[92dvh] sm:max-h-[88vh] text-slate-900 dark:text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header + Search Bar */}
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/95 dark:bg-ap-carbon flex flex-col gap-3 shrink-0">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-ap-ink text-ap-volt dark:bg-ap-volt dark:text-ap-volt-ink flex items-center justify-center shadow-md shrink-0">
                <HelpCircle className="w-5 h-5" weight="duotone" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-2xs font-mono uppercase tracking-widest px-2 py-0.5 rounded-full ap-status-info font-semibold">
                    Interactive Manual &amp; Physiology Reference
                  </span>
                  <span className="text-2xs font-mono text-slate-600 dark:text-slate-300 hidden sm:inline">
                    Press ESC to close
                  </span>
                </div>
                <h2
                  id="thresh-user-guide-title"
                  className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white truncate mt-0.5"
                >
                  MeetReady Stadium Track Edition — Interactive User Guide
                </h2>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2 rounded-xl text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800/70 transition-colors shrink-0 cursor-pointer"
              aria-label="Close User Guide"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Real-Time Search Input + Quick Jump Actions */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-500 dark:text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                aria-label="Search user guide metrics, workflows, and formulas"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search any metric, workflow, or formula (e.g., VDOT, Critical Speed, Pa:Hr, Strava, Splits)..."
                className="w-full min-h-[44px] pl-9 pr-20 py-2 rounded-xl text-xs sm:text-sm bg-slate-100/90 dark:bg-ap-turf border border-slate-300/80 dark:border-ap-edge-dark text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-ap-clay dark:focus:ring-ap-volt"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-2xs font-mono px-2 py-0.5 rounded-md bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-300 dark:hover:bg-slate-700"
                >
                  Clear
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
              <a
                href="/docs/coach.html"
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1.5 rounded-lg text-2xs font-bold bg-ap-ink text-ap-volt dark:bg-ap-volt dark:text-ap-volt-ink whitespace-nowrap transition-colors"
              >
                Illustrated Coach Guide ↗
              </a>
              <a
                href="/docs/index.html"
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1.5 rounded-lg text-2xs font-medium bg-stone-200/80 dark:bg-slate-800 text-slate-800 dark:text-slate-100 whitespace-nowrap transition-colors"
              >
                Physiology Docs ↗
              </a>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setActiveChapter('ch8-scholastic');
                }}
                className="px-2.5 py-1.5 rounded-lg text-2xs font-medium bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/25 whitespace-nowrap transition-colors"
              >
                HS &amp; College Pack
              </button>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setActiveChapter('ch3-pmc');
                }}
                className="px-2.5 py-1.5 rounded-lg text-2xs font-medium bg-sky-500/10 hover:bg-sky-500/20 text-sky-600 dark:text-sky-400 border border-sky-500/25 whitespace-nowrap transition-colors"
              >
                Garmin Load Stack
              </button>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setActiveChapter('glossary');
                }}
                className="px-2.5 py-1.5 rounded-lg text-2xs font-medium bg-teal-500/10 hover:bg-teal-500/20 text-teal-600 dark:text-teal-400 border border-teal-500/25 whitespace-nowrap transition-colors"
              >
                Formulas &amp; Glossary ({GLOSSARY_ENTRIES.length})
              </button>
            </div>
          </div>

          {/* Mobile Horizontal Chapter Pill Strip (< md) */}
          <div className="flex md:hidden items-center gap-1.5 overflow-x-auto no-scrollbar pt-1">
            {chapters.map((ch) => {
              const Icon = ch.icon;
              const isSelected = !normalizedQuery && activeChapter === ch.id;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setActiveChapter(ch.id);
                  }}
                  className={`min-h-[40px] flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap border transition-all ${
                    isSelected
                      ? 'ap-nav-volt-active shadow-sm'
                      : 'bg-slate-100/80 dark:bg-slate-900/70 text-slate-600 dark:text-slate-400 border-slate-200/70 dark:border-slate-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {ch.number}. {ch.shortTitle}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Main Body: Left Chapter Rail (Desktop) + Right Scrollable Content */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
          {/* Desktop Sidebar Navigation */}
          <aside className="hidden md:flex md:w-72 lg:w-80 shrink-0 border-r border-slate-200/80 dark:border-slate-800/80 bg-slate-50/70 dark:bg-ap-turf/45 flex-col justify-between p-3 overflow-y-auto">
            <div className="space-y-1">
              <div className="px-2.5 py-1.5 text-2xs font-mono uppercase tracking-wider text-slate-600 dark:text-slate-400 font-semibold">
                9 Chapters &amp; Physiology Reference
              </div>
              {chapters.map((ch) => {
                const Icon = ch.icon;
                const isSelected = !normalizedQuery && activeChapter === ch.id;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setActiveChapter(ch.id);
                    }}
                    className={`w-full text-left px-3 py-2.5 rounded-xl transition-all flex items-start gap-2.5 border ${
                      isSelected
                        ? 'liquid-capsule-active text-slate-900 dark:text-white shadow-sm'
                        : 'border-transparent text-slate-600 dark:text-slate-400 hover:bg-slate-200/50 dark:hover:bg-slate-800/40 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    <div
                      className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 border ${ch.accentClass}`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-2xs font-mono uppercase tracking-wider text-slate-600 dark:text-slate-400">
                          CH {ch.number}
                        </span>
                        {isSelected && <ChevronRight className="w-3.5 h-3.5 text-ap-cobalt dark:text-ap-volt" />}
                      </div>
                      <div className="text-xs font-semibold truncate">{ch.shortTitle}</div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Sidebar Quick Launch Box */}
            <div className="mt-4 p-3 rounded-2xl liquid-glass-subtle space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                <Zap className="w-4 h-4 text-amber-500" />
                <span>Instant Live Shortcuts</span>
              </div>
              <p className="text-2xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Jump straight from this guide to any modal or workspace:
              </p>
              <div className="grid grid-cols-2 gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => triggerAndClose(() => onOpenDataSources())}
                  className="min-h-[38px] px-2 py-1.5 rounded-lg text-2xs font-medium liquid-glass-subtle hover:bg-ap-inset dark:hover:bg-white/10 text-ap-ink dark:text-ap-chalk truncate text-center transition-colors"
                >
                  Data Sync
                </button>
                <button
                  type="button"
                  onClick={() => triggerAndClose(() => onOpenProfileModal())}
                  className="min-h-[38px] px-2 py-1.5 rounded-lg text-2xs font-medium liquid-glass-subtle hover:bg-ap-inset dark:hover:bg-white/10 text-ap-ink dark:text-ap-chalk truncate text-center transition-colors"
                >
                  VDOT &amp; Zones
                </button>
                <button
                  type="button"
                  onClick={() => triggerAndClose(() => onOpenRosterModal())}
                  className="min-h-[38px] px-2 py-1.5 rounded-lg text-2xs font-medium liquid-glass-subtle hover:bg-ap-inset dark:hover:bg-white/10 text-ap-ink dark:text-ap-chalk truncate text-center transition-colors"
                >
                  Coach Roster
                </button>
                <button
                  type="button"
                  onClick={() => triggerAndClose(() => onOpenAICoach())}
                  className="px-2 py-1.5 rounded-lg text-2xs font-medium bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-400 truncate text-center transition-colors"
                >
                  AI Coach
                </button>
              </div>
            </div>
          </aside>

          {/* Right Scrollable Chapter Content Area */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6 bg-white/40 dark:bg-ap-turf/20">
            {/* Search Results Banner when searchQuery is non-empty */}
            {normalizedQuery ? (
              <div className="space-y-6">
                <div className="flex items-center justify-between border-b border-slate-200/80 dark:border-slate-800 pb-3">
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      Search Results for “{searchQuery}”
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Found {filteredFeatureCards.length} workflow guides and{' '}
                      {filteredGlossary.length} physiological glossary entries
                    </p>
                  </div>
                </div>

                {filteredFeatureCards.length > 0 && (
                  <div className="space-y-3">
                    <h4 className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Matching Workflows & Chapters
                    </h4>
                    <div className="grid grid-cols-1 gap-4">
                      {filteredFeatureCards.map((card) => (
                        <div
                          key={card.id}
                          className="p-4 rounded-2xl liquid-glass-subtle border border-slate-200/80 dark:border-slate-800/80 space-y-3"
                        >
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span
                              className={`text-2xs font-mono uppercase tracking-wider px-2.5 py-0.5 rounded-full border font-semibold ${card.badgeColor}`}
                            >
                              {card.badge}
                            </span>
                            <button
                              type="button"
                              onClick={card.onAction}
                              className="ap-btn-primary !min-h-[44px] sm:!min-h-[38px] px-3 py-1.5 text-xs cursor-pointer"
                            >
                              <span>{card.ctaLabel}</span>
                            </button>
                          </div>
                          <h5 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                            {card.title}
                          </h5>
                          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                            {card.summary}
                          </p>
                          <ul className="space-y-1.5">
                            {card.bullets.map((b, i) => (
                              <li
                                key={i}
                                className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                                <span>{b}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {filteredGlossary.length > 0 && (
                  <div className="space-y-3">
                    <h4 className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Matching Physiological Glossary & Formulas
                    </h4>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {filteredGlossary.map((entry) => (
                        <div
                          key={entry.code}
                          className="p-3.5 rounded-2xl liquid-glass-subtle border border-slate-200/80 dark:border-slate-800/80 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span
                                className="w-3 h-3 rounded-full shrink-0"
                                style={{ backgroundColor: entry.colorHex }}
                              />
                              <span className="font-mono font-bold text-xs sm:text-sm text-slate-900 dark:text-white">
                                {entry.code}
                              </span>
                            </div>
                            <span className="text-2xs font-mono px-2 py-0.5 rounded-md bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                              {entry.category}
                            </span>
                          </div>
                          <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                            {entry.name}
                          </div>
                          <div className="px-2.5 py-1.5 rounded-lg bg-slate-900 text-sky-300 font-mono text-2xs overflow-x-auto">
                            {entry.formula}
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                            {entry.explanation}
                          </p>
                          <div className="text-2xs font-mono text-emerald-600 dark:text-emerald-400">
                            Target: {entry.benchmark}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {filteredFeatureCards.length === 0 && filteredGlossary.length === 0 && (
                  <div className="p-8 text-center rounded-2xl liquid-glass-subtle">
                    <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                      No chapters or physiological terms matched “{searchQuery}”.
                    </p>
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="mt-3 ap-btn-primary !min-h-[44px] sm:!min-h-[38px] px-4 py-1.5 text-xs cursor-pointer"
                    >
                      Reset Search
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <>
                {/* Chapter Hero Header */}
                <div className="p-4 sm:p-5 rounded-2xl liquid-glass-subtle border border-slate-200/80 dark:border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-2xs font-mono uppercase tracking-widest px-2 py-0.5 rounded-md bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold">
                        Chapter {activeChapterMeta.number} of 09
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        MeetReady Telemetry & Coaching Manual
                      </span>
                    </div>
                    <h3 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
                      {activeChapterMeta.fullTitle}
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 max-w-3xl leading-relaxed">
                      {activeChapterMeta.subtitle}
                    </p>
                  </div>
                </div>

                {/* Chapter 1 Interactive 3-Step Onboarding Checklist */}
                {activeChapter === 'ch1-quickstart' && (
                  <div className="p-4 sm:p-5 rounded-2xl border border-sky-500/30 bg-sky-500/5 space-y-3.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2">
                        <Sparkles className="w-4 h-4 text-sky-500" />
                        <h4 className="text-xs sm:text-sm font-bold uppercase tracking-wider font-mono text-sky-600 dark:text-sky-400">
                          Interactive 3-Step Quick Start Checklist
                        </h4>
                      </div>
                      <span className="text-2xs font-mono text-slate-500 dark:text-slate-400">
                        {Object.values(completedChecklist).filter(Boolean).length} / 3 Completed
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div className="p-3.5 rounded-xl liquid-glass-subtle flex flex-col justify-between gap-3">
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="text-2xs font-mono font-bold uppercase text-ap-clay dark:text-ap-volt">
                              Step 1 · Track &amp; XC Sync
                            </span>
                            <input
                              type="checkbox"
                              checked={completedChecklist.step1}
                              onChange={(e) =>
                                setCompletedChecklist((prev) => ({
                                  ...prev,
                                  step1: e.target.checked,
                                }))
                              }
                              className="rounded border-slate-400 accent-[#B83A24] dark:accent-[#D8FF2A]"
                              aria-label="Mark Step 1 Complete"
                            />
                          </div>
                          <div className="text-xs font-bold text-slate-900 dark:text-white">
                            Connect Telemetry or Drop .FIT Splits
                          </div>
                          <p className="text-2xs text-slate-600 dark:text-slate-400 leading-relaxed">
                            Time watchlessly on day one, pick a Strava sync window, link Garmin/Polar/Intervals.icu, or upload .FIT track splits.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => triggerAndClose(() => onOpenDataSources())}
                          className="w-full py-1.5 px-2.5 rounded-lg text-xs font-semibold bg-orange-500/15 hover:bg-orange-500/25 text-orange-700 dark:text-orange-400 border border-orange-500/30 flex items-center justify-center gap-1 transition-colors"
                        >
                          <span>Open Data Sources</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="p-3.5 rounded-xl liquid-glass-subtle flex flex-col justify-between gap-3">
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="text-2xs font-mono font-bold uppercase text-sky-700 dark:text-sky-400">
                              Step 2 · VDOT &amp; Spikes
                            </span>
                            <input
                              type="checkbox"
                              checked={completedChecklist.step2}
                              onChange={(e) =>
                                setCompletedChecklist((prev) => ({
                                  ...prev,
                                  step2: e.target.checked,
                                }))
                              }
                              className="rounded border-slate-400 accent-[#B83A24] dark:accent-[#D8FF2A]"
                              aria-label="Mark Step 2 Complete"
                            />
                          </div>
                          <div className="text-xs font-bold text-slate-900 dark:text-white">
                            Calibrate VDOT Pace, Critical Speed &amp; Zones
                          </div>
                          <p className="text-2xs text-slate-600 dark:text-slate-400 leading-relaxed">
                            Set Track &amp; XC Threshold Pace, Critical Speed (CS/D&apos;), LTHR, spikes &amp; shoe durability, and optional cross-train FTP.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => triggerAndClose(() => onOpenProfileModal())}
                          className="w-full py-1.5 px-2.5 rounded-lg text-xs font-semibold bg-sky-500/15 hover:bg-sky-500/25 text-sky-700 dark:text-sky-400 border border-sky-500/30 flex items-center justify-center gap-1 transition-colors"
                        >
                          <span>Calibrate Athlete Zones</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="p-3.5 rounded-xl liquid-glass-subtle flex flex-col justify-between gap-3">
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="text-2xs font-mono font-bold uppercase text-emerald-700 dark:text-emerald-400">
                              Step 3 · Daily Morphing
                            </span>
                            <input
                              type="checkbox"
                              checked={completedChecklist.step3}
                              onChange={(e) =>
                                setCompletedChecklist((prev) => ({
                                  ...prev,
                                  step3: e.target.checked,
                                }))
                              }
                              className="rounded border-slate-400 accent-[#B83A24] dark:accent-[#D8FF2A]"
                              aria-label="Mark Step 3 Complete"
                            />
                          </div>
                          <div className="text-xs font-bold text-slate-900 dark:text-white">
                            Inspect Readiness &amp; Morph Today&apos;s Session
                          </div>
                          <p className="text-2xs text-slate-600 dark:text-slate-400 leading-relaxed">
                            Review 14-day HRV, shin BSI guardrails, and SafeSport/FERPA status before track or cross-train workouts.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => triggerAndClose(() => onNavigateTab('fitness'))}
                          className="w-full py-1.5 px-2.5 rounded-lg text-xs font-semibold bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 flex items-center justify-center gap-1 transition-colors"
                        >
                          <span>Go to Load &amp; Readiness</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Chapter 3 Visual Legend for Garmin Load Focus & TSB Form Zones */}
                {activeChapter === 'ch3-pmc' && (
                  <div className="p-4 sm:p-5 rounded-2xl liquid-glass-subtle border border-slate-200/80 dark:border-slate-800/80 space-y-4">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <h4 className="text-xs font-mono uppercase tracking-wider font-bold text-slate-700 dark:text-slate-200">
                        Visual Color Legend · Garmin Load Focus Stacked Bars & Form (TSB) Zones
                      </h4>
                      <span className="text-2xs font-mono text-slate-500">
                        Multi-workout days stack chronologically (AM → PM)
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div className="p-3 rounded-xl border border-teal-500/30 bg-teal-500/10 space-y-1">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-3.5 h-3.5 rounded-sm shrink-0"
                            style={{ backgroundColor: '#0D9488' }}
                          />
                          <span className="text-xs font-bold text-teal-950 dark:text-teal-50">
                            Low Aerobic · #0D9488
                          </span>
                        </div>
                        <p className="text-2xs text-teal-950/85 dark:text-teal-100/85">
                          Z1–Z2 Recovery, Endurance Base, Easy Shakeouts, Warmups, and Cooldowns (IF &lt; 0.80).
                        </p>
                      </div>

                      <div className="p-3 rounded-xl border border-orange-500/30 bg-orange-500/10 space-y-1">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-3.5 h-3.5 rounded-sm shrink-0"
                            style={{ backgroundColor: '#EA580C' }}
                          />
                          <span className="text-xs font-bold text-orange-950 dark:text-orange-50">
                            High Aerobic · #EA580C
                          </span>
                        </div>
                        <p className="text-2xs text-orange-950/85 dark:text-orange-100/85">
                          Z3–Z4 Tempo, Sweet Spot (88–94% FTP), Lactate Threshold, and Cruise Intervals.
                        </p>
                      </div>

                      <div className="p-3 rounded-xl border border-purple-500/30 bg-purple-500/10 space-y-1">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-3.5 h-3.5 rounded-sm shrink-0"
                            style={{ backgroundColor: '#7C3AED' }}
                          />
                          <span className="text-xs font-bold text-purple-950 dark:text-purple-50">
                            Anaerobic · #7C3AED
                          </span>
                        </div>
                        <p className="text-2xs text-purple-950/85 dark:text-purple-100/85">
                          Z5–Z6 VO2max Repeats, Track 200m–800m Intervals, Sprints, and Crit/Zwift Races.
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {/* Feature Cards for Chapters 1–7 */}
                {activeChapter !== 'glossary' && (
                  <div className="grid grid-cols-1 gap-4">
                    {filteredFeatureCards.map((card) => (
                      <div
                        key={card.id}
                        className="p-4 sm:p-5 rounded-2xl liquid-glass-subtle border border-slate-200/80 dark:border-slate-800/80 space-y-3.5 transition-all hover:border-sky-500/40"
                      >
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span
                            className={`text-2xs font-mono uppercase tracking-wider px-2.5 py-0.5 rounded-full border font-semibold ${card.badgeColor}`}
                          >
                            {card.badge}
                          </span>
                          <button
                            type="button"
                            onClick={card.onAction}
                            className="ap-btn-primary !min-h-[44px] sm:!min-h-[38px] px-3.5 py-1.5 text-xs cursor-pointer"
                          >
                            <span>{card.ctaLabel}</span>
                          </button>
                        </div>

                        <div className="space-y-1.5">
                          <h4 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                            {card.title}
                          </h4>
                          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                            {card.summary}
                          </p>
                        </div>

                        {card.formulaOrSyntax && (
                          <pre className="px-3.5 py-2.5 rounded-xl bg-slate-900 text-sky-300 font-mono text-2xs sm:text-xs overflow-x-auto border border-slate-800">
                            {card.formulaOrSyntax}
                          </pre>
                        )}

                        {card.figureSrc && (
                          <figure className="rounded-xl overflow-hidden border border-stone-200/80 dark:border-ap-edge bg-white dark:bg-ap-carbon">
                            <img
                              src={card.figureSrc}
                              alt={card.figureCaption || card.title}
                              loading="lazy"
                              className="w-full h-auto block border-b border-stone-200/80 dark:border-ap-edge"
                            />
                            {card.figureCaption && (
                              <figcaption className="px-3 py-2 text-2xs text-slate-600 dark:text-slate-300">
                                {card.figureCaption}
                              </figcaption>
                            )}
                          </figure>
                        )}

                        <ul className="space-y-1.5 pt-1">
                          {card.bullets.map((bullet, idx) => (
                            <li
                              key={idx}
                              className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300"
                            >
                              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                              <span>{bullet}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                )}

                {/* Chapter 8: Interactive Physiological Glossary & Color Legend */}
                {activeChapter === 'glossary' && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                      {GLOSSARY_ENTRIES.map((entry) => (
                        <div
                          key={entry.code}
                          className="p-4 rounded-2xl liquid-glass-subtle border border-slate-200/80 dark:border-slate-800/80 space-y-2.5 flex flex-col justify-between"
                        >
                          <div className="space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span
                                  className="w-3.5 h-3.5 rounded-full shrink-0 shadow-sm"
                                  style={{ backgroundColor: entry.colorHex }}
                                />
                                <span className="font-mono font-bold text-sm text-slate-900 dark:text-white">
                                  {entry.code}
                                </span>
                              </div>
                              <span className="text-2xs font-mono uppercase tracking-wider px-2 py-0.5 rounded-md bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                                {entry.category}
                              </span>
                            </div>
                            <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                              {entry.name}
                            </div>
                            <div className="px-3 py-1.5 rounded-lg bg-slate-900 text-sky-300 font-mono text-2xs overflow-x-auto border border-slate-800">
                              {entry.formula}
                            </div>
                            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                              {entry.explanation}
                            </p>
                          </div>
                          <div className="pt-2 border-t border-slate-200/60 dark:border-slate-800/60 text-2xs font-mono text-emerald-600 dark:text-emerald-400">
                            Benchmark: {entry.benchmark}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* Bottom Footer with Chapter Prev/Next Controls */}
        <div className="px-4 sm:px-6 py-3 border-t border-stone-200/80 dark:border-ap-edge bg-white dark:bg-ap-carbon flex items-center justify-between gap-3 shrink-0">
          <div className="text-2xs font-mono text-slate-500 dark:text-slate-400 truncate">
            MeetReady Documentation · <a href="/docs/coach.html" className="underline text-ap-cobalt dark:text-ap-volt">Coach Playbook</a> · <a href="/for-athletic-directors" className="underline text-ap-cobalt dark:text-ap-volt">For ADs</a>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                const idx = chapters.findIndex((c) => c.id === activeChapter);
                const nextIdx = (idx + 1) % chapters.length;
                setSearchQuery('');
                setActiveChapter(chapters[nextIdx].id);
              }}
              className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-slate-200/80 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 transition-colors"
            >
              Next Chapter →
            </button>
            <button
              type="button"
              onClick={onClose}
              className="ap-btn-primary min-h-[40px] px-4 py-1.5 text-xs cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
