import type { PlannedWorkoutEvent, TeamMemberRole, TeamProgramDiscipline } from '../../types';
import { formatSessionLogisticsLine } from '../../utils/workoutScheduleUtils';

export interface CalendarRoleMode {
  isParentMode: boolean;
  isSchoolAthleteMode: boolean;
  isSimpleReadOnlyMode: boolean;
  timerButtonLabel: string;
}

export function resolveCalendarRoleMode(params: {
  sessionIsParentMode?: boolean;
  sessionIsSchoolAthleteMode?: boolean;
  hasSessionContext: boolean;
  activeTeamRole?: TeamMemberRole | null;
  programDiscipline?: TeamProgramDiscipline | null;
}): CalendarRoleMode {
  const isParentMode = params.hasSessionContext
    ? Boolean(params.sessionIsParentMode)
    : params.activeTeamRole === 'PARENT_FOLLOWER';
  const isSchoolAthleteMode = params.hasSessionContext
    ? !isParentMode && Boolean(params.sessionIsSchoolAthleteMode)
    : !isParentMode && params.activeTeamRole === 'ATHLETE';
  const isSimpleReadOnlyMode = isParentMode || isSchoolAthleteMode;
  const timerButtonLabel = isSimpleReadOnlyMode
    ? 'Live Timer'
    : params.programDiscipline === 'CROSS_COUNTRY'
      ? 'Practice Timer'
      : 'Stopwatch';

  return {
    isParentMode,
    isSchoolAthleteMode,
    isSimpleReadOnlyMode,
    timerButtonLabel,
  };
}

/**
 * Strips physiology / coaching acronyms from high school athlete & parent copy
 * while preserving the workout's actual structure and distances.
 */
export function plainEnglishRunningCopy(raw: string): string {
  if (!raw) return '';
  return raw
    // "4 x 6m Threshold Tempo + 2m Float" -> "4 × 6 min Tempo"
    .replace(
      /\b(\d+)\s*[x×]\s*(\d+(?:\.\d+)?)m\s+Threshold\s+Tempo(?:\s*\+\s*\d+(?:\.\d+)?m\s+Float)?/gi,
      (_m, reps: string, dur: string) =>
        Number(dur) <= 60 ? `${reps} × ${dur} min Tempo` : `${reps} × ${dur}m Tempo`
    )
    // Only convert short duration intervals (<= 60) to "min"; keep track distances (100m..10000m) as "m".
    .replace(/\b(\d+)\s*[x×]\s*(\d+(?:\.\d+)?)m\b/gi, (_m, reps: string, val: string) =>
      Number(val) <= 60 ? `${reps} × ${val} min` : `${reps} × ${val}m`
    )
    .replace(
      /\b(\d+(?:\.\d+)?)m\s+(Threshold\s+Tempo|Tempo|Easy|Jog|Float|Recovery|Warmup|Warm-up|Cooldown|Cool-down|Rest)\b/gi,
      (_m, val: string, label: string) =>
        Number(val) <= 60 ? `${val} min ${label}` : `${val}m ${label}`
    )
    .replace(/\bThreshold\s+Tempo\b/gi, 'Tempo')
    .replace(/\s*\(?\bCV\s*pace\b\)?/gi, '')
    .replace(/\s+\bCV\b(?=\s|$|[+·,.;:)])/gi, '')
    .replace(/\s*\(?\bDaniels\s*I-?pace\b\)?/gi, '')
    .replace(/\b5K\s*\/\s*VO2\s*(?:max)?\s*Effort\b/gi, 'Fast 5K Effort')
    .replace(/\s*\(?\bVO2\s*max\b\)?/gi, '')
    .replace(/\s*\(\s*zero[- ]impact\s*\)/gi, '')
    .replace(/\s*[,;·-]?\s*zero\s+tibial\s+impact\b/gi, '')
    .replace(/\s*[,;·-]?\s*zero[- ]impact\b/gi, '')
    .replace(/\s*\(?\b90\s*[–-]\s*95\s*rpm\b\)?/gi, '')
    .replace(/\bZ2\/Z3\s+marathon\s+effort\b/gi, 'steady effort')
    .replace(/\bZ[1-6]\s*\/\s*Z[1-6]\b/gi, 'easy')
    .replace(/\s*\(\s*[/·,;\s-]*\s*\)/g, '')
    .replace(/\s+[/·,;]\s*$/g, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([,.;:])/g, '$1')
    .replace(/^[·,;\s-]+|[·,;\s-]+$/g, '')
    .trim();
}

export function formatSimpleCalendarEventSubtitle(ev: PlannedWorkoutEvent): string {
  const logistics = formatSessionLogisticsLine(ev);
  if (logistics) return logistics;
  const isMeet = /\b(meet|invitational|dual|championship|race)\b/i.test(ev.name || '');
  return isMeet ? 'Meet / Race' : ev.sportCategory;
}
