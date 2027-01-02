import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Plus, RotateCcw, ShareNetwork, X } from '../icons/PhosphorIcons';
import type { AthleteGearItem, AthleteProfile, DistanceUnit, UnifiedActivity } from '../../types';
import { computeBiomechanicsAndGearTrends } from '../../physiology/retrospectivePerformanceEngine';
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
import { formatDistance } from '../../utils/formatters';

export interface BiomechanicsAndGearTrendsPanelProps {
  activities: UnifiedActivity[];
  gearItems?: AthleteGearItem[];
  athleteName?: string;
  primarySport?: AthleteProfile['primarySport'];
  distanceUnit: DistanceUnit;
  onSaveGearItems?: (items: AthleteGearItem[]) => void | Promise<void>;
  inBentoCard?: boolean;
}

export const BiomechanicsAndGearTrendsPanel: React.FC<BiomechanicsAndGearTrendsPanelProps> = ({
  activities,
  gearItems = [],
  athleteName = 'Athlete',
  primarySport,
  distanceUnit,
  onSaveGearItems,
  inBentoCard = false,
}) => {
  const [hovCad, setHovCad] = useState<number | null>(null);
  const [hovDur, setHovDur] = useState<number | null>(null);
  const [showManageGear, setShowManageGear] = useState(false);
  const [showShareCard, setShowShareCard] = useState(false);
  const [showBiomechDetails, setShowBiomechDetails] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Compact Bikes editor state (for Cycling/Triathlon/Hybrid or athletes who already have bikes)
  const [isBikeFormOpen, setIsBikeFormOpen] = useState(false);
  const [bikeName, setBikeName] = useState('');
  const [bikeBrand, setBikeBrand] = useState('');
  const [bikeBaselineInput, setBikeBaselineInput] = useState('0');
  const [bikePrimary, setBikePrimary] = useState(false);

  const data = useMemo(
    () => computeBiomechanicsAndGearTrends(activities, gearItems, { distanceUnit }),
    [activities, gearItems, distanceUnit]
  );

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
  const totalDistLabel = Math.round(
    shoes.reduce((s, r) => s + r.distanceMeters, 0) / unitFactor
  ).toLocaleString();

  const avgCadenceHeadline = useMemo(() => {
    if (data.cadenceByPaceBuckets.length === 0) return null;
    const totalN = data.cadenceByPaceBuckets.reduce((s, c) => s + c.sampleCount, 0);
    if (totalN === 0) return null;
    const weighted = data.cadenceByPaceBuckets.reduce((s, c) => s + c.avgCadenceSpm * c.sampleCount, 0);
    return Math.round(weighted / totalN);
  }, [data.cadenceByPaceBuckets]);

  const latestDriftHeadline = useMemo(() => {
    if (data.durabilityByQuarter.length === 0) return null;
    return data.durabilityByQuarter[data.durabilityByQuarter.length - 1].medianDecouplingPct;
  }, [data.durabilityByQuarter]);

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
      caption: `${activeCount} pairs · ${totalDistLabel} ${distanceUnit} logged on ${MEETREADY_INSTAGRAM_HANDLE} #MeetReady`,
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

  const renderMiniLine = (
    points: Array<{ label: string; value: number; detail: string }>,
    strokeClass: string,
    fillClass: string,
    unit: string,
    hovIdx: number | null,
    setHov: (i: number | null) => void
  ) => {
    if (points.length < 2) {
      return (
        <div className="py-4 text-xs text-[#57544D] dark:text-[#A39E93] tabular-nums">
          {points.length === 1
            ? `${points[0].label}: ${points[0].detail} — log more varied runs to plot a curve.`
            : 'Insufficient samples yet.'}
        </div>
      );
    }
    const vals = points.map((p) => p.value);
    const span = Math.max(...vals) - Math.min(...vals);
    if (span === 0) {
      return (
        <div className="py-4 text-xs text-[#57544D] dark:text-[#A39E93] tabular-nums">
          Steady at <strong>{vals[0]}{unit}</strong> across {points.length} buckets.
        </div>
      );
    }
    const minV = Math.floor(Math.min(...vals) - 2);
    const maxV = Math.ceil(Math.max(...vals) + 2);
    const W = 320;
    const H = 128;
    const pL = 40;
    const pR = 12;
    const pT = 14;
    const pB = 24;
    const pw = W - pL - pR;
    const ph = H - pT - pB;
    const xOf = (i: number) => pL + (i / Math.max(1, points.length - 1)) * pw;
    const yOf = (v: number) => pT + ph - ((v - minV) / Math.max(1, maxV - minV)) * ph;
    const d = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(p.value).toFixed(1)}`).join(' ');
    const hov = hovIdx !== null ? points[hovIdx] : null;
    return (
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block" onMouseLeave={() => setHov(null)}>
          {[minV, (minV + maxV) / 2, maxV].map((tk, idx) => (
            <g key={idx}>
              <line x1={pL} y1={yOf(tk)} x2={W - pR} y2={yOf(tk)} stroke="currentColor" className="text-[#E2DDD1] dark:text-[#2C312E]" />
              <text x={pL - 5} y={yOf(tk) + 4} textAnchor="end" fontSize="11" className="fill-[#57544D] dark:fill-[#A39E93] tabular-nums">
                {Math.round(tk)}{unit}
              </text>
            </g>
          ))}
          <path d={d} fill="none" className={strokeClass} strokeWidth={2.2} />
          {points.map((p, i) => (
            <g key={p.label} className="cursor-pointer" onMouseEnter={() => setHov(i)}>
              <circle cx={xOf(i)} cy={yOf(p.value)} r={hovIdx === i ? 5 : 3.4} className={fillClass} stroke="#F6F3EC" strokeWidth={1.2} />
              <text x={xOf(i)} y={H - 5} textAnchor="middle" fontSize="11" className="fill-[#57544D] dark:fill-[#A39E93] tabular-nums">
                {p.label}
              </text>
            </g>
          ))}
        </svg>
        {hov && (
          <div className="pointer-events-none absolute right-0 top-0 rounded-[4px] bg-[#121413] text-[#F6F3EC] px-2 py-1 text-[11px] font-mono tabular-nums shadow-md">
            {hov.label}: {hov.detail}
          </div>
        )}
      </div>
    );
  };

  return (
    <section
      data-testid="biomechanics-and-gear-panel"
      className={inBentoCard ? 'flex flex-col h-full justify-between space-y-3' : 'py-4 space-y-4'}
    >
      {/* Primary Footwear Efficiency Header with Manage Gear + Share */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-baseline gap-2">
            <h3 className="text-[13.5px] font-extrabold text-[#121413] dark:text-[#F6F3EC]">
              Footwear Efficiency
            </h3>
            <span className="text-[11px] font-mono text-[#57544D] dark:text-[#A39E93]">
              vs. baseline EF
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            {onSaveGearItems && (
              <button
                type="button"
                data-testid="progress-manage-gear-btn"
                aria-expanded={showManageGear}
                onClick={() => {
                  setShowManageGear((v) => !v);
                  if (!showManageGear) setShowShareCard(false);
                }}
                className="min-h-[44px] sm:min-h-[30px] px-3 rounded-full border border-[#CFC9BC] dark:border-[#2C312E] text-[11.5px] font-bold text-[#121413] dark:text-[#F6F3EC] hover:bg-[#EDE9DF] dark:hover:bg-[#1E2220] whitespace-nowrap cursor-pointer"
              >
                {showManageGear ? 'Done' : 'Manage Gear'}
              </button>
            )}
            {shoes.length > 0 && (
              <button
                type="button"
                data-testid="share-year-in-shoes-btn"
                aria-label="Share Year in Shoes"
                aria-expanded={showShareCard}
                onClick={() => {
                  setShareNote(null);
                  setShowShareCard((v) => !v);
                  if (!showShareCard) setShowManageGear(false);
                }}
                className="min-h-[44px] min-w-[44px] sm:min-h-[30px] sm:min-w-[30px] px-2 rounded-full border border-[#CFC9BC] dark:border-[#2C312E] text-[#121413] dark:text-[#F6F3EC] hover:bg-[#EDE9DF] dark:hover:bg-[#1E2220] inline-flex items-center justify-center cursor-pointer"
              >
                <ShareNetwork className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Consolidated Footwear Table */}
        {data.footwearRows.length === 0 ? (
          <div className="py-5 text-xs text-[#57544D] dark:text-[#A39E93] border-y border-[#CFC9BC] dark:border-[#2C312E]">
            No shoes tracked yet. Tap <strong>Manage Gear</strong> to add trainers, racers, or track spikes.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[12px] border-collapse">
              <thead>
                <tr className="text-left text-[11px] font-bold text-[#57544D] dark:text-[#A39E93] border-b-[1.5px] border-[#121413] dark:border-[#F6F3EC]">
                  <th className="py-1.5 pr-3">Model</th>
                  <th className="py-1.5 pr-3">Wear</th>
                  <th className="py-1.5 pr-3 text-right">Runs</th>
                  <th className="py-1.5 pr-3 text-right">EF Δ</th>
                  <th className="py-1.5 text-right">State</th>
                </tr>
              </thead>
              <tbody>
                {data.footwearRows.map((row) => (
                  <tr key={row.gearId} className="border-b border-black/[0.08] dark:border-white/[0.08] last:border-none">
                    <td className="py-2 pr-3 font-bold text-[#121413] dark:text-[#F6F3EC] whitespace-nowrap">
                      {row.name}
                    </td>
                    <td className="py-2 pr-3 whitespace-nowrap tabular-nums text-[11px]">
                      <span className="inline-block w-14 h-1.5 rounded-full bg-[#EDE9DF] dark:bg-[#242826] mr-2 align-middle overflow-hidden">
                        <span
                          className="block h-full rounded-full"
                          style={{
                            width: `${Math.min(100, row.wearPct)}%`,
                            backgroundColor: row.wearPct >= 82 ? '#B83A24' : row.wearPct >= 65 ? '#D97706' : '#1E4D36',
                          }}
                        />
                      </span>
                      {formatDistance(row.distanceMeters, distanceUnit, 0)}
                      {row.maxRecommendedMeters > 0 ? (
                        <span className="text-[#57544D] dark:text-[#A39E93]">
                          /{Math.round(row.maxRecommendedMeters / unitFactor)}
                        </span>
                      ) : null}
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums whitespace-nowrap">{row.runCount}</td>
                    <td
                      className={`py-2 pr-3 text-right font-bold tabular-nums whitespace-nowrap ${
                        row.efDeltaPct === null
                          ? 'text-[#57544D]'
                          : row.efDeltaPct >= 0
                            ? 'text-[#1E4D36] dark:text-[#86EFAC]'
                            : 'text-[#9E2E1A] dark:text-[#F07A65]'
                      }`}
                    >
                      {row.efDeltaPct === null ? '—' : `${row.efDeltaPct >= 0 ? '+' : ''}${row.efDeltaPct.toFixed(1)}%`}
                    </td>
                    <td className="py-2 text-right whitespace-nowrap">
                      <span
                        className={`inline-block whitespace-nowrap px-2 py-0.5 rounded-full font-mono text-[11px] font-bold border ${
                          row.status === 'RACE_PRIME'
                            ? 'border-[#A9CBB8] bg-[#E4EFE9] dark:bg-[#1E4D36]/35 text-[#1E4D36] dark:text-[#86EFAC]'
                            : row.status === 'RETIRE_SOON'
                              ? 'border-[#DCA69B] bg-[#F7E8E4] dark:bg-[#B83A24]/25 text-[#9E2E1A] dark:text-[#F6B8AC]'
                              : 'border-[#CFC9BC] dark:border-[#2C312E] text-[#57544D] dark:text-[#A39E93]'
                        }`}
                      >
                        {row.status === 'RACE_PRIME'
                          ? 'Race'
                          : row.status === 'RETIRE_SOON'
                            ? 'Retire soon'
                            : row.status === 'RETIRED'
                              ? 'Retired'
                              : 'Active'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Inline Manage Gear Panel */}
        {showManageGear && onSaveGearItems && (
          <div
            data-testid="progress-manage-gear-panel"
            className="p-3.5 rounded-xl bg-[#EDE9DF]/70 dark:bg-[#1A1D1B] border border-[#CFC9BC] dark:border-[#2C312E] space-y-4"
          >
            <p className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] bg-[#FDFCF9]/80 dark:bg-[#121413]/70 border border-[#CFC9BC] dark:border-[#2C312E] rounded-lg px-3 py-2">
              Strava gear mileage syncs one-way into MeetReady. Shoes, spikes, and custom limits added here stay preserved across syncs.
            </p>
            <ShoeSpikeClosetSection
              gearItems={gearItems}
              activities={activities}
              distanceUnit={distanceUnit}
              onSaveGearItems={onSaveGearItems}
            />

            {showBikesManager && (
              <div className="pt-3 border-t border-[#CFC9BC] dark:border-[#2C312E] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-bold text-[#121413] dark:text-[#F6F3EC]">
                    Bikes &amp; Cycling Hardware
                  </h4>
                  <button
                    type="button"
                    onClick={() => setIsBikeFormOpen((p) => !p)}
                    className="min-h-[36px] px-3 rounded-lg border border-[#CFC9BC] dark:border-[#2C312E] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isBikeFormOpen ? 'Cancel' : 'Add Bike'}</span>
                  </button>
                </div>
                {isBikeFormOpen && (
                  <form
                    onSubmit={handleAddBike}
                    className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-end"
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
                        className="w-full min-h-[38px] px-2.5 rounded-lg border border-[#CFC9BC] dark:border-[#2C312E] bg-white dark:bg-[#121413] text-xs"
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
                        className="w-full min-h-[38px] px-2.5 rounded-lg border border-[#CFC9BC] dark:border-[#2C312E] bg-white dark:bg-[#121413] text-xs"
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
                        className="w-full min-h-[38px] px-2.5 rounded-lg border border-[#CFC9BC] dark:border-[#2C312E] bg-white dark:bg-[#121413] font-mono text-xs tabular-nums"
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
                        className="min-h-[38px] px-4 rounded-lg bg-[#121413] dark:bg-[#F6F3EC] text-[#F6F3EC] dark:text-[#121413] text-xs font-bold cursor-pointer"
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
                        className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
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

        {/* 9:16 Year in Shoes Share Card Preview */}
        {showShareCard && (
          <div
            data-testid="shoe-share-preview"
            className="p-3.5 rounded-xl bg-[#EDE9DF] dark:bg-[#1A1D1B] border border-[#CFC9BC] dark:border-[#2C312E] flex flex-col sm:flex-row items-center gap-4"
          >
            <canvas
              ref={canvasRef}
              className="w-[128px] aspect-[9/16] rounded-md shadow-xl border border-black/15 shrink-0"
            />
            <div className="flex-1 space-y-2 text-center sm:text-left">
              <div className="flex items-center justify-between gap-2">
                <strong className="text-xs font-extrabold">9:16 Year in Shoes Card</strong>
                <button
                  type="button"
                  aria-label="Close shoe share card"
                  onClick={() => setShowShareCard(false)}
                  className="min-h-[30px] min-w-[30px] rounded-full border border-[#CFC9BC] dark:border-[#2C312E] inline-flex items-center justify-center cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <p className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93]">
                Tags {MEETREADY_INSTAGRAM_HANDLE}
              </p>
              <div className="flex flex-wrap justify-center sm:justify-start gap-2">
                <button
                  type="button"
                  onClick={() => void handleDownload()}
                  className="min-h-[38px] px-3 rounded-lg bg-[#121413] dark:bg-[#F6F3EC] text-[#F6F3EC] dark:text-[#121413] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>PNG</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleShareIg()}
                  className="min-h-[38px] px-3 rounded-lg bg-[#B83A24] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ShareNetwork className="w-3.5 h-3.5" />
                  <span>Share IG</span>
                </button>
              </div>
              {shareNote && (
                <p className="font-mono text-[11px] text-[#1E4D36] dark:text-[#D8FF2A]">{shareNote}</p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Compact Cadence & Durability Footer Strip (expandable for curves) */}
      <div className="pt-2.5 border-t border-[#CFC9BC] dark:border-[#2C312E] space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] font-mono tabular-nums">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[#57544D] dark:text-[#A39E93]">
            <span>
              Cadence{' '}
              <strong className="text-[#121413] dark:text-[#F6F3EC]">
                {avgCadenceHeadline ? `${avgCadenceHeadline} spm` : '—'}
              </strong>
            </span>
            <span>
              Pa:HR Drift{' '}
              <strong className="text-[#121413] dark:text-[#F6F3EC]">
                {latestDriftHeadline !== null ? `${latestDriftHeadline.toFixed(1)}%` : '—'}
              </strong>
            </span>
            <span className="hidden sm:inline">n={data.longRunSampleCount} long</span>
          </div>
          <button
            type="button"
            aria-expanded={showBiomechDetails}
            onClick={() => setShowBiomechDetails((v) => !v)}
            className="min-h-[34px] sm:min-h-[24px] font-sans text-[11.5px] font-bold text-[#B83A24] dark:text-[#D8FF2A] hover:underline whitespace-nowrap cursor-pointer"
          >
            {showBiomechDetails ? 'Hide curves' : 'Cadence & Drift →'}
          </button>
        </div>

        {showBiomechDetails && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div>
              <div className="text-[11px] font-bold mb-1 text-[#121413] dark:text-[#F6F3EC]">Cadence vs. Pace</div>
              {renderMiniLine(
                data.cadenceByPaceBuckets.map((c) => ({
                  label: c.bucketLabel,
                  value: c.avgCadenceSpm,
                  detail: `${c.avgCadenceSpm} spm${c.avgStrideMeters ? ` · ${c.avgStrideMeters}m` : ''} (n=${c.sampleCount})`,
                })),
                'stroke-[#121413] dark:stroke-[#F6F3EC]',
                'fill-[#121413] dark:fill-[#F6F3EC]',
                '',
                hovCad,
                setHovCad
              )}
            </div>
            <div>
              <div className="text-[11px] font-bold mb-1 text-[#121413] dark:text-[#F6F3EC]">Decoupling (Pa:HR)</div>
              {renderMiniLine(
                data.durabilityByQuarter.map((d) => ({
                  label: d.quarterLabel,
                  value: d.medianDecouplingPct,
                  detail: `${d.medianDecouplingPct.toFixed(1)}% (n=${d.sampleCount})`,
                })),
                'stroke-[#1E4D36] dark:stroke-[#34D399]',
                'fill-[#1E4D36] dark:fill-[#34D399]',
                '%',
                hovDur,
                setHovDur
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
