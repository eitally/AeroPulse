import React, { useMemo, useState } from 'react';
import {
  BRAND_ASSET_CATALOG,
  BRAND_SURFACES,
  buildBrandKitZipUint8Array,
  evaluateAssetOnBackdrop,
  rasterizeSvgToPngBlob,
  resolveEffectiveSurfaceForAsset,
  triggerBlobDownload,
  type BrandAssetCategory,
  type BrandAssetDefinition,
  type BrandSurfaceId,
} from '../utils/brandAssetEngine';
import { AeroPulseLogo, ThreshBrandWatermark, ThreshFullVectorLockup } from './AeroPulseLogo';
import {
  BrandCobrandLabSection,
  BrandColorMapSection,
  BrandTypographyAndUsageSection,
} from './BrandSystemInteractiveSections';
import {
  ArrowRight,
  CaretLeft,
  Check,
  Copy,
  Crosshair,
  DownloadSimple,
  Gauge,
  Moon,
  SquaresFour,
  Sun,
} from './icons/PhosphorIcons';

interface BrandGuidePageProps {
  isDark: boolean;
  onToggleDark: () => void;
  hasActiveWorkspace: boolean;
  onExitBrand: () => void;
}

type CategoryFilter = 'ALL' | BrandAssetCategory;
type ActiveNavSection = 'brand-assets' | 'brand-colors' | 'brand-cobrand' | 'brand-typography-usage';

const CATEGORY_TABS: Array<{ id: CategoryFilter; label: string }> = [
  { id: 'ALL', label: 'All 23' },
  { id: 'LOCKUPS', label: 'Primary Lockups (6)' },
  { id: 'STENCILS', label: '1-Ink Knockouts (3)' },
  { id: 'ICONS', label: 'Emblems & Tiles (10)' },
  { id: 'WORDMARK_AND_SOCIAL', label: 'Wordmark & Social (4)' },
];

const NAV_SECTIONS: Array<{ id: ActiveNavSection; label: string }> = [
  { id: 'brand-assets', label: 'Assets & Icons' },
  { id: 'brand-colors', label: 'Color Scheme / Map' },
  { id: 'brand-cobrand', label: 'Team × MeetReady' },
  { id: 'brand-typography-usage', label: 'Typography & Press' },
];

function getSurfacePreviewStyle(surface: Exclude<BrandSurfaceId, 'auto'>): React.CSSProperties {
  switch (surface) {
    case 'obsidian':
      return {
        backgroundColor: '#121413',
        borderColor: '#2C312E',
      };
    case 'chalk':
      return {
        backgroundColor: '#F6F3EC',
        borderColor: 'rgba(18, 20, 19, 0.22)',
      };
    case 'paper':
      return {
        backgroundColor: '#FFFFFF',
        borderColor: 'rgba(18, 20, 19, 0.16)',
      };
    case 'volt':
      return {
        backgroundColor: '#D8FF2A',
        borderColor: '#121413',
      };
    case 'photo-sunlit':
      return {
        backgroundColor: '#B83A24',
        borderColor: '#8F2A18',
      };
    case 'photo-night':
      return {
        backgroundColor: '#121413',
        borderColor: '#2C312E',
      };
    case 'bw-copier':
      return {
        backgroundColor: '#EFEFEF',
        backgroundImage:
          'repeating-linear-gradient(0deg, rgba(0, 0, 0, 0.025) 0px, rgba(0, 0, 0, 0.025) 1px, transparent 1px, transparent 4px)',
        borderColor: '#A3A3A3',
        filter: 'grayscale(1) contrast(1.16)',
      };
  }
}

