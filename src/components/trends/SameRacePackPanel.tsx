import React, { useMemo, useState } from 'react';
import { ExternalLink, Flag } from '../icons/PhosphorIcons';
import type {
  DistanceUnit,
  TrainingPodMemberSnapshot,
  UnifiedActivity,
  WorkoutQuickLog,
} from '../../types';
import {
  buildRacePackDossier,
  isValidExternalHttpsUrl,
  resolveRaceMetadata,
} from '../../physiology/racePackEngine';
import { formatDistance, formatDuration, formatPace } from '../../utils/formatters';
import { useIsMobileViewport } from '../../hooks/useIsMobileViewport';

export interface SameRacePackPanelProps {
  activities: UnifiedActivity[];
  distanceUnit: DistanceUnit;
  podMembers?: TrainingPodMemberSnapshot[];
  onUpdateActivityQuickLog?: (
    activityId: string,
    quickLog: WorkoutQuickLog,
    opts?: { syncGear?: boolean }
  ) => void;
}

export const SameRacePackPanel: React.FC<SameRacePackPanelProps> = ({
  activities,
  distanceUnit,
  podMembers,
  onUpdateActivityQuickLog,
}) => {
  const isMobile = useIsMobileViewport(768);
  const raceCandidates = useMemo(() => {
    const taggedEntries: Array<{ act: UnifiedActivity; priority: number }> = [];
    const recentRuns: UnifiedActivity[] = [];
    const sorted = [...activities]
      .filter((a) => a.sportCategory === 'Running')
      .sort((a, b) => (b.startDateLocal || '').localeCompare(a.startDateLocal || ''));
    const priorityFor = (src: ReturnType<typeof resolveRaceMetadata>['source']) =>
      src === 'OFFICIAL_FAT' ? 0 : src === 'USER_TAGGED' ? 1 : 2;
    for (const a of sorted) {
      const m = resolveRaceMetadata(a);
      if (m.isRace) taggedEntries.push({ act: a, priority: priorityFor(m.source) });
      else if (recentRuns.length < 10) recentRuns.push(a);
    }
    taggedEntries.sort(
      (a, b) =>
        a.priority - b.priority ||
        (b.act.startDateLocal || '').localeCompare(a.act.startDateLocal || '')
    );
    return { taggedOrDetected: taggedEntries.map((e) => e.act), recentRuns };
  }, [activities]);

  const [selectedRaceId, setSelectedRaceId] = useState<string>(
    () => raceCandidates.taggedOrDetected[0]?.id || raceCandidates.recentRuns[0]?.id || ''
  );
  const [editingLink, setEditingLink] = useState(false);
  const [formUrl, setFormUrl] = useState('');
  const [formTime, setFormTime] = useState('');
  const [formPlace, setFormPlace] = useState('');
  const [formErr, setFormErr] = useState<string | null>(null);

  const activeRaceAct = useMemo(
    () =>
      activities.find((a) => a.id === selectedRaceId) ||
      raceCandidates.taggedOrDetected[0] ||
      raceCandidates.recentRuns[0] ||
      null,
    [activities, selectedRaceId, raceCandidates]
  );

  const dossier = useMemo(
    () =>
      activeRaceAct
        ? buildRacePackDossier(activeRaceAct, activities, podMembers, distanceUnit)
        : null,
    [activeRaceAct, activities, podMembers, distanceUnit]
  );

  const handleToggleTagAsRace = () => {
    if (!activeRaceAct || !onUpdateActivityQuickLog || !dossier) return;
    const prev = activeRaceAct.quickLog || {
      rpe: 8,
      feelRating: 'STRONG' as const,
      loggedAt: new Date().toISOString(),
    };
    onUpdateActivityQuickLog(activeRaceAct.id, {
      ...prev,
      isRace: !dossier.meta.isRace,
      raceEventName: prev.raceEventName || activeRaceAct.name,
      loggedAt: new Date().toISOString(),
    });
  };

  const handleSaveOfficialLink = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRaceAct || !onUpdateActivityQuickLog) return;
    if (formUrl.trim() && !isValidExternalHttpsUrl(formUrl)) {
      setFormErr('Results URL must start with https://');
      return;
    }
    let parsedSecs: number | undefined;
    const tRaw = formTime.trim();
    if (/^\d{1,2}:\d{2}(?::\d{2})?(?:\.\d{1,2})?$/.test(tRaw)) {
      const parts = tRaw.split(':').map(Number);
      parsedSecs =
        parts.length === 3
          ? parts[0] * 3600 + parts[1] * 60 + parts[2]
          : parts[0] * 60 + parts[1];
    }
    const prev = activeRaceAct.quickLog || {
      rpe: 9,
      feelRating: 'STRONG' as const,
      loggedAt: new Date().toISOString(),
    };
    onUpdateActivityQuickLog(activeRaceAct.id, {
      ...prev,
      isRace: true,
      raceEventName: prev.raceEventName || activeRaceAct.name,
      officialResultUrl: formUrl.trim() || prev.officialResultUrl,
      officialTimeSecs: parsedSecs ?? prev.officialTimeSecs,
      officialDisplayTime: tRaw || prev.officialDisplayTime,
      officialPlaceFinish: formPlace.trim() || prev.officialPlaceFinish,
      loggedAt: new Date().toISOString(),
    });
    setFormErr(null);
    setEditingLink(false);
  };

  if (!activeRaceAct || !dossier) return null;

  const allDeltas = dossier.entries.flatMap((e) => e.cumulativeDeltaSecs);
  const absMax = Math.max(8, ...allDeltas.map((d) => Math.abs(d)));
  const W = isMobile ? 360 : 540;
  const H = 190;
  const pL = isMobile ? 42 : 44;
  const pR = isMobile ? 62 : 76;
  const pT = 18;
  const pB = 28;
  const svgFont = isMobile ? 11.5 : 10;
  const yOf = (d: number) => pT + ((absMax - d) / (absMax * 2)) * (H - pT - pB);
  const xOf = (idx: number) =>
    pL + (idx / Math.max(1, dossier.checkpoints.length - 1)) * (W - pL - pR);

  return (
    <section
      data-testid="same-race-pack-panel"
      className="space-y-6"
    >
      {/* Open Broadsheet Race Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="font-sans text-xl sm:text-2xl font-extrabold tracking-tight leading-tight">
              {dossier.meta.eventName}
            </h2>
            <span
              className={`inline-block whitespace-nowrap px-2.5 py-0.5 rounded-full font-mono text-[11px] font-bold ${
                dossier.meta.source === 'OFFICIAL_FAT'
                  ? 'bg-[#1E4D36] text-white'
                  : dossier.meta.isRace
                    ? 'bg-[#EDE9DF] dark:bg-[#242826] text-[#121413] dark:text-[#F6F3EC]'
                    : 'bg-[#EDE9DF] dark:bg-[#242826] text-[#57544D] dark:text-[#A39E93]'
              }`}
            >
              {dossier.meta.source === 'OFFICIAL_FAT'
                ? 'Official FAT'
                : dossier.meta.source === 'USER_TAGGED'
                  ? 'Tagged Race'
                  : dossier.meta.source === 'AUTO_DETECTED'
                    ? 'Auto-Detected Race'
                    : 'Workout'}
            </span>
          </div>

          {/* Dual Official Timing + Watch Telemetry Summary */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums">
            {dossier.meta.officialDisplayTime && (
              <span>
                Official: <strong className="text-[#121413] dark:text-[#F6F3EC]">{dossier.meta.officialDisplayTime}</strong>
                {dossier.meta.officialPlaceFinish ? ` · ${dossier.meta.officialPlaceFinish}` : ''}
              </span>
            )}
            {dossier.meta.hasWatchTelemetry && (
              <span>
                Device:{' '}
                <strong className="text-[#121413] dark:text-[#F6F3EC]">
                  {formatDistance(dossier.meta.watchDistanceMeters, distanceUnit, 2)} ·{' '}
                  {formatDuration(dossier.meta.watchTimeSecs)}
                </strong>
                {dossier.meta.watchAvgHr > 0 ? ` · ${Math.round(dossier.meta.watchAvgHr)} bpm` : ''}
                {dossier.meta.watchGapSecsPerKm ? ` · ${formatPace(dossier.meta.watchGapSecsPerKm, distanceUnit)}` : ''}
              </span>
            )}
            {dossier.meta.officialResultUrl && (
              <a
                href={dossier.meta.officialResultUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-bold text-[#B83A24] dark:text-[#D8FF2A] hover:underline"
              >
                <span>Official Results</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        </div>

        {/* Race Picker & Tag/Link Actions */}
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Select race or run"
            data-testid="race-pack-selector"
            value={activeRaceAct.id}
            onChange={(e) => setSelectedRaceId(e.target.value)}
            className="min-h-[44px] sm:min-h-[40px] max-w-[220px] px-2.5 rounded-lg bg-transparent border border-[#CFC9BC] dark:border-[#2C312E] text-xs font-semibold"
          >
            {raceCandidates.taggedOrDetected.length > 0 && (
              <optgroup label="Races">
                {raceCandidates.taggedOrDetected.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </optgroup>
            )}
            {raceCandidates.recentRuns.length > 0 && (
              <optgroup label="Recent Runs (tag as race)">
                {raceCandidates.recentRuns.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </optgroup>
            )}
          </select>

          {onUpdateActivityQuickLog && (
            <>
              <button
                type="button"
                data-testid="race-pack-tag-toggle-btn"
                onClick={handleToggleTagAsRace}
                className="min-h-[44px] sm:min-h-[40px] px-3.5 rounded-full border border-[#CFC9BC] dark:border-[#2C312E] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer hover:bg-[#EDE9DF] dark:hover:bg-[#1E2220]"
              >
                <Flag className="w-3.5 h-3.5" />
                <span>{dossier.meta.isRace ? 'Unmark Race' : 'Tag as Race'}</span>
              </button>
              <button
                type="button"
                data-testid="race-pack-link-official-btn"
                onClick={() => {
                  setFormUrl(dossier.meta.officialResultUrl || '');
                  setFormTime(dossier.meta.officialDisplayTime || '');
                  setFormPlace(dossier.meta.officialPlaceFinish || '');
                  setEditingLink((v) => !v);
                }}
                className="min-h-[44px] sm:min-h-[40px] px-3.5 rounded-full border border-[#121413] dark:border-[#CFC9BC] text-xs font-bold whitespace-nowrap cursor-pointer"
              >
                Link Official Time
              </button>
            </>
          )}
        </div>
      </div>

      {/* Inline Official Result Linker */}
      {editingLink && (
        <form
          onSubmit={handleSaveOfficialLink}
          className="p-4 rounded-xl bg-[#EDE9DF] dark:bg-[#1A1D1B] grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end"
        >
          <label className="sm:col-span-2 space-y-1 font-mono text-[11px]">
            <span className="text-[#57544D] dark:text-[#A39E93]">Official Results URL (https://)</span>
            <input
              type="url"
              value={formUrl}
              onChange={(e) => setFormUrl(e.target.value)}
              placeholder="https://www.athletic.net/..."
              className="w-full min-h-[40px] px-2.5 rounded-lg bg-white dark:bg-[#121413] border border-[#CFC9BC] dark:border-[#2C312E] text-xs"
            />
          </label>
          <label className="space-y-1 font-mono text-[11px]">
            <span className="text-[#57544D] dark:text-[#A39E93]">Official Time</span>
            <input
              type="text"
              value={formTime}
              onChange={(e) => setFormTime(e.target.value)}
              placeholder="16:48.42"
              className="w-full min-h-[40px] px-2.5 rounded-lg bg-white dark:bg-[#121413] border border-[#CFC9BC] dark:border-[#2C312E] text-xs font-mono"
            />
          </label>
          <button
            type="submit"
            className="min-h-[40px] px-4 rounded-lg bg-[#B83A24] text-white text-xs font-bold cursor-pointer"
          >
            Save Dual Record
          </button>
          {formErr && (
            <p className="sm:col-span-4 font-mono text-[11px] text-[#B83A24]">{formErr}</p>
          )}
        </form>
      )}

      {/* Upper Split: Split Delta Line Chart | Pack List */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="w-full h-auto"
            role="img"
            aria-label="Cumulative pace delta vs even split"
          >
            <line
              x1={pL}
              x2={W - pR}
              y1={yOf(0)}
              y2={yOf(0)}
              className="stroke-[#CFC9BC] dark:stroke-[#2C312E]"
              strokeDasharray="4 4"
            />
            <text
              x={pL + 4}
              y={yOf(0) - 5}
              fontSize={svgFont}
              fontFamily="JetBrains Mono, monospace"
              className="fill-[#57544D] dark:fill-[#A39E93]"
            >
              Even pace
            </text>
            {[absMax, 0, -absMax].map((val) => (
              <text
                key={val}
                x={pL - 6}
                y={yOf(val) + 4}
                textAnchor="end"
                fontSize={svgFont}
                fontFamily="JetBrains Mono, monospace"
                className="fill-[#57544D] dark:fill-[#A39E93]"
              >
                {val > 0 ? `+${Math.round(val)}s` : `${Math.round(val)}s`}
              </text>
            ))}
            {dossier.checkpoints.map((lbl, i) => (
              <text
                key={lbl}
                x={xOf(i)}
                y={H - 8}
                textAnchor="middle"
                fontSize={svgFont}
                fontFamily="JetBrains Mono, monospace"
                className="fill-[#57544D] dark:fill-[#A39E93]"
              >
                {lbl}
              </text>
            ))}
            {dossier.entries.map((entry) => {
              const d = entry.cumulativeDeltaSecs
                .map((v, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`)
                .join(' ');
              const lastV = entry.cumulativeDeltaSecs[entry.cumulativeDeltaSecs.length - 1] || 0;
              return (
                <g key={entry.id}>
                  <path
                    d={d}
                    fill="none"
                    stroke={entry.colorHex}
                    strokeWidth={entry.isSelf ? 3 : 1.75}
                    opacity={entry.isSelf ? 1 : 0.72}
                  />
                  <text
                    x={W - pR + 6}
                    y={yOf(lastV) + 4}
                    fontSize={svgFont}
                    fontWeight={entry.isSelf ? '700' : '500'}
                    fontFamily="Archivo, sans-serif"
                    fill={entry.isSelf ? '#B83A24' : '#57544D'}
                  >
                    {entry.displayName.split(' ')[0]}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        <div className="lg:col-span-4 lg:border-l lg:border-[#CFC9BC] lg:dark:border-[#2C312E] lg:pl-6 divide-y divide-[#CFC9BC] dark:divide-[#2C312E]">
          {dossier.entries.map((entry) => (
            <div key={entry.id} className="py-2.5 flex items-baseline justify-between gap-2 text-xs tabular-nums">
              <span className="inline-flex items-center gap-2 font-semibold">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: entry.colorHex }}
                />
                <span>{entry.displayName}</span>
              </span>
              <span className="font-mono font-bold">{entry.displayTime}</span>
              <span className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93]">
                {entry.closeSplitLabel}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Lower Band: 3 Twin Horizontal Balance Beams (90-Day Build vs Same-Tier Medians) */}
      <div className="pt-4 border-t border-[#CFC9BC] dark:border-[#2C312E] space-y-3.5">
        <div className="text-sm font-extrabold">Your 90-day build vs. same-tier finishers</div>
        {dossier.buildBeams.map((beam) => {
          const span = Math.max(1, beam.maxScale - beam.minScale);
          const pctOf = (v: number) => Math.max(2, Math.min(98, ((v - beam.minScale) / span) * 100));
          const p25 = pctOf(beam.p25Value);
          const p75 = pctOf(beam.p75Value);
          const med = pctOf(beam.medianValue);
          const you = pctOf(beam.youValue);
          return (
            <div key={beam.id} className="grid grid-cols-12 items-center gap-3 text-xs tabular-nums">
              <div className="col-span-5 sm:col-span-3 font-medium">{beam.label}</div>
              <div className="col-span-4 sm:col-span-7 relative h-7 flex items-center">
                <div className="w-full h-[1px] bg-[#CFC9BC] dark:bg-[#2C312E]" />
                <div
                  className="absolute h-4 bg-[#EDE9DF] dark:bg-[#242826]"
                  style={{ left: `${p25}%`, width: `${Math.max(4, p75 - p25)}%` }}
                />
                <div
                  className="absolute h-5 w-[2px] bg-[#121413] dark:bg-[#F6F3EC]"
                  style={{ left: `${med}%` }}
                  title={`Peer median: ${beam.medianLabel}`}
                />
                <div
                  className="absolute w-3 h-3 bg-[#B83A24] rotate-45 -translate-x-1/2"
                  style={{ left: `${you}%` }}
                  title={`You: ${beam.youLabel}`}
                />
              </div>
              <div className="col-span-3 sm:col-span-2 text-right font-mono font-bold">
                You: {beam.youLabel}
              </div>
            </div>
          );
        })}
        <p className="text-xs text-[#57544D] dark:text-[#A39E93]">{dossier.insightLine}</p>
      </div>
    </section>
  );
};
