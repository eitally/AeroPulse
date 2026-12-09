import type { CoachEventGroup, TeamMembershipRecord } from '../types.ts';
import { normalizeCoachEventGroup } from './teamOnboardingEngine.ts';

export type ExternalRosterSourcePlatform = 'ATHLETIC_NET' | 'MILESPLIT' | 'TFRRS';

export interface ExternalSchoolAthleteRecord {
  id: string;
  platform: ExternalRosterSourcePlatform;
  fullName: string;
  gradYear?: number;
  gender?: 'MEN' | 'WOMEN';
  eventGroup?: CoachEventGroup;
  bestMarkSummary?: string;
  externalUrl?: string;
}

export type ReconcileMatchConfidence =
  | 'AUTO_MATCHED'
  | 'NEEDS_REVIEW'
  | 'UNMATCHED_EXTERNAL'
  | 'LOCAL_ONLY';

export interface RosterReconcileItem {
  id: string;
  confidence: ReconcileMatchConfidence;
  score: number;
  matchReasons: string[];
  localMember?: TeamMembershipRecord;
  externalAthlete?: ExternalSchoolAthleteRecord;
}

export interface RosterReconciliationReport {
  platform: ExternalRosterSourcePlatform;
  autoMatched: RosterReconcileItem[];
  needsReview: RosterReconcileItem[];
  unmatchedExternal: RosterReconcileItem[];
  localOnly: RosterReconcileItem[];
}

const NICKNAME_GROUPS: string[][] = [
  ['alexander', 'alex', 'xander'],
  ['benjamin', 'ben', 'benny'],
  ['christopher', 'chris'],
  ['daniel', 'dan', 'danny'],
  ['elizabeth', 'liz', 'beth', 'eliza', 'ellie'],
  ['gabriel', 'gabe'],
  ['jacob', 'jake'],
  ['joshua', 'josh'],
  ['jonathan', 'jon', 'jonny'],
  ['joseph', 'joe', 'joey'],
  ['katherine', 'kate', 'katie', 'kathy', 'kat'],
  ['madeline', 'maddie', 'madelyn'],
  ['matthew', 'matt'],
  ['michael', 'mike'],
  ['nicholas', 'nick'],
  ['rebecca', 'becca', 'becky'],
  ['samuel', 'sam', 'sammy'],
  ['william', 'will', 'bill', 'billy', 'liam'],
  ['zachary', 'zach', 'zack'],
];

const CANONICAL_FIRST_NAME_MAP = new Map<string, string>();
for (const group of NICKNAME_GROUPS) {
  const root = group[0];
  for (const alias of group) {
    CANONICAL_FIRST_NAME_MAP.set(alias, root);
  }
}

export function normalizeAthletePersonName(raw: string): {
  full: string;
  first: string;
  canonicalFirst: string;
  last: string;
} {
  let s = String(raw || '')
    .trim()
    .replace(/[’']/g, '')
    .replace(/\b(jr\.?|sr\.?|ii|iii|iv)\b/gi, '')
    .trim();

  if (s.includes(',')) {
    const [lastPart, firstPart] = s.split(',').map((p) => p.trim());
    if (lastPart && firstPart) {
      s = `${firstPart} ${lastPart}`;
    }
  }

  const tokens = s
    .toLowerCase()
    .replace(/[^a-z\s-]/g, ' ')
    .replace(/-/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  const first = tokens[0] || '';
  const last = tokens.length > 1 ? tokens[tokens.length - 1] : '';
  const canonicalFirst = CANONICAL_FIRST_NAME_MAP.get(first) || first;

  return {
    full: `${first} ${last}`.trim(),
    first,
    canonicalFirst,
    last,
  };
}

function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const dp: number[] = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] =
        a[i - 1] === b[j - 1]
          ? prev
          : 1 + Math.min(prev, dp[j], dp[j - 1]);
      prev = tmp;
    }
  }
  return dp[b.length];
}

function stringSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const maxLen = Math.max(a.length, b.length);
  return 1 - levenshteinDistance(a, b) / maxLen;
}

