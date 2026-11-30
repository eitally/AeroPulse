import React, { useMemo, useState } from 'react';
import { formatFieldMarkImperial, parseFieldMarkToMeters } from '../../physiology/fieldEventsEngine';
import type { MeetDayQueueItem } from '../../utils/meetDayScheduleHelpers';
import { ActionTooltip } from '../ui/ActionTooltip';

export interface MeetDayFieldInstrumentsProps {
  item: MeetDayQueueItem;
  onVoiceTranscriptParsed?: (parsedText: string) => void;
}

const VERTICAL_CODES = new Set(['HJ', 'PV']);

/**
 * Parses natural spoken trackside phrases like "21 feet 6 inches", "21' 4.5", "6.55 meters", or "foul".
 */
export function parseSpokenFieldMark(rawTranscript: string): string | null {
  const s = rawTranscript.trim().toLowerCase();
  if (!s) return null;
  if (/\bfoul\b/.test(s)) return 'FOUL';
  if (/\bpass\b/.test(s)) return 'PASS';
  const ftIn = s.match(/(\d{1,3})\s*(?:feet|foot|ft|')\s*(?:(\d{1,2}(?:\.\d+)?)\s*(?:inches|inch|in|")?)?/i);
  if (ftIn) {
    const ft = ftIn[1];
    const inches = ftIn[2] || '0';
    return `${ft}' ${inches}"`;
  }
  const metric = s.match(/(\d{1,2}\.\d{1,2})\s*(?:meters?|m\b)?/i);
  if (metric) return `${metric[1]}m`;
  return null;
}

export const MeetDayFieldInstruments: React.FC<MeetDayFieldInstrumentsProps> = ({
  item,
  onVoiceTranscriptParsed,
}) => {
  const isVertical = VERTICAL_CODES.has(item.eventCode.toUpperCase());
  const [barStepOffset, setBarStepOffset] = useState<number>(0);
  const [listening, setListening] = useState<boolean>(false);
  const [voiceStatus, setVoiceStatus] = useState<string | null>(null);

  const seedMetersList = useMemo(
    () =>
      item.athletes
        .map((a) => ({
          name: a.name,
          meters: a.seedMark ? parseFieldMarkToMeters(a.seedMark) : null,
          seedMark: a.seedMark || '',
        }))
        .filter((x): x is { name: string; meters: number; seedMark: string } => x.meters !== null),
    [item.athletes]
  );

  const handleVoiceDictate = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
      };
    };
    const Rec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Rec) {
      setVoiceStatus('Voice entry requires Chrome/Safari Speech Recognition — type directly in Trial 1–3 below.');
      return;
    }
    try {
      const rec = new Rec();
      rec.lang = 'en-US';
      rec.interimResults = false;
      setListening(true);
      setVoiceStatus('Listening… say e.g. "21 feet 6 inches" or "foul"');
      rec.onresult = (ev) => {
        const transcript = ev.results?.[0]?.[0]?.transcript || '';
        const parsed = parseSpokenFieldMark(transcript);
        if (parsed) {
          setVoiceStatus(`Heard "${transcript}" → ${parsed}`);
          onVoiceTranscriptParsed?.(parsed);
        } else {
          setVoiceStatus(`Heard "${transcript}" — enter mark directly in Trial 1–3 below.`);
        }
      };
      rec.onerror = () => {
        setListening(false);
        setVoiceStatus('Could not capture voice audio — enter mark directly below.');
      };
      rec.onend = () => setListening(false);
      rec.start();
    } catch {
      setListening(false);
    }
  };

  if (isVertical) {
    const baseMeters =
      seedMetersList.length > 0
        ? Math.max(1.2, Math.min(...seedMetersList.map((s) => s.meters)) - 0.15)
        : item.eventCode === 'PV'
          ? 3.35
          : 1.52;
    const stepMeters = item.eventCode === 'PV' ? 0.1524 : 0.0508; // 6" PV, 2" HJ
    const heights = [0, 1, 2, 3].map((i) => baseMeters + i * stepMeters);
    const activeIdx = Math.max(0, Math.min(3, barStepOffset));
    const barY = 92 - activeIdx * 20;

    return (
      <div
        data-testid="meet-day-vertical-crossbar-svg"
        className="rounded-xl bg-white dark:bg-ap-carbon border border-ap-frame/15 dark:border-ap-edge-dark p-3.5 space-y-2.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
              Crossbar &amp; Standards Visualizer
            </div>
            <div className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk">
              Active Bar: <span className="font-mono">{formatFieldMarkImperial(heights[activeIdx])}</span>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <ActionTooltip tip="Raise the crossbar progression to the next standard height (2 in for High Jump, 6 in for Pole Vault).">
              <button
                type="button"
                onClick={() => setBarStepOffset((v) => Math.min(3, v + 1))}
                className="ap-btn-primary !min-h-[34px] px-3 text-xs font-bold cursor-pointer"
              >
                Raise Bar ↑
              </button>
            </ActionTooltip>
            <ActionTooltip tip="Reset crossbar height visualizer back to the opening height.">
              <button
                type="button"
                onClick={() => setBarStepOffset(0)}
                className="ap-btn-secondary !min-h-[34px] px-2.5 text-xs font-semibold cursor-pointer"
              >
                Reset
              </button>
            </ActionTooltip>
          </div>
        </div>

        <svg viewBox="0 0 420 116" className="w-full h-auto block" role="img" aria-label="Crossbar height visualizer">
          <rect x="74" y="100" width="272" height="12" rx="4" fill="var(--ap-inset-bg)" stroke="var(--ap-card-border)" />
          <line x1="90" y1="14" x2="90" y2="102" stroke="currentColor" strokeWidth="2.5" />
          <line x1="330" y1="14" x2="330" y2="102" stroke="currentColor" strokeWidth="2.5" />
          {heights.map((h, i) => {
            const y = 92 - i * 20;
            return (
              <g key={i}>
                <line x1="80" y1={y} x2="90" y2={y} stroke="currentColor" strokeOpacity="0.4" strokeWidth="1.5" />
                <text
                  x="74"
                  y={y + 3}
                  textAnchor="end"
                  fill={i === activeIdx ? 'var(--ap-school-accent)' : 'currentColor'}
                  fillOpacity={i === activeIdx ? 1 : 0.6}
                  fontSize="10"
                  fontWeight={i === activeIdx ? '800' : '600'}
                  fontFamily="monospace"
                >
                  {formatFieldMarkImperial(h)}
                </text>
              </g>
            );
          })}
          <line
            x1="90"
            y1={barY}
            x2="330"
            y2={barY}
            stroke="var(--ap-school-accent)"
            strokeWidth="4"
            strokeLinecap="round"
          />
          <text
            x="210"
            y={barY - 7}
            textAnchor="middle"
            fill="var(--ap-school-accent)"
            fontSize="10"
            fontWeight="800"
            fontFamily="monospace"
          >
            BAR · {formatFieldMarkImperial(heights[activeIdx])}
          </text>
        </svg>
      </div>
    );
  }

  // Horizontal Jumps & Throws Runway / Sector SVG
  const maxSeed = seedMetersList.length > 0 ? Math.max(...seedMetersList.map((s) => s.meters)) : 6.5;
  const minDomain = Math.max(0, maxSeed * 0.78);
  const maxDomain = maxSeed * 1.12;
  const toX = (m: number) =>
    70 + ((Math.max(minDomain, Math.min(maxDomain, m)) - minDomain) / Math.max(0.1, maxDomain - minDomain)) * 310;

  return (
    <div
      data-testid="meet-day-pit-sector-svg"
      className="rounded-xl bg-white dark:bg-ap-carbon border border-ap-frame/15 dark:border-ap-edge-dark p-3.5 space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
            Flight Runway &amp; Seed Reference
          </div>
          <div className="text-xs text-ap-muted dark:text-ap-muted-dark">
            Every attempt (Trial 1–6) saves below with wind-legal &amp; PR tracking.
          </div>
        </div>
        <ActionTooltip tip="Speak a jump or throw mark hands-free (e.g. '21 feet 6 inches' or 'foul') to auto-fill the attempt.">
          <button
            type="button"
            data-testid="field-voice-dictate-btn"
            onClick={handleVoiceDictate}
            className="ap-btn-secondary !min-h-[34px] px-3 text-xs font-semibold cursor-pointer"
          >
            {listening ? 'Listening…' : 'Dictate Mark'}
          </button>
        </ActionTooltip>
      </div>

      {voiceStatus && (
        <div role="status" className="text-2xs font-mono ap-text-brand font-semibold">
          {voiceStatus}
        </div>
      )}

      <svg viewBox="0 0 420 106" className="w-full h-auto block" role="img" aria-label="Field runway and seed marker visualizer">
        <rect x="0" y="28" width="54" height="48" fill="var(--ap-inset-bg)" />
        <rect x="54" y="28" width="10" height="48" fill="#FFFFFF" stroke="currentColor" strokeWidth="1.5" />
        <rect x="66" y="16" width="336" height="72" rx="8" fill="var(--ap-inset-bg)" stroke="var(--ap-card-border)" />
        {seedMetersList.slice(0, 4).map((s, idx) => {
          const x = toX(s.meters);
          const y = 32 + idx * 16;
          return (
            <g key={s.name}>
              <line
                x1={x}
                y1="16"
                x2={x}
                y2="88"
                stroke="var(--ap-school-accent)"
                strokeOpacity={idx === 0 ? 0.7 : 0.25}
                strokeWidth="1.2"
                strokeDasharray="3 3"
              />
              <circle cx={x} cy={y} r="4.5" fill={idx === 0 ? 'var(--ap-school-accent)' : 'currentColor'} />
              <text x={x + 8} y={y + 3} fill="currentColor" fontSize="9.5" fontWeight="700" fontFamily="monospace">
                {s.name.split(' ')[0]} · {s.seedMark}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};
