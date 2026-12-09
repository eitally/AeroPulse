import React, { Suspense, useMemo, useState } from 'react';
import {
  ALL_MEET_DAY_EVENTS,
  applyImportedAssignmentsToEntries,
  parseExternalHeatSheetForRoster,
  seedFieldFlights,
  seedTrackHeats,
  serializeMeetEntriesToPacketEntries,
  type MeetEntryRecord,
} from '../../../physiology/meetDayOpsEngine';
import type {
  CoachEventGroup,
  MeetSeedingAuthority,
  TeamSummaryWithRole,
} from '../../../types';
import { lazyWithRetry } from '../../../utils/lazyWithRetry';
import {
  eventMatchesCoachGroups,
  type ScheduledMeetItem,
} from '../../../utils/meetDayScheduleHelpers';
import {
  buildHeatSheetReconciliation,
  getEventLabel,
  type MeetSportMode,
} from '../../../utils/meetPlannerHelpers';
import { WorkspaceErrorBoundary } from '../../WorkspaceErrorBoundary';
import type { CoachDelegateTimingPreset } from '../../stopwatch/CoachDelegateTimingModal';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ClipboardPaste,
  Timer,
  Upload,
  Users,
} from '../../icons/PhosphorIcons';

const StadiumStagingCanvas = lazyWithRetry(
  () => import('../StadiumStagingCanvas').then((m) => ({ default: m.StadiumStagingCanvas })),
  { chunkKey: 'StadiumStagingCanvas', restoreTab: 'coach' }
);

export interface MeetPlannerStepTwoHeatsProps {
  meet: ScheduledMeetItem;
  sportMode: MeetSportMode;
  seedingAuthority: MeetSeedingAuthority;
  onChangeSeedingAuthority: (next: MeetSeedingAuthority) => void;
  entries: MeetEntryRecord[];
  onChangeEntries: (nextEntries: MeetEntryRecord[]) => void;
  partitionByDivision: boolean;
  onChangePartitionByDivision: (next: boolean) => void;
  activeTeam: TeamSummaryWithRole | null;
  allowedEventGroups?: CoachEventGroup[] | null;
  injuredMemberIds: Set<string>;
  initialShowVisualOval?: boolean;
  onLaunchEventStopwatch?: (preset: {
    meetTitle: string;
    meetDate: string;
    eventCode: string;
    runners: Array<{ membershipId?: string; athleteName: string; laneOrHip?: string }>;
  }) => void;
  onDelegateEventTimer?: (preset: CoachDelegateTimingPreset) => void;
  onBackToStepOne: () => void;
  onGoToStepThree: () => void;
}

