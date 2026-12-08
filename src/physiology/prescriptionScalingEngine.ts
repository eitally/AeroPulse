import type {
  EditableWorkoutBlock,
  WorkoutBlockTypeId,
} from '../components/today/TodayWorkoutBlockEditor';

export type TimeBudgetSelection = 'PLAN' | 30 | 45 | 60;

export interface PrescriptionAdaptationReceipt {
  isAdapted: boolean;
  originalSummary: string;
  adaptedSummary: string;
  whyReason: string;
  trigger: 'BIKE_SWAP' | 'TIME_FIT' | 'HEAT' | 'GUARDRAIL_ADVISORY' | 'NONE';
}

const WORK_TYPES = new Set<WorkoutBlockTypeId>(['z3', 'z4', 'z5', 'sprint']);

function cloneBlock(b: EditableWorkoutBlock, mins: number, idxSuffix: string): EditableWorkoutBlock {
  return {
    ...b,
    uid: `${b.uid}-${idxSuffix}`,
    mins: Math.max(1, Math.round(mins)),
  };
}

export function summarizeCompactPrescription(
  blocks: EditableWorkoutBlock[],
  fallbackTitle: string
): string {
  const totalMins = blocks.reduce((acc, b) => acc + b.mins, 0);
  const workBlocks = blocks.filter((b) => WORK_TYPES.has(b.type));
  if (workBlocks.length >= 2) {
    const first = workBlocks[0];
    const allSame = workBlocks.every((w) => w.type === first.type && w.mins === first.mins);
    const zoneLabel =
      first.type === 'z4'
        ? 'Threshold'
        : first.type === 'z5'
          ? 'VO2max'
          : first.type === 'z3'
            ? 'Tempo'
            : 'Fast';
    if (allSame) {
      return `${workBlocks.length} × ${first.mins}m ${zoneLabel} (${totalMins}m)`;
    }
  }
  return `${fallbackTitle} (${totalMins}m)`;
}

/**
 * Proportionally scales a structured workout's blocks to an athlete's available time window
 * (JOIN-style Time-Fit) while keeping target zone intensities 100% intact.
 */
export function scaleBlocksToTimeBudget(
  baseBlocks: EditableWorkoutBlock[],
  targetMins: number
): EditableWorkoutBlock[] {
  if (baseBlocks.length === 0 || targetMins <= 0) return baseBlocks;
  const baseTotal = baseBlocks.reduce((acc, b) => acc + b.mins, 0);
  if (Math.abs(baseTotal - targetMins) <= 2) {
    return baseBlocks.map((b) => ({ ...b }));
  }

  const ratio = targetMins / Math.max(1, baseTotal);
  const firstIsWarm = baseBlocks[0]?.type === 'warmup';
  const lastIsCool = baseBlocks.length > 1 && baseBlocks[baseBlocks.length - 1]?.type === 'cooldown';

  const warmOrig = firstIsWarm ? baseBlocks[0].mins : 0;
  const coolOrig = lastIsCool ? baseBlocks[baseBlocks.length - 1].mins : 0;

  const warmMinFloor = targetMins <= 32 ? 5 : 8;
  const warmMaxCap = targetMins <= 35 ? 9 : 15;
  const coolMinFloor = targetMins <= 32 ? 4 : 5;
  const coolMaxCap = targetMins <= 35 ? 6 : 10;

  const nextWarm = firstIsWarm
    ? Math.min(warmMaxCap, Math.max(warmMinFloor, Math.round(warmOrig * ratio)))
    : 0;
  const nextCool = lastIsCool
    ? Math.min(coolMaxCap, Math.max(coolMinFloor, Math.round(coolOrig * ratio)))
    : 0;

  const coreStart = firstIsWarm ? 1 : 0;
  const coreEnd = lastIsCool ? baseBlocks.length - 1 : baseBlocks.length;
  const coreBlocks = baseBlocks.slice(coreStart, coreEnd);
  const mainBudget = Math.max(10, targetMins - nextWarm - nextCool);

  // Detect repeating [work, recovery] interval structure
  const workIndices = coreBlocks
    .map((b, idx) => (WORK_TYPES.has(b.type) ? idx : -1))
    .filter((idx) => idx >= 0);

  const result: EditableWorkoutBlock[] = [];
  if (firstIsWarm) {
    result.push(cloneBlock(baseBlocks[0], nextWarm, 'tfw'));
  }

  if (workIndices.length >= 2) {
    const sampleWork = coreBlocks[workIndices[0]];
    const maybeRec = coreBlocks[workIndices[0] + 1];
    const recBlock: EditableWorkoutBlock =
      maybeRec && !WORK_TYPES.has(maybeRec.type)
        ? maybeRec
        : {
            uid: 'tf-rec',
            type: 'z2',
            mins: 2,
          };

    let unitWorkMins = sampleWork.mins;
    const unitRecMins = Math.max(1, recBlock.mins);
    // If single work rep is huge (e.g. 2x15m) and budget is 30m, trim rep length cleanly
    if (unitWorkMins * 2 + unitRecMins > mainBudget && unitWorkMins >= 6) {
      unitWorkMins = Math.max(3, Math.floor((mainBudget - unitRecMins) / 2));
    }

    const cycle = unitWorkMins + unitRecMins;
    const reps = Math.max(
      1,
      Math.min(12, Math.floor((mainBudget + unitRecMins) / Math.max(2, cycle)))
    );

    let usedMain = 0;
    for (let r = 0; r < reps; r++) {
      result.push(cloneBlock(sampleWork, unitWorkMins, `w${r}`));
      usedMain += unitWorkMins;
      if (r < reps - 1) {
        result.push(cloneBlock(recBlock, unitRecMins, `r${r}`));
        usedMain += unitRecMins;
      }
    }

    const leftover = mainBudget - usedMain;
    if (leftover >= 2) {
      result.push({
        uid: 'tf-z2-tail',
        type: 'z2',
        mins: leftover,
      });
    } else if (leftover === 1 && result.length > 0) {
      result[0] = { ...result[0], mins: result[0].mins + 1 };
    }
  } else if (coreBlocks.length > 0) {
    const coreSum = Math.max(1, coreBlocks.reduce((acc, b) => acc + b.mins, 0));
    let allocated = 0;
    coreBlocks.forEach((b, idx) => {
      const m =
        idx === coreBlocks.length - 1
          ? Math.max(2, mainBudget - allocated)
          : Math.max(2, Math.round((b.mins / coreSum) * mainBudget));
      allocated += m;
      result.push(cloneBlock(b, m, `c${idx}`));
    });
  } else if (result.length > 0) {
    result[0] = { ...result[0], mins: targetMins - nextCool };
  }

  if (lastIsCool) {
    const currentSum = result.reduce((acc, b) => acc + b.mins, 0);
    const exactCool = Math.max(3, targetMins - currentSum);
    result.push(cloneBlock(baseBlocks[baseBlocks.length - 1], exactCool, 'tfc'));
  }

  return result;
}

