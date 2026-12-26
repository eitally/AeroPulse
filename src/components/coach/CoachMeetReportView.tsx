import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ClipboardText,
  ExternalLink,
  Trophy,
} from '../icons/PhosphorIcons';
import { formatFieldMarkImperial } from '../../physiology/fieldEventsEngine';
import { ALL_MEET_DAY_EVENTS } from '../../physiology/meetDayOpsEngine';
import { formatMeetShortDate, type ScheduledMeetItem } from '../../utils/meetDayScheduleHelpers';
import { formatTrackSplitTime } from '../../utils/splitTimeFormat';
import type { SaveTeamEventInput } from '../../utils/teamEventsApi';
import type {
  ConnectedAthleteRecord,
  CuratedMeetAlbumLink,
  TeamSummaryWithRole,
} from '../../types';

export interface CoachMeetReportViewProps {
  meet: ScheduledMeetItem | null;
  meets?: ScheduledMeetItem[];
  onSelectMeet?: (meetId: string) => void;
  onOpenMobileSwitch?: () => void;
  activeTeam: TeamSummaryWithRole | null;
  connectedAthletes: ConnectedAthleteRecord[];
  photoOptOutAthleteNames: string[];
  isSaving?: boolean;
  onSaveMeetEvent?: (
    input: SaveTeamEventInput
  ) => Promise<{ photoReleaseOptOutNames?: string[] } | void>;
  onOpenImportOfficialResults?: (meet: ScheduledMeetItem) => void;
}

export interface MeetReportRow {
  id: string;
  eventLabel: string;
  kind: 'TRACK' | 'FIELD';
  athleteName: string;
  markDisplay: string;
  sortValue: number;
  isOfficialFat: boolean;
  timingLabel: string;
  detailText: string;
  /** Coach/delegate hand-timed splits merged onto an Official FAT finish row */
  augmentedHandSplitsText?: string;
  isPr?: boolean;
}

/**
 * Merges Coach/Delegate hand-timed splits onto Official FAT finish rows for the same
 * athlete + event so Official FAT finish times are augmented with unofficial hand-timed
 * lap splits in one unified report row.
 */
export function mergeOfficialAndHandTimedRows(rawRows: MeetReportRow[]): MeetReportRow[] {
  const byAthleteEvent = new Map<string, MeetReportRow[]>();
  for (const r of rawRows) {
    const key = `${r.kind}::${r.athleteName.trim().toLowerCase()}::${r.eventLabel.trim().toLowerCase()}`;
    const list = byAthleteEvent.get(key) || [];
    list.push(r);
    byAthleteEvent.set(key, list);
  }

  const merged: MeetReportRow[] = [];
  for (const list of byAthleteEvent.values()) {
    const official = list.find((r) => r.isOfficialFat);
    const handTimed = list.find((r) => !r.isOfficialFat);
    if (official && handTimed && official.kind === 'TRACK') {
      const splitInfo =
        handTimed.detailText || `Hand Finish: ${handTimed.markDisplay}`;
      merged.push({
        ...official,
        augmentedHandSplitsText: splitInfo,
      });
    } else {
      merged.push(...list);
    }
  }
  return merged;
}

