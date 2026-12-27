import {
  ALL_MEET_DAY_EVENTS,
  applyDelayToMeetTimeString,
  formatOfficialLaneOrHip,
  groupEntriesIntoRelaySquads,
  inferDivisionFromSquadGroup,
  isRelayEventCode,
  parseMeetTimeToSortMinutes,
  seedFieldFlights,
  seedTrackHeats,
  type MeetEntryRecord,
  type MeetGenderDivision,
} from '../physiology/meetDayOpsEngine';
import type {
  CoachEventGroup,
  ConnectedAthleteRecord,
  CuratedMeetAlbumLink,
  MeetAreaSignOffRecord,
  MeetDayPacketRecord,
  MeetSeedingAuthority,
  TeamBusMode,
  TeamEventRecord,
  TeamEventVisibilityScope,
  TeamSummaryWithRole,
} from '../types';

export const MEET_READINESS_AREAS: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'SPRINTS', label: 'Sprints' },
  { id: 'HURDLES', label: 'Hurdles' },
  { id: 'DISTANCE', label: 'Distance' },
  { id: 'JUMPS', label: 'Jumps' },
  { id: 'POLE_VAULT', label: 'Vault' },
  { id: 'THROWS', label: 'Throws' },
  { id: 'RELAYS', label: 'Relays' },
];

export function classifyEventCodeToArea(eventCode: string): CoachEventGroup | 'RELAYS' {
  const c = eventCode.trim().toUpperCase();
  if (c.startsWith('4X') || c === 'DMR' || c === 'SMR') return 'RELAYS';
  if (c.includes('H') && /^\d+MH$/i.test(c)) return 'HURDLES';
  if (['60M', '100M', '200M', '400M'].includes(c)) return 'SPRINTS';
  if (['800M', '1500M', '1600M', 'MILE', '3000M', '3200M', '2000MSC', '3000MSC', '5000M'].includes(c)) {
    return 'DISTANCE';
  }
  if (['PV', 'POLE VAULT'].includes(c)) return 'POLE_VAULT';
  if (['LJ', 'TJ', 'HJ', 'LONG JUMP', 'TRIPLE JUMP', 'HIGH JUMP'].includes(c)) return 'JUMPS';
  if (['SP', 'DISCUS', 'JAVELIN', 'HAMMER', 'WT'].includes(c)) return 'THROWS';
  return 'DISTANCE';
}

export function eventMatchesCoachGroups(
  eventCode: string,
  allowedGroups?: CoachEventGroup[] | null
): boolean {
  if (!allowedGroups || allowedGroups.length === 0) return true;
  const area = classifyEventCodeToArea(eventCode);
  if (area === 'RELAYS') {
    return allowedGroups.some((g) => g === 'SPRINTS' || g === 'MID_DISTANCE' || g === 'DISTANCE');
  }
  if (area === 'DISTANCE') {
    return allowedGroups.includes('DISTANCE') || allowedGroups.includes('MID_DISTANCE');
  }
  return allowedGroups.includes(area);
}

export interface ScheduledMeetItem {
  id: string;
  eventId?: string;
  packetId?: string;
  title: string;
  date: string; // YYYY-MM-DD
  startTime?: string;
  endTime?: string;
  locationName?: string;
  locationAddress?: string;
  busMode?: TeamBusMode;
  busDepartureTime?: string;
  busReturnTime?: string;
  meetHostingMode?: 'AWAY' | 'HOME';
  meetSportMode?: 'TRACK_FIELD' | 'CROSS_COUNTRY';
  courseDistanceLabel?: string;
  coachAreaSignOffs?: Record<string, MeetAreaSignOffRecord>;
  headCoachOverride?: boolean;
  publishedAt?: string;
  publishedByName?: string;
  meetDelayMinutes: number;
  liveResultsUrl?: string;
  liveResultsLabel?: string;
  notes?: string;
  curatedAlbumLinks?: CuratedMeetAlbumLink[];
  visibilityScope: TeamEventVisibilityScope;
  event?: TeamEventRecord;
  packet?: MeetDayPacketRecord;
}

export interface MeetCalendarDayCell {
  iso: string;
  day: number;
  inMonth: boolean;
  isToday: boolean;
  meetCount: number;
}

