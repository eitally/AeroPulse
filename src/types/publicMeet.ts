/**
 * Universal Public Meet Companion (`/meet/:slug`) & Zero-Login Volunteer Field Pass (`/field-pass/:code`)
 * strict FERPA-safe directory allowlist types.
 *
 * SECURITY INVARIANT:
 * - Zero DOB/age, email, phone, address, guardian/ICE contacts, RSVPs, bus departure/return times,
 *   injury/RTP status, clinical notes, Strava telemetry, or internal joinCode/membershipId fields.
 * - Explicit timing provenance (`OFFICIAL_FAT` vs `COACH_HAND_TIMED` vs `FAN_UNOFFICIAL`).
 */

import type { MeetGenderDivision } from './timing.ts';

export type PublicMeetTimingProvenance = 'OFFICIAL_FAT' | 'COACH_HAND_TIMED' | 'FAN_UNOFFICIAL';

export type PublicMeetScoringFormat =
  | 'NFHS_DUAL_5_3_1'
  | 'INVITATIONAL_8_PLACE'
  | 'INVITATIONAL_6_PLACE';

export interface PublicMeetWeatherStatus {
  tempF?: number;
  dewPointF?: number;
  windMps?: number;
  thermalSum?: number;
  thermalAdvisory?: 'NORMAL' | 'CAUTION' | 'HEAT_ABORT';
  lightningActive?: boolean;
  /** ISO timestamp when 30:00 NFHS lightning hold expires */
  lightningHoldUntilIso?: string;
  updatedAt: string;
}

export interface PublicMeetVisitingLogistics {
  visitingBusDropOff?: string;
  spectatorParking?: string;
  gateFeeNote?: string;
  coachesMeetingNote?: string;
  tentMapNote?: string;
}

export interface PublicMeetCapturedSplit {
  participantId: string;
  eventCode: string;
  heatOrFlightNumber: number;
  lapSplitsSecs: number[];
  totalSecs: number;
  displayTotal: string;
  capturedByLabel: string;
  timingProvenance: 'COACH_HAND_TIMED';
  capturedAt: string;
}

export interface PublicMeetTeamScoreRow {
  schoolName: string;
  officialPoints: number;
  virtualProjectedPoints: number;
  scoredEventsCount: number;
  firstPlaces: number;
  remainingEventsCount: number;
  maxPossibleRemainingPoints: number;
  clinched?: boolean;
}

export interface PublicMeetScoreboardSummary {
  format: PublicMeetScoringFormat;
  scoredEventsCount: number;
  totalEventsCount: number;
  remainingEventsCount: number;
  teams: PublicMeetTeamScoreRow[];
  clinchHeadline?: string;
}

export interface PublicMeetParticipantEntry {
  /** Opaque per-meet entry id (never a team membershipId or userSid) */
  id: string;
  eventCode: string;
  eventLabel: string;
  division: string;
  genderDivision?: MeetGenderDivision;
  heat?: number;
  flight?: number;
  laneOrHip?: string;
  order?: number;
  bibNumber?: string;
  /** SafeSport/FERPA-safe display name (or "School · Bib #104" when directoryInfoOptOut) */
  athleteName: string;
  schoolName: string;
  seedMark?: string;
  officialResult?: string;
  officialTimeSecs?: number;
  officialMarkMeters?: number;
  place?: string;
  placeNumeric?: number;
  wind?: string;
  reactionTime?: string;
  eventStartTime?: string;
  checkInCallTime?: string;
  isRelay?: boolean;
  relayTeamCode?: string;
  timingProvenance?: PublicMeetTimingProvenance;
  coachSplits?: PublicMeetCapturedSplit[];
}

export interface PublicMeetHeatGroup {
  heatKey: string;
  eventCode: string;
  eventLabel: string;
  division: string;
  genderDivision?: MeetGenderDivision;
  isField: boolean;
  heatOrFlightNumber: number;
  roundNumber?: number;
  windMps?: number;
  eventStartTime?: string;
  checkInCallTime?: string;
  isScoredOfficial?: boolean;
  participants: PublicMeetParticipantEntry[];
}

export interface FieldOfficialAttemptRecord {
  attemptNumber: number;
  markMeters?: number;
  displayMark?: string;
  windMps?: number;
  isFoul?: boolean;
  isPass?: boolean;
  barHeightMeters?: number;
  outcome?: 'CLEAR' | 'MISS' | 'PASS';
}

export interface FieldOfficialAthleteMarks {
  participantId: string;
  athleteName: string;
  schoolName: string;
  bibNumber?: string;
  order: number;
  seedMark?: string;
  attempts: FieldOfficialAttemptRecord[];
  bestMarkMeters?: number;
  bestDisplayMark?: string;
  bestWindMps?: number;
  place?: number;
  eliminated?: boolean;
  checkedOutForTrack?: boolean;
  checkedOutAtIso?: string;
}

export interface PublicFieldOfficialPassSummary {
  passCode: string;
  eventCode: string;
  eventLabel: string;
  division: string;
  flightNumber: number;
  isVertical: boolean;
  requirePin: boolean;
  athleteCount: number;
  markedCount: number;
  updatedAt: string;
}

export interface PublicFieldOfficialPassPayload {
  passCode: string;
  meetSlug: string;
  meetTitle: string;
  meetDate: string;
  eventCode: string;
  eventLabel: string;
  division: string;
  flightNumber: number;
  isVertical: boolean;
  requirePin: boolean;
  barProgressionMeters?: number[];
  athletes: FieldOfficialAthleteMarks[];
  updatedAt: string;
}

export interface PublicMeetProgramPayload {
  slug: string;
  meetTitle: string;
  meetDate: string; // YYYY-MM-DD
  venueName?: string;
  venueAddress?: string;
  liveResultsUrl?: string;
  timingCompanyName?: string;
  hostTeamName?: string;
  visitingLogisticsNote?: string;
  visitingLogistics?: PublicMeetVisitingLogistics;
  weatherStatus?: PublicMeetWeatherStatus;
  scoringFormat?: PublicMeetScoringFormat;
  scoreboard?: PublicMeetScoreboardSummary;
  activeFieldPasses?: PublicFieldOfficialPassSummary[];
  meetDelayMinutes: number;
  nowOnTrackLabel?: string;
  firstCallLabel?: string;
  schools: string[];
  heats: PublicMeetHeatGroup[];
  participantCount: number;
  sourceKind: 'HOST_PUBLISHED' | 'PASTE_IMPORT' | 'SAMPLE_DEMO';
  timingProvenanceNotice: string;
  updatedAt: string;
}

export interface FanStopwatchHeatPreset {
  meetSlug?: string;
  meetTitle: string;
  eventCode: string;
  eventLabel: string;
  heatLabel: string;
  schoolFilter?: string;
  runners: Array<{
    name: string;
    schoolName?: string;
    laneOrHip?: string;
    bibNumber?: string;
    seedMark?: string;
  }>;
}
