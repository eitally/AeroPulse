import { describe, it, expect, afterAll } from 'vitest';
import {
  evaluateStadiumThermalAndWind,
  parseFinishLynxLif,
  mergeFinishLynxLifIntoMeet,
  rankFieldOfficialMarks,
  generateFieldLynxLffExport,
  computeMeetTeamScoreboard,
} from '../src/physiology/lynxAndMeetScoringEngine.ts';
import { buildSampleUniversalMeetProgram } from '../src/physiology/universalMeetParser.ts';
import {
  publishPublicMeetCompanion,
  getPublicMeetCompanionBySlug,
  applyPublicMeetTimerPulse,
  submitPublicMeetCoachSplits,
  createPublicFieldOfficialPass,
  getPublicFieldOfficialPass,
  submitPublicFieldOfficialMarks,
  exportPublicFieldOfficialLff,
} from '../server/publicMeetService.ts';
import { findOrCreateUser } from '../server/authService.ts';
import { createTeamForCoach } from '../server/teamService.ts';
import { removeTeamFromDirectoryAndVault } from '../server/teamLifecycleService.ts';
import type { FieldOfficialAthleteMarks } from '../src/types.ts';

describe('Universal Meet Companion Phase 2 & 3 — Lynx .lif/.lff, Scoreboard, Weather & Field Passes', () => {
  const createdTeamIds: string[] = [];

  afterAll(async () => {
    for (const tid of createdTeamIds) {
      await removeTeamFromDirectoryAndVault(tid).catch(() => undefined);
    }
  });

  it('evaluates Hadley thermal stress (NORMAL / CAUTION / HEAT_ABORT) and +2.0 m/s wind legality', () => {
    expect(evaluateStadiumThermalAndWind({ tempF: 74, dewPointF: 52, windMps: 1.4 })).toMatchObject({
      thermalSum: 126,
      thermalAdvisory: 'NORMAL',
      isWindLegal: true,
    });
    expect(evaluateStadiumThermalAndWind({ tempF: 90, dewPointF: 68, windMps: 2.3 })).toMatchObject({
      thermalSum: 158,
      thermalAdvisory: 'CAUTION',
      isWindLegal: false,
    });
    expect(evaluateStadiumThermalAndWind({ tempF: 104, dewPointF: 78, windMps: 0.4 })).toMatchObject({
      thermalSum: 182,
      thermalAdvisory: 'HEAT_ABORT',
      isWindLegal: true,
    });
  });

  it('parses FinishLynx .lif results, merges Official FAT non-destructively while preserving Coach Splits, and computes Team Scoreboard & Clinch', () => {
    const sample = buildSampleUniversalMeetProgram();
    const lif = [
      '4,1,1,Boys 100m Dash Varsity,+1.4',
      '1,101,4,Carter,Devon,Willow Glen HS,10.84,,0.00,0.148',
      '2,204,5,Vance,Marcus,Northview HS,10.96,,0.12,0.161',
      '3,309,3,Patel,Rohan,Lincoln HS,11.12,,0.28,0.155',
    ].join('\n');

    const parsedLif = parseFinishLynxLif(lif);
    expect(parsedLif.eventCode).toBe('100m');
    expect(parsedLif.windMps).toBe(1.4);
    expect(parsedLif.rows).toHaveLength(3);
    expect(parsedLif.rows[0]?.officialResult).toBe('10.84');

    const merged = mergeFinishLynxLifIntoMeet(sample, parsedLif);
    // Existing 1600m FAT + Maya Lin's coach splits must remain untouched!
    const g1600 = merged.heats.find((h) => h.eventCode === '1600m');
    const maya = g1600?.participants.find((p) => p.athleteName.includes('Maya Lin'));
    expect(maya?.officialResult).toBe('4:56.82');
    expect(maya?.coachSplits?.length).toBeGreaterThanOrEqual(1);

    // Newly scored Boys 100m heat is Official FAT and reflected in live team scoreboard
    const b100 = merged.heats.find((h) => h.eventCode === '100m' && h.genderDivision === 'M');
    expect(b100?.isScoredOfficial).toBe(true);
    const devon = b100?.participants.find((p) => p.athleteName.includes('Devon Carter'));
    expect(devon?.officialResult).toBe('10.84');
    expect(devon?.timingProvenance).toBe('OFFICIAL_FAT');

    const dualBoard = computeMeetTeamScoreboard(merged, 'NFHS_DUAL_5_3_1');
    expect(dualBoard.scoredEventsCount).toBeGreaterThanOrEqual(2);
    expect(dualBoard.teams.length).toBeGreaterThanOrEqual(3);
    expect(dualBoard.teams[0]?.officialPoints).toBeGreaterThan(0);
    expect(dualBoard.clinchHeadline).toBeTruthy();
  });

  it('ranks vertical High Jump countback & 3-miss elimination and generates valid FieldLynx .lff export', () => {
    const athletes: FieldOfficialAthleteMarks[] = [
      {
        participantId: 'p1',
        athleteName: 'Chloe Okafor',
        schoolName: 'Willow Glen HS',
        bibNumber: '501',
        order: 1,
        attempts: [
          { attemptNumber: 1, barHeightMeters: 1.6, outcome: 'CLEAR' },
          { attemptNumber: 2, barHeightMeters: 1.65, outcome: 'CLEAR' },
          { attemptNumber: 3, barHeightMeters: 1.7, outcome: 'MISS' },
          { attemptNumber: 4, barHeightMeters: 1.7, outcome: 'MISS' },
          { attemptNumber: 5, barHeightMeters: 1.7, outcome: 'MISS' },
        ],
      },
      {
        participantId: 'p2',
        athleteName: 'Elena Vance',
        schoolName: 'Northview HS',
        bibNumber: '502',
        order: 2,
        attempts: [
          { attemptNumber: 1, barHeightMeters: 1.6, outcome: 'CLEAR' },
          { attemptNumber: 2, barHeightMeters: 1.65, outcome: 'MISS' },
          { attemptNumber: 3, barHeightMeters: 1.65, outcome: 'CLEAR' },
          { attemptNumber: 4, barHeightMeters: 1.7, outcome: 'MISS' },
          { attemptNumber: 5, barHeightMeters: 1.7, outcome: 'MISS' },
          { attemptNumber: 6, barHeightMeters: 1.7, outcome: 'MISS' },
        ],
      },
    ];

    const ranked = rankFieldOfficialMarks(athletes, true);
    const chloe = ranked.find((a) => a.participantId === 'p1');
    const elena = ranked.find((a) => a.participantId === 'p2');
    // Both cleared 1.65m, but Chloe cleared on 1st attempt -> 1st place on countback; both eliminated after 3 misses at 1.70m
    expect(chloe?.place).toBe(1);
    expect(elena?.place).toBe(2);
    expect(chloe?.eliminated).toBe(true);
    expect(elena?.eliminated).toBe(true);

    const lff = generateFieldLynxLffExport({
      passCode: 'TEST-HJ-1',
      meetSlug: 'valley-classic-2026',
      meetTitle: 'Valley Classic',
      meetDate: '2026-04-25',
      eventCode: 'HJ',
      eventLabel: 'Girls High Jump',
      division: 'Varsity',
      flightNumber: 1,
      isVertical: true,
      requirePin: false,
      athletes: ranked,
      updatedAt: new Date().toISOString(),
    });
    expect(lff).toContain('Girls High Jump');
    expect(lff).toContain('Okafor');
    expect(lff).toContain('Vance');
    expect(lff).toContain('1,501');
  });

  it('enforces Timer Pulse Token auth, visiting-coach non-destructive split submission, and zero-login Field Pass sync + .lff export', async () => {
    const nonce = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const hostCoach = await findOrCreateUser('magic_link', `host.${nonce}@meetready.test`, {
      email: `host.${nonce}@meetready.test`,
      name: 'Host Coach',
    });
    const awayCoach = await findOrCreateUser('magic_link', `away.${nonce}@meetready.test`, {
      email: `away.${nonce}@meetready.test`,
      name: 'Away Coach',
    });

    const hostTeam = await createTeamForCoach({
      callerSid: hostCoach.id,
      originUrl: 'https://meetready.app',
      name: `Host High ${nonce}`,
      orgType: 'HIGH_SCHOOL',
      coachDisplayName: 'Host Coach',
    });
    const awayTeam = await createTeamForCoach({
      callerSid: awayCoach.id,
      originUrl: 'https://meetready.app',
      name: `Northview High ${nonce}`,
      orgType: 'HIGH_SCHOOL',
      coachDisplayName: 'Away Coach',
    });
    createdTeamIds.push(hostTeam.brand.teamId, awayTeam.brand.teamId);

    const slug = `phase23-invite-${nonce}`;
    const rawEvt = [
      '12,1,1,Girls 1600m Run Varsity,10:00 AM',
      ',401,1,Lin,Maya,Host High',
      ',402,2,Reyes,Sofia,Northview High',
      '15,1,1,Girls Long Jump Varsity,11:00 AM',
      ',601,1,Okafor,Chloe,Host High',
      ',602,2,Kim,Hannah,Northview High',
    ].join('\n');

    const pub = await publishPublicMeetCompanion({
      callerSid: hostCoach.id,
      teamId: hostTeam.brand.teamId,
      input: {
        slug,
        meetTitle: 'Phase 2/3 Championship',
        meetDate: '2026-05-02',
        venueName: 'Championship Track',
        scoringFormat: 'INVITATIONAL_6_PLACE',
        visitingLogistics: {
          visitingBusDropOff: 'South Gate Turnaround',
          spectatorParking: 'East Garage ($5)',
        },
        rawHeatSheetText: rawEvt,
      },
    });
    expect(pub.ok).toBe(true);
    expect(pub.timerPulseToken).toMatch(/^mr_tp_/);

    // Public read must NEVER leak timerPulseToken or timerPulseTokenHash
    const publicMeet = await getPublicMeetCompanionBySlug(slug);
    expect(JSON.stringify(publicMeet)).not.toContain(pub.timerPulseToken!);
    expect(JSON.stringify(publicMeet)).not.toContain('timerPulseTokenHash');

    // Forged timer token is rejected
    const forged = await applyPublicMeetTimerPulse({
      timerToken: 'mr_tp_forged_bad_token',
      slug,
      meetDelayMinutes: 20,
    });
    expect(forged.ok).toBe(false);
    expect(forged.status).toBe(403);

    // Valid timer token pushes FinishLynx .lif + lightning weather status with zero browser session
    const validLif = [
      '12,1,1,Girls 1600m Run Varsity,+0.5',
      '1,401,1,Lin,Maya,Host High,4:56.82',
      '2,402,2,Reyes,Sofia,Northview High,5:01.14',
    ].join('\n');
    const pulse = await applyPublicMeetTimerPulse({
      timerToken: pub.timerPulseToken,
      slug,
      rawLifText: validLif,
      weatherStatus: { tempF: 88, dewPointF: 66, windMps: 1.2 },
    });
    expect(pulse.ok).toBe(true);
    expect(pulse.meet?.weatherStatus?.thermalAdvisory).toBe('CAUTION');

    // Visiting away coach can attach COACH_HAND_TIMED lap splits underneath Sofia Reyes WITHOUT overwriting Official FAT 5:01.14!
    const g1600 = pulse.meet?.heats.find((h) => h.eventCode === '1600m');
    const sofia = g1600?.participants.find((p) => p.athleteName.includes('Reyes'));
    expect(sofia?.officialResult).toBe('5:01.14');

    const splitRes = await submitPublicMeetCoachSplits({
      callerSid: awayCoach.id,
      slug,
      eventCode: '1600m',
      heatOrFlightNumber: 1,
      splits: [
        {
          participantId: sofia!.id,
          lapSplitsSecs: [74.1, 75.8, 76.4, 74.9],
          totalSecs: 301.2,
        },
      ],
    });
    expect(splitRes.ok).toBe(true);
    const sofiaAfter = splitRes.meet?.heats
      .find((h) => h.eventCode === '1600m')
      ?.participants.find((p) => p.id === sofia!.id);
    expect(sofiaAfter?.officialResult).toBe('5:01.14'); // Official FAT immutable!
    expect(sofiaAfter?.coachSplits?.[0]?.timingProvenance).toBe('COACH_HAND_TIMED');

    // Host coach mints a PIN-protected Volunteer Field-Official Pass for Girls Long Jump Flight 1
    const ljHeat = pulse.meet?.heats.find((h) => h.eventCode === 'LJ');
    const minted = await createPublicFieldOfficialPass({
      callerSid: hostCoach.id,
      slug,
      heatKey: ljHeat!.heatKey,
      pin: '4829',
    });
    expect(minted.ok).toBe(true);
    const passCode = minted.pass!.passCode;

    // Missing PIN prompts requiresPin
    const locked = await getPublicFieldOfficialPass({ passCode });
    expect(locked.requiresPin).toBe(true);

    // Wrong PIN returns 403
    const badPin = await getPublicFieldOfficialPass({ passCode, pin: '0000' });
    expect(badPin.ok).toBe(false);
    expect(badPin.status).toBe(403);

    // Correct PIN opens flight and volunteer submits marks -> merges to parent /meet/:slug & exports .lff!
    const unlocked = await getPublicFieldOfficialPass({ passCode, pin: '4829' });
    expect(unlocked.ok).toBe(true);
    const updatedAthletes = unlocked.pass!.athletes.map((a, idx) => ({
      ...a,
      attempts: [
        {
          attemptNumber: 1,
          markMeters: idx === 0 ? 5.62 : 5.48,
          displayMark: idx === 0 ? '18-05.25' : '17-11.75',
          windMps: 1.2,
        },
      ],
    }));

    const markSubmit = await submitPublicFieldOfficialMarks({
      passCode,
      pin: '4829',
      athletes: updatedAthletes,
    });
    expect(markSubmit.ok).toBe(true);
    expect(markSubmit.pass?.athletes.find((a) => a.place === 1)?.bestMarkMeters).toBe(5.62);

    const lffOut = await exportPublicFieldOfficialLff({ passCode, pin: '4829' });
    expect(lffOut.ok).toBe(true);
    expect(lffOut.lffText).toContain('Okafor');

    // Parent meet now reflects the scored LJ flight in scoreboard
    const meetAfterField = await getPublicMeetCompanionBySlug(slug);
    expect(meetAfterField?.scoreboard?.scoredEventsCount).toBeGreaterThanOrEqual(2);
  });
});