export const MeetPlannerStepTwoHeats: React.FC<MeetPlannerStepTwoHeatsProps> = ({
  meet,
  sportMode,
  seedingAuthority,
  onChangeSeedingAuthority,
  entries,
  onChangeEntries,
  partitionByDivision,
  onChangePartitionByDivision,
  activeTeam,
  allowedEventGroups,
  injuredMemberIds,
  initialShowVisualOval = false,
  onLaunchEventStopwatch,
  onDelegateEventTimer,
  onBackToStepOne,
  onGoToStepThree,
}) => {
  const isHomeMeet = seedingAuthority === 'HOST_DUAL_MEET';
  const [showPasteImporter, setShowPasteImporter] = useState<boolean>(!isHomeMeet);
  const [showVisualOval, setShowVisualOval] = useState<boolean>(initialShowVisualOval);
  const [rawText, setRawText] = useState<string>('');
  const [ignoredLines, setIgnoredLines] = useState<Set<string>>(() => new Set());
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [hostSlowToFast, setHostSlowToFast] = useState<boolean>(true);

  const activeEntries = useMemo(
    () =>
      entries.filter(
        (e) => !e.scratched && eventMatchesCoachGroups(e.eventCode, allowedEventGroups)
      ),
    [entries, allowedEventGroups]
  );

  const availableEventCodes = useMemo(() => {
    const set = new Set<string>();
    for (const e of activeEntries) set.add(e.eventCode);
    return Array.from(set);
  }, [activeEntries]);

  const [selectedEventCode, setSelectedEventCode] = useState<string>(
    () => availableEventCodes[0] || (sportMode === 'CROSS_COUNTRY' ? '5000m' : '1600m')
  );

  const effectiveEventCode = availableEventCodes.includes(selectedEventCode)
    ? selectedEventCode
    : availableEventCodes[0] || selectedEventCode;

  const memberships = activeTeam?.memberships || [];
  const rosterAthletes = useMemo(
    () =>
      memberships.filter(
        (m) => m.role === 'ATHLETE' && m.status !== 'REVOKED' && m.status !== 'ALUMNI'
      ),
    [memberships]
  );

  const packetEntries = useMemo(() => serializeMeetEntriesToPacketEntries(entries), [entries]);

  const parseResult = useMemo(
    () =>
      parseExternalHeatSheetForRoster(rawText, packetEntries, memberships, {
        teamName: activeTeam?.brand.name,
        teamShortName: activeTeam?.brand.shortName,
      }),
    [rawText, packetEntries, memberships, activeTeam?.brand.name, activeTeam?.brand.shortName]
  );

  const reconciliation = useMemo(
    () =>
      buildHeatSheetReconciliation({
        parseResult,
        existingEntries: entries,
        memberships,
      }),
    [parseResult, entries, memberships]
  );

  const visibleUnmatched = useMemo(
    () => reconciliation.unmatchedItems.filter((item) => !ignoredLines.has(item.rawLine)),
    [reconciliation.unmatchedItems, ignoredLines]
  );

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setRawText(reader.result);
        setIgnoredLines(new Set());
        setImportNotice(null);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const replaceUnmatchedLineName = (rawLine: string, targetRosterName: string) => {
    setRawText((prev) =>
      prev
        .split(/\r?\n/)
        .map((ln) => (ln.trim() === rawLine.trim() ? `${ln} ${targetRosterName}` : ln))
        .join('\n')
    );
  };

  const handleAddWalkOnEntry = (extractedName: string, rawLine: string) => {
    const cleanName = extractedName.trim() || 'Walk-On Athlete';
    const newEntry: MeetEntryRecord = {
      id: `me_walkon_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      athleteId: `walkon_${Date.now()}`,
      athleteName: cleanName,
      genderDivision: 'M',
      division: 'Varsity',
      eventCode: effectiveEventCode || (sportMode === 'CROSS_COUNTRY' ? '5000m' : '1600m'),
      seedMark: 'NT',
      assignmentSource: 'CLERK_OVERRIDE',
    };
    onChangeEntries([...entries, newEntry]);
    setIgnoredLines((prev) => new Set(prev).add(rawLine));
    setImportNotice(`Added walk-on athlete ${cleanName} to ${getEventLabel(newEntry.eventCode)}.`);
  };

  const handleApplyOfficialSheet = () => {
    const applied = applyImportedAssignmentsToEntries({
      entries,
      parseResult,
      mode: 'MERGE_PRESERVE_CLERK',
    });
    onChangeEntries(applied.entries);
    setImportNotice(
      `Applied ${parseResult.matchedAssignments.length} official assignment${
        parseResult.matchedAssignments.length === 1 ? '' : 's'
      } (${applied.updatedCount} updated, ${applied.addedCount} added).`
    );
  };

  const handleUpdateSlotOverride = (
    entryId: string,
    patch: { officialHeat?: number; officialLaneOrHip?: string }
  ) => {
    onChangeEntries(
      entries.map((e) =>
        e.id === entryId
          ? {
              ...e,
              ...patch,
              assignmentSource: 'CLERK_OVERRIDE',
            }
          : e
      )
    );
  };

  const selectedEventSpec = ALL_MEET_DAY_EVENTS.find((ev) => ev.code === effectiveEventCode);
  const isFieldEvent = selectedEventSpec?.category === 'FIELD';

  const autoSeededTrackHeats = useMemo(() => {
    if (!isHomeMeet || isFieldEvent || !effectiveEventCode) return [];
    const rows = seedTrackHeats(
      activeEntries,
      effectiveEventCode,
      selectedEventSpec?.defaultLanes || 8,
      partitionByDivision,
      { slowToFast: hostSlowToFast }
    );
    const groups = new Map<
      string,
      { key: string; divisionLabel: string; heatNumber: number; rows: typeof rows }
    >();
    for (const r of rows) {
      const divLabel = r.partitionLabel || r.division || '';
      const key = `${divLabel || 'all'}-h${r.heatNumber}`;
      const existing = groups.get(key);
      if (existing) {
        existing.rows.push(r);
      } else {
        groups.set(key, { key, divisionLabel: divLabel, heatNumber: r.heatNumber, rows: [r] });
      }
    }
    return Array.from(groups.values());
  }, [
    isHomeMeet,
    isFieldEvent,
    activeEntries,
    effectiveEventCode,
    selectedEventSpec?.defaultLanes,
    partitionByDivision,
    hostSlowToFast,
  ]);

  const autoSeededFieldFlights = useMemo(() => {
    if (!isHomeMeet || !isFieldEvent || !effectiveEventCode) return [];
    const rows = seedFieldFlights(activeEntries, effectiveEventCode, 12, partitionByDivision);
    const groups = new Map<
      string,
      { key: string; divisionLabel: string; flightNumber: number; rows: typeof rows }
    >();
    for (const r of rows) {
      const divLabel = r.partitionLabel || r.division || '';
      const key = `${divLabel || 'all'}-f${r.flightNumber}`;
      const existing = groups.get(key);
      if (existing) {
        existing.rows.push(r);
      } else {
        groups.set(key, { key, divisionLabel: divLabel, flightNumber: r.flightNumber, rows: [r] });
      }
    }
    return Array.from(groups.values());
  }, [isHomeMeet, isFieldEvent, activeEntries, effectiveEventCode, partitionByDivision]);

  const selectedEventEntries = useMemo(
    () =>
      activeEntries
        .filter((e) => e.eventCode === effectiveEventCode)
        .sort(
          (a, b) =>
            (a.officialHeat ?? 999) - (b.officialHeat ?? 999) ||
            a.athleteName.localeCompare(b.athleteName)
        ),
    [activeEntries, effectiveEventCode]
  );

  return (
    <div data-testid="meet-planner-step2" className="space-y-4">
      {/* Companion Clarity Banner + Step 2 Navigation */}
      <div className="rounded-xl liquid-glass p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2 py-0.5 rounded font-mono text-2xs font-bold ap-status-info">
              TEAM COMPANION
            </span>
            <h3 className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk">
              {sportMode === 'CROSS_COUNTRY'
                ? 'Official Race Sheets & Starting Boxes'
                : 'Heats, Lanes & Field Flights'}
            </h3>
          </div>
          <p className="text-xs text-ap-muted dark:text-ap-muted-dark max-w-2xl">
            Hy-Tek, Athletic.net, and FinishLynx remain the canonical meet execution source. Paste the official heat/race sheet below for either Away or Home meets, or auto-seed a simple Home dual.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="step2-back-roster-btn"
            onClick={onBackToStepOne}
            className="ap-btn-secondary !min-h-[40px] sm:!min-h-[36px] px-3 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back: Roster</span>
          </button>
          <button
            type="button"
            data-testid="step2-next-publish-btn"
            onClick={onGoToStepThree}
            className="ap-btn-primary !min-h-[40px] sm:!min-h-[36px] px-4 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <span>Next: Review &amp; Publish</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Mode & Action Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-ap-chalk dark:bg-[#121413] border border-ap-frame/20 dark:border-white/15 text-xs font-bold">
            <button
              type="button"
              data-testid="meet-authority-external"
              aria-pressed={!isHomeMeet}
              onClick={() => {
                onChangeSeedingAuthority('EXTERNAL_MEET');
                setShowPasteImporter(true);
              }}
              className={`min-h-[36px] sm:min-h-[32px] px-3 rounded-md cursor-pointer ${
                !isHomeMeet
                  ? 'bg-ap-ink text-[#F6F3EC] dark:bg-[#D8FF2A] dark:text-[#121413]'
                  : 'text-ap-muted dark:text-ap-muted-dark'
              }`}
            >
              Away / Invite (Host Seeds)
            </button>
            <button
              type="button"
              data-testid="meet-authority-host"
              aria-pressed={isHomeMeet}
              onClick={() => onChangeSeedingAuthority('HOST_DUAL_MEET')}
              className={`min-h-[36px] sm:min-h-[32px] px-3 rounded-md cursor-pointer ${
                isHomeMeet
                  ? 'bg-ap-ink text-[#F6F3EC] dark:bg-[#D8FF2A] dark:text-[#121413]'
                  : 'text-ap-muted dark:text-ap-muted-dark'
              }`}
            >
              Home / Dual (Auto-Seed)
            </button>
          </div>

          <button
            type="button"
            data-testid="toggle-external-heat-import-btn"
            aria-expanded={showPasteImporter}
            onClick={() => setShowPasteImporter((v) => !v)}
            className={`min-h-[38px] sm:min-h-[34px] px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
              showPasteImporter ? 'ap-nav-volt-active' : 'ap-btn-secondary'
            }`}
          >
            <ClipboardPaste className="w-3.5 h-3.5" />
            <span>
              {showPasteImporter ? 'Hide Canonical Sheet Importer' : 'Paste Canonical Heat Sheet'}
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isHomeMeet && (
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-ap-ink dark:text-ap-chalk cursor-pointer">
              <input
                type="checkbox"
                checked={partitionByDivision}
                onChange={(e) => onChangePartitionByDivision(e.target.checked)}
                className="accent-[#B83A24]"
              />
              <span>Split Boys/Girls &amp; Div</span>
            </label>
          )}
          {sportMode === 'TRACK_FIELD' && (
            <button
              type="button"
              data-testid="meets-subview-stadium"
              aria-pressed={showVisualOval}
              onClick={() => setShowVisualOval((v) => !v)}
              className={`min-h-[38px] sm:min-h-[34px] px-3.5 rounded-full text-xs font-bold cursor-pointer ${
                showVisualOval
                  ? 'bg-ap-ink text-[#F6F3EC] dark:bg-[#D8FF2A] dark:text-[#121413]'
                  : 'ap-btn-secondary'
              }`}
            >
              {showVisualOval ? 'Hide Visual 400m Oval' : 'Visual 400m Oval'}
            </button>
          )}
        </div>
      </div>

      {/* Optional Visual 400m Stadium Staging Canvas */}
      {showVisualOval && sportMode === 'TRACK_FIELD' && (
        <WorkspaceErrorBoundary fallbackTitle="Stadium Staging Canvas" restoreTab="coach">
          <Suspense
            fallback={
              <div className="h-72 rounded-xl liquid-glass-subtle flex items-center justify-center text-xs font-mono text-ap-muted">
                Loading Visual 400m Oval…
              </div>
            }
          >
            <StadiumStagingCanvas
              key={meet.id}
              meetTitle={meet.title}
              entries={entries}
              activeTeam={activeTeam}
              allowedEventGroups={allowedEventGroups}
              injuredMemberIds={injuredMemberIds}
              onJumpToEntries={onBackToStepOne}
              onScratchEntry={(entryId) => {
                onChangeEntries(
                  entries.map((e) => (e.id === entryId ? { ...e, scratched: true } : e))
                );
              }}
            />
          </Suspense>
        </WorkspaceErrorBoundary>
      )}

      {/* Paste Canonical Heat Sheet + OPEN Reconciliation Review Panel */}
      {showPasteImporter && (
        <div
          data-testid="external-heat-sheet-import-panel"
          className="rounded-xl liquid-glass p-4 space-y-3 border border-ap-frame/20 dark:border-white/15"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-ap-ink dark:text-ap-chalk">
                Paste or Upload Canonical Heat Sheet (Hy-Tek, AthleticLIVE, FinishLynx .evt)
              </h4>
              <p className="text-2xs text-ap-muted dark:text-ap-muted-dark">
                Works for both Away invites and Home meets seeded in 3rd-party software. Any spelling mismatch, walk-on, or JV/Varsity swap is flagged immediately below.
              </p>
            </div>
            <label className="ap-btn-secondary !min-h-[36px] px-3 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0">
              <Upload className="w-3.5 h-3.5" />
              <span>Upload .evt / .txt</span>
              <input
                type="file"
                accept=".evt,.txt,.csv,.lff,.lif"
                onChange={handleFileUpload}
                className="sr-only"
              />
            </label>
          </div>

          <textarea
            data-testid="external-heat-sheet-textarea"
            rows={4}
            value={rawText}
            onChange={(e) => {
              setRawText(e.target.value);
              setImportNotice(null);
            }}
            placeholder="Paste official heat sheet, XC race assignments, or FinishLynx lynx.evt rows here..."
            className="w-full rounded-lg border border-ap-frame/25 dark:border-white/20 bg-white dark:bg-[#121413] p-2.5 font-mono text-xs text-ap-ink dark:text-ap-chalk"
          />

          {importNotice && (
            <div role="status" className="rounded-lg ap-status-prime px-3 py-2 text-xs font-bold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{importNotice}</span>
            </div>
          )}

          {rawText.trim().length > 0 && (
            <div data-testid="heat-sheet-reconciliation-panel" className="space-y-3">
              {/* Summary & Apply Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg ap-card-inset px-3 py-2 text-xs">
                <div className="flex flex-wrap items-center gap-2 font-mono text-2xs">
                  <span data-testid="external-import-matched-count" className="font-bold text-ap-ink dark:text-ap-chalk">
                    {parseResult.matchedAssignments.length} matched
                  </span>
                  {reconciliation.divisionMoves.length > 0 && (
                    <span className="px-2 py-0.5 rounded ap-status-caution font-bold">
                      {reconciliation.divisionMoves.length} JV/Varsity move
                      {reconciliation.divisionMoves.length === 1 ? '' : 's'}
                    </span>
                  )}
                  {visibleUnmatched.length > 0 && (
                    <span className="px-2 py-0.5 rounded ap-status-strained font-bold">
                      {visibleUnmatched.length} unmatched / typo review
                    </span>
                  )}
                  {reconciliation.missingEnteredEntries.length > 0 && (
                    <span className="px-2 py-0.5 rounded ap-status-caution font-bold">
                      {reconciliation.missingEnteredEntries.length} entered missing from sheet
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  data-testid="external-import-apply-btn"
                  disabled={parseResult.matchedAssignments.length === 0}
                  onClick={handleApplyOfficialSheet}
                  className="ap-btn-primary !min-h-[36px] px-4 text-xs font-bold disabled:opacity-45 cursor-pointer"
                >
                  Apply {parseResult.matchedAssignments.length} Official Assignment
                  {parseResult.matchedAssignments.length === 1 ? '' : 's'}
                </button>
              </div>

              {/* 1. Division / Race Moves (e.g. XC 5th-7th runners) */}
              {reconciliation.divisionMoves.length > 0 && (
                <div
                  data-testid="reconciliation-division-moves"
                  className="rounded-lg border border-amber-500/35 bg-amber-50/70 dark:bg-amber-950/20 p-3 space-y-1.5 text-xs"
                >
                  <div className="font-mono text-2xs font-bold uppercase text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>Division / Race Changes Detected ({reconciliation.divisionMoves.length})</span>
                  </div>
                  {reconciliation.divisionMoves.map((mv, idx) => (
                    <div
                      key={`${mv.athleteName}-${mv.eventCode}-${idx}`}
                      className="flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <span className="font-bold text-ap-ink dark:text-ap-chalk">
                        {mv.athleteName} ({mv.eventCode})
                      </span>
                      <span className="font-mono text-2xs font-bold text-amber-800 dark:text-amber-300">
                        {mv.previousDivision} → {mv.importedDivision} (will update on Apply)
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* 2. Unmatched / Spelling Typo / Walk-On Queue (Always OPEN!) */}
              {visibleUnmatched.length > 0 && (
                <div
                  data-testid="reconciliation-unmatched-queue"
                  className="rounded-lg border border-rose-500/35 bg-rose-50/60 dark:bg-rose-950/20 p-3 space-y-2 text-xs"
                >
                  <div className="font-mono text-2xs font-bold uppercase text-rose-800 dark:text-rose-300 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>Needs Review — Unmatched / Spelling / Walk-On ({visibleUnmatched.length})</span>
                  </div>
                  <div className="space-y-1.5 max-h-48 overflow-y-auto">
                    {visibleUnmatched.slice(0, 20).map((item) => (
                      <div
                        key={`${item.index}-${item.rawLine}`}
                        className="rounded-md bg-white dark:bg-[#141715] border border-ap-frame/15 dark:border-white/10 p-2 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="font-mono text-2xs text-ap-ink dark:text-ap-chalk truncate">
                            {item.rawLine}
                          </div>
                          {item.suggestedMember && (
                            <div className="text-2xs font-semibold text-emerald-700 dark:text-emerald-300">
                              Likely typo for: {item.suggestedMember.name} ({item.suggestedMember.squadGroup})
                            </div>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1 shrink-0">
                          {item.suggestedMember && (
                            <button
                              type="button"
                              data-testid={`reconcile-fuzzy-accept-${item.index}`}
                              onClick={() =>
                                replaceUnmatchedLineName(item.rawLine, item.suggestedMember!.name)
                              }
                              className="min-h-[30px] px-2.5 rounded bg-emerald-700 text-white text-2xs font-bold cursor-pointer"
                            >
                              Link to {item.suggestedMember.name}
                            </button>
                          )}
                          <select
                            aria-label={`Link unmatched line ${item.index + 1} to roster athlete`}
                            defaultValue=""
                            onChange={(e) => {
                              if (e.target.value) {
                                replaceUnmatchedLineName(item.rawLine, e.target.value);
                              }
                            }}
                            className="min-h-[30px] rounded border border-ap-frame/25 dark:border-white/20 bg-white dark:bg-[#121413] px-1.5 text-2xs"
                          >
                            <option value="">Link roster…</option>
                            {rosterAthletes.map((m) => (
                              <option key={m.membershipId} value={m.invitedName}>
                                {m.invitedName}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => handleAddWalkOnEntry(item.extractedName, item.rawLine)}
                            className="min-h-[30px] px-2 rounded ap-card-inset text-2xs font-bold text-ap-ink dark:text-ap-chalk cursor-pointer"
                          >
                            + Walk-On
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setIgnoredLines((prev) => new Set(prev).add(item.rawLine))
                            }
                            className="min-h-[30px] px-2 text-2xs text-ap-muted hover:underline cursor-pointer"
                          >
                            Ignore
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 3. Entered Athletes Missing from Pasted Sheet */}
              {reconciliation.missingEnteredEntries.length > 0 && (
                <div
                  data-testid="reconciliation-missing-entered"
                  className="rounded-lg border border-ap-frame/20 dark:border-white/15 bg-white dark:bg-[#141715] p-3 space-y-1.5 text-xs"
                >
                  <div className="font-mono text-2xs font-bold uppercase text-ap-muted dark:text-ap-muted-dark">
                    Entered in Step 1, Not Found on Pasted Sheet ({reconciliation.missingEnteredEntries.length})
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {reconciliation.missingEnteredEntries.slice(0, 12).map((miss) => (
                      <span
                        key={miss.entryId}
                        className="inline-flex items-center gap-1.5 px-2 py-1 rounded ap-card-inset text-2xs font-semibold"
                      >
                        <span>
                          {miss.athleteName} ({miss.eventCode})
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onChangeEntries(
                              entries.map((e) =>
                                e.id === miss.entryId ? { ...e, scratched: true } : e
                              )
                            )
                          }
                          className="text-rose-700 dark:text-rose-300 font-bold hover:underline cursor-pointer"
                        >
                          Scratch
                        </button>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Event Selector Pills + Assigned Heats / Lanes / Flights Table */}
      <div className="rounded-xl liquid-glass p-4 space-y-4">
        {availableEventCodes.length === 0 ? (
          <div className="py-8 text-center space-y-2 text-xs text-ap-muted dark:text-ap-muted-dark">
            <Users className="w-7 h-7 mx-auto opacity-50" />
            <p className="font-bold text-ap-ink dark:text-ap-chalk">
              No athletes entered yet.
            </p>
            <p>
              Go back to <strong>Step 1 (Roster &amp; Events)</strong> to assign athletes, or paste an official heat sheet above.
            </p>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-ap-frame/15 dark:border-white/10">
              <div className="flex flex-wrap items-center gap-1.5">
                {availableEventCodes.map((code) => {
                  const active = effectiveEventCode === code;
                  return (
                    <button
                      key={code}
                      type="button"
                      onClick={() => setSelectedEventCode(code)}
                      className={`min-h-[34px] px-3 rounded-md font-mono text-2xs font-bold cursor-pointer transition-colors ${
                        active
                          ? 'bg-ap-ink text-[#F6F3EC] dark:bg-[#D8FF2A] dark:text-[#121413]'
                          : 'ap-card-inset text-ap-ink dark:text-ap-chalk hover:opacity-85'
                      }`}
                    >
                      {code} ({activeEntries.filter((e) => e.eventCode === code).length})
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {isHomeMeet && !isFieldEvent && (
                  <button
                    type="button"
                    onClick={() => setHostSlowToFast((v) => !v)}
                    className="min-h-[32px] px-2.5 rounded ap-card-inset font-mono text-2xs font-bold cursor-pointer"
                  >
                    Order: {hostSlowToFast ? 'Slow → Fast' : 'Fast → Slow'}
                  </button>
                )}
                {onLaunchEventStopwatch && selectedEventEntries.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      onLaunchEventStopwatch({
                        meetTitle: meet.title,
                        meetDate: meet.date,
                        eventCode: effectiveEventCode,
                        runners: selectedEventEntries.map((r) => ({
                          membershipId: r.athleteId,
                          athleteName: r.athleteName,
                          laneOrHip: r.officialLaneOrHip,
                        })),
                      })
                    }
                    className="ap-btn-secondary !min-h-[32px] px-2.5 text-2xs font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Timer className="w-3.5 h-3.5" />
                    <span>Time Event</span>
                  </button>
                )}
                {onDelegateEventTimer && selectedEventEntries.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      onDelegateEventTimer({
                        meetTitle: meet.title,
                        meetDate: meet.date,
                        eventCode: effectiveEventCode,
                        runners: selectedEventEntries.map((r) => ({
                          membershipId: r.athleteId,
                          athleteName: r.athleteName,
                          hipOrLane: r.officialLaneOrHip,
                        })),
                      })
                    }
                    className="ap-btn-secondary !min-h-[32px] px-2.5 text-2xs font-bold cursor-pointer"
                  >
                    Delegate Timer
                  </button>
                )}
              </div>
            </div>

            {/* Home Auto-Seed Preview (when in Home/Dual mode) */}
            {isHomeMeet && !isFieldEvent && autoSeededTrackHeats.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {autoSeededTrackHeats.map((heat) => (
                  <div
                    key={heat.key}
                    className="rounded-lg ap-card-inset p-3 space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between font-mono text-2xs font-bold">
                      <span className="text-ap-ink dark:text-ap-chalk uppercase">
                        {heat.divisionLabel ? `${heat.divisionLabel} · ` : ''}Heat {heat.heatNumber}
                      </span>
                      <span className="text-ap-muted dark:text-ap-muted-dark">
                        {heat.rows.length} runners (Auto-Seeded)
                      </span>
                    </div>
                    <div className="divide-y divide-ap-frame/10 dark:divide-white/10">
                      {heat.rows.map((laneRow) => (
                        <div
                          key={`${laneRow.athleteId}-${laneRow.lane}`}
                          className="py-1.5 flex items-center justify-between gap-2"
                        >
                          <span className="font-mono text-2xs font-bold text-ap-clay dark:text-ap-volt w-14">
                            {laneRow.positionLabel || `Lane ${laneRow.lane}`}
                          </span>
                          <span className="font-bold text-ap-ink dark:text-ap-chalk flex-1 truncate">
                            {laneRow.athleteName}
                          </span>
                          <span className="font-mono text-2xs text-ap-muted dark:text-ap-muted-dark tabular-nums">
                            {laneRow.seedMark || 'NT'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {isHomeMeet && isFieldEvent && autoSeededFieldFlights.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {autoSeededFieldFlights.map((flight) => (
                  <div
                    key={flight.key}
                    className="rounded-lg ap-card-inset p-3 space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between font-mono text-2xs font-bold">
                      <span className="text-ap-ink dark:text-ap-chalk uppercase">
                        {flight.divisionLabel ? `${flight.divisionLabel} · ` : ''}Flight {flight.flightNumber}
                      </span>
                      <span className="text-ap-muted dark:text-ap-muted-dark">
                        {flight.rows.length} athletes
                      </span>
                    </div>
                    <div className="divide-y divide-ap-frame/10 dark:divide-white/10">
                      {flight.rows.map((row, idx) => (
                        <div
                          key={`${row.athleteId}-${idx}`}
                          className="py-1.5 flex items-center justify-between gap-2"
                        >
                          <span className="font-mono text-2xs font-bold text-ap-muted w-8">
                            #{idx + 1}
                          </span>
                          <span className="font-bold text-ap-ink dark:text-ap-chalk flex-1 truncate">
                            {row.athleteName}
                          </span>
                          <span className="font-mono text-2xs text-ap-muted dark:text-ap-muted-dark tabular-nums">
                            {row.seedMark || 'NM'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Official / Clerk-Editable Slot List (Works cleanly for Away, XC, or Home overrides) */}
            {(!isHomeMeet || sportMode === 'CROSS_COUNTRY') && (
              <div className="divide-y divide-ap-frame/10 dark:divide-white/10 text-xs">
                {selectedEventEntries.map((entry) => (
                  <div
                    key={entry.id}
                    className="py-2.5 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-ap-ink dark:text-ap-chalk">
                        {entry.athleteName}{' '}
                        <span className="font-mono text-2xs text-ap-muted dark:text-ap-muted-dark">
                          · {entry.division || 'Varsity'} · Seed {entry.seedMark || 'NT'}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 font-mono text-2xs">
                      <label className="inline-flex items-center gap-1">
                        <span className="text-ap-muted">
                          {sportMode === 'CROSS_COUNTRY' ? 'Race' : isFieldEvent ? 'Flight' : 'Heat'}
                        </span>
                        <input
                          type="number"
                          min={1}
                          value={entry.officialHeat ?? ''}
                          onChange={(e) =>
                            handleUpdateSlotOverride(entry.id, {
                              officialHeat: e.target.value ? Number(e.target.value) : undefined,
                            })
                          }
                          placeholder="TBD"
                          className="w-14 min-h-[32px] rounded border border-ap-frame/25 dark:border-white/20 bg-white dark:bg-[#141715] px-1.5 text-center"
                        />
                      </label>
                      <label className="inline-flex items-center gap-1">
                        <span className="text-ap-muted">
                          {sportMode === 'CROSS_COUNTRY' ? 'Box' : isFieldEvent ? 'Order' : 'Lane/Hip'}
                        </span>
                        <input
                          type="text"
                          value={entry.officialLaneOrHip ?? ''}
                          onChange={(e) =>
                            handleUpdateSlotOverride(entry.id, {
                              officialLaneOrHip: e.target.value || undefined,
                            })
                          }
                          placeholder="TBD"
                          className="w-20 min-h-[32px] rounded border border-ap-frame/25 dark:border-white/20 bg-white dark:bg-[#141715] px-1.5 text-center"
                        />
                      </label>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
