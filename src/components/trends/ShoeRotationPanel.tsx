import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, ShareNetwork, X } from '../icons/PhosphorIcons';
import type { AthleteGearItem, DistanceUnit, UnifiedActivity } from '../../types';
import { computeShoeRotationIntelligence } from '../../physiology/shoeIntelligenceEngine';
import {
  buildCuratedShareSummary,
  downloadBlob,
  exportCanvasAsPngBlob,
  MEETREADY_INSTAGRAM_HANDLE,
  shareCanvasForInstagram,
} from '../../utils/shareStudioCurator';
import {
  ensureShareStudioFontsReady,
  renderShoeRotationCard,
} from '../../utils/shareStudioCanvasEngine';

export interface ShoeRotationPanelProps {
  activities: UnifiedActivity[];
  gearItems?: AthleteGearItem[];
  athleteName: string;
  distanceUnit: DistanceUnit;
}

const FlatShoeIcon: React.FC = () => (
  <svg
    viewBox="0 0 48 28"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    className="w-10 h-6 shrink-0 opacity-85"
    aria-hidden="true"
  >
    <path d="M5 20 L8 9 L17 13 L26 11 L41 18 C43 19 43 22 40 22 L7 22 C5 22 4 21 5 20 Z" />
    <path d="M5 19 L42 19" />
  </svg>
);