export function inferExternalEventGroup(rawEvent?: string): CoachEventGroup | undefined {
  const s = String(rawEvent || '').toLowerCase();
  if (!s) return undefined;
  if (/\bpole\s*vault\b|\bpv\b/.test(s)) return 'POLE_VAULT';
  if (/\bshot\b|\bdiscus\b|\bjav|\bhammer\b|\bweight throw\b/.test(s)) return 'THROWS';
  if (/\blong jump\b|\btriple jump\b|\bhigh jump\b|\blj\b|\btj\b|\bhj\b/.test(s)) return 'JUMPS';
  if (/\bhurdle\b|\b100h\b|\b110h\b|\b300h\b|\b400h\b/.test(s)) return 'HURDLES';
  if (/\bdec\b|\bhept\b|\bpent\b|\bmulti\b/.test(s)) return 'MULTI';
  if (/\b100m\b|\b200m\b|\b400m\b|\b60m\b|\b4x1/.test(s)) return 'SPRINTS';
  if (/\b800m\b|\b1500m\b|\b1600m\b|\bmile\b/.test(s)) return 'MID_DISTANCE';
  if (/\b3000m\b|\b3200m\b|\b5000m\b|\b5k\b|\bxc\b|\bcross country\b/.test(s)) return 'DISTANCE';
  return normalizeCoachEventGroup(rawEvent) ?? undefined;
}

/**
 * Parses pasted or CSV rosters copied from Athletic.net, MileSplit, or TFRRS:
 * supports comma/tab separated rows such as:
 *   "Maya Chen, 2027, 1600m 5:14.2, https://www.athletic.net/athlete/123"
 *   "Alvarez, Lucas | 2026 | 800m 1:58.4"
 */
export function parseExternalSchoolRosterInput(
  rawText: string,
  platform: ExternalRosterSourcePlatform
): ExternalSchoolAthleteRecord[] {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const out: ExternalSchoolAthleteRecord[] = [];
  const seen = new Set<string>();

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];
    if (idx === 0 && /athlete|name/i.test(line) && /grad|year|event|mark/i.test(line)) {
      continue;
    }

    // Handle "Last, First, 2027..." vs regular CSV "Maya Chen, 2027..."
    const cols = line.includes('|') || line.includes('\t')
      ? line.split(/\||\t/).map((c) => c.trim())
      : line.split(',').map((c) => c.trim());

    let rawName = cols[0] || '';
    let restCols = cols.slice(1);
    if (
      cols.length >= 2 &&
      !line.includes('|') &&
      !line.includes('\t') &&
      /^[A-Za-z'-]+$/.test(cols[0]) &&
      /^[A-Za-z'-]+(?:\s+[A-Za-z.'-]+)?$/.test(cols[1]) &&
      !/^\d{4}$/.test(cols[1])
    ) {
      rawName = `${cols[1]} ${cols[0]}`.trim();
      restCols = cols.slice(2);
    }

    if (!rawName || rawName.length < 2) continue;

    let gradYear: number | undefined;
    let gender: 'MEN' | 'WOMEN' | undefined;
    let externalUrl: string | undefined;
    const markParts: string[] = [];

    for (const token of restCols) {
      if (!token) continue;
      if (/^20[2-3]\d$/.test(token)) {
        gradYear = Number(token);
      } else if (/^(fr|freshman)$/i.test(token)) {
        gradYear = new Date().getFullYear() + 3;
      } else if (/^(so|sophomore)$/i.test(token)) {
        gradYear = new Date().getFullYear() + 2;
      } else if (/^(jr|junior)$/i.test(token)) {
        gradYear = new Date().getFullYear() + 1;
      } else if (/^(sr|senior)$/i.test(token)) {
        gradYear = new Date().getFullYear();
      } else if (/^(f|w|female|women|girls)$/i.test(token)) {
        gender = 'WOMEN';
      } else if (/^(m|male|men|boys)$/i.test(token)) {
        gender = 'MEN';
      } else if (/^https?:\/\//i.test(token)) {
        externalUrl = token;
      } else {
        markParts.push(token);
      }
    }

    const bestMarkSummary = markParts.join(' · ') || undefined;
    const eventGroup = inferExternalEventGroup(bestMarkSummary);
    const dedupKey = `${rawName.toLowerCase()}|${gradYear || ''}`;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);

    out.push({
      id: `ext-${platform.toLowerCase()}-${idx + 1}`,
      platform,
      fullName: rawName,
      ...(gradYear ? { gradYear } : {}),
      ...(gender ? { gender } : {}),
      ...(eventGroup ? { eventGroup } : {}),
      ...(bestMarkSummary ? { bestMarkSummary } : {}),
      ...(externalUrl ? { externalUrl } : {}),
    });
  }

  return out;
}