/**
 * IntervalCoach-inspired transparent rationale builder ("Every change comes with the reason").
 */
export function buildPrescriptionAdaptationReceipt(params: {
  baseBlocks: EditableWorkoutBlock[];
  activeBlocks: EditableWorkoutBlock[];
  baseTitle: string;
  prescribedRunTitle: string;
  timeBudget: TimeBudgetSelection;
  loadedBikeAlternative: boolean;
  shouldOfferBikeAlternative: boolean;
  impactAcwr: number;
  readinessScore: number;
  isHotWeather: boolean;
  plainLanguageMode?: boolean;
}): PrescriptionAdaptationReceipt {
  const {
    baseBlocks,
    activeBlocks,
    baseTitle,
    prescribedRunTitle,
    timeBudget,
    loadedBikeAlternative,
    shouldOfferBikeAlternative,
    impactAcwr,
    readinessScore,
    isHotWeather,
    plainLanguageMode = false,
  } = params;

  const baseMins = baseBlocks.reduce((acc, b) => acc + b.mins, 0);
  const activeMins = activeBlocks.reduce((acc, b) => acc + b.mins, 0);

  if (loadedBikeAlternative) {
    return {
      isAdapted: true,
      trigger: 'BIKE_SWAP',
      originalSummary: `${prescribedRunTitle}`,
      adaptedSummary: `Easy Aerobic Bike (${activeMins}m)`,
      whyReason: plainLanguageMode
        ? `Energy is ${readinessScore}%, so zero-impact cycling protects tired lower legs while keeping aerobic fitness.`
        : `7d leg impact is ${impactAcwr.toFixed(2)}× normal while engine is ${readinessScore}% — swapped to zero-impact Z2 aerobic spin.`,
    };
  }

  if (timeBudget !== 'PLAN' && Math.abs(activeMins - baseMins) >= 2) {
    const orig = summarizeCompactPrescription(baseBlocks, baseTitle);
    const adapted = summarizeCompactPrescription(activeBlocks, baseTitle);
    return {
      isAdapted: true,
      trigger: 'TIME_FIT',
      originalSummary: orig,
      adaptedSummary: adapted,
      whyReason: `Scaled to ${timeBudget}m window — preserved target zone stimulus while trimming ${Math.abs(baseMins - activeMins)}m volume.`,
    };
  }

  if (isHotWeather) {
    const orig = summarizeCompactPrescription(baseBlocks, baseTitle);
    return {
      isAdapted: true,
      trigger: 'HEAT',
      originalSummary: `${orig} @ 64°F`,
      adaptedSummary: `${orig} (+4% heat pace)`,
      whyReason: 'Adjusted target paces +4% for 84°F thermal strain so heart rate stays inside the prescribed metabolic zone.',
    };
  }

  if (shouldOfferBikeAlternative && impactAcwr >= 1.35) {
    return {
      isAdapted: false,
      trigger: 'GUARDRAIL_ADVISORY',
      originalSummary: summarizeCompactPrescription(baseBlocks, baseTitle),
      adaptedSummary: `45m Z2 Bike or 45m Time-Fit option`,
      whyReason: plainLanguageMode
        ? `Your engine is ready (${readinessScore}%), though 7-day leg impact is elevated — tap 45m to trim volume or Load Bike below.`
        : `Engine is ${readinessScore}%, while 7d leg impact is ${impactAcwr.toFixed(2)}× — consider 45m Time-Fit or zero-impact Bike swap below.`,
    };
  }

  return {
    isAdapted: false,
    trigger: 'NONE',
    originalSummary: '',
    adaptedSummary: '',
    whyReason: '',
  };
}
