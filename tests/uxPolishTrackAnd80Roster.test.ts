import fs from 'node:fs';
import path from 'node:path';
import { resolveAutoSeasonEdition } from '../src/components/auth/homepageSeasonalThemes';
import { describe, expect, it } from 'vitest';
import {
  CHUTE_100M_START_X,
  CHUTE_110H_START_X,
  OVAL_CX1,
  OVAL_CX2,
  OVAL_START_FINISH_U,
  computeOvalRunnerProgressU,
  getRaceEventSplitConfig,
  pointForTrackEvent,
  pointOn400mOval,
} from '../src/utils/splitTimeFormat';
import { buildSampleDemoCoachSquad } from '../src/data/sampleDemoData';

const ROOT = process.cwd();

describe('UX Polish, Track 110mH Chute Geometry, Practice Interval Kinematics & 80-Athlete Scale', () => {
  it('parses practice intervals (1000m, 1200m, 600m, 500m, 300m, 2000m) without mis-matching 100m/200m/60m', () => {
    const c1000 = getRaceEventSplitConfig('1000m');
    expect(c1000.distanceMeters).toBe(1000);
    expect(c1000.startOffsetMeters).toBe(0);
    expect(c1000.maxSplits).toBeGreaterThanOrEqual(3);

    const c600 = getRaceEventSplitConfig('600m');
    expect(c600.distanceMeters).toBe(600);
    expect(c600.startOffsetMeters).toBe(0);

    const c1200 = getRaceEventSplitConfig('1200m');
    expect(c1200.distanceMeters).toBe(1200);
    expect(c1200.startOffsetMeters).toBe(0);

    const c2000 = getRaceEventSplitConfig('2000m');
    expect(c2000.distanceMeters).toBe(2000);
    expect(c2000.startOffsetMeters).toBe(0);

    const c300Flat = getRaceEventSplitConfig('300m');
    expect(c300Flat.distanceMeters).toBe(300);
    expect(c300Flat.eventCode).toBe('300m');
    expect(c300Flat.startOffsetMeters).toBe(0);

    const c300H = getRaceEventSplitConfig('300mH');
    expect(c300H.eventCode).toBe('300mH');
  });

  it('starts 1000m at Start/Finish (looping continuously), 200m at the 200m mark, and 110mH/100m on the tangential chute', () => {
    const sfPt = pointOn400mOval(OVAL_START_FINISH_U, 0);

    // 1000m at t=0 starts right at Start/Finish (NOT at the 100m straightaway start!)
    const p1000Start = pointForTrackEvent({
      eventCode: '1000m',
      elapsedMs: 0,
      runnerIndex: 0,
      laneIndex: 0,
      splitsRecorded: 0,
      maxSplits: 3,
      isPractice: true,
    });
    expect(Math.abs(p1000Start.x - sfPt.x)).toBeLessThan(2);
    expect(Math.abs(p1000Start.y - sfPt.y)).toBeLessThan(2);

    // 1000m continues looping past lap 1 (never freezes at the finish line after 100m)
    const u1000Mid = computeOvalRunnerProgressU({
      elapsedMs: 90_000,
      runnerIndex: 0,
      splitsRecorded: 0,
      maxSplits: 3,
      eventCode: '1000m',
      isPractice: true,
    });
    expect(Math.abs(u1000Mid - OVAL_START_FINISH_U)).toBeGreaterThan(0.05);

    // 200m ALWAYS starts at the 200m mark (halfway across oval)
    const p200Start = pointForTrackEvent({
      eventCode: '200m',
      elapsedMs: 0,
      runnerIndex: 0,
      laneIndex: 0,
      splitsRecorded: 0,
      maxSplits: 1,
      isPractice: true,
    });
    const mark200 = pointOn400mOval((OVAL_START_FINISH_U - 0.5 + 1) % 1, 0);
    expect(Math.abs(p200Start.x - mark200.x)).toBeLessThan(3);
    expect(Math.abs(p200Start.y - mark200.y)).toBeLessThan(3);

    // 110mH starts further back on the tangential chute than 100m, both left of OVAL_CX1 and finishing at OVAL_CX2
    const p110H = pointForTrackEvent({
      eventCode: '110mH',
      elapsedMs: 0,
      runnerIndex: 0,
      laneIndex: 0,
      splitsRecorded: 0,
      maxSplits: 1,
    });
    const p100m = pointForTrackEvent({
      eventCode: '100m',
      elapsedMs: 0,
      runnerIndex: 0,
      laneIndex: 0,
      splitsRecorded: 0,
      maxSplits: 1,
    });
    expect(p110H.x).toBe(CHUTE_110H_START_X);
    expect(p100m.x).toBe(CHUTE_100M_START_X);
    expect(CHUTE_110H_START_X).toBeLessThan(CHUTE_100M_START_X);
    expect(CHUTE_100M_START_X).toBeLessThan(OVAL_CX1);
    expect(OVAL_CX1).toBeLessThan(OVAL_CX2);
  });

  it('renders tangential 110mH chute geometry on Track Stopwatch, Stadium Staging, and Launch Page', () => {
    const instrumentSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/coach/MeetDayTrackInstrument.tsx'),
      'utf8'
    );
    expect(instrumentSrc).toContain('data-testid="oval-110h-chute"');

    const stagingSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/coach/StadiumStagingCanvas.tsx'),
      'utf8'
    );
    expect(stagingSrc).toContain('data-testid="stadium-110h-chute"');

    const landingSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/auth/AuthLandingStepOne.tsx'),
      'utf8'
    );
    const seasonalSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/auth/homepageSeasonalThemes.tsx'),
      'utf8'
    );
    const pillarSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/auth/HomepagePillarShowcase.tsx'),
      'utf8'
    );
    expect(seasonalSrc).toContain('data-testid="hero-track-svg"');
    expect(seasonalSrc).toContain('/media/hero-track.webp');
    expect(seasonalSrc).toContain("id: 'xc'");
    expect(seasonalSrc).toContain("id: 'indoor'");
    expect(seasonalSrc).toContain("id: 'championship'");
    expect(landingSrc).toContain('data-testid="homepage-m-underlay"');
    expect(landingSrc).toContain('data-testid="homepage-season-switcher"');
    expect(landingSrc).toContain('data-testid="homepage-season-spotlight"');
    expect(resolveAutoSeasonEdition(new Date(2026, 8, 15))).toBe('xc');
    expect(resolveAutoSeasonEdition(new Date(2026, 10, 10))).toBe('xc');
    expect(resolveAutoSeasonEdition(new Date(2026, 11, 2))).toBe('indoor');
    expect(resolveAutoSeasonEdition(new Date(2026, 0, 20))).toBe('indoor');
    expect(resolveAutoSeasonEdition(new Date(2026, 3, 12))).toBe('track');
    expect(resolveAutoSeasonEdition(new Date(2026, 4, 22))).toBe('championship');
    expect(resolveAutoSeasonEdition(new Date(2026, 5, 10))).toBe('championship');
    expect(landingSrc).not.toContain('log jumps');
    expect(landingSrc).not.toContain('coach@school.edu');
    expect(landingSrc).not.toContain('two-adult');
    expect(landingSrc).not.toContain('—');
    expect(seasonalSrc).not.toContain('—');
    expect(pillarSrc).not.toContain('—');
    expect(pillarSrc).not.toContain('80-athlete');
    expect(landingSrc).toContain('Try Live Coach Demo');
    expect(landingSrc).toContain('explore-coach-sample-btn');
    expect(landingSrc).not.toContain('try-athlete-sample-btn');
    expect(landingSrc).not.toContain('try-school-athlete-sample-btn');
    expect(pillarSrc).toContain("See an Athlete&apos;s View");
    expect(pillarSrc).toContain('try-school-athlete-sample-btn');
    expect(landingSrc).toContain('Always free for individual athletes &amp; parents');
    expect(pillarSrc).toContain('For Coaches');
    expect(pillarSrc).toContain('For Individual Athletes');
    expect(pillarSrc).toContain('For School &amp; Team Athletes');
    expect(pillarSrc).toContain('For Parents &amp; Fans');
    expect(pillarSrc).toContain('Less Saturday paperwork, more coaching');
    expect(landingSrc).not.toContain('header-team-code-btn');
    expect(landingSrc).not.toContain('homepage-drawer-teamcode');

    const stepTwoSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/auth/AuthOnboardingStepTwo.tsx'),
      'utf8'
    );
    expect(stepTwoSrc).toContain('data-testid="step2-automatch-team-card"');
    expect(stepTwoSrc).toContain('data-testid="step2-team-choice-card"');

    const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
    const cssSrc = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');
    expect(appSrc).toContain('data-workspace-surface=');
    expect(appSrc).toContain('ap-surface-individual');
    expect(appSrc).toContain('ap-surface-team');
    expect(cssSrc).toContain('.ap-surface-team');
    expect(cssSrc).toContain('.ap-surface-individual');
  });

  it('removes Quick Launch Panels, wide Meet Plan matrix, redundant school banner, and keeps persistent header date + Quick Jump ⌘K', () => {
    const headerSrc = fs.readFileSync(path.join(ROOT, 'src/components/CockpitHeader.tsx'), 'utf8');
    expect(headerSrc).toContain('data-testid="header-today-date"');

    const homeSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/coach/CoachPracticeHome.tsx'),
      'utf8'
    );
    expect(homeSrc).not.toContain('Quick Launch Panels');
    expect(homeSrc).toContain('Needs Attention');
    expect(homeSrc).toContain('Roster →');

    const workspaceSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/CoachWorkspaceView.tsx'),
      'utf8'
    );
    expect(workspaceSrc).not.toContain('[ ⌘K Starter ]');
    expect(workspaceSrc).not.toContain('Quick Jump');
    expect(workspaceSrc).not.toContain('· Coach');

    const meetsSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/coach/CoachMeetsAndPlanView.tsx'),
      'utf8'
    );
    expect(meetsSrc).not.toContain('meets-subview-matrix');
    expect(meetsSrc).not.toContain('MeetLineupMatrixPanel');
  });

  it('generates 80 unique, balanced HS Track & Field / XC athletes and sub-tabs Team Hub cleanly', () => {
    const squad = buildSampleDemoCoachSquad('2026-04-12');
    const athletes = squad.memberships.filter((m) => m.role === 'ATHLETE');
    expect(athletes).toHaveLength(80);
    const uniqueNames = new Set(athletes.map((a) => a.invitedName));
    expect(uniqueNames.size).toBe(80);
    expect(athletes.filter((a) => a.genderDivision === 'F')).toHaveLength(40);
    expect(athletes.filter((a) => a.genderDivision === 'M')).toHaveLength(40);

    const teamHubSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/coach/CoachTeamHubView.tsx'),
      'utf8'
    );
    expect(teamHubSrc).toContain('data-testid="team-subview-roster"');
    expect(teamHubSrc).toContain('data-testid="team-subview-readiness"');
    expect(teamHubSrc).toContain('data-testid="team-subview-health"');
    expect(teamHubSrc).toContain('data-testid="team-subview-settings"');

    const rosterSectionSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/team/TeamRosterAndAuditSection.tsx'),
      'utf8'
    );
    expect(rosterSectionSrc).toContain('data-testid="roster-pagination-bar"');
    expect(rosterSectionSrc).toContain('data-testid="roster-search-input"');
  });

  it('enforces high-contrast State Finals dark-mode CTAs, 3-tier radii, and structured school athlete workouts', () => {
    const seasonalSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/auth/homepageSeasonalThemes.tsx'),
      'utf8'
    );
    expect(seasonalSrc).toContain("ctaBgDark: '#D8FF2A'");
    expect(seasonalSrc).toContain("ctaTextDark: '#121413'");

    const pillarSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/auth/HomepagePillarShowcase.tsx'),
      'utf8'
    );
    expect(pillarSrc).toContain('isDark ? edition.ctaBgDark : edition.ctaBg');
    expect(pillarSrc).toContain('isDark ? edition.ctaTextDark : edition.ctaText');

    const landingSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/auth/AuthLandingStepOne.tsx'),
      'utf8'
    );
    expect(landingSrc).toContain('activeEdition.ctaBg');

    const cssSrc = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');
    expect(cssSrc).toContain('--radius-card: 1rem');
    expect(cssSrc).toContain('--radius-control: 9999px');
    expect(cssSrc).toContain('--radius-chip: 9999px');
    expect(cssSrc).toContain('--radius-pill: 9999px');

    const schoolHomeSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/athlete/SchoolAthleteWorkspace.tsx'),
      'utf8'
    );
    expect(schoolHomeSrc).toContain('data-testid="school-home-structured-workout"');
    expect(schoolHomeSrc).toContain('parseStructuredWorkoutSections');
  });
});
