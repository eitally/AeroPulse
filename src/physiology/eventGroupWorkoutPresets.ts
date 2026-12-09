import type { CoachEventGroup } from '../types.ts';

export type EventGroupPrescriptionMode =
  | 'DISTANCE_PACE'
  | 'SPRINT_SPEED'
  | 'HURDLE_RHYTHM'
  | 'JUMP_APPROACH'
  | 'VAULT_SERIES'
  | 'THROW_SERIES'
  | 'MULTI_COMBINED';

export interface TechnicalWorkoutBlock {
  id: string;
  eventLabel: string; // e.g. 'Max Velocity / Flys', 'Shot Put · Spin', 'Long Jump'
  phaseOrDrill: string; // e.g. 'Blocks / Acceleration', 'Full Approach', 'Standing Throws'
  setsOrGroups: number;
  repsPerSet: number;
  distanceOrTarget: string; // e.g. '30m fly (20m run-in)', '8 hurdles · 39" · -1ft', '10 steps'
  intensityOrSpec: string; // e.g. '97% Max V', '12 lb Shot', '14\'0" 165lb · 13\'0" grip'
  recoveryLabel: string; // e.g. '4m walk back', '5m between reps'
  cues?: string;
}

export interface TechnicalEventPreset {
  id: string;
  group: CoachEventGroup;
  title: string;
  locationName: string;
  locationCategory: 'TRACK' | 'XC_COURSE' | 'ROAD_CAMPUS' | 'GYM_WEIGHTS' | 'OTHER';
  blocks: Array<Omit<TechnicalWorkoutBlock, 'id'>>;
}

export function getEventGroupPrescriptionMode(
  group: CoachEventGroup | 'ALL' | 'INDIVIDUAL'
): EventGroupPrescriptionMode {
  switch (group) {
    case 'SPRINTS':
      return 'SPRINT_SPEED';
    case 'HURDLES':
      return 'HURDLE_RHYTHM';
    case 'JUMPS':
      return 'JUMP_APPROACH';
    case 'POLE_VAULT':
      return 'VAULT_SERIES';
    case 'THROWS':
      return 'THROW_SERIES';
    case 'MULTI':
      return 'MULTI_COMBINED';
    default:
      return 'DISTANCE_PACE';
  }
}

export const TECHNICAL_EVENT_OPTIONS: Record<
  Exclude<EventGroupPrescriptionMode, 'DISTANCE_PACE'>,
  {
    primaryEvents: string[];
    phases: string[];
    targetsOrDistances: string[];
    implementsOrIntensities: string[];
    recoveries: string[];
    unitNoun: string;
  }
