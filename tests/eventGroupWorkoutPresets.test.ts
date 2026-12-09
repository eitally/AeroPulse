import { describe, expect, it } from 'vitest';
import {
  buildTechnicalBlocksSummary,
  buildTechnicalWorkoutSyntax,
  computeTechnicalTotalEfforts,
  estimateTechnicalDurationAndLoad,
  EVENT_GROUP_QUICK_PRESETS,
  getEventGroupPrescriptionMode,
} from '../src/physiology/eventGroupWorkoutPresets';

describe('eventGroupWorkoutPresets', () => {
  it('maps each CoachEventGroup to its authentic Track & Field prescription mode', () => {
    expect(getEventGroupPrescriptionMode('SPRINTS')).toBe('SPRINT_SPEED');
    expect(getEventGroupPrescriptionMode('HURDLES')).toBe('HURDLE_RHYTHM');
    expect(getEventGroupPrescriptionMode('JUMPS')).toBe('JUMP_APPROACH');
    expect(getEventGroupPrescriptionMode('POLE_VAULT')).toBe('VAULT_SERIES');
    expect(getEventGroupPrescriptionMode('THROWS')).toBe('THROW_SERIES');
    expect(getEventGroupPrescriptionMode('MULTI')).toBe('MULTI_COMBINED');
    expect(getEventGroupPrescriptionMode('DISTANCE')).toBe('DISTANCE_PACE');
    expect(getEventGroupPrescriptionMode('MID_DISTANCE')).toBe('DISTANCE_PACE');
  });

  it('provides curated Track & Field technical presets and serializes volume/duration/load for throws & sprints', () => {
    const throwsPreset = EVENT_GROUP_QUICK_PRESETS.find((p) => p.group === 'THROWS')!;
    expect(throwsPreset).toBeTruthy();

    const blocks = throwsPreset.blocks.map((b, i) => ({ ...b, id: `b-${i}` }));
    expect(computeTechnicalTotalEfforts(blocks)).toBe(22);

    const summary = buildTechnicalBlocksSummary(blocks, 'THROW_SERIES');
    expect(summary).toContain('22 throws');
    expect(summary).toContain('12 lb Shot');

    const syntax = buildTechnicalWorkoutSyntax(blocks);
    expect(syntax).toContain('Shot Put');
    expect(syntax).toContain('1.6 kg Discus');

    const stats = estimateTechnicalDurationAndLoad(blocks, 'THROW_SERIES');
    expect(stats.plannedDurationSecs).toBeGreaterThanOrEqual(1800);
    expect(stats.plannedLoad).toBeGreaterThanOrEqual(40);
  });
});
