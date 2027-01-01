import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  RotateCcw,
  ShareNetwork,
  Upload,
  X,
} from '../icons/PhosphorIcons';
import type {
  AthleteProfile,
  CareerPrDepthRow,
  DistanceUnit,
  FeedCardStyleId,
  MonographModuleId,
  PhotoOverlayStyleId,
  PlannedWorkoutEvent,
  RouteWebPrivacyMode,
  RouteWebStyleId,
  RouteWebTransformConfig,
  ShareStudioPeriodPreset,
  ShareStudioTabId,
  StoryDeckCardId,
  UnifiedActivity,
} from '../../types';
import { useDialogFocusTrap } from '../../hooks/useDialogFocusTrap';
import {
  buildCuratedShareSummary,
  buildInstagramShareCaption,
  exportCanvasAsPngBlob,
  downloadBlob,
  filterActivitiesForSharePeriod,
  MEETREADY_INSTAGRAM_HANDLE,
  MEETREADY_INSTAGRAM_URL,
  shareCanvasForInstagram,
} from '../../utils/shareStudioCurator';
import {
  ensureShareStudioFontsReady,
  renderFeedSummaryCard,
  renderPhotoOverlayCard,
  renderRouteWebPoster,
  renderStoryDeckCard,
} from '../../utils/shareStudioCanvasEngine';
import { ShareStudioPublicLinkPanel } from './ShareStudioPublicLinkPanel';

export interface MonographShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: ShareStudioTabId;
  activities: UnifiedActivity[];
  scopedActivities?: UnifiedActivity[];
  scopeLabel?: string;
  plannedEvents?: PlannedWorkoutEvent[];
  athleteProfile: AthleteProfile;
  distanceUnit: DistanceUnit;
  prRows: CareerPrDepthRow[];
  activeWeeklyStreak: number;
  avgGapLabel: string;
  editionLabel: string;
  totalDistanceMeters: number;
  runCount: number;
  elevGainMeters: number;
  locationLabel?: string;
}

const STUDIO_TABS: Array<{ id: ShareStudioTabId; label: string }> = [
  { id: 'STORY_DECK', label: 'Story Deck' },
  { id: 'PHOTO_STICKER', label: 'Photo & Sticker' },
  { id: 'ROUTE_WEB', label: 'Route Web' },
  { id: 'FEED_CARD', label: 'Feed Card' },
  { id: 'PUBLIC_LINK', label: 'Public Link' },
];

const PERIOD_PRESETS: Array<{ id: ShareStudioPeriodPreset; label: string }> = [
  { id: 'CURRENT_SCOPE', label: 'Current View' },
  { id: 'YTD', label: 'This Year' },
  { id: 'LAST_90D', label: '90 Days' },
  { id: 'LAST_30D', label: '30 Days' },
  { id: 'ALL_TIME', label: 'All Time' },
];

const STORY_CARD_META: Record<StoryDeckCardId, { title: string; sub: string }> = {
  VOLUME_COVER: { title: 'Volume Cover', sub: 'Mondo Clay split + badge' },
  BREAKTHROUGH_PR: { title: 'Breakthrough PR', sub: 'Finish-clock marks' },
  CONSISTENCY: { title: 'Consistency', sub: '52-wk matrix + streak' },
  TRACK_TERRITORY: { title: 'Track & Territory', sub: '400m oval + passport' },
};

const PHOTO_STYLE_OPTIONS: Array<{ id: PhotoOverlayStyleId; label: string; sub: string }> = [
  { id: 'TRACK_MAGAZINE', label: 'Track Cover', sub: 'Photo + bottom scrim' },
  { id: 'TRAIL_ELEVATION', label: 'Trail Elevation', sub: 'Skyline + climb total' },
  { id: 'TRANSPARENT_STICKER', label: 'PNG Sticker', sub: 'Clear backdrop overlay' },
];

const ROUTE_STYLE_OPTIONS: Array<{ id: RouteWebStyleId; label: string; sub: string }> = [
  { id: 'ASPHALT_HEAT', label: 'City Heat Web', sub: 'Track Asphalt · Clay & Volt' },
  { id: 'CHALK_GALLERY', label: 'Gallery Print', sub: 'Stadium Chalk · Fine Ink' },
];

const FEED_STYLE_OPTIONS: Array<{ id: FeedCardStyleId; label: string; sub: string }> = [
  { id: 'NIGHT_TRACK', label: 'Night Track', sub: 'Asphalt · route + PR clock' },
  { id: 'TRACK_CLUB', label: 'Track Club', sub: 'Clay & Chalk · dot matrix' },
];

