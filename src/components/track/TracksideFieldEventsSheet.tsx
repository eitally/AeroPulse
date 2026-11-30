import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  ClipboardText,
  Download,
  Flame,
  Target,
  WifiOff,
} from '../icons/PhosphorIcons';
import {
  FIELD_EVENT_CATALOG,
  advanceFlightToFinals,
  computeHorizontalFlightStandings,
  computeMultiEventScore,
  evaluateVerticalFlightAthlete,
  formatBarHeightForUnit,
  formatFieldMark,
  formatFieldMarkDual,
  formatFieldMarkImperial,
  getFieldEventSpec,
  parseFieldMarkToMeters,
  raiseBarHeight,
  rankVerticalFlight,
  summarizeFieldSeries,
} from '../../physiology/fieldEventsEngine';
import {
  countPendingFieldOutboxEntries,
  enqueueFieldOutboxBatch,
  flushFieldOutbox,
  overlayPendingFieldOutboxOnTeams,
} from '../../utils/fieldEventsOutbox';
import {
  TeamLifecycleApiError,
  fetchTeamFieldMarksApi,
  recordTeamFieldMarksApi,
  type RecordTeamFieldMarkEntryInput,
} from '../../utils/teamLifecycleApi';
import type {
  CoachComplexityTier,
  CoachEventGroup,
  ConnectedAthleteRecord,
  DistanceUnit,
  FieldEventCode,
  FieldEventLogRecord,
  FieldTrialEntry,
  TeamSummaryWithRole,
} from '../../types';
import { buildFieldFlightSheetCsv } from '../../utils/coachCopy';
import { ActionTooltip } from '../ui/ActionTooltip';
import {
  FieldFlightCardsBoard,
  formatTrialChip,
  type AthleteFlightSummaryView,
  type FlightAthleteOption,
  type HorizontalTrialDraft,
} from './FieldFlightCardsBoard';
import { FieldVerticalFlightPanel } from './FieldVerticalFlightPanel';

export interface TracksideFieldEventsSheetProps {
  activeTeam: TeamSummaryWithRole | null;
  myTeams: TeamSummaryWithRole[];
  rosterAthletes: ConnectedAthleteRecord[];
  allowedEventGroups?: CoachEventGroup[];
  defaultEventGroup?: CoachEventGroup;
  distanceUnit?: DistanceUnit;
  complexityTier?: CoachComplexityTier;
  /** Controlled sync props from Meet Day Console or Today's Practice */
  externalEventCode?: FieldEventCode;
  externalFlightAthletes?: Array<{
    membershipId?: string;
    athleteName: string;
    seedMark?: string;
  }>;
  externalMeetContext?: {
    meetTitle: string;
    meetDate: string;
    flightLabel?: string;
    isCompetition?: boolean;
  };
  onTeamsUpdated: (teams: TeamSummaryWithRole[], activeId?: string) => void;
}

/**
 * Parses natural spoken trackside phrases like "21 feet 6 inches", "21' 4.5", "6.55 meters",
 * "foul", "pass", "clear", or "miss".
 */
