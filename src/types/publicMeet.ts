/**
 * Universal Public Meet Companion (`/meet/:slug`) strict FERPA-safe directory allowlist types.
 *
 * SECURITY INVARIANT:
 * - Zero DOB/age, email, phone, address, guardian/ICE contacts, RSVPs, bus departure/return times,
 *   injury/RTP status, clinical notes, Strava telemetry, or internal joinCode/membershipId fields.
 * - Explicit timing provenance (`OFFICIAL_FAT` vs `COACH_HAND_TIMED` vs `FAN_UNOFFICIAL`).
 */

import type { MeetGenderDivision } from './timing.ts';

export type PublicMeetTimingProvenance = 'OFFICIAL_FAT' | 'COACH_HAND_TIMED' | 'FAN_UNOFFICIAL';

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
  place?: string;
  wind?: string;
  eventStartTime?: string;
  checkInCallTime?: string;
  isRelay?: boolean;
  relayTeamCode?: string;
  timingProvenance?: PublicMeetTimingProvenance;
}

export interface PublicMeetHeatGroup {
  heatKey: string;
  eventCode: string;
  eventLabel: string;
  division: string;
  genderDivision?: MeetGenderDivision;
  isField: boolean;
  heatOrFlightNumber: number;
  eventStartTime?: string;
  checkInCallTime?: string;
  participants: PublicMeetParticipantEntry[];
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