export interface MeetDayQueueAthlete {
  entryId: string;
  membershipId?: string;
  name: string;
  schoolName?: string;
  laneOrHip?: string;
  seedMark?: string;
  division?: string;
  /** True when athlete has an active injury / medical hold and must be locked off interval taps */
  isInjured?: boolean;
  /** Short clinical / coaching hold reason shown inline on Stopwatch strip */
  injuryNote?: string;
  /** Expected rep time (seconds) for arrival wave & split delta ribbon */
  targetRepSecs?: number;
  /** Preserves all 4 relay leg athletes for per-leg split attribution on save */
  relayLegs?: Array<{ membershipId?: string; athleteName: string; legOrder: number }>;
}

export interface MeetDayQueueItem {
  id: string;
  kind: 'TRACK' | 'FIELD';
  eventCode: string;
  eventLabel: string;
  divisionLabel: string;
  heatOrFlightLabel: string;
  scheduledTimeLabel: string;
  hasDelayApplied: boolean;
  sortMinutes: number;
  catalogOrder: number;
  athletes: MeetDayQueueAthlete[];
}

function normalizeMeetMatchKey(title: string, date: string): string {
  return `${date.slice(0, 10)}::${title.trim().toLowerCase().replace(/\s+/g, ' ')}`;
}

/**
 * Merges real scheduled TeamEventRecord meets (`eventType === 'MEET'`) with saved
 * MeetDayPacketRecords into a single canonical, chronologically sorted season meet list.
 * Never invents a phantom meet for today's date.
 */
export function buildCanonicalSeasonMeets(
  teamEvents: TeamEventRecord[],
  savedPackets: MeetDayPacketRecord[]
): ScheduledMeetItem[] {
  const packetById = new Map<string, MeetDayPacketRecord>();
  const packetByDateTitle = new Map<string, MeetDayPacketRecord>();
  const consumedPacketIds = new Set<string>();

  for (const pkt of savedPackets) {
    packetById.set(pkt.packetId, pkt);
    if (pkt.meetDate && pkt.meetTitle) {
      packetByDateTitle.set(normalizeMeetMatchKey(pkt.meetTitle, pkt.meetDate), pkt);
    }
  }

  const meets: ScheduledMeetItem[] = [];

  for (const ev of teamEvents) {
    if (ev.eventType !== 'MEET') continue;
    const matchedPacket =
      (ev.packetId ? packetById.get(ev.packetId) : undefined) ||
      packetByDateTitle.get(normalizeMeetMatchKey(ev.title, ev.date));
    if (matchedPacket) {
      consumedPacketIds.add(matchedPacket.packetId);
    }
    meets.push({
      id: ev.eventId,
      eventId: ev.eventId,
      packetId: matchedPacket?.packetId || ev.packetId,
      title: ev.title,
      date: ev.date,
      startTime: ev.startTime,
      endTime: ev.endTime,
      locationName: ev.locationName,
      locationAddress: ev.locationAddress,
      busMode:
        ev.busMode ||
        (ev.busDepartureTime && ev.busReturnTime
          ? 'ROUND_TRIP'
          : ev.busDepartureTime
            ? 'TO_MEET_ONLY'
            : ev.busReturnTime
              ? 'RETURN_ONLY'
              : 'NONE'),
      busDepartureTime: ev.busDepartureTime,
      busReturnTime: ev.busReturnTime,
      meetHostingMode:
        ev.meetHostingMode ||
        (matchedPacket?.seedingAuthority === 'HOST_DUAL_MEET' ? 'HOME' : 'AWAY'),
      ...(ev.meetSportMode ? { meetSportMode: ev.meetSportMode } : {}),
      ...(ev.courseDistanceLabel ? { courseDistanceLabel: ev.courseDistanceLabel } : {}),
      coachAreaSignOffs: ev.coachAreaSignOffs || {},
      ...(ev.headCoachOverride ? { headCoachOverride: true } : {}),
      ...(ev.publishedAt ? { publishedAt: ev.publishedAt } : {}),
      ...(ev.publishedByName ? { publishedByName: ev.publishedByName } : {}),
      meetDelayMinutes:
        typeof ev.meetDelayMinutes === 'number'
          ? ev.meetDelayMinutes
          : matchedPacket?.meetDelayMinutes || 0,
      liveResultsUrl: ev.liveResultsUrl || matchedPacket?.athleticLiveUrl || undefined,
      liveResultsLabel: ev.liveResultsLabel,
      notes: ev.notes,
      curatedAlbumLinks: ev.curatedAlbumLinks,
      visibilityScope: ev.visibilityScope,
      event: ev,
      packet: matchedPacket,
    });
  }

  for (const pkt of savedPackets) {
    if (consumedPacketIds.has(pkt.packetId)) continue;
    if (!pkt.meetDate) continue;
    meets.push({
      id: `pkt_${pkt.packetId}`,
      packetId: pkt.packetId,
      title: pkt.meetTitle || 'Scheduled Meet',
      date: pkt.meetDate,
      meetDelayMinutes: pkt.meetDelayMinutes || 0,
      liveResultsUrl: pkt.athleticLiveUrl || pkt.liveResultsUrl || undefined,
      visibilityScope: 'PUBLIC_HUB',
      packet: pkt,
    });
  }

  meets.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
  return meets;
}

