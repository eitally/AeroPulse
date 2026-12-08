import React from 'react';
import { formatTrackMark } from '../../physiology/scholasticEngine';

interface TracksideChuteQueueBarProps {
  chuteQueueSecs: number[];
  onClearChuteQueue: () => void;
}

/** Finish-order chute queue strip rendered above the runner deck when chute taps exist. */
export const TracksideChuteQueueBar: React.FC<TracksideChuteQueueBarProps> = ({
  chuteQueueSecs,
  onClearChuteQueue,
}) => {
  if (chuteQueueSecs.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5 pt-1">
      <span className="text-2xs font-mono font-bold uppercase text-ap-cobalt dark:text-ap-volt">
        Finish Order Queue — Tap next runner in line:
      </span>
      {chuteQueueSecs.map((ts, idx) => (
        <span
          key={`${ts}-${idx}`}
          data-testid={`chute-pill-${idx}`}
          className={`px-2 py-0.5 rounded-lg font-mono text-xs font-bold tabular-nums ${
            idx === 0
              ? 'bg-[#121413] text-ap-volt border border-ap-clay dark:border-ap-volt'
              : 'ap-card-inset text-ap-muted dark:text-ap-muted-dark'
          }`}
        >
          #{idx + 1} · {formatTrackMark(ts, 2)}
        </span>
      ))}
      <button
        type="button"
        onClick={onClearChuteQueue}
        className="min-h-[44px] sm:min-h-[36px] px-2.5 rounded-lg ap-card-inset text-2xs font-semibold text-ap-muted dark:text-ap-muted-dark cursor-pointer ml-auto"
      >
        Clear Queue
      </button>
    </div>
  );
};

interface TracksideHeatAbortBannerProps {
  advisoryNote: string;
  hadleySumF?: number | null;
}

/** High heat+humidity Hadley Index advisory banner inside the trackside stopwatch deck. */
export const TracksideHeatAbortBanner: React.FC<TracksideHeatAbortBannerProps> = ({
  advisoryNote,
  hadleySumF,
}) => (
  <div
    data-testid="stopwatch-heat-abort-banner"
    role="alert"
    className="rounded-xl ap-status-strained px-3 py-2 text-xs font-semibold flex flex-wrap items-center justify-between gap-2"
  >
    <span>{advisoryNote}</span>
    <span className="font-mono text-2xs uppercase tracking-wider px-2 py-0.5 rounded bg-black/15">
      Heat + Humidity Alert (Hadley Index {Math.round(hadleySumF ?? 0)})
    </span>
  </div>
);
