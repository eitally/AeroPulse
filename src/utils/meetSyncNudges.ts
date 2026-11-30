import type { TeamEventRecord, TeamSummaryWithRole } from '../types.ts';

export type CoachMeetSyncNudgeKind =
  | 'CONNECT_ATHLETIC_NET'
  | 'MISSING_LIVE_TIMING_URL'
  | 'SYNC_OFFICIAL_RESULTS';

export interface CoachMeetSyncNudge {
  id: string;
  kind: CoachMeetSyncNudgeKind;
  title: string;
  subtitle: string;
  eventId?: string;
  meetTitle?: string;
  meetDate?: string;
  resultsUrl?: string;
  externalTeamUrl?: string;
  unreconciledHandSplitCount?: number;
}

export function buildAthleticNetSeasonUrls(schoolId?: string | null): {
  xc: string;
  outdoor: string;
  indoor: string;
} | null {
  const clean = String(schoolId || '').replace(/[^\d]/g, '').trim();
  if (!clean) return null;
  return {
    xc: `https://www.athletic.net/team/${clean}/xc`,
    outdoor: `https://www.athletic.net/team/${clean}/track-and-field-outdoor`,
    indoor: `https://www.athletic.net/team/${clean}/track-and-field-indoor`,
  };
}

function diffDaysIso(fromIso: string, toIso: string): number {
  const a = Date.parse(`${fromIso.slice(0, 10)}T12:00:00Z`);
  const b = Date.parse(`${toIso.slice(0, 10)}T12:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 9999;
  return Math.round((b - a) / 86_400_000);
}

export function computeCoachMeetSyncNudges(params: {
  activeTeam: TeamSummaryWithRole | null;
  teamEvents: TeamEventRecord[];
  todayIso: string;
  dismissedIds?: ReadonlySet<string> | string[];
}): CoachMeetSyncNudge[] {
  const { activeTeam, teamEvents, todayIso } = params;
  if (!activeTeam) return [];
  const dismissed =
    params.dismissedIds instanceof Set
      ? params.dismissedIds
      : new Set(params.dismissedIds || []);

  const nudges: CoachMeetSyncNudge[] = [];
  const ext = activeTeam.brand.externalSync;
  const seasonUrls = buildAthleticNetSeasonUrls(ext?.athleticNetSchoolId);
  const canonicalTeamUrl =
    ext?.athleticNetUrl || ext?.tfrrsTeamUrl || seasonUrls?.outdoor || undefined;

  const isScholasticOrCollege =
    activeTeam.brand.orgType === 'HIGH_SCHOOL' ||
    activeTeam.brand.orgType === 'COLLEGIATE';

  // 1. Setup nudge if HS/College program has not linked canonical Athletic.net / TFRRS URL
  if (isScholasticOrCollege && !canonicalTeamUrl) {
    const id = `connect-ext-${activeTeam.brand.teamId}`;
    if (!dismissed.has(id)) {
      nudges.push({
        id,
        kind: 'CONNECT_ATHLETIC_NET',
        title: 'Connect your Athletic.net / TFRRS team page',
        subtitle:
          'Link your canonical school page once for 1-click schedule imports and automatic post-meet official FAT results prompts.',
      });
    }
  }

  const meetEvents = (teamEvents || []).filter((e) => e.eventType === 'MEET');

  // 2. Pre-meet live timing URL nudge (today through +2 days)
  for (const ev of meetEvents) {
    const delta = diffDaysIso(todayIso, ev.date);
    if (delta >= 0 && delta <= 2 && !ev.liveResultsUrl) {
      const id = `live-url-${ev.eventId}`;
      if (dismissed.has(id)) continue;
      nudges.push({
        id,
        kind: 'MISSING_LIVE_TIMING_URL',
        eventId: ev.eventId,
        meetTitle: ev.title,
        meetDate: ev.date,
        externalTeamUrl: canonicalTeamUrl,
        title: `Add Live Timing link for ${ev.title}`,
        subtitle: `${ev.date} · Paste AthleticLIVE, MileSplit Live, or Finished Results so athletes & parents can follow heats live.`,
      });
      break;
    }
  }

  // 3. Post-meet official FAT results sync nudge (today through 10 days past)
  for (const ev of [...meetEvents].sort((a, b) => b.date.localeCompare(a.date))) {
    const daysSince = diffDaysIso(ev.date, todayIso);
    if (daysSince < 0 || daysSince > 10) continue;
    if (ev.officialResultsSyncedAt) continue;

    let fatCount = 0;
    let handCount = 0;
    for (const m of activeTeam.memberships || []) {
      for (const act of m.coachRecordedActivities || []) {
        const actDate = (act.startDateLocal || '').slice(0, 10);
        if (!actDate || Math.abs(diffDaysIso(ev.date, actDate)) > 1) continue;
        if (act.officialRaceData?.timingMethod === 'FAT') {
          fatCount += 1;
        } else if (
          act.officialRaceData?.timingMethod === 'HAND' ||
          act.sourceBadges?.includes('MeetReady Stopwatch')
        ) {
          handCount += 1;
        }
      }
    }

    if (fatCount > 0 && handCount === 0) continue;
    const id = `sync-results-${ev.eventId}`;
    if (dismissed.has(id)) continue;

    nudges.push({
      id,
      kind: 'SYNC_OFFICIAL_RESULTS',
      eventId: ev.eventId,
      meetTitle: ev.title,
      meetDate: ev.date,
      resultsUrl: ev.officialResultsUrl || ev.liveResultsUrl,
      externalTeamUrl: canonicalTeamUrl,
      unreconciledHandSplitCount: handCount,
      title: `Sync official results for ${ev.title} (${ev.date})`,
      subtitle:
        handCount > 0
          ? `Ready to reconcile ${handCount} hand-timed stopwatch split${handCount === 1 ? '' : 's'} against official FAT marks.`
          : 'Import official Athletic.net / TFRRS times to update athlete PRs and meet records.',
    });
    break;
  }

  return nudges;
}
