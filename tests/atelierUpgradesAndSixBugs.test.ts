import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  computeLargestRemainderZoneMix,
  computeRaceProjectionWhiskerSecs,
  formatCanonicalPmcSnapshot,
  formatWhiskerDelta,
  isSeedMarkCompatibleWithEvent,
  resolveEventMatchedSeedMark,
} from '../src/utils/atelierMetricsHelpers';
import { MeetDayTrackInstrument } from '../src/components/coach/MeetDayTrackInstrument';
import { MeetCompanionSpotlightAndPoster } from '../src/components/meet/MeetCompanionSpotlightAndPoster';
import { TwinReadinessBalanceBeam } from '../src/components/today/AtelierPhysiologyCharts';
import { CoachSquadReadinessMatrix } from '../src/components/coach/CoachSquadReadinessMatrix';
import type { ConnectedAthleteRecord } from '../src/types';

const ROOT = process.cwd();

describe('Trackside Atelier v5.0 & Six Math/Safety Bug Fixes', () => {
  it('Bug 1A: largest-remainder zone rounding always sums to 100% (70/28/2, never 70/28/1=99%)', () => {
    // 39m Z1, 153m Z2 (192 easy = 70.33%), 46m Z3, 31m Z4 (77 mod = 28.21%), 4m Z5 (1.47%) -> 273m total
    const mix = computeLargestRemainderZoneMix([39 * 60, 153 * 60, 46 * 60, 31 * 60, 4 * 60, 0]);
    expect(mix.totalMins).toBe(273);
    expect(mix.easyPct).toBe(70);
    expect(mix.modPct).toBe(28);
    expect(mix.hardPct).toBe(2);
    expect(mix.easyPct + mix.modPct + mix.hardPct).toBe(100);

    const zero = computeLargestRemainderZoneMix([0, 0, 0, 0, 0, 0]);
    expect(zero.easyPct + zero.modPct + zero.hardPct).toBe(0);
    expect(zero.totalMins).toBe(0);
  });

  it('Bug 1B: canonical PMC snapshot strictly satisfies CTL - ATL = TSB at 1 decimal', () => {
    const snap = formatCanonicalPmcSnapshot(40.52, 36.19);
    expect(snap.ctlText).toBe('40.5');
    expect(snap.atlText).toBe('36.2');
    expect(snap.tsbText).toBe('+4.3');
    expect(snap.equationLabel).toBe('40.5 − 36.2');
    expect(Number((snap.ctl - snap.atl).toFixed(1))).toBe(snap.tsb);
  });

  it('Bug 2: TwinReadinessBalanceBeam replaces concentric donut and Morning Readiness fixes kerning', () => {
    const html = renderToStaticMarkup(
      React.createElement(TwinReadinessBalanceBeam, {
        readinessScore: 91,
        legFreshnessPct: 26,
        impactAcwr: 2.01,
      })
    );
    expect(html).toContain('data-testid="readiness-dual-arc-dial"');
    expect(html).toContain('Aerobic engine');
    expect(html).toContain('Legs &amp; bone');
    expect(html).toContain('−65 pt divergence · limiting factor active');

    const broadsheetSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/today/TodayStatusBroadsheet.tsx'),
      'utf8'
    );
    expect(broadsheetSrc).toContain('tracking-normal text-[15px]');
    expect(broadsheetSrc).toContain('Morning Readiness');
  });

  it('Bug 3: MeetDayTrackInstrument highlights 200m START on 1000m, exposes Sun mode, and locks injured runner', () => {
    const html = renderToStaticMarkup(
      React.createElement(MeetDayTrackInstrument, {
        item: {
          id: 'practice-1000m',
          kind: 'TRACK',
          eventCode: '1000m',
          eventLabel: '4×1000m',
          divisionLabel: 'Track Practice',
          heatOrFlightLabel: 'All Pods',
          scheduledTimeLabel: '2026-12-26',
          hasDelayApplied: false,
          sortMinutes: 0,
          catalogOrder: 0,
          athletes: [
            { entryId: 'a1', name: 'Lucas Alvarez', laneOrHip: '01', targetRepSecs: 208 },
            {
              entryId: 'a2',
              name: 'Maya Chen',
              laneOrHip: '02',
              isInjured: true,
              injuryNote: 'Left shin · Held',
            },
          ],
        },
        running: false,
        elapsedMs: 0,
        splitsByRunner: {},
        schoolMonogram: 'WG',
        totalRecordedRunners: 0,
        isSavingHeat: false,
        onToggleGun: () => {},
        onReset: () => {},
        onTapRunnerSplit: () => {},
        onUndoRunnerSplit: () => {},
      })
    );
    expect(html).toContain('data-testid="stopwatch-sun-mode-toggle"');
    expect(html).toContain('data-testid="oval-start-mark-200m"');
    expect(html).toContain('200m START');
    expect(html).toContain('data-testid="meet-day-runner-injured-lock-1"');
    expect(html).toContain('Maya Chen');
    expect(html).toContain('Held');
    expect(html).toContain('Bike swap');
  });

  it('Bug 4: Meet Companion eliminates Temp+RH label, uses T+Dew, and renders Spotlight + Poster Card', () => {
    const companionSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/meet/PublicMeetCompanionPage.tsx'),
      'utf8'
    );
    expect(companionSrc).not.toContain('Temp+RH');
    expect(companionSrc).toContain('T+Dew');
    expect(companionSrc).toContain('data-testid="meet-companion-sun-mode-toggle"');

    const posterHtml = renderToStaticMarkup(
      React.createElement(MeetCompanionSpotlightAndPoster, {
        spotlight: {
          meetTitle: 'Valley Classic Invitational',
          venueLabel: 'Westmont Track Stadium',
          eventTitle: 'Girls 1600m · Varsity Heat 1',
          athleteName: 'Maya Lin',
          schoolName: 'Willow Glen HS',
          laneOrBib: 'Lane 4',
          finishMark: '4:56.82',
          placeLabel: '1st place',
          isOfficialFat: true,
          windMps: 1.4,
          isWindLegal: true,
          lapSplitsSecs: [73.2, 75.4, 76.1, 72.1],
          deltaNote: 'New personal best · −3.14s',
        },
        isDark: true,
      })
    );
    expect(posterHtml).toContain('data-testid="meet-split-poster-card"');
    expect(posterHtml).toContain('4:56.82');
    expect(posterHtml).toContain('−4.0s bell kick');
    expect(posterHtml).toContain('Official FAT');
  });

  it('Bug 5: resolveEventMatchedSeedMark blocks conflicting 5000m PRs on 1600m / 800m entries', () => {
    expect(resolveEventMatchedSeedMark('5000m 16:42.30', '1600m')).toBe('NT');
    expect(resolveEventMatchedSeedMark('5000m 16:42.30', '800m')).toBe('NT');
    expect(resolveEventMatchedSeedMark('1600m 4:56.82', '1600m')).toBe('4:56.82');
    expect(resolveEventMatchedSeedMark('4:56.82', '1600m')).toBe('4:56.82');
    expect(isSeedMarkCompatibleWithEvent('5000m 16:42.30', '1600m')).toBe(false);
    expect(isSeedMarkCompatibleWithEvent('1600m 4:56.82', '1600m')).toBe(true);
  });

  it('Bug 6 & Concept 01: Roster deduplicates all-U18 pills cleanly and Coach Home renders Readiness Matrix', () => {
    const rosterSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/team/TeamRosterAndAuditSection.tsx'),
      'utf8'
    );
    expect(rosterSrc).toContain('allActiveAthletesMinor');
    expect(rosterSrc).toContain('Parent CC:');
    expect(rosterSrc).toContain('Awaiting Parent');
    expect(rosterSrc).toContain('No Photos');

    const stubAthletes = [
      { id: 'a1', name: 'Ava One', eventGroup: 'SPRINTS', sessionCheckIns: [{ date: '2026-12-26', rpe: 6 }] },
      { id: 'a2', name: 'Ben Two', eventGroup: 'DISTANCE', sessionCheckIns: [] },
    ] as unknown as ConnectedAthleteRecord[];

    const matrixHtml = renderToStaticMarkup(
      React.createElement(CoachSquadReadinessMatrix, {
        athletes: stubAthletes,
        flaggedStatusById: new Map(),
      })
    );
    expect(matrixHtml).toContain('data-testid="coach-squad-readiness-matrix"');
    expect(matrixHtml).toContain('1 / 2');
    expect(matrixHtml).toContain('No reply (1)');
  });

  it('computes honest widening race projection uncertainty whiskers', () => {
    const w5k = computeRaceProjectionWhiskerSecs('5k', 28.3);
    const w10k = computeRaceProjectionWhiskerSecs('10k', 28.3);
    const wHalf = computeRaceProjectionWhiskerSecs('half', 28.3);
    expect(w5k).toBeLessThan(w10k);
    expect(w10k).toBeLessThan(wHalf);
    expect(formatWhiskerDelta(w5k)).toMatch(/^± \d+:\d{2}$/);
  });
});
