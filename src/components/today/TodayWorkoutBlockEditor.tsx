import React, { useMemo, useState } from 'react';
import type { DistanceUnit, EditableWorkoutBlock, WorkoutBlockTypeId } from '../../types';

export type { EditableWorkoutBlock, WorkoutBlockTypeId };

export interface ZoneBlockMeta {
  id: WorkoutBlockTypeId;
  label: string;
  short: string;
  color: string;
  heightPct: number;
  pacePctOfThreshold: number; // % of threshold speed (100% = LT2 pace; lower = slower)
  powerPctOfFtp: number;      // % of FTP
}

export const WORKOUT_BLOCK_TYPES: Record<WorkoutBlockTypeId, ZoneBlockMeta> = {
  warmup:   { id: 'warmup',   label: 'Warm-up',   short: 'WU',     color: '#2563EB', heightPct: 30, pacePctOfThreshold: 74, powerPctOfFtp: 60 },
  z2:       { id: 'z2',       label: 'Easy Z2',   short: 'Z2',     color: '#2563EB', heightPct: 44, pacePctOfThreshold: 80, powerPctOfFtp: 72 },
  z3:       { id: 'z3',       label: 'Tempo Z3',  short: 'Z3',     color: '#10B981', heightPct: 60, pacePctOfThreshold: 91, powerPctOfFtp: 86 },
  z4:       { id: 'z4',       label: 'Threshold Z4', short: 'Z4', color: '#F59E0B', heightPct: 76, pacePctOfThreshold: 100, powerPctOfFtp: 98 },
  z5:       { id: 'z5',       label: 'VO2 Z5',    short: 'Z5',     color: '#EF4444', heightPct: 90, pacePctOfThreshold: 108, powerPctOfFtp: 112 },
  sprint:   { id: 'sprint',   label: 'Sprint',    short: 'Sprint', color: '#8B5CF6', heightPct: 100, pacePctOfThreshold: 120, powerPctOfFtp: 135 },
  cooldown: { id: 'cooldown', label: 'Cool-down', short: 'CD',     color: '#8E99A8', heightPct: 26, pacePctOfThreshold: 72, powerPctOfFtp: 56 },
};

const BLOCK_TYPE_LIST: ZoneBlockMeta[] = [
  WORKOUT_BLOCK_TYPES.warmup,
  WORKOUT_BLOCK_TYPES.z2,
  WORKOUT_BLOCK_TYPES.z3,
  WORKOUT_BLOCK_TYPES.z4,
  WORKOUT_BLOCK_TYPES.z5,
  WORKOUT_BLOCK_TYPES.sprint,
  WORKOUT_BLOCK_TYPES.cooldown,
];

