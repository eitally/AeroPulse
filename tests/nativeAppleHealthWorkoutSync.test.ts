import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  hasVerifiedCleanRoomProvenance,
  sanitizeTelemetryForCleanRoom,
} from '../server/cleanRoomFirewall.ts';
import {
  registerNativeHealthUpdateListener,
  type NativeHealthWorkoutRecord,
} from '../src/utils/nativeHardwarePlugins.ts';
import {
  isThirdPartyOrSelfEchoHealthWorkout,
  normalizeNativeHealthWorkoutsToActivities,
} from '../src/utils/nativeHealthSync.ts';
import { readNativeHealthRecoveryDays } from '../src/utils/nativeMobileBridge.ts';
import {
  hasWearableDeviceProvenance,
  mergeActivitiesNonDestructive,
} from '../src/utils/telemetryStorage/activityMerge.ts';
import type { UnifiedActivity } from '../src/types.ts';

const ROOT = process.cwd();
const originalWindow = (globalThis as { window?: unknown }).window;

afterEach(() => {
  if (originalWindow === undefined) {
    delete (globalThis as { window?: unknown }).window;
  } else {
    (globalThis as { window?: unknown }).window = originalWindow;
  }
});

describe('Apple HealthKit & Android Health Connect Workout Normalization', () => {
  it('normalizes Apple Watch outdoor run, indoor treadmill, cycling, and strength workouts accurately', () => {
    const raw: NativeHealthWorkoutRecord[] = [
      {
        id: 'HK-RUN-001',
        startDateIso: '2026-12-27T14:30:00Z',
        endDateIso: '2026-12-27T15:10:00Z',
        durationSecs: 2400,
        distanceMeters: 8000,
        caloriesKcal: 540,
        elevationGainMeters: 42,
        avgHr: 156,
        maxHr: 174,
        workoutType: 'Run',
        isIndoor: false,
        sourceName: 'Apple Watch',
        sourceBundleId: 'com.apple.health.1234',
      },
      {
        id: 'HK-TREADMILL-002',
        startDateIso: '2026-12-26T16:00:00Z',
        endDateIso: '2026-12-26T16:30:00Z',
        durationSecs: 1800,
        distanceMeters: 5000,
        avgHr: 148,
        workoutType: 'Run',
        isIndoor: true,
        sourceName: 'Apple Watch',
      },
      {
        id: 'HK-RIDE-003',
        startDateIso: '2026-12-25T15:00:00Z',
        endDateIso: '2026-12-25T16:00:00Z',
        durationSecs: 3600,
        distanceMeters: 28000,
        avgHr: 142,
        maxHr: 166,
        workoutType: 'Ride',
        isIndoor: false,
        title: 'Recovery Spin',
        sourceName: 'Apple Watch',
      },
      {
        id: 'HK-STRENGTH-004',
        startDateIso: '2026-12-24T17:00:00Z',
        endDateIso: '2026-12-24T17:45:00Z',
        durationSecs: 2700,
        workoutType: 'Strength',
        sourceName: 'Apple Watch',
      },
    ];

    const res = normalizeNativeHealthWorkoutsToActivities(raw, {
      source: 'APPLE_HEALTHKIT',
      athleteProfile: {
        thresholdPaceSecsPerKm: 240,
        lthr: 172,
        restingHr: 50,
      },
    });

    expect(res.skippedInvalidCount).toBe(0);
    expect(res.skippedStravaCount).toBe(0);
    expect(res.skippedSelfEchoCount).toBe(0);
    expect(res.activities).toHaveLength(4);

    const [run, treadmill, ride, strength] = res.activities;
    expect(run.id).toBe('apple-hk-HK-RUN-001');
    expect(run.appleHealthId).toBe('HK-RUN-001');
    expect(run.sourceBadges).toEqual(['Apple Watch']);
    expect(run.sportCategory).toBe('Running');
    expect(run.environment).toBe('OUTDOOR');
    expect(run.subType).toBe('Road');
    expect(run.startDateLocal).not.toMatch(/Z$/i);
    expect(run.startDateLocal).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/);
    expect(run.startDateUtcMs).toBe(Date.parse('2026-12-27T14:30:00Z'));
    expect(run.avgPaceSecsPerKm).toBe(300); // 2400s / 8km
    expect(run.avgHr).toBe(156);
    expect(run.maxHr).toBe(174);
    expect(run.elevationGainMeters).toBe(42);
    expect(run.calories).toBe(540);
    expect(run.trainingLoad).toBeGreaterThan(30);
    expect(run.efficiencyFactor).toBeGreaterThan(0);
    expect(run.zoneSecs.hr.reduce((a, b) => a + b, 0)).toBe(2400);

    expect(treadmill.environment).toBe('INDOOR');
    expect(treadmill.subType).toBe('Treadmill');
    expect(treadmill.name).toBe('Treadmill Run');
    expect(treadmill.maxHr).toBe(148);

    expect(ride.sportCategory).toBe('Cycling');
    expect(ride.name).toBe('Recovery Spin');
    expect(ride.avgPaceSecsPerKm).toBeUndefined();

    expect(strength.sportCategory).toBe('Strength');
    expect(strength.environment).toBe('INDOOR');
    expect(strength.subType).toBe('Gym');
    expect(strength.trainingLoad).toBeGreaterThan(0);
  });

  it('normalizes Android Health Connect records with Health Connect badge and hc- id prefix', () => {
    const res = normalizeNativeHealthWorkoutsToActivities(
      [
        {
          id: 'hc-rec-99',
          startDateIso: '2026-12-27T10:00:00Z',
          endDateIso: '2026-12-27T10:35:00Z',
          durationSecs: 2100,
          distanceMeters: 6500,
          workoutType: 'Run',
          sourceName: 'com.google.android.apps.fitness',
          sourceBundleId: 'com.google.android.apps.fitness',
        },
      ],
      { source: 'HEALTH_CONNECT' }
    );

    expect(res.activities).toHaveLength(1);
    const act = res.activities[0];
    expect(act.id).toBe('hc-hc-rec-99');
    expect(act.healthConnectId).toBe('hc-rec-99');
    expect(act.sourceBadges).toEqual(['Health Connect']);
    expect(act.name).toBe('Health Connect Run');
    expect(hasWearableDeviceProvenance(act)).toBe(true);
  });

  it('enforces Strava Clean-Room firewall and skips Strava-authored or MeetReady self-echo workouts', () => {
    const raw: NativeHealthWorkoutRecord[] = [
      {
        id: 'aw-valid',
        startDateIso: '2026-12-27T14:00:00Z',
        endDateIso: '2026-12-27T14:40:00Z',
        durationSecs: 2400,
        distanceMeters: 7500,
        workoutType: 'Run',
        sourceName: 'Apple Watch',
        sourceBundleId: 'com.apple.health.watch',
      },
      {
        id: 'strava-name',
        startDateIso: '2026-12-27T15:00:00Z',
        endDateIso: '2026-12-27T15:40:00Z',
        durationSecs: 2400,
        workoutType: 'Run',
        sourceName: 'Strava',
      },
      {
        id: 'strava-bundle',
        startDateIso: '2026-12-27T16:00:00Z',
        endDateIso: '2026-12-27T16:40:00Z',
        durationSecs: 2400,
        workoutType: 'Run',
        sourceName: 'External App',
        sourceBundleId: 'com.strava.stravaride',
      },
      {
        id: 'self-echo',
        startDateIso: '2026-12-27T17:00:00Z',
        endDateIso: '2026-12-27T17:40:00Z',
        durationSecs: 2400,
        workoutType: 'Run',
        sourceName: 'MeetReady',
        sourceBundleId: 'app.meetready.mobile',
      },
      {
        id: 'too-short',
        startDateIso: '2026-12-27T18:00:00Z',
        endDateIso: '2026-12-27T18:00:30Z',
        durationSecs: 30,
        workoutType: 'Run',
        sourceName: 'Apple Watch',
      },
    ];

    expect(isThirdPartyOrSelfEchoHealthWorkout(raw[0])).toBeNull();
    expect(isThirdPartyOrSelfEchoHealthWorkout(raw[1])).toBe('strava');
    expect(isThirdPartyOrSelfEchoHealthWorkout(raw[2])).toBe('strava');
    expect(isThirdPartyOrSelfEchoHealthWorkout(raw[3])).toBe('self');

    const res = normalizeNativeHealthWorkoutsToActivities(raw, { source: 'APPLE_HEALTHKIT' });
    expect(res.activities).toHaveLength(1);
    expect(res.skippedStravaCount).toBe(2);
    expect(res.skippedSelfEchoCount).toBe(1);
    expect(res.skippedInvalidCount).toBe(1);

    const awAct = res.activities[0];
    expect(hasVerifiedCleanRoomProvenance(awAct)).toBe(true);

    const hcAct = normalizeNativeHealthWorkoutsToActivities([raw[0]], {
      source: 'HEALTH_CONNECT',
    }).activities[0];
    expect(hasVerifiedCleanRoomProvenance(hcAct)).toBe(true);

    const sanitized = sanitizeTelemetryForCleanRoom({
      activities: [awAct, hcAct],
    });
    expect(sanitized.activities).toHaveLength(2);
    expect(sanitized.stravaRecordsFiltered).toBe(0);
  });
});

