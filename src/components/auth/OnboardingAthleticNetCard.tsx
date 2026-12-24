import React, { useState } from 'react';
import { CheckCircle2, ChevronDown, ClipboardPaste, Globe, Trophy } from '../icons/PhosphorIcons';
import {
  parseOfficialResultsTextDeterministically,
  type ParsedOfficialRaceCandidate,
} from '../../utils/officialRaceSynthesizer';
import { getSavedIntervalsHeaders } from '../../utils/telemetryStorage';

export const ONBOARDING_IMPORTED_RACES_KEY = 'thresh_onboarding_imported_races_v1';

interface OnboardingAthleticNetCardProps {
  onApplyBestSeedMark: (seedEventId: string, timeClock: string) => void;
}

function mapEventToSeedId(eventLabel: string): string {
  const low = eventLabel.toLowerCase();
  if (/5000|5k|5,000/.test(low)) return '5k';
  if (/3200|3000|2\s*mi/.test(low)) return '3200m';
  if (/1600|1500|mile/.test(low)) return '1600m';
  if (/800/.test(low)) return '800m';
  if (/400/.test(low)) return '400m';
  if (/10k|10000/.test(low)) return '10k';
  return '5k';
}

export const OnboardingAthleticNetCard: React.FC<OnboardingAthleticNetCardProps> = ({
  onApplyBestSeedMark,
}) => {
  const [profileUrl, setProfileUrl] = useState('');
  const [pasteOpen, setPasteOpen] = useState(false);
  const [rawPaste, setRawPaste] = useState('');
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [importedRaces, setImportedRaces] = useState<ParsedOfficialRaceCandidate[]>([]);

  const applyExtractedCandidates = (candidates: ParsedOfficialRaceCandidate[]) => {
    setImportedRaces(candidates);
    try {
      localStorage.setItem(ONBOARDING_IMPORTED_RACES_KEY, JSON.stringify(candidates.slice(0, 25)));
    } catch {
      // ignore storage quota errors
    }
    const distancePriority = ['1600m', '1 Mile', '5000m', '5K', '3200m', '800m', '3000m'];
    const preferred =
      distancePriority
        .map((ev) => candidates.find((c) => c.eventLabel.toLowerCase().includes(ev.toLowerCase())))
        .find(Boolean) || candidates[0];
    if (preferred) {
      onApplyBestSeedMark(mapEventToSeedId(preferred.eventLabel), preferred.displayFatTime);
      setStatusMsg(
        `Imported ${candidates.length} mark${candidates.length > 1 ? 's' : ''} — calibrated paces from ${preferred.eventLabel} (${preferred.displayFatTime}).`
      );
    }
  };

  const handleFetchProfileUrl = async () => {
    const clean = profileUrl.trim();
    if (!clean) return;
    // Validate https:// allowlist for supported timing platforms before hitting backend
    const ALLOWED_HOSTS = ['athletic.net', 'tfrrs.org', 'milesplit.com', 'runsignup.com'];
    let validUrl = false;
    try {
      const parsed = new URL(clean);
      const host = parsed.hostname.toLowerCase();
      validUrl =
        parsed.protocol === 'https:' &&
        ALLOWED_HOSTS.some((d) => host === d || host.endsWith(`.${d}`));
    } catch {
      validUrl = false;
    }
    if (!validUrl) {
      setPasteOpen(true);
      setStatusMsg(
        'Enter an https:// Athletic.net, TFRRS, MileSplit, or RunSignup profile URL — or paste your results below.'
      );
      return;
    }
    setLoading(true);
    setStatusMsg(null);
    try {
      const resp = await fetch('/api/races/parse', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...getSavedIntervalsHeaders(),
        },
        body: JSON.stringify({ url: clean, forceDeterministic: true }),
      });
      const data = await resp.json().catch(() => ({}));
      const rawList = Array.isArray(data?.races)
        ? data.races
        : Array.isArray(data?.candidates)
          ? data.candidates
          : [];
      const candidates: ParsedOfficialRaceCandidate[] = rawList
        .filter((r: Record<string, unknown>) => r && Number(r.fatTimeSecs) > 0)
        .map((r: Record<string, unknown>) => {
          const secs = Number(r.fatTimeSecs);
          const mins = Math.floor(secs / 60);
          const rem = (secs % 60).toFixed(2).padStart(5, '0');
          return {
            ...(r as unknown as ParsedOfficialRaceCandidate),
            eventLabel: String(r.eventLabel || '1600m'),
            eventDistanceMeters: Number(r.eventDistanceMeters) || 1600,
            fatTimeSecs: secs,
            displayFatTime:
              typeof r.displayFatTime === 'string' && r.displayFatTime
                ? r.displayFatTime
                : mins > 0
                  ? `${mins}:${rem}`
                  : secs.toFixed(2),
          };
        });
      if (resp.ok && candidates.length > 0) {
        applyExtractedCandidates(candidates);
      } else {
        setPasteOpen(true);
        setStatusMsg(
          'Athletic.net blocked automated fetch — open your profile, copy your results table, and paste below.'
        );
      }
    } catch {
      setPasteOpen(true);
      setStatusMsg('Paste your Athletic.net results rows below for instant offline parsing.');
    } finally {
      setLoading(false);
    }
  };

  const handleParsePaste = () => {
    const parsed = parseOfficialResultsTextDeterministically(rawPaste);
    if (parsed.length === 0) {
      setStatusMsg('No race times found — paste rows like "1600m 4:32.40" or "5000m 16:18.2".');
      return;
    }
    applyExtractedCandidates(parsed);
    setPasteOpen(false);
  };

  return (
    <details
      data-testid="onboarding-athleticnet-card"
      className="bg-[var(--mr-wb-inset)] rounded-2xl px-3 py-1.5 sm:px-3.5 sm:py-1.5 group"
    >
      <summary className="cursor-pointer list-none flex items-center justify-between gap-2 min-h-[44px] sm:min-h-[34px] select-none">
        <span className="flex items-center gap-2 min-w-0">
          <Trophy className="w-4 h-4 ap-text-brand shrink-0" />
          <span className="text-xs sm:text-sm font-bold text-ap-ink dark:text-ap-chalk truncate">
            Import past race times <span className="font-normal text-ap-muted dark:text-ap-muted-dark">(optional)</span>
          </span>
        </span>
        <ChevronDown className="w-4 h-4 text-ap-muted dark:text-ap-muted-dark transition-transform group-open:rotate-180 shrink-0" />
      </summary>

      <div className="pt-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-2xs font-semibold text-ap-muted dark:text-ap-muted-dark">
            From Athletic.net, TFRRS, MileSplit, or paste results
          </span>
          <button
            type="button"
            onClick={() => setPasteOpen((prev) => !prev)}
            className="mr-action-quiet !min-h-[44px] sm:!min-h-[30px] !px-2.5 text-xs font-semibold ap-text-brand inline-flex items-center gap-1 cursor-pointer"
          >
            <ClipboardPaste className="w-3.5 h-3.5" />
            <span>{pasteOpen ? 'Hide Paste' : 'Paste Results'}</span>
          </button>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="url"
            data-testid="onboarding-athleticnet-url-input"
            value={profileUrl}
            onChange={(e) => setProfileUrl(e.target.value)}
            placeholder="https://www.athletic.net/athlete/.../track-and-field/"
            aria-label="Athletic.net or TFRRS profile URL"
            className="flex-1 min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 py-1.5 text-xs text-ap-ink dark:text-ap-chalk"
          />
          <button
            type="button"
            data-testid="onboarding-athleticnet-fetch-btn"
            disabled={loading || !profileUrl.trim()}
            onClick={() => void handleFetchProfileUrl()}
            className="ap-btn-secondary !min-h-[44px] sm:!min-h-[38px] !px-3.5 text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
          >
            <Globe className="w-3.5 h-3.5" />
            <span>{loading ? 'Importing…' : 'Import PRs'}</span>
          </button>
        </div>

        {pasteOpen && (
          <div className="space-y-2 pt-1">
            <textarea
              rows={3}
              data-testid="onboarding-athleticnet-paste-textarea"
              value={rawPaste}
              onChange={(e) => setRawPaste(e.target.value)}
              placeholder="Paste copied Athletic.net results (e.g. 1600m 4:34.12 · 3200m 9:54.80 · 5K 16:22.4)..."
              className="w-full rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 py-2 text-xs text-ap-ink dark:text-ap-chalk"
            />
            <button
              type="button"
              data-testid="onboarding-athleticnet-parse-btn"
              disabled={!rawPaste.trim()}
              onClick={handleParsePaste}
              className="ap-btn-primary !min-h-[44px] sm:!min-h-[38px] !px-3.5 text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              Extract PRs &amp; Calibrate Paces
            </button>
          </div>
        )}

        {statusMsg && (
          <div
            data-testid="onboarding-athleticnet-status"
            className={`rounded-xl px-3 py-2 text-xs flex items-center gap-2 ${
              importedRaces.length > 0 ? 'ap-status-prime' : 'ap-status-info'
            }`}
          >
            {importedRaces.length > 0 && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
            <span>{statusMsg}</span>
          </div>
        )}
      </div>
    </details>
  );
};