export function formatPacePerUnit(secsPerUnit: number, unit: DistanceUnit): string {
  const s = Math.max(150, Math.min(900, Math.round(secsPerUnit)));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}/${unit}`;
}

export function formatTrackSplitFromPacePerKm(secsPerKm: number, meters: number): string {
  const secs = (secsPerKm / 1000) * meters;
  const m = Math.floor(secs / 60);
  const r = Math.round(secs % 60);
  if (r === 60) return `${m + 1}:00`;
  return m > 0 ? `${m}:${String(r).padStart(2, '0')}` : `${r}s`;
}

export function defaultZonePaceSecsPerKm(
  typeId: WorkoutBlockTypeId,
  thresholdPaceSecsPerKm: number
): number {
  const base = thresholdPaceSecsPerKm >= 150 && thresholdPaceSecsPerKm <= 540 ? thresholdPaceSecsPerKm : 228;
  const pct = WORKOUT_BLOCK_TYPES[typeId].pacePctOfThreshold / 100;
  return Math.round(base / Math.max(0.55, pct));
}

export function defaultZoneWatts(typeId: WorkoutBlockTypeId, ftp: number): number {
  const base = ftp >= 80 && ftp <= 600 ? ftp : 250;
  return Math.round((base * WORKOUT_BLOCK_TYPES[typeId].powerPctOfFtp) / 100);
}

/**
 * Parse structured workout syntax into editable graphical blocks.
 */
export function parseSyntaxToEditableBlocks(syntax: string): EditableWorkoutBlock[] {
  const rawLines = (syntax || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const out: EditableWorkoutBlock[] = [];
  let seq = 1;
  let currentSection = '';

  const classifyType = (line: string, section: string): WorkoutBlockTypeId => {
    const lineLow = line.toLowerCase();
    const secLow = section.toLowerCase();
    if (/warm\s*-?up/.test(lineLow)) return 'warmup';
    if (/cool\s*-?down/.test(lineLow)) return 'cooldown';
    if (/sprint|stride|100m|200m|max|all-out|12\d%|13\d%|14\d%/.test(lineLow)) return 'sprint';
    if (/vo2|10[5-9]%|11\d%|z5|interval/.test(lineLow)) return 'z5';
    if (/thresh|lt2|9[5-9]%|10[0-4]%|z4|cruise/.test(lineLow)) return 'z4';
    if (/tempo|sweet|8[5-9]%|9[0-4]%|z3/.test(lineLow)) return 'z3';
    if (/easy|recovery|jog|z2/.test(lineLow)) return 'z2';
    if (/warm\s*-?up/.test(secLow)) return 'warmup';
    if (/cool\s*-?down/.test(secLow)) return 'cooldown';
    if (/sprint|stride/.test(secLow)) return 'sprint';
    if (/vo2|z5/.test(secLow)) return 'z5';
    if (/thresh|lt2|z4/.test(secLow)) return 'z4';
    if (/tempo|z3/.test(secLow)) return 'z3';
    return 'z2';
  };

  const extractMins = (line: string): number => {
    const minMatch = line.match(/(\d+(?:\.\d+)?)\s*m(?:in)?\b/i);
    if (minMatch) return Math.max(1, Math.min(90, Math.round(Number(minMatch[1]))));
    const secMatch = line.match(/(\d+)\s*s(?:ec)?\b/i);
    if (secMatch) return Math.max(1, Math.round(Number(secMatch[1]) / 60));
    const distM = line.match(/(\d+(?:\.\d+)?)\s*(?:km|k)\b/i);
    if (distM) return Math.max(1, Math.min(90, Math.round(Number(distM[1]) * 4.5)));
    const distMeters = line.match(/(\d{3,4})\s*m\b/i);
    if (distMeters) return Math.max(1, Math.round((Number(distMeters[1]) / 400) * 1.5));
    return 5;
  };

  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i];
    if (!line.startsWith('-')) {
      currentSection = line;
      const repMatch = line.match(/(\d+)\s*x\b/i);
      if (repMatch) {
        const reps = Math.min(12, Math.max(1, Number(repMatch[1])));
        const subLines: string[] = [];
        while (i + 1 < rawLines.length && rawLines[i + 1].startsWith('-')) {
          subLines.push(rawLines[++i]);
        }
        for (let r = 0; r < reps; r++) {
          for (const sl of subLines) {
            out.push({
              uid: `blk-${seq++}`,
              type: classifyType(sl, currentSection),
              mins: extractMins(sl),
            });
          }
        }
        continue;
      }
      continue;
    }

    const inlineRep = line.match(/(\d+)\s*[x×]/i);
    const reps = inlineRep ? Math.min(10, Math.max(1, Number(inlineRep[1]))) : 1;
    const blockType = classifyType(line, currentSection);
    const mins = extractMins(line);
    for (let r = 0; r < reps; r++) {
      out.push({ uid: `blk-${seq++}`, type: blockType, mins });
      if (reps > 1 && r < reps - 1 && (blockType === 'z4' || blockType === 'z5' || blockType === 'sprint')) {
        out.push({ uid: `blk-${seq++}`, type: 'z2', mins: 2 });
      }
    }
  }

  if (out.length === 0) {
    return [
      { uid: 'blk-1', type: 'warmup', mins: 12 },
      { uid: 'blk-2', type: 'z2', mins: 30 },
      { uid: 'blk-3', type: 'cooldown', mins: 8 },
    ];
  }
  return out.slice(0, 24);
}

/**
 * Convert editable blocks + optional zone pace/watt overrides back into canonical workout syntax.
 */
export function serializeEditableBlocksToSyntax(
  blocks: EditableWorkoutBlock[],
  sport: 'Running' | 'Cycling',
  thresholdPaceSecsPerKm: number,
  ftp: number,
  zonePaceOverridesKm: Partial<Record<WorkoutBlockTypeId, number>>,
  zoneWattOverrides: Partial<Record<WorkoutBlockTypeId, number>>
): string {
  const safeThreshold = thresholdPaceSecsPerKm >= 150 && thresholdPaceSecsPerKm <= 540 ? thresholdPaceSecsPerKm : 228;
  const safeFtp = ftp >= 80 && ftp <= 600 ? ftp : 250;

  return blocks
    .map((b) => {
      const meta = WORKOUT_BLOCK_TYPES[b.type];
      if (sport === 'Cycling') {
        const w = zoneWattOverrides[b.type] ?? defaultZoneWatts(b.type, safeFtp);
        const pct = Math.round((w / safeFtp) * 100);
        return `- ${b.mins}m ${pct}% ${meta.label}`;
      }
      const paceKm = zonePaceOverridesKm[b.type] ?? defaultZonePaceSecsPerKm(b.type, safeThreshold);
      const pct = Math.round((safeThreshold / Math.max(120, paceKm)) * 100);
      return `- ${b.mins}m ${pct}% Pace ${meta.label}`;
    })
    .join('\n');
}

export function summarizeBlocksToReadableLines(
  blocks: EditableWorkoutBlock[],
  sport: 'Running' | 'Cycling',
  distanceUnit: DistanceUnit,
  thresholdPaceSecsPerKm: number,
  ftp: number,
  zonePaceOverridesKm: Partial<Record<WorkoutBlockTypeId, number>>,
  zoneWattOverrides: Partial<Record<WorkoutBlockTypeId, number>>,
  conditionsMultiplier = 1
): string[] {
  const targetFor = (typeId: WorkoutBlockTypeId): string => {
    if (sport === 'Cycling') {
      return `${zoneWattOverrides[typeId] ?? defaultZoneWatts(typeId, ftp)}W`;
    }
    const baseKm = zonePaceOverridesKm[typeId] ?? defaultZonePaceSecsPerKm(typeId, thresholdPaceSecsPerKm);
    const adjKm = baseKm * conditionsMultiplier;
    const perUnit = distanceUnit === 'mi' ? adjKm * 1.609344 : adjKm;
    return formatPacePerUnit(perUnit, distanceUnit);
  };

  const lines: string[] = [];
  let i = 0;
  while (i < blocks.length) {
    if (
      i + 3 < blocks.length &&
      blocks[i].type === blocks[i + 2].type &&
      blocks[i].mins === blocks[i + 2].mins &&
      blocks[i + 1].type === blocks[i + 3].type &&
      blocks[i + 1].mins === blocks[i + 3].mins
    ) {
      const a = blocks[i];
      const b = blocks[i + 1];
      let reps = 0;
      let j = i;
      while (
        j + 1 < blocks.length &&
        blocks[j].type === a.type &&
        blocks[j].mins === a.mins &&
        blocks[j + 1].type === b.type &&
        blocks[j + 1].mins === b.mins
      ) {
        reps++;
        j += 2;
      }
      if (j < blocks.length && blocks[j].type === a.type && blocks[j].mins === a.mins) {
        reps++;
        j += 1;
      }
      lines.push(
        `${reps} × ${a.mins}m ${WORKOUT_BLOCK_TYPES[a.type].label} (${targetFor(a.type)}) · ${b.mins}m ${WORKOUT_BLOCK_TYPES[b.type].short}`
      );
      i = j;
      continue;
    }
    const cur = blocks[i];
    lines.push(`${cur.mins}m ${WORKOUT_BLOCK_TYPES[cur.type].label} (${targetFor(cur.type)})`);
    i++;
  }
  return lines;
}

interface TodayWorkoutBlockEditorProps {
  blocks: EditableWorkoutBlock[];
  onChangeBlocks: (next: EditableWorkoutBlock[]) => void;
  sport: 'Running' | 'Cycling';
  distanceUnit: DistanceUnit;
  thresholdPaceSecsPerKm: number;
  ftp: number;
  conditionsMultiplier?: number;
  zonePaceOverridesKm: Partial<Record<WorkoutBlockTypeId, number>>;
  onChangeZonePaceOverridesKm: (next: Partial<Record<WorkoutBlockTypeId, number>>) => void;
  zoneWattOverrides: Partial<Record<WorkoutBlockTypeId, number>>;
  onChangeZoneWattOverrides: (next: Partial<Record<WorkoutBlockTypeId, number>>) => void;
  isEditing: boolean;
  onReset: () => void;
  compactMobileBroadsheet?: boolean;
}

export const TodayWorkoutBlockEditor: React.FC<TodayWorkoutBlockEditorProps> = ({
  blocks,
  onChangeBlocks,
  sport,
  distanceUnit,
  thresholdPaceSecsPerKm,
  ftp,
  conditionsMultiplier = 1,
  zonePaceOverridesKm,
  onChangeZonePaceOverridesKm,
  zoneWattOverrides,
  onChangeZoneWattOverrides,
  isEditing,
  onReset,
  compactMobileBroadsheet = false,
}) => {
  const [selectedUid, setSelectedUid] = useState<string>(() => blocks[1]?.uid || blocks[0]?.uid || '');
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);

  const totalMins = useMemo(
    () => Math.max(1, blocks.reduce((acc, b) => acc + b.mins, 0)),
    [blocks]
  );

  const selectedIdx = useMemo(() => {
    const idx = blocks.findIndex((b) => b.uid === selectedUid);
    return idx >= 0 ? idx : 0;
  }, [blocks, selectedUid]);

  const selectedBlock = blocks[selectedIdx] || null;
  const selectedMeta = selectedBlock ? WORKOUT_BLOCK_TYPES[selectedBlock.type] : null;
  const isCustomZone =
    selectedBlock !== null &&
    (sport === 'Cycling'
      ? zoneWattOverrides[selectedBlock.type] !== undefined
      : zonePaceOverridesKm[selectedBlock.type] !== undefined);

  const getDisplayTarget = (typeId: WorkoutBlockTypeId): string => {
    if (sport === 'Cycling') {
      return `${zoneWattOverrides[typeId] ?? defaultZoneWatts(typeId, ftp)} W`;
    }
    const baseKm = zonePaceOverridesKm[typeId] ?? defaultZonePaceSecsPerKm(typeId, thresholdPaceSecsPerKm);
    const perUnit = distanceUnit === 'mi' ? baseKm * conditionsMultiplier * 1.609344 : baseKm * conditionsMultiplier;
    return formatPacePerUnit(perUnit, distanceUnit);
  };

  const addBlock = (typeId: WorkoutBlockTypeId, atIndex?: number) => {
    const uid = `blk-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const defaultMins = typeId === 'sprint' ? 1 : typeId === 'z5' ? 3 : typeId === 'z4' ? 5 : 10;
    const next = [...blocks];
    if (typeof atIndex === 'number') {
      next.splice(atIndex, 0, { uid, type: typeId, mins: defaultMins });
    } else {
      next.push({ uid, type: typeId, mins: defaultMins });
    }
    onChangeBlocks(next);
    setSelectedUid(uid);
  };

  const updateDuration = (uid: string, nextMins: number) => {
    const clamped = Math.max(1, Math.min(90, Math.round(nextMins)));
    onChangeBlocks(blocks.map((b) => (b.uid === uid ? { ...b, mins: clamped } : b)));
  };

  const moveBlock = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= blocks.length) return;
    const next = [...blocks];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    onChangeBlocks(next);
  };

  const removeBlock = (uid: string) => {
    if (blocks.length <= 1) return;
    const next = blocks.filter((b) => b.uid !== uid);
    onChangeBlocks(next);
    if (selectedUid === uid) setSelectedUid(next[0]?.uid || '');
  };

  const adjustZonePace = (typeId: WorkoutBlockTypeId, deltaSecsPerUnit: number) => {
    const currentKm = zonePaceOverridesKm[typeId] ?? defaultZonePaceSecsPerKm(typeId, thresholdPaceSecsPerKm);
    const deltaKm = distanceUnit === 'mi' ? deltaSecsPerUnit / 1.609344 : deltaSecsPerUnit;
    const nextKm = Math.max(145, Math.min(540, Math.round(currentKm + deltaKm)));
    onChangeZonePaceOverridesKm({ ...zonePaceOverridesKm, [typeId]: nextKm });
  };

  const adjustZoneWatts = (typeId: WorkoutBlockTypeId, deltaW: number) => {
    const currentW = zoneWattOverrides[typeId] ?? defaultZoneWatts(typeId, ftp);
    onChangeZoneWattOverrides({
      ...zoneWattOverrides,
      [typeId]: Math.max(70, Math.min(600, currentW + deltaW)),
    });
  };

  const resetSelectedZoneTarget = (typeId: WorkoutBlockTypeId) => {
    if (sport === 'Cycling') {
      const next = { ...zoneWattOverrides };
      delete next[typeId];
      onChangeZoneWattOverrides(next);
    } else {
      const next = { ...zonePaceOverridesKm };
      delete next[typeId];
      onChangeZonePaceOverridesKm(next);
    }
  };

  const yAxisTicks = useMemo(
    () => [
      { code: 'Z5', color: WORKOUT_BLOCK_TYPES.z5.color, target: getDisplayTarget('z5') },
      { code: 'Z4', color: WORKOUT_BLOCK_TYPES.z4.color, target: getDisplayTarget('z4') },
      { code: 'Z3', color: WORKOUT_BLOCK_TYPES.z3.color, target: getDisplayTarget('z3') },
      { code: 'Z2', color: WORKOUT_BLOCK_TYPES.z2.color, target: getDisplayTarget('z2') },
      { code: 'Z1', color: WORKOUT_BLOCK_TYPES.cooldown.color, target: '' },
    ],
    [sport, distanceUnit, thresholdPaceSecsPerKm, ftp, conditionsMultiplier, zonePaceOverridesKm, zoneWattOverrides]
  );

  const xAxisTicks = useMemo(() => {
    if (totalMins <= 20) return [0, Math.round(totalMins / 2), totalMins];
    const step = totalMins <= 45 ? 10 : totalMins <= 75 ? 15 : 20;
    const ticks = [0];
    for (let m = step; m < totalMins - Math.round(step * 0.4); m += step) {
      ticks.push(m);
    }
    ticks.push(totalMins);
    return ticks;
  }, [totalMins]);

  if (compactMobileBroadsheet && !isEditing) {
    const mobileTicks = ['z5', 'z4', 'z3', 'z2'] as const;
    return (
      <div className="space-y-1" data-testid="today-workout-block-editor">
        <div className="grid grid-cols-[34px_1fr] gap-2 items-stretch">
          {/* Subtle Monospace Pace Scale */}
          <div className="flex flex-col justify-between text-right font-mono text-[9.5px] leading-none py-0.5 text-[#57544D] dark:text-[#A39E93] tabular-nums select-none">
            {mobileTicks.map((z) => (
              <span key={z}>{getDisplayTarget(z).replace(`/${distanceUnit}`, '')}</span>
            ))}
          </div>

          {/* Skyline Bars + Small Per-Block Interval Paces Directly Below */}
          <div className="min-w-0 space-y-1">
            <div className="relative h-[78px] border-b border-[#CFC9BC] dark:border-[#2C312E] flex items-end gap-[2.5px]">
              <div className="pointer-events-none absolute inset-0 flex flex-col justify-between py-0.5">
                <div className="border-t border-black/[0.06] dark:border-white/[0.07]" />
                <div className="border-t border-black/[0.06] dark:border-white/[0.07]" />
                <div className="border-t border-black/[0.06] dark:border-white/[0.07]" />
                <div />
              </div>
              {blocks.map((block) => {
                const meta = WORKOUT_BLOCK_TYPES[block.type];
                const widthPct = Math.max(4, (block.mins / totalMins) * 100);
                return (
                  <div
                    key={block.uid}
                    style={{
                      width: `${widthPct}%`,
                      height: `${Math.max(24, meta.heightPct)}%`,
                      backgroundColor:
                        block.type === 'warmup' || block.type === 'z2'
                          ? '#89A7BF'
                          : block.type === 'z4'
                            ? '#E3A249'
                            : block.type === 'cooldown'
                              ? '#C6C0B4'
                              : meta.color,
                    }}
                    className="relative z-10 rounded-t-[4px] flex flex-col items-center justify-center overflow-hidden"
                  >
                    {widthPct >= 9 && (
                      <span className="text-[9px] font-sans font-bold leading-tight text-[#121413]/85 text-center px-0.5">
                        {meta.short}
                        {widthPct >= 11 && block.type !== 'warmup' && block.type !== 'cooldown' && (
                          <span className="block font-normal text-[8px]">{block.mins}m</span>
                        )}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
            {/* Small Interval Pace Labels Under Blocks */}
            <div className="flex items-start gap-[2.5px] font-mono text-[8.5px] leading-none text-[#57544D] dark:text-[#A39E93] tabular-nums select-none">
              {blocks.map((block) => {
                const widthPct = Math.max(4, (block.mins / totalMins) * 100);
                const paceLbl = getDisplayTarget(block.type).replace(`/${distanceUnit}`, '');
                const shortTag =
                  block.type === 'warmup'
                    ? `WU ${paceLbl}`
                    : block.type === 'cooldown'
                      ? `CD ${paceLbl}`
                      : paceLbl;
                return (
                  <span
                    key={`${block.uid}-p`}
                    style={{ width: `${widthPct}%` }}
                    className="text-center truncate"
                  >
                    {widthPct >= 6 ? shortTag : ''}
                  </span>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2" data-testid="today-workout-block-editor">
      {/* Prescribed Workout Chart with Explicit Y-Axis (Zone / Target) & X-Axis (Elapsed Time) */}
      <div className="border-y border-[var(--mr-wb-hairline)] py-2">
        <div className="grid grid-cols-[64px_1fr] gap-2 items-stretch">
          {/* Y-Axis Intensity & Target Scale */}
          <div
            data-testid="workout-chart-yaxis"
            className="flex flex-col justify-between text-right font-mono text-[9.5px] leading-none py-0.5 select-none"
          >
            {yAxisTicks.map((t) => (
              <span key={t.code} className="truncate">
                <strong style={{ color: t.color }}>{t.code}</strong>
                {t.target ? (
                  <span className="text-ap-muted dark:text-ap-muted-dark ml-1">
                    {t.target.replace(`/${distanceUnit}`, '')}
                  </span>
                ) : null}
              </span>
            ))}
          </div>

          {/* Plot Area + Horizontal Hairline Guides */}
          <div className="flex flex-col gap-1 min-w-0">
            <div
              className={`relative border-b border-[var(--mr-wb-hairline-strong)] flex items-end gap-[2px] ${
                isEditing ? 'h-28' : 'h-24'
              }`}
            >
              {/* Faint horizontal reference lines */}
              <div className="pointer-events-none absolute inset-0 flex flex-col justify-between py-1">
                <div className="border-t border-dashed border-black/8 dark:border-white/8" />
                <div className="border-t border-dashed border-[#F59E0B]/30" />
                <div className="border-t border-dashed border-black/8 dark:border-white/8" />
                <div className="border-t border-dashed border-black/8 dark:border-white/8" />
                <div />
              </div>

              {blocks.map((block, idx) => {
                const meta = WORKOUT_BLOCK_TYPES[block.type];
                const widthPct = Math.max(4, (block.mins / totalMins) * 100);
                const isSelected = isEditing && selectedBlock?.uid === block.uid;
                return (
                  <div
                    key={block.uid}
                    draggable={isEditing}
                    onDragStart={(e) => {
                      if (!isEditing) return;
                      e.dataTransfer.setData('text/plain', `block:${idx}`);
                      e.dataTransfer.effectAllowed = 'move';
                    }}
                    onDragOver={(e) => {
                      if (!isEditing) return;
                      e.preventDefault();
                      setDragOverIdx(idx);
                    }}
                    onDragLeave={() => setDragOverIdx(null)}
                    onDrop={(e) => {
                      if (!isEditing) return;
                      e.preventDefault();
                      setDragOverIdx(null);
                      const payload = e.dataTransfer.getData('text/plain');
                      if (payload.startsWith('block:')) {
                        const fromIdx = Number(payload.split(':')[1]);
                        if (Number.isFinite(fromIdx) && fromIdx !== idx) {
                          const next = [...blocks];
                          const [moved] = next.splice(fromIdx, 1);
                          next.splice(idx, 0, moved);
                          onChangeBlocks(next);
                          setSelectedUid(moved.uid);
                        }
                      } else if (payload.startsWith('palette:')) {
                        const typeId = payload.split(':')[1] as WorkoutBlockTypeId;
                        if (WORKOUT_BLOCK_TYPES[typeId]) {
                          addBlock(typeId, idx);
                        }
                      }
                    }}
                    onClick={() => {
                      if (isEditing) setSelectedUid(block.uid);
                    }}
                    title={isEditing ? `Edit ${meta.label} (${block.mins} min)` : undefined}
                    style={{
                      width: `${widthPct}%`,
                      height: `${meta.heightPct}%`,
                      backgroundColor: meta.color,
                    }}
                    className={`relative z-10 rounded-t-[2px] transition-all flex flex-col items-center justify-center overflow-hidden select-none ${
                      isEditing ? 'cursor-grab active:cursor-grabbing hover:brightness-110' : ''
                    } ${isSelected ? 'ring-2 ring-ap-ink dark:ring-ap-chalk ring-offset-1' : ''} ${
                      dragOverIdx === idx ? 'outline-2 outline-dashed outline-[#B83A24]' : ''
                    }`}
                  >
                    {widthPct >= 10 && (
                      <span className="text-[9px] font-mono font-bold text-white leading-none px-0.5 truncate drop-shadow-xs">
                        {meta.short} {block.mins}m
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            {/* X-Axis Elapsed Time Labels */}
            <div
              data-testid="workout-chart-xaxis"
              className="flex items-center justify-between font-mono text-[9.5px] text-ap-muted dark:text-ap-muted-dark tabular-nums select-none"
            >
              {xAxisTicks.map((mins) => (
                <span key={mins}>{mins}m</span>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Controls Panel (Shown when Customize is active) */}
      {isEditing && (
        <div
          data-testid="today-workout-builder-controls"
          className="rounded-xl ap-card-inset p-3 space-y-3 text-xs"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-ap-ink dark:text-ap-chalk">
              Tap block to edit or move · Tap zone to add
            </span>
            <button
              type="button"
              onClick={onReset}
              className="mr-action-quiet !min-h-[44px] sm:!min-h-[28px] text-xs font-semibold"
            >
              Reset
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {BLOCK_TYPE_LIST.map((t) => (
              <button
                key={t.id}
                type="button"
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData('text/plain', `palette:${t.id}`);
                  e.dataTransfer.effectAllowed = 'copy';
                }}
                onClick={() => addBlock(t.id)}
                style={{ backgroundColor: t.color }}
                className="min-h-[44px] sm:min-h-[30px] px-3 py-1 rounded-full text-xs font-mono font-bold text-white cursor-pointer sm:cursor-grab active:cursor-grabbing hover:brightness-110"
              >
                + {t.label}
              </button>
            ))}
          </div>

          {selectedBlock && selectedMeta && (
            <div className="rounded-xl bg-[var(--mr-wb-surface)] p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className="w-3 h-3 rounded-sm shrink-0"
                    style={{ backgroundColor: selectedMeta.color }}
                  />
                  <span className="font-bold text-ap-ink dark:text-ap-chalk">
                    {selectedMeta.label}
                  </span>
                </div>
                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Move block left"
                    onClick={() => moveBlock(selectedIdx, -1)}
                    className="ap-btn-secondary min-h-[44px] min-w-[44px] sm:!min-h-[34px] sm:min-w-[34px] px-2.5 py-1 text-xs cursor-pointer"
                  >
                    ←
                  </button>
                  <button
                    type="button"
                    aria-label="Move block right"
                    onClick={() => moveBlock(selectedIdx, 1)}
                    className="ap-btn-secondary min-h-[44px] min-w-[44px] sm:!min-h-[34px] sm:min-w-[34px] px-2.5 py-1 text-xs cursor-pointer"
                  >
                    →
                  </button>
                  <button
                    type="button"
                    aria-label="Remove block"
                    onClick={() => removeBlock(selectedBlock.uid)}
                    className="ap-btn-secondary min-h-[44px] min-w-[44px] sm:!min-h-[34px] sm:min-w-[34px] px-2.5 py-1 text-xs ap-text-brand cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[var(--ap-card-border)]">
                {/* Duration */}
                <div className="flex items-center gap-1.5 font-mono tabular-nums">
                  <button
                    type="button"
                    aria-label="Decrease block duration"
                    onClick={() => updateDuration(selectedBlock.uid, selectedBlock.mins - 1)}
                    className="ap-btn-secondary min-h-[44px] min-w-[44px] sm:!min-h-[34px] sm:min-w-[34px] sm:w-8 sm:h-8 flex items-center justify-center cursor-pointer"
                  >
                    −
                  </button>
                  <input
                    type="range"
                    aria-label="Block duration minutes"
                    min={1}
                    max={45}
                    value={Math.min(45, selectedBlock.mins)}
                    onChange={(e) => updateDuration(selectedBlock.uid, Number(e.target.value))}
                    className="flex-1 accent-[#B83A24]"
                  />
                  <span className="w-10 text-center font-bold text-ap-ink dark:text-ap-chalk">
                    {selectedBlock.mins}m
                  </span>
                  <button
                    type="button"
                    aria-label="Increase block duration"
                    onClick={() => updateDuration(selectedBlock.uid, selectedBlock.mins + 1)}
                    className="ap-btn-secondary min-h-[44px] min-w-[44px] sm:!min-h-[34px] sm:min-w-[34px] sm:w-8 sm:h-8 flex items-center justify-center cursor-pointer"
                  >
                    +
                  </button>
                </div>

                {/* Custom Zone Pace / Power */}
                <div className="flex items-center gap-1.5 font-mono tabular-nums">
                  {sport === 'Cycling' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => adjustZoneWatts(selectedBlock.type, -10)}
                        className="ap-btn-secondary min-h-[44px] sm:!min-h-[34px] px-2.5 cursor-pointer"
                      >
                        −10W
                      </button>
                      <span className="flex-1 text-center font-extrabold text-ap-ink dark:text-ap-chalk">
                        {getDisplayTarget(selectedBlock.type)}
                      </span>
                      <button
                        type="button"
                        onClick={() => adjustZoneWatts(selectedBlock.type, 10)}
                        className="ap-btn-secondary min-h-[44px] sm:!min-h-[34px] px-2.5 cursor-pointer"
                      >
                        +10W
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => adjustZonePace(selectedBlock.type, -5)}
                        className="ap-btn-secondary min-h-[44px] sm:!min-h-[34px] px-2.5 cursor-pointer"
                        title="5 seconds faster"
                      >
                        −5s
                      </button>
                      <span
                        data-testid="workout-builder-zone-pace"
                        className="flex-1 text-center font-extrabold text-ap-ink dark:text-ap-chalk"
                      >
                        {getDisplayTarget(selectedBlock.type)}
                      </span>
                      <button
                        type="button"
                        onClick={() => adjustZonePace(selectedBlock.type, 5)}
                        className="ap-btn-secondary min-h-[44px] sm:!min-h-[34px] px-2.5 cursor-pointer"
                        title="5 seconds slower"
                      >
                        +5s
                      </button>
                    </>
                  )}
                  {isCustomZone && (
                    <button
                      type="button"
                      onClick={() => resetSelectedZoneTarget(selectedBlock.type)}
                      className="mr-action-quiet !min-h-[44px] sm:!min-h-[28px] ap-text-brand text-xs font-semibold"
                    >
                      Reset
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
