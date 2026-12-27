import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  computeSchoolThemeTokens,
  SCHOOL_ACCENT_PRESETS,
} from '../src/utils/teamThemeEngine';
import {
  scoreAthleteNameMatch,
  suggestFuzzyRosterMatches,
} from '../src/physiology/meetDayOpsEngine';
import {
  classifyEventCodeToArea,
  eventMatchesCoachGroups,
  type ScheduledMeetItem,
} from '../src/utils/meetDayScheduleHelpers';
import {
  MeetDayFieldInstruments,
  parseSpokenFieldMark,
} from '../src/components/coach/MeetDayFieldInstruments';
import { MeetDayTrackInstrument } from '../src/components/coach/MeetDayTrackInstrument';
import { CoachMeetReportView } from '../src/components/coach/CoachMeetReportView';
import { CoachMeetLogisticsPanel } from '../src/components/coach/CoachMeetLogisticsPanel';
import type { TeamMembershipRecord } from '../src/types';

describe('MEE-30: Single-Accent School Identity, Fuzzy Matching, Scoping, Bespoke Instruments & Meet Report', () => {
  it('computes accessible single-accent light and dark school theme tokens across all presets', () => {
    expect(SCHOOL_ACCENT_PRESETS.length).toBeGreaterThanOrEqual(5);
    for (const preset of SCHOOL_ACCENT_PRESETS) {
      const tokens = computeSchoolThemeTokens(preset.lightHex);
      expect(tokens.accentLight).toMatch(/^#[0-9a-f]{6}$/i);
      expect(tokens.accentDark).toMatch(/^#[0-9a-f]{6}$/i);
      expect(['#FFFFFF', '#121413']).toContain(tokens.accentLightInk);
      expect(['#FFFFFF', '#121413']).toContain(tokens.accentDarkInk);
    }
    const customBright = computeSchoolThemeTokens('#FACC15');
    // Bright yellow gets darkened in light mode so button contrast stays accessible
    expect(customBright.accentLight).not.toBe('#FACC15');
  });

  it('matches middle initials, compound/hyphenated surnames, and minor typos on imported athlete names', () => {
    expect(scoreAthleteNameMatch('Lucas M. Alvarez', 'Lucas Alvarez')).toBeGreaterThanOrEqual(90);
    expect(scoreAthleteNameMatch('Lucas Alvarez-Gomez', 'Lucas Alvarez')).toBeGreaterThanOrEqual(90);
    expect(scoreAthleteNameMatch('Lucas Alvarez Gomez', 'Lucas Alvarez')).toBeGreaterThanOrEqual(90);
    expect(scoreAthleteNameMatch('Lucas Alverez', 'Lucas Alvarez')).toBeGreaterThanOrEqual(76);
    expect(scoreAthleteNameMatch('Completely Different', 'Lucas Alvarez')).toBe(0);

    const roster: TeamMembershipRecord[] = [
      {
        membershipId: 'm-1',
        teamId: 't-1',
        role: 'ATHLETE',
        status: 'ACTIVE',
        invitedName: 'Lucas Alvarez',
        squadGroup: 'Boys Varsity',
        isMinorU18: true,
        invitedAt: '2026-01-01T00:00:00Z',
        joinedAt: '2026-01-01T00:00:00Z',
      },
      {
        membershipId: 'm-2',
        teamId: 't-1',
        role: 'ATHLETE',
        status: 'ACTIVE',
        invitedName: 'Devon Carter',
        squadGroup: 'Boys Varsity',
        isMinorU18: true,
        invitedAt: '2026-01-01T00:00:00Z',
        joinedAt: '2026-01-01T00:00:00Z',
      },
    ];
    const suggestions = suggestFuzzyRosterMatches('Lucas M. Alverez', roster);
    expect(suggestions[0]?.membershipId).toBe('m-1');
  });

  it('scopes events strictly to each coach domain (distance vs hurdles vs throws)', () => {
    expect(classifyEventCodeToArea('1600m')).toBe('DISTANCE');
    expect(classifyEventCodeToArea('110mH')).toBe('HURDLES');
    expect(classifyEventCodeToArea('SP')).toBe('THROWS');
    expect(classifyEventCodeToArea('PV')).toBe('POLE_VAULT');

    expect(eventMatchesCoachGroups('1600m', ['DISTANCE'])).toBe(true);
    expect(eventMatchesCoachGroups('110mH', ['DISTANCE'])).toBe(false);
    expect(eventMatchesCoachGroups('SP', ['DISTANCE'])).toBe(false);
    expect(eventMatchesCoachGroups('SP', ['THROWS'])).toBe(true);
    expect(eventMatchesCoachGroups('LJ', null)).toBe(true);
  });

  it('parses spoken field marks and renders custom Track Oval, Finish Tape, Sand Pit & Crossbar SVGs', () => {
    expect(parseSpokenFieldMark('21 feet 6 inches')).toBe("21' 6\"");
    expect(parseSpokenFieldMark('6.55 meters')).toBe('6.55m');
    expect(parseSpokenFieldMark('foul')).toBe('FOUL');
    expect(parseSpokenFieldMark('pass')).toBe('PASS');

    const trackHtml = renderToStaticMarkup(
      React.createElement(MeetDayTrackInstrument, {
        item: {
          id: 'q1',
          kind: 'TRACK',
          eventCode: '1600m',
          eventLabel: '1600m',
          divisionLabel: 'Boys Varsity',
          heatOrFlightLabel: 'Heat 1',
          scheduledTimeLabel: '10:15 AM',
          hasDelayApplied: false,
          sortMinutes: 615,
          catalogOrder: 1,
          athletes: [{ entryId: 'e1', name: 'Lucas Alvarez', laneOrHip: 'H3', seedMark: '4:24.10' }],
        },
        schoolMonogram: 'WM',
        running: true,
        elapsedMs: 65200,
        splitsByRunner: { e1: [64.2] },
        totalRecordedRunners: 1,
        isSavingHeat: false,
        onToggleGun: () => {},
        onReset: () => {},
        onDelegateQr: () => {},
        onOpenFullStopwatch: () => {},
        onTapRunnerSplit: () => {},
        onUndoRunnerSplit: () => {},
        onSaveAndNext: () => {},
      })
    );
    expect(trackHtml).toContain('data-testid="meet-day-oval-svg"');
    expect(trackHtml).toContain('data-testid="meet-day-finish-tape"');
    expect(trackHtml).toContain('Lucas Alvarez');

    const pitHtml = renderToStaticMarkup(
      React.createElement(MeetDayFieldInstruments, {
        item: {
          id: 'q2',
          kind: 'FIELD',
          eventCode: 'LJ',
          eventLabel: 'Long Jump',
          divisionLabel: 'Boys Varsity',
          heatOrFlightLabel: 'Flight 1',
          scheduledTimeLabel: '10:30 AM',
          hasDelayApplied: false,
          sortMinutes: 630,
          catalogOrder: 10,
          athletes: [{ entryId: 'e2', name: 'Devon Carter', laneOrHip: '#1', seedMark: "21' 6\"" }],
        },
      })
    );
    expect(pitHtml).toContain('data-testid="meet-day-pit-sector-svg"');
    expect(pitHtml).toContain('Dictate Mark');

    const pvHtml = renderToStaticMarkup(
      React.createElement(MeetDayFieldInstruments, {
        item: {
          id: 'q3',
          kind: 'FIELD',
          eventCode: 'PV',
          eventLabel: 'Pole Vault',
          divisionLabel: 'Boys Varsity',
          heatOrFlightLabel: 'Flight 1',
          scheduledTimeLabel: '10:45 AM',
          hasDelayApplied: false,
          sortMinutes: 645,
          catalogOrder: 12,
          athletes: [{ entryId: 'e3', name: 'Evan Cruz', laneOrHip: '#1', seedMark: "13' 6\"" }],
        },
      })
    );
    expect(pvHtml).toContain('data-testid="meet-day-vertical-crossbar-svg"');
    expect(pvHtml).toContain('Raise Bar');
  });

  it('renders flexible optional bus modes + coach RSVP roster and post-meet results report', () => {
    const meet: ScheduledMeetItem = {
      id: 'meet-1',
      eventId: 'meet-1',
      title: 'Saturday Valley Classic',
      date: '2026-12-04',
      busMode: 'TO_MEET_ONLY',
      busDepartureTime: '07:15 AM',
      meetDelayMinutes: 0,
      visibilityScope: 'PUBLIC_HUB',
    };

    const logisticsHtml = renderToStaticMarkup(
      React.createElement(CoachMeetLogisticsPanel, {
        meet,
        todayIso: '2026-11-29',
        rsvps: [],
        memberships: [
          {
            membershipId: 'm1',
            teamId: 't1',
            role: 'ATHLETE',
            status: 'ACTIVE',
            invitedName: 'Lucas Alvarez',
            squadGroup: 'Boys Varsity',
            isMinorU18: true,
            invitedAt: '2026-01-01T00:00:00Z',
            joinedAt: '2026-01-01T00:00:00Z',
          },
        ],
        photoOptOutAthleteNames: [],
        onSaveMeetEvent: async () => undefined,
        onSubmitAthleteRsvp: async () => true,
      })
    );
    expect(logisticsHtml).toContain('data-testid="bus-mode-none"');
    expect(logisticsHtml).toContain('data-testid="bus-mode-to_meet_only"');
    // Bus & Attendance roster is collapsed by default behind the 1-line summary bar
    expect(logisticsHtml).toContain('data-testid="coach-bus-rsvp-roster"');
    expect(logisticsHtml).toContain('data-testid="coach-bus-rsvp-expand-btn"');
    expect(logisticsHtml).toContain('Print Bus + ICE Sheet');
    // Pre-meet photo album inputs must NOT appear in Step 3 logistics
    expect(logisticsHtml).not.toContain('Post-Meet Photo Album');
    // No raw developer URL paths in visible labels
    expect(logisticsHtml).not.toContain('/meet/:slug');
    expect(logisticsHtml).not.toContain('/field-pass/:code');

    // Host tools live inside MEET_DAY_HOST mode cleanly
    const hostToolsHtml = renderToStaticMarkup(
      React.createElement(CoachMeetLogisticsPanel, {
        mode: 'MEET_DAY_HOST',
        isHomeMeet: true,
        meet,
        todayIso: '2026-12-04',
        rsvps: [],
        memberships: [],
        photoOptOutAthleteNames: [],
        onSaveMeetEvent: async () => undefined,
      })
    );
    expect(hostToolsHtml).toContain('data-testid="coach-stadium-weather-controls"');
    expect(hostToolsHtml).toContain('data-testid="coach-publish-universal-meet-btn"');
    expect(hostToolsHtml).not.toContain('/meet/:slug');
    expect(hostToolsHtml).not.toContain('/field-pass/:code');

    const reportHtml = renderToStaticMarkup(
      React.createElement(CoachMeetReportView, {
        meet,
        activeTeam: null,
        connectedAthletes: [],
        photoOptOutAthleteNames: [],
      })
    );
    expect(reportHtml).toContain('Meet Report · Saturday Valley Classic');
  });

  it('dynamically scopes keyboard shortcut labels, renders enlarged theme-aware track instrument, inline rename inputs, and Chute Tap button', () => {
    const makeTrackHtml = (athleteCount: number, withInlineRename = false) =>
      renderToStaticMarkup(
        React.createElement(MeetDayTrackInstrument, {
          item: {
            id: `q-dyn-${athleteCount}`,
            kind: 'TRACK',
            eventCode: '800m',
            eventLabel: '800m',
            divisionLabel: 'Varsity',
            heatOrFlightLabel: 'Heat 1',
            scheduledTimeLabel: 'Hand-Timed',
            hasDelayApplied: false,
            sortMinutes: 600,
            catalogOrder: 1,
            athletes: Array.from({ length: athleteCount }, (_, i) => ({
              entryId: `ath-${i + 1}`,
              name: `Runner ${i + 1}`,
              laneOrHip: `L${i + 1}`,
            })),
          },
          schoolMonogram: 'FAN',
          running: false,
          elapsedMs: 0,
          splitsByRunner: {},
          totalRecordedRunners: 0,
          isSavingHeat: false,
          onToggleGun: () => {},
          onReset: () => {},
          onChuteTap: () => {},
          chuteQueueCount: 2,
          ...(withInlineRename
            ? {
                onRenameRunner: () => {},
                onRemoveRunner: () => {},
                canRemoveRunner: athleteCount > 1,
              }
            : {}),
          onTapRunnerSplit: () => {},
          onUndoRunnerSplit: () => {},
        })
      );

    const html1 = makeTrackHtml(1);
    // Keyboard shortcut hint moved inside the closed-by-default ⋮ menu (meet-day-more-menu-btn)
    expect(html1).toContain('data-testid="meet-day-more-menu-btn"');
    const meetDaySrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/coach/MeetDayTrackInstrument.tsx'),
      'utf8'
    );
    expect(meetDaySrc).toContain('Key 1 / Space: ON');
    expect(meetDaySrc).toContain('Keys 1–${shortcutCount} / Space: ON');

    const html3 = makeTrackHtml(3, true);
    expect(html3).toContain('data-testid="meet-day-more-menu-btn"');
    expect(html3).toContain('data-testid="fan-chute-tap-btn"');
    expect(html3).toContain('Chute Tap');
    expect(html3).toContain('md:max-w-[640px]');
    expect(html3).toContain('bg-[#121413] text-[#F6F3EC]');
    expect(html3).toContain('data-testid="stopwatch-sun-mode-toggle"');
    expect(html3).toContain('aria-label="Rename runner 1"');
    expect(html3).toContain('data-testid="fan-runner-chip-0"');
    expect(html3).toContain('data-testid="meet-day-runner-card-0"');

    const html10 = makeTrackHtml(10);
    expect(html10).toContain('data-testid="meet-day-more-menu-btn"');
  });
});