export const ShoeRotationPanel: React.FC<ShoeRotationPanelProps> = ({
  activities,
  gearItems,
  athleteName,
  distanceUnit,
}) => {
  const [showShareCard, setShowShareCard] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const shoes = useMemo(
    () => computeShoeRotationIntelligence(activities, gearItems, distanceUnit),
    [activities, gearItems, distanceUnit]
  );

  const summary = useMemo(
    () =>
      buildCuratedShareSummary({
        athleteName,
        allActivities: activities,
        periodActivities: activities,
        periodLabel: String(new Date().getFullYear()),
        periodShortTag: String(new Date().getFullYear()),
        distanceUnit,
      }),
    [athleteName, activities, distanceUnit]
  );

  useEffect(() => {
    if (!showShareCard) return;
    let active = true;
    void ensureShareStudioFontsReady().then(() => {
      if (active && canvasRef.current) {
        renderShoeRotationCard(canvasRef.current, shoes, summary, { includeIgTag: true });
      }
    });
    return () => {
      active = false;
    };
  }, [showShareCard, shoes, summary]);

  if (shoes.length === 0) return null;

  const unitFactor = distanceUnit === 'km' ? 1000 : 1609.344;
  const activeCount = shoes.filter((s) => !s.isRetired).length;
  const totalMi = Math.round(shoes.reduce((s, r) => s + r.distanceMeters, 0) / unitFactor).toLocaleString();

  const handleDownload = async () => {
    if (!canvasRef.current) return;
    const blob = await exportCanvasAsPngBlob(canvasRef.current);
    downloadBlob(blob, `meetready-year-in-shoes-${new Date().getFullYear()}.png`);
    setShareNote('9:16 Year in Shoes PNG saved.');
  };

  const handleShareIg = async () => {
    if (!canvasRef.current) return;
    const res = await shareCanvasForInstagram(canvasRef.current, {
      filename: `meetready-year-in-shoes-${new Date().getFullYear()}.png`,
      caption: `${activeCount} pairs · ${totalMi} ${distanceUnit} logged on ${MEETREADY_INSTAGRAM_HANDLE} #MeetReady`,
      title: 'Year in Shoes · MeetReady',
      preferWebShare: true,
    });
    if (res.method === 'DOWNLOADED') {
      setShareNote(`Saved & copied ${MEETREADY_INSTAGRAM_HANDLE} caption.`);
    }
  };

  return (
    <section
      data-testid="shoe-rotation-panel"
      className="pt-6 border-t border-[#CFC9BC] dark:border-[#2C312E] space-y-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-sans text-xl sm:text-2xl font-extrabold tracking-tight">
          Shoe rotation · {activeCount} active
        </h2>
        <span className="font-mono text-xs text-[#57544D] dark:text-[#A39E93] tabular-nums">
          {totalMi} {distanceUnit} logged
        </span>
      </div>

      <div className="divide-y divide-[#CFC9BC] dark:divide-[#2C312E] border-t border-b border-[#CFC9BC] dark:border-[#2C312E]">
        {shoes.slice(0, 6).map((shoe) => {
          const curDist = Math.round(shoe.distanceMeters / unitFactor);
          const maxDist = Math.round(shoe.maxRecommendedMeters / unitFactor);
          const barColor = shoe.retireSoon
            ? '#B83A24'
            : shoe.isFastestPair
              ? '#1E4D36'
              : shoe.isTrail
                ? '#0D9488'
                : '#121413';
          return (
            <div
              key={shoe.gearId}
              className="py-4 grid grid-cols-12 items-center gap-3"
            >
              <div className="col-span-12 sm:col-span-4 flex items-center gap-3 min-w-0">
                <FlatShoeIcon />
                <span className="text-sm font-bold truncate">{shoe.name}</span>
              </div>

              <div className="col-span-7 sm:col-span-4 flex items-center gap-3">
                <div className="flex-1 h-2 rounded-full bg-[#E2DDD1] dark:bg-[#2C312E] overflow-hidden">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.min(100, Math.max(4, shoe.wearPct))}%`,
                      backgroundColor: barColor,
                    }}
                  />
                </div>
                <span className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums whitespace-nowrap">
                  {curDist} / {maxDist} {distanceUnit}
                </span>
              </div>

              <div
                className={`col-span-5 sm:col-span-4 text-right font-mono text-xs tabular-nums ${
                  shoe.retireSoon
                    ? 'font-bold text-[#B83A24] dark:text-[#F07A65]'
                    : shoe.isFastestPair
                      ? 'font-bold text-[#1E4D36] dark:text-[#86EFAC]'
                      : 'text-[#57544D] dark:text-[#A39E93]'
                }`}
              >
                {shoe.efficiencyNote}
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex justify-end">
        <button
          type="button"
          data-testid="share-year-in-shoes-btn"
          onClick={() => {
            setShareNote(null);
            setShowShareCard((v) => !v);
          }}
          className="min-h-[44px] px-5 rounded-lg bg-[#B83A24] hover:bg-[#9E2E1A] text-white text-xs font-bold cursor-pointer"
        >
          Share Year in Shoes →
        </button>
      </div>

      {showShareCard && (
        <div
          data-testid="shoe-share-preview"
          className="p-4 rounded-xl bg-[#EDE9DF] dark:bg-[#1A1D1B] border border-[#CFC9BC] dark:border-[#2C312E] flex flex-col sm:flex-row items-center gap-5"
        >
          <canvas
            ref={canvasRef}
            className="w-[170px] aspect-[9/16] rounded-md shadow-xl border border-black/15 shrink-0"
          />
          <div className="flex-1 space-y-2.5 text-center sm:text-left">
            <div className="flex items-center justify-between gap-2">
              <strong className="text-sm font-extrabold">9:16 Year in Shoes Card</strong>
              <button
                type="button"
                aria-label="Close shoe share card"
                onClick={() => setShowShareCard(false)}
                className="min-h-[34px] min-w-[34px] rounded-full border border-[#CFC9BC] dark:border-[#2C312E] inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <p className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93]">
              Ready for Instagram Stories &amp; Strava photo posts · tags {MEETREADY_INSTAGRAM_HANDLE}
            </p>
            <div className="flex flex-wrap justify-center sm:justify-start gap-2">
              <button
                type="button"
                onClick={() => void handleDownload()}
                className="min-h-[44px] px-4 rounded-lg bg-[#121413] dark:bg-[#F6F3EC] text-[#F6F3EC] dark:text-[#121413] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download PNG</span>
              </button>
              <button
                type="button"
                onClick={() => void handleShareIg()}
                className="min-h-[44px] px-4 rounded-lg bg-[#B83A24] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ShareNetwork className="w-3.5 h-3.5" />
                <span>Share to IG</span>
              </button>
            </div>
            {shareNote && (
              <p className="font-mono text-[11px] text-[#1E4D36] dark:text-[#D8FF2A]">{shareNote}</p>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
