import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ClipboardText,
  Copy,
  Eye,
  Flag,
  Globe,
  KeyRound,
  Trash2,
  Upload,
  Zap,
} from '../icons/PhosphorIcons';
import { formatMeetShortDate, type ScheduledMeetItem } from '../../utils/meetDayScheduleHelpers';
import { buildMeetBusRollCallIceHtml } from '../../utils/emergencyIceBinderHelper';
import { resolveLiveTimingProvider } from '../../utils/liveTimingUrl';
import {
  buildFieldOfficialPassUrl,
  buildPublicMeetCompanionUrl,
  sanitizePublicMeetSlug,
} from '../../utils/publicMeetRoute';
import { getSavedIntervalsHeaders } from '../../utils/telemetryStorage';
import type { SaveTeamEventInput } from '../../utils/teamEventsApi';
import type {
  PublicFieldOfficialPassPayload,
  PublicFieldOfficialPassSummary,
  PublicMeetHeatGroup,
  PublicMeetVisitingLogistics,
  PublicMeetWeatherStatus,
  TeamBusMode,
  TeamEventRsvpRecord,
  TeamEventRsvpStatus,
  TeamEventTravelMode,
  TeamInjuryCaseRecord,
  TeamMembershipRecord,
} from '../../types';

const FIELD_EVENT_LABELS: Record<string, string> = {
  LJ: 'Long Jump',
  TJ: 'Triple Jump',
  HJ: 'High Jump',
  PV: 'Pole Vault',
  SP: 'Shot Put',
  WT: 'Weight Throw',
  DISCUS: 'Discus',
  JAVELIN: 'Javelin',
  HAMMER: 'Hammer',
};

const FALLBACK_FIELD_FLIGHTS: ReadonlyArray<{
  key: string;
  eventCode: string;
  eventLabel: string;
  division: string;
  flightNumber: number;
  isVertical: boolean;
}> = [
  { key: 'lj-open-varsity-f1', eventCode: 'LJ', eventLabel: 'Long Jump', division: 'Varsity', flightNumber: 1, isVertical: false },
  { key: 'tj-open-varsity-f1', eventCode: 'TJ', eventLabel: 'Triple Jump', division: 'Varsity', flightNumber: 1, isVertical: false },
  { key: 'hj-open-varsity-f1', eventCode: 'HJ', eventLabel: 'High Jump', division: 'Varsity', flightNumber: 1, isVertical: true },
  { key: 'pv-open-varsity-f1', eventCode: 'PV', eventLabel: 'Pole Vault', division: 'Varsity', flightNumber: 1, isVertical: true },
  { key: 'sp-open-varsity-f1', eventCode: 'SP', eventLabel: 'Shot Put', division: 'Varsity', flightNumber: 1, isVertical: false },
  { key: 'discus-open-varsity-f1', eventCode: 'DISCUS', eventLabel: 'Discus', division: 'Varsity', flightNumber: 1, isVertical: false },
];

async function copyTextToClipboard(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
  }
}

function maskTimerToken(token: string): string {
  const clean = token.trim();
  if (clean.length <= 10) return '••••••••';
  return `${clean.slice(0, 6)}••••••${clean.slice(-4)}`;
}

export interface CoachMeetLogisticsPanelProps {
  mode?: 'PLANNING' | 'MEET_DAY_HOST';
  isHomeMeet?: boolean;
  meet: ScheduledMeetItem;
  teamName?: string;
  todayIso: string;
  rsvps: TeamEventRsvpRecord[];
  memberships: TeamMembershipRecord[];
  injuryCases?: TeamInjuryCaseRecord[];
  photoOptOutAthleteNames: string[];
  isSaving?: boolean;
  registerFlushSave?: (fn: (() => Promise<boolean>) | null) => void;
  onSaveMeetEvent: (
    input: SaveTeamEventInput
  ) => Promise<{ photoReleaseOptOutNames?: string[] } | void>;
  onSubmitAthleteRsvp?: (params: {
    eventId: string;
    membershipId: string;
    status: TeamEventRsvpStatus;
    travelMode?: TeamEventTravelMode;
  }) => Promise<boolean>;
  onDeleteMeetEvent?: (eventId: string) => Promise<void>;
}

const BUS_MODE_OPTIONS: ReadonlyArray<{ id: TeamBusMode; label: string }> = [
  { id: 'NONE', label: 'No Bus' },
  { id: 'TO_MEET_ONLY', label: 'To Meet Only' },
  { id: 'ROUND_TRIP', label: 'Round-Trip' },
  { id: 'RETURN_ONLY', label: 'Return Only' },
];

