import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, ExternalLink, X } from '../icons/PhosphorIcons';
import type {
  DistanceUnit,
  StreetExplorerBaseMap,
  StreetExplorerColorMode,
  UnifiedActivity,
} from '../../types';
import {
  computeRetrospectiveHighlights,
} from '../../physiology/retrospectiveHighlightsEngine';
import { resolveActivityDistanceMeters, resolveActivityIsoDate } from '../../physiology/retrospectiveEngine';
import { extractPolylinesFromActivities } from '../../utils/shareStudioCurator';
import { selectDominantRouteCluster } from '../../utils/shareStudioRouteWeb';
import { formatDistance, formatPace } from '../../utils/formatters';

export interface StreetExplorerViewProps {
  activities: UnifiedActivity[];
  distanceUnit: DistanceUnit;
  onSelectActivity: (activity: UnifiedActivity) => void;
  onOpenShareStudio: () => void;
}

const SPORT_COLORS: Record<string, string> = {
  Running: '#B83A24',
  Cycling: '#0D9488',
  Walking: '#1E4D36',
  Hiking: '#D97706',
  Other: '#6D28D9',
};

const SINGLE_SWATCHES = ['#B83A24', '#D8FF2A', '#0D9488', '#1E4D36', '#F6F3EC'];

const BASE_MAP_OPTIONS: Array<{ id: StreetExplorerBaseMap; label: string }> = [
  { id: 'ASPHALT', label: 'Asphalt' },
  { id: 'CHALK', label: 'Chalk' },
  { id: 'DARK_TILES', label: 'Dark Map' },
  { id: 'LIGHT_TILES', label: 'Light Map' },
];

const COLOR_MODE_OPTIONS: Array<{ id: StreetExplorerColorMode; label: string }> = [
  { id: 'BY_SPORT', label: 'By Sport' },
  { id: 'NEW_THIS_MONTH', label: 'New This Month' },
  { id: 'SINGLE_COLOR', label: 'Single Color' },
];

function classifyTrackSport(act: UnifiedActivity): keyof typeof SPORT_COLORS {
  if (act.subType === 'Walking') return 'Walking';
  if (act.subType === 'Hiking') return 'Hiking';
  if (act.sportCategory === 'Running') return 'Running';
  if (act.sportCategory === 'Cycling') return 'Cycling';
  return 'Other';
}

function latLngToTileXY(lat: number, lng: number, zoom: number): [number, number] {
  const n = Math.pow(2, zoom);
  const x = ((lng + 180) / 360) * n;
  const latRad = (lat * Math.PI) / 180;
  const y = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
  return [x, y];
}

