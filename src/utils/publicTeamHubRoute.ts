import type {
  PublicTeamHubPayload,
  PublicTeamHubUnofficialSplitItem,
  TeamSummaryWithRole,
} from '../types';
import {
  buildPublicFieldLeaderboardFromLogs,
  formatPublicSafeSportDisplayName,
} from '../physiology/fieldEventsEngine';
import { getLocalDateIso } from '../physiology/stravaLoadCalibration';
import { isHandTimedRaceData } from './raceTimingBadge';

export {
  extractPublicTeamSlug,
  openPublicTeamHubRoute,
  exitPublicTeamHubRoute,
  usePublicTeamHubRoute,
} from './publicTeamHubNav';

/**
 * Projects an in-memory TeamSummaryWithRole into a zero-PII Clean-Room PublicTeamHubPayload
 * for offline/demo previews where the team hasn't been committed to remote Postgres yet.
 */
export function buildCleanRoomPublicHubFromTeamSummary(
  team: TeamSummaryWithRole
): PublicTeamHubPayload {
  const todayIso = getLocalDateIso();
  const meets = (team.broadcastWorkouts || [])
    .filter((bw) => bw.isOfficialMeet || /meet|invitational|finals|dual|champ|xc/i.test(bw.name))
    .map((bw) => {
      const safeLive =
        bw.liveResultsUrl && /^https:\/\//i.test(bw.liveResultsUrl.trim())
          ? bw.liveResultsUrl.trim()
          : undefined;
      const safeAlbums = (bw.curatedAlbumLinks || []).filter(
        (a) => a.visibility === 'PUBLIC_HUB' && /^https:\/\//i.test(a.url.trim())
      );
      return {
        id: bw.broadcastId,
        date: bw.date,
        name: bw.name,
        eventType: 'MEET' as const,
        ...(bw.scheduledTime ? { scheduledTime: bw.scheduledTime } : {}),
        ...(bw.locationName ? { locationName: bw.locationName } : {}),
        ...(bw.locationCategory ? { locationCategory: bw.locationCategory } : {}),
        ...(bw.description ? { description: bw.description } : {}),
        ...(bw.externalSource ? { externalSource: bw.externalSource } : {}),
        ...(safeLive ? { liveResultsUrl: safeLive } : {}),
        ...(bw.liveResultsLabel ? { liveResultsLabel: bw.liveResultsLabel } : {}),
        ...(safeAlbums.length > 0 ? { curatedAlbumLinks: safeAlbums } : {}),
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date));

  const { fieldPrsByMembershipId, fieldLeaderboard } =
    buildPublicFieldLeaderboardFromLogs({
      orgType: team.brand.orgType,
      memberships: team.memberships || [],
      fieldLogs: team.fieldMarkLogs || [],
    });

  const publishUnofficialSplits = Boolean(team.brand.externalSync?.publishUnofficialSplits);
  const unofficialStopwatchSplits: PublicTeamHubUnofficialSplitItem[] = [];

  let officialResultCount = 0;
  const rosterLeaderboard = (team.memberships || [])
    .filter((m) => m.status !== 'REVOKED' && m.role === 'ATHLETE')
    .map((m) => {
      const displayName = formatPublicSafeSportDisplayName({
        invitedName: m.invitedName,
        externalSource: m.externalSource,
        isMinorU18: m.isMinorU18,
        parentConsentStatus: m.parentConsentStatus,
        orgType: team.brand.orgType,
      });
      const recorded = m.coachRecordedActivities || [];
      const officialResults = recorded
        .filter((a) => Boolean(a.officialRaceData) && !isHandTimedRaceData(a.officialRaceData, a))
        .map((a) => {
          const r = a.officialRaceData!;
          return {
            date: a.startDateLocal.slice(0, 10),
            meetName: r.meetName,
            eventLabel: r.eventLabel,
            eventDistanceMeters: r.eventDistanceMeters,
            displayFatTime: r.displayFatTime,
            fatTimeSecs: r.fatTimeSecs,
            ...(r.placeFinish ? { placeFinish: r.placeFinish } : {}),
            vdotScore: r.vdotScore,
            platform: r.platform,
            trackType: r.trackType,
            ...(r.sourceUrl ? { sourceUrl: r.sourceUrl } : {}),
          };
        })
        .sort((a, b) => b.date.localeCompare(a.date));

      if (publishUnofficialSplits) {
        for (const a of recorded) {
          if (!a.officialRaceData || !isHandTimedRaceData(a.officialRaceData, a)) continue;
          const r = a.officialRaceData;
          unofficialStopwatchSplits.push({
            id: a.id,
            date: a.startDateLocal.slice(0, 10),
            meetName: r.meetName,
            eventLabel: r.eventLabel,
            athleteDisplayName: displayName,
            displayTime: r.displayFatTime,
            lapSplitsSecs: Array.isArray(r.lapSplitsSecs) ? r.lapSplitsSecs : [],
            ...(r.lapSplitDistanceMeters
              ? { lapSplitDistanceMeters: r.lapSplitDistanceMeters }
              : {}),
            timingLabel: 'Hand-Timed',
            ...(r.capturedByName ? { capturedByName: r.capturedByName } : {}),
          });
        }
      }

      officialResultCount += officialResults.length;
      const memberFieldPrs = fieldPrsByMembershipId.get(m.membershipId);
      return {
        membershipId: m.membershipId,
        name: displayName,
        squadGroup: m.squadGroup,
        ...(m.eventGroup ? { eventGroup: m.eventGroup } : {}),
        ...(m.graduationYear ? { graduationYear: m.graduationYear } : {}),
        ...(m.genderDivision ? { genderDivision: m.genderDivision } : {}),
        ...(m.seedMarkOrFtp ? { seedMarkOrFtp: m.seedMarkOrFtp } : {}),
        ...(m.externalSource ? { externalSource: m.externalSource } : {}),
        ...(m.externalAthleteId ? { externalAthleteId: m.externalAthleteId } : {}),
        ...(m.externalProfileUrl ? { externalProfileUrl: m.externalProfileUrl } : {}),
        officialResults,
        ...(memberFieldPrs && memberFieldPrs.length > 0 ? { fieldPrs: memberFieldPrs } : {}),
      };
    });

  return {
    found: true,
    brand: {
      teamId: team.brand.teamId,
      slug: team.brand.slug,
      joinCode: team.brand.joinCode,
      name: team.brand.name,
      shortName: team.brand.shortName,
      ...(team.brand.mascotOrMotto ? { mascotOrMotto: team.brand.mascotOrMotto } : {}),
      orgType: team.brand.orgType,
      primarySport: team.brand.primarySport,
      ...(team.brand.logoUrl ? { logoUrl: team.brand.logoUrl } : {}),
      ...(team.brand.logoDataUrl ? { logoDataUrl: team.brand.logoDataUrl } : {}),
      primaryHex: team.brand.primaryHex,
      secondaryHex: team.brand.secondaryHex,
      defaultSafeSportShield: team.brand.defaultSafeSportShield,
      coachDisplayName: team.brand.coachDisplayName,
      ...(team.brand.timezone ? { timezone: team.brand.timezone } : {}),
      ...(team.brand.externalSync ? { externalSync: team.brand.externalSync } : {}),
    },
    upcomingMeets: meets.filter((m) => m.date >= todayIso),
    recentSchedule: meets.filter((m) => m.date < todayIso).reverse(),
    rosterLeaderboard,
    fieldLeaderboard,
    ...(publishUnofficialSplits && unofficialStopwatchSplits.length > 0
      ? {
          unofficialStopwatchSplits: unofficialStopwatchSplits
            .sort((a, b) => b.date.localeCompare(a.date))
            .slice(0, 25),
        }
      : {}),
    stats: {
      athleteCount: rosterLeaderboard.length,
      meetCount: meets.length,
      officialResultCount,
      fieldPrCount: fieldLeaderboard.length,
    },
  };
}
