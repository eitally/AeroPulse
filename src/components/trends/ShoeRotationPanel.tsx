import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Plus, RotateCcw, ShareNetwork, X } from '../icons/PhosphorIcons';
import type { AthleteGearItem, AthleteProfile, DistanceUnit, UnifiedActivity } from '../../types';
import { computeShoeRotationIntelligence } from '../../physiology/shoeIntelligenceEngine';
import { ShoeSpikeClosetSection } from '../goals/ShoeSpikeClosetSection';
import {
  computeGearClosetSummaries,
  displayUnitInputToMeters,
  formatGearDistanceValue,
  readSavedActivityQuickLogs,
  setPrimaryGearItem,
  toggleRetireGearItem,
  upsertGearItem,
} from '../../utils/gearClosetUtils';
import { getLocalDateIso } from '../../physiology/stravaLoadCalibration';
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
  primarySport?: AthleteProfile['primarySport'];
  onSaveGearItems?: (items: AthleteGearItem[]) => void | Promise<void>;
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
  gearItems = [],
  athleteName,
  distanceUnit,
  primarySport,
  onSaveGearItems,
}) => {
  const [showShareCard, setShowShareCard] = useState(false);
  const [showManageGear, setShowManageGear] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Compact Bikes editor state (shown when Cycling/Triathlon/Hybrid or athlete already has bikes)
  const [isBikeFormOpen, setIsBikeFormOpen] = useState(false);
  const [bikeName, setBikeName] = useState('');
  const [bikeBrand, setBikeBrand] = useState('');
  const [bikeBaselineInput, setBikeBaselineInput] = useState('0');
  const [bikePrimary, setBikePrimary] = useState(false);

  const shoes = useMemo(
    () => computeShoeRotationIntelligence(activities, gearItems, distanceUnit),
    [activities, gearItems, distanceUnit]
  );

  const bikeSummaries = useMemo(
    () =>
      computeGearClosetSummaries(
        gearItems.filter((g) => g.type === 'BIKE'),
        activities,
        readSavedActivityQuickLogs()
      ),
    [gearItems, activities]
  );
  const showBikesManager =
    primarySport === 'Cycling' ||
    primarySport === 'Triathlon' ||
    primarySport === 'Hybrid' ||
    bikeSummaries.length > 0;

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

  const handleAddBike = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveGearItems || !bikeName.trim()) return;
    const baselineMeters = displayUnitInputToMeters(bikeBaselineInput, distanceUnit);
    const nextBike: AthleteGearItem = {
      id: `bike-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: bikeName.trim(),
      brand: bikeBrand.trim() || undefined,
      type: 'BIKE',
      distanceMeters: baselineMeters,
      maxRecommendedMeters: distanceUnit === 'mi' ? 16093440 : 16000000,
      purchaseDate: getLocalDateIso(),
      primary: bikePrimary || bikeSummaries.length === 0,
      retired: false,
    };
    await onSaveGearItems(upsertGearItem(gearItems, nextBike));
    setBikeName('');
    setBikeBrand('');
    setBikeBaselineInput('0');
    setBikePrimary(false);
    setIsBikeFormOpen(false);
  };

  return (
    <section
      data-testid="shoe-rotation-panel"
      className="pt-6 border-t border-[#CFC9BC] dark:border-[#2C312E] space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 className="font-sans text-xl sm:text-2xl font-extrabold tracking-tight">
            Shoe rotation{shoes.length > 0 ? ` · ${activeCount} active` : ''}
          </h2>
          {shoes.length > 0 && (
            <span className="font-mono text-xs text-[#57544D] dark:text-[#A39E93] tabular-nums">
              {totalMi} {distanceUnit} logged
            </span>
          )}
        </div>
        {onSaveGearItems && (
          <button
            type="button"
            data-testid="progress-manage-gear-btn"
            aria-expanded={showManageGear}
            onClick={() => setShowManageGear((v) => !v)}
            className="min-h-[40px] sm:min-h-[34px] px-3.5 rounded-lg border border-[#CFC9BC] dark:border-[#2C312E] text-xs font-bold cursor-pointer hover:bg-[#EDE9DF] dark:hover:bg-[#1E2220]"
          >
            {showManageGear ? 'Done' : 'Manage Gear'}
          </button>
        )}
      </div>

      {shoes.length === 0 ? (
        <p className="py-4 text-xs text-[#57544D] dark:text-[#A39E93] border-t border-b border-[#CFC9BC] dark:border-[#2C312E]">
          No shoes tracked yet. Tap <strong>Manage Gear</strong> to add trainers, racers, or track spikes.
        </p>
      ) : (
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
      )}

      {showManageGear && onSaveGearItems && (
        <div
          data-testid="progress-manage-gear-panel"
          className="p-4 rounded-xl bg-[#EDE9DF]/60 dark:bg-[#1A1D1B] border border-[#CFC9BC] dark:border-[#2C312E] space-y-5"
        >
          <ShoeSpikeClosetSection
            gearItems={gearItems}
            activities={activities}
            distanceUnit={distanceUnit}
            onSaveGearItems={onSaveGearItems}
          />

          {showBikesManager && (
            <div className="pt-4 border-t border-[#CFC9BC] dark:border-[#2C312E] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#121413] dark:text-[#F6F3EC]">
                  Bikes &amp; Cycling Hardware
                </h3>
                <button
                  type="button"
                  onClick={() => setIsBikeFormOpen((p) => !p)}
                  className="min-h-[38px] px-3 rounded-lg border border-[#CFC9BC] dark:border-[#2C312E] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isBikeFormOpen ? 'Cancel' : 'Add Bike'}</span>
                </button>
              </div>
              {isBikeFormOpen && (
                <form
                  onSubmit={handleAddBike}
                  className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 items-end"
                >
                  <label className="space-y-1 block">
                    <span className="text-[11px] font-mono uppercase text-[#57544D] dark:text-[#A39E93]">
                      Model *
                    </span>
                    <input
                      type="text"
                      required
                      value={bikeName}
                      onChange={(e) => setBikeName(e.target.value)}
                      placeholder="e.g. Tarmac SL8"
                      className="w-full min-h-[40px] px-2.5 rounded-lg border border-[#CFC9BC] dark:border-[#2C312E] bg-white dark:bg-[#121413] text-xs"
                    />
                  </label>
                  <label className="space-y-1 block">
                    <span className="text-[11px] font-mono uppercase text-[#57544D] dark:text-[#A39E93]">
                      Brand
                    </span>
                    <input
                      type="text"
                      value={bikeBrand}
                      onChange={(e) => setBikeBrand(e.target.value)}
                      placeholder="Specialized..."
                      className="w-full min-h-[40px] px-2.5 rounded-lg border border-[#CFC9BC] dark:border-[#2C312E] bg-white dark:bg-[#121413] text-xs"
                    />
                  </label>
                  <label className="space-y-1 block">
                    <span className="text-[11px] font-mono uppercase text-[#57544D] dark:text-[#A39E93]">
                      Start ({distanceUnit})
                    </span>
                    <input
                      type="number"
                      min={0}
                      value={bikeBaselineInput}
                      onChange={(e) => setBikeBaselineInput(e.target.value)}
                      className="w-full min-h-[40px] px-2.5 rounded-lg border border-[#CFC9BC] dark:border-[#2C312E] bg-white dark:bg-[#121413] font-mono text-xs tabular-nums"
                    />
                  </label>
                  <div className="flex items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={bikePrimary}
                        onChange={(e) => setBikePrimary(e.target.checked)}
                      />
                      <span>Default</span>
                    </label>
                    <button
                      type="submit"
                      className="min-h-[40px] px-4 rounded-lg bg-[#121413] dark:bg-[#F6F3EC] text-[#F6F3EC] dark:text-[#121413] text-xs font-bold cursor-pointer"
                    >
                      Save
                    </button>
                  </div>
                </form>
              )}
              {bikeSummaries.length > 0 && (
                <div className="divide-y divide-[#CFC9BC] dark:divide-[#2C312E] border-t border-b border-[#CFC9BC] dark:border-[#2C312E]">
                  {bikeSummaries.map(({ item, totalMeters }) => (
                    <div
                      key={item.id}
                      className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <span className="font-bold">
                        {item.name}
                        {item.retired ? ' (Retired)' : item.primary ? ' · Default' : ''}
                      </span>
                      <div className="flex items-center gap-2 font-mono tabular-nums">
                        <span>
                          {formatGearDistanceValue(totalMeters, distanceUnit)} {distanceUnit}
                        </span>
                        {!item.retired && !item.primary && (
                          <button
                            type="button"
                            onClick={() => void onSaveGearItems(setPrimaryGearItem(gearItems, item.id))}
                            className="px-2 py-1 rounded border border-[#CFC9BC] dark:border-[#2C312E] font-sans text-[11px] font-semibold cursor-pointer"
                          >
                            Default
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            void onSaveGearItems(
                              toggleRetireGearItem(gearItems, item.id, getLocalDateIso())
                            )
                          }
                          className="px-2 py-1 rounded border border-[#CFC9BC] dark:border-[#2C312E] font-sans text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>{item.retired ? 'Restore' : 'Retire'}</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {shoes.length > 0 && (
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
      )}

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