const MODULE_OPTIONS: Array<{ id: MonographModuleId; label: string; localOnly?: boolean }> = [
  { id: 'pr_chronometer', label: 'PR Marks' },
  { id: 'track_laps', label: 'Track Laps (400m eq)' },
  { id: 'territory', label: 'States & Countries' },
  { id: 'hometown_streets', label: 'Unique Hometown Streets' },
  { id: 'official_placements', label: 'Official Placements' },
  { id: 'plan_compliance', label: 'Plan Compliance %' },
  { id: 'cross_sport', label: 'Cross-Sport & Lift PRs' },
  { id: 'negative_splits', label: 'Negative Splits' },
  { id: 'weather_extremes', label: 'Weather Extremes', localOnly: true },
  { id: 'local_segments', label: 'Segment PRs / KOMs', localOnly: true },
];

const DEFAULT_MODULES: MonographModuleId[] = [
  'pr_chronometer',
  'track_laps',
  'territory',
  'hometown_streets',
  'official_placements',
  'plan_compliance',
  'cross_sport',
  'negative_splits',
];

const DEFAULT_ROUTE_TRANSFORM: RouteWebTransformConfig = {
  privacyMode: 'NONE',
  focusX: 0.5,
  focusY: 0.5,
  radiusFrac: 0.16,
  zoomLevel: 1.75,
};

function slugifyFile(raw: string): string {
  return (
    String(raw || '')
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32) || 'athlete'
  );
}