> = {
  SPRINT_SPEED: {
    primaryEvents: ['Acceleration (Blocks)', 'Max Velocity (Flys)', 'Speed Endurance', 'Special Endurance', 'Extensive Tempo'],
    phases: ['3-Point / Block Start', 'Wickets + Upright Fly', 'Rolling Fly Zone', 'Curve Running', 'Relay Exchanges'],
    targetsOrDistances: ['20m blocks', '30m blocks', '20m run-in + 20m fly', '20m run-in + 30m fly', '60m', '120m', '150m', '200m', '300m'],
    implementsOrIntensities: ['98-100% Max V', '95% Max V', '90% Fast Relaxed', '75% Extensive Tempo', 'Sled 10% BW', 'Mini-Wickets'],
    recoveries: ['3m full walk', '4m full recovery', '6m full CNS rest', '8m special end. rest', '100m walk'],
    unitNoun: 'sprints',
  },
  HURDLE_RHYTHM: {
    primaryEvents: ['100H / 110H Highs', '300H / 400H Intermediates', 'Lead/Trail Mobility', 'Block Start to H1-H3'],
    phases: ['Wall / Walkover Drills', 'Quick 1-Step Rhythms', '3-Step Over Discounted', 'Race Spacing Run-Through', 'Hurdle Endurance'],
    targetsOrDistances: ['3 hurdles (-2ft)', '5 hurdles (-1ft)', '5 hurdles (Race)', '8 hurdles (3-step)', '5H Curve + 200m', 'Full 10H Finish'],
    implementsOrIntensities: ['30" Boys/Girls Drill', '33" Girls High', '36" HS 300H', '39" HS Boys 110H', '42" College 110H'],
    recoveries: ['3m full rest', '4m between reps', '6m set recovery', '90s walk back'],
    unitNoun: 'runs',
  },
  JUMP_APPROACH: {
    primaryEvents: ['Long Jump', 'Triple Jump', 'High Jump'],
    phases: ['Short Approach (4-6 Steps)', 'Mid Approach (8-10 Steps)', 'Full Runway Check', 'Pop-Ups / Takeoff Box', 'Bound Series / Approach Curve'],
    targetsOrDistances: ['6-step approach', '8-step approach', '12-step full runway', '14-step full runway', '3x bound hops', 'Bar @ opening -4"'],
    implementsOrIntensities: ['Full Penultimate Cue', 'RR-LL-Jump Rhythm', 'J-Curve Tall Posture', 'Approach Marks Only', 'Competition Spike Check'],
    recoveries: ['3m walk back', '4m between jumps', '5m between full runs', '90s plyo rest'],
    unitNoun: 'jumps',
  },
  VAULT_SERIES: {
    primaryEvents: ['Pole Vault'],
    phases: ['Pole Runs (Track)', 'Walking / 3-Step Plant', 'Stiff-Pole Takeoff', 'Full Bend Vaults', 'Bungee / Bar Progression'],
    targetsOrDistances: ['6-step short run', '8-step mid run', '12-step full approach', '14-step full approach', 'Bungee +6" PR', 'Bar progression'],
    implementsOrIntensities: ['12\'6" / 140lb · 11\'6" grip', '13\'6" / 155lb · 12\'6" grip', '14\'6" / 165lb · 13\'6" grip', '15\'0" / 175lb · 14\'0" grip', 'Soft Pole Drills'],
    recoveries: ['3m between vaults', '4m full CNS rest', '5m standards check', '2m pole runs'],
    unitNoun: 'vaults',
  },
  THROW_SERIES: {
    primaryEvents: ['Shot Put (Glide/Spin)', 'Discus', 'Javelin', 'Hammer / Weight'],
    phases: ['Standing Throws', 'Half-Turn / South African', 'Full Throw (Tech Cue)', 'Heavy / Light Contrast', 'Med-Ball Explosives'],
    targetsOrDistances: ['5 throws / round', '6 throws / round', '8 standing throws', '4 full + 2 reverse', 'Cross-over run-ups'],
    implementsOrIntensities: ['4 kg (HS Girls / Women)', '12 lb Shot (HS Boys)', '16 lb Shot (College Men)', '1.0 kg Discus', '1.6 kg Discus (HS)', '2.0 kg Discus', '600g Javelin', '800g Javelin', 'Light -10% Drill', 'Heavy +10% Contrast'],
    recoveries: ['2m between throws', '3m between sets', '90s med-ball rest', 'Rotate ring'],
    unitNoun: 'throws',
  },
  MULTI_COMBINED: {
    primaryEvents: ['Hurdles + Shot Put', 'High Jump + 200m', 'Long Jump + Javelin', '1500m / 800m Closing Prep'],
    phases: ['Short Technical Block', 'Multi Transitions', 'Speed / Elastic Check', 'Competition Split Prep'],
    targetsOrDistances: ['4x3H + 6 standing throws', '6 HJ curves + 3x150m', '4 LJ run-throughs + 6 Jav', '2x300m @ 800m race goal'],
    implementsOrIntensities: ['85-92% Competition Cue', 'Race Spec Implements', 'Low Contact Load'],
    recoveries: ['3m between attempts', '5m event transition', '4m walk'],
    unitNoun: 'efforts',
  },
};