describe('Non-Destructive Apple Watch Activity Merge & Stopwatch Fusion', () => {
  const baseAppleRun = normalizeNativeHealthWorkoutsToActivities(
    [
      {
        id: 'aw-merge-1',
        startDateIso: '2026-12-27T14:30:00Z',
        endDateIso: '2026-12-27T15:10:00Z',
        durationSecs: 2400,
        distanceMeters: 8000,
        avgHr: 155,
        maxHr: 172,
        workoutType: 'Run',
        sourceName: 'Apple Watch',
      },
    ],
    { source: 'APPLE_HEALTHKIT' }
  ).activities[0];

  it('deduplicates re-imported identical appleHealthId and overlapping Garmin runs cleanly', () => {
    const reimport = mergeActivitiesNonDestructive([baseAppleRun], [baseAppleRun]);
    expect(reimport).toHaveLength(1);

    const garminRun: UnifiedActivity = {
      ...baseAppleRun,
      id: 'garmin-999',
      appleHealthId: undefined,
      garminId: '999',
      startDateUtcMs: (baseAppleRun.startDateUtcMs || 0) + 60_000,
      deviceName: 'Garmin Forerunner 965',
      sourceBadges: ['Garmin'],
    };

    const merged = mergeActivitiesNonDestructive([garminRun], [baseAppleRun]);
    expect(merged).toHaveLength(1);
    expect(merged[0].appleHealthId).toBe('aw-merge-1');
    expect(merged[0].sourceBadges).toContain('Garmin');
    expect(merged[0].sourceBadges).toContain('Apple Watch');
  });

  it('fuses an overlapping Coach Trackside Stopwatch session with an Apple Watch run', () => {
    const stopwatchSession: UnifiedActivity = {
      id: 'stopwatch-track-1',
      startDateLocal: baseAppleRun.startDateLocal,
      startDateUtcMs: (baseAppleRun.startDateUtcMs || 0) + 30_000,
      name: '8x400m Track Repeats',
      sportCategory: 'Running',
      environment: 'OUTDOOR',
      subType: 'Track',
      movingTimeSecs: 2400,
      distanceMeters: 3200,
      elevationGainMeters: 0,
      trainingLoad: 65,
      avgHr: 0,
      maxHr: 0,
      aerobicDecouplingPct: 0,
      efficiencyFactor: 0,
      firstHalfEf: 0,
      secondHalfEf: 0,
      zoneSecs: { hr: [0, 0, 0, 0, 0, 0, 0] },
      stravaPrCount: 0,
      segmentEfforts: [],
      deviceName: 'MeetReady Trackside Stopwatch',
      sourceBadges: ['MeetReady Stopwatch'],
      stopwatchFusionMeta: {
        stopwatchActivityId: 'stopwatch-track-1',
        lapSplitsSecs: [68, 67, 68, 66, 67, 67, 66, 64],
        repDistanceMeters: 400,
        restDurationSecs: 90,
      },
    };

    const fused = mergeActivitiesNonDestructive([baseAppleRun], [stopwatchSession]);
    expect(fused).toHaveLength(1);
    expect(fused[0].appleHealthId).toBe('aw-merge-1');
    expect(fused[0].sourceBadges).toContain('Apple Watch');
    expect(fused[0].sourceBadges).toContain('MeetReady Stopwatch');
  });
});

