import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildFieldFlightSheetCsv,
  formatCoachPaceIntensityLabel,
  getCoachAutoRegCopy,
  getEventSeedMarkPlaceholder,
  isEssentialsCoachMode,
} from '../src/utils/coachCopy.ts';

describe('Sprint C (MEE-26): Clipboard & Spreadsheet Coach UX Simplification', () => {
  it('switches pace and auto-regulation terminology cleanly between ESSENTIALS and PRO modes', () => {
    expect(isEssentialsCoachMode(undefined)).toBe(true);
    expect(isEssentialsCoachMode('ESSENTIALS')).toBe(true);
    expect(isEssentialsCoachMode('PRO')).toBe(false);

    expect(formatCoachPaceIntensityLabel('THRESHOLD_CV', 'ESSENTIALS')).toBe('Tempo / Cruise Pace');
    expect(formatCoachPaceIntensityLabel('THRESHOLD_CV', 'PRO')).toContain('CV');
    expect(formatCoachPaceIntensityLabel('INTERVAL_VO2', 'ESSENTIALS')).not.toContain('VO2');
    expect(formatCoachPaceIntensityLabel('INTERVAL_VO2', 'PRO')).toContain('VO2');

    const essentialsCopy = getCoachAutoRegCopy('ESSENTIALS');
    expect(essentialsCopy.formatFadeBadge(3.4, 42)).toBe('Fade +3.4%');
    expect(essentialsCopy.formatFadeBadge(3.4, 42)).not.toContain("D'");
    expect(essentialsCopy.convertLabel).toBe('Ease Pace (Tempo)');
    expect(essentialsCopy.endEarlyLabel).toBe('Finish Workout Early');

    const proCopy = getCoachAutoRegCopy('PRO');
    expect(proCopy.formatFadeBadge(3.4, 42)).toContain("D' 42%");
    expect(proCopy.convertLabel).toContain('CV');
    expect(proCopy.endEarlyLabel).toContain('85% Stimulus');
  });

  it('returns event-appropriate seed mark placeholders instead of hardcoded 11.40', () => {
    expect(getEventSeedMarkPlaceholder('100m')).toContain('11.40');
    expect(getEventSeedMarkPlaceholder('1600m')).toContain('4:35.0');
    expect(getEventSeedMarkPlaceholder('3200m')).toContain('10:15.0');
    expect(getEventSeedMarkPlaceholder('LJ')).toContain(`21' 6"`);
    expect(getEventSeedMarkPlaceholder('SP')).toContain(`48' 4"`);
    expect(getEventSeedMarkPlaceholder('HJ')).toContain(`6' 2"`);
  });

  it('builds formula-safe Field Flight Sheet CSV exports', () => {
    const csv = buildFieldFlightSheetCsv({
      dateIso: '2026-04-12',
      eventLabel: 'Long Jump',
      rows: [
        {
          athleteName: '=CMD() Runner',
          eventLabel: 'Long Jump',
          bestMarkDisplay: `21' 6" (6.55m)`,
          attemptsSummary: `20' 10" | 21' 6" | X`,
          contacts: 3,
        },
      ],
    });
    expect(csv).toContain('"Date","Event","Athlete","Best Mark","Attempts","Contacts"');
    expect(csv).toContain(`"'=CMD() Runner"`);
    expect(csv).toContain('"Long Jump"');
    expect(csv).toContain('"3"');
  });

  it('enforces Sprint C clipboard coach UX invariants across components', () => {
    const root = process.cwd();
    const meetModalSrc = fs.readFileSync(
      path.join(root, 'src/components/coach/MeetDayHeatAndFlightModal.tsx'),
      'utf8'
    );
    expect(meetModalSrc).not.toContain("useState<string>('11.40')");
    expect(meetModalSrc).toContain('getEventSeedMarkPlaceholder(newEventCode)');

    const dailyOpsSrc = fs.readFileSync(
      path.join(root, 'src/components/coach/CoachDailyOpsPanel.tsx'),
      'utf8'
    );
    expect(dailyOpsSrc).toContain('data-testid="roll-call-legend"');
    expect(dailyOpsSrc).toContain('visibleMembers.slice(0, 60)');

    const rosterImporterSrc = fs.readFileSync(
      path.join(root, 'src/components/team/TeamBulkRosterImporter.tsx'),
      'utf8'
    );
    expect(rosterImporterSrc).toContain('data-testid="roster-quick-add-form"');

    const clipboardSrc = fs.readFileSync(
      path.join(root, 'src/components/CoachClipboardWorkoutBuilder.tsx'),
      'utf8'
    );
    expect(clipboardSrc).toContain('data-testid="clipboard-print-split-sheet-btn"');

    const fieldSheetSrc = fs.readFileSync(
      path.join(root, 'src/components/track/TracksideFieldEventsSheet.tsx'),
      'utf8'
    );
    expect(fieldSheetSrc).toContain('data-testid="field-sheet-export-csv-btn"');
    expect(fieldSheetSrc).toContain('data-testid="field-sheet-print-btn"');
  });
});