export const EVENT_GROUP_QUICK_PRESETS: TechnicalEventPreset[] = [
  // SPRINTS
  {
    id: 'spr-accel-blocks',
    group: 'SPRINTS',
    title: 'Block Starts + 30m Acceleration',
    locationName: 'School Track · Home Straight',
    locationCategory: 'TRACK',
    blocks: [
      {
        eventLabel: 'Acceleration (Blocks)',
        phaseOrDrill: '3-Point / Block Start',
        setsOrGroups: 2,
        repsPerSet: 4,
        distanceOrTarget: '30m blocks',
        intensityOrSpec: '98-100% Max V',
        recoveryLabel: '4m full recovery',
        cues: 'Stay low through 10m; push hips forward cleanly.',
      },
      {
        eventLabel: 'Max Velocity (Flys)',
        phaseOrDrill: 'Rolling Fly Zone',
        setsOrGroups: 1,
        repsPerSet: 3,
        distanceOrTarget: '20m run-in + 20m fly',
        intensityOrSpec: '98-100% Max V',
        recoveryLabel: '6m full CNS rest',
        cues: 'Tall posture, quick frontside switch.',
      },
    ],
  },
  {
    id: 'spr-speed-endurance',
    group: 'SPRINTS',
    title: 'Speed Endurance 3×150m + 2×120m',
    locationName: 'School Track',
    locationCategory: 'TRACK',
    blocks: [
      {
        eventLabel: 'Speed Endurance',
        phaseOrDrill: 'Curve Running',
        setsOrGroups: 1,
        repsPerSet: 3,
        distanceOrTarget: '150m',
        intensityOrSpec: '95% Max V',
        recoveryLabel: '8m special end. rest',
        cues: 'Relax face and shoulders past 90m.',
      },
      {
        eventLabel: 'Speed Endurance',
        phaseOrDrill: 'Rolling Fly Zone',
        setsOrGroups: 1,
        repsPerSet: 2,
        distanceOrTarget: '120m',
        intensityOrSpec: '95% Max V',
        recoveryLabel: '6m full CNS rest',
      },
    ],
  },
  // HURDLES
  {
    id: 'hur-3step-rhythm',
    group: 'HURDLES',
    title: 'Discounted 3-Step Rhythm + Trail Drills',
    locationName: 'School Track · Hurdle Lanes',
    locationCategory: 'TRACK',
    blocks: [
      {
        eventLabel: 'Lead/Trail Mobility',
        phaseOrDrill: 'Wall / Walkover Drills',
        setsOrGroups: 2,
        repsPerSet: 4,
        distanceOrTarget: '5 hurdles (-2ft)',
        intensityOrSpec: '33" Girls High',
        recoveryLabel: '90s walk back',
        cues: 'Snap trail knee fast under arm; tall clearance.',
      },
      {
        eventLabel: '100H / 110H Highs',
        phaseOrDrill: '3-Step Over Discounted',
        setsOrGroups: 1,
        repsPerSet: 4,
        distanceOrTarget: '5 hurdles (-1ft)',
        intensityOrSpec: '39" HS Boys 110H',
        recoveryLabel: '4m between reps',
        cues: 'Attack first 3 hurdles aggressively off blocks.',
      },
    ],
  },
  // JUMPS
  {
    id: 'jmp-approach-runway',
    group: 'JUMPS',
    title: 'Short & Full Runway Approach Calibration',
    locationName: 'Jump Pit & Runway',
    locationCategory: 'TRACK',
    blocks: [
      {
        eventLabel: 'Long Jump',
        phaseOrDrill: 'Short Approach (4-6 Steps)',
        setsOrGroups: 1,
        repsPerSet: 6,
        distanceOrTarget: '6-step approach',
        intensityOrSpec: 'Full Penultimate Cue',
        recoveryLabel: '3m walk back',
        cues: 'Flat penultimate -> drive knee vertically.',
      },
      {
        eventLabel: 'Triple Jump',
        phaseOrDrill: 'Full Runway Check',
        setsOrGroups: 1,
        repsPerSet: 4,
        distanceOrTarget: '12-step full runway',
        intensityOrSpec: 'RR-LL-Jump Rhythm',
        recoveryLabel: '5m between full runs',
        cues: 'Maintain horizontal speed through step into pit.',
      },
    ],
  },
  // POLE VAULT
  {
    id: 'pv-plant-bungee',
    group: 'POLE_VAULT',
    title: '6-Step Plant + Full Bungee Vault Series',
    locationName: 'Pole Vault Pit',
    locationCategory: 'TRACK',
    blocks: [
      {
        eventLabel: 'Pole Vault',
        phaseOrDrill: 'Walking / 3-Step Plant',
        setsOrGroups: 1,
        repsPerSet: 6,
        distanceOrTarget: '6-step short run',
        intensityOrSpec: 'Soft Pole Drills',
        recoveryLabel: '2m pole runs',
        cues: 'High top hand before ground contact.',
      },
      {
        eventLabel: 'Pole Vault',
        phaseOrDrill: 'Bungee / Bar Progression',
        setsOrGroups: 1,
        repsPerSet: 8,
        distanceOrTarget: '12-step full approach',
        intensityOrSpec: '13\'6" / 155lb · 12\'6" grip',
        recoveryLabel: '4m full CNS rest',
        cues: 'Swing long and cover the pole vertically.',
      },
    ],
  },
  // THROWS
  {
    id: 'thr-contrast-ring',
    group: 'THROWS',
    title: 'Standing + Full Spin Ring Contrast (22 Throws)',
    locationName: 'Throws Cage & Rings',
    locationCategory: 'TRACK',
    blocks: [
      {
        eventLabel: 'Shot Put (Glide/Spin)',
        phaseOrDrill: 'Standing Throws',
        setsOrGroups: 2,
        repsPerSet: 5,
        distanceOrTarget: '5 throws / round',
        intensityOrSpec: '12 lb Shot (HS Boys)',
        recoveryLabel: '2m between throws',
        cues: 'Stay grounded on right leg before blocking left side.',
      },
      {
        eventLabel: 'Discus',
        phaseOrDrill: 'Full Throw (Tech Cue)',
        setsOrGroups: 2,
        repsPerSet: 6,
        distanceOrTarget: '6 throws / round',
        intensityOrSpec: '1.6 kg Discus (HS)',
        recoveryLabel: 'Rotate ring',
        cues: 'Wide sweep out the back; high point at release.',
      },
    ],
  },
  // MULTI
  {
    id: 'multi-combined-day1',
    group: 'MULTI',
    title: 'Combined Day-1 Prep: Hurdles + High Jump',
    locationName: 'School Track & Apron',
    locationCategory: 'TRACK',
    blocks: [
      {
        eventLabel: 'Hurdles + Shot Put',
        phaseOrDrill: 'Short Technical Block',
        setsOrGroups: 1,
        repsPerSet: 4,
        distanceOrTarget: '4x3H + 6 standing throws',
        intensityOrSpec: 'Race Spec Implements',
        recoveryLabel: '5m event transition',
      },
      {
        eventLabel: 'High Jump + 200m',
        phaseOrDrill: 'Multi Transitions',
        setsOrGroups: 1,
        repsPerSet: 6,
        distanceOrTarget: '6 HJ curves + 3x150m',
        intensityOrSpec: '85-92% Competition Cue',
        recoveryLabel: '3m between attempts',
      },
    ],
  },
];