describe('Native Health Bridge Unified Scope & Update Listener', () => {
  it('requests workouts and heartRate in unified authorization and listens to healthDataUpdated', async () => {
    const requestAuthMock = vi.fn(async () => ({ granted: true }));
    let registeredListener: ((ev: { sampleType?: string }) => void) | null = null;
    const triggerListener = (ev: { sampleType?: string }) => {
      registeredListener?.(ev);
    };
    const removeMock = vi.fn();

    (globalThis as { window?: unknown }).window = {
      Capacitor: {
        isNativePlatform: () => true,
        getPlatform: () => 'ios',
        Plugins: {
          MeetReadyHealth: {
            isAvailable: async () => ({ available: true }),
            requestAuthorization: requestAuthMock,
            queryRecoveryDays: async () => ({
              samples: [{ date: '2026-12-27', sleepSecs: 28800, restingHR: 48, hrvSdnnMs: 65 }],
            }),
            addListener: (_ev: string, cb: (ev: { sampleType?: string }) => void) => {
              registeredListener = cb;
              return { remove: removeMock };
            },
          },
        },
      },
    };

    const res = await readNativeHealthRecoveryDays(14);
    expect(res.ok).toBe(true);
    expect(requestAuthMock).toHaveBeenCalledWith({
      read: ['sleep', 'heartRateVariability', 'restingHeartRate', 'workouts', 'heartRate'],
    });

    const received: string[] = [];
    const unsubscribe = registerNativeHealthUpdateListener((ev) => {
      if (ev.sampleType) received.push(ev.sampleType);
    });
    await Promise.resolve();
    triggerListener({ sampleType: 'HKWorkoutTypeIdentifier' });
    expect(received).toEqual(['HKWorkoutTypeIdentifier']);
    unsubscribe();
    expect(removeMock).toHaveBeenCalledTimes(1);
  });
});

