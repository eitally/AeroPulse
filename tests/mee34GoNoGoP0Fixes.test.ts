import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { buildMeetDayOrderOfEvents } from '../src/utils/meetDayScheduleHelpers.ts';
import type { MeetEntryRecord } from '../src/physiology/meetDayOpsEngine.ts';

const ROOT = path.resolve(process.cwd());

describe('MEE-34 Go/No-Go 7 Surgical P0 Fixes', () => {
  it('Fix 2: buildMeetDayOrderOfEvents formats imported officialLaneOrHip as Lane N / Box/Hip N instead of eventCode', () => {
    const baseEntries: MeetEntryRecord[] = [
      {
        id: 'sprint-1',
        athleteId: 'a1',
        athleteName: 'Devon Carter',
        genderDivision: 'M',
        division: 'Varsity',
        eventCode: '100m',
        seedMark: '10.94',
        officialHeat: 1,
        officialLaneOrHip: '4',
      },
      {
        id: 'dist-1',
        athleteId: 'a2',
        athleteName: 'Maya Lin',
        genderDivision: 'F',
        division: 'Varsity',
        eventCode: '1600m',
        seedMark: '4:58.20',
        officialHeat: 1,
        officialLaneOrHip: '5',
      },
      {
        id: 'relay-1',
        athleteId: 'a1',
        athleteName: 'Devon Carter',
        genderDivision: 'M',
        division: 'Varsity',
        eventCode: '4x400m',
        relayTeamCode: 'A',
        relayLegOrder: 1,
        seedMark: '3:22.10',
        officialHeat: 1,
        officialLaneOrHip: '3',
      },
    ];

    const externalQueue = buildMeetDayOrderOfEvents({
      entries: baseEntries,
      partitionByDivision: true,
      meetDelayMinutes: 0,
      seedingAuthority: 'EXTERNAL_MEET',
    });

    const sprintExt = externalQueue.find((item) => item.eventCode === '100m');
    const distExt = externalQueue.find((item) => item.eventCode === '1600m');
    const relayExt = externalQueue.find((item) => item.eventCode === '4x400m');

    expect(sprintExt?.athletes[0]?.laneOrHip).toBe('Lane 4');
    expect(distExt?.athletes[0]?.laneOrHip).toBe('Box/Hip 5');
    expect(relayExt?.athletes[0]?.laneOrHip).toBe('Lane 3');

    const hostQueue = buildMeetDayOrderOfEvents({
      entries: baseEntries,
      partitionByDivision: true,
      meetDelayMinutes: 0,
      seedingAuthority: 'HOST_DUAL_MEET',
    });

    const sprintHost = hostQueue.find((item) => item.eventCode === '100m');
    const distHost = hostQueue.find((item) => item.eventCode === '1600m');
    const relayHost = hostQueue.find((item) => item.eventCode === '4x400m');

    expect(sprintHost?.athletes[0]?.laneOrHip).toBe('Lane 4');
    expect(distHost?.athletes[0]?.laneOrHip).toBe('Box/Hip 5');
    expect(relayHost?.athletes[0]?.laneOrHip).toBe('Lane 3');
  });

  it('Fix 1: prevents cross-meet lineup clobber with key={selectedMeet.id} and Effect 3 hydration guard', () => {
    const planViewSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/coach/CoachMeetsAndPlanView.tsx'),
      'utf8'
    );
    const modalSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/coach/MeetDayHeatAndFlightModal.tsx'),
      'utf8'
    );

    expect(planViewSrc).toMatch(/<MeetPlannerStepOneRoster[\s\S]*?key=\{`\$\{selectedMeet\.id\}-/);
    expect(planViewSrc).toMatch(/<MeetPlannerStepTwoHeats[\s\S]*?key=\{`\$\{selectedMeet\.id\}-/);
    expect(planViewSrc).toMatch(/<MeetPlannerStepThreePublish[\s\S]*?key=\{selectedMeet\.id\}/);
    expect(modalSrc).toContain('if (!onEntriesSnapshotChange || hydratedOpenRef.current !== anchoredKey) return;');
    expect(modalSrc).not.toMatch(
      /setEntriesState\(\(prev\)\s*=>\s*\{[\s\S]*?onExternalEntriesChangeRef\.current/
    );
  });

  it('Fix 3: Print Bus + ICE sheet avoids noopener blank tabs, clears opener after write, and falls back to HTML download', () => {
    const logisticsSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/coach/CoachMeetLogisticsPanel.tsx'),
      'utf8'
    );

    expect(logisticsSrc).not.toMatch(/window\.open\([^)]*noopener/);
    expect(logisticsSrc).toContain("window.open('', '_blank', 'width=960,height=720')");
    expect(logisticsSrc).toContain('win.opener = null;');
    expect(logisticsSrc).toContain('win.print?.();');
    expect(logisticsSrc).toContain('-bus-ice-sheet.html');
  });

  it('Fix 4: Field Sheet scopes trials across multi-event switches and mounts with event keys', () => {
    const meetDaySrc = fs.readFileSync(
      path.join(ROOT, 'src/components/coach/CoachMeetDayConsole.tsx'),
      'utf8'
    );
    const practiceSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/coach/CoachPracticeLivePanel.tsx'),
      'utf8'
    );
    const fieldSheetSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/track/TracksideFieldEventsSheet.tsx'),
      'utf8'
    );

    expect(meetDaySrc).toMatch(/<TracksideFieldEventsSheet[\s\S]*?key=\{activeItem\.id\}/);
    expect(practiceSrc).toMatch(/<TracksideFieldEventsSheet[\s\S]*?key=\{selectedFieldCode\}/);
    expect(fieldSheetSrc).toContain('`${code}::${athId}`');
    expect(fieldSheetSrc).not.toMatch(
      /(?:trialsByAthleteId|verticalByAthleteId|multiByAthleteId)\[(?:ath|resolvedActiveAthlete)\.id\]/
    );
  });

  it('Fix 5: FamilyMeetHubCard checks submitRsvp return status, renders role=alert errors, and gates unlinked RSVPs/pickup', () => {
    const hubSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/today/FamilyMeetHubCard.tsx'),
      'utf8'
    );
    const hookSrc = fs.readFileSync(path.join(ROOT, 'src/hooks/useTeamEvents.ts'), 'utf8');

    expect(hookSrc).toContain('setError(null);');
    expect(hubSrc).toContain('const ok = await submitRsvp(');
    expect(hubSrc).toContain('const canSubmitRsvp = isAthleteView || Boolean(activeSubject);');
    expect(hubSrc).toContain('data-testid="family-rsvp-error"');
    expect(hubSrc).toContain('role="alert"');
    expect(hubSrc).toContain("const isParentRole = activeTeam.myRole === 'PARENT_FOLLOWER';");
    expect(hubSrc).toContain("canSubmitRsvp && ev.eventType === 'MEET' && isParentRole");
  });

  it('Fix 6: Parent workspace isolation uses 2-tab nav, hides Pro switch, and auto-bypasses Coach Quick-Start for returning parents', () => {
    const headerSrc = fs.readFileSync(path.join(ROOT, 'src/components/CockpitHeader.tsx'), 'utf8');
    const dockSrc = fs.readFileSync(path.join(ROOT, 'src/components/MobileDock.tsx'), 'utf8');
    const routerSrc = fs.readFileSync(path.join(ROOT, 'src/components/WorkspaceRouter.tsx'), 'utf8');
    const gateSrc = fs.readFileSync(path.join(ROOT, 'src/components/StravaAuthGate.tsx'), 'utf8');

    expect(headerSrc).toContain('isParentMode');
    expect(headerSrc).toContain('data-testid={`parent-nav-${item.id}`}');
    expect(headerSrc).toContain('Settings & Profile');
    expect(headerSrc).toContain('Sign Out');
    expect(dockSrc).toContain('if (isParentMode)');
    expect(dockSrc).toContain('data-testid={`mobile-dock-parent-${tab.id}`}');
    expect(routerSrc).toContain("activeTeam?.myRole === 'PARENT_FOLLOWER'");
    expect(gateSrc).toContain('/api/teams/mine?origin=');
    expect(gateSrc).toContain("t.myRole === 'PARENT_FOLLOWER'");
  });

  it('Fix 7: remaps .text-ap-clay/.text-ap-cobalt to --ap-school-accent-text and .text-ap-volt to --ap-school-accent-dark, and removes undefined ap-asphalt', () => {
    const cssSrc = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');
    const railSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/coach/CoachMeetOnlyCalendarRail.tsx'),
      'utf8'
    );

    expect(cssSrc).toContain('.text-ap-clay,\n  .text-ap-cobalt {\n    color: var(--ap-school-accent-text);');
    expect(cssSrc).toContain('.text-ap-volt {\n    color: var(--ap-school-accent-dark);');
    expect(cssSrc).toContain('.dark\\:text-ap-volt:where(.dark, .dark *) {\n    color: var(--ap-school-accent-dark);');
    expect(railSrc).not.toContain('ap-asphalt');
  });
});