function parseSpokenFieldInput(rawTranscript: string): {
  kind: 'MARK' | 'FOUL' | 'PASS' | 'CLEAR' | 'MISS';
  value?: string;
} | null {
  const s = rawTranscript.trim().toLowerCase();
  if (!s) return null;
  if (/\bfoul\b|\bscratch\b/.test(s)) return { kind: 'FOUL' };
  if (/\bpass\b/.test(s)) return { kind: 'PASS' };
  if (/\bclear(?:ed)?\b|\bmade\b/.test(s)) return { kind: 'CLEAR' };
  if (/\bmiss(?:ed)?\b/.test(s)) return { kind: 'MISS' };
  const ftIn = s.match(
    /(\d{1,3})\s*(?:feet|foot|ft|')\s*(?:(\d{1,2}(?:\.\d+)?)\s*(?:inches|inch|in|")?)?/i
  );
  if (ftIn) {
    const ft = ftIn[1];
    const inches = ftIn[2] || '0';
    return { kind: 'MARK', value: `${ft}' ${inches}"` };
  }
  const metric = s.match(/(\d{1,2}\.\d{1,2})\s*(?:meters?|m\b)?/i);
  if (metric) return { kind: 'MARK', value: `${metric[1]}m` };
  return null;
}

const VALID_FIELD_CODES = new Set<FieldEventCode>(FIELD_EVENT_CATALOG.map((e) => e.code));

const MULTI_DISCIPLINES: Record<
  'DEC' | 'HEPT' | 'PENT_F' | 'PENT_M',
  Array<{ key: string; label: string; kind: 'TIME' | 'MARK'; placeholder: string }>
> = {
  DEC: [
    { key: '100m', label: '100m (s)', kind: 'TIME', placeholder: '11.20' },
    { key: 'LJ', label: 'LJ (m or ft-in)', kind: 'MARK', placeholder: "22' 4\"" },
    { key: 'SP', label: 'SP', kind: 'MARK', placeholder: "42' 6\"" },
    { key: 'HJ', label: 'HJ', kind: 'MARK', placeholder: "6' 2\"" },
    { key: '400m', label: '400m (s)', kind: 'TIME', placeholder: '50.80' },
    { key: '110mH', label: '110mH (s)', kind: 'TIME', placeholder: '15.10' },
    { key: 'DISCUS', label: 'Discus', kind: 'MARK', placeholder: "130' 0\"" },
    { key: 'PV', label: 'PV', kind: 'MARK', placeholder: "13' 6\"" },
    { key: 'JAVELIN', label: 'Javelin', kind: 'MARK', placeholder: "160' 0\"" },
    { key: '1500m', label: '1500m (s)', kind: 'TIME', placeholder: '282.0' },
  ],
  HEPT: [
    { key: '100mH', label: '100mH (s)', kind: 'TIME', placeholder: '14.60' },
    { key: 'HJ', label: 'HJ', kind: 'MARK', placeholder: "5' 6\"" },
    { key: 'SP', label: 'SP', kind: 'MARK', placeholder: "36' 2\"" },
    { key: '200m', label: '200m (s)', kind: 'TIME', placeholder: '25.40' },
    { key: 'LJ', label: 'LJ', kind: 'MARK', placeholder: "18' 4\"" },
    { key: 'JAVELIN', label: 'Javelin', kind: 'MARK', placeholder: "118' 0\"" },
    { key: '800m', label: '800m (s)', kind: 'TIME', placeholder: '142.0' },
  ],
  PENT_F: [
    { key: '60mH', label: '60mH (s)', kind: 'TIME', placeholder: '8.95' },
    { key: 'HJ', label: 'HJ', kind: 'MARK', placeholder: "5' 5\"" },
    { key: 'SP', label: 'SP', kind: 'MARK', placeholder: "35' 0\"" },
    { key: 'LJ', label: 'LJ', kind: 'MARK', placeholder: "18' 0\"" },
    { key: '800m', label: '800m (s)', kind: 'TIME', placeholder: '145.0' },
  ],
  PENT_M: [
    { key: 'LJ', label: 'LJ', kind: 'MARK', placeholder: "21' 6\"" },
    { key: 'JAVELIN', label: 'Javelin', kind: 'MARK', placeholder: "155' 0\"" },
    { key: '200m', label: '200m (s)', kind: 'TIME', placeholder: '22.80' },
    { key: 'DISCUS', label: 'Discus', kind: 'MARK', placeholder: "122' 0\"" },
    { key: '1500m', label: '1500m (s)', kind: 'TIME', placeholder: '285.0' },
  ],
};

function todayLocalIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function createEmptyTrials(count = 3): HorizontalTrialDraft[] {
  return Array.from({ length: count }, (_, idx) => ({
    raw: '',
    windRaw: '',
    outcome: 'MARK' as const,
    round: idx >= 3 ? ('FINAL' as const) : ('PRELIM' as const),
  }));
}

function defaultBarRaw(code: FieldEventCode, unit: DistanceUnit): string {
  if (unit === 'km') return code === 'PV' ? '3.80m' : '1.78m';
  return code === 'PV' ? "12' 6\"" : "5' 10\"";
}

function buildAttemptsFromDrafts(drafts: HorizontalTrialDraft[]): FieldTrialEntry[] {
  return drafts.map((t, idx) => {
    const parsed = t.outcome === 'MARK' ? parseFieldMarkToMeters(t.raw) : null;
    const windStr = t.windRaw.trim();
    const windParsed = windStr !== '' ? Number(windStr) : NaN;
    return {
      attemptNumber: idx + 1,
      outcome: t.outcome,
      ...(parsed !== null ? { markMeters: parsed } : {}),
      ...(Number.isFinite(windParsed) ? { windMps: Number(windParsed.toFixed(2)) } : {}),
      ...(t.round ? { round: t.round } : {}),
    };
  });
}

function computeMultiScoreForMap(
  eventCode: FieldEventCode,
  multiGender: 'F' | 'M',
  rawMap: Record<string, string>
): { totalPoints: number; breakdown: Record<string, number> } {
  const key =
    eventCode === 'DEC'
      ? 'DEC'
      : eventCode === 'HEPT'
        ? 'HEPT'
        : multiGender === 'M'
          ? 'PENT_M'
          : 'PENT_F';
  const marks: Partial<Record<string, number>> = {};
  for (const d of MULTI_DISCIPLINES[key]) {
    const raw = (rawMap[d.key] || '').trim();
    if (!raw) continue;
    if (d.kind === 'TIME') {
      const secs = Number(raw);
      if (Number.isFinite(secs) && secs > 0) marks[d.key] = secs;
    } else {
      const meters = parseFieldMarkToMeters(raw);
      if (meters !== null) marks[d.key] = meters;
    }
  }
  return computeMultiEventScore(
    eventCode as 'PENT' | 'HEPT' | 'DEC',
    multiGender,
    marks
  );
}

export const TracksideFieldEventsSheet: React.FC<TracksideFieldEventsSheetProps> = ({
  activeTeam,
  myTeams,
  rosterAthletes,
  allowedEventGroups,
  defaultEventGroup,
  distanceUnit = 'mi',
  complexityTier,
  externalEventCode,
  externalFlightAthletes,
  externalMeetContext,
  onTeamsUpdated,
}) => {
  const [unit, setUnit] = useState<DistanceUnit>(distanceUnit);
  useEffect(() => {
    setUnit(distanceUnit);
  }, [distanceUnit]);

  const [eventCode, setEventCode] = useState<FieldEventCode>(
    externalEventCode && VALID_FIELD_CODES.has(externalEventCode)
      ? externalEventCode
      : defaultEventGroup === 'POLE_VAULT'
        ? 'PV'
        : defaultEventGroup === 'THROWS'
          ? 'SP'
          : defaultEventGroup === 'MULTI'
            ? 'DEC'
            : 'LJ'
  );
  useEffect(() => {
    if (externalEventCode && VALID_FIELD_CODES.has(externalEventCode)) {
      setEventCode(externalEventCode);
      const nextSpec = getFieldEventSpec(externalEventCode);
      if (nextSpec.mode === 'VERTICAL') {
        setBarHeightRaw(defaultBarRaw(externalEventCode, distanceUnit));
      }
      if (nextSpec.mode === 'THROW' && nextSpec.implementPresets?.length) {
        setImplementSpec(nextSpec.implementPresets[0]);
      }
      return;
    }
    if (defaultEventGroup === 'POLE_VAULT') {
      setEventCode('PV');
      setBarHeightRaw(defaultBarRaw('PV', distanceUnit));
    } else if (defaultEventGroup === 'THROWS') setEventCode('SP');
    else if (defaultEventGroup === 'JUMPS') setEventCode('LJ');
    else if (defaultEventGroup === 'MULTI') setEventCode('DEC');
  }, [externalEventCode, defaultEventGroup, distanceUnit]);

  const spec = useMemo(() => getFieldEventSpec(eventCode), [eventCode]);

  const eligibleRoster = useMemo<FlightAthleteOption[]>(() => {
    const teamMembers = (activeTeam?.memberships || [])
      .filter(
        (m) =>
          m.role === 'ATHLETE' &&
          m.status !== 'REVOKED' &&
          m.status !== 'ALUMNI'
      )
      .map((m) => ({
        id: m.membershipId,
        membershipId: m.membershipId,
        name: m.invitedName,
        eventGroup: m.eventGroup || null,
        squadGroup: m.squadGroup,
      }));
    if (teamMembers.length > 0) {
      if (allowedEventGroups && allowedEventGroups.length > 0) {
        const scoped = teamMembers.filter(
          (m) => !m.eventGroup || allowedEventGroups.includes(m.eventGroup)
        );
        return scoped.length > 0 ? scoped : teamMembers;
      }
      return teamMembers;
    }
    return rosterAthletes.map((a) => ({
      id: a.id,
      name: a.name,
      eventGroup: a.eventGroup || null,
    }));
  }, [activeTeam?.memberships, allowedEventGroups, rosterAthletes]);

  const [walkOnAthletes, setWalkOnAthletes] = useState<FlightAthleteOption[]>([]);
  const [selectedFlightIds, setSelectedFlightIds] = useState<string[] | null>(null);
  const [flightOrderOverride, setFlightOrderOverride] = useState<string[] | null>(null);

  // Sync controlled flight athletes + seed marks when selected from Meet Day or Practice
  const externalSeedByAthleteId = useMemo(() => {
    const map = new Map<string, string>();
    for (const ext of externalFlightAthletes || []) {
      if (ext.seedMark) {
        if (ext.membershipId) map.set(ext.membershipId, ext.seedMark);
        map.set(ext.athleteName.trim().toLowerCase(), ext.seedMark);
      }
    }
    return map;
  }, [externalFlightAthletes]);

  const externalFlightKey = useMemo(
    () =>
      externalFlightAthletes
        ? externalFlightAthletes
            .map((a) => `${a.membershipId || ''}::${a.athleteName}`)
            .join('|')
        : '',
    [externalFlightAthletes]
  );

  useEffect(() => {
    if (!externalFlightAthletes || externalFlightAthletes.length === 0) return;
    const byMemId = new Map<string, FlightAthleteOption>();
    const byName = new Map<string, FlightAthleteOption>();
    for (const r of eligibleRoster) {
      if (r.membershipId) byMemId.set(r.membershipId, r);
      byMemId.set(r.id, r);
      byName.set(r.name.trim().toLowerCase(), r);
    }

    const syncedIds: string[] = [];
    const extraWalkOns: FlightAthleteOption[] = [];
    for (let i = 0; i < externalFlightAthletes.length; i += 1) {
      const ext = externalFlightAthletes[i];
      const rawMem = ext.membershipId?.replace(/^team-mem-/, '');
      const matched =
        (ext.membershipId ? byMemId.get(ext.membershipId) : undefined) ||
        (rawMem ? byMemId.get(rawMem) : undefined) ||
        byName.get(ext.athleteName.trim().toLowerCase());
      if (matched) {
        if (!syncedIds.includes(matched.id)) syncedIds.push(matched.id);
      } else {
        const synthId = ext.membershipId || `ext-flight-${i}-${ext.athleteName.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
        if (!syncedIds.includes(synthId)) {
          syncedIds.push(synthId);
          extraWalkOns.push({
            id: synthId,
            membershipId: ext.membershipId,
            name: ext.athleteName,
            isWalkOn: !ext.membershipId,
          });
        }
      }
    }
    if (extraWalkOns.length > 0) {
      setWalkOnAthletes((prev) => {
        const existingIds = new Set(prev.map((w) => w.id));
        const additions = extraWalkOns.filter((w) => !existingIds.has(w.id));
        return additions.length > 0 ? [...prev, ...additions] : prev;
      });
    }
    if (syncedIds.length > 0) {
      setSelectedFlightIds(syncedIds);
      setActiveAthleteId((cur) => (syncedIds.includes(cur) ? cur : syncedIds[0]));
    }
  }, [externalFlightKey, eligibleRoster, externalFlightAthletes]);

  const flightRoster = useMemo<FlightAthleteOption[]>(() => {
    const combined = [...eligibleRoster, ...walkOnAthletes];
    if (combined.length === 0) {
      return [{ id: 'walkon-default-1', name: 'Track Athlete', isWalkOn: true }];
    }
    const byId = new Map(combined.map((a) => [a.id, a]));
    let list: FlightAthleteOption[];
    if (selectedFlightIds && selectedFlightIds.length > 0) {
      list = selectedFlightIds
        .map((id) => byId.get(id))
        .filter((a): a is FlightAthleteOption => Boolean(a));
      if (list.length === 0) list = combined.slice(0, 12);
    } else {
      list = combined.slice(0, 12);
    }
    if (flightOrderOverride && flightOrderOverride.length > 0) {
      const orderIdx = new Map(flightOrderOverride.map((id, i) => [id, i]));
      list = [...list].sort(
        (a, b) => (orderIdx.get(a.id) ?? 999) - (orderIdx.get(b.id) ?? 999)
      );
    }
    return list;
  }, [eligibleRoster, walkOnAthletes, selectedFlightIds, flightOrderOverride]);

  const [activeAthleteId, setActiveAthleteId] = useState<string>('');
  const resolvedActiveAthlete = useMemo(() => {
    return (
      flightRoster.find((a) => a.id === activeAthleteId) ||
      flightRoster[0]
    );
  }, [flightRoster, activeAthleteId]);

  const [flightName, setFlightName] = useState<string>(
    externalMeetContext?.flightLabel || 'Flight A'
  );
  const [sessionDate, setSessionDate] = useState<string>(
    externalMeetContext?.meetDate || todayLocalIso()
  );
  const [isCompetition, setIsCompetition] = useState<boolean>(
    externalMeetContext?.isCompetition !== undefined ? externalMeetContext.isCompetition : true
  );
  const [meetTitle, setMeetTitle] = useState<string>(externalMeetContext?.meetTitle || '');

  useEffect(() => {
    if (!externalMeetContext) return;
    if (externalMeetContext.meetTitle !== undefined) setMeetTitle(externalMeetContext.meetTitle);
    if (externalMeetContext.meetDate) setSessionDate(externalMeetContext.meetDate);
    if (externalMeetContext.flightLabel) setFlightName(externalMeetContext.flightLabel);
    if (externalMeetContext.isCompetition !== undefined) {
      setIsCompetition(externalMeetContext.isCompetition);
    }
  }, [
    externalMeetContext?.meetTitle,
    externalMeetContext?.meetDate,
    externalMeetContext?.flightLabel,
    externalMeetContext?.isCompetition,
  ]);

  const [listeningVoice, setListeningVoice] = useState<boolean>(false);
  const [voiceStatus, setVoiceStatus] = useState<string | null>(null);
  const [implementSpec, setImplementSpec] = useState<string>('');
  const [poleSpec, setPoleSpec] = useState<string>('');
  const [approachSteps, setApproachSteps] = useState<string>('');
  const [rpe, setRpe] = useState<number>(6);

  const [trialsByAthleteId, setTrialsByAthleteId] = useState<
    Record<string, HorizontalTrialDraft[]>
  >({});
  const [verticalByAthleteId, setVerticalByAthleteId] = useState<
    Record<string, FieldTrialEntry[]>
  >({});
  const [multiByAthleteId, setMultiByAthleteId] = useState<
    Record<string, Record<string, string>>
  >({});
  const scopedAthleteKey = useCallback(
    (athId: string, code: FieldEventCode = eventCode) => `${code}::${athId}`,
    [eventCode]
  );
  const [barHeightRaw, setBarHeightRaw] = useState<string>(() =>
    defaultBarRaw(defaultEventGroup === 'POLE_VAULT' ? 'PV' : 'HJ', distanceUnit)
  );
  const [multiGender, setMultiGender] = useState<'F' | 'M'>('M');
  const [isFinalsMode, setIsFinalsMode] = useState<boolean>(false);
  const [finalsCutSize, setFinalsCutSize] = useState<8 | 9>(8);
  const [finalistIds, setFinalistIds] = useState<Set<string>>(new Set());

  const [saving, setSaving] = useState<boolean>(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [localSavedLogs, setLocalSavedLogs] = useState<FieldEventLogRecord[]>([]);
  const [archiveLogs, setArchiveLogs] = useState<FieldEventLogRecord[] | null>(null);
  const [archiveLoading, setArchiveLoading] = useState<boolean>(false);
  const [pendingOutboxCount, setPendingOutboxCount] = useState<number>(() =>
    countPendingFieldOutboxEntries(activeTeam?.brand.teamId)
  );

  useEffect(() => {
    const syncPendingCount = () => {
      setPendingOutboxCount(
        countPendingFieldOutboxEntries(activeTeam?.brand.teamId)
      );
    };
    syncPendingCount();

    const handleOnline = () => {
      if (
        typeof navigator !== 'undefined' &&
        navigator.onLine !== false &&
        activeTeam &&
        !activeTeam.brand.teamId.startsWith('demo_')
      ) {
        void flushFieldOutbox((updatedTeam) => {
          const nextTeams = overlayPendingFieldOutboxOnTeams(
            myTeams.map((t) =>
              t.brand.teamId === updatedTeam.brand.teamId ? updatedTeam : t
            )
          );
          onTeamsUpdated(nextTeams, updatedTeam.brand.teamId);
        }).then(syncPendingCount);
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('thresh:field-outbox-updated', syncPendingCount);
      window.addEventListener('online', handleOnline);
      return () => {
        window.removeEventListener('thresh:field-outbox-updated', syncPendingCount);
        window.removeEventListener('online', handleOnline);
      };
    }
    return undefined;
  }, [activeTeam, myTeams, onTeamsUpdated]);

  const handleToggleUnit = (nextUnit: DistanceUnit) => {
    setUnit(nextUnit);
    if (spec.mode === 'VERTICAL') {
      const parsed = parseFieldMarkToMeters(barHeightRaw);
      if (parsed !== null) {
        setBarHeightRaw(formatBarHeightForUnit(parsed, nextUnit));
      } else {
        setBarHeightRaw(defaultBarRaw(eventCode, nextUnit));
      }
    }
  };

  const handleSelectEvent = (next: FieldEventCode) => {
    setEventCode(next);
    setSaveMessage(null);
    setErrorMessage(null);
    setIsFinalsMode(false);
    setFinalistIds(new Set());
    setFlightOrderOverride(null);
    setPoleSpec('');
    setApproachSteps('');
    const nextSpec = getFieldEventSpec(next);
    if (nextSpec.mode === 'VERTICAL') {
      setBarHeightRaw(defaultBarRaw(next, unit));
    }
    if (nextSpec.mode === 'THROW' && nextSpec.implementPresets?.length) {
      setImplementSpec(nextSpec.implementPresets[0]);
    } else {
      setImplementSpec('');
    }
  };

  const activeTrials = useMemo<HorizontalTrialDraft[]>(() => {
    return (
      trialsByAthleteId[scopedAthleteKey(resolvedActiveAthlete.id)] ||
      createEmptyTrials(isFinalsMode ? 6 : 3)
    );
  }, [trialsByAthleteId, scopedAthleteKey, resolvedActiveAthlete.id, isFinalsMode]);

  const activeVerticalAttempts = useMemo<FieldTrialEntry[]>(() => {
    return verticalByAthleteId[scopedAthleteKey(resolvedActiveAthlete.id)] || [];
  }, [verticalByAthleteId, scopedAthleteKey, resolvedActiveAthlete.id]);

  const activeMultiRaw = useMemo<Record<string, string>>(() => {
    return multiByAthleteId[scopedAthleteKey(resolvedActiveAthlete.id)] || {};
  }, [multiByAthleteId, scopedAthleteKey, resolvedActiveAthlete.id]);

  const activeBuiltAttempts = useMemo<FieldTrialEntry[]>(() => {
    if (spec.mode === 'VERTICAL') return activeVerticalAttempts;
    if (spec.mode === 'MULTI') return [];
    return buildAttemptsFromDrafts(activeTrials);
  }, [spec.mode, activeTrials, activeVerticalAttempts]);

  const activeSeriesSummary = useMemo(
    () => summarizeFieldSeries(eventCode, activeBuiltAttempts, rpe),
    [eventCode, activeBuiltAttempts, rpe]
  );

  const activeMultiScore = useMemo(() => {
    if (spec.mode !== 'MULTI') return null;
    return computeMultiScoreForMap(eventCode, multiGender, activeMultiRaw);
  }, [eventCode, multiGender, activeMultiRaw, spec.mode]);

  const activeVerticalEval = useMemo(
    () => evaluateVerticalFlightAthlete(activeVerticalAttempts),
    [activeVerticalAttempts]
  );

  const horizontalStandings = useMemo(() => {
    if (spec.mode !== 'HORIZONTAL' && spec.mode !== 'THROW') return [];
    const base = computeHorizontalFlightStandings(
      flightRoster.map((ath) => ({
        athleteId: ath.id,
        membershipId: ath.membershipId,
        athleteName: ath.name,
        eventCode,
        attempts: buildAttemptsFromDrafts(
          trialsByAthleteId[scopedAthleteKey(ath.id)] || createEmptyTrials(3)
        ),
      }))
    );
    return base.map((s) => ({
      ...s,
      advancedToFinals: finalistIds.has(s.athleteId) || s.advancedToFinals,
    }));
  }, [spec.mode, flightRoster, eventCode, trialsByAthleteId, scopedAthleteKey, finalistIds]);

  const verticalStandings = useMemo(() => {
    if (spec.mode !== 'VERTICAL') return [];
    return rankVerticalFlight(
      flightRoster.map((ath) => ({
        athleteId: ath.id,
        membershipId: ath.membershipId,
        athleteName: ath.name,
        attempts: verticalByAthleteId[scopedAthleteKey(ath.id)] || [],
      }))
    );
  }, [spec.mode, flightRoster, verticalByAthleteId, scopedAthleteKey]);

  const athleteSummariesById = useMemo(() => {
    const map = new Map<string, AthleteFlightSummaryView>();
    const hLookup = new Map(horizontalStandings.map((s) => [s.athleteId, s]));
    const vLookup = new Map(verticalStandings.map((s) => [s.athleteId, s]));

    for (const ath of flightRoster) {
      const athKey = scopedAthleteKey(ath.id);
      if (spec.mode === 'VERTICAL') {
        const v = vLookup.get(ath.id);
        const attempts = verticalByAthleteId[athKey] || [];
        map.set(ath.id, {
          athleteId: ath.id,
          bestMarkMeters: v?.bestClearedHeightMeters ?? null,
          bestWindLegalMeters: v?.bestClearedHeightMeters ?? null,
          isWindAidedBest: false,
          placeRank: v?.placeRank ?? null,
          advancedToFinals: false,
          isNoHeight: v?.isNoHeight,
          isEliminated: v?.isEliminated,
          attemptsSummaryChips: attempts.map((a) => formatTrialChip(a, unit)),
        });
      } else if (spec.mode === 'MULTI') {
        const score = computeMultiScoreForMap(
          eventCode,
          multiGender,
          multiByAthleteId[athKey] || {}
        );
        map.set(ath.id, {
          athleteId: ath.id,
          bestMarkMeters: null,
          bestWindLegalMeters: null,
          isWindAidedBest: false,
          placeRank: null,
          advancedToFinals: false,
          attemptsSummaryChips: [],
          multiPoints: score.totalPoints,
        });
      } else {
        const h = hLookup.get(ath.id);
        const drafts = trialsByAthleteId[athKey] || [];
        const built = buildAttemptsFromDrafts(drafts).filter(
          (a) => a.outcome !== 'MARK' || (a.markMeters ?? 0) > 0
        );
        map.set(ath.id, {
          athleteId: ath.id,
          bestMarkMeters: h?.bestMarkMeters ?? null,
          bestWindLegalMeters: h?.bestWindLegalMeters ?? null,
          bestMarkWindMps: h?.bestMarkWindMps,
          isWindAidedBest: Boolean(h?.isWindAidedBest),
          placeRank: h?.placeRank ?? null,
          advancedToFinals: finalistIds.has(ath.id),
          attemptsSummaryChips: built.map((a) => formatTrialChip(a, unit)),
        });
      }
    }
    return map;
  }, [
    flightRoster,
    spec.mode,
    horizontalStandings,
    verticalStandings,
    verticalByAthleteId,
    unit,
    eventCode,
    multiGender,
    multiByAthleteId,
    trialsByAthleteId,
    scopedAthleteKey,
    finalistIds,
  ]);

  const currentBarMeters = useMemo(
    () => parseFieldMarkToMeters(barHeightRaw),
    [barHeightRaw]
  );

  const handleLogVerticalAttempt = (outcome: 'CLEAR' | 'MISS' | 'PASS') => {
    if (currentBarMeters === null) {
      setErrorMessage(
        "Enter a valid bar height (e.g. 5' 10\" or 1.78m) before logging."
      );
      return;
    }
    setErrorMessage(null);
    const athKey = scopedAthleteKey(resolvedActiveAthlete.id);
    setVerticalByAthleteId((prev) => {
      const existing = prev[athKey] || [];
      return {
        ...prev,
        [athKey]: [
          ...existing,
          {
            attemptNumber: existing.length + 1,
            outcome,
            barHeightMeters: currentBarMeters,
          },
        ],
      };
    });
  };

  const handleRaiseBar = () => {
    const stepped = raiseBarHeight({
      currentMeters: currentBarMeters ?? undefined,
      eventCode: eventCode === 'PV' ? 'PV' : 'HJ',
      unit,
    });
    setBarHeightRaw(stepped.displayValue);
  };

  const handleAdvanceRotation = () => {
    if (flightRoster.length <= 1) return;
    const curIdx = Math.max(
      0,
      flightRoster.findIndex((a) => a.id === resolvedActiveAthlete.id)
    );
    for (let offset = 1; offset <= flightRoster.length; offset += 1) {
      const candidate = flightRoster[(curIdx + offset) % flightRoster.length];
      if (!athleteSummariesById.get(candidate.id)?.isEliminated) {
        setActiveAthleteId(candidate.id);
        return;
      }
    }
  };

  const handleToggleAthleteInFlight = (ath: FlightAthleteOption) => {
    const currentIds = flightRoster.map((a) => a.id);
    if (currentIds.includes(ath.id)) {
      if (currentIds.length <= 1) return;
      const nextIds = currentIds.filter((id) => id !== ath.id);
      setSelectedFlightIds(nextIds);
      if (resolvedActiveAthlete.id === ath.id) {
        setActiveAthleteId(nextIds[0]);
      }
      return;
    }
    if (currentIds.length >= 16) return;
    setSelectedFlightIds([...currentIds, ath.id]);
  };

  const handleAddWalkOn = (name: string) => {
    const walkOn: FlightAthleteOption = {
      id: `walkon-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      isWalkOn: true,
    };
    const nextIds = [...flightRoster.map((a) => a.id), walkOn.id];
    setWalkOnAthletes((prev) => [...prev, walkOn]);
    setSelectedFlightIds(nextIds);
    setActiveAthleteId(walkOn.id);
  };

  const handleCutToFinals = () => {
    const cut = advanceFlightToFinals(horizontalStandings, finalsCutSize);
    const qualifiedIds = cut.finalsOrder.map((s) => s.athleteId);
    if (qualifiedIds.length === 0) {
      setErrorMessage('Record at least one legal prelim mark before cutting to Finals.');
      return;
    }
    setErrorMessage(null);
    setFinalistIds(new Set(qualifiedIds));
    setIsFinalsMode(true);
    setFlightOrderOverride(qualifiedIds);
    setActiveAthleteId(qualifiedIds[0]);
    setTrialsByAthleteId((prev) => {
      const updated = { ...prev };
      for (const id of qualifiedIds) {
        const athKey = scopedAthleteKey(id);
        const cur = updated[athKey] || createEmptyTrials(3);
        if (cur.length < 6) {
          const extras: HorizontalTrialDraft[] = [];
          for (let i = cur.length; i < 6; i += 1) {
            extras.push({ raw: '', windRaw: '', outcome: 'MARK', round: 'FINAL' });
          }
          updated[athKey] = [...cur, ...extras];
        }
      }
      return updated;
    });
  };

  const handleReturnToPrelims = () => {
    setIsFinalsMode(false);
    setFlightOrderOverride(null);
  };

  const handleChangeTrial = (idx: number, patch: Partial<HorizontalTrialDraft>) => {
    const athKey = scopedAthleteKey(resolvedActiveAthlete.id);
    setTrialsByAthleteId((prev) => {
      const existing = prev[athKey] || createEmptyTrials(isFinalsMode ? 6 : 3);
      return {
        ...prev,
        [athKey]: existing.map((row, i) => (i === idx ? { ...row, ...patch } : row)),
      };
    });
  };

  const handleAddTrial = () => {
    const athKey = scopedAthleteKey(resolvedActiveAthlete.id);
    setTrialsByAthleteId((prev) => {
      const existing = prev[athKey] || createEmptyTrials(3);
      if (existing.length >= 6) return prev;
      return {
        ...prev,
        [athKey]: [
          ...existing,
          {
            raw: '',
            windRaw: '',
            outcome: 'MARK',
            round: existing.length >= 3 ? 'FINAL' : 'PRELIM',
          },
        ],
      };
    });
  };

  const applySpokenMarkToActiveAthlete = (transcript: string) => {
    const parsed = parseSpokenFieldInput(transcript);
    if (!parsed) {
      setVoiceStatus(`Heard "${transcript}" — enter mark directly in Trials below.`);
      return;
    }

    if (spec.mode === 'VERTICAL') {
      if (parsed.kind === 'CLEAR') {
        handleLogVerticalAttempt('CLEAR');
        setVoiceStatus(`Logged CLEAR at ${barHeightRaw} for ${resolvedActiveAthlete.name}.`);
        return;
      }
      if (parsed.kind === 'MISS' || parsed.kind === 'FOUL') {
        handleLogVerticalAttempt('MISS');
        setVoiceStatus(`Logged MISS at ${barHeightRaw} for ${resolvedActiveAthlete.name}.`);
        return;
      }
      if (parsed.kind === 'PASS') {
        handleLogVerticalAttempt('PASS');
        setVoiceStatus(`Logged PASS at ${barHeightRaw} for ${resolvedActiveAthlete.name}.`);
        return;
      }
      if (parsed.kind === 'MARK' && parsed.value) {
        setBarHeightRaw(parsed.value);
        setVoiceStatus(`Set crossbar height to ${parsed.value}.`);
        return;
      }
      return;
    }

    // Horizontal Jumps & Throws: directly fill active athlete's next empty trial!
    const athKey = scopedAthleteKey(resolvedActiveAthlete.id);
    const patch: Partial<HorizontalTrialDraft> =
      parsed.kind === 'FOUL'
        ? { outcome: 'FOUL', raw: '' }
        : parsed.kind === 'PASS'
          ? { outcome: 'PASS', raw: '' }
          : { outcome: 'MARK', raw: parsed.value || '' };

    let filledTrialNumber = 1;
    setTrialsByAthleteId((prev) => {
      const existing = [...(prev[athKey] || createEmptyTrials(isFinalsMode ? 6 : 3))];
      const emptyIdx = existing.findIndex(
        (t) => t.outcome === 'MARK' && t.raw.trim() === ''
      );
      if (emptyIdx >= 0) {
        filledTrialNumber = emptyIdx + 1;
        existing[emptyIdx] = { ...existing[emptyIdx], ...patch };
      } else if (existing.length < 6) {
        filledTrialNumber = existing.length + 1;
        existing.push({
          raw: patch.raw || '',
          windRaw: '',
          outcome: patch.outcome || 'MARK',
          round: existing.length >= 3 ? 'FINAL' : 'PRELIM',
        });
      } else {
        filledTrialNumber = existing.length;
        existing[existing.length - 1] = { ...existing[existing.length - 1], ...patch };
      }
      return { ...prev, [athKey]: existing };
    });

    const displayVal = parsed.kind === 'MARK' ? parsed.value : parsed.kind;
    setVoiceStatus(
      `Filled Trial ${filledTrialNumber} for ${resolvedActiveAthlete.name}: ${displayVal}`
    );
  };

  const handleVoiceDictate = () => {
    if (typeof window === 'undefined') return;
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
      };
    };
    const Rec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Rec) {
      setVoiceStatus(
        'Voice entry requires Chrome/Safari Speech Recognition — type directly in Trial 1–6 below.'
      );
      return;
    }
    try {
      const rec = new Rec();
      rec.lang = 'en-US';
      rec.interimResults = false;
      setListeningVoice(true);
      setVoiceStatus(
        spec.mode === 'VERTICAL'
          ? `Listening for ${resolvedActiveAthlete.name}… say "clear", "miss", "pass", or a height.`
          : `Listening for ${resolvedActiveAthlete.name}… say e.g. "21 feet 6 inches" or "foul".`
      );
      rec.onresult = (ev) => {
        const transcript = ev.results?.[0]?.[0]?.transcript || '';
        applySpokenMarkToActiveAthlete(transcript);
      };
      rec.onerror = () => {
        setListeningVoice(false);
        setVoiceStatus('Could not capture voice audio — enter mark directly below.');
      };
      rec.onend = () => setListeningVoice(false);
      rec.start();
    } catch {
      setListeningVoice(false);
    }
  };

  // Visual markers for the unified runway/sector visualizer (live best marks + seeds)
  const visualRunwayMarkers = useMemo(() => {
    const markers: Array<{ id: string; name: string; meters: number; label: string; isLive: boolean }> = [];
    for (const ath of flightRoster) {
      const sum = athleteSummariesById.get(ath.id);
      if (sum?.bestMarkMeters && sum.bestMarkMeters > 0) {
        markers.push({
          id: ath.id,
          name: ath.name,
          meters: sum.bestMarkMeters,
          label: formatFieldMark(sum.bestMarkMeters, unit),
          isLive: true,
        });
        continue;
      }
      const seedRaw =
        (ath.membershipId ? externalSeedByAthleteId.get(ath.membershipId) : undefined) ||
        externalSeedByAthleteId.get(ath.name.trim().toLowerCase());
      const seedM = seedRaw ? parseFieldMarkToMeters(seedRaw) : null;
      if (seedM && seedM > 0) {
        markers.push({
          id: ath.id,
          name: ath.name,
          meters: seedM,
          label: `Seed ${seedRaw}`,
          isLive: false,
        });
      }
    }
    return markers.sort((a, b) => b.meters - a.meters).slice(0, 4);
  }, [flightRoster, athleteSummariesById, externalSeedByAthleteId, unit]);

  const handleSaveFlightSheet = async () => {
    setSaveMessage(null);
    setErrorMessage(null);
    const clientBatchId = `flb_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const hRankLookup = new Map(horizontalStandings.map((s) => [s.athleteId, s]));
    const vRankLookup = new Map(verticalStandings.map((s) => [s.athleteId, s]));

    const entries: RecordTeamFieldMarkEntryInput[] = [];
    for (const ath of flightRoster) {
      const athKey = scopedAthleteKey(ath.id);
      if (spec.mode === 'MULTI') {
        const score = computeMultiScoreForMap(
          eventCode,
          multiGender,
          multiByAthleteId[athKey] || {}
        );
        if (score.totalPoints <= 0) continue;
        entries.push({
          membershipId: ath.membershipId,
          athleteName: ath.name,
          date: sessionDate,
          eventCode,
          isCompetition,
          meetOrPracticeTitle: meetTitle.trim() || undefined,
          flightName,
          approachSteps: Number(approachSteps) > 0 ? Number(approachSteps) : undefined,
          attempts: [],
          multiPoints: score.totalPoints,
          rpe,
          clientBatchId,
        });
        continue;
      }

      if (spec.mode === 'VERTICAL') {
        const attempts = verticalByAthleteId[athKey] || [];
        if (attempts.length === 0) continue;
        const vStat = vRankLookup.get(ath.id);
        const sum = summarizeFieldSeries(eventCode, attempts, rpe);
        entries.push({
          membershipId: ath.membershipId,
          athleteName: ath.name,
          date: sessionDate,
          eventCode,
          isCompetition,
          meetOrPracticeTitle: meetTitle.trim() || undefined,
          flightName,
          poleSpec: eventCode === 'PV' ? poleSpec.trim() || undefined : undefined,
          approachSteps: Number(approachSteps) > 0 ? Number(approachSteps) : undefined,
          attempts,
          bestMarkMeters: sum.bestMarkMeters ?? undefined,
          bestWindLegalMeters: sum.bestWindLegalMeters ?? undefined,
          isNoHeight: vStat?.isNoHeight ?? sum.isNoHeight,
          missesAtClearingHeight:
            vStat?.missesAtClearingHeight ?? sum.missesAtClearingHeight,
          totalVerticalMisses: vStat?.totalMisses ?? sum.totalVerticalMisses,
          placeRank: vStat?.placeRank ?? undefined,
          rpe,
          clientBatchId,
        });
        continue;
      }

      const drafts = trialsByAthleteId[athKey] || [];
      const built = buildAttemptsFromDrafts(drafts).filter(
        (a) =>
          a.outcome === 'FOUL' ||
          a.outcome === 'PASS' ||
          (a.markMeters ?? 0) > 0
      );
      if (built.length === 0) continue;
      const sum = summarizeFieldSeries(eventCode, built, rpe);
      const hStat = hRankLookup.get(ath.id);
      entries.push({
        membershipId: ath.membershipId,
        athleteName: ath.name,
        date: sessionDate,
        eventCode,
        isCompetition,
        meetOrPracticeTitle: meetTitle.trim() || undefined,
        flightName,
        implementSpec:
          spec.mode === 'THROW'
            ? implementSpec.trim() || spec.defaultImplementSpec
            : undefined,
        approachSteps: Number(approachSteps) > 0 ? Number(approachSteps) : undefined,
        attempts: built,
        bestMarkMeters: sum.bestMarkMeters ?? undefined,
        bestWindLegalMeters: sum.bestWindLegalMeters ?? undefined,
        bestMarkWindMps: sum.bestMarkWindMps,
        isWindAidedBest: sum.isWindAidedBest,
        placeRank: hStat?.placeRank ?? undefined,
        advancedToFinals: finalistIds.has(ath.id) || undefined,
        rpe,
        clientBatchId,
      });
    }

    if (entries.length === 0) {
      setErrorMessage(
        spec.mode === 'MULTI'
          ? 'Enter at least one multi-event mark or time before saving.'
          : 'Record at least one valid mark, bar attempt, or foul before saving.'
      );
      return;
    }

    const buildLocalRecords = (): FieldEventLogRecord[] =>
      entries.map((entry, idx) => ({
        id: `field-local-${Date.now()}-${idx}`,
        teamId: activeTeam?.brand.teamId,
        membershipId: entry.membershipId,
        athleteName: entry.athleteName,
        date: entry.date,
        eventCode: entry.eventCode,
        eventGroup: spec.eventGroup,
        isCompetition: Boolean(entry.isCompetition),
        meetOrPracticeTitle: entry.meetOrPracticeTitle || `${spec.shortLabel} Session`,
        ...(entry.flightName ? { flightName: entry.flightName } : {}),
        ...(entry.implementSpec ? { implementSpec: entry.implementSpec } : {}),
        ...(entry.poleSpec ? { poleSpec: entry.poleSpec } : {}),
        ...(entry.approachSteps ? { approachSteps: entry.approachSteps } : {}),
        attempts: entry.attempts,
        ...(entry.bestMarkMeters !== undefined ? { bestMarkMeters: entry.bestMarkMeters } : {}),
        ...(entry.bestWindLegalMeters !== undefined
          ? { bestWindLegalMeters: entry.bestWindLegalMeters }
          : {}),
        ...(entry.bestMarkWindMps !== undefined ? { bestMarkWindMps: entry.bestMarkWindMps } : {}),
        ...(entry.isWindAidedBest ? { isWindAidedBest: true } : {}),
        ...(entry.isNoHeight ? { isNoHeight: true } : {}),
        ...(entry.missesAtClearingHeight !== undefined
          ? { missesAtClearingHeight: entry.missesAtClearingHeight }
          : {}),
        ...(entry.totalVerticalMisses !== undefined
          ? { totalVerticalMisses: entry.totalVerticalMisses }
          : {}),
        ...(entry.placeRank !== undefined ? { placeRank: entry.placeRank } : {}),
        ...(entry.advancedToFinals !== undefined
          ? { advancedToFinals: entry.advancedToFinals }
          : {}),
        ...(entry.multiPoints !== undefined ? { multiPoints: entry.multiPoints } : {}),
        ...(entry.rpe !== undefined ? { rpe: entry.rpe } : {}),
        clientBatchId,
        createdAt: new Date().toISOString(),
      }));

    const saveLocalDemoOrPersonal = () => {
      const localRecords = buildLocalRecords();
      setLocalSavedLogs((prev) => [...localRecords, ...prev]);
      if (activeTeam) {
        const updatedTeam: TeamSummaryWithRole = {
          ...activeTeam,
          fieldMarkLogs: [...localRecords, ...(activeTeam.fieldMarkLogs || [])].slice(0, 150),
          fieldMarkLogsTotalCount:
            (activeTeam.fieldMarkLogsTotalCount ?? (activeTeam.fieldMarkLogs || []).length) +
            localRecords.length,
        };
        onTeamsUpdated(
          myTeams.map((t) =>
            t.brand.teamId === activeTeam.brand.teamId ? updatedTeam : t
          ),
          activeTeam.brand.teamId
        );
      }
      setSaveMessage(
        `Saved ${entries.length} ${spec.shortLabel} flight record${entries.length === 1 ? '' : 's'} ✓`
      );
    };

    const queueOffline = (reasonLabel: string) => {
      if (!activeTeam) {
        saveLocalDemoOrPersonal();
        return;
      }
      enqueueFieldOutboxBatch(activeTeam.brand.teamId, entries, clientBatchId);
      const overlaid = overlayPendingFieldOutboxOnTeams(myTeams);
      onTeamsUpdated(overlaid, activeTeam.brand.teamId);
      setPendingOutboxCount(countPendingFieldOutboxEntries(activeTeam.brand.teamId));
      setSaveMessage(
        `${reasonLabel} — queued ${entries.length} ${spec.shortLabel} record${entries.length === 1 ? '' : 's'} offline for auto-sync ✓`
      );
    };

    const isOffline =
      typeof navigator !== 'undefined' && navigator.onLine === false;
    if (isOffline) {
      queueOffline('Offline Mode');
      return;
    }

    if (!activeTeam || activeTeam.brand.teamId.startsWith('demo_')) {
      saveLocalDemoOrPersonal();
      return;
    }

    setSaving(true);
    try {
      const resp = await recordTeamFieldMarksApi({
        teamId: activeTeam.brand.teamId,
        clientBatchId,
        entries,
      });
      if (resp.teams && resp.teams.length > 0) {
        onTeamsUpdated(
          overlayPendingFieldOutboxOnTeams(resp.teams),
          activeTeam.brand.teamId
        );
      } else if (resp.team) {
        onTeamsUpdated(
          overlayPendingFieldOutboxOnTeams(
            myTeams.map((t) =>
              t.brand.teamId === resp.team!.brand.teamId ? resp.team! : t
            )
          ),
          resp.team.brand.teamId
        );
      }
      setSaveMessage(
        `Saved ${entries.length} ${spec.shortLabel} flight record${entries.length === 1 ? '' : 's'} to Team Log ✓`
      );
    } catch (err: unknown) {
      const status =
        err instanceof TeamLifecycleApiError ? err.status : undefined;
      if (status === 400 || status === 403 || status === 404 || status === 422) {
        setErrorMessage(
          err instanceof Error && err.message
            ? err.message
            : 'Unable to save field flight sheet.'
        );
      } else {
        queueOffline('Connection Delayed');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleLoadFullArchive = async () => {
    if (!activeTeam || activeTeam.brand.teamId.startsWith('demo_')) return;
    setArchiveLoading(true);
    try {
      const res = await fetchTeamFieldMarksApi(activeTeam.brand.teamId, {
        limit: 200,
      });
      setArchiveLogs(res.logs);
    } catch {
      // Keep inline logs if offline
    } finally {
      setArchiveLoading(false);
    }
  };

  const recentLogs = useMemo(() => {
    const serverLogs = archiveLogs ?? (activeTeam?.fieldMarkLogs || []);
    const seen = new Set(serverLogs.map((l) => l.id));
    return [...serverLogs, ...localSavedLogs.filter((l) => !seen.has(l.id))].slice(0, 8);
  }, [archiveLogs, activeTeam?.fieldMarkLogs, localSavedLogs]);

  const activeMultiKey =
    eventCode === 'DEC'
      ? 'DEC'
      : eventCode === 'HEPT'
        ? 'HEPT'
        : multiGender === 'M'
          ? 'PENT_M'
          : 'PENT_F';

  const readyToSaveCount = useMemo(() => {
    let count = 0;
    for (const ath of flightRoster) {
      const sum = athleteSummariesById.get(ath.id);
      if (spec.mode === 'MULTI') {
        if ((sum?.multiPoints ?? 0) > 0) count += 1;
      } else if ((sum?.attemptsSummaryChips.length ?? 0) > 0) {
        count += 1;
      }
    }
    return count;
  }, [flightRoster, athleteSummariesById, spec.mode]);

  const handleExportFieldCsv = () => {
    const todayIso = new Date().toISOString().slice(0, 10);
    const rows = flightRoster.map((ath) => {
      const sum = athleteSummariesById.get(ath.id);
      const bestMarkDisplay =
        spec.mode === 'MULTI'
          ? sum?.multiPoints
            ? `${sum.multiPoints} pts`
            : '—'
          : sum?.bestMarkMeters
            ? formatFieldMarkDual(sum.bestMarkMeters)
            : '—';
      return {
        athleteName: ath.name,
        eventLabel: spec.label,
        bestMarkDisplay,
        attemptsSummary: (sum?.attemptsSummaryChips || []).join(' | '),
        contacts: sum?.attemptsSummaryChips.length ?? 0,
      };
    });
    const csv = buildFieldFlightSheetCsv({
      dateIso: todayIso,
      eventLabel: spec.label,
      rows,
    });
    const slug = (activeTeam?.brand.slug || 'team').toLowerCase().replace(/[^a-z0-9-]+/g, '-');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}-${eventCode.toLowerCase()}-flight-${todayIso}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setSaveMessage(`Exported ${spec.label} flight sheet CSV (${rows.length} athletes).`);
  };

  const handlePrintFieldSheet = () => {
    if (typeof window !== 'undefined' && typeof window.print === 'function') {
      window.print();
    }
  };

  return (
    <section
      data-testid="trackside-field-events-sheet"
      className="rounded-2xl bg-ap-obsidian text-ap-chalk border border-ap-edge p-3.5 sm:p-5 space-y-4 shadow-xl"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ap-edge pb-3">
        <div className="flex items-center gap-2 min-w-0">
          <Target className="w-5 h-5 text-ap-volt shrink-0" />
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-extrabold tracking-tight text-ap-chalk">
              Trackside Field &amp; Multi-Event Flight Sheet
            </h2>
            <p className="text-2xs font-mono text-ap-muted-dark">
              Multi-Athlete Flight Board · Wind-Legal Tracking · Vertical Countback
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
          {pendingOutboxCount > 0 && (
            <span
              data-testid="field-outbox-pending-pill"
              className="px-2.5 py-1 rounded-xl bg-amber-500/20 text-amber-300 border border-amber-500/40 inline-flex items-center gap-1 text-2xs font-bold"
            >
              <WifiOff className="w-3.5 h-3.5" />
              {pendingOutboxCount} Pending Sync
            </span>
          )}
          <div
            role="group"
            aria-label="Measurement unit"
            className="inline-flex rounded-xl bg-ap-turf border border-ap-edge p-0.5"
          >
            <ActionTooltip tip="Enter and display jumps and throws in feet and inches (NFHS / high school format).">
              <button
                type="button"
                data-testid="field-unit-mi"
                aria-pressed={unit === 'mi'}
                onClick={() => handleToggleUnit('mi')}
                className={`min-h-[40px] sm:min-h-[32px] px-2.5 rounded-lg font-bold cursor-pointer ${
                  unit === 'mi' ? 'bg-ap-volt text-ap-volt-ink' : 'text-ap-muted-dark'
                }`}
              >
                Imperial (ft-in)
              </button>
            </ActionTooltip>
            <ActionTooltip tip="Enter and display jumps and throws in meters (NCAA / USATF format).">
              <button
                type="button"
                data-testid="field-unit-km"
                aria-pressed={unit === 'km'}
                onClick={() => handleToggleUnit('km')}
                className={`min-h-[40px] sm:min-h-[32px] px-2.5 rounded-lg font-bold cursor-pointer ${
                  unit === 'km' ? 'bg-ap-volt text-ap-volt-ink' : 'text-ap-muted-dark'
                }`}
              >
                Metric (m)
              </button>
            </ActionTooltip>
          </div>
          <ActionTooltip tip="Record official competition attempts with wind-legal flags and finals cutdowns.">
            <button
              type="button"
              onClick={() => setIsCompetition(true)}
              aria-pressed={isCompetition}
              className={`min-h-[44px] sm:min-h-[36px] px-3 py-1 rounded-xl font-bold cursor-pointer ${
                isCompetition
                  ? 'bg-ap-volt text-ap-volt-ink'
                  : 'bg-ap-turf text-ap-chalk border border-ap-edge'
              }`}
            >
              Meet Marks
            </button>
          </ActionTooltip>
          <ActionTooltip tip="Log daily practice jump/throw contacts and best marks without counting as official meet PRs.">
            <button
              type="button"
              onClick={() => setIsCompetition(false)}
              aria-pressed={!isCompetition}
              className={`min-h-[44px] sm:min-h-[36px] px-3 py-1 rounded-xl font-bold cursor-pointer ${
                !isCompetition
                  ? 'bg-ap-volt text-ap-volt-ink'
                  : 'bg-ap-turf text-ap-chalk border border-ap-edge'
              }`}
            >
              Practice Contacts
            </button>
          </ActionTooltip>
        </div>
      </div>

      {/* Event Pill Strip */}
      <div
        className="flex flex-wrap gap-1.5"
        role="group"
        aria-label="Select field or multi event"
      >
        {FIELD_EVENT_CATALOG.map((ev) => {
          const active = ev.code === eventCode;
          return (
            <button
              key={ev.code}
              type="button"
              data-testid={`field-event-btn-${ev.code}`}
              aria-pressed={active}
              onClick={() => handleSelectEvent(ev.code)}
              className={`min-h-[44px] sm:min-h-[36px] px-3 py-1 rounded-xl text-xs font-mono font-bold cursor-pointer transition-colors ${
                active
                  ? 'bg-ap-volt text-ap-volt-ink shadow-sm'
                  : 'bg-ap-carbon text-ap-chalk border border-ap-edge hover:border-ap-volt/60'
              }`}
            >
              {ev.shortLabel}
            </button>
          );
        })}
      </div>

      {/* Session Metadata Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
        <label className="space-y-1">
          <span className="block text-2xs font-mono uppercase text-ap-muted-dark">
            Date &amp; Meet / Practice Title
          </span>
          <div className="flex gap-1.5">
            <input
              type="date"
              value={sessionDate}
              onChange={(e) => setSessionDate(e.target.value)}
              className="w-[135px] min-h-[44px] rounded-xl bg-ap-carbon border border-ap-edge px-2 py-1.5 font-mono text-ap-chalk"
            />
            <input
              type="text"
              value={meetTitle}
              onChange={(e) => setMeetTitle(e.target.value)}
              placeholder="Dual Meet / Practice Sheet"
              className="flex-1 min-w-0 min-h-[44px] rounded-xl bg-ap-carbon border border-ap-edge px-2.5 py-1.5 text-ap-chalk"
            />
          </div>
        </label>

        {spec.mode === 'THROW' ? (
          <label className="space-y-1">
            <span className="block text-2xs font-mono uppercase text-ap-muted-dark">
              Implement Weight
            </span>
            <select
              value={implementSpec || spec.implementPresets?.[0] || ''}
              onChange={(e) => setImplementSpec(e.target.value)}
              className="w-full min-h-[44px] rounded-xl bg-ap-carbon border border-ap-edge px-3 py-2 font-mono text-ap-chalk"
            >
              {(spec.implementPresets || [spec.defaultImplementSpec || 'Standard']).map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </label>
        ) : eventCode === 'PV' ? (
          <label className="space-y-1">
            <span className="block text-2xs font-mono uppercase text-ap-muted-dark">
              Pole Spec &amp; Steps
            </span>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={poleSpec}
                onChange={(e) => setPoleSpec(e.target.value)}
                placeholder="14'0 155lb"
                className="flex-1 min-w-0 min-h-[44px] rounded-xl bg-ap-carbon border border-ap-edge px-2.5 font-mono text-ap-chalk"
              />
              <input
                type="number"
                min={3}
                max={20}
                value={approachSteps}
                onChange={(e) => setApproachSteps(e.target.value)}
                placeholder="7"
                aria-label="Approach steps"
                className="w-20 min-h-[44px] rounded-xl bg-ap-carbon border border-ap-edge px-2 font-mono text-ap-chalk"
              />
            </div>
          </label>
        ) : (
          <label className="space-y-1">
            <span className="block text-2xs font-mono uppercase text-ap-muted-dark">
              Approach Steps
            </span>
            <input
              type="number"
              min={3}
              max={22}
              value={approachSteps}
              onChange={(e) => setApproachSteps(e.target.value)}
              placeholder="7"
              className="w-full min-h-[44px] rounded-xl bg-ap-carbon border border-ap-edge px-3 font-mono text-ap-chalk"
            />
          </label>
        )}

        <label className="space-y-1">
          <span className="block text-2xs font-mono uppercase text-ap-muted-dark">
            Flight Effort RPE ({rpe}/10)
          </span>
          <input
            type="range"
            min={1}
            max={10}
            value={rpe}
            onChange={(e) => setRpe(Number(e.target.value))}
            className="w-full min-h-[44px] accent-lime-400 cursor-pointer"
          />
        </label>
      </div>

      {/* Unified Runway / Crossbar Visual + Voice Dictate Mark Bar (Directly wired to active athlete trials & bar) */}
      {spec.mode !== 'MULTI' && (
        <div
          data-testid={
            spec.mode === 'VERTICAL'
              ? 'meet-day-vertical-crossbar-svg'
              : 'meet-day-pit-sector-svg'
          }
          className="rounded-xl bg-ap-carbon border border-ap-edge p-3 space-y-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-ap-muted-dark">
                {spec.mode === 'VERTICAL'
                  ? `Crossbar & Standards · Active: ${resolvedActiveAthlete.name}`
                  : `Flight Runway & Live Marks · Active: ${resolvedActiveAthlete.name}`}
              </div>
              <div className="text-xs text-ap-chalk/80">
                {spec.mode === 'VERTICAL'
                  ? `Active Bar: ${barHeightRaw || '—'} · Say "clear", "miss", "pass", or a height.`
                  : 'Dictated marks auto-fill the active athlete’s next empty trial below.'}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {spec.mode === 'VERTICAL' && (
                <button
                  type="button"
                  onClick={handleRaiseBar}
                  className="min-h-[44px] sm:min-h-[34px] px-3 rounded-lg bg-ap-volt text-ap-volt-ink font-mono text-xs font-extrabold cursor-pointer"
                >
                  Raise Bar ↑
                </button>
              )}
              <ActionTooltip
                tip={
                  spec.mode === 'VERTICAL'
                    ? 'Speak "clear", "miss", "pass", or a bar height to log directly for the active athlete.'
                    : 'Speak a jump or throw mark hands-free (e.g. "21 feet 6 inches" or "foul") to fill the next empty trial.'
                }
              >
                <button
                  type="button"
                  data-testid="field-voice-dictate-btn"
                  onClick={handleVoiceDictate}
                  className={`min-h-[44px] sm:min-h-[34px] px-3 rounded-lg font-mono text-xs font-bold border cursor-pointer ${
                    listeningVoice
                      ? 'bg-ap-volt text-ap-volt-ink border-ap-volt'
                      : 'bg-ap-obsidian text-ap-chalk border-ap-edge hover:border-ap-volt/60'
                  }`}
                >
                  {listeningVoice ? 'Listening…' : 'Dictate Mark'}
                </button>
              </ActionTooltip>
            </div>
          </div>

          {voiceStatus && (
            <div
              role="status"
              data-testid="field-voice-status"
              className="text-xs font-mono text-ap-volt font-semibold"
            >
              {voiceStatus}
            </div>
          )}

          {spec.mode === 'VERTICAL' ? (
            (() => {
              const stepMeters = eventCode === 'PV' ? 0.1524 : 0.0508;
              const activeMeters = currentBarMeters ?? (eventCode === 'PV' ? 3.81 : 1.78);
              const levels = [-1, 0, 1, 2].map((off) => Math.max(0.5, activeMeters + off * stepMeters));
              const activeY = 66;
              return (
                <svg
                  viewBox="0 0 420 100"
                  className="w-full h-auto block text-ap-chalk"
                  role="img"
                  aria-label="Crossbar height visualizer"
                >
                  <rect x="74" y="84" width="272" height="10" rx="4" fill="rgba(255,255,255,0.08)" stroke="rgba(255,255,255,0.2)" />
                  <line x1="90" y1="12" x2="90" y2="86" stroke="rgba(255,255,255,0.55)" strokeWidth="2.5" />
                  <line x1="330" y1="12" x2="330" y2="86" stroke="rgba(255,255,255,0.55)" strokeWidth="2.5" />
                  {levels.map((h, i) => {
                    const y = 80 - i * 18;
                    const isCur = i === 1;
                    return (
                      <g key={i}>
                        <line x1="80" y1={y} x2="90" y2={y} stroke="rgba(255,255,255,0.4)" strokeWidth="1.5" />
                        <text
                          x="74"
                          y={y + 3}
                          textAnchor="end"
                          fill={isCur ? '#D8FF2A' : 'rgba(255,255,255,0.65)'}
                          fontSize="10"
                          fontWeight={isCur ? '800' : '600'}
                          fontFamily="monospace"
                        >
                          {unit === 'km' ? `${h.toFixed(2)}m` : formatFieldMarkImperial(h)}
                        </text>
                      </g>
                    );
                  })}
                  <line
                    x1="90"
                    y1={activeY}
                    x2="330"
                    y2={activeY}
                    stroke="#D8FF2A"
                    strokeWidth="4"
                    strokeLinecap="round"
                  />
                  <text
                    x="210"
                    y={activeY - 8}
                    textAnchor="middle"
                    fill="#D8FF2A"
                    fontSize="10"
                    fontWeight="800"
                    fontFamily="monospace"
                  >
                    BAR · {barHeightRaw || formatFieldMark(activeMeters, unit)}
                  </text>
                </svg>
              );
            })()
          ) : (
            (() => {
              const maxM =
                visualRunwayMarkers.length > 0
                  ? Math.max(...visualRunwayMarkers.map((m) => m.meters))
                  : spec.mode === 'THROW'
                    ? 14
                    : 6.5;
              const minDomain = Math.max(0, maxM * 0.72);
              const maxDomain = maxM * 1.12;
              const toX = (m: number) =>
                72 +
                ((Math.max(minDomain, Math.min(maxDomain, m)) - minDomain) /
                  Math.max(0.1, maxDomain - minDomain)) *
                  280;
              return (
                <svg
                  viewBox="0 0 420 96"
                  className="w-full h-auto block text-ap-chalk"
                  role="img"
                  aria-label="Field runway and flight mark visualizer"
                >
                  <rect x="0" y="24" width="54" height="44" fill="rgba(255,255,255,0.08)" />
                  <rect x="54" y="24" width="10" height="44" fill="#F6F3EC" />
                  <rect x="66" y="12" width="342" height="68" rx="8" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.18)" />
                  {visualRunwayMarkers.length === 0 ? (
                    <text
                      x="237"
                      y="50"
                      textAnchor="middle"
                      fill="rgba(255,255,255,0.6)"
                      fontSize="10.5"
                      fontFamily="monospace"
                    >
                      Record a trial or tap Dictate Mark to plot flight leaders
                    </text>
                  ) : (
                    visualRunwayMarkers.map((m, idx) => {
                      const x = toX(m.meters);
                      const y = 26 + idx * 15;
                      return (
                        <g key={m.id}>
                          <line
                            x1={x}
                            y1="12"
                            x2={x}
                            y2="80"
                            stroke={m.isLive ? '#D8FF2A' : 'rgba(255,255,255,0.45)'}
                            strokeOpacity={idx === 0 ? 0.85 : 0.35}
                            strokeWidth="1.3"
                            strokeDasharray="3 3"
                          />
                          <circle cx={x} cy={y} r="4.5" fill={m.isLive ? '#D8FF2A' : '#F6F3EC'} />
                          <text
                            x={Math.min(x + 8, 300)}
                            y={y + 3.5}
                            fill="#F6F3EC"
                            fontSize="9.5"
                            fontWeight="700"
                            fontFamily="monospace"
                          >
                            {m.name.split(' ')[0]} · {m.label}
                          </text>
                        </g>
                      );
                    })
                  )}
                </svg>
              );
            })()
          )}
        </div>
      )}

      {/* Multi-Athlete Flight Cards Board + Active Horizontal/Throws Deck */}
      <FieldFlightCardsBoard
        eventCode={eventCode}
        unit={unit}
        flightName={flightName}
        onChangeFlightName={setFlightName}
        flightRoster={flightRoster}
        eligibleRoster={eligibleRoster}
        activeAthleteId={resolvedActiveAthlete.id}
        onSelectActiveAthlete={setActiveAthleteId}
        onAdvanceRotation={handleAdvanceRotation}
        onToggleAthleteInFlight={handleToggleAthleteInFlight}
        onAddWalkOn={handleAddWalkOn}
        athleteSummariesById={athleteSummariesById}
        isFinalsMode={isFinalsMode}
        finalsCutSize={finalsCutSize}
        onChangeFinalsCutSize={setFinalsCutSize}
        onCutToFinals={handleCutToFinals}
        onReturnToPrelims={handleReturnToPrelims}
        activeTrials={activeTrials}
        onChangeTrial={handleChangeTrial}
        onAddTrial={handleAddTrial}
        horizontalStandings={horizontalStandings}
        verticalStandings={verticalStandings}
      />

      {/* Mode 2: Vertical HJ / PV Flight Panel */}
      {spec.mode === 'VERTICAL' && (
        <FieldVerticalFlightPanel
          eventCode={eventCode === 'PV' ? 'PV' : 'HJ'}
          unit={unit}
          activeAthleteName={resolvedActiveAthlete.name}
          barHeightRaw={barHeightRaw}
          onChangeBarHeightRaw={setBarHeightRaw}
          activeAttempts={activeVerticalAttempts}
          activeEval={activeVerticalEval}
          standings={verticalStandings}
          onLogAttempt={handleLogVerticalAttempt}
          onRaiseBar={handleRaiseBar}
          onResetActiveAttempts={() =>
            setVerticalByAthleteId((prev) => ({
              ...prev,
              [scopedAthleteKey(resolvedActiveAthlete.id)]: [],
            }))
          }
          onSelectAthlete={setActiveAthleteId}
        />
      )}

      {/* Mode 3: Multi-Event WA Calculator */}
      {spec.mode === 'MULTI' && (
        <div className="rounded-xl bg-ap-carbon border border-ap-edge p-3 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-ap-chalk">
              World Athletics {spec.label} Scorer · {resolvedActiveAthlete.name}
            </span>
            {eventCode === 'PENT' && (
              <div className="flex gap-1.5 font-mono text-xs">
                {(['F', 'M'] as const).map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setMultiGender(g)}
                    className={`min-h-[44px] sm:min-h-[34px] px-3 rounded-lg font-bold cursor-pointer ${
                      multiGender === g
                        ? 'bg-ap-volt text-ap-volt-ink'
                        : 'bg-ap-turf text-ap-chalk border border-ap-edge'
                    }`}
                  >
                    {g === 'F' ? 'Girls / Women (Indoor)' : 'Boys / Men'}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
            {MULTI_DISCIPLINES[activeMultiKey].map((d) => (
              <label key={d.key} className="space-y-1">
                <span className="flex items-center justify-between text-2xs font-mono text-ap-muted-dark">
                  <span>{d.label}</span>
                  <strong className="text-ap-volt tabular-nums">
                    {activeMultiScore?.breakdown[d.key] ?? 0} pts
                  </strong>
                </span>
                <input
                  type="text"
                  data-testid={`multi-input-${d.key}`}
                  value={activeMultiRaw[d.key] || ''}
                  onChange={(e) => {
                    const athKey = scopedAthleteKey(resolvedActiveAthlete.id);
                    setMultiByAthleteId((prev) => ({
                      ...prev,
                      [athKey]: {
                        ...(prev[athKey] || {}),
                        [d.key]: e.target.value,
                      },
                    }));
                  }}
                  placeholder={d.placeholder}
                  className="w-full min-h-[44px] rounded-lg bg-ap-obsidian border border-ap-edge px-2.5 font-mono text-xs font-bold text-ap-chalk"
                />
              </label>
            ))}
          </div>
        </div>
      )}

      {/* Live Series Summary + Save Flight Sheet CTA */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-ap-turf border border-ap-edge px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums">
          {spec.mode === 'MULTI' ? (
            <span className="inline-flex items-center gap-1.5 font-extrabold text-ap-volt text-sm">
              <Award className="w-4 h-4" />
              Total: {activeMultiScore?.totalPoints ?? 0} pts
            </span>
          ) : (
            <span>
              Best ({resolvedActiveAthlete.name}):{' '}
              <strong data-testid="field-sheet-best-mark" className="text-ap-volt">
                {activeSeriesSummary.bestMarkMeters
                  ? formatFieldMarkDual(activeSeriesSummary.bestMarkMeters)
                  : '—'}
              </strong>
            </span>
          )}
          <span>
            Contacts:{' '}
            <strong className="text-ap-chalk">
              {activeSeriesSummary.totalContacts}
            </strong>
          </span>
          {complexityTier === 'PRO' && (
            <span className="inline-flex items-center gap-1">
              <Flame className="w-3.5 h-3.5 text-ap-volt" />
              Est. Load:{' '}
              <strong className="text-ap-chalk">
                {activeSeriesSummary.estimatedLoadTss} TSS
              </strong>
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="field-sheet-export-csv-btn"
            onClick={handleExportFieldCsv}
            className="min-h-[44px] px-3 py-2 rounded-xl bg-ap-carbon text-ap-chalk border border-ap-edge font-mono font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer hover:border-ap-volt/60"
          >
            <Download className="w-3.5 h-3.5 text-ap-volt" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            data-testid="field-sheet-print-btn"
            onClick={handlePrintFieldSheet}
            className="min-h-[44px] px-3 py-2 rounded-xl bg-ap-carbon text-ap-chalk border border-ap-edge font-mono font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer hover:border-ap-volt/60"
          >
            <ClipboardText className="w-3.5 h-3.5 text-ap-volt" />
            <span>Print</span>
          </button>
          <button
            type="button"
            data-testid="field-sheet-save-btn"
            disabled={saving}
            onClick={() => void handleSaveFlightSheet()}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-ap-volt text-ap-volt-ink font-mono font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>
              {saving
                ? 'Saving…'
                : readyToSaveCount > 1
                  ? `Save Flight Sheet (${readyToSaveCount})`
                  : 'Save Flight Sheet'}
            </span>
          </button>
        </div>
      </div>

      {errorMessage && (
        <div role="alert" className="text-xs font-mono text-rose-400">
          {errorMessage}
        </div>
      )}
      {saveMessage && (
        <div
          data-testid="field-sheet-saved-banner"
          className="rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-3 py-2 text-xs font-mono font-bold text-emerald-300"
        >
          {saveMessage}
        </div>
      )}

      {recentLogs.length > 0 && (
        <div className="pt-2 border-t border-ap-edge space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-2xs font-mono uppercase tracking-wider text-ap-muted-dark">
              Recent Team Field &amp; Multi Logs
              {typeof activeTeam?.fieldMarkLogsTotalCount === 'number'
                ? ` (${activeTeam.fieldMarkLogsTotalCount} total)`
                : ''}
            </div>
            {activeTeam && !activeTeam.brand.teamId.startsWith('demo_') && (
              <button
                type="button"
                onClick={() => void handleLoadFullArchive()}
                disabled={archiveLoading}
                className="text-2xs font-mono text-ap-volt hover:underline cursor-pointer disabled:opacity-50"
              >
                {archiveLoading ? 'Loading archive…' : 'Refresh Full Archive'}
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {recentLogs.slice(0, 6).map((log) => (
              <div
                key={log.id}
                className="rounded-xl bg-ap-carbon border border-ap-edge px-3 py-2 flex items-center justify-between gap-2 text-xs font-mono"
              >
                <div className="min-w-0">
                  <div className="font-bold text-ap-chalk truncate">
                    {log.athleteName} · {log.eventCode}
                    {log.placeRank ? ` · #${log.placeRank}` : ''}
                    {log.isNoHeight ? ' · NH' : ''}
                  </div>
                  <div className="text-2xs text-ap-muted-dark truncate">
                    {log.date} · {log.isCompetition ? 'Meet' : 'Practice'}
                    {log.flightName ? ` · ${log.flightName}` : ''}
                    {log.implementSpec ? ` · ${log.implementSpec}` : ''}
                    {log.poleSpec ? ` · ${log.poleSpec}` : ''}
                  </div>
                </div>
                <span className="font-extrabold text-ap-volt shrink-0 tabular-nums">
                  {typeof log.multiPoints === 'number'
                    ? `${log.multiPoints} pts`
                    : log.bestMarkMeters
                      ? `${formatFieldMark(log.bestMarkMeters, unit)}${log.isWindAidedBest ? 'w' : ''}`
                      : log.isNoHeight
                        ? 'NH'
                        : 'Logged'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