export function computeTechnicalTotalEfforts(blocks: TechnicalWorkoutBlock[]): number {
  return blocks.reduce(
    (sum, b) => sum + Math.max(1, b.setsOrGroups) * Math.max(1, b.repsPerSet),
    0
  );
}

export function buildTechnicalBlocksSummary(
  blocks: TechnicalWorkoutBlock[],
  mode: Exclude<EventGroupPrescriptionMode, 'DISTANCE_PACE'>
): string {
  if (blocks.length === 0) return 'Technical Session';
  const parts = blocks.map((b) => {
    const setsPrefix = b.setsOrGroups > 1 ? `${b.setsOrGroups}×${b.repsPerSet}` : `${b.repsPerSet}×`;
    return `${setsPrefix} ${b.distanceOrTarget} (${b.intensityOrSpec})`;
  });
  const total = computeTechnicalTotalEfforts(blocks);
  const unit = TECHNICAL_EVENT_OPTIONS[mode].unitNoun;
  return `${parts.join(' · ')} · ${total} ${unit}`;
}

export function buildTechnicalWorkoutSyntax(blocks: TechnicalWorkoutBlock[]): string {
  const lines: string[] = ['Technical & Speed Session'];
  for (const b of blocks) {
    const setsPrefix = b.setsOrGroups > 1 ? `${b.setsOrGroups}×${b.repsPerSet}` : `${b.repsPerSet}×`;
    const cueSuffix = b.cues?.trim() ? ` — ${b.cues.trim()}` : '';
    lines.push(
      `- ${setsPrefix} ${b.eventLabel} [${b.phaseOrDrill}] · ${b.distanceOrTarget} @ ${b.intensityOrSpec} (${b.recoveryLabel})${cueSuffix}`
    );
  }
  return lines.join('\n');
}

export function estimateTechnicalDurationAndLoad(
  blocks: TechnicalWorkoutBlock[],
  mode: Exclude<EventGroupPrescriptionMode, 'DISTANCE_PACE'>
): { plannedDurationSecs: number; plannedLoad: number } {
  const totalReps = computeTechnicalTotalEfforts(blocks);
  const minsPerRep =
    mode === 'SPRINT_SPEED' || mode === 'HURDLE_RHYTHM'
      ? 4.2
      : mode === 'VAULT_SERIES'
        ? 4.5
        : mode === 'JUMP_APPROACH'
          ? 3.8
          : 2.8;
  const activeMins = Math.round(totalReps * minsPerRep);
  const warmupCooldownMins = 25;
  const totalMins = Math.max(30, Math.min(130, activeMins + warmupCooldownMins));
  const rpeLoadPerRep = mode === 'SPRINT_SPEED' || mode === 'VAULT_SERIES' ? 4.5 : 3.2;
  const plannedLoad = Math.max(28, Math.min(110, Math.round(20 + totalReps * rpeLoadPerRep)));
  return {
    plannedDurationSecs: totalMins * 60,
    plannedLoad,
  };
}