/**
 * Anchors the UI to a real scheduled meet: today's meet if one exists,
 * otherwise the next upcoming meet, otherwise the most recent past meet, or null.
 */
export function pickDefaultScheduledMeet(
  meets: ScheduledMeetItem[],
  todayIso: string
): ScheduledMeetItem | null {
  if (meets.length === 0) return null;
  const todayMeet = meets.find((m) => m.date === todayIso);
  if (todayMeet) return todayMeet;
  const upcoming = meets.find((m) => m.date > todayIso);
  if (upcoming) return upcoming;
  return meets[meets.length - 1] || null;
}

export function formatMeetShortDate(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const parsed = new Date(`${isoDate}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

export function formatMeetMonthLabel(year: number, monthIndex: number): string {
  const d = new Date(Date.UTC(year, monthIndex, 1, 12, 0, 0));
  return d.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/**
 * Builds a 35- or 42-cell month grid for the Meet-Only Calendar in the Blend 1 left rail.
 */
export function buildMeetMonthGrid(
  year: number,
  monthIndex: number,
  meetCountByDate: Map<string, number>,
  todayIso: string
): MeetCalendarDayCell[] {
  const firstOfMonth = new Date(Date.UTC(year, monthIndex, 1, 12, 0, 0));
  const startDow = firstOfMonth.getUTCDay(); // 0=Sun..6=Sat
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0, 12, 0, 0)).getUTCDate();
  const totalCells = startDow + daysInMonth > 35 ? 42 : 35;

  const cells: MeetCalendarDayCell[] = [];
  for (let i = 0; i < totalCells; i += 1) {
    const d = new Date(Date.UTC(year, monthIndex, 1 - startDow + i, 12, 0, 0));
    const iso = d.toISOString().slice(0, 10);
    cells.push({
      iso,
      day: d.getUTCDate(),
      inMonth: d.getUTCMonth() === monthIndex,
      isToday: iso === todayIso,
      meetCount: meetCountByDate.get(iso) || 0,
    });
  }
  return cells;
}

function resolveDivisionLabel(entry: MeetEntryRecord, partitionByDivision: boolean): string {
  if (!partitionByDivision) return 'Open';
  const gLabel =
    entry.genderDivision === 'F'
      ? 'Girls'
      : entry.genderDivision === 'M'
        ? 'Boys'
        : entry.genderDivision === 'NONBINARY'
          ? 'Non-Binary'
          : '';
  return [gLabel, entry.division || 'Varsity'].filter(Boolean).join(' ') || 'Open';
}

/**
 * Builds Blend 1's Order of Events heat & flight queue — including every entered athlete's name,
 * lane/hip, and seed mark — so Meet Day shows upcoming events + athlete names on the left
 * and feeds them straight into Blend 2's Live Timer or Field Marks sheet on the right.
 */
export function buildMeetDayOrderOfEvents(params: {
  entries: MeetEntryRecord[];
  partitionByDivision: boolean;
  meetDelayMinutes: number;
  seedingAuthority: MeetSeedingAuthority;
}): MeetDayQueueItem[] {
  const { entries, partitionByDivision, meetDelayMinutes, seedingAuthority } = params;
  const safeDelay = Math.max(0, Math.round(meetDelayMinutes || 0));
  const specByCode = new Map(ALL_MEET_DAY_EVENTS.map((spec, idx) => [spec.code, { spec, idx }]));
  const activeEntries = entries.filter((e) => !e.scratched);
  if (activeEntries.length === 0) return [];

  // Group active entries by eventCode + divisionLabel
  const groupMap = new Map<
    string,
    { eventCode: string; divisionLabel: string; entries: MeetEntryRecord[] }
  >();

  for (const entry of activeEntries) {
    const divisionLabel = resolveDivisionLabel(entry, partitionByDivision);
    const gKey = `${entry.eventCode}::${divisionLabel}`;
    const existing = groupMap.get(gKey);
    if (existing) {
      existing.entries.push(entry);
    } else {
      groupMap.set(gKey, { eventCode: entry.eventCode, divisionLabel, entries: [entry] });
    }
  }

  const items: MeetDayQueueItem[] = [];

  for (const [groupKey, group] of groupMap.entries()) {
    const specEntry = specByCode.get(group.eventCode);
    const isField = specEntry?.spec.category === 'FIELD';
    const eventLabel = specEntry?.spec.label || group.eventCode;
    const catalogOrder = specEntry?.idx ?? 999;

    const resolveTimeMeta = (subset: MeetEntryRecord[]) => {
      let bestSort = 9999;
      let chosenRaw = '';
      for (const e of subset) {
        const raw = e.eventStartTime || e.checkInCallTime || '';
        const mins = parseMeetTimeToSortMinutes(raw);
        if (mins !== null && mins + safeDelay < bestSort) {
          bestSort = mins + safeDelay;
          chosenRaw = raw;
        } else if (!chosenRaw && raw) {
          chosenRaw = raw;
        }
      }
      const delayed = chosenRaw ? applyDelayToMeetTimeString(chosenRaw, safeDelay) : '';
      return {
        scheduledTimeLabel: delayed || 'TBD',
        hasDelayApplied: safeDelay > 0 && Boolean(chosenRaw),
        sortMinutes: bestSort,
      };
    };

    if (isField) {
      if (seedingAuthority === 'HOST_DUAL_MEET') {
        const flatFlights = seedFieldFlights(group.entries, group.eventCode);
        const byFlightNum = new Map<number, typeof flatFlights>();
        for (const row of flatFlights) {
          const list = byFlightNum.get(row.flightNumber) || [];
          list.push(row);
          byFlightNum.set(row.flightNumber, list);
        }
        for (const [flightNum, rows] of byFlightNum.entries()) {
          const timeMeta = resolveTimeMeta(group.entries);
          items.push({
            id: `${groupKey}::flight-${flightNum}`,
            kind: 'FIELD',
            eventCode: group.eventCode,
            eventLabel,
            divisionLabel: group.divisionLabel,
            heatOrFlightLabel: `Flight ${flightNum}`,
            ...timeMeta,
            catalogOrder,
            athletes: rows.map((a, idx) => ({
              entryId: `${groupKey}-${a.athleteId}-${idx}`,
              membershipId: a.athleteId,
              name: a.athleteName,
              laneOrHip: `#${a.orderIndex}`,
              seedMark: a.seedMark,
              division: a.division,
            })),
          });
        }
      } else {
        // Group by official flight number if imported, else single flight
        const byFlight = new Map<string, MeetEntryRecord[]>();
        for (const e of group.entries) {
          const fKey = e.officialFlight ? `Flight ${e.officialFlight}` : 'Flight 1';
          const list = byFlight.get(fKey) || [];
          list.push(e);
          byFlight.set(fKey, list);
        }
        for (const [flightLabel, flEntries] of byFlight.entries()) {
          const timeMeta = resolveTimeMeta(flEntries);
          items.push({
            id: `${groupKey}::${flightLabel}`,
            kind: 'FIELD',
            eventCode: group.eventCode,
            eventLabel,
            divisionLabel: group.divisionLabel,
            heatOrFlightLabel: flightLabel,
            ...timeMeta,
            catalogOrder,
            athletes: flEntries.map((e, idx) => ({
              entryId: e.id,
              membershipId: e.athleteId,
              name: e.athleteName,
              laneOrHip: e.officialLaneOrHip || `#${idx + 1}`,
              seedMark: e.seedMark,
              division: e.division,
            })),
          });
        }
      }
      continue;
    }

    // Track event (individual or relay)
    if (isRelayEventCode(group.eventCode)) {
      const squads = groupEntriesIntoRelaySquads(group.entries);
      const timeMeta = resolveTimeMeta(group.entries);
      items.push({
        id: `${groupKey}::relay`,
        kind: 'TRACK',
        eventCode: group.eventCode,
        eventLabel,
        divisionLabel: group.divisionLabel,
        heatOrFlightLabel: squads.length > 1 ? `${squads.length} Relay Squads` : 'Relay Heat 1',
        ...timeMeta,
        catalogOrder,
        athletes: squads.map((sq, idx) => ({
          entryId: sq.representativeEntry.id,
          membershipId: sq.representativeEntry.athleteId,
          name: `${sq.eventCode} Team ${sq.relayTeamCode} (${sq.activeLegs
            .map((l) => l.athleteName.split(' ')[0])
            .join('/')})`,
          laneOrHip: sq.officialLaneOrHip
            ? formatOfficialLaneOrHip(group.eventCode, sq.officialLaneOrHip)
            : `Ln ${idx + 1}`,
          seedMark: sq.seedMark,
          division: sq.division,
          relayLegs: sq.activeLegs.map((leg, legIdx) => ({
            membershipId: leg.athleteId,
            athleteName: leg.athleteName,
            legOrder: leg.relayLegOrder || legIdx + 1,
          })),
        })),
      });
      continue;
    }

    if (seedingAuthority === 'HOST_DUAL_MEET') {
      const flatHeats = seedTrackHeats(group.entries, group.eventCode, 8, false);
      const byHeatNum = new Map<number, typeof flatHeats>();
      for (const row of flatHeats) {
        const list = byHeatNum.get(row.heatNumber) || [];
        list.push(row);
        byHeatNum.set(row.heatNumber, list);
      }
      for (const [heatNum, rows] of byHeatNum.entries()) {
        const timeMeta = resolveTimeMeta(group.entries);
        items.push({
          id: `${groupKey}::heat-${heatNum}`,
          kind: 'TRACK',
          eventCode: group.eventCode,
          eventLabel,
          divisionLabel: group.divisionLabel,
          heatOrFlightLabel: `Heat ${heatNum}`,
          ...timeMeta,
          catalogOrder,
          athletes: rows.map((l, idx) => ({
            entryId: `${groupKey}-${l.athleteId}-${idx}`,
            membershipId: l.athleteId,
            name: l.athleteName,
            laneOrHip: l.officialLaneOrHip
              ? formatOfficialLaneOrHip(group.eventCode, l.officialLaneOrHip)
              : l.positionLabel || `Ln ${l.lane}`,
            seedMark: l.seedMark,
            division: l.division,
          })),
        });
      }
    } else {
      // Group by official heat if imported, else Heat 1
      const byHeat = new Map<string, MeetEntryRecord[]>();
      for (const e of group.entries) {
        if (e.isAlternate) continue;
        const hKey = e.officialHeat ? `Heat ${e.officialHeat}` : 'Heat 1';
        const list = byHeat.get(hKey) || [];
        list.push(e);
        byHeat.set(hKey, list);
      }
      for (const [heatLabel, hEntries] of byHeat.entries()) {
        const timeMeta = resolveTimeMeta(hEntries);
        items.push({
          id: `${groupKey}::${heatLabel}`,
          kind: 'TRACK',
          eventCode: group.eventCode,
          eventLabel,
          divisionLabel: group.divisionLabel,
          heatOrFlightLabel: heatLabel,
          ...timeMeta,
          catalogOrder,
          athletes: hEntries.map((e, idx) => ({
            entryId: e.id,
            membershipId: e.athleteId,
            name: e.athleteName,
            laneOrHip: e.officialLaneOrHip
              ? formatOfficialLaneOrHip(group.eventCode, e.officialLaneOrHip)
              : `Pos ${idx + 1}`,
            seedMark: e.seedMark,
            division: e.division,
          })),
        });
      }
    }
  }

  items.sort(
    (a, b) =>
      a.sortMinutes - b.sortMinutes ||
      a.catalogOrder - b.catalogOrder ||
      a.divisionLabel.localeCompare(b.divisionLabel) ||
      a.heatOrFlightLabel.localeCompare(b.heatOrFlightLabel)
  );
  return items;
}