describe('Native Plugin Source Contracts (iOS Swift & Android Kotlin)', () => {
  it('includes heartRate, indoor metadata, iOS 16+ HR stats guard, and workout type mapping in Swift plugin', () => {
    const swift = fs.readFileSync(
      path.join(ROOT, 'ios/App/App/Plugins/MeetReadyHealthPlugin.swift'),
      'utf8'
    );
    expect(swift).toContain('forIdentifier: .heartRate');
    expect(swift).toContain('mapWorkoutActivityType');
    expect(swift).toContain('HKMetadataKeyIndoorWorkout');
    expect(swift).toContain('HKMetadataKeyElevationAscended');
    expect(swift).toContain('#available(iOS 16.0, *)');
    expect(swift).toContain('sourceBundleId');
    expect(swift).toContain('activeObserverQueries.removeAll()');
  });

  it('includes exerciseType mapping, indoor flag, and sourceBundleId in Android Health Connect plugin', () => {
    const kt = fs.readFileSync(
      path.join(
        ROOT,
        'android/app/src/main/java/app/meetready/mobile/plugins/MeetReadyHealthPlugin.kt'
      ),
      'utf8'
    );
    expect(kt).toContain('EXERCISE_TYPE_RUNNING_TREADMILL');
    expect(kt).toContain('EXERCISE_TYPE_BIKING_STATIONARY');
    expect(kt).toContain('sourceBundleId');
    expect(kt).toContain('isIndoor');
  });
});
