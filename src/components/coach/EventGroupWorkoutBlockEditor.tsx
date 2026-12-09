import React from 'react';
import type { CoachEventGroup, PracticeVenueCategory } from '../../types';
import {
  EVENT_GROUP_QUICK_PRESETS,
  TECHNICAL_EVENT_OPTIONS,
  computeTechnicalTotalEfforts,
  estimateTechnicalDurationAndLoad,
  type EventGroupPrescriptionMode,
  type TechnicalWorkoutBlock,
} from '../../physiology/eventGroupWorkoutPresets';
import { Plus, Trash2 } from '../icons/PhosphorIcons';

export interface EventGroupWorkoutBlockEditorProps {
  group: CoachEventGroup;
  mode: Exclude<EventGroupPrescriptionMode, 'DISTANCE_PACE'>;
  blocks: TechnicalWorkoutBlock[];
  onChangeBlocks: (nextBlocks: TechnicalWorkoutBlock[]) => void;
  onApplyPresetMeta?: (meta: {
    title: string;
    locationName: string;
    locationCategory: PracticeVenueCategory;
  }) => void;
}

const MODE_LABEL: Record<Exclude<EventGroupPrescriptionMode, 'DISTANCE_PACE'>, string> = {
  SPRINT_SPEED: 'Sprints · Speed & Acceleration Prescription',
  HURDLE_RHYTHM: 'Hurdles · Rhythm, Heights & Cut-Downs',
  JUMP_APPROACH: 'Jumps · Approach Steps & Takeoff Mechanics',
  VAULT_SERIES: 'Pole Vault · Pole Weight, Grip & Vault Progression',
  THROW_SERIES: 'Throws · Implement Weight, Spin & Standing Rounds',
  MULTI_COMBINED: 'Combined Events · Multi-Discipline Technical Prep',
};