export const CoachMeetReportView: React.FC<CoachMeetReportViewProps> = ({
  meet,
  meets,
  onSelectMeet,
  onOpenMobileSwitch,
  activeTeam,
  connectedAthletes,
  photoOptOutAthleteNames,
  isSaving = false,
  onSaveMeetEvent,
  onOpenImportOfficialResults,
}) => {
  const [albumOpen, setAlbumOpen] = useState(false);
  const [albumLabel, setAlbumLabel] = useState(meet?.curatedAlbumLinks?.[0]?.label || '');
  const [albumUrl, setAlbumUrl] = useState(meet?.curatedAlbumLinks?.[0]?.url || '');
  const [albumVisibility, setAlbumVisibility] = useState<'TEAM_AND_FAMILIES_ONLY' | 'PUBLIC_HUB'>(
    meet?.curatedAlbumLinks?.[0]?.visibility || 'TEAM_AND_FAMILIES_ONLY'
  );
  const [photoOptOutAttested, setPhotoOptOutAttested] = useState(false);
  const [albumSavedNotice, setAlbumSavedNotice] = useState<string | null>(null);

  const groupedResults = useMemo(() => {
    if (!meet) return [] as Array<{ eventLabel: string; kind: 'TRACK' | 'FIELD'; rows: MeetReportRow[] }>;
    const rows: MeetReportRow[] = [];
    const seen = new Set<string>();
    const targetDate = meet.date.slice(0, 10);
    const normTitle = meet.title.trim().toLowerCase();

    const matchesMeet = (dateStr?: string, meetName?: string) => {
      if (dateStr && dateStr.slice(0, 10) === targetDate) return true;
      if (meetName && normTitle && meetName.toLowerCase().includes(normTitle.slice(0, 14))) {
        return true;
      }
      return false;
    };

    // Pre-compute best prior marks per (athlete, event) strictly before targetDate for real PR badges
    const priorTrackBestSecs = new Map<string, number>();
    const priorFieldBestMeters = new Map<string, number>();

    const recordPriorTrack = (
      athleteName: string,
      activities: Array<{
        startDateLocal: string;
        movingTimeSecs: number;
        officialRaceData?: {
          eventLabel?: string;
          fatTimeSecs?: number;
          meetName?: string;
        };
      }>
    ) => {
      const normAth = athleteName.trim().toLowerCase();
      for (const act of activities) {
        const race = act.officialRaceData;
        if (!race?.eventLabel) continue;
        const d = (act.startDateLocal || '').slice(0, 10);
        if (!d || d >= targetDate) continue;
        const secs = race.fatTimeSecs || act.movingTimeSecs || 0;
        if (secs <= 0) continue;
        const k = `${normAth}::${race.eventLabel.trim().toLowerCase()}`;
        const prev = priorTrackBestSecs.get(k);
        if (prev === undefined || secs < prev) {
          priorTrackBestSecs.set(k, secs);
        }
      }
    };

    for (const mem of activeTeam?.memberships || []) {
      if (mem.coachRecordedActivities?.length) {
        recordPriorTrack(mem.invitedName, mem.coachRecordedActivities);
      }
    }
    for (const ath of connectedAthletes) {
      if (ath.activities?.length) {
        recordPriorTrack(ath.name, ath.activities);
      }
    }
    for (const log of activeTeam?.fieldMarkLogs || []) {
      const d = (log.date || '').slice(0, 10);
      if (!d || d >= targetDate || log.isNoHeight) continue;
      const m = log.bestWindLegalMeters || (!log.isWindAidedBest ? log.bestMarkMeters : 0) || 0;
      if (m <= 0) continue;
      const k = `${log.athleteName.trim().toLowerCase()}::${log.eventCode.trim().toUpperCase()}`;
      const prev = priorFieldBestMeters.get(k);
      if (prev === undefined || m > prev) {
        priorFieldBestMeters.set(k, m);
      }
    }

    const collectActivities = (athleteName: string, activities: Array<{
      id: string;
      name: string;
      startDateLocal: string;
      movingTimeSecs: number;
      officialRaceData?: {
        eventLabel?: string;
        displayFatTime?: string;
        fatTimeSecs?: number;
        meetName?: string;
        platform?: string;
        lapSplitsSecs?: number[];
        placeFinish?: string;
      };
    }>) => {
      const normAth = athleteName.trim().toLowerCase();
      for (const act of activities) {
        const race = act.officialRaceData;
        if (!race?.eventLabel || !race?.displayFatTime) continue;
        if (!matchesMeet(act.startDateLocal, race.meetName || act.name)) continue;
        const dedupeKey = `${normAth}::${race.eventLabel.toLowerCase()}::${race.displayFatTime}`;
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);

        const isOfficial =
          race.platform !== 'MeetReady Stopwatch' && race.platform !== undefined;
        const splitsText =
          race.lapSplitsSecs && race.lapSplitsSecs.length > 0
            ? `Splits: ${race.lapSplitsSecs.map((s) => formatTrackSplitTime(s)).join(' · ')}`
            : race.placeFinish
              ? `Place: ${race.placeFinish}`
              : '';
        const markSecs = race.fatTimeSecs || act.movingTimeSecs || 9999;
        const priorKey = `${normAth}::${race.eventLabel.trim().toLowerCase()}`;
        const priorBest = priorTrackBestSecs.get(priorKey);
        const isPr = priorBest !== undefined && markSecs > 0 && markSecs < priorBest - 0.005;

        rows.push({
          id: act.id,
          eventLabel: race.eventLabel,
          kind: 'TRACK',
          athleteName,
          markDisplay: race.displayFatTime,
          sortValue: markSecs,
          isOfficialFat: isOfficial,
          timingLabel: isOfficial ? 'FAT' : 'Hand',
          detailText: splitsText,
          ...(isPr ? { isPr: true } : {}),
        });
      }
    };

    for (const mem of activeTeam?.memberships || []) {
      if (mem.coachRecordedActivities?.length) {
        collectActivities(mem.invitedName, mem.coachRecordedActivities);
      }
    }
    for (const ath of connectedAthletes) {
      if (ath.activities?.length) {
        collectActivities(ath.name, ath.activities);
      }
    }

    for (const log of activeTeam?.fieldMarkLogs || []) {
      if (!matchesMeet(log.date, log.meetOrPracticeTitle)) continue;
      const bestMeters = log.bestWindLegalMeters || log.bestMarkMeters || 0;
      const markDisplay = log.isNoHeight
        ? 'NH'
        : bestMeters > 0
          ? formatFieldMarkImperial(bestMeters)
          : 'NM';
      const dedupeKey = `${log.athleteName.toLowerCase()}::${log.eventCode}::${markDisplay}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      const attemptSeries = (log.attempts || [])
        .map((a) =>
          a.outcome === 'FOUL'
            ? 'X'
            : a.outcome === 'PASS'
              ? '-'
              : a.markMeters
                ? formatFieldMarkImperial(a.markMeters)
                : a.barHeightMeters
                  ? formatFieldMarkImperial(a.barHeightMeters)
                  : a.outcome
        )
        .join(', ');

      const priorKey = `${log.athleteName.trim().toLowerCase()}::${log.eventCode.trim().toUpperCase()}`;
      const priorBest = priorFieldBestMeters.get(priorKey);
      const isPr =
        !log.isNoHeight &&
        !log.isWindAidedBest &&
        priorBest !== undefined &&
        bestMeters > priorBest + 0.005;

      rows.push({
        id: log.id,
        eventLabel: log.eventCode,
        kind: 'FIELD',
        athleteName: log.athleteName,
        markDisplay,
        sortValue: bestMeters > 0 ? -bestMeters : 9999,
        isOfficialFat: true,
        timingLabel: log.isWindAidedBest ? 'Wind-Aided' : '',
        detailText: attemptSeries ? `Series: ${attemptSeries}` : '',
        ...(isPr ? { isPr: true } : {}),
      });
    }

    const mergedRows = mergeOfficialAndHandTimedRows(rows);
    const byEvent = new Map<string, { eventLabel: string; kind: 'TRACK' | 'FIELD'; rows: MeetReportRow[] }>();
    for (const r of mergedRows) {
      const key = `${r.kind}::${r.eventLabel.trim().toLowerCase()}`;
      const existing = byEvent.get(key);
      if (existing) {
        existing.rows.push(r);
      } else {
        byEvent.set(key, { eventLabel: r.eventLabel, kind: r.kind, rows: [r] });
      }
    }

    const catalogRank = new Map(
      ALL_MEET_DAY_EVENTS.map((spec, idx) => [spec.code.toLowerCase(), idx])
    );

    const out = Array.from(byEvent.values());
    for (const grp of out) {
      grp.rows.sort((a, b) => a.sortValue - b.sortValue);
    }
    out.sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'TRACK' ? -1 : 1;
      const ra = catalogRank.get(a.eventLabel.toLowerCase()) ?? 999;
      const rb = catalogRank.get(b.eventLabel.toLowerCase()) ?? 999;
      return ra - rb || a.eventLabel.localeCompare(b.eventLabel);
    });
    return out;
  }, [meet, activeTeam?.memberships, activeTeam?.fieldMarkLogs, connectedAthletes]);

  const handleSavePostMeetAlbum = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!meet || !onSaveMeetEvent || !albumUrl.trim() || !/^https:\/\//i.test(albumUrl.trim())) {
      return;
    }
    const nextLinks: CuratedMeetAlbumLink[] = [
      {
        id: meet.curatedAlbumLinks?.[0]?.id || `alb_${Date.now().toString(36)}`,
        label: albumLabel.trim() || 'Meet Photos',
        url: albumUrl.trim(),
        visibility: albumVisibility,
        addedAt: new Date().toISOString(),
      },
    ];
    await onSaveMeetEvent({
      ...(meet.eventId ? { eventId: meet.eventId } : {}),
      eventType: 'MEET',
      title: meet.title,
      date: meet.date,
      ...(meet.locationName ? { locationName: meet.locationName } : {}),
      ...(meet.busMode ? { busMode: meet.busMode } : {}),
      ...(meet.busDepartureTime ? { busDepartureTime: meet.busDepartureTime } : {}),
      ...(meet.busReturnTime ? { busReturnTime: meet.busReturnTime } : {}),
      ...(meet.liveResultsUrl ? { liveResultsUrl: meet.liveResultsUrl } : {}),
      ...(meet.meetHostingMode ? { meetHostingMode: meet.meetHostingMode } : {}),
      ...(meet.coachAreaSignOffs ? { coachAreaSignOffs: meet.coachAreaSignOffs } : {}),
      visibilityScope: meet.visibilityScope || 'PUBLIC_HUB',
      curatedAlbumLinks: nextLinks,
      ...(photoOptOutAttested ? { photoOptOutAttested: true } : {}),
    });
    setAlbumSavedNotice('Saved post-meet photo album link.');
    setAlbumOpen(false);
  };

  if (!meet) {
    return (
      <section className="rounded-2xl liquid-glass p-6 text-center text-sm text-ap-muted dark:text-ap-muted-dark">
        Select or schedule a meet to view its results report.
      </section>
    );
  }

  return (
    <div data-testid="coach-meet-report-view" className="space-y-4">
      <section className="rounded-2xl liquid-glass p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2.5">
          {/* Desktop (md+) header with Meet <select> switcher when multiple meets exist */}
          <div className="hidden md:flex flex-wrap items-center gap-2.5 min-w-0">
            <Trophy className="w-5 h-5 ap-text-brand shrink-0" />
            {meets && meets.length > 1 && onSelectMeet ? (
              <select
                aria-label="Select meet report"
                data-testid="meet-report-meet-select"
                value={meet.id}
                onChange={(e) => onSelectMeet(e.target.value)}
                className="min-h-[40px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 text-base font-extrabold text-ap-ink dark:text-ap-chalk max-w-full cursor-pointer"
              >
                {meets.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title} · {formatMeetShortDate(m.date)}
                  </option>
                ))}
              </select>
            ) : (
              <>
                <h2 className="text-lg font-extrabold text-ap-ink dark:text-ap-chalk">
                  Meet Report · {meet.title}
                </h2>
                <span className="px-2.5 py-0.5 rounded-full font-mono text-xs font-bold ap-card-inset">
                  {formatMeetShortDate(meet.date)}
                </span>
              </>
            )}
          </div>

          {/* Mobile (< md) single unified Meet Report header */}
          <div className="md:hidden min-w-0 flex-1">
            <h2 className="text-base font-extrabold tracking-tight text-ap-ink dark:text-ap-chalk truncate">
              {meet.title}
            </h2>
            <div className="text-xs text-ap-muted dark:text-ap-muted-dark truncate">
              Meet Report · {formatMeetShortDate(meet.date)}
            </div>
          </div>

          {onOpenMobileSwitch && (
            <button
              type="button"
              data-testid="mobile-meets-tools-btn"
              onClick={onOpenMobileSwitch}
              className="md:hidden ap-btn-secondary rounded-full !min-h-[44px] px-3 text-xs font-semibold inline-flex items-center gap-1 shrink-0 whitespace-nowrap cursor-pointer"
            >
              <span>Switch</span>
              <ChevronDown className="w-3.5 h-3.5 ap-text-brand shrink-0" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenImportOfficialResults && (
            <button
              type="button"
              data-testid="meet-report-import-official-btn"
              onClick={() => onOpenImportOfficialResults(meet)}
              className="ap-btn-primary rounded-full !min-h-[44px] sm:!min-h-[38px] px-4 text-xs font-bold cursor-pointer"
            >
              Import Official
            </button>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="ap-btn-secondary rounded-full !min-h-[44px] sm:!min-h-[38px] px-3.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ClipboardText className="w-3.5 h-3.5" />
            <span>Print</span>
          </button>
          {onSaveMeetEvent && (
            <button
              type="button"
              data-testid="meet-report-add-album-btn"
              onClick={() => setAlbumOpen((v) => !v)}
              className="ap-btn-secondary rounded-full !min-h-[44px] sm:!min-h-[38px] px-3.5 text-xs font-semibold cursor-pointer"
            >
              Photos
            </button>
          )}
          {meet.curatedAlbumLinks?.map((alb) => (
            <a
              key={alb.id}
              href={alb.url}
              target="_blank"
              rel="noopener noreferrer"
              className="mr-action-quiet rounded-full inline-flex items-center gap-1 text-xs font-semibold ap-text-brand min-h-[44px] sm:min-h-[30px]"
            >
              <span>{alb.label || 'Meet Photos'}</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          ))}
        </div>

        {albumSavedNotice && (
          <div role="status" className="text-xs font-semibold ap-text-brand flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4" />
            <span>{albumSavedNotice}</span>
          </div>
        )}

        {albumOpen && (
          <form
            onSubmit={(e) => void handleSavePostMeetAlbum(e)}
            className="rounded-xl ap-card-inset p-3.5 space-y-2.5 text-xs"
          >
            <div className="font-bold text-ap-ink dark:text-ap-chalk">
              Link Post-Meet Photo Album (Google Photos, SmugMug, etc.)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                value={albumLabel}
                onChange={(e) => setAlbumLabel(e.target.value)}
                placeholder="Album title (e.g. Valley Classic Photos)"
                className="min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5"
              />
              <input
                type="url"
                required
                value={albumUrl}
                onChange={(e) => setAlbumUrl(e.target.value)}
                placeholder="https://photos.app.goo.gl/..."
                className="min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5 font-mono"
              />
              <select
                value={albumVisibility}
                onChange={(e) =>
                  setAlbumVisibility(e.target.value as 'TEAM_AND_FAMILIES_ONLY' | 'PUBLIC_HUB')
                }
                className="min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2"
              >
                <option value="TEAM_AND_FAMILIES_ONLY">Team &amp; Families Only</option>
                <option value="PUBLIC_HUB">Public Hub</option>
              </select>
            </div>
            {albumVisibility === 'PUBLIC_HUB' && photoOptOutAthleteNames.length > 0 && (
              <div
                role="alert"
                data-testid="event-photo-optout-warning"
                className="rounded-xl px-3 py-2 font-semibold ap-status-caution space-y-2"
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    FERPA Photo Opt-Out Active for {photoOptOutAthleteNames.join(', ')}. Keep album on
                    Team &amp; Families or exclude those athletes before publishing.
                  </span>
                </div>
                <label className="flex items-start gap-2 cursor-pointer text-2xs font-medium pl-6">
                  <input
                    type="checkbox"
                    data-testid="event-photo-optout-attest-checkbox"
                    checked={photoOptOutAttested}
                    onChange={(e) => setPhotoOptOutAttested(e.target.checked)}
                    className="mt-0.5 rounded"
                  />
                  <span>
                    I attest that the opted-out student(s) listed above are excluded from this public photo album.
                  </span>
                </label>
              </div>
            )}
            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={isSaving}
                className="ap-btn-primary rounded-full !min-h-[44px] sm:!min-h-[36px] px-4 text-xs font-bold cursor-pointer"
              >
                Save Photo Album
              </button>
              <button
                type="button"
                onClick={() => setAlbumOpen(false)}
                className="mr-action-quiet rounded-full !min-h-[44px] sm:!min-h-[36px] px-3 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </section>

      {groupedResults.length === 0 ? (
        <section className="rounded-2xl liquid-glass p-6 text-center space-y-2">
          <div className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk">
            No Results Recorded for {meet.title} Yet
          </div>
          <p className="text-xs text-ap-muted dark:text-ap-muted-dark max-w-md mx-auto">
            Time races or record field attempts on Meet Day, or import official results from Athletic.net after the meet.
          </p>
        </section>
      ) : (
        <div className="space-y-4">
          {groupedResults.map((group) => (
            <section
              key={group.eventLabel}
              className="rounded-2xl liquid-glass overflow-hidden"
            >
              <div className="px-4 py-2.5 border-b-2 border-ap-ink dark:border-ap-chalk/40 flex items-center justify-between">
                <h3 className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk">
                  {group.eventLabel}
                </h3>
                <span className="font-mono text-2xs text-ap-muted dark:text-ap-muted-dark">
                  {group.rows.length} result{group.rows.length === 1 ? '' : 's'}
                </span>
              </div>
              <div className="divide-y divide-ap-frame/15 dark:divide-ap-edge-dark text-sm">
                {group.rows.map((r, idx) => (
                  <div
                    key={r.id}
                    className="px-4 py-2.5 flex flex-wrap items-center gap-3"
                  >
                    <span className="font-mono text-xs font-bold text-ap-muted dark:text-ap-muted-dark w-6">
                      {idx + 1}.
                    </span>
                    <span className="font-bold text-ap-ink dark:text-ap-chalk min-w-[140px]">
                      {r.athleteName}
                    </span>
                    <span className="font-mono tabular-nums text-base font-black text-ap-ink dark:text-ap-chalk">
                      {r.markDisplay}
                    </span>
                    {r.isPr && (
                      <span
                        data-testid="meet-report-pr-badge"
                        className="px-2 py-0.5 rounded-full font-mono text-2xs font-black uppercase bg-emerald-700 text-white dark:bg-ap-volt dark:text-ap-volt-ink"
                      >
                        PR
                      </span>
                    )}
                    {r.timingLabel && (
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-2xs font-bold ${
                          r.isOfficialFat
                            ? 'bg-[var(--ap-school-accent-tint)] ap-text-brand'
                            : 'ap-card-inset text-ap-muted dark:text-ap-muted-dark'
                        }`}
                      >
                        {r.timingLabel}
                      </span>
                    )}
                    {r.detailText && (
                      <span className="font-mono text-xs text-ap-muted dark:text-ap-muted-dark">
                        {r.detailText}
                      </span>
                    )}
                    {r.augmentedHandSplitsText && (
                      <span
                        data-testid="meet-report-augmented-splits"
                        className="w-full pl-9 text-xs font-mono text-ap-muted dark:text-ap-muted-dark flex flex-wrap items-center gap-1.5"
                      >
                        <span className="px-2 py-0.5 rounded-full ap-card-inset text-2xs font-bold text-ap-ink dark:text-ap-chalk">
                          Splits:
                        </span>
                        <span>{r.augmentedHandSplitsText.replace(/^Splits:\s*/i, '')}</span>
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
};