function pointToSegDistSq(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return (px - x1) * (px - x1) + (py - y1) * (py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  const projX = x1 + t * dx;
  const projY = y1 + t * dy;
  return (px - projX) * (px - projX) + (py - projY) * (py - projY);
}

interface ExplorerTrackItem {
  activity: UnifiedActivity;
  sportKey: keyof typeof SPORT_COLORS;
  isRecentMonth: boolean;
  coords: [number, number][];
}

export const StreetExplorerView: React.FC<StreetExplorerViewProps> = ({
  activities,
  distanceUnit,
  onSelectActivity,
  onOpenShareStudio,
}) => {
  const [baseMap, setBaseMap] = useState<StreetExplorerBaseMap>('ASPHALT');
  const [colorMode, setColorMode] = useState<StreetExplorerColorMode>('BY_SPORT');
  const [singleColor, setSingleColor] = useState<string>('#B83A24');
  const [enabledSports, setEnabledSports] = useState<Set<string>>(
    () => new Set(['Running', 'Cycling', 'Walking', 'Hiking', 'Other'])
  );
  const [selectedActivityId, setSelectedActivityId] = useState<string | null>(null);
  const [hoveredActivityId, setHoveredActivityId] = useState<string | null>(null);
  const [mobileStyleDrawerOpen, setMobileStyleDrawerOpen] = useState(false);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const isDarkMap = baseMap === 'ASPHALT' || baseMap === 'DARK_TILES';
  const showTiles = baseMap === 'DARK_TILES' || baseMap === 'LIGHT_TILES';

  const latestIso = useMemo(
    () =>
      activities.reduce((mx, a) => {
        const d = resolveActivityIsoDate(a);
        return d > mx ? d : mx;
      }, '') || new Date().toISOString().slice(0, 10),
    [activities]
  );
  const recentMonthPrefix = latestIso.slice(0, 7);

  const tracks = useMemo<ExplorerTrackItem[]>(() => {
    const sorted = [...activities].sort((a, b) =>
      (b.startDateLocal || '').localeCompare(a.startDateLocal || '')
    );
    const out: ExplorerTrackItem[] = [];
    for (const act of sorted) {
      if (out.length >= 220) break;
      const polys = extractPolylinesFromActivities([act], 1);
      if (polys.length === 0) continue;
      out.push({
        activity: act,
        sportKey: classifyTrackSport(act),
        isRecentMonth: resolveActivityIsoDate(act).startsWith(recentMonthPrefix),
        coords: polys[0],
      });
    }
    return out;
  }, [activities, recentMonthPrefix]);

  const visibleTracks = useMemo(
    () => tracks.filter((t) => enabledSports.has(t.sportKey)),
    [tracks, enabledSports]
  );

  const highlights = useMemo(
    () =>
      computeRetrospectiveHighlights(activities, {
        distanceUnit,
        includeStravaSegments: true,
      }),
    [activities, distanceUnit]
  );

  const W = 920;
  const H = 640;

  const mapProjection = useMemo(() => {
    const allPolys = visibleTracks.map((t) => t.coords);
    const clusterSet = new Set(selectDominantRouteCluster(allPolys));
    const clustered = visibleTracks.filter((t) => clusterSet.has(t.coords));
    const activeSet = clustered.length > 0 ? clustered : visibleTracks;

    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLng = Infinity;
    let maxLng = -Infinity;
    for (const tr of activeSet) {
      for (const [lat, lng] of tr.coords) {
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
        if (lng < minLng) minLng = lng;
        if (lng > maxLng) maxLng = lng;
      }
    }
    if (!Number.isFinite(minLat)) {
      return { paths: [], tiles: [], count: 0 };
    }

    const midLat = (minLat + maxLat) / 2;
    const cosLat = Math.max(0.25, Math.cos((midLat * Math.PI) / 180));
    const latSpan = Math.max(0.012, maxLat - minLat);
    const lngSpan = Math.max(0.012, maxLng - minLng);
    const pad = 42;
    const scale = Math.min((W - pad * 2) / (lngSpan * cosLat), (H - pad * 2) / latSpan);
    const offX = (W - lngSpan * cosLat * scale) / 2;
    const offY = (H - latSpan * scale) / 2;

    const project = (lat: number, lng: number): [number, number] => [
      offX + (lng - minLng) * cosLat * scale,
      offY + (maxLat - lat) * scale,
    ];

    const paths = activeSet.map((tr) => {
      const pts = tr.coords.map(([lat, lng]) => project(lat, lng));
      const d = pts
        .map((p, i) => `${i === 0 ? 'M' : 'L'}${p[0].toFixed(1)},${p[1].toFixed(1)}`)
        .join(' ');
      return { ...tr, pts, d };
    });

    // Slippy map tiles for optional DARK_TILES / LIGHT_TILES backdrops (CartoDB Positron / Dark Matter)
    const zoom = 12;
    const [txMin, tyMin] = latLngToTileXY(maxLat, minLng, zoom);
    const [txMax, tyMax] = latLngToTileXY(minLat, maxLng, zoom);
    const tiles: Array<{ key: string; url: string; x: number; y: number; w: number; h: number }> = [];
    if (showTiles && txMax - txMin < 10 && tyMax - tyMin < 10) {
      const n = Math.pow(2, zoom);
      const tileToLatLng = (tx: number, ty: number): [number, number] => {
        const lng = (tx / n) * 360 - 180;
        const latRad = Math.atan(Math.sinh(Math.PI * (1 - (2 * ty) / n)));
        return [(latRad * 180) / Math.PI, lng];
      };
      const variant = baseMap === 'DARK_TILES' ? 'dark_all' : 'light_all';
      for (let tx = Math.floor(txMin) - 1; tx <= Math.floor(txMax) + 1; tx++) {
        for (let ty = Math.floor(tyMin) - 1; ty <= Math.floor(tyMax) + 1; ty++) {
          const [latN, lngW] = tileToLatLng(tx, ty);
          const [latS, lngE] = tileToLatLng(tx + 1, ty + 1);
          const [px1, py1] = project(latN, lngW);
          const [px2, py2] = project(latS, lngE);
          tiles.push({
            key: `${zoom}-${tx}-${ty}`,
            url: `https://a.basemaps.cartocdn.com/${variant}/${zoom}/${tx}/${ty}.png`,
            x: px1,
            y: py1,
            w: px2 - px1,
            h: py2 - py1,
          });
        }
      }
    }

    return { paths, tiles, count: paths.length };
  }, [visibleTracks, showTiles, baseMap]);

  const sportCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const tr of tracks) counts[tr.sportKey] = (counts[tr.sportKey] || 0) + 1;
    return counts;
  }, [tracks]);

  const resolveStroke = (tr: ExplorerTrackItem): string => {
    if (colorMode === 'BY_SPORT') return SPORT_COLORS[tr.sportKey] || '#B83A24';
    if (colorMode === 'NEW_THIS_MONTH') {
      return tr.isRecentMonth ? '#D8FF2A' : isDarkMap ? '#B83A24' : '#121413';
    }
    return singleColor;
  };

  const selectedTrack =
    mapProjection.paths.find((p) => p.activity.id === selectedActivityId) || null;
  const hoveredTrack =
    mapProjection.paths.find((p) => p.activity.id === hoveredActivityId) || null;

  const findNearestTrack = (clientX: number, clientY: number): string | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    const px = ((clientX - rect.left) / rect.width) * W;
    const py = ((clientY - rect.top) / rect.height) * H;
    let bestId: string | null = null;
    let bestDistSq = 18 * 18;
    for (const tr of mapProjection.paths) {
      for (let i = 1; i < tr.pts.length; i++) {
        const dSq = pointToSegDistSq(px, py, tr.pts[i - 1][0], tr.pts[i - 1][1], tr.pts[i][0], tr.pts[i][1]);
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestId = tr.activity.id;
        }
      }
    }
    return bestId;
  };

  useEffect(() => {
    if (selectedActivityId && !visibleTracks.some((t) => t.activity.id === selectedActivityId)) {
      setSelectedActivityId(null);
    }
  }, [visibleTracks, selectedActivityId]);

  const toggleSport = (sp: string) => {
    setEnabledSports((prev) => {
      const next = new Set(prev);
      if (next.has(sp) && next.size > 1) next.delete(sp);
      else next.add(sp);
      return next;
    });
  };

  const streetVal =
    distanceUnit === 'km'
      ? `${highlights.hometownStreets.uniqueStreetKm}`
      : `${highlights.hometownStreets.uniqueStreetMiles}`;
  const recentNewCount = visibleTracks.filter((t) => t.isRecentMonth).length;
  const completionPct = Math.min(99, Math.max(4, highlights.hometownStreets.newRoadPct || 0));

  const US_STATE_NAMES: Record<string, string> = {
    AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California',
    CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', FL: 'Florida', GA: 'Georgia',
    HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa',
    KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland',
    MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri',
    MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey',
    NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio',
    OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina',
    SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont',
    VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming',
    DC: 'Washington, D.C.',
  };
  const expandRegionName = (label: string) => {
    const trimmed = (label || '').trim();
    const upper = trimmed.toUpperCase();
    return US_STATE_NAMES[upper] || trimmed;
  };

  const areaRows = useMemo(() => {
    const st = highlights.territory.statesVisited;
    if (st.length === 0) {
      return [{ name: expandRegionName(highlights.hometownStreets.hometownLabel || 'Home Area'), pct: completionPct }];
    }
    return st.slice(0, 4).map((code, i) => ({
      name: i === 0 ? expandRegionName(highlights.hometownStreets.hometownLabel || code) : expandRegionName(code),
      pct: Math.max(12, Math.min(96, Math.round(completionPct * (1 - i * 0.22)))),
    }));
  }, [highlights, completionPct]);

  return (
    <section
      data-testid="street-explorer-view"
      className={`rounded-xl overflow-hidden border transition-colors ${
        isDarkMap
          ? 'bg-[#121413] text-[#F6F3EC] border-[#2C312E]'
          : 'bg-[#F6F3EC] text-[#121413] border-[#CFC9BC]'
      }`}
    >
      {/* Slim Configurable Toolbar */}
      <div
        className={`px-4 sm:px-6 py-3 border-b flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5 sm:gap-3 ${
          isDarkMap ? 'border-[#2C312E] bg-[#161917]' : 'border-[#CFC9BC] bg-[#FAF8F4]'
        }`}
      >
        <div className="flex items-center justify-between sm:justify-start gap-3">
          <h1 className="font-sans text-lg font-extrabold tracking-tight leading-none">
            Street Explorer
          </h1>
          <button
            type="button"
            aria-expanded={mobileStyleDrawerOpen}
            onClick={() => setMobileStyleDrawerOpen((v) => !v)}
            className={`sm:hidden min-h-[44px] px-3.5 rounded-full border text-xs font-bold whitespace-nowrap cursor-pointer ${
              isDarkMap
                ? 'border-[#2C312E] text-[#F6F3EC] bg-[#1E2220]'
                : 'border-[#CFC9BC] text-[#121413] bg-[#EDE9DF]'
            }`}
          >
            {mobileStyleDrawerOpen ? 'Done' : 'Map style'}
          </button>
          <div role="group" aria-label="Base map style" className="hidden sm:inline-flex flex-wrap gap-1">
            {BASE_MAP_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                data-testid={`explorer-basemap-${opt.id.toLowerCase()}`}
                aria-pressed={baseMap === opt.id}
                onClick={() => setBaseMap(opt.id)}
                className={`min-h-[38px] sm:min-h-[30px] px-3 rounded-full font-mono text-[11px] font-bold whitespace-nowrap cursor-pointer transition-colors ${
                  baseMap === opt.id
                    ? isDarkMap
                      ? 'bg-[#D8FF2A] text-[#121413]'
                      : 'bg-[#121413] text-[#F6F3EC]'
                    : isDarkMap
                      ? 'text-[#A39E93] hover:bg-[#242826]'
                      : 'text-[#57544D] hover:bg-[#EDE9DF]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className={`${mobileStyleDrawerOpen ? 'flex' : 'hidden'} sm:flex flex-wrap items-center gap-2`}>
          <div role="group" aria-label="Base map style mobile" className="sm:hidden flex flex-wrap gap-1.5 w-full">
            {BASE_MAP_OPTIONS.map((opt) => (
              <button
                key={`mob-${opt.id}`}
                type="button"
                aria-pressed={baseMap === opt.id}
                onClick={() => setBaseMap(opt.id)}
                className={`min-h-[44px] px-3.5 rounded-full font-mono text-[11px] font-bold whitespace-nowrap cursor-pointer transition-colors ${
                  baseMap === opt.id
                    ? isDarkMap
                      ? 'bg-[#D8FF2A] text-[#121413]'
                      : 'bg-[#121413] text-[#F6F3EC]'
                    : isDarkMap
                      ? 'text-[#A39E93] bg-[#202422]'
                      : 'text-[#57544D] bg-[#EDE9DF]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <div role="group" aria-label="Track color mode" className="inline-flex flex-wrap gap-1.5 sm:gap-1">
            {COLOR_MODE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                data-testid={`explorer-color-${opt.id.toLowerCase()}`}
                aria-pressed={colorMode === opt.id}
                onClick={() => setColorMode(opt.id)}
                className={`min-h-[44px] sm:min-h-[30px] px-3.5 sm:px-3 rounded-full font-mono text-[11px] font-bold whitespace-nowrap cursor-pointer transition-colors ${
                  colorMode === opt.id
                    ? 'bg-[#B83A24] text-white'
                    : isDarkMap
                      ? 'text-[#A39E93] hover:bg-[#242826]'
                      : 'text-[#57544D] hover:bg-[#EDE9DF]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          {colorMode === 'SINGLE_COLOR' && (
            <div className="inline-flex items-center gap-1.5">
              {SINGLE_SWATCHES.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  aria-label={`Color ${hex}`}
                  onClick={() => setSingleColor(hex)}
                  className={`w-8 h-8 sm:w-6 sm:h-6 rounded-full border-2 cursor-pointer ${
                    singleColor === hex ? 'border-white scale-110' : 'border-transparent'
                  }`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Main 68/32 Open Hairline Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12">
        {/* Left Interactive Map Light-Table */}
        <div className="lg:col-span-8 relative min-h-[420px] lg:min-h-[580px] flex flex-col">
          <svg
            ref={svgRef}
            data-testid="explorer-map-svg"
            viewBox={`0 0 ${W} ${H}`}
            className="w-full h-full flex-1 block cursor-crosshair select-none"
            onMouseMove={(e) => setHoveredActivityId(findNearestTrack(e.clientX, e.clientY))}
            onMouseLeave={() => setHoveredActivityId(null)}
            onClick={(e) => {
              const hit = findNearestTrack(e.clientX, e.clientY);
              if (hit) setSelectedActivityId(hit);
            }}
          >
            <rect width={W} height={H} fill={isDarkMap ? '#121413' : '#F6F3EC'} />
            {/* Optional architectural grid lines when no slippy tiles */}
            {!showTiles &&
              Array.from({ length: 12 }, (_, i) => (
                <line
                  key={`gx-${i}`}
                  x1={(i + 1) * (W / 13)}
                  x2={(i + 1) * (W / 13)}
                  y1={0}
                  y2={H}
                  stroke={isDarkMap ? '#1C201E' : '#E7E2D8'}
                  strokeWidth="1"
                />
              ))}
            {!showTiles &&
              Array.from({ length: 8 }, (_, i) => (
                <line
                  key={`gy-${i}`}
                  x1={0}
                  x2={W}
                  y1={(i + 1) * (H / 9)}
                  y2={(i + 1) * (H / 9)}
                  stroke={isDarkMap ? '#1C201E' : '#E7E2D8'}
                  strokeWidth="1"
                />
              ))}
            {showTiles &&
              mapProjection.tiles.map((t) => (
                <image
                  key={t.key}
                  href={t.url}
                  x={t.x}
                  y={t.y}
                  width={t.w + 0.5}
                  height={t.h + 0.5}
                  opacity={baseMap === 'DARK_TILES' ? 0.68 : 0.78}
                />
              ))}

            {mapProjection.paths.map((tr) => {
              const isSelected = tr.activity.id === selectedActivityId;
              const isHovered = tr.activity.id === hoveredActivityId;
              const stroke = resolveStroke(tr);
              return (
                <g key={tr.activity.id}>
                  {isDarkMap && (
                    <path
                      d={tr.d}
                      fill="none"
                      stroke={isSelected ? '#D8FF2A' : stroke}
                      strokeOpacity={isSelected || isHovered ? 0.34 : 0.18}
                      strokeWidth={isSelected ? 9 : isHovered ? 8 : 6}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      pointerEvents="none"
                    />
                  )}
                  <path
                    data-testid={`explorer-track-${tr.activity.id}`}
                    d={tr.d}
                    fill="none"
                    stroke={isSelected ? '#FFFFFF' : stroke}
                    strokeOpacity={isSelected || isHovered ? 1 : tr.isRecentMonth && colorMode === 'NEW_THIS_MONTH' ? 0.95 : 0.72}
                    strokeWidth={isSelected ? 4.2 : isHovered ? 3.8 : tr.isRecentMonth && colorMode === 'NEW_THIS_MONTH' ? 3 : 2.1}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="cursor-pointer transition-opacity"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedActivityId(tr.activity.id);
                    }}
                  />
                </g>
              );
            })}

            {mapProjection.paths.length === 0 && (
              <text
                x={W / 2}
                y={H / 2}
                textAnchor="middle"
                fontFamily="JetBrains Mono, monospace"
                fontSize="14"
                fill={isDarkMap ? '#A39E93' : '#57544D'}
              >
                No GPS tracks match this filter yet — sync or import GPX/FIT files.
              </text>
            )}
          </svg>

          {/* Subtle Hover Callout */}
          {hoveredTrack && !selectedTrack && (
            <div className="absolute top-3 left-3 px-3 py-1.5 rounded-md bg-[#121413]/92 text-[#F6F3EC] border border-[#2C312E] font-mono text-[11px] tabular-nums pointer-events-none">
              <strong className="font-sans font-bold">{hoveredTrack.activity.name}</strong> ·{' '}
              {resolveActivityIsoDate(hoveredTrack.activity)} ·{' '}
              {formatDistance(resolveActivityDistanceMeters(hoveredTrack.activity), distanceUnit, 1)}{' '}
              <span className="text-[#D8FF2A]">(Click to open)</span>
            </div>
          )}

          {/* Selected Track Inspector Overlay (Clickable → Full Activity Record) */}
          {selectedTrack && (
            <div
              data-testid="explorer-track-inspector"
              className="absolute bottom-3 left-3 right-3 sm:right-auto sm:min-w-[330px] p-4 rounded-xl bg-[#121413] text-[#F6F3EC] border border-[#D8FF2A]/50 shadow-xl space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#D8FF2A]">
                    {selectedTrack.sportKey} · {resolveActivityIsoDate(selectedTrack.activity)}
                  </div>
                  <div className="text-sm font-extrabold leading-tight mt-0.5">
                    {selectedTrack.activity.name}
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Close track details"
                  onClick={() => setSelectedActivityId(null)}
                  className="min-h-[34px] min-w-[34px] rounded-full border border-[#2C312E] inline-flex items-center justify-center cursor-pointer hover:bg-[#242826]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex flex-wrap gap-4 font-mono text-xs tabular-nums text-[#D6D1C7]">
                <span>
                  {formatDistance(resolveActivityDistanceMeters(selectedTrack.activity), distanceUnit, 2)}
                </span>
                {selectedTrack.activity.avgPaceSecsPerKm ? (
                  <span>{formatPace(selectedTrack.activity.avgPaceSecsPerKm, distanceUnit)}</span>
                ) : null}
                {selectedTrack.activity.avgHr > 0 ? (
                  <span>{Math.round(selectedTrack.activity.avgHr)} bpm</span>
                ) : null}
              </div>
              <button
                type="button"
                data-testid="explorer-open-activity-btn"
                onClick={() => onSelectActivity(selectedTrack.activity)}
                className="min-h-[40px] w-full px-4 rounded-full bg-[#D8FF2A] text-[#121413] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <span>Open Activity Record</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Sport Filter Legend */}
          <div
            className={`px-4 py-2.5 border-t flex flex-wrap items-center gap-3 text-[11px] font-mono ${
              isDarkMap ? 'border-[#2C312E] bg-[#161917]' : 'border-[#CFC9BC] bg-[#FAF8F4]'
            }`}
          >
            {Object.entries(SPORT_COLORS).map(([sp, hex]) => {
              const cnt = sportCounts[sp] || 0;
              if (cnt === 0) return null;
              const active = enabledSports.has(sp);
              return (
                <button
                  key={sp}
                  type="button"
                  onClick={() => toggleSport(sp)}
                  aria-pressed={active}
                  className={`min-h-[44px] sm:min-h-[28px] px-2 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                    active ? 'opacity-100' : 'opacity-40'
                  }`}
                >
                  <span
                    className="w-3 h-1 rounded-full inline-block"
                    style={{ backgroundColor: colorMode === 'SINGLE_COLOR' ? singleColor : hex }}
                  />
                  <span>
                    {sp} ({cnt})
                  </span>
                </button>
              );
            })}
            <span className="ml-auto opacity-70 hidden sm:inline">Click any track to inspect</span>
          </div>
        </div>

        {/* Right 32% Open Hairline Rail */}
        <aside
          className={`lg:col-span-4 p-5 sm:p-6 flex flex-col justify-between gap-6 border-t lg:border-t-0 lg:border-l ${
            isDarkMap ? 'border-[#2C312E]' : 'border-[#CFC9BC]'
          }`}
        >
          <div className="space-y-6">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="font-sans text-sm font-bold opacity-80">
                  {expandRegionName(highlights.hometownStreets.hometownLabel || 'Hometown Streets')}
                </div>
                <div className="font-['Barlow_Condensed',sans-serif] text-6xl font-extrabold leading-none tracking-tight mt-1 tabular-nums">
                  {streetVal}{' '}
                  <span className="text-2xl opacity-75">unique {distanceUnit}</span>
                </div>
                <div className="font-mono text-xs opacity-75 mt-1 tabular-nums">
                  {completionPct}% unique road segments · {mapProjection.count} tracks plotted
                </div>
              </div>
              <svg
                width="56"
                height="56"
                viewBox="0 0 56 56"
                className="shrink-0 mt-1"
                aria-hidden="true"
              >
                <circle
                  cx="28"
                  cy="28"
                  r="23"
                  fill="none"
                  stroke={isDarkMap ? '#262B28' : '#E2DDD1'}
                  strokeWidth="5"
                />
                <circle
                  cx="28"
                  cy="28"
                  r="23"
                  fill="none"
                  stroke={isDarkMap ? '#D8FF2A' : '#B83A24'}
                  strokeWidth="5"
                  strokeLinecap="round"
                  strokeDasharray={`${(completionPct / 100) * 144.5} 144.5`}
                  transform="rotate(-90 28 28)"
                />
                <text
                  x="28"
                  y="32"
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight="700"
                  fontFamily="JetBrains Mono, monospace"
                  fill={isDarkMap ? '#F6F3EC' : '#121413'}
                >
                  {completionPct}%
                </text>
              </svg>
            </div>

            {areaRows.length > 1 && (
            <div className="space-y-3.5">
              {areaRows.map((row) => (
                <div key={row.name} className="space-y-1">
                  <div className="flex justify-between text-xs font-mono tabular-nums">
                    <span className="font-sans font-semibold">{row.name}</span>
                    <span>{row.pct}%</span>
                  </div>
                  <div
                    className={`h-[3px] rounded-full overflow-hidden w-full ${isDarkMap ? 'bg-[#2C312E]' : 'bg-[#E2DDD1]'}`}
                  >
                    <div
                      className="h-full rounded-full bg-[#B83A24]"
                      style={{ width: `${row.pct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
            )}

            {visibleTracks.length > 0 && (
              <div
                className={`pt-4 border-t space-y-2 ${
                  isDarkMap ? 'border-[#2C312E]' : 'border-[#CFC9BC]'
                }`}
              >
                <div className="font-sans text-xs font-bold uppercase tracking-wider opacity-70">
                  Recent Explored Routes
                </div>
                <div className="space-y-1.5">
                  {visibleTracks.slice(0, 4).map((tr) => {
                    const isSel = tr.activity.id === selectedActivityId;
                    return (
                      <button
                        key={tr.activity.id}
                        type="button"
                        onClick={() => setSelectedActivityId(tr.activity.id)}
                        className={`w-full px-3 py-2 rounded-xl text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                          isSel
                            ? isDarkMap
                              ? 'bg-[#D8FF2A]/16 text-[#F6F3EC]'
                              : 'bg-[#B83A24]/10 text-[#121413]'
                            : isDarkMap
                              ? 'hover:bg-[#1E2220]'
                              : 'hover:bg-[#EDE9DF]/70'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: SPORT_COLORS[tr.sportKey] || '#B83A24' }}
                          />
                          <span className="min-w-0 block">
                            <span className="block text-xs font-semibold truncate">
                              {tr.activity.name}
                            </span>
                            <span className="block font-mono text-[11px] opacity-65 tabular-nums">
                              {resolveActivityIsoDate(tr.activity)}
                            </span>
                          </span>
                        </span>
                        <span className="font-mono text-[11px] font-bold tabular-nums shrink-0 opacity-85">
                          {formatDistance(resolveActivityDistanceMeters(tr.activity), distanceUnit, 1)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div
              className={`pt-4 border-t font-mono text-xs tabular-nums ${
                isDarkMap ? 'border-[#2C312E]' : 'border-[#CFC9BC]'
              }`}
            >
              <strong
                className={`font-['Barlow_Condensed',sans-serif] text-3xl font-extrabold mr-2 ${
                  isDarkMap ? 'text-[#D8FF2A]' : 'text-[#1E4D36]'
                }`}
              >
                {recentNewCount}
              </strong>
              <span className="opacity-80">tracks logged this month</span>
            </div>
          </div>

          <button
            type="button"
            data-testid="explorer-open-share-studio-btn"
            onClick={onOpenShareStudio}
            className="min-h-[44px] w-full px-5 rounded-full bg-[#B83A24] hover:bg-[#9E2E1A] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <span>Open in Share Studio</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        </aside>
      </div>
    </section>
  );
};