export const EventGroupWorkoutBlockEditor: React.FC<EventGroupWorkoutBlockEditorProps> = ({
  group,
  mode,
  blocks,
  onChangeBlocks,
  onApplyPresetMeta,
}) => {
  const opts = TECHNICAL_EVENT_OPTIONS[mode];
  const groupPresets = EVENT_GROUP_QUICK_PRESETS.filter((p) => p.group === group);
  const totalEfforts = computeTechnicalTotalEfforts(blocks);
  const { plannedDurationSecs, plannedLoad } = estimateTechnicalDurationAndLoad(blocks, mode);

  const handleUpdateBlock = (
    blockId: string,
    patch: Partial<TechnicalWorkoutBlock>
  ) => {
    onChangeBlocks(
      blocks.map((b) => (b.id === blockId ? { ...b, ...patch } : b))
    );
  };

  const handleAddBlock = () => {
    onChangeBlocks([
      ...blocks,
      {
        id: `tech-blk-${Date.now()}-${blocks.length + 1}`,
        eventLabel: opts.primaryEvents[0] || 'Technical Drill',
        phaseOrDrill: opts.phases[0] || 'Main Block',
        setsOrGroups: 1,
        repsPerSet: 4,
        distanceOrTarget: opts.targetsOrDistances[0] || 'Full Effort',
        intensityOrSpec: opts.implementsOrIntensities[0] || 'Competition Spec',
        recoveryLabel: opts.recoveries[0] || '3m recovery',
        cues: '',
      },
    ]);
  };

  const handleRemoveBlock = (blockId: string) => {
    if (blocks.length <= 1) return;
    onChangeBlocks(blocks.filter((b) => b.id !== blockId));
  };

  return (
    <div
      data-testid="technical-event-workout-editor"
      className="space-y-3 pt-2 border-t border-[var(--mr-wb-hairline)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <div className="text-2xs font-mono font-bold uppercase tracking-wider ap-text-brand">
            {MODE_LABEL[mode]}
          </div>
          <div className="text-xs text-ap-muted dark:text-ap-muted-dark font-mono tabular-nums">
            Total volume: {totalEfforts} {opts.unitNoun} · ~{Math.round(plannedDurationSecs / 60)}m · ~{plannedLoad} TSS load
          </div>
        </div>
        <button
          type="button"
          data-testid="technical-add-block-btn"
          onClick={handleAddBlock}
          className="ap-btn-secondary !min-h-[44px] sm:!min-h-[34px] px-3 py-1 ap-text-brand text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Technical Block</span>
        </button>
      </div>

      {groupPresets.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark mr-1">
            Discipline Presets:
          </span>
          {groupPresets.map((preset) => (
            <button
              key={preset.id}
              type="button"
              data-testid={`technical-preset-btn-${preset.id}`}
              onClick={() => {
                onChangeBlocks(
                  preset.blocks.map((b, idx) => ({
                    ...b,
                    id: `tech-blk-${preset.id}-${idx}-${Date.now()}`,
                  }))
                );
                onApplyPresetMeta?.({
                  title: preset.title,
                  locationName: preset.locationName,
                  locationCategory: preset.locationCategory,
                });
              }}
              className="rounded-full border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-inset)] hover:border-[var(--ap-school-accent,#B83A24)] px-3 py-1.5 text-2xs font-semibold text-ap-ink dark:text-ap-chalk cursor-pointer transition-colors"
            >
              {preset.title}
            </button>
          ))}
        </div>
      )}

      <div className="space-y-2">
        {blocks.map((blk, idx) => (
          <div
            key={blk.id}
            data-testid={`technical-block-row-${idx}`}
            className="rounded-xl ap-card-inset p-3 space-y-2 text-xs"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-2xs font-bold uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
                Block {idx + 1} · {Math.max(1, blk.setsOrGroups) * Math.max(1, blk.repsPerSet)} {opts.unitNoun}
              </span>
              {blocks.length > 1 && (
                <button
                  type="button"
                  aria-label={`Remove technical block ${idx + 1}`}
                  onClick={() => handleRemoveBlock(blk.id)}
                  className="text-ap-muted hover:text-ap-crimson cursor-pointer inline-flex items-center gap-1 text-2xs font-semibold"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Remove</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <label className="sm:col-span-4 flex flex-col gap-0.5 text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                <span>Event / Focus</span>
                <select
                  aria-label={`Block ${idx + 1} Event Focus`}
                  value={blk.eventLabel}
                  onChange={(e) => handleUpdateBlock(blk.id, { eventLabel: e.target.value })}
                  className="min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2 font-sans text-xs font-semibold text-ap-ink dark:text-ap-chalk"
                >
                  {[blk.eventLabel, ...opts.primaryEvents]
                    .filter((v, i, a) => v && a.indexOf(v) === i)
                    .map((ev) => (
                      <option key={ev} value={ev}>
                        {ev}
                      </option>
                    ))}
                </select>
              </label>

              <label className="sm:col-span-4 flex flex-col gap-0.5 text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                <span>Phase / Drill Progression</span>
                <select
                  aria-label={`Block ${idx + 1} Phase`}
                  value={blk.phaseOrDrill}
                  onChange={(e) => handleUpdateBlock(blk.id, { phaseOrDrill: e.target.value })}
                  className="min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2 font-sans text-xs text-ap-ink dark:text-ap-chalk"
                >
                  {[blk.phaseOrDrill, ...opts.phases]
                    .filter((v, i, a) => v && a.indexOf(v) === i)
                    .map((ph) => (
                      <option key={ph} value={ph}>
                        {ph}
                      </option>
                    ))}
                </select>
              </label>

              <label className="sm:col-span-2 flex flex-col gap-0.5 text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                <span>Sets / Groups</span>
                <input
                  type="number"
                  min={1}
                  max={10}
                  aria-label={`Block ${idx + 1} Sets`}
                  value={blk.setsOrGroups}
                  onChange={(e) =>
                    handleUpdateBlock(blk.id, {
                      setsOrGroups: Math.max(1, Number(e.target.value) || 1),
                    })
                  }
                  className="min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2 font-mono text-xs text-ap-ink dark:text-ap-chalk"
                />
              </label>

              <label className="sm:col-span-2 flex flex-col gap-0.5 text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                <span>Reps / Attempts</span>
                <input
                  type="number"
                  min={1}
                  max={25}
                  aria-label={`Block ${idx + 1} Reps`}
                  value={blk.repsPerSet}
                  onChange={(e) =>
                    handleUpdateBlock(blk.id, {
                      repsPerSet: Math.max(1, Number(e.target.value) || 1),
                    })
                  }
                  className="min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2 font-mono text-xs text-ap-ink dark:text-ap-chalk"
                />
              </label>

              <label className="sm:col-span-4 flex flex-col gap-0.5 text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                <span>
                  {mode === 'JUMP_APPROACH' || mode === 'VAULT_SERIES'
                    ? 'Approach Steps / Bar Target'
                    : mode === 'HURDLE_RHYTHM'
                      ? 'Hurdle Count & Spacing'
                      : mode === 'THROW_SERIES'
                        ? 'Throws / Round Target'
                        : 'Zone / Fly Distance'}
                </span>
                <select
                  aria-label={`Block ${idx + 1} Target`}
                  value={blk.distanceOrTarget}
                  onChange={(e) =>
                    handleUpdateBlock(blk.id, { distanceOrTarget: e.target.value })
                  }
                  className="min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2 font-mono text-xs text-ap-ink dark:text-ap-chalk"
                >
                  {[blk.distanceOrTarget, ...opts.targetsOrDistances]
                    .filter((v, i, a) => v && a.indexOf(v) === i)
                    .map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                </select>
              </label>

              <label className="sm:col-span-5 flex flex-col gap-0.5 text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                <span>
                  {mode === 'VAULT_SERIES'
                    ? 'Pole Spec / Grip Height'
                    : mode === 'THROW_SERIES'
                      ? 'Implement Weight'
                      : mode === 'HURDLE_RHYTHM'
                        ? 'Hurdle Height'
                        : 'Speed / Technical Cue'}
                </span>
                <select
                  aria-label={`Block ${idx + 1} Spec`}
                  value={blk.intensityOrSpec}
                  onChange={(e) =>
                    handleUpdateBlock(blk.id, { intensityOrSpec: e.target.value })
                  }
                  className="min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2 font-sans text-xs text-ap-ink dark:text-ap-chalk"
                >
                  {[blk.intensityOrSpec, ...opts.implementsOrIntensities]
                    .filter((v, i, a) => v && a.indexOf(v) === i)
                    .map((sp) => (
                      <option key={sp} value={sp}>
                        {sp}
                      </option>
                    ))}
                </select>
              </label>

              <label className="sm:col-span-3 flex flex-col gap-0.5 text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                <span>Recovery</span>
                <select
                  aria-label={`Block ${idx + 1} Recovery`}
                  value={blk.recoveryLabel}
                  onChange={(e) =>
                    handleUpdateBlock(blk.id, { recoveryLabel: e.target.value })
                  }
                  className="min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2 font-mono text-xs text-ap-ink dark:text-ap-chalk"
                >
                  {[blk.recoveryLabel, ...opts.recoveries]
                    .filter((v, i, a) => v && a.indexOf(v) === i)
                    .map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                </select>
              </label>

              <label className="sm:col-span-12 flex flex-col gap-0.5 text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                <span>Coaching Cue (optional)</span>
                <input
                  type="text"
                  aria-label={`Block ${idx + 1} Coaching Cue`}
                  value={blk.cues || ''}
                  onChange={(e) => handleUpdateBlock(blk.id, { cues: e.target.value })}
                  placeholder="e.g. Tall hips off board, quick ground contact..."
                  className="min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5 text-xs font-sans text-ap-ink dark:text-ap-chalk"
                />
              </label>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