export const CoachMeetLogisticsPanel: React.FC<CoachMeetLogisticsPanelProps> = ({
  mode = 'PLANNING',
  isHomeMeet,
  meet,
  teamName,
  rsvps,
  memberships,
  injuryCases = [],
  isSaving = false,
  registerFlushSave,
  onSaveMeetEvent,
  onSubmitAthleteRsvp,
  onDeleteMeetEvent,
}) => {
  const effectiveIsHomeMeet = isHomeMeet ?? meet.meetHostingMode === 'HOME';
  const [title, setTitle] = useState(meet.title);
  const [date, setDate] = useState(meet.date);
  const [startTime, setStartTime] = useState(meet.startTime || '');
  const [locationName, setLocationName] = useState(meet.locationName || '');
  const [busMode, setBusMode] = useState<TeamBusMode>(meet.busMode || 'NONE');
  const [busDepartureTime, setBusDepartureTime] = useState(meet.busDepartureTime || '');
  const [busReturnTime, setBusReturnTime] = useState(meet.busReturnTime || '');
  const [meetDelayMinutes, setMeetDelayMinutes] = useState(String(meet.meetDelayMinutes || 0));
  const [liveResultsUrl, setLiveResultsUrl] = useState(meet.liveResultsUrl || '');
  const [liveResultsLabel, setLiveResultsLabel] = useState(meet.liveResultsLabel || '');
  const [notes, setNotes] = useState(meet.notes || '');
  const [isDirty, setIsDirty] = useState(false);
  const [rsvpRosterExpanded, setRsvpRosterExpanded] = useState(false);
  const [publicPageExpanded, setPublicPageExpanded] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);

  // Public Meet Page host publish, weather, Lynx Bridge & Field Pass state
  const [timingCompanyName, setTimingCompanyName] = useState('');
  const [visitingBusDropOff, setVisitingBusDropOff] = useState('');
  const [spectatorParking, setSpectatorParking] = useState('');
  const [gateFeeNote, setGateFeeNote] = useState('');
  const [coachesMeetingNote, setCoachesMeetingNote] = useState('');
  const [nowOnTrackLabel, setNowOnTrackLabel] = useState('');
  const [firstCallLabel, setFirstCallLabel] = useState('');
  const [weatherTempF, setWeatherTempF] = useState('');
  const [weatherDewPointF, setWeatherDewPointF] = useState('');
  const [weatherWindMps, setWeatherWindMps] = useState('');
  const [lightningActive, setLightningActive] = useState(false);
  const [lightningHoldUntilIso, setLightningHoldUntilIso] = useState<string | null>(null);
  const [publishedMeetSlug, setPublishedMeetSlug] = useState<string | null>(null);
  const [publishedFieldHeats, setPublishedFieldHeats] = useState<PublicMeetHeatGroup[]>([]);
  const [timerPulseToken, setTimerPulseToken] = useState<string | null>(null);
  const [showTimerToken, setShowTimerToken] = useState(false);
  const [copiedToken, setCopiedToken] = useState(false);
  const [copiedBridgeCmd, setCopiedBridgeCmd] = useState(false);
  const [isUploadingLif, setIsUploadingLif] = useState(false);
  const [lifNotice, setLifNotice] = useState<string | null>(null);
  const [selectedFieldFlightKey, setSelectedFieldFlightKey] = useState<string>(
    FALLBACK_FIELD_FLIGHTS[0].key
  );
  const [fieldPassPin, setFieldPassPin] = useState('');
  const [isMintingFieldPass, setIsMintingFieldPass] = useState(false);
  const [mintedFieldPasses, setMintedFieldPasses] = useState<PublicFieldOfficialPassSummary[]>([]);
  const [copiedFieldPassCode, setCopiedFieldPassCode] = useState<string | null>(null);
  const [isUniversalDemoPreview, setIsUniversalDemoPreview] = useState(false);
  const [isPublishingUniversal, setIsPublishingUniversal] = useState(false);
  const [isUpdatingTicker, setIsUpdatingTicker] = useState(false);
  const [universalNotice, setUniversalNotice] = useState<string | null>(null);
  const [universalError, setUniversalError] = useState<string | null>(null);
  const [copiedUniversalLink, setCopiedUniversalLink] = useState(false);

  const fieldFlightOptions = useMemo(() => {
    if (publishedFieldHeats.length > 0) {
      return publishedFieldHeats.map((h) => ({
        key: h.heatKey,
        eventCode: h.eventCode,
        eventLabel: h.eventLabel,
        division: h.division,
        flightNumber: h.heatOrFlightNumber,
        isVertical: /^(?:hj|pv)$/i.test(h.eventCode),
      }));
    }
    const rawEntries = (meet.packet?.entries || []).filter((e) => !e.scratched);
    const seen = new Map<
      string,
      {
        key: string;
        eventCode: string;
        eventLabel: string;
        division: string;
        flightNumber: number;
        isVertical: boolean;
      }
    >();
    for (const entry of rawEntries) {
      const codeUpper = String(entry.eventCode || '').trim().toUpperCase();
      if (!FIELD_EVENT_LABELS[codeUpper]) continue;
      const division = (entry.division || 'Varsity').trim();
      const flightNumber = Math.max(1, Number(entry.officialFlight) || 1);
      const gPart = (entry.genderDivision || 'open').toLowerCase();
      const divPart = division.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      const key = `${codeUpper.toLowerCase()}-${gPart}-${divPart}-f${flightNumber}`;
      if (!seen.has(key)) {
        seen.set(key, {
          key,
          eventCode: codeUpper,
          eventLabel: FIELD_EVENT_LABELS[codeUpper],
          division,
          flightNumber,
          isVertical: codeUpper === 'HJ' || codeUpper === 'PV',
        });
      }
    }
    const list = Array.from(seen.values());
    return list.length > 0 ? list : [...FALLBACK_FIELD_FLIGHTS];
  }, [publishedFieldHeats, meet.packet?.entries]);

  useEffect(() => {
    setTitle(meet.title);
    setDate(meet.date);
    setStartTime(meet.startTime || '');
    setLocationName(meet.locationName || '');
    setBusMode(meet.busMode || 'NONE');
    setBusDepartureTime(meet.busDepartureTime || '');
    setBusReturnTime(meet.busReturnTime || '');
    setMeetDelayMinutes(String(meet.meetDelayMinutes || 0));
    setLiveResultsUrl(meet.liveResultsUrl || '');
    setLiveResultsLabel(meet.liveResultsLabel || '');
    setNotes(meet.notes || '');
    setIsDirty(false);
    setSavedNotice(null);
    setErrorText(null);
    setPublishedMeetSlug(null);
    setPublishedFieldHeats([]);
    setTimerPulseToken(null);
    setShowTimerToken(false);
    setLifNotice(null);
    setMintedFieldPasses([]);
    setFieldPassPin('');
    setLightningActive(false);
    setLightningHoldUntilIso(null);
    setIsUniversalDemoPreview(false);
    setUniversalNotice(null);
    setUniversalError(null);
    setCopiedUniversalLink(false);
  }, [meet]);

  useEffect(() => {
    if (
      fieldFlightOptions.length > 0 &&
      !fieldFlightOptions.some((opt) => opt.key === selectedFieldFlightKey)
    ) {
      setSelectedFieldFlightKey(fieldFlightOptions[0].key);
    }
  }, [fieldFlightOptions, selectedFieldFlightKey]);

  const resolvedTeamId = meet.event?.teamId || memberships[0]?.teamId || undefined;

  const buildVisitingLogisticsPayload = (): PublicMeetVisitingLogistics | undefined => {
    const out: PublicMeetVisitingLogistics = {
      ...(visitingBusDropOff.trim() ? { visitingBusDropOff: visitingBusDropOff.trim() } : {}),
      ...(spectatorParking.trim() ? { spectatorParking: spectatorParking.trim() } : {}),
      ...(gateFeeNote.trim() ? { gateFeeNote: gateFeeNote.trim() } : {}),
      ...(coachesMeetingNote.trim() ? { coachesMeetingNote: coachesMeetingNote.trim() } : {}),
    };
    return Object.keys(out).length > 0 ? out : undefined;
  };

  const buildWeatherStatusPayload = (overrideLightning?: {
    lightningActive: boolean;
    lightningHoldUntilIso?: string;
  }): PublicMeetWeatherStatus | undefined => {
    const tF = weatherTempF.trim() !== '' ? Number(weatherTempF) : undefined;
    const dF = weatherDewPointF.trim() !== '' ? Number(weatherDewPointF) : undefined;
    const wMps = weatherWindMps.trim() !== '' ? Number(weatherWindMps) : undefined;
    const validTemp = tF !== undefined && Number.isFinite(tF) ? tF : undefined;
    const validDew = dF !== undefined && Number.isFinite(dF) ? dF : undefined;
    const validWind = wMps !== undefined && Number.isFinite(wMps) ? wMps : undefined;
    const activeLightning =
      overrideLightning !== undefined ? overrideLightning.lightningActive : lightningActive;
    const holdIso =
      overrideLightning !== undefined
        ? overrideLightning.lightningHoldUntilIso
        : lightningHoldUntilIso || undefined;

    if (
      validTemp === undefined &&
      validDew === undefined &&
      validWind === undefined &&
      !activeLightning &&
      overrideLightning === undefined
    ) {
      return undefined;
    }

    const thermalSum =
      validTemp !== undefined && validDew !== undefined ? Math.round(validTemp + validDew) : undefined;
    const thermalAdvisory: PublicMeetWeatherStatus['thermalAdvisory'] =
      thermalSum !== undefined
        ? thermalSum >= 180
          ? 'HEAT_ABORT'
          : thermalSum >= 150
            ? 'CAUTION'
            : 'NORMAL'
        : undefined;

    return {
      ...(validTemp !== undefined ? { tempF: validTemp } : {}),
      ...(validDew !== undefined ? { dewPointF: validDew } : {}),
      ...(validWind !== undefined ? { windMps: validWind } : {}),
      ...(thermalSum !== undefined ? { thermalSum, thermalAdvisory } : {}),
      lightningActive: activeLightning,
      ...(activeLightning && holdIso ? { lightningHoldUntilIso: holdIso } : {}),
      updatedAt: new Date().toISOString(),
    };
  };

  const buildDirectorySafePublicEntries = () => {
    const rawEntries = (meet.packet?.entries || []).filter((entry) => !entry.scratched);
    return rawEntries.map((entry) => ({
      eventCode: entry.eventCode,
      division: entry.division || 'Varsity',
      ...(entry.genderDivision ? { genderDivision: entry.genderDivision } : {}),
      ...(typeof entry.officialHeat === 'number' ? { heat: entry.officialHeat } : {}),
      ...(typeof entry.officialFlight === 'number' ? { flight: entry.officialFlight } : {}),
      ...(entry.officialLaneOrHip ? { laneOrHip: entry.officialLaneOrHip } : {}),
      ...(entry.bibNumber ? { bibNumber: entry.bibNumber } : {}),
      athleteName: entry.athleteName,
      schoolName: teamName?.trim() || 'Host Team',
      ...(entry.seedMarkRaw ? { seedMark: entry.seedMarkRaw } : {}),
      ...(entry.eventStartTime ? { eventStartTime: entry.eventStartTime } : {}),
      ...(entry.checkInCallTime ? { checkInCallTime: entry.checkInCallTime } : {}),
    }));
  };

  const handlePublishUniversalMeet = async () => {
    const cleanTitle = title.trim() || meet.title.trim();
    const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : meet.date;
    if (!cleanTitle || !/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
      setUniversalError('Meet Name and YYYY-MM-DD Date are required before publishing.');
      return;
    }

    setIsPublishingUniversal(true);
    setUniversalError(null);
    setUniversalNotice(null);

    const safeLiveUrl =
      liveResultsUrl.trim() && /^https:\/\//i.test(liveResultsUrl.trim())
        ? liveResultsUrl.trim()
        : undefined;
    const visitingLogistics = buildVisitingLogisticsPayload();
    const weatherStatus = buildWeatherStatusPayload();

    // Strictly FERPA-safe directory allowlist: ZERO bus departure/return times, phone, email, ICE, or injury data.
    const directoryPayload = {
      ...(resolvedTeamId ? { teamId: resolvedTeamId } : {}),
      meetTitle: cleanTitle,
      meetDate: cleanDate,
      ...(locationName.trim() ? { venueName: locationName.trim() } : {}),
      ...(meet.locationAddress?.trim() ? { venueAddress: meet.locationAddress.trim() } : {}),
      ...(safeLiveUrl ? { liveResultsUrl: safeLiveUrl } : {}),
      ...(timingCompanyName.trim() ? { timingCompanyName: timingCompanyName.trim() } : {}),
      meetDelayMinutes: Math.max(0, Math.min(240, Number(meetDelayMinutes) || 0)),
      ...(nowOnTrackLabel.trim() ? { nowOnTrackLabel: nowOnTrackLabel.trim() } : {}),
      ...(firstCallLabel.trim() ? { firstCallLabel: firstCallLabel.trim() } : {}),
      ...(visitingLogistics ? { visitingLogistics } : {}),
      ...(weatherStatus ? { weatherStatus } : {}),
      entries: buildDirectorySafePublicEntries(),
    };

    try {
      const res = await fetch('/api/meets/public/publish', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...getSavedIntervalsHeaders(),
        },
        body: JSON.stringify(directoryPayload),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        slug?: string;
        timerPulseToken?: string;
        meet?: {
          slug?: string;
          heats?: PublicMeetHeatGroup[];
          activeFieldPasses?: PublicFieldOfficialPassSummary[];
        };
        program?: { slug?: string };
        error?: string;
      };
      if (res.ok) {
        const resolvedSlug = sanitizePublicMeetSlug(
          data.slug || data.meet?.slug || data.program?.slug || `${cleanTitle}-${cleanDate.slice(0, 4)}`
        );
        setPublishedMeetSlug(resolvedSlug || 'valley-classic-2026');
        if (Array.isArray(data.meet?.heats)) {
          setPublishedFieldHeats(data.meet.heats.filter((h) => h.isField));
        }
        if (typeof data.timerPulseToken === 'string' && data.timerPulseToken.trim()) {
          setTimerPulseToken(data.timerPulseToken.trim());
        }
        if (Array.isArray(data.meet?.activeFieldPasses)) {
          setMintedFieldPasses(data.meet.activeFieldPasses);
        }
        setIsUniversalDemoPreview(false);
        setUniversalNotice('Public Meet Page published ✓');
        return;
      }
      if (res.status === 401 || res.status === 403 || res.status === 404) {
        // Sample Demo / unauthenticated fallback: preview the built-in Valley Classic sample invite
        setPublishedMeetSlug('valley-classic-2026');
        setTimerPulseToken('mr_pulse_demo_valley2026');
        setIsUniversalDemoPreview(true);
        setUniversalNotice('Sample Public Meet Page preview ready.');
        return;
      }
      setUniversalError(data.error || 'Could not publish Public Meet Page right now.');
    } catch {
      setPublishedMeetSlug('valley-classic-2026');
      setTimerPulseToken('mr_pulse_demo_valley2026');
      setIsUniversalDemoPreview(true);
      setUniversalNotice('Offline preview ready for Public Meet Page.');
    } finally {
      setIsPublishingUniversal(false);
    }
  };

  const handleUpdateUniversalTicker = async (overrideLightning?: {
    lightningActive: boolean;
    lightningHoldUntilIso?: string;
  }) => {
    if (!publishedMeetSlug) return;
    setIsUpdatingTicker(true);
    setUniversalError(null);
    setUniversalNotice(null);

    if (overrideLightning !== undefined) {
      setLightningActive(overrideLightning.lightningActive);
      setLightningHoldUntilIso(overrideLightning.lightningHoldUntilIso || null);
    }

    const visitingLogistics = buildVisitingLogisticsPayload();
    const weatherStatus = buildWeatherStatusPayload(overrideLightning);

    if (isUniversalDemoPreview) {
      setIsUpdatingTicker(false);
      setUniversalNotice(
        overrideLightning?.lightningActive
          ? '⚡ 30:00 NFHS Lightning Hold preview activated locally (sign in as a host coach to broadcast to visiting teams).'
          : 'Live weather & ticker preview updated locally (sign in as a host coach to broadcast to visiting teams).'
      );
      return;
    }

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...getSavedIntervalsHeaders(),
      };
      if (timerPulseToken) {
        headers['X-MeetReady-Timer-Token'] = timerPulseToken;
      }
      const useTimerPulse = Boolean(weatherStatus || overrideLightning !== undefined);
      const endpoint = useTimerPulse
        ? `/api/meets/public/${encodeURIComponent(publishedMeetSlug)}/timer-pulse`
        : `/api/meets/public/${encodeURIComponent(publishedMeetSlug)}/status`;
      const res = await fetch(endpoint, {
        method: useTimerPulse ? 'POST' : 'PATCH',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          meetDelayMinutes: Math.max(0, Math.min(240, Number(meetDelayMinutes) || 0)),
          nowOnTrackLabel: nowOnTrackLabel.trim() || undefined,
          firstCallLabel: firstCallLabel.trim() || undefined,
          ...(visitingLogistics ? { visitingLogistics } : {}),
          ...(weatherStatus ? { weatherStatus } : {}),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (res.ok) {
        setUniversalNotice(
          overrideLightning?.lightningActive
            ? '⚡ 30:00 NFHS Lightning Hold pushed to Public Meet Page ✓'
            : overrideLightning?.lightningActive === false
              ? 'Lightning Hold cleared on Public Meet Page ✓'
              : 'Live weather & ticker updated ✓'
        );
      } else {
        setUniversalError(data.error || 'Unable to update live weather & ticker right now.');
      }
    } catch {
      setUniversalError('Network error while updating live meet ticker.');
    } finally {
      setIsUpdatingTicker(false);
    }
  };

  const handleStartLightningHold = () => {
    const holdUntilIso = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    void handleUpdateUniversalTicker({
      lightningActive: true,
      lightningHoldUntilIso: holdUntilIso,
    });
  };

  const handleClearLightningHold = () => {
    void handleUpdateUniversalTicker({
      lightningActive: false,
      lightningHoldUntilIso: undefined,
    });
  };

  const handleUploadFinishLynxLif = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !publishedMeetSlug) return;

    setIsUploadingLif(true);
    setLifNotice(null);
    setUniversalError(null);
    try {
      const lifContent = await file.text();
      if (!lifContent.trim()) {
        setUniversalError('Selected FinishLynx .LIF file is empty.');
        return;
      }
      if (isUniversalDemoPreview) {
        setLifNotice(`Loaded ${file.name} locally. Open Public Meet Page to review Official FAT results.`);
        return;
      }
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...getSavedIntervalsHeaders(),
      };
      if (timerPulseToken) {
        headers['X-MeetReady-Timer-Token'] = timerPulseToken;
      }
      const res = await fetch(
        `/api/meets/public/${encodeURIComponent(publishedMeetSlug)}/timer-pulse`,
        {
          method: 'POST',
          credentials: 'include',
          headers,
          body: JSON.stringify({
            rawLifText: lifContent,
            fileName: file.name,
          }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        mergedRowsCount?: number;
        error?: string;
      };
      if (res.ok) {
        const count = data.mergedRowsCount;
        setLifNotice(
          `FinishLynx .LIF pushed (${file.name}${typeof count === 'number' ? ` · ${count} official marks` : ''}) ✓`
        );
      } else {
        setUniversalError(data.error || 'Could not ingest FinishLynx .LIF file.');
      }
    } catch {
      setUniversalError('Network error while pushing FinishLynx .LIF results.');
    } finally {
      setIsUploadingLif(false);
    }
  };

  const handleMintFieldOfficialPass = async () => {
    if (!publishedMeetSlug) return;
    const flight =
      fieldFlightOptions.find((opt) => opt.key === selectedFieldFlightKey) || fieldFlightOptions[0];
    if (!flight) return;

    const cleanPin = fieldPassPin.replace(/\D/g, '').slice(0, 4);
    setIsMintingFieldPass(true);
    setUniversalError(null);

    if (isUniversalDemoPreview) {
      const demoCode = `${flight.eventCode}-F${flight.flightNumber}-DEMO`;
      const demoSummary: PublicFieldOfficialPassSummary = {
        passCode: demoCode,
        eventCode: flight.eventCode,
        eventLabel: flight.eventLabel,
        division: flight.division,
        flightNumber: flight.flightNumber,
        isVertical: flight.isVertical,
        requirePin: cleanPin.length === 4,
        athleteCount: 6,
        markedCount: 0,
        updatedAt: new Date().toISOString(),
      };
      setMintedFieldPasses((prev) => [
        demoSummary,
        ...prev.filter((item) => item.passCode !== demoCode),
      ]);
      setFieldPassPin('');
      setUniversalNotice(`Sample Field-Official Pass minted (${demoCode}).`);
      setIsMintingFieldPass(false);
      return;
    }

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...getSavedIntervalsHeaders(),
      };
      if (timerPulseToken) {
        headers['X-MeetReady-Timer-Token'] = timerPulseToken;
      }
      const res = await fetch(
        `/api/meets/public/${encodeURIComponent(publishedMeetSlug)}/field-passes`,
        {
          method: 'POST',
          credentials: 'include',
          headers,
          body: JSON.stringify({
            heatKey: flight.key,
            ...(cleanPin.length === 4 ? { pin: cleanPin } : {}),
          }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        passCode?: string;
        pass?: PublicFieldOfficialPassPayload;
        error?: string;
      };
      if (res.ok) {
        const code = data.pass?.passCode || data.passCode;
        if (code) {
          const minted: PublicFieldOfficialPassSummary = {
            passCode: code,
            eventCode: data.pass?.eventCode || flight.eventCode,
            eventLabel: data.pass?.eventLabel || flight.eventLabel,
            division: data.pass?.division || flight.division,
            flightNumber: data.pass?.flightNumber || flight.flightNumber,
            isVertical: data.pass?.isVertical ?? flight.isVertical,
            requirePin: data.pass?.requirePin ?? cleanPin.length === 4,
            athleteCount: data.pass?.athletes?.length || 0,
            markedCount:
              data.pass?.athletes?.filter((a) => (a.attempts || []).length > 0).length || 0,
            updatedAt: data.pass?.updatedAt || new Date().toISOString(),
          };
          setMintedFieldPasses((prev) => [
            minted,
            ...prev.filter((item) => item.passCode !== minted.passCode),
          ]);
        }
        setFieldPassPin('');
        setUniversalNotice(
          `Minted Volunteer Field-Official Pass for ${flight.eventLabel} Flight ${flight.flightNumber} ✓`
        );
      } else {
        setUniversalError(data.error || 'Could not mint volunteer field-official pass.');
      }
    } catch {
      setUniversalError('Network error while minting field-official pass.');
    } finally {
      setIsMintingFieldPass(false);
    }
  };

  const handleCopyUniversalLink = async () => {
    if (!publishedMeetSlug) return;
    await copyTextToClipboard(buildPublicMeetCompanionUrl(publishedMeetSlug));
    setCopiedUniversalLink(true);
    window.setTimeout(() => setCopiedUniversalLink(false), 2000);
  };

  const handleCopyTimerToken = async () => {
    if (!timerPulseToken) return;
    await copyTextToClipboard(timerPulseToken);
    setCopiedToken(true);
    window.setTimeout(() => setCopiedToken(false), 2000);
  };

  const handleCopyLynxBridgeCommand = async () => {
    if (!publishedMeetSlug) return;
    const tokenArg = timerPulseToken || '<YOUR_TIMER_TOKEN>';
    const cmd = `node scripts/meetreadyLynxBridge.mjs --dir ./lynx --slug ${publishedMeetSlug} --token ${tokenArg}`;
    await copyTextToClipboard(cmd);
    setCopiedBridgeCmd(true);
    window.setTimeout(() => setCopiedBridgeCmd(false), 2200);
  };

  const handleCopyFieldPassLink = async (passCode: string) => {
    await copyTextToClipboard(buildFieldOfficialPassUrl(passCode));
    setCopiedFieldPassCode(passCode);
    window.setTimeout(() => setCopiedFieldPassCode(null), 2000);
  };

  const activeAthletes = memberships.filter(
    (m) => m.role === 'ATHLETE' && m.status !== 'REVOKED' && m.status !== 'ALUMNI'
  );
  const rsvpByMem = new Map(rsvps.map((r) => [r.membershipId, r]));
  const goingList = rsvps.filter((r) => r.status === 'GOING' || r.status === 'LATE');
  const busCount = goingList.filter((r) => r.travelMode === 'TEAM_BUS').length;
  const parentCount = goingList.filter((r) => r.travelMode === 'PARENT_PICKUP').length;
  const selfCount = goingList.filter((r) => r.travelMode === 'SELF_TRAVEL').length;

  const handlePrintBusIceSheet = () => {
    if (typeof window === 'undefined') return;
    const html = buildMeetBusRollCallIceHtml({
      meetTitle: title,
      meetDateLabel: formatMeetShortDate(date),
      locationName,
      busMode,
      busDepartureTime,
      busReturnTime,
      memberships,
      rsvps,
      injuryCases,
    });

    const win = window.open('', '_blank', 'width=960,height=720');
    if (win) {
      win.document.open?.();
      win.document.write(html);
      win.document.close();
      try {
        win.opener = null;
      } catch {
        // ignore read-only opener implementations
      }
      try {
        win.focus?.();
        win.print?.();
      } catch {
        // ignore focus/print errors in headless contexts
      }
    } else if (
      typeof document !== 'undefined' &&
      typeof Blob !== 'undefined' &&
      typeof URL !== 'undefined' &&
      typeof URL.createObjectURL === 'function'
    ) {
      const slug = (title || 'meet')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${slug || 'meet'}-bus-ice-sheet.html`;
      if (a.style) a.style.display = 'none';
      document.body?.appendChild?.(a);
      a.click();
      document.body?.removeChild?.(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  };

  const detectedProvider = liveResultsUrl.trim()
    ? resolveLiveTimingProvider(liveResultsUrl.trim()).label
    : null;

  const saveMeetDetails = useCallback(async (): Promise<boolean> => {
    if (!title.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setErrorText('Meet name and YYYY-MM-DD date are required.');
      return false;
    }

    try {
      setErrorText(null);
      await onSaveMeetEvent({
        ...(meet.eventId ? { eventId: meet.eventId } : {}),
        title: title.trim(),
        eventType: 'MEET',
        date,
        ...(startTime.trim() ? { startTime: startTime.trim() } : {}),
        ...(locationName.trim() ? { locationName: locationName.trim() } : {}),
        meetHostingMode: effectiveIsHomeMeet ? 'HOME' : 'AWAY',
        busMode,
        ...(busMode === 'ROUND_TRIP' || busMode === 'TO_MEET_ONLY'
          ? busDepartureTime.trim()
            ? { busDepartureTime: busDepartureTime.trim() }
            : {}
          : {}),
        ...(busMode === 'ROUND_TRIP' || busMode === 'RETURN_ONLY'
          ? busReturnTime.trim()
            ? { busReturnTime: busReturnTime.trim() }
            : {}
          : {}),
        meetDelayMinutes: Math.max(0, Number(meetDelayMinutes) || 0),
        ...(liveResultsUrl.trim() ? { liveResultsUrl: liveResultsUrl.trim() } : {}),
        ...(liveResultsLabel.trim()
          ? { liveResultsLabel: liveResultsLabel.trim() }
          : detectedProvider
            ? { liveResultsLabel: detectedProvider }
            : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
        ...(meet.coachAreaSignOffs ? { coachAreaSignOffs: meet.coachAreaSignOffs } : {}),
        visibilityScope: meet.visibilityScope || 'PUBLIC_HUB',
        ...(meet.curatedAlbumLinks?.length ? { curatedAlbumLinks: meet.curatedAlbumLinks } : {}),
      });
      setIsDirty(false);
      setSavedNotice('Details saved.');
      return true;
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Unable to save meet details.');
      return false;
    }
  }, [
    title,
    date,
    onSaveMeetEvent,
    meet.eventId,
    meet.coachAreaSignOffs,
    meet.visibilityScope,
    meet.curatedAlbumLinks,
    startTime,
    locationName,
    effectiveIsHomeMeet,
    busMode,
    busDepartureTime,
    busReturnTime,
    meetDelayMinutes,
    liveResultsUrl,
    liveResultsLabel,
    detectedProvider,
    notes,
  ]);

  const isDirtyRef = useRef(isDirty);
  isDirtyRef.current = isDirty;

  useEffect(() => {
    if (!registerFlushSave) return;
    registerFlushSave(async () => {
      if (!isDirtyRef.current) return true;
      return saveMeetDetails();
    });
    return () => registerFlushSave(null);
  }, [registerFlushSave, saveMeetDetails]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveMeetDetails();
  };

  const handleAutoSaveBlur = () => {
    if (isDirty && !isSaving) {
      void saveMeetDetails();
    }
  };

  if (mode === 'MEET_DAY_HOST') {
    return (
      <section
        data-testid="coach-publish-universal-meet-section"
        className="rounded-2xl liquid-glass p-4 space-y-3.5 text-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Globe className="w-4 h-4 ap-text-brand shrink-0" />
            <h3 className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk">
              Live Host Tools
            </h3>
          </div>
          <span className="px-2.5 py-0.5 rounded-full ap-card-inset font-mono text-2xs font-bold text-ap-muted dark:text-ap-muted-dark shrink-0">
            {(meet.packet?.entries || []).filter((e) => !e.scratched).length} entries
          </span>
        </div>

        {universalError && (
          <div role="alert" className="rounded-xl px-3 py-2 text-xs font-semibold ap-status-caution">
            {universalError}
          </div>
        )}
        {universalNotice && (
          <div
            role="status"
            data-testid="universal-meet-publish-status"
            className="rounded-xl px-3 py-2 text-xs font-semibold ap-card-inset text-ap-ink dark:text-ap-chalk inline-flex items-center gap-1.5"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0 ap-text-brand" />
            <span>{universalNotice}</span>
          </div>
        )}

        {/* Public Meet Page Publish / Link Bar */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isPublishingUniversal}
            data-testid="coach-publish-universal-meet-btn"
            onClick={() => void handlePublishUniversalMeet()}
            className="ap-btn-primary rounded-full min-h-[44px] sm:!min-h-[36px] px-4 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Globe className="w-3.5 h-3.5 shrink-0" />
            <span>
              {isPublishingUniversal
                ? 'Publishing…'
                : publishedMeetSlug
                  ? 'Republish Public Page'
                  : 'Publish Public Meet Page'}
            </span>
          </button>

          {!publishedMeetSlug && (
            <button
              type="button"
              data-testid="universal-meet-preview-sample-btn"
              onClick={() => {
                setPublishedMeetSlug('valley-classic-2026');
                setTimerPulseToken('mr_pulse_demo_valley2026');
                setIsUniversalDemoPreview(true);
                setUniversalNotice('Sample Public Meet Page preview ready.');
              }}
              className="ap-btn-secondary rounded-full min-h-[44px] sm:!min-h-[36px] px-3.5 text-xs font-bold cursor-pointer"
            >
              Preview Sample Page
            </button>
          )}

          {publishedMeetSlug && (
            <>
              <button
                type="button"
                data-testid="universal-meet-copy-link-btn"
                onClick={() => void handleCopyUniversalLink()}
                className="ap-btn-secondary rounded-full min-h-[44px] sm:!min-h-[36px] px-3.5 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedUniversalLink ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Link</span>
                  </>
                )}
              </button>
              <a
                href={`/meet/${encodeURIComponent(publishedMeetSlug)}`}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="universal-meet-open-link"
                className="ap-btn-secondary rounded-full min-h-[44px] sm:!min-h-[36px] px-3.5 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <span>Open Public Page ↗</span>
              </a>
            </>
          )}
        </div>

        {/* Live Ticker */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <label className="space-y-1 text-xs">
            <span className="font-bold text-ap-muted dark:text-ap-muted-dark">Now on Track</span>
            <input
              type="text"
              data-testid="universal-meet-now-on-track-input"
              value={nowOnTrackLabel}
              onChange={(e) => setNowOnTrackLabel(e.target.value)}
              placeholder="Girls 1600m · Heat 1"
              className="w-full min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 text-xs text-ap-ink dark:text-ap-chalk"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-bold text-ap-muted dark:text-ap-muted-dark">First Call</span>
            <input
              type="text"
              data-testid="universal-meet-first-call-input"
              value={firstCallLabel}
              onChange={(e) => setFirstCallLabel(e.target.value)}
              placeholder="Boys 400m · Heats 1-2"
              className="w-full min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 text-xs text-ap-ink dark:text-ap-chalk"
            />
          </label>
        </div>

        {/* Stadium Conditions & 30:00 NFHS Lightning Hold */}
        <div
          data-testid="coach-stadium-weather-controls"
          className="rounded-xl bg-[var(--mr-wb-inset)]/55 p-3 space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-extrabold uppercase tracking-wider font-mono text-ap-muted dark:text-ap-muted-dark">
              Weather &amp; Lightning Hold
            </span>
            {lightningActive && lightningHoldUntilIso && (
              <span className="px-2.5 py-0.5 rounded-full bg-[#B83A24] text-white text-2xs font-mono font-bold tabular-nums">
                ⚡ LIGHTNING HOLD ACTIVE
              </span>
            )}
          </div>
          <div className="grid grid-cols-3 gap-2">
            <label className="space-y-1 text-xs">
              <span className="font-bold text-ap-muted dark:text-ap-muted-dark">Temp °F</span>
              <input
                type="number"
                step="1"
                data-testid="universal-meet-temp-input"
                value={weatherTempF}
                onChange={(e) => setWeatherTempF(e.target.value)}
                placeholder="78"
                className="w-full min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5 font-mono tabular-nums text-xs text-ap-ink dark:text-ap-chalk"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-bold text-ap-muted dark:text-ap-muted-dark">Dew °F</span>
              <input
                type="number"
                step="1"
                data-testid="universal-meet-dew-input"
                value={weatherDewPointF}
                onChange={(e) => setWeatherDewPointF(e.target.value)}
                placeholder="62"
                className="w-full min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5 font-mono tabular-nums text-xs text-ap-ink dark:text-ap-chalk"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-bold text-ap-muted dark:text-ap-muted-dark">Wind m/s</span>
              <input
                type="number"
                step="0.1"
                data-testid="universal-meet-wind-input"
                value={weatherWindMps}
                onChange={(e) => setWeatherWindMps(e.target.value)}
                placeholder="+1.4"
                className="w-full min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5 font-mono tabular-nums text-xs text-ap-ink dark:text-ap-chalk"
              />
            </label>
          </div>
          {publishedMeetSlug && (
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <button
                type="button"
                disabled={isUpdatingTicker}
                data-testid="universal-meet-push-weather-btn"
                onClick={() => void handleUpdateUniversalTicker()}
                className="min-h-[44px] sm:min-h-[34px] px-3.5 py-1.5 rounded-full text-xs font-bold bg-[#1E4D36] hover:bg-[#163A28] text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <span>{isUpdatingTicker ? 'Pushing…' : 'Push Weather & Ticker'}</span>
              </button>
              <button
                type="button"
                disabled={isUpdatingTicker}
                data-testid="universal-meet-lightning-hold-btn"
                onClick={handleStartLightningHold}
                className="min-h-[44px] sm:min-h-[34px] px-3.5 py-1.5 rounded-full text-xs font-extrabold bg-[#B83A24] hover:bg-[#9E2E1A] text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Zap className="w-3.5 h-3.5 shrink-0" />
                <span>Start 30:00 Lightning Hold</span>
              </button>
              {lightningActive && (
                <button
                  type="button"
                  disabled={isUpdatingTicker}
                  onClick={handleClearLightningHold}
                  className="ap-btn-secondary rounded-full min-h-[44px] sm:!min-h-[34px] px-3.5 text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  All-Clear
                </button>
              )}
            </div>
          )}
        </div>

        {/* FinishLynx .LIF Push & Volunteer Field Pass (shown once Public Meet Page is active) */}
        {publishedMeetSlug && (
          <div
            data-testid="universal-meet-published-bar"
            className="rounded-xl bg-[var(--mr-wb-surface)] p-3 space-y-3 border border-[var(--mr-wb-hairline)]"
          >
            {/* MeetReady Lynx Bridge Token & FinishLynx .LIF Drop-In */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-ap-ink dark:text-ap-chalk">
                  <KeyRound className="w-3.5 h-3.5 ap-text-brand shrink-0" />
                  <span>FinishLynx .LIF &amp; Lynx Bridge</span>
                </div>
                {timerPulseToken && (
                  <div className="inline-flex items-center gap-1.5 font-mono text-xs text-ap-muted dark:text-ap-muted-dark">
                    <span data-testid="coach-timer-pulse-token-display">
                      {showTimerToken ? timerPulseToken : maskTimerToken(timerPulseToken)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowTimerToken((prev) => !prev)}
                      aria-label={showTimerToken ? 'Hide timer token' : 'Reveal timer token'}
                      className="mr-action-quiet rounded-full min-w-[44px] min-h-[44px] sm:min-w-[32px] sm:min-h-[32px] !p-0 inline-flex items-center justify-center cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      data-testid="coach-copy-timer-token-btn"
                      onClick={() => void handleCopyTimerToken()}
                      className="ap-btn-secondary rounded-full min-h-[44px] sm:!min-h-[32px] px-2.5 text-2xs font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      {copiedToken ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedToken ? 'Copied' : 'Copy Token'}</span>
                    </button>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="coach-copy-lynx-bridge-btn"
                  onClick={() => void handleCopyLynxBridgeCommand()}
                  className="ap-btn-secondary rounded-full min-h-[44px] sm:!min-h-[34px] px-3.5 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedBridgeCmd ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>
                    {copiedBridgeCmd ? 'Bridge Command Copied' : 'Copy Lynx Bridge Command'}
                  </span>
                </button>

                <label className="min-h-[44px] sm:min-h-[34px] px-3.5 py-1.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 bg-[#1E4D36] hover:bg-[#163A28] text-white cursor-pointer">
                  <Upload className="w-3.5 h-3.5 shrink-0" />
                  <span>{isUploadingLif ? 'Pushing .LIF…' : 'Drop FinishLynx .LIF'}</span>
                  <input
                    type="file"
                    accept=".lif,.txt,.csv"
                    data-testid="coach-drop-lif-input"
                    disabled={isUploadingLif}
                    onChange={(e) => void handleUploadFinishLynxLif(e)}
                    className="sr-only"
                  />
                </label>
              </div>

              {lifNotice && (
                <p role="status" className="text-xs font-mono font-semibold text-[#1E4D36] dark:text-[#86EFAC]">
                  {lifNotice}
                </p>
              )}
            </div>

            {/* Volunteer Field-Official Pass */}
            <div
              data-testid="coach-mint-field-pass-section"
              className="pt-2.5 border-t border-[var(--mr-wb-hairline)] space-y-2"
            >
              <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-ap-ink dark:text-ap-chalk">
                <Flag className="w-3.5 h-3.5 ap-text-brand shrink-0" />
                <span>Volunteer Field-Official Pass</span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Field event flight for volunteer pass"
                  data-testid="coach-field-pass-flight-select"
                  value={selectedFieldFlightKey}
                  onChange={(e) => setSelectedFieldFlightKey(e.target.value)}
                  className="min-h-[44px] sm:min-h-[36px] flex-1 min-w-[180px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5 text-xs font-semibold text-ap-ink dark:text-ap-chalk"
                >
                  {fieldFlightOptions.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      {opt.eventLabel} · {opt.division} · Flight {opt.flightNumber}
                    </option>
                  ))}
                </select>

                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  data-testid="coach-field-pass-pin-input"
                  value={fieldPassPin}
                  onChange={(e) => setFieldPassPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="4-digit PIN (opt)"
                  aria-label="Optional 4-digit PIN for volunteer field official"
                  className="w-36 min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5 font-mono tabular-nums text-xs text-ap-ink dark:text-ap-chalk"
                />

                <button
                  type="button"
                  disabled={isMintingFieldPass}
                  data-testid="coach-mint-field-pass-btn"
                  onClick={() => void handleMintFieldOfficialPass()}
                  className="ap-btn-primary rounded-full min-h-[44px] sm:!min-h-[36px] px-4 text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {isMintingFieldPass ? 'Minting…' : 'Mint Field Pass'}
                </button>
              </div>

              {mintedFieldPasses.length > 0 && (
                <ul className="space-y-1.5">
                  {mintedFieldPasses.map((fp) => (
                    <li
                      key={fp.passCode}
                      className="rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2 bg-[var(--mr-wb-inset)]/60"
                    >
                      <div className="min-w-0 text-xs">
                        <span className="font-bold text-ap-ink dark:text-ap-chalk">
                          {fp.eventLabel} · {fp.division} · Flight {fp.flightNumber}
                        </span>
                        <span className="ml-2 font-mono text-2xs text-ap-muted dark:text-ap-muted-dark">
                          Code: {fp.passCode}
                          {fp.requirePin ? ' · PIN' : ''}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleCopyFieldPassLink(fp.passCode)}
                          className="ap-btn-secondary rounded-full min-h-[44px] sm:!min-h-[32px] px-3 text-2xs font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          {copiedFieldPassCode === fp.passCode ? (
                            <Check className="w-3 h-3" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>{copiedFieldPassCode === fp.passCode ? 'Copied' : 'Copy Link'}</span>
                        </button>
                        <a
                          href={`/field-pass/${encodeURIComponent(fp.passCode)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="ap-btn-secondary rounded-full min-h-[44px] sm:!min-h-[32px] px-3 text-2xs font-bold inline-flex items-center gap-1"
                        >
                          <span>Open Pad ↗</span>
                        </a>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </section>
    );
  }

  return (
    <div data-testid="coach-meet-logistics-panel" className="space-y-4">
      <form
        onSubmit={(e) => void handleSave(e)}
        className="rounded-2xl liquid-glass p-4 space-y-3.5 text-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk">
              Meet Details &amp; Bus
            </h3>
            {isSaving ? (
              <span className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                Saving…
              </span>
            ) : isDirty ? (
              <span className="text-2xs font-mono text-ap-clay dark:text-ap-volt">
                Auto-saves on publish
              </span>
            ) : savedNotice ? (
              <span
                role="status"
                className="text-2xs font-mono text-[#1E4D36] dark:text-[#86EFAC] inline-flex items-center gap-1"
              >
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>Saved</span>
              </span>
            ) : null}
          </div>
          <div className="flex items-center gap-2">
            {!registerFlushSave && (
              <button
                type="submit"
                disabled={isSaving}
                data-testid="meet-logistics-save-btn"
                className="ap-btn-secondary rounded-full !min-h-[44px] sm:!min-h-[32px] px-3.5 text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {isSaving ? 'Saving…' : 'Save Details'}
              </button>
            )}
            {meet.eventId && onDeleteMeetEvent && (
              <button
                type="button"
                onClick={() => void onDeleteMeetEvent(meet.eventId!)}
                className="mr-action-quiet rounded-full min-h-[44px] sm:min-h-[32px] text-xs font-semibold text-ap-muted dark:text-ap-muted-dark hover:text-rose-700 dark:hover:text-rose-400 inline-flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Meet</span>
              </button>
            )}
          </div>
        </div>

        {errorText && (
          <div role="alert" className="rounded-xl px-3 py-2 text-xs font-semibold ap-status-caution">
            {errorText}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <label className="sm:col-span-2 space-y-1 text-xs">
            <span className="font-bold text-ap-muted dark:text-ap-muted-dark">Meet Name</span>
            <input
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setIsDirty(true);
              }}
              onBlur={handleAutoSaveBlur}
              className="w-full min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 text-sm"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-bold text-ap-muted dark:text-ap-muted-dark">Date</span>
            <input
              type="date"
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                setIsDirty(true);
              }}
              onBlur={handleAutoSaveBlur}
              className="w-full min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 font-mono text-sm"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <label className="sm:col-span-2 space-y-1 text-xs">
            <span className="font-bold text-ap-muted dark:text-ap-muted-dark">Venue / Stadium</span>
            <input
              type="text"
              value={locationName}
              onChange={(e) => {
                setLocationName(e.target.value);
                setIsDirty(true);
              }}
              onBlur={handleAutoSaveBlur}
              placeholder="Westmont Track Stadium"
              className="w-full min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 text-sm"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-bold text-ap-muted dark:text-ap-muted-dark">Start Time</span>
            <input
              type="text"
              value={startTime}
              onChange={(e) => {
                setStartTime(e.target.value);
                setIsDirty(true);
              }}
              onBlur={handleAutoSaveBlur}
              placeholder="09:00"
              className="w-full min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 font-mono text-sm"
            />
          </label>
        </div>

        {/* Flexible Optional Bus Mode */}
        <div className="space-y-2 pt-1 border-t border-[var(--mr-wb-hairline)]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-ap-muted dark:text-ap-muted-dark">
              Team Bus:
            </span>
            <div
              role="group"
              aria-label="Bus transport mode"
              className="mr-pill-group flex-wrap"
            >
              {BUS_MODE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`bus-mode-${opt.id.toLowerCase()}`}
                  aria-pressed={busMode === opt.id}
                  onClick={() => {
                    setBusMode(opt.id);
                    setIsDirty(true);
                  }}
                  className={`mr-pill-btn min-h-[44px] sm:min-h-[32px] px-3 cursor-pointer ${
                    busMode === opt.id ? 'is-active' : ''
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {busMode !== 'NONE' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {(busMode === 'ROUND_TRIP' || busMode === 'TO_MEET_ONLY') && (
                <label className="space-y-1 text-xs">
                  <span className="font-bold text-ap-muted dark:text-ap-muted-dark">
                    Bus Departure
                  </span>
                  <input
                    type="text"
                    value={busDepartureTime}
                    onChange={(e) => {
                      setBusDepartureTime(e.target.value);
                      setIsDirty(true);
                    }}
                    onBlur={handleAutoSaveBlur}
                    placeholder="07:15 AM"
                    className="w-full min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 font-mono text-sm"
                  />
                </label>
              )}
              {(busMode === 'ROUND_TRIP' || busMode === 'RETURN_ONLY') && (
                <label className="space-y-1 text-xs">
                  <span className="font-bold text-ap-muted dark:text-ap-muted-dark">
                    Bus Return
                  </span>
                  <input
                    type="text"
                    value={busReturnTime}
                    onChange={(e) => {
                      setBusReturnTime(e.target.value);
                      setIsDirty(true);
                    }}
                    onBlur={handleAutoSaveBlur}
                    placeholder="03:00 PM"
                    className="w-full min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 font-mono text-sm"
                  />
                </label>
              )}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <label className="sm:col-span-2 space-y-1 text-xs">
            <span className="font-bold text-ap-muted dark:text-ap-muted-dark">
              Live Timing URL
            </span>
            <input
              type="url"
              data-testid="meet-logistics-live-url-input"
              value={liveResultsUrl}
              onChange={(e) => {
                setLiveResultsUrl(e.target.value);
                setIsDirty(true);
              }}
              onBlur={handleAutoSaveBlur}
              placeholder="https://live.athletic.net/meets/..."
              className="w-full min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 font-mono text-sm"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-bold text-ap-muted dark:text-ap-muted-dark">Meet Delay (min)</span>
            <input
              type="number"
              min={0}
              max={240}
              value={meetDelayMinutes}
              onChange={(e) => {
                setMeetDelayMinutes(e.target.value);
                setIsDirty(true);
              }}
              onBlur={handleAutoSaveBlur}
              className="w-full min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 font-mono text-sm"
            />
          </label>
        </div>
      </form>

      {/* Collapsed Bus & Attendance Summary Bar (Expands on Demand) */}
      <section
        data-testid="coach-bus-rsvp-roster"
        className="rounded-2xl liquid-glass p-3.5 sm:p-4 space-y-3 text-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <h3 className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk">
              {busMode === 'NONE' ? 'Attendance' : 'Bus & Attendance'}
            </h3>
            <span className="font-mono font-semibold text-ap-muted dark:text-ap-muted-dark tabular-nums">
              {goingList.length} Going
              {busMode !== 'NONE'
                ? ` · Bus ${busCount} · Parent ${parentCount}${selfCount > 0 ? ` · Self ${selfCount}` : ''}`
                : ''}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="meet-logistics-print-ice-btn"
              onClick={handlePrintBusIceSheet}
              className="ap-btn-secondary rounded-full min-h-[44px] sm:!min-h-[34px] px-3.5 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ClipboardText className="w-3.5 h-3.5" />
              <span>Print Bus + ICE Sheet</span>
            </button>
            <button
              type="button"
              data-testid="coach-bus-rsvp-expand-btn"
              aria-expanded={rsvpRosterExpanded}
              onClick={() => setRsvpRosterExpanded((v) => !v)}
              className="ap-btn-secondary rounded-full min-h-[44px] sm:!min-h-[34px] px-3 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <span>{rsvpRosterExpanded ? 'Collapse' : 'Expand'}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform ${rsvpRosterExpanded ? 'rotate-180' : ''}`}
              />
            </button>
          </div>
        </div>

        {rsvpRosterExpanded && (
          activeAthletes.length === 0 ? (
            <div className="text-ap-muted dark:text-ap-muted-dark">
              No active roster athletes yet.
            </div>
          ) : (
            <div className="divide-y divide-[var(--mr-wb-hairline)] rounded-xl overflow-hidden bg-[var(--mr-wb-surface)]">
              {activeAthletes.map((ath) => {
                const rsvp = rsvpByMem.get(ath.membershipId);
                const status = rsvp?.status || 'UNDECIDED';
                const travel = rsvp?.travelMode || (busMode !== 'NONE' ? 'TEAM_BUS' : 'PARENT_PICKUP');
                return (
                  <div
                    key={ath.membershipId}
                    data-testid={`coach-rsvp-row-${ath.membershipId}`}
                    className="px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <span className="font-bold text-sm text-ap-ink dark:text-ap-chalk">
                        {ath.invitedName}
                      </span>
                      {rsvp?.note && (
                        <span className="ml-2 text-2xs text-ap-muted dark:text-ap-muted-dark">
                          &ldquo;{rsvp.note}&rdquo;
                        </span>
                      )}
                    </div>

                    {meet.eventId && onSubmitAthleteRsvp ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          data-testid={`coach-rsvp-going-${ath.membershipId}`}
                          aria-pressed={status === 'GOING'}
                          onClick={() =>
                            void onSubmitAthleteRsvp({
                              eventId: meet.eventId!,
                              membershipId: ath.membershipId,
                              status: 'GOING',
                              travelMode: travel,
                            })
                          }
                          className={`min-h-[44px] sm:min-h-[32px] px-3.5 rounded-full font-semibold cursor-pointer ${
                            status === 'GOING'
                              ? 'bg-ap-ink text-ap-chalk dark:bg-ap-chalk dark:text-ap-ink'
                              : 'ap-btn-secondary'
                          }`}
                        >
                          Going
                        </button>
                        <button
                          type="button"
                          data-testid={`coach-rsvp-out-${ath.membershipId}`}
                          aria-pressed={status === 'OUT' || status === 'MEET_CONFLICT'}
                          onClick={() =>
                            void onSubmitAthleteRsvp({
                              eventId: meet.eventId!,
                              membershipId: ath.membershipId,
                              status: 'OUT',
                            })
                          }
                          className={`min-h-[44px] sm:min-h-[32px] px-3.5 rounded-full font-semibold cursor-pointer ${
                            status === 'OUT' || status === 'MEET_CONFLICT'
                              ? 'bg-rose-600 text-white'
                              : 'ap-btn-secondary'
                          }`}
                        >
                          Out
                        </button>

                        {busMode !== 'NONE' && status !== 'OUT' && status !== 'MEET_CONFLICT' && (
                          <select
                            aria-label={`Transport mode for ${ath.invitedName}`}
                            data-testid={`coach-rsvp-bus-${ath.membershipId}`}
                            value={travel}
                            onChange={(e) =>
                              void onSubmitAthleteRsvp({
                                eventId: meet.eventId!,
                                membershipId: ath.membershipId,
                                status: status === 'UNDECIDED' ? 'GOING' : status,
                                travelMode: e.target.value as TeamEventTravelMode,
                              })
                            }
                            className="min-h-[44px] sm:min-h-[32px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2 text-2xs font-semibold text-ap-ink dark:text-ap-chalk"
                          >
                            <option value="TEAM_BUS">Riding Team Bus</option>
                            <option value="PARENT_PICKUP">Parent Drive</option>
                            <option value="SELF_TRAVEL">Self / Carpool</option>
                          </select>
                        )}
                      </div>
                    ) : (
                      <span className="font-mono text-2xs text-ap-muted dark:text-ap-muted-dark">
                        {status}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )
        )}
      </section>

      {/* Compact Public Meet Page Toggle for Home Hosts */}
      {effectiveIsHomeMeet && (
        <section
          data-testid="coach-publish-universal-meet-section"
          className="rounded-2xl liquid-glass p-3.5 sm:p-4 space-y-3 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Globe className="w-4 h-4 ap-text-brand shrink-0" />
              <h3 className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk">
                Public Meet Page
              </h3>
              <span className="text-2xs text-ap-muted dark:text-ap-muted-dark">
                Visiting teams &amp; spectators
              </span>
            </div>
            <button
              type="button"
              aria-expanded={publicPageExpanded}
              onClick={() => setPublicPageExpanded((v) => !v)}
              className="ap-btn-secondary rounded-full min-h-[44px] sm:!min-h-[34px] px-3 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <span>{publicPageExpanded ? 'Hide' : 'Configure'}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform ${publicPageExpanded ? 'rotate-180' : ''}`}
              />
            </button>
          </div>

          {publicPageExpanded && (
            <div className="space-y-3 pt-2 border-t border-[var(--mr-wb-hairline)]">
              {universalError && (
                <div role="alert" className="rounded-xl px-3 py-2 text-xs font-semibold ap-status-caution">
                  {universalError}
                </div>
              )}
              {universalNotice && (
                <div
                  role="status"
                  data-testid="universal-meet-publish-status"
                  className="rounded-xl px-3 py-2 text-xs font-semibold ap-card-inset text-ap-ink dark:text-ap-chalk inline-flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0 ap-text-brand" />
                  <span>{universalNotice}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="space-y-1">
                  <span className="font-bold text-ap-muted dark:text-ap-muted-dark">
                    Timing Company (Optional)
                  </span>
                  <input
                    type="text"
                    data-testid="universal-meet-timing-company-input"
                    value={timingCompanyName}
                    onChange={(e) => setTimingCompanyName(e.target.value)}
                    placeholder="Bay Area FAT Timing"
                    className="w-full min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 text-xs text-ap-ink dark:text-ap-chalk"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-bold text-ap-muted dark:text-ap-muted-dark">
                    Visiting Bus Drop-Off
                  </span>
                  <input
                    type="text"
                    data-testid="universal-meet-bus-dropoff-input"
                    value={visitingBusDropOff}
                    onChange={(e) => setVisitingBusDropOff(e.target.value)}
                    placeholder="South Gate Loop; buses park in West Lot"
                    className="w-full min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 text-xs text-ap-ink dark:text-ap-chalk"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-bold text-ap-muted dark:text-ap-muted-dark">
                    Spectator Parking
                  </span>
                  <input
                    type="text"
                    data-testid="universal-meet-spectator-parking-input"
                    value={spectatorParking}
                    onChange={(e) => setSpectatorParking(e.target.value)}
                    placeholder="Main Student Lot"
                    className="w-full min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 text-xs text-ap-ink dark:text-ap-chalk"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-bold text-ap-muted dark:text-ap-muted-dark">
                    Gate Fee
                  </span>
                  <input
                    type="text"
                    data-testid="universal-meet-gate-fee-input"
                    value={gateFeeNote}
                    onChange={(e) => setGateFeeNote(e.target.value)}
                    placeholder="$8 Adults · $5 Students"
                    className="w-full min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 text-xs text-ap-ink dark:text-ap-chalk"
                  />
                </label>
                <label className="sm:col-span-2 space-y-1">
                  <span className="font-bold text-ap-muted dark:text-ap-muted-dark">
                    Coaches&rsquo; Meeting
                  </span>
                  <input
                    type="text"
                    data-testid="universal-meet-coaches-meeting-input"
                    value={coachesMeetingNote}
                    onChange={(e) => setCoachesMeetingNote(e.target.value)}
                    placeholder="8:30 AM at Finish Line Tent"
                    className="w-full min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 text-xs text-ap-ink dark:text-ap-chalk"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isPublishingUniversal}
                  data-testid="coach-publish-universal-meet-btn"
                  onClick={() => void handlePublishUniversalMeet()}
                  className="ap-btn-secondary rounded-full min-h-[44px] sm:!min-h-[36px] px-4 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Globe className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {isPublishingUniversal ? 'Publishing…' : 'Publish Public Meet Page'}
                  </span>
                </button>
                {publishedMeetSlug && (
                  <>
                    <button
                      type="button"
                      data-testid="universal-meet-copy-link-btn"
                      onClick={() => void handleCopyUniversalLink()}
                      className="ap-btn-secondary rounded-full min-h-[44px] sm:!min-h-[36px] px-3.5 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {copiedUniversalLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedUniversalLink ? 'Copied' : 'Copy Link'}</span>
                    </button>
                    <a
                      href={`/meet/${encodeURIComponent(publishedMeetSlug)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid="universal-meet-open-link"
                      className="ap-btn-secondary rounded-full min-h-[44px] sm:!min-h-[36px] px-3.5 text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <span>Open Public Page ↗</span>
                    </a>
                  </>
                )}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