function resolveMeetEntryGender(
  explicit?: 'M' | 'F' | 'NONBINARY',
  competitionGender?: 'MEN' | 'WOMEN',
  squadGroup?: string
): MeetGenderDivision | undefined {
  if (explicit === 'M' || explicit === 'F' || explicit === 'NONBINARY') return explicit;
  if (competitionGender === 'MEN') return 'M';
  if (competitionGender === 'WOMEN') return 'F';
  if (squadGroup) {
    if (/\b(?:boys?|men'?s?)\b/i.test(squadGroup)) return 'M';
    if (/\b(?:girls?|women'?s?)\b/i.test(squadGroup)) return 'F';
  }
  return undefined;
}

export function buildDemoInitialMeetEntries(
  activeTeam: TeamSummaryWithRole | null,
  connectedAthletes: ConnectedAthleteRecord[]
): MeetEntryRecord[] {
  const teamId = activeTeam?.brand.teamId;
  if (activeTeam && !(teamId?.startsWith('demo_team_') || teamId?.startsWith('demo-team-'))) {
    return [];
  }

  const eligibleMembers = (activeTeam?.memberships || []).filter(
    (m) => m.role === 'ATHLETE' && m.status !== 'REVOKED' && m.status !== 'ALUMNI'
  );

  const rosterSource =
    eligibleMembers.length > 0
      ? eligibleMembers.map((m) => ({
          id: m.membershipId,
          name: m.invitedName,
          gender: resolveMeetEntryGender(m.genderDivision, undefined, m.squadGroup),
          division: inferDivisionFromSquadGroup(m.squadGroup),
          gradYear: m.graduationYear,
          eventGroup: m.eventGroup,
        }))
      : connectedAthletes.map((a) => ({
          id: a.id,
          name: a.name,
          gender: resolveMeetEntryGender(
            a.genderDivision,
            a.athleteProfile?.competitionGender,
            a.location
          ),
          division: inferDivisionFromSquadGroup(
            a.athleteProfile?.academicDivision === 'HS_VARSITY' ? 'Varsity' : a.location
          ),
          gradYear: undefined,
          eventGroup: a.eventGroup,
        }));

  const seeded: MeetEntryRecord[] = [];
  rosterSource.slice(0, 10).forEach((ath, idx) => {
    const group = ath.eventGroup || 'DISTANCE';
    const hurdlesCode = ath.gender === 'F' ? '100mH' : '110mH';
    const defaultEv =
      group === 'SPRINTS'
        ? idx % 2 === 0
          ? { code: '100m', mark: '11.24' }
          : { code: '400m', mark: '50.80' }
        : group === 'HURDLES'
          ? { code: hurdlesCode, mark: ath.gender === 'F' ? '15.10' : '14.85' }
          : group === 'JUMPS'
            ? { code: 'LJ', mark: "21' 2\"" }
            : group === 'POLE_VAULT'
              ? { code: 'PV', mark: "13' 6\"" }
              : group === 'THROWS'
                ? { code: 'SP', mark: "45' 4\"" }
                : idx % 2 === 0
                  ? { code: '1600m', mark: '4:28.50' }
                  : { code: '800m', mark: '1:59.20' };
    seeded.push({
      id: `init-${ath.id}-${defaultEv.code}`,
      athleteId: ath.id,
      athleteName: ath.name,
      ...(ath.gender ? { genderDivision: ath.gender } : {}),
      division: ath.division || 'Varsity',
      graduationYear: ath.gradYear,
      eventCode: defaultEv.code,
      seedMark: defaultEv.mark,
    });
  });

  return seeded;
}