/**
 * Reconciles manually added / CSV imported MeetReady athletes against an official school list
 * from Athletic.net, MileSplit, or TFRRS, preventing duplicate athletes and proposing merges.
 */
export function reconcileRosterWithExternalAthletes(
  existingMembers: TeamMembershipRecord[],
  externalAthletes: ExternalSchoolAthleteRecord[],
  platform: ExternalRosterSourcePlatform = 'ATHLETIC_NET'
): RosterReconciliationReport {
  const athleteMembers = existingMembers.filter(
    (m) => m.role === 'ATHLETE' && m.status !== 'REVOKED'
  );

  const usedMemberIds = new Set<string>();
  const autoMatched: RosterReconcileItem[] = [];
  const needsReview: RosterReconcileItem[] = [];
  const unmatchedExternal: RosterReconcileItem[] = [];

  for (const ext of externalAthletes) {
    const extNorm = normalizeAthletePersonName(ext.fullName);
    let bestMember: TeamMembershipRecord | null = null;
    let bestScore = 0;
    let bestReasons: string[] = [];

    for (const mem of athleteMembers) {
      if (usedMemberIds.has(mem.membershipId)) continue;
      const memName = mem.invitedName || '';
      const memNorm = normalizeAthletePersonName(memName);

      const reasons: string[] = [];
      let score = 0;

      if (memNorm.full === extNorm.full) {
        score = 0.96;
        reasons.push('Exact name match');
      } else if (
        memNorm.last &&
        memNorm.last === extNorm.last &&
        memNorm.canonicalFirst === extNorm.canonicalFirst
      ) {
        score = 0.92;
        reasons.push(`Nickname/variant match (${memNorm.first} ↔ ${extNorm.first})`);
      } else {
        const lastSim = stringSimilarity(memNorm.last, extNorm.last);
        const firstSim = stringSimilarity(memNorm.canonicalFirst, extNorm.canonicalFirst);
        score = lastSim * 0.58 + firstSim * 0.42;
        if (lastSim >= 0.85) reasons.push('Last name match');
        if (firstSim >= 0.78) reasons.push('Similar first name');
      }

      if (ext.gradYear && mem.graduationYear) {
        if (ext.gradYear === mem.graduationYear) {
          score = Math.min(1, score + 0.04);
          reasons.push(`Class ${ext.gradYear}`);
        } else if (Math.abs(ext.gradYear - mem.graduationYear) >= 2) {
          score -= 0.15;
        }
      }
      if (ext.eventGroup && mem.eventGroup && ext.eventGroup === mem.eventGroup) {
        score = Math.min(1, score + 0.03);
        reasons.push(ext.eventGroup);
      }

      if (score > bestScore) {
        bestScore = score;
        bestMember = mem;
        bestReasons = reasons;
      }
    }

    if (bestMember && bestScore >= 0.9) {
      usedMemberIds.add(bestMember.membershipId);
      autoMatched.push({
        id: `rec-${ext.id}-${bestMember.membershipId}`,
        confidence: 'AUTO_MATCHED',
        score: Number(bestScore.toFixed(2)),
        matchReasons: bestReasons,
        localMember: bestMember,
        externalAthlete: ext,
      });
    } else if (bestMember && bestScore >= 0.72) {
      usedMemberIds.add(bestMember.membershipId);
      needsReview.push({
        id: `rec-${ext.id}-${bestMember.membershipId}`,
        confidence: 'NEEDS_REVIEW',
        score: Number(bestScore.toFixed(2)),
        matchReasons: bestReasons.length > 0 ? bestReasons : ['Fuzzy name candidate'],
        localMember: bestMember,
        externalAthlete: ext,
      });
    } else {
      unmatchedExternal.push({
        id: `rec-${ext.id}`,
        confidence: 'UNMATCHED_EXTERNAL',
        score: Number(bestScore.toFixed(2)),
        matchReasons: [`Not yet on MeetReady roster (${platform})`],
        externalAthlete: ext,
      });
    }
  }

  const localOnly: RosterReconcileItem[] = athleteMembers
    .filter((m) => !usedMemberIds.has(m.membershipId))
    .map((m) => ({
      id: `local-${m.membershipId}`,
      confidence: 'LOCAL_ONLY',
      score: 0,
      matchReasons: ['Manual/CSV athlete missing from external list'],
      localMember: m,
    }));

  return {
    platform,
    autoMatched,
    needsReview,
    unmatchedExternal,
    localOnly,
  };
}
