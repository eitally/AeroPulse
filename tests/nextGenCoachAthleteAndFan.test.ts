import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  computeOvalRunnerProgressU,
  formatTrackClockDisplay,
  formatTrackSplitTime,
  getRaceEventSplitConfig,
  OVAL_START_FINISH_U,
  pointOn400mOval,
} from '../src/utils/splitTimeFormat';
import { computeSchoolThemeTokens, SCHOOL_ACCENT_PRESETS } from '../src/utils/teamThemeEngine';
import { isFanViewUrl } from '../src/utils/fanViewRoute';

function walkSrcFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkSrcFiles(full, out);
    else if (/\.(tsx|ts)$/.test(entry.name)) out.push(full);
  }
  return out;
}

describe('Contrast Guardrail — Zero Dark Text on Dark School-Accent Buttons', () => {
  it('has zero solid bg-ap-volt elements paired with text-ap-obsidian or text-[#121413]', () => {
    const violations: string[] = [];
    for (const file of walkSrcFiles('src/components')) {
      const lines = fs.readFileSync(file, 'utf8').split('\n');
      lines.forEach((line, idx) => {
        if (/(^|[\s"'`])(dark:)?bg-ap-volt(?![/-])/.test(line)) {
          if (/(^|[\s"'`])(dark:)?(text-ap-obsidian|text-\[#121413\])/.test(line)) {
            violations.push(`${file}:${idx + 1}: ${line.trim()}`);
          }
        }
      });
    }
    expect(violations).toEqual([]);
  });

  it('derives WCAG AA readable ink for every School Accent preset in light and dark mode', () => {
    for (const preset of SCHOOL_ACCENT_PRESETS) {
      const tokens = computeSchoolThemeTokens(preset.lightHex);
      expect(tokens.accentLightInk).toMatch(/^#(FFFFFF|121413)$/);
      expect(tokens.accentDarkInk).toMatch(/^#(FFFFFF|121413)$/);
    }
    const clay = computeSchoolThemeTokens('#B83A24');
    expect(clay.accentLightInk).toBe('#FFFFFF');
    expect(clay.accentDarkInk).toBe('#FFFFFF');
  });
});

describe('Canonical Split Formatting (<90s => :ss.s, >=90s => m:ss.s)', () => {
  it('formats splits strictly under 90s as :ss.s and >= 90s as m:ss.s', () => {
    expect(formatTrackSplitTime(8.4)).toBe(':08.4');
    expect(formatTrackSplitTime(11.82)).toBe(':11.8');
    expect(formatTrackSplitTime(58.4)).toBe(':58.4');
    expect(formatTrackSplitTime(64.2)).toBe(':64.2');
    expect(formatTrackSplitTime(89.9)).toBe(':89.9');
    expect(formatTrackSplitTime(90.0)).toBe('1:30.0');
    expect(formatTrackSplitTime(124.5)).toBe('2:04.5');
    expect(formatTrackSplitTime(312.8)).toBe('5:12.8');
  });

  it('formats live clock display consistently with the 90s boundary', () => {
    expect(formatTrackClockDisplay(0)).toBe(':00.0');
    expect(formatTrackClockDisplay(74_500)).toBe(':74.5');
    expect(formatTrackClockDisplay(90_000)).toBe('1:30.0');
  });
});

describe('Event-Specific Max Split Caps & 400m Oval Start Continuity', () => {
  it('enforces exact max splits per race event (e.g. 800m = 2, 1600m = 4, 100m = 1)', () => {
    expect(getRaceEventSplitConfig('800m').maxSplits).toBe(2);
    expect(getRaceEventSplitConfig('Boys 800m Run').splitLabels).toEqual(['400m', '800m']);
    expect(getRaceEventSplitConfig('1600m').maxSplits).toBe(4);
    expect(getRaceEventSplitConfig('3200m').maxSplits).toBe(8);
    expect(getRaceEventSplitConfig('100m').maxSplits).toBe(1);
    expect(getRaceEventSplitConfig('400m').maxSplits).toBe(1);
    expect(getRaceEventSplitConfig('4x400m').maxSplits).toBe(4);
  });

  it('starts runners cleanly on the Start/Finish line with zero 100m jump on Start', () => {
    const u0 = computeOvalRunnerProgressU({
      elapsedMs: 0,
      runnerIndex: 0,
      splitsRecorded: 0,
      maxSplits: 2,
      distanceMeters: 800,
    });
    const u50ms = computeOvalRunnerProgressU({
      elapsedMs: 50,
      runnerIndex: 0,
      splitsRecorded: 0,
      maxSplits: 2,
      distanceMeters: 800,
    });
    expect(u0).toBeCloseTo(OVAL_START_FINISH_U, 5);
    const p0 = pointOn400mOval(u0);
    const p50 = pointOn400mOval(u50ms);
    const jumpDist = Math.hypot(p50.x - p0.x, p50.y - p0.y);
    expect(jumpDist).toBeLessThan(2); // Smooth <2px advance after 50ms, never a 100m jump
  });
});

describe('Public Ephemeral Fan View Routing', () => {
  it('detects /fan, ?view=fan, and #fan cleanly with zero auth required', () => {
    expect(isFanViewUrl({ pathname: '/fan', search: '', hash: '' })).toBe(true);
    expect(isFanViewUrl({ pathname: '/', search: '?view=fan', hash: '' })).toBe(true);
    expect(isFanViewUrl({ pathname: '/', search: '', hash: '#fan' })).toBe(true);
    expect(isFanViewUrl({ pathname: '/', search: '', hash: '#today' })).toBe(false);
  });
});

describe('Coach Simplification, Roster Modal & Dual Athlete Views Static Verification', () => {
  it('simplifies Coach top nav to 4 tabs and removes oversized stopwatch CTA from Coach Home', () => {
    const header = fs.readFileSync('src/components/CockpitHeader.tsx', 'utf8');
    expect(header).toContain("label: 'Practice'");
    expect(header).not.toContain("{ id: 'STOPWATCH', label: 'Timing'");

    const coachHome = fs.readFileSync('src/components/coach/CoachPracticeHome.tsx', 'utf8');
    expect(coachHome).not.toContain('quick-ops-stopwatch-btn');
    expect(coachHome).toContain('coach-today-time-practice-btn');
    expect(coachHome).toContain('Time Practice');
  });

  it('places athlete contacts and training pods inside TeamRosterMemberModal instead of bottom-of-page form', () => {
    const roster = fs.readFileSync('src/components/team/TeamRosterAndAuditSection.tsx', 'utf8');
    expect(roster).toContain('TeamRosterMemberModal');
    expect(roster).toContain('roster-pod-select-');
    const modal = fs.readFileSync('src/components/team/TeamRosterMemberModal.tsx', 'utf8');
    expect(modal).toContain('modal-training-pod-select');
    expect(modal).toContain('roster-contacts-editor');
  });

  it('exposes Sleep Quality + RPE check-in, dual sample athlete personas, and Fan Stopwatch on landing', () => {
    const checkIn = fs.readFileSync('src/components/AthleteSessionCheckInCard.tsx', 'utf8');
    expect(checkIn).toContain('checkin-sleep-quality-');
    expect(checkIn).toContain('Sleep Quality');

    const landing = fs.readFileSync('src/components/auth/AuthLandingStepOne.tsx', 'utf8');
    const showcase = fs.readFileSync('src/components/auth/HomepagePillarShowcase.tsx', 'utf8');
    // Hero simplified to 1 primary CTA + 1 quiet Preview Coach Demo link
    expect(landing).toContain('explore-coach-sample-btn');
    expect(landing).not.toContain('try-athlete-sample-btn');
    expect(landing).not.toContain('try-school-athlete-sample-btn');
    expect(showcase).toContain('try-school-athlete-sample-btn');
    expect(showcase).toContain('open-fan-stopwatch-btn');
  });
});