const InstagramIcon: React.FC<{ className?: string }> = ({ className = 'w-3.5 h-3.5' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
    <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
    <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
  </svg>
);

const MonographShareModalInner: React.FC<Omit<MonographShareModalProps, 'isOpen'>> = ({
  onClose,
  initialTab,
  activities,
  scopedActivities,
  scopeLabel,
  plannedEvents = [],
  athleteProfile,
  distanceUnit,
  locationLabel,
}) => {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const isDraggingMapRef = useRef(false);

  useDialogFocusTrap(true, panelRef, onClose);

  const [activeTab, setActiveTab] = useState<ShareStudioTabId>(initialTab || 'STORY_DECK');
  const [periodPreset, setPeriodPreset] = useState<ShareStudioPeriodPreset>(
    scopedActivities && scopedActivities.length > 0 ? 'CURRENT_SCOPE' : 'YTD'
  );
  const [storyCardId, setStoryCardId] = useState<StoryDeckCardId>('VOLUME_COVER');
  const [photoStyle, setPhotoStyle] = useState<PhotoOverlayStyleId>('TRACK_MAGAZINE');
  const [stickerInk, setStickerInk] = useState<'LIGHT' | 'DARK'>('LIGHT');
  const [uploadedPhotoUrl, setUploadedPhotoUrl] = useState<string | null>(null);
  const [uploadedPhotoImg, setUploadedPhotoImg] = useState<HTMLImageElement | null>(null);
  const [routeStyle, setRouteStyle] = useState<RouteWebStyleId>('ASPHALT_HEAT');
  const [routeTransform, setRouteTransform] =
    useState<RouteWebTransformConfig>(DEFAULT_ROUTE_TRANSFORM);
  const [feedStyle, setFeedStyle] = useState<FeedCardStyleId>('NIGHT_TRACK');
  const [enabledModules, setEnabledModules] = useState<MonographModuleId[]>(DEFAULT_MODULES);
  const [displayName, setDisplayName] = useState<string>(athleteProfile.name || 'Athlete');
  const [locationInput, setLocationInput] = useState<string>(locationLabel || '');
  const [includeIgTag, setIncludeIgTag] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [copiedTag, setCopiedTag] = useState(false);
  const [fontsReadyTick, setFontsReadyTick] = useState(0);

  useEffect(() => {
    let active = true;
    void ensureShareStudioFontsReady().then(() => {
      if (active) setFontsReadyTick((t) => t + 1);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (uploadedPhotoUrl) URL.revokeObjectURL(uploadedPhotoUrl);
    };
  }, [uploadedPhotoUrl]);

  const periodResult = useMemo(
    () =>
      filterActivitiesForSharePeriod(activities, scopedActivities, periodPreset, scopeLabel),
    [activities, scopedActivities, periodPreset, scopeLabel]
  );

  const summary = useMemo(
    () =>
      buildCuratedShareSummary({
        athleteName: displayName,
        locationLabel: locationInput,
        allActivities: activities,
        periodActivities: periodResult.activities,
        periodLabel: periodResult.periodLabel,
        periodShortTag: periodResult.periodShortTag,
        plannedEvents,
        athleteProfile,
        distanceUnit,
        enabledModules,
      }),
    [
      displayName,
      locationInput,
      activities,
      periodResult,
      plannedEvents,
      athleteProfile,
      distanceUnit,
      enabledModules,
    ]
  );

  // Keep selected Story Deck card inside the curated available list
  useEffect(() => {
    if (!summary.availableStoryCards.includes(storyCardId)) {
      setStoryCardId(summary.availableStoryCards[0] || 'VOLUME_COVER');
    }
  }, [summary.availableStoryCards, storyCardId]);

  const drawCanvas = useCallback(
    (canvas: HTMLCanvasElement, forExport: boolean) => {
      if (activeTab === 'STORY_DECK') {
        renderStoryDeckCard(canvas, storyCardId, summary, { includeIgTag });
      } else if (activeTab === 'PHOTO_STICKER') {
        renderPhotoOverlayCard(canvas, photoStyle, summary, uploadedPhotoImg, {
          includeIgTag,
          stickerInk,
        });
      } else if (activeTab === 'ROUTE_WEB') {
        renderRouteWebPoster(canvas, routeStyle, summary, routeTransform, {
          includeIgTag,
          showInteractiveReticle: !forExport && routeTransform.privacyMode !== 'NONE',
        });
      } else if (activeTab === 'FEED_CARD') {
        renderFeedSummaryCard(canvas, feedStyle, summary, { includeIgTag });
      }
    },
    [
      activeTab,
      storyCardId,
      summary,
      includeIgTag,
      photoStyle,
      uploadedPhotoImg,
      stickerInk,
      routeStyle,
      routeTransform,
      feedStyle,
    ]
  );

  useEffect(() => {
    if (activeTab === 'PUBLIC_LINK') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rafId = window.requestAnimationFrame(() => drawCanvas(canvas, false));
    return () => window.cancelAnimationFrame(rafId);
  }, [activeTab, drawCanvas, fontsReadyTick]);

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (uploadedPhotoUrl) URL.revokeObjectURL(uploadedPhotoUrl);
    const nextUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setUploadedPhotoUrl(nextUrl);
      setUploadedPhotoImg(img);
      if (photoStyle === 'TRANSPARENT_STICKER') {
        setPhotoStyle('TRACK_MAGAZINE');
      }
      setActionNotice('Photo loaded locally — never uploaded.');
    };
    img.onerror = () => {
      URL.revokeObjectURL(nextUrl);
      setActionNotice('Could not read that image file.');
    };
    img.src = nextUrl;
    e.target.value = '';
  };

  const handleRemovePhoto = () => {
    if (uploadedPhotoUrl) URL.revokeObjectURL(uploadedPhotoUrl);
    setUploadedPhotoUrl(null);
    setUploadedPhotoImg(null);
  };

  const updateRouteFocusFromPointer = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas || activeTab !== 'ROUTE_WEB' || routeTransform.privacyMode === 'NONE') return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const relX = (clientX - rect.left) / rect.width;
    const relY = (clientY - rect.top) / rect.height;
    // Map area occupies upper ~78% of 4:5 poster (CHALK_GALLERY has inner margin)
    const mapTop = routeStyle === 'CHALK_GALLERY' ? 0.048 : 0;
    const mapBot = routeStyle === 'CHALK_GALLERY' ? 0.778 : 0.79;
    const mapLeft = routeStyle === 'CHALK_GALLERY' ? 0.06 : 0;
    const mapRight = routeStyle === 'CHALK_GALLERY' ? 0.94 : 1;
    const fx = Math.max(0.08, Math.min(0.92, (relX - mapLeft) / (mapRight - mapLeft)));
    const fy = Math.max(0.08, Math.min(0.92, (relY - mapTop) / (mapBot - mapTop)));
    setRouteTransform((prev) => ({ ...prev, focusX: fx, focusY: fy }));
  };

  const activeExportName = () => {
    const slug = slugifyFile(displayName);
    const period = slugifyFile(summary.periodShortTag);
    const sub =
      activeTab === 'STORY_DECK'
        ? storyCardId.toLowerCase()
        : activeTab === 'PHOTO_STICKER'
          ? photoStyle.toLowerCase()
          : activeTab === 'ROUTE_WEB'
            ? routeStyle.toLowerCase()
            : feedStyle.toLowerCase();
    return `meetready-${slug}-${period}-${sub}.png`;
  };

  const renderCleanExportCanvas = async (): Promise<HTMLCanvasElement> => {
    await ensureShareStudioFontsReady();
    const off = document.createElement('canvas');
    drawCanvas(off, true);
    return off;
  };

  const handleDownloadPng = async () => {
    setIsExporting(true);
    setActionNotice(null);
    try {
      const off = await renderCleanExportCanvas();
      const blob = await exportCanvasAsPngBlob(off);
      downloadBlob(blob, activeExportName());
      setActionNotice(
        activeTab === 'PHOTO_STICKER' && photoStyle === 'TRANSPARENT_STICKER'
          ? 'Transparent PNG sticker saved.'
          : 'High-res PNG saved.'
      );
    } catch (err) {
      setActionNotice(err instanceof Error ? err.message : 'PNG export failed.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleShareInstagram = async () => {
    setIsExporting(true);
    setActionNotice(null);
    try {
      const off = await renderCleanExportCanvas();
      const caption = buildInstagramShareCaption(summary);
      const res = await shareCanvasForInstagram(off, {
        filename: activeExportName(),
        caption,
        title: `MeetReady Share Studio · ${summary.periodLabel}`,
        preferWebShare: true,
      });
      if (res.method === 'CANCELLED') return;
      if (res.method === 'NATIVE' || res.method === 'WEB_SHARE') {
        setActionNotice(`Share sheet opened · tag ${MEETREADY_INSTAGRAM_HANDLE}`);
      } else {
        setActionNotice(
          res.captionCopied
            ? `PNG saved & ${MEETREADY_INSTAGRAM_HANDLE} caption copied — post on Instagram!`
            : `PNG saved — tag ${MEETREADY_INSTAGRAM_HANDLE} when posting on Instagram!`
        );
      }
    } catch (err) {
      setActionNotice(err instanceof Error ? err.message : 'Could not prepare Instagram share.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleCopyIgTag = async () => {
    try {
      await navigator.clipboard.writeText(buildInstagramShareCaption(summary));
      setCopiedTag(true);
      setActionNotice(`Copied caption with ${MEETREADY_INSTAGRAM_HANDLE} #MeetReady.`);
      setTimeout(() => setCopiedTag(false), 1800);
    } catch {
      setActionNotice(`Tag ${MEETREADY_INSTAGRAM_HANDLE} #MeetReady on your post.`);
    }
  };

  const handleSyncPublicConfig = useCallback(
    (patch: {
      displayName?: string;
      locationLabel?: string;
      enabledModules?: MonographModuleId[];
    }) => {
      if (patch.displayName) setDisplayName(patch.displayName);
      if (patch.locationLabel) setLocationInput(patch.locationLabel);
      if (patch.enabledModules) setEnabledModules(patch.enabledModules);
    },
    []
  );

  const toggleModule = (modId: MonographModuleId) => {
    setEnabledModules((prev) =>
      prev.includes(modId) ? prev.filter((id) => id !== modId) : [...prev, modId]
    );
  };

  const isPortrait916 = activeTab === 'STORY_DECK' || activeTab === 'PHOTO_STICKER';
  const showCheckerboard = activeTab === 'PHOTO_STICKER' && photoStyle === 'TRANSPARENT_STICKER';
  const activeDeckIdx = Math.max(0, summary.availableStoryCards.indexOf(storyCardId));

  const stepDeck = (delta: number) => {
    const list = summary.availableStoryCards;
    if (list.length <= 1) return;
    const nextIdx = (activeDeckIdx + delta + list.length) % list.length;
    setStoryCardId(list[nextIdx]);
  };

  return (
    <div
      data-testid="monograph-share-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Share Studio"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        ref={panelRef}
        className="w-full max-w-[1080px] max-h-[94vh] overflow-y-auto bg-[#F6F3EC] dark:bg-[#121413] text-[#121413] dark:text-[#F6F3EC] border-2 border-[#121413] dark:border-[#2C312E]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-1 w-full bg-[#B83A24]" />

        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3 border-b border-[#CFC9BC] dark:border-[#2C312E]">
          <div>
            <h2 className="font-sans text-lg font-extrabold tracking-tight leading-none">
              Share Studio
            </h2>
            <p className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] mt-1 tabular-nums">
              Create cards, photo stickers &amp; route posters anytime · tag{' '}
              <a
                href={MEETREADY_INSTAGRAM_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="underline decoration-[#B83A24] underline-offset-2 font-semibold text-[#121413] dark:text-[#D8FF2A]"
              >
                {MEETREADY_INSTAGRAM_HANDLE}
              </a>
            </p>
          </div>
          <button
            type="button"
            data-testid="monograph-share-close"
            onClick={onClose}
            aria-label="Close Share Studio"
            className="min-h-[44px] min-w-[44px] rounded-full inline-flex items-center justify-center border border-[#CFC9BC] dark:border-[#2C312E] hover:bg-[#EDE9DF] dark:hover:bg-[#1E2220] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Studio Format Tabs */}
        <div className="px-4 sm:px-6 pt-3 pb-2.5 border-b border-[#CFC9BC] dark:border-[#2C312E] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-[#FAF8F4] dark:bg-[#161917]">
          <div
            role="tablist"
            aria-label="Share Studio formats"
            className="flex flex-wrap items-center gap-1.5"
          >
            {STUDIO_TABS.map((t) => {
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`share-studio-tab-${t.id.toLowerCase()}`}
                  onClick={() => {
                    setActiveTab(t.id);
                    setActionNotice(null);
                  }}
                  className={`min-h-[44px] sm:min-h-[36px] px-3.5 rounded-full text-xs font-bold cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#121413] dark:bg-[#D8FF2A] text-[#F6F3EC] dark:text-[#121413]'
                      : 'border border-[#CFC9BC] dark:border-[#2C312E] text-[#2C2A26] dark:text-[#D6D1C7] hover:bg-[#EDE9DF] dark:hover:bg-[#242826]'
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>

          {activeTab !== 'PUBLIC_LINK' && (
            <div
              role="group"
              aria-label="Timeframe preset"
              className="flex flex-wrap items-center gap-1"
            >
              {PERIOD_PRESETS.map((p) => {
                const active = periodPreset === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    data-testid={`share-studio-period-${p.id.toLowerCase()}`}
                    aria-pressed={active}
                    onClick={() => setPeriodPreset(p.id)}
                    className={`min-h-[34px] sm:min-h-[30px] px-2.5 rounded-md font-mono text-[11px] font-bold cursor-pointer ${
                      active
                        ? 'bg-[#B83A24] text-white'
                        : 'text-[#57544D] dark:text-[#A39E93] hover:bg-[#EDE9DF] dark:hover:bg-[#242826]'
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {activeTab === 'PUBLIC_LINK' ? (
          <div className="p-5 sm:p-8 max-w-[740px] mx-auto">
            <ShareStudioPublicLinkPanel
              activities={activities}
              plannedEvents={plannedEvents}
              athleteProfile={athleteProfile}
              distanceUnit={distanceUnit}
              enabledModules={enabledModules}
              displayName={displayName}
              locationLabel={locationInput}
              onSyncConfig={handleSyncPublicConfig}
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12">
            {/* Left: Live High-DPI Canvas Preview Stage */}
            <div className="lg:col-span-6 bg-[#EDE9DF] dark:bg-[#0B0D0C] p-4 sm:p-6 flex flex-col items-center justify-center border-b lg:border-b-0 lg:border-r border-[#CFC9BC] dark:border-[#2C312E] gap-3">
              <div
                className={`relative w-full overflow-hidden rounded-md shadow-xl border border-black/20 dark:border-white/10 ${
                  isPortrait916 ? 'max-w-[270px] aspect-[9/16]' : 'max-w-[340px] aspect-[4/5]'
                }`}
                style={
                  showCheckerboard
                    ? {
                        backgroundImage:
                          'linear-gradient(45deg, #242424 25%, transparent 25%), linear-gradient(-45deg, #242424 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #242424 75%), linear-gradient(-45deg, transparent 75%, #242424 75%)',
                        backgroundSize: '20px 20px',
                        backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0px',
                        backgroundColor: '#313131',
                      }
                    : undefined
                }
              >
                <canvas
                  ref={canvasRef}
                  data-testid="share-studio-canvas"
                  onPointerDown={(e) => {
                    if (activeTab === 'ROUTE_WEB' && routeTransform.privacyMode !== 'NONE') {
                      isDraggingMapRef.current = true;
                      e.currentTarget.setPointerCapture?.(e.pointerId);
                      updateRouteFocusFromPointer(e.clientX, e.clientY);
                    }
                  }}
                  onPointerMove={(e) => {
                    if (isDraggingMapRef.current) {
                      updateRouteFocusFromPointer(e.clientX, e.clientY);
                    }
                  }}
                  onPointerUp={() => {
                    isDraggingMapRef.current = false;
                  }}
                  onPointerCancel={() => {
                    isDraggingMapRef.current = false;
                  }}
                  className={`w-full h-full block ${
                    activeTab === 'ROUTE_WEB' && routeTransform.privacyMode !== 'NONE'
                      ? 'cursor-crosshair touch-none'
                      : ''
                  }`}
                />
              </div>

              {/* Story Deck Flip Arrows */}
              {activeTab === 'STORY_DECK' && summary.availableStoryCards.length > 1 && (
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    aria-label="Previous story card"
                    onClick={() => stepDeck(-1)}
                    className="min-h-[40px] min-w-[40px] rounded-full border border-[#121413]/25 dark:border-white/25 inline-flex items-center justify-center cursor-pointer hover:bg-black/5 dark:hover:bg-white/10"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <div className="flex items-center gap-1.5">
                    {summary.availableStoryCards.map((cid) => (
                      <button
                        key={cid}
                        type="button"
                        aria-label={`Show ${STORY_CARD_META[cid].title}`}
                        onClick={() => setStoryCardId(cid)}
                        className={`h-2 rounded-full transition-all cursor-pointer ${
                          cid === storyCardId
                            ? 'w-6 bg-[#B83A24] dark:bg-[#D8FF2A]'
                            : 'w-2 bg-[#121413]/25 dark:bg-white/30'
                        }`}
                      />
                    ))}
                  </div>
                  <button
                    type="button"
                    aria-label="Next story card"
                    onClick={() => stepDeck(1)}
                    className="min-h-[40px] min-w-[40px] rounded-full border border-[#121413]/25 dark:border-white/25 inline-flex items-center justify-center cursor-pointer hover:bg-black/5 dark:hover:bg-white/10"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Primary Export & Instagram Share Dock */}
              <div className="w-full max-w-[380px] space-y-2 pt-1">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    data-testid="monograph-download-png"
                    disabled={isExporting}
                    onClick={handleDownloadPng}
                    className="min-h-[44px] px-3.5 rounded-lg bg-[#121413] dark:bg-[#F6F3EC] text-[#F6F3EC] dark:text-[#121413] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{isExporting ? 'Rendering…' : 'Download PNG'}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="share-studio-instagram-btn"
                    disabled={isExporting}
                    onClick={handleShareInstagram}
                    className="min-h-[44px] px-3.5 rounded-lg bg-[#B83A24] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <ShareNetwork className="w-3.5 h-3.5" />
                    <span>Share to IG</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                  <button
                    type="button"
                    data-testid="share-studio-copy-ig-btn"
                    onClick={handleCopyIgTag}
                    className="min-h-[38px] px-2.5 rounded-md border border-[#CFC9BC] dark:border-[#2C312E] inline-flex items-center gap-1.5 cursor-pointer hover:bg-black/5 dark:hover:bg-white/10"
                  >
                    {copiedTag ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedTag ? 'Caption Copied' : `Copy ${MEETREADY_INSTAGRAM_HANDLE}`}</span>
                  </button>
                  <a
                    href={MEETREADY_INSTAGRAM_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="share-studio-instagram-link"
                    className="min-h-[44px] px-2.5 rounded-md inline-flex items-center gap-1.5 font-bold text-[#B83A24] dark:text-[#D8FF2A] hover:underline"
                  >
                    <InstagramIcon className="w-3.5 h-3.5" />
                    <span>{MEETREADY_INSTAGRAM_HANDLE}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>

                {actionNotice && (
                  <p
                    role="status"
                    className="text-center font-mono text-[11px] text-[#1E4D36] dark:text-[#D8FF2A]"
                  >
                    {actionNotice}
                  </p>
                )}
              </div>
            </div>

            {/* Right: Context-Specific Studio Controls */}
            <div className="lg:col-span-6 p-4 sm:p-6 space-y-5">
              {/* Shared Name / Location + @meetready.app card tag toggle */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="space-y-1 text-[11px] font-mono">
                  <span className="text-[#57544D] dark:text-[#A39E93]">Athlete Label</span>
                  <input
                    type="text"
                    maxLength={80}
                    data-testid="public-monograph-name-input"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-lg bg-white dark:bg-[#1A1D1B] border border-[#CFC9BC] dark:border-[#2C312E] text-xs font-sans font-semibold"
                  />
                </label>
                <label className="space-y-1 text-[11px] font-mono">
                  <span className="text-[#57544D] dark:text-[#A39E93]">City / Region</span>
                  <input
                    type="text"
                    maxLength={60}
                    value={locationInput}
                    onChange={(e) => setLocationInput(e.target.value)}
                    placeholder="Seattle, WA"
                    className="w-full min-h-[40px] px-3 rounded-lg bg-white dark:bg-[#1A1D1B] border border-[#CFC9BC] dark:border-[#2C312E] text-xs"
                  />
                </label>
              </div>

              {activeTab === 'STORY_DECK' && (
                <div className="space-y-3">
                  <div className="font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-[#57544D] dark:text-[#A39E93]">
                    9:16 Story Cards ({summary.availableStoryCards.length})
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {summary.availableStoryCards.map((cid, idx) => {
                      const active = storyCardId === cid;
                      return (
                        <button
                          key={cid}
                          type="button"
                          data-testid={`story-card-btn-${cid.toLowerCase()}`}
                          aria-pressed={active}
                          onClick={() => setStoryCardId(cid)}
                          className={`min-h-[60px] px-3.5 py-2.5 rounded-xl text-left border cursor-pointer transition-colors ${
                            active
                              ? 'border-[#B83A24] bg-[#B83A24]/10 dark:bg-[#B83A24]/20'
                              : 'border-[#CFC9BC] dark:border-[#2C312E] hover:bg-[#EDE9DF] dark:hover:bg-[#1E2220]'
                          }`}
                        >
                          <div className="font-mono text-[10px] text-[#57544D] dark:text-[#A39E93]">
                            0{idx + 1}
                          </div>
                          <div className="text-xs font-extrabold">{STORY_CARD_META[cid].title}</div>
                          <div className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93]">
                            {STORY_CARD_META[cid].sub}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  <p className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93]">
                    Auto-curated for {summary.periodLabel}: empty metrics and zero values are hidden automatically.
                  </p>
                </div>
              )}

              {activeTab === 'PHOTO_STICKER' && (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <div className="font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-[#57544D] dark:text-[#A39E93]">
                      Overlay Template
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {PHOTO_STYLE_OPTIONS.map((opt) => {
                        const active = photoStyle === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            data-testid={`photo-style-${opt.id.toLowerCase()}`}
                            aria-pressed={active}
                            onClick={() => setPhotoStyle(opt.id)}
                            className={`min-h-[60px] px-3 py-2 rounded-xl text-left border cursor-pointer ${
                              active
                                ? 'border-[#B83A24] bg-[#B83A24]/10 dark:bg-[#B83A24]/20'
                                : 'border-[#CFC9BC] dark:border-[#2C312E] hover:bg-[#EDE9DF] dark:hover:bg-[#1E2220]'
                            }`}
                          >
                            <div className="text-xs font-extrabold">{opt.label}</div>
                            <div className="font-mono text-[10px] text-[#57544D] dark:text-[#A39E93]">
                              {opt.sub}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {photoStyle === 'TRANSPARENT_STICKER' ? (
                    <div className="space-y-2">
                      <div className="font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-[#57544D] dark:text-[#A39E93]">
                        Sticker Ink
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {(['LIGHT', 'DARK'] as const).map((ink) => (
                          <button
                            key={ink}
                            type="button"
                            aria-pressed={stickerInk === ink}
                            onClick={() => setStickerInk(ink)}
                            className={`min-h-[44px] rounded-lg border text-xs font-bold cursor-pointer ${
                              stickerInk === ink
                                ? 'border-[#B83A24] bg-[#B83A24]/10 dark:bg-[#B83A24]/20'
                                : 'border-[#CFC9BC] dark:border-[#2C312E]'
                            }`}
                          >
                            {ink === 'LIGHT' ? 'White + Volt (for dark photos)' : 'Ink + Clay (for bright sky)'}
                          </button>
                        ))}
                      </div>
                      <p className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93]">
                        Exports with a true transparent background — paste directly onto any IG Story or Strava photo.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-[#57544D] dark:text-[#A39E93]">
                        Background Photo (Stays on Device)
                      </div>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handlePhotoUpload}
                        className="sr-only"
                      />
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="min-h-[44px] px-4 rounded-lg border border-[#121413] dark:border-[#CFC9BC] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>{uploadedPhotoImg ? 'Replace Photo' : 'Choose Your Photo'}</span>
                        </button>
                        {uploadedPhotoImg && (
                          <button
                            type="button"
                            onClick={handleRemovePhoto}
                            className="min-h-[44px] px-4 rounded-lg border border-[#CFC9BC] dark:border-[#2C312E] text-xs font-bold cursor-pointer"
                          >
                            Use Default Backdrop
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'ROUTE_WEB' && (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <div className="font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-[#57544D] dark:text-[#A39E93]">
                      Poster Finish
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {ROUTE_STYLE_OPTIONS.map((opt) => {
                        const active = routeStyle === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            data-testid={`route-style-${opt.id.toLowerCase()}`}
                            aria-pressed={active}
                            onClick={() => setRouteStyle(opt.id)}
                            className={`min-h-[58px] px-3.5 py-2.5 rounded-xl text-left border cursor-pointer ${
                              active
                                ? 'border-[#B83A24] bg-[#B83A24]/10 dark:bg-[#B83A24]/20'
                                : 'border-[#CFC9BC] dark:border-[#2C312E] hover:bg-[#EDE9DF] dark:hover:bg-[#1E2220]'
                            }`}
                          >
                            <div className="text-xs font-extrabold">{opt.label}</div>
                            <div className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93]">
                              {opt.sub}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Optional Crop / Blur Zone Control */}
                  <div className="space-y-2.5 p-3.5 rounded-xl border border-[#CFC9BC] dark:border-[#2C312E] bg-[#FAF8F4] dark:bg-[#161917]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-[#57544D] dark:text-[#A39E93]">
                        Optional Crop / Blur Zone
                      </span>
                      {routeTransform.privacyMode !== 'NONE' && (
                        <button
                          type="button"
                          onClick={() => setRouteTransform(DEFAULT_ROUTE_TRANSFORM)}
                          className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-[#B83A24] dark:text-[#D8FF2A] cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Reset</span>
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: 'NONE', label: 'Off' },
                          { id: 'BLUR_ZONE', label: 'Blur Zone' },
                          { id: 'ZOOM_CROP', label: 'Zoom Crop' },
                        ] as Array<{ id: RouteWebPrivacyMode; label: string }>
                      ).map((m) => {
                        const active = routeTransform.privacyMode === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            data-testid={`route-web-privacy-${m.id.toLowerCase()}`}
                            aria-pressed={active}
                            onClick={() =>
                              setRouteTransform((prev) => ({ ...prev, privacyMode: m.id }))
                            }
                            className={`min-h-[44px] sm:min-h-[38px] rounded-lg border text-xs font-bold cursor-pointer ${
                              active
                                ? 'bg-[#121413] dark:bg-[#D8FF2A] text-[#F6F3EC] dark:text-[#121413] border-[#121413] dark:border-[#D8FF2A]'
                                : 'border-[#CFC9BC] dark:border-[#2C312E]'
                            }`}
                          >
                            {m.label}
                          </button>
                        );
                      })}
                    </div>

                    {routeTransform.privacyMode === 'BLUR_ZONE' && (
                      <label className="block space-y-1">
                        <div className="flex justify-between font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums">
                          <span>Blur Radius</span>
                          <span>{Math.round(routeTransform.radiusFrac * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min={8}
                          max={35}
                          step={1}
                          value={Math.round(routeTransform.radiusFrac * 100)}
                          onChange={(e) =>
                            setRouteTransform((prev) => ({
                              ...prev,
                              radiusFrac: Number(e.target.value) / 100,
                            }))
                          }
                          className="w-full accent-[#B83A24]"
                        />
                        <p className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93]">
                          Click or drag on the map preview to position the blur circle. Guide ring hides on export.
                        </p>
                      </label>
                    )}

                    {routeTransform.privacyMode === 'ZOOM_CROP' && (
                      <label className="block space-y-1">
                        <div className="flex justify-between font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums">
                          <span>Crop Zoom</span>
                          <span>{routeTransform.zoomLevel.toFixed(1)}×</span>
                        </div>
                        <input
                          type="range"
                          min={12}
                          max={30}
                          step={1}
                          value={Math.round(routeTransform.zoomLevel * 10)}
                          onChange={(e) =>
                            setRouteTransform((prev) => ({
                              ...prev,
                              zoomLevel: Number(e.target.value) / 10,
                            }))
                          }
                          className="w-full accent-[#B83A24]"
                        />
                        <p className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93]">
                          Click or drag on the map preview to re-center your favorite loop or neighborhood.
                        </p>
                      </label>
                    )}
                  </div>

                  <p className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums">
                    {summary.routePolylines.length > 0
                      ? `Rendering ${summary.routePolylines.length} GPS routes from your local device cache.`
                      : 'No GPS routes in this timeframe — displaying sculptural stadium track geometry.'}
                  </p>
                </div>
              )}

              {activeTab === 'FEED_CARD' && (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <div className="font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-[#57544D] dark:text-[#A39E93]">
                      4:5 Feed Layout
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {FEED_STYLE_OPTIONS.map((opt) => {
                        const active = feedStyle === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            data-testid={`feed-style-${opt.id.toLowerCase()}`}
                            aria-pressed={active}
                            onClick={() => setFeedStyle(opt.id)}
                            className={`min-h-[58px] px-3.5 py-2.5 rounded-xl text-left border cursor-pointer ${
                              active
                                ? 'border-[#B83A24] bg-[#B83A24]/10 dark:bg-[#B83A24]/20'
                                : 'border-[#CFC9BC] dark:border-[#2C312E] hover:bg-[#EDE9DF] dark:hover:bg-[#1E2220]'
                            }`}
                          >
                            <div className="text-xs font-extrabold">{opt.label}</div>
                            <div className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93]">
                              {opt.sub}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-[#57544D] dark:text-[#A39E93]">
                      Included Highlights (Zeros Hidden Automatically)
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {MODULE_OPTIONS.map((mod) => {
                        const checked = enabledModules.includes(mod.id);
                        return (
                          <label
                            key={mod.id}
                            className="min-h-[44px] sm:min-h-[36px] px-2.5 py-1.5 rounded-md border border-[#CFC9BC] dark:border-[#2C312E] flex items-center justify-between gap-2 text-xs cursor-pointer hover:bg-[#EDE9DF] dark:hover:bg-[#1E2220]"
                          >
                            <span className="inline-flex items-center gap-2">
                              <input
                                type="checkbox"
                                data-testid={`monograph-module-${mod.id}`}
                                checked={checked}
                                onChange={() => toggleModule(mod.id)}
                                className="accent-[#B83A24] w-4 h-4"
                              />
                              <span className="font-semibold">{mod.label}</span>
                            </span>
                            {mod.localOnly && (
                              <span className="font-mono text-[10px] uppercase px-1.5 py-0.5 rounded bg-[#121413] text-[#F6F3EC] dark:bg-[#2C312E] shrink-0">
                                Local
                              </span>
                            )}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* @meetready.app Card Tag Checkbox */}
              <div className="pt-3 border-t border-[#CFC9BC] dark:border-[#2C312E] flex flex-wrap items-center justify-between gap-2">
                <label className="min-h-[44px] inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeIgTag}
                    onChange={(e) => setIncludeIgTag(e.target.checked)}
                    className="accent-[#B83A24] w-4 h-4"
                  />
                  <span>Tag {MEETREADY_INSTAGRAM_HANDLE} on card</span>
                </label>
                <span className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums">
                  {isPortrait916 ? '1080×1920 PNG' : '1600×2000 PNG'}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export const MonographShareModal: React.FC<MonographShareModalProps> = (props) => {
  if (!props.isOpen) return null;
  const { isOpen: _open, ...rest } = props;
  return <MonographShareModalInner {...rest} />;
};
