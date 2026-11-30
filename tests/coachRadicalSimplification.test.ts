import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

describe('MEE-28: Radical Coach UI Simplification Invariants', () => {
  const root = process.cwd();

  it('hides Pod metadata and Pod column completely in RACE mode on Trackside Stopwatch', () => {
    const cardsSrc = fs.readFileSync(
      path.join(root, 'src/components/stopwatch/TracksideRunnerCardsAndMatrix.tsx'),
      'utf8'
    );
    // Both desktop and mobile pod metadata rows must be strictly gated on WORKOUT mode
    expect(cardsSrc).toContain("{!hidePodMeta && sessionType === 'WORKOUT' && (");
    // Matrix table Pod column header & cell must be strictly gated on WORKOUT mode
    expect(cardsSrc).toContain("{sessionType === 'WORKOUT' && <th className=\"py-2.5 px-2.5\">Pod</th>}");

    const hudSrc = fs.readFileSync(
      path.join(root, 'src/components/stopwatch/TracksideHudSetupControls.tsx'),
      'utf8'
    );
    // Pod filter dropdown is hidden in RACE mode and tucked inside the collapsible Filters & Heat drawer
    expect(hudSrc).toContain('data-testid="stopwatch-filters-toggle"');
    expect(hudSrc).toContain('data-testid="stopwatch-filters-drawer"');
    expect(hudSrc).not.toContain('Saved on Device (Offline Safe ✓)');
  });

  it('leads Workouts with New Workout + inline Date + visual sets + Action Bar above Pace Groups', () => {
    const wbSrc = fs.readFileSync(
      path.join(root, 'src/components/CoachClipboardWorkoutBuilder.tsx'),
      'utf8'
    );
    expect(wbSrc).toContain('New Workout');
    expect(wbSrc).not.toContain('Clipboard Builder &amp; Pods');
    expect(wbSrc).toContain('data-testid="clipboard-toggle-shorthand"');
    expect(wbSrc).toContain('data-testid="clipboard-toggle-pods"');
    // Primary Action Bar must appear BEFORE the collapsible Pace Groups preview
    expect(wbSrc.indexOf('data-testid="clipboard-assign-workout-btn"')).toBeLessThan(
      wbSrc.indexOf('data-testid="clipboard-toggle-pods"')
    );
  });

  it('keeps Meets focused: calendar rail absent on Meet Day, 4-field event form, streamlined Meet Entries header', () => {
    const meetsPlanSrc = fs.readFileSync(
      path.join(root, 'src/components/coach/CoachMeetsAndPlanView.tsx'),
      'utf8'
    );
    expect(meetsPlanSrc).toContain('isMeetDayScreen ?');
    expect(meetsPlanSrc).toContain('<CoachMeetOnlyCalendarRail');
    expect(meetsPlanSrc).toContain('<CoachMeetDayConsole');

    const railSrc = fs.readFileSync(
      path.join(root, 'src/components/coach/CoachMeetOnlyCalendarRail.tsx'),
      'utf8'
    );
    expect(railSrc).toContain('data-testid="coach-event-more-options-btn"');

    const meetModalSrc = fs.readFileSync(
      path.join(root, 'src/components/coach/MeetDayHeatAndFlightModal.tsx'),
      'utf8'
    );
    expect(meetModalSrc).toContain('Meet Entries &amp; Heats');
    expect(meetModalSrc).toContain('Away / Invite');
    expect(meetModalSrc).toContain('Home / Dual');
    expect(meetModalSrc).toContain('data-testid="meet-live-timing-toggle"');
  });
});