export default function BrandGuidePage({
  isDark,
  onToggleDark,
  hasActiveWorkspace,
  onExitBrand,
}: BrandGuidePageProps) {
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('ALL');
  const [activeSurface, setActiveSurface] = useState<BrandSurfaceId>('auto');
  const [showBlueprint, setShowBlueprint] = useState<boolean>(true);
  const [activeNav, setActiveNav] = useState<ActiveNavSection>('brand-assets');
  const [copiedSvgId, setCopiedSvgId] = useState<string | null>(null);
  const [busyExportKey, setBusyExportKey] = useState<string | null>(null);
  const [isZipBuilding, setIsZipBuilding] = useState<boolean>(false);
  const [kitStatusNote, setKitStatusNote] = useState<string | null>(null);

  const visibleAssets = useMemo(() => {
    if (categoryFilter === 'ALL') return BRAND_ASSET_CATALOG;
    return BRAND_ASSET_CATALOG.filter((asset) => asset.category === categoryFilter);
  }, [categoryFilter]);

  const handleJumpSection = (sectionId: ActiveNavSection) => {
    setActiveNav(sectionId);
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleCopySvgMarkup = async (asset: BrandAssetDefinition) => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(asset.svgMarkup);
      }
      setCopiedSvgId(asset.id);
      window.setTimeout(() => {
        setCopiedSvgId((curr) => (curr === asset.id ? null : curr));
      }, 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleDownloadSvg = (asset: BrandAssetDefinition) => {
    const blob = new Blob([asset.svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
    triggerBlobDownload(blob, `${asset.id}.svg`);
  };

  const handleDownloadPng = async (
    asset: BrandAssetDefinition,
    specKey: '1x' | '2x' | '4x',
    width: number,
    height: number
  ) => {
    const busyKey = `${asset.id}-${specKey}`;
    setBusyExportKey(busyKey);
    try {
      const blob = await rasterizeSvgToPngBlob(asset.svgMarkup, width, height);
      triggerBlobDownload(blob, `${asset.id}-${specKey}.png`);
    } finally {
      setBusyExportKey(null);
    }
  };

  const handleDownloadBrandKitZip = async () => {
    setIsZipBuilding(true);
    setKitStatusNote('Bundling 23 SVGs, Hi-DPI PNGs & design tokens...');
    try {
      const pngEntries: Record<string, Uint8Array> = {};
      const keyPngTargets = [
        { id: 'meetready-lockup-dark', w: 944, h: 248, name: 'meetready-lockup-dark-2x.png' },
        { id: 'meetready-lockup-light', w: 944, h: 248, name: 'meetready-lockup-light-2x.png' },
        { id: 'meetready-sticker-diecut', w: 944, h: 248, name: 'meetready-sticker-diecut-2x.png' },
        { id: 'meetready-1ink-stencil', w: 944, h: 248, name: 'meetready-1ink-stencil-2x.png' },
        { id: 'meetready-1ink-stencil-white', w: 944, h: 248, name: 'meetready-1ink-stencil-white-2x.png' },
        { id: 'meetready-icon-square-fullbleed', w: 512, h: 512, name: 'meetready-icon-square-512.png' },
        { id: 'meetready-og-1200x630', w: 1200, h: 630, name: 'meetready-og-1200x630.png' },
      ];

      for (const target of keyPngTargets) {
        const asset = BRAND_ASSET_CATALOG.find((a) => a.id === target.id);
        if (!asset) continue;
        try {
          const pngBlob = await rasterizeSvgToPngBlob(asset.svgMarkup, target.w, target.h);
          pngEntries[target.name] = new Uint8Array(await pngBlob.arrayBuffer());
        } catch {
          // continue cleanly if canvas image decode is unavailable
        }
      }

      const zipBytes = await buildBrandKitZipUint8Array(pngEntries);
      const copyBuffer = new Uint8Array(zipBytes.byteLength);
      copyBuffer.set(zipBytes);
      const zipBlob = new Blob([copyBuffer.buffer], { type: 'application/zip' });
      triggerBlobDownload(zipBlob, 'MeetReady-Brand-Kit.zip');
      setKitStatusNote(
        `Downloaded MeetReady-Brand-Kit.zip (${Object.keys(pngEntries).length} PNGs + 23 SVGs + JSON tokens).`
      );
    } finally {
      setIsZipBuilding(false);
    }
  };

  return (
    <div id="top" className="ap-shell text-slate-900 dark:text-slate-100">
      <a href="#brand-main" className="ap-skip-link">
        Skip to brand studio content
      </a>

      {/* Unified Editorial Top Bar */}
      <header className="sticky top-0 z-30 w-full liquid-glass-header">
        <div className="ap-container py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={onExitBrand}
                className="min-h-[44px] sm:min-h-[38px] inline-flex items-center text-left cursor-pointer focus:outline-none focus:ring-2 focus:ring-ap-clay dark:focus:ring-ap-volt rounded-full"
                aria-label={hasActiveWorkspace ? 'Back to MeetReady cockpit' : 'Return to MeetReady'}
              >
                <AeroPulseLogo size="sm" />
              </button>
              <span className="hidden sm:inline-block pl-3 border-l border-ap-frame/20 dark:border-white/15 text-xs font-semibold text-slate-600 dark:text-slate-300">
                Brand &amp; Style Guide
              </span>
            </div>

            <nav className="flex items-center gap-1.5 sm:gap-2" aria-label="Option A primary navigation">
              <a
                href="/for-athletic-directors"
                className="hidden sm:inline-flex min-h-[38px] px-3 py-1.5 rounded-full items-center text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-black/5 dark:hover:bg-white/10 transition-colors whitespace-nowrap"
              >
                Schools &amp; ADs
              </a>
              <a
                href="/#for-individual-athletes"
                className="hidden md:inline-flex min-h-[38px] px-3 py-1.5 rounded-full items-center text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-black/5 dark:hover:bg-white/10 transition-colors whitespace-nowrap"
              >
                Individual Athletes
              </a>
              <a
                href="/docs/"
                className="min-h-[44px] sm:min-h-[38px] px-3 py-1.5 rounded-full inline-flex items-center text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-black/5 dark:hover:bg-white/10 transition-colors whitespace-nowrap"
              >
                Docs
              </a>

              <button
                type="button"
                onClick={onToggleDark}
                aria-label={isDark ? 'Switch to Light Stadium Mode' : 'Switch to Dark Stadium Mode'}
                aria-pressed={isDark}
                className="w-11 h-11 min-w-[44px] min-h-[44px] sm:w-[38px] sm:h-[38px] sm:min-w-[38px] sm:min-h-[38px] p-0 rounded-full border border-ap-frame/20 dark:border-white/20 bg-white/80 dark:bg-white/10 inline-flex items-center justify-center cursor-pointer transition-colors"
                title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              >
                {isDark ? (
                  <Sun className="w-4 h-4 text-[#FBBF24]" weight="fill" />
                ) : (
                  <Moon className="w-4 h-4 text-[#121413]" weight="fill" />
                )}
              </button>

              <button
                type="button"
                onClick={onExitBrand}
                className="ap-btn-primary px-4 py-2 min-h-[44px] sm:min-h-[38px] rounded-full text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                {hasActiveWorkspace ? (
                  <>
                    <CaretLeft className="w-3.5 h-3.5" />
                    <span>Back to Cockpit</span>
                  </>
                ) : (
                  <>
                    <span>Enter MeetReady</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </>
                )}
              </button>
            </nav>
          </div>
        </div>
      </header>

      {/* Main Framed Stadium Stage */}
      <div className="flex-1 flex flex-col min-w-0 pb-10">
        <div className="flex-1 ap-container pt-2 sm:pt-3 min-w-0 flex flex-col gap-5">
          <main id="brand-main" className="ap-content-stage relative overflow-hidden p-4 sm:p-7 space-y-6 min-w-0" tabIndex={-1}>
            <ThreshBrandWatermark className="w-60 h-52 absolute -right-4 -top-3" />
            {/* Hero Specimen & Brand Kit CTA */}
            <section aria-labelledby="brand-hero-heading" className="space-y-5">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                <div className="lg:col-span-6 flex flex-col justify-between gap-4">
                  <div className="space-y-2.5">
                    <h1
                      id="brand-hero-heading"
                      className="font-sans text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-white"
                    >
                      MeetReady Brand Studio
                    </h1>

                    <p className="font-sans text-sm text-slate-700 dark:text-slate-300 leading-relaxed max-w-[52ch]">
                      Download official SVG vectors, transparent PNG lockups, 1-ink jersey stencils, and team co-branding tokens.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        disabled={isZipBuilding}
                        onClick={() => void handleDownloadBrandKitZip()}
                        className="ap-btn-primary px-5 py-2.5 min-h-[44px] rounded-full text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
                      >
                        <DownloadSimple className="w-4 h-4" />
                        <span>
                          {isZipBuilding
                            ? 'Packaging Brand Kit...'
                            : 'Download Complete Brand Kit (.zip)'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setShowBlueprint((b) => !b)}
                        aria-pressed={showBlueprint}
                        className="ap-btn-secondary px-4 py-2.5 min-h-[44px] rounded-full text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Crosshair className="w-4 h-4 ap-text-brand" />
                        <span>{showBlueprint ? 'Hide Blueprint Grid' : 'Show Blueprint Grid'}</span>
                      </button>
                    </div>

                    {kitStatusNote ? (
                      <p className="font-mono text-2xs font-semibold ap-telemetry-label">
                        {kitStatusNote}
                      </p>
                    ) : (
                      <p className="font-mono text-2xs text-slate-600 dark:text-slate-400">
                        Includes 23 SVGs, transparent PNGs &amp; design tokens
                      </p>
                    )}
                  </div>
                </div>

                {/* Live Velocity Chevron M × MeetReady Geometric Construction Specimen */}
                <div className="lg:col-span-6 ap-card rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-2xs font-bold uppercase text-slate-700 dark:text-slate-300 inline-flex items-center gap-1.5">
                      <Gauge className="w-4 h-4 ap-text-brand" />
                      <span>Velocity Chevron M × MeetReady Architecture</span>
                    </span>
                    <span className="font-mono text-2xs font-bold ap-telemetry-label">
                      472 × 124 · Outlined Vector Master
                    </span>
                  </div>

                  <div
                    className="relative rounded-xl border p-4 sm:p-5 flex items-center justify-center overflow-hidden"
                    style={{
                      backgroundColor: isDark ? '#121413' : '#F6F3EC',
                      borderColor: isDark ? '#2C312E' : 'rgba(18, 20, 19, 0.22)',
                    }}
                  >
                    <div className="relative w-full max-w-[472px]">
                      <ThreshFullVectorLockup
                        className="w-full h-auto block"
                        ariaLabel="MeetReady official geometric construction specimen"
                      />

                      {showBlueprint && (
                        <svg
                          viewBox="0 0 472 124"
                          fill="none"
                          aria-hidden="true"
                          className="absolute inset-0 w-full h-full pointer-events-none"
                        >
                          {/* Safe Clear-Space Perimeter Frame */}
                          <rect
                            x="2"
                            y="4"
                            width="468"
                            height="116"
                            rx="6"
                            stroke={isDark ? '#38BDF8' : '#0284C7'}
                            strokeOpacity="0.65"
                            strokeWidth="1"
                            strokeDasharray="4 3"
                          />
                          {/* Cap-Height & Baseline Alignment Guides */}
                          <line
                            x1="12"
                            y1="26"
                            x2="462"
                            y2="26"
                            stroke={isDark ? '#38BDF8' : '#0284C7'}
                            strokeOpacity="0.4"
                            strokeWidth="0.9"
                            strokeDasharray="3 3"
                          />
                          <line
                            x1="12"
                            y1="104"
                            x2="462"
                            y2="104"
                            stroke={isDark ? '#38BDF8' : '#0284C7'}
                            strokeOpacity="0.4"
                            strokeWidth="0.9"
                            strokeDasharray="3 3"
                          />
                          {/* Parallel Peak Slope Guide */}
                          <line
                            x1="11"
                            y1="105"
                            x2="38"
                            y2="25"
                            stroke={isDark ? '#D8FF2A' : '#B83A24'}
                            strokeOpacity="0.6"
                            strokeWidth="1"
                            strokeDasharray="3 2"
                          />
                          {/* Symbol-to-Wordmark Separation Axis */}
                          <line
                            x1="128"
                            y1="10"
                            x2="128"
                            y2="114"
                            stroke={isDark ? '#FBBF24' : '#D97706'}
                            strokeOpacity="0.85"
                            strokeWidth="1.2"
                            strokeDasharray="3 2"
                          />
                        </svg>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-2xs font-mono text-slate-600 dark:text-slate-400">
                    <span>
                      {showBlueprint
                        ? 'Flat 2-Ink Velocity Chevron M · >=1.2mm Embroidery Satin Floor · Archivo Web + Outlined Print'
                        : 'Minimum clear space: 0.5× mark height · Zero gradients'}
                    </span>
                    <span className="ap-telemetry-label">Monolithic Single-Ink Wordmark</span>
                  </div>
                </div>
              </div>

              {/* Streamlined Dropdown Control Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 pb-3 border-y border-ap-frame/15 dark:border-ap-edge-dark">
                <div className="flex flex-wrap items-center gap-2.5">
                  <label className="inline-flex items-center gap-2 min-h-[44px] px-3.5 rounded-full border border-ap-frame/20 dark:border-white/15 bg-white dark:bg-[#1E2220] text-xs">
                    <span className="font-semibold text-slate-500 dark:text-slate-400">Section</span>
                    <select
                      data-testid="brand-section-select"
                      aria-label="Brand guide section"
                      value={activeNav}
                      onChange={(e) => handleJumpSection(e.target.value as ActiveNavSection)}
                      className="bg-transparent font-bold text-slate-950 dark:text-white focus:outline-none cursor-pointer pr-1"
                    >
                      {NAV_SECTIONS.map((sec) => (
                        <option key={sec.id} value={sec.id} className="bg-white dark:bg-[#1A1D1B]">
                          {sec.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="inline-flex items-center gap-2 min-h-[44px] px-3.5 rounded-full border border-ap-frame/20 dark:border-white/15 bg-white dark:bg-[#1E2220] text-xs">
                    <span className="font-semibold text-slate-500 dark:text-slate-400">Category</span>
                    <select
                      data-testid="brand-category-select"
                      aria-label="Asset category"
                      value={categoryFilter}
                      onChange={(e) => setCategoryFilter(e.target.value as CategoryFilter)}
                      className="bg-transparent font-bold text-slate-950 dark:text-white focus:outline-none cursor-pointer pr-1"
                    >
                      {CATEGORY_TABS.map((cat) => (
                        <option key={cat.id} value={cat.id} className="bg-white dark:bg-[#1A1D1B]">
                          {cat.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="inline-flex items-center gap-2 min-h-[44px] px-3.5 rounded-full border border-ap-frame/20 dark:border-white/15 bg-white dark:bg-[#1E2220] text-xs">
                    <span className="font-semibold text-slate-500 dark:text-slate-400">Backdrop</span>
                    <select
                      data-testid="brand-surface-select"
                      aria-label="Backdrop surface"
                      value={activeSurface}
                      onChange={(e) => setActiveSurface(e.target.value as BrandSurfaceId)}
                      className="bg-transparent font-bold text-slate-950 dark:text-white focus:outline-none cursor-pointer pr-1"
                    >
                      {BRAND_SURFACES.map((surface) => (
                        <option key={surface.id} value={surface.id} className="bg-white dark:bg-[#1A1D1B]">
                          {surface.shortLabel}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  {visibleAssets.length} exports · {BRAND_SURFACES.find((s) => s.id === activeSurface)?.description}
                </span>
              </div>
            </section>

            {/* Section A: Universal Logo & Icon Asset Studio */}
            <section id="brand-assets" aria-labelledby="brand-assets-heading" className="space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2
                  id="brand-assets-heading"
                  className="font-sans text-xl sm:text-2xl font-bold tracking-tight text-ap-ink dark:text-ap-chalk"
                >
                  Logo &amp; Icon Exports
                </h2>
              </div>

              {/* Asset Cards Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {visibleAssets.map((asset) => {
                  const effectiveSurface = resolveEffectiveSurfaceForAsset(
                    asset.id,
                    activeSurface,
                    isDark
                  );
                  const legality = evaluateAssetOnBackdrop(asset, activeSurface);
                  const previewDataUrl = `data:image/svg+xml,${encodeURIComponent(asset.svgMarkup)}`;
                  const legalityBadgeClass =
                    legality.status === 'RECOMMENDED'
                      ? 'ap-status-prime'
                      : legality.status === 'CAUTION'
                        ? 'ap-status-caution'
                        : 'ap-status-strained';

                  const isSquare = asset.width === asset.height;
                  const isBanner = asset.id === 'meetready-og-1200x630';

                  return (
                    <article
                      key={asset.id}
                      className={`ap-card rounded-2xl p-4 flex flex-col justify-between gap-3.5 min-w-0 ${
                        isBanner && categoryFilter === 'ALL' ? 'md:col-span-2 xl:col-span-2' : ''
                      }`}
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2 min-w-0">
                          <div className="min-w-0">
                            <h3 className="font-sans text-sm font-bold text-slate-950 dark:text-white leading-snug">
                              {asset.title}
                            </h3>
                            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-snug">
                              {asset.subtitle}
                            </p>
                          </div>
                          <span
                            className={`${legalityBadgeClass} px-2.5 py-0.5 rounded-full font-mono text-2xs font-bold shrink-0`}
                          >
                            {legality.badgeLabel}
                          </span>
                        </div>

                        {/* Preview Well on Selected Surface */}
                        <div
                          className="rounded-xl border p-4 h-36 flex items-center justify-center overflow-hidden transition-colors"
                          style={getSurfacePreviewStyle(effectiveSurface)}
                        >
                          <img
                            src={previewDataUrl}
                            alt={`${asset.title} preview on ${activeSurface} backdrop`}
                            className={
                              isBanner
                                ? 'h-full w-auto max-w-full object-contain rounded-md'
                                : isSquare
                                  ? 'h-24 w-24 object-contain'
                                  : 'max-h-20 w-auto max-w-full object-contain'
                            }
                          />
                        </div>

                        <div className="space-y-1 text-xs text-slate-700 dark:text-slate-300">
                          <p className="leading-snug">{legality.rationale}</p>
                          <p className="font-mono text-2xs text-slate-500 dark:text-slate-400">
                            {asset.minPhysicalSpec}
                          </p>
                        </div>
                      </div>

                      {/* Download & Copy Action Bar */}
                      <div className="pt-2 border-t border-ap-frame/15 dark:border-ap-edge-dark space-y-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleDownloadSvg(asset)}
                            className="ap-btn-secondary px-3 py-1.5 min-h-[44px] sm:min-h-[36px] rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <DownloadSimple className="w-3.5 h-3.5 ap-text-brand" />
                            <span>.SVG</span>
                          </button>

                          {asset.pngSizes.map((sz) => {
                            const key = `${asset.id}-${sz.key}`;
                            const isBusy = busyExportKey === key;
                            return (
                              <button
                                key={sz.key}
                                type="button"
                                disabled={busyExportKey !== null}
                                onClick={() =>
                                  void handleDownloadPng(asset, sz.key, sz.width, sz.height)
                                }
                                title={`Download PNG ${sz.label}`}
                                className="ap-card-inset px-2.5 py-1.5 min-h-[44px] sm:min-h-[36px] rounded-lg font-mono text-2xs font-bold text-slate-800 dark:text-slate-100 hover:border-ap-clay/45 dark:hover:border-ap-volt/50 cursor-pointer"
                              >
                                {isBusy ? '...' : `${sz.key} PNG`}
                              </button>
                            );
                          })}

                          <button
                            type="button"
                            onClick={() => void handleCopySvgMarkup(asset)}
                            className="ap-card-inset px-2.5 py-1.5 min-h-[44px] sm:min-h-[36px] rounded-lg font-mono text-2xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 hover:border-ap-clay/45 dark:hover:border-ap-volt/50 cursor-pointer"
                            title="Copy raw inline <svg> markup"
                          >
                            {copiedSvgId === asset.id ? (
                              <>
                                <Check className="w-3.5 h-3.5 ap-ink-emerald" />
                                <span>Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                <span>Copy</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>

              {/* Screen-Print, Plotter & CNC Production Callout */}
              <div className="ap-card-inset rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <SquaresFour className="w-5 h-5 ap-text-brand shrink-0 mt-0.5" />
                  <div className="space-y-0.5 text-xs text-slate-700 dark:text-slate-300">
                    <div className="font-sans font-bold text-slate-950 dark:text-white">
                      True Outlined Vector Stencils &amp; Flat-Fill Embroidery Masters
                    </div>
                    <p className="leading-relaxed">
                      Every monochrome stencil (<code className="font-mono">Asphalt Black</code>, <code className="font-mono">Reversed White</code>, <code className="font-mono">Starter Volt</code>, and standalone <code className="font-mono">Velocity Chevron M</code>) ships with 100% outlined closed <code className="font-mono">&lt;path&gt;</code> contours — zero <code className="font-mono">&lt;text&gt;</code> font dependencies, zero gradients on embroidery masters, zero masks, and zero plotter self-intersections.
                    </p>
                  </div>
                </div>
                <span className="font-mono text-2xs font-bold ap-telemetry-label shrink-0">
                  Min 0.5&quot; Lockup · 0.35&quot; Symbol
                </span>
              </div>
            </section>

            {/* Section B: 3-Tier Color Map */}
            <BrandColorMapSection isDark={isDark} />

            {/* Section C: Live Team × MeetReady Co-Branding Lab */}
            <BrandCobrandLabSection isDark={isDark} />

            {/* Section D: Typography Scale, 0.01s Tabular Demo & Brand Policy */}
            <BrandTypographyAndUsageSection />

            {/* Section E: 4K Press, 3D Hardware Emblem & Transparent PNG Master Kit */}
            <section
              id="brand-4k-master-kit"
              aria-labelledby="brand-4k-master-heading"
              className="scroll-mt-24 rounded-2xl border border-ap-frame/15 dark:border-ap-edge-dark bg-white dark:bg-[#171A18] p-5 sm:p-6 space-y-6"
            >
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-ap-frame/12 dark:border-white/10 pb-4">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.14em] text-ap-clay dark:text-[#D8FF2A] font-semibold">
                    <SquaresFour className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Native 4K Press &amp; Transparent PNG Master Kit</span>
                  </div>
                  <h2
                    id="brand-4k-master-heading"
                    className="text-xl sm:text-2xl font-bold tracking-tight text-[#121413] dark:text-[#F6F3EC]"
                  >
                    Print-Grade 4K Scenes, 3D Emblem &amp; Ultra-HD Cutouts
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 max-w-2xl">
                    True 3840x2160 keynotes, hardware-grade 2048x2048 3D emblem, photorealistic OpenGraph social cards,
                    and transparent 4K lockups ready for deck overlays, press kits, and jumbotron displays.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href="/brand/meetready-og-1200x630.png"
                    download="meetready-og-1200x630.png"
                    className="min-h-[44px] inline-flex items-center gap-1.5 rounded-lg border border-ap-frame/20 dark:border-white/15 bg-[#F6F3EC] dark:bg-[#202421] px-3 py-2 text-xs font-semibold text-[#121413] dark:text-[#F6F3EC] hover:border-ap-clay dark:hover:border-[#D8FF2A] transition-colors"
                  >
                    <DownloadSimple className="w-4 h-4" aria-hidden="true" />
                    <span>Team OG (1200x630)</span>
                  </a>
                  <a
                    href="/brand/meetready-og-ad-1200x630.png"
                    download="meetready-og-ad-1200x630.png"
                    className="min-h-[44px] inline-flex items-center gap-1.5 rounded-lg border border-ap-frame/20 dark:border-white/15 bg-[#F6F3EC] dark:bg-[#202421] px-3 py-2 text-xs font-semibold text-[#121413] dark:text-[#F6F3EC] hover:border-ap-clay dark:hover:border-[#D8FF2A] transition-colors"
                  >
                    <DownloadSimple className="w-4 h-4" aria-hidden="true" />
                    <span>AD OG (1200x630)</span>
                  </a>
                </div>
              </div>

              {/* Hero 4K Press Plates & 3D Emblem */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                {[
                  {
                    title: '3D Anodized M Emblem',
                    file: 'meetready-emblem-3d-4k.png',
                    spec: '2048x2048 · Transparent RGBA',
                    canvasClass: 'bg-[#121413]',
                    imgClass: 'max-h-40 w-auto object-contain mx-auto',
                  },
                  {
                    title: 'Track Season Press Master',
                    file: 'meetready-press-hero-4k.png',
                    spec: '3840x2160 · 16:9 Native 4K',
                    canvasClass: 'bg-[#121413]',
                    imgClass: 'w-full h-44 object-cover rounded-lg',
                  },
                  {
                    title: 'Athletic Director Press Master',
                    file: 'meetready-press-ad-4k.png',
                    spec: '3840x2160 · 16:9 Night Stadium',
                    canvasClass: 'bg-[#121413]',
                    imgClass: 'w-full h-44 object-cover rounded-lg',
                  },
                ].map((item) => (
                  <div
                    key={item.file}
                    className="flex flex-col justify-between rounded-xl border border-ap-frame/15 dark:border-white/10 bg-[#FAF8F4] dark:bg-[#121413] overflow-hidden"
                  >
                    <div className={`p-3 flex items-center justify-center min-h-[192px] ${item.canvasClass}`}>
                      <img
                        src={`/brand/4k/${item.file}`}
                        alt={item.title}
                        className={item.imgClass}
                        decoding="async"
                      />
                    </div>
                    <div className="p-3.5 space-y-2.5">
                      <div>
                        <div className="text-sm font-bold text-[#121413] dark:text-[#F6F3EC]">
                          {item.title}
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {item.spec}
                        </div>
                      </div>
                      <a
                        href={`/brand/4k/${item.file}`}
                        download={item.file}
                        className="min-h-[44px] w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-ap-frame/20 dark:border-white/15 bg-white dark:bg-[#202421] px-3 py-2 text-xs font-semibold text-[#121413] dark:text-[#F6F3EC] hover:border-ap-clay dark:hover:border-[#D8FF2A] transition-colors"
                      >
                        <DownloadSimple className="w-4 h-4" aria-hidden="true" />
                        <span>Download PNG</span>
                      </a>
                    </div>
                  </div>
                ))}
              </div>

              {/* Transparent 4K Vector-Mastered PNG Cutouts */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {[
                  {
                    title: 'Horizontal Lockup (On Dark)',
                    file: 'meetready-lockup-dark-4k.png',
                    spec: '3840x1008 · Transparent',
                    backdrop: 'bg-[#121413]',
                  },
                  {
                    title: 'Horizontal Lockup (On Light)',
                    file: 'meetready-lockup-light-4k.png',
                    spec: '3840x1008 · Transparent',
                    backdrop: 'bg-[#F6F3EC]',
                  },
                  {
                    title: 'Stacked Crest (On Dark)',
                    file: 'meetready-stacked-dark-4k.png',
                    spec: '2560x1920 · Transparent',
                    backdrop: 'bg-[#121413]',
                  },
                  {
                    title: 'Stacked Crest (On Light)',
                    file: 'meetready-stacked-light-4k.png',
                    spec: '2560x1920 · Transparent',
                    backdrop: 'bg-[#F6F3EC]',
                  },
                  {
                    title: 'M Gauge Mark (On Dark)',
                    file: 'meetready-mark-dark-4k.png',
                    spec: '2048x2048 · Transparent',
                    backdrop: 'bg-[#121413]',
                  },
                  {
                    title: 'M Gauge Mark (On Light)',
                    file: 'meetready-mark-light-4k.png',
                    spec: '2048x2048 · Transparent',
                    backdrop: 'bg-[#F6F3EC]',
                  },
                  {
                    title: '1-Ink Black Stencil',
                    file: 'meetready-1ink-stencil-4k.png',
                    spec: '3840x1008 · Transparent',
                    backdrop: 'bg-[#F6F3EC]',
                  },
                  {
                    title: '1-Ink White Stencil',
                    file: 'meetready-1ink-stencil-white-4k.png',
                    spec: '3840x1008 · Transparent',
                    backdrop: 'bg-[#121413]',
                  },
                  {
                    title: 'Full-Bleed App Icon',
                    file: 'meetready-icon-app-4k.png',
                    spec: '2048x2048 · App Master',
                    backdrop: 'bg-[#121413]',
                  },
                ].map((asset) => (
                  <div
                    key={asset.file}
                    className="flex flex-col justify-between rounded-xl border border-ap-frame/15 dark:border-white/10 bg-[#FAF8F4] dark:bg-[#121413] p-3 gap-3"
                  >
                    <div
                      className={`h-24 rounded-lg px-4 py-3 flex items-center justify-center border border-ap-frame/10 dark:border-white/10 ${asset.backdrop}`}
                    >
                      <img
                        src={`/brand/4k/${asset.file}`}
                        alt={asset.title}
                        className="max-h-16 max-w-full object-contain"
                        decoding="async"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#121413] dark:text-[#F6F3EC] truncate">
                          {asset.title}
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {asset.spec}
                        </div>
                      </div>
                      <a
                        href={`/brand/4k/${asset.file}`}
                        download={asset.file}
                        aria-label={`Download ${asset.title}`}
                        className="min-h-[44px] min-w-[44px] shrink-0 inline-flex items-center justify-center rounded-lg border border-ap-frame/20 dark:border-white/15 bg-white dark:bg-[#202421] px-2.5 py-2 text-xs font-semibold text-[#121413] dark:text-[#F6F3EC] hover:border-ap-clay dark:hover:border-[#D8FF2A] transition-colors"
                      >
                        <DownloadSimple className="w-4 h-4" aria-hidden="true" />
                      </a>
                    </div>
                  </div>
                ))}
              </div>

              {/* Circle-Safe Social & Email Profile Avatars (1080x1080 Baseline sRGB JPG) */}
              <div className="pt-4 border-t border-ap-frame/12 dark:border-white/10 space-y-3">
                <div className="space-y-0.5">
                  <h3 className="text-sm font-bold text-[#121413] dark:text-[#F6F3EC]">
                    Social &amp; Email Profile Avatars (Circle-Safe 1080x1080 JPG)
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Opaque baseline sRGB JPEGs padded for circular crops on Instagram, Gmail, Google Workspace, and LinkedIn.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {[
                    {
                      title: 'Asphalt + Volt (Primary)',
                      file: 'meetready-avatar-asphalt-1080.jpg',
                      spec: '1080x1080 · Instagram & Gmail',
                    },
                    {
                      title: '3D Emblem on Asphalt',
                      file: 'meetready-avatar-3d-asphalt-1080.jpg',
                      spec: '1080x1080 · Studio Metallic',
                    },
                    {
                      title: 'Mondo Clay + Chalk',
                      file: 'meetready-avatar-clay-1080.jpg',
                      spec: '1080x1080 · Coach & Meet Day',
                    },
                    {
                      title: 'Stadium Chalk + Clay',
                      file: 'meetready-avatar-chalk-1080.jpg',
                      spec: '1080x1080 · Light Surfaces',
                    },
                  ].map((avatar) => (
                    <div
                      key={avatar.file}
                      className="flex flex-col items-center gap-3 rounded-xl border border-ap-frame/15 dark:border-white/10 bg-[#FAF8F4] dark:bg-[#121413] p-4"
                    >
                      <img
                        src={`/brand/4k/${avatar.file}`}
                        alt={avatar.title}
                        className="w-20 h-20 rounded-full object-cover ring-1 ring-ap-frame/15 dark:ring-white/15"
                        decoding="async"
                      />
                      <div className="text-center space-y-0.5">
                        <div className="text-xs font-bold text-[#121413] dark:text-[#F6F3EC]">
                          {avatar.title}
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {avatar.spec}
                        </div>
                      </div>
                      <a
                        href={`/brand/4k/${avatar.file}`}
                        download={avatar.file}
                        className="min-h-[44px] w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-ap-frame/20 dark:border-white/15 bg-white dark:bg-[#202421] px-3 py-2 text-xs font-semibold text-[#121413] dark:text-[#F6F3EC] hover:border-ap-clay dark:hover:border-[#D8FF2A] transition-colors"
                      >
                        <DownloadSimple className="w-4 h-4" aria-hidden="true" />
                        <span>Download JPG</span>
                      </a>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* Consolidated 5-Link Colophon Footer */}
            <footer className="pt-5 border-t border-ap-frame/15 dark:border-ap-edge-dark flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-400">
              <div className="flex items-center gap-2.5">
                <AeroPulseLogo size="sm" />
                <span className="hidden sm:inline font-mono text-2xs">
                  MeetReady · Official Brand System
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-4 font-semibold">
                <a href="/brand" className="min-h-[44px] sm:min-h-0 inline-flex items-center hover:text-slate-950 dark:hover:text-white">Brand</a>
                <a href="/merch" className="min-h-[44px] sm:min-h-0 inline-flex items-center hover:text-slate-950 dark:hover:text-white">Merch</a>
                <a href="/procurement" className="min-h-[44px] sm:min-h-0 inline-flex items-center hover:text-slate-950 dark:hover:text-white">Trust &amp; Safety</a>
                <a href="/privacy" className="min-h-[44px] sm:min-h-0 inline-flex items-center hover:text-slate-950 dark:hover:text-white">Privacy</a>
                <a href="/terms" className="min-h-[44px] sm:min-h-0 inline-flex items-center hover:text-slate-950 dark:hover:text-white">Terms</a>
              </div>
            </footer>
          </main>
        </div>
      </div>
    </div>
  );
}
