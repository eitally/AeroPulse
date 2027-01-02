import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Compass, KeyRound, Layers, Maximize2, Navigation, Sparkles } from "./icons/PhosphorIcons";
import { DistanceUnit, MapTileProvider, StravaSegmentEffort, UnifiedActivity } from '../types';
import { formatDistance, formatPace, formatStopwatch } from '../utils/formatters';
import {
  HR_GRADIENT_CSS_RAMP,
  interpolateShortBlendZoneColor,
} from '../physiology/zoneColors';

export type MapTileStyle = 'DARK' | 'CHALK' | 'STREET' | 'TOPO' | 'SATELLITE';
export type RouteColorMode = 'STRAVA' | 'POWER' | 'HR' | 'ALTITUDE';

interface ResolvedTileConfig {
  label: string;
  url: string;
  attribution: string;
  maxZoom: number;
  tileSize?: number;
  zoomOffset?: number;
  providerBadge: string;
}

function getStoredMapTileSettings(): {
  apiKey: string;
  provider: MapTileProvider;
} {
  try {
    const savedKey =
      localStorage.getItem('aeropulse_map_tile_api_key') ||
      (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_MAPBOX_ACCESS_TOKEN ||
      '';
    const savedProvider =
      (localStorage.getItem('aeropulse_map_tile_provider') as MapTileProvider | null) ||
      (savedKey.trim().startsWith('pk.')
        ? 'MAPBOX'
        : savedKey.trim()
          ? 'THUNDERFOREST'
          : 'OSM_KEYLESS');
    return {
      apiKey: savedKey.trim(),
      provider: savedProvider,
    };
  } catch {
    return { apiKey: '', provider: 'OSM_KEYLESS' };
  }
}

function buildTileConfigs(
  provider: MapTileProvider,
  rawApiKey: string
): Record<MapTileStyle, ResolvedTileConfig> {
  const key = rawApiKey.trim();
  const isMapbox =
    key.length > 0 && (provider === 'MAPBOX' || key.startsWith('pk.') || key.startsWith('sk.'));
  const isThunderforest = key.length > 0 && !isMapbox && provider === 'THUNDERFOREST';

  if (isMapbox) {
    const encKey = encodeURIComponent(key);
    return {
      DARK: {
        label: 'Mapbox Dark',
        url: `https://api.mapbox.com/styles/v1/mapbox/dark-v11/tiles/512/{z}/{x}/{y}@2x?access_token=${encKey}`,
        attribution: '&copy; Mapbox &copy; OpenStreetMap',
        maxZoom: 20,
        tileSize: 512,
        zoomOffset: -1,
        providerBadge: 'Mapbox API Key Active',
      },
      CHALK: {
        label: 'Mapbox Chalk',
        url: `https://api.mapbox.com/styles/v1/mapbox/light-v11/tiles/512/{z}/{x}/{y}@2x?access_token=${encKey}`,
        attribution: '&copy; Mapbox &copy; OpenStreetMap',
        maxZoom: 20,
        tileSize: 512,
        zoomOffset: -1,
        providerBadge: 'Mapbox API Key Active',
      },
      STREET: {
        label: 'Mapbox Streets',
        url: `https://api.mapbox.com/styles/v1/mapbox/streets-v12/tiles/512/{z}/{x}/{y}@2x?access_token=${encKey}`,
        attribution: '&copy; Mapbox &copy; OpenStreetMap',
        maxZoom: 20,
        tileSize: 512,
        zoomOffset: -1,
        providerBadge: 'Mapbox API Key Active',
      },
      TOPO: {
        label: 'Mapbox Outdoors',
        url: `https://api.mapbox.com/styles/v1/mapbox/outdoors-v12/tiles/512/{z}/{x}/{y}@2x?access_token=${encKey}`,
        attribution: '&copy; Mapbox &copy; OpenStreetMap',
        maxZoom: 20,
        tileSize: 512,
        zoomOffset: -1,
        providerBadge: 'Mapbox API Key Active',
      },
      SATELLITE: {
        label: 'Mapbox Satellite',
        url: `https://api.mapbox.com/styles/v1/mapbox/satellite-streets-v12/tiles/512/{z}/{x}/{y}@2x?access_token=${encKey}`,
        attribution: '&copy; Mapbox &copy; Maxar',
        maxZoom: 20,
        tileSize: 512,
        zoomOffset: -1,
        providerBadge: 'Mapbox API Key Active',
      },
    };
  }

  if (isThunderforest) {
    const encKey = encodeURIComponent(key);
    return {
      DARK: {
        label: 'Dark Transport',
        url: `https://tile.thunderforest.com/transport-dark/{z}/{x}/{y}.png?apikey=${encKey}`,
        attribution: '&copy; Thunderforest &copy; OpenStreetMap',
        maxZoom: 19,
        providerBadge: 'OpenCycleMap / Thunderforest Key Active',
      },
      CHALK: {
        label: 'Chalk Topo',
        url: `https://tile.thunderforest.com/outdoors/{z}/{x}/{y}.png?apikey=${encKey}`,
        attribution: '&copy; Thunderforest &copy; OpenStreetMap',
        maxZoom: 19,
        providerBadge: 'OpenCycleMap / Thunderforest Key Active',
      },
      STREET: {
        label: 'OpenCycleMap',
        url: `https://tile.thunderforest.com/cycle/{z}/{x}/{y}.png?apikey=${encKey}`,
        attribution: '&copy; Thunderforest &copy; OpenStreetMap',
        maxZoom: 19,
        providerBadge: 'OpenCycleMap / Thunderforest Key Active',
      },
      TOPO: {
        label: 'Outdoors Topo',
        url: `https://tile.thunderforest.com/outdoors/{z}/{x}/{y}.png?apikey=${encKey}`,
        attribution: '&copy; Thunderforest &copy; OpenStreetMap',
        maxZoom: 19,
        providerBadge: 'OpenCycleMap / Thunderforest Key Active',
      },
      SATELLITE: {
        label: 'Landscape',
        url: `https://tile.thunderforest.com/landscape/{z}/{x}/{y}.png?apikey=${encKey}`,
        attribution: '&copy; Thunderforest &copy; OpenStreetMap',
        maxZoom: 19,
        providerBadge: 'OpenCycleMap / Thunderforest Key Active',
      },
    };
  }

  return {
    DARK: {
      label: 'Dark Canvas',
      url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
      attribution: '&copy; CARTO &copy; OpenStreetMap',
      maxZoom: 20,
      providerBadge: 'CARTO Dark Matter',
    },
    CHALK: {
      label: 'Stadium Chalk',
      url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
      providerBadge: 'OpenStreetMap Chalk',
    },
    STREET: {
      label: 'OpenStreetMap',
      url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
      providerBadge: 'OpenStreetMap Keyless',
    },
    TOPO: {
      label: 'Topo Terrain',
      url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
      attribution: '&copy; Esri &copy; OpenStreetMap',
      maxZoom: 18,
      providerBadge: 'OpenStreetMap Keyless',
    },
    SATELLITE: {
      label: 'Satellite',
      url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      attribution: '&copy; Esri World Imagery',
      maxZoom: 18,
      providerBadge: 'OpenStreetMap Keyless',
    },
  };
}

function colorForMetricFraction(frac: number): string {
  return interpolateShortBlendZoneColor(frac);
}

/**
 * Custom Leaflet Canvas layer rendering a dark-cased GPS route with short-blend
 * per-vertex linear gradients (crisp zone plateaus + smooth ~15-25m boundary blends).
 */
function createShortBlendGradientLayer(
  coords: [number, number][],
  colors: string[],
  opacity: number
): L.Layer {
  const GradientLayer = L.Layer.extend({
    onAdd(map: L.Map) {
      const self = this as unknown as {
        _map: L.Map;
        _canvas: HTMLCanvasElement;
        _reset: () => void;
      };
      self._map = map;
      const canvas = L.DomUtil.create('canvas', 'leaflet-zoom-animated pointer-events-none') as HTMLCanvasElement;
      canvas.style.pointerEvents = 'none';
      self._canvas = canvas;
      const pane = map.getPane('overlayPane');
      if (pane) pane.appendChild(canvas);
      self._reset = () => {
        const size = map.getSize();
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const topLeft = map.containerPointToLayerPoint([0, 0]);
        L.DomUtil.setPosition(canvas, topLeft);
        canvas.width = Math.max(1, Math.round(size.x * dpr));
        canvas.height = Math.max(1, Math.round(size.y * dpr));
        canvas.style.width = `${size.x}px`;
        canvas.style.height = `${size.y}px`;
        const ctx = canvas.getContext('2d');
        if (!ctx || coords.length < 2) return;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, size.x, size.y);

        // Downsample very long streams gently to <= 650 vertices for 60fps pan/zoom
        const stride = Math.max(1, Math.floor(coords.length / 650));
        const pts: Array<{ x: number; y: number; c: string }> = [];
        for (let i = 0; i < coords.length; i += stride) {
          const pt = map.latLngToContainerPoint(coords[i]);
          pts.push({ x: pt.x, y: pt.y, c: colors[i] || '#2563EB' });
        }
        if (stride > 1) {
          const lastIdx = coords.length - 1;
          const pt = map.latLngToContainerPoint(coords[lastIdx]);
          pts.push({ x: pt.x, y: pt.y, c: colors[lastIdx] || '#2563EB' });
        }
        if (pts.length < 2) return;

        // Pass 1: Subtle dark road contrast casing (readable on Dark, Street, Topo & Satellite)
        ctx.save();
        ctx.globalAlpha = opacity * 0.72;
        ctx.strokeStyle = '#0D100F';
        ctx.lineWidth = 7.5;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) {
          ctx.lineTo(pts[i].x, pts[i].y);
        }
        ctx.stroke();
        ctx.restore();

        // Pass 2: Crisp zone plateaus + tight per-vertex linear-gradient transitions
        ctx.save();
        ctx.globalAlpha = opacity;
        ctx.lineWidth = 4.4;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (let i = 0; i < pts.length - 1; i++) {
          const p0 = pts[i];
          const p1 = pts[i + 1];
          const dx = p1.x - p0.x;
          const dy = p1.y - p0.y;
          if (dx * dx + dy * dy < 0.25) continue;
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          if (p0.c === p1.c) {
            ctx.strokeStyle = p0.c;
          } else {
            const grad = ctx.createLinearGradient(p0.x, p0.y, p1.x, p1.y);
            grad.addColorStop(0, p0.c);
            grad.addColorStop(1, p1.c);
            ctx.strokeStyle = grad;
          }
          ctx.stroke();
        }
        ctx.restore();
      };
      map.on('moveend zoomend viewreset resize', self._reset);
      self._reset();
    },
    onRemove(map: L.Map) {
      const self = this as unknown as {
        _canvas?: HTMLCanvasElement;
        _reset?: () => void;
      };
      if (self._reset) map.off('moveend zoomend viewreset resize', self._reset);
      if (self._canvas && self._canvas.parentNode) {
        self._canvas.parentNode.removeChild(self._canvas);
      }
    },
  });
  return new (GradientLayer as unknown as new () => L.Layer)();
}

interface SingleActivityMapProps {
  mode: 'SINGLE';
  activity: UnifiedActivity;
  distanceUnit: DistanceUnit;
  activeStreamIndex?: number | null;
  onHoverStreamIndex?: (index: number | null) => void;
  zoomStreamRange?: [number, number] | null;
  selectedSegmentId?: string | null;
  onSelectSegmentId?: (segmentId: string) => void;
  onOpenMapSettings?: () => void;
  heightClass?: string;
  compact?: boolean;
  hideSatellite?: boolean;
  minimalThumbnail?: boolean;
  defaultTileStyle?: MapTileStyle;
}

interface MultiActivityMapProps {
  mode: 'MULTI';
  activities: UnifiedActivity[];
  highlightedActivityId?: string | null;
  onSelectActivity: (activity: UnifiedActivity) => void;
  onHoverActivity?: (activityId: string | null) => void;
  onOpenMapSettings?: () => void;
  distanceUnit: DistanceUnit;
  heightClass?: string;
}

export type InteractiveRouteMapProps = SingleActivityMapProps | MultiActivityMapProps;

const InteractiveRouteMapInner: React.FC<InteractiveRouteMapProps> = (props) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const routeLayersRef = useRef<L.LayerGroup | null>(null);
  const cursorLayerRef = useRef<L.LayerGroup | null>(null);

  const defaultColorModeForActivity = (act?: UnifiedActivity): RouteColorMode => {
    if (!act?.streams) return 'HR';
    if (act.streams.heartrate && act.streams.heartrate.some((v) => v > 40)) return 'HR';
    if (
      (act.streams.watts && act.streams.watts.some((v) => v > 0)) ||
      (act.streams.velocitySmooth && act.streams.velocitySmooth.some((v) => v > 0.5))
    ) {
      return 'POWER';
    }
    return 'STRAVA';
  };

  const controlledTileStyle = props.mode === 'SINGLE' ? props.defaultTileStyle : undefined;
  const [hasUserSelectedTile, setHasUserSelectedTile] = useState<boolean>(Boolean(controlledTileStyle));
  const [tileStyle, setTileStyle] = useState<MapTileStyle>(() =>
    controlledTileStyle ||
    (typeof document !== 'undefined' && !document.documentElement.classList.contains('dark')
      ? 'STREET'
      : 'DARK')
  );
  useEffect(() => {
    if (controlledTileStyle) {
      setHasUserSelectedTile(true);
      setTileStyle(controlledTileStyle);
    }
  }, [controlledTileStyle]);
  useEffect(() => {
    if (hasUserSelectedTile || typeof document === 'undefined') return;
    const syncThemeTile = () => {
      const isDarkDoc = document.documentElement.classList.contains('dark');
      setTileStyle(isDarkDoc ? 'DARK' : 'STREET');
    };
    syncThemeTile();
    const obs = new MutationObserver(syncThemeTile);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, [hasUserSelectedTile]);
  const [colorMode, setColorMode] = useState<RouteColorMode>(() =>
    props.mode === 'SINGLE' ? defaultColorModeForActivity(props.activity) : 'STRAVA'
  );
  const singleActId = props.mode === 'SINGLE' ? props.activity.id : null;
  useEffect(() => {
    if (props.mode === 'SINGLE') {
      setColorMode(defaultColorModeForActivity(props.activity));
    }
  }, [singleActId]);
  const [autoFitZoomWindow, setAutoFitZoomWindow] = useState<boolean>(true);
  const [isOfflineVectorMode, setIsOfflineVectorMode] = useState<boolean>(
    () => typeof navigator !== 'undefined' && navigator.onLine === false
  );
  const [mapSettings, setMapSettings] = useState<{ apiKey: string; provider: MapTileProvider }>(
    () => getStoredMapTileSettings()
  );

  const hideSatellite = props.mode === 'SINGLE' && Boolean(props.hideSatellite);
  useEffect(() => {
    if (hideSatellite && tileStyle === 'SATELLITE') {
      setTileStyle('DARK');
    }
  }, [hideSatellite, tileStyle]);

  useEffect(() => {
    const onOffline = () => setIsOfflineVectorMode(true);
    const onOnline = () => setIsOfflineVectorMode(false);
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, []);

  // Sync when user updates Mapbox / OpenStreetMap API key in DataSourcesModal
  useEffect(() => {
    const handleConfigUpdate = () => {
      setMapSettings(getStoredMapTileSettings());
    };
    window.addEventListener('aeropulse-map-config-updated', handleConfigUpdate);
    window.addEventListener('storage', handleConfigUpdate);
    return () => {
      window.removeEventListener('aeropulse-map-config-updated', handleConfigUpdate);
      window.removeEventListener('storage', handleConfigUpdate);
    };
  }, []);

  const tileConfigs = useMemo(
    () => buildTileConfigs(mapSettings.provider, mapSettings.apiKey),
    [mapSettings.provider, mapSettings.apiKey]
  );

  // Extract coordinates for SINGLE mode
  const singleCoords = useMemo((): [number, number][] => {
    if (props.mode !== 'SINGLE') return [];
    const stLatLng = props.activity.streams?.latlng;
    if (Array.isArray(stLatLng) && stLatLng.length >= 2) {
      return stLatLng;
    }
    if (Array.isArray(props.activity.routeLatLngs) && props.activity.routeLatLngs.length >= 2) {
      return props.activity.routeLatLngs;
    }
    return [];
  }, [props]);

  // Initialize Leaflet Map instance once
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [37.3382, -121.8863],
      zoom: 12,
      zoomControl: false,
      attributionControl: true,
    });
    if (isCompact) {
      map.attributionControl?.setPrefix(false);
    }

    L.control.zoom({ position: 'bottomright' }).addTo(map);

    const cfg = tileConfigs[tileStyle];
    const tl = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: cfg.maxZoom,
      tileSize: cfg.tileSize || 256,
      zoomOffset: cfg.zoomOffset || 0,
    });
    tl.on('tileerror', (errEvt: L.TileErrorEvent) => {
      const img = errEvt?.tile as HTMLImageElement | undefined;
      const coords = errEvt?.coords;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setIsOfflineVectorMode(true);
        return;
      }
      if (img && coords && !img.dataset.fallbackApplied) {
        img.dataset.fallbackApplied = '1';
        img.src = `https://tile.openstreetmap.org/${coords.z}/${coords.x}/${coords.y}.png`;
      } else {
        setIsOfflineVectorMode(true);
      }
    });
    tl.addTo(map);

    const routeGroup = L.layerGroup().addTo(map);
    const cursorGroup = L.layerGroup().addTo(map);

    mapInstanceRef.current = map;
    tileLayerRef.current = tl;
    routeLayersRef.current = routeGroup;
    cursorLayerRef.current = cursorGroup;

    const resizeTimer = window.setTimeout(() => {
      map.invalidateSize({ pan: false });
    }, 150);

    let rafResizeId = 0;
    const resizeObs =
      typeof ResizeObserver !== 'undefined' && mapContainerRef.current
        ? new ResizeObserver(() => {
            if (rafResizeId) window.cancelAnimationFrame(rafResizeId);
            rafResizeId = window.requestAnimationFrame(() => {
              map.invalidateSize({ pan: false });
            });
          })
        : null;
    if (resizeObs && mapContainerRef.current) {
      resizeObs.observe(mapContainerRef.current);
    }

    return () => {
      window.clearTimeout(resizeTimer);
      if (rafResizeId) window.cancelAnimationFrame(rafResizeId);
      resizeObs?.disconnect();
      map.remove();
      mapInstanceRef.current = null;
      tileLayerRef.current = null;
      routeLayersRef.current = null;
      cursorLayerRef.current = null;
    };
  }, []);

  // Update tile layer when tileStyle or API key / provider changes
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    const cfg = tileConfigs[tileStyle];
    const tl = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: cfg.maxZoom,
      tileSize: cfg.tileSize || 256,
      zoomOffset: cfg.zoomOffset || 0,
    });
    tl.on('tileerror', (errEvt: L.TileErrorEvent) => {
      const img = errEvt?.tile as HTMLImageElement | undefined;
      const coords = errEvt?.coords;
      if (img && coords && !img.dataset.fallbackApplied) {
        img.dataset.fallbackApplied = '1';
        img.src = `https://tile.openstreetmap.org/${coords.z}/${coords.x}/${coords.y}.png`;
      }
    });
    tileLayerRef.current = tl.addTo(map);
  }, [tileStyle, tileConfigs]);

  // Render Route Polylines, Segment Highlights & Split Markers
  useEffect(() => {
    const map = mapInstanceRef.current;
    const routeGroup = routeLayersRef.current;
    if (!map || !routeGroup) return;

    routeGroup.clearLayers();
    map.invalidateSize();

    if (props.mode === 'SINGLE') {
      const coords = singleCoords;
      if (coords.length < 2) return;

      const streams = props.activity.streams;
      const wattsArr = streams?.watts;
      const hrArr = streams?.heartrate;
      const altArr = streams?.altitude;
      const timeArr = streams?.time;
      const distArr = streams?.distance;

      const isStreamAligned =
        streams?.latlng &&
        streams.latlng.length === coords.length &&
        timeArr &&
        timeArr.length === coords.length;

      // 1. Base / Colored Polyline Rendering
      if (colorMode === 'STRAVA' || !isStreamAligned) {
        // Subtle outer glow + crisp Strava Vermilion core line
        L.polyline(coords, {
          color: '#C23800',
          weight: 7,
          opacity: 0.25,
          lineCap: 'round',
          lineJoin: 'round',
        }).addTo(routeGroup);

        const mainPoly = L.polyline(coords, {
          color: '#C23800',
          weight: 4,
          opacity: props.zoomStreamRange ? 0.45 : 0.95,
          lineCap: 'round',
          lineJoin: 'round',
        }).addTo(routeGroup);

        if (props.onHoverStreamIndex && isStreamAligned) {
          mainPoly.on('mousemove', (ev: L.LeafletMouseEvent) => {
            const latlng = ev.latlng;
            let bestIdx = 0;
            let bestDist = Infinity;
            for (let i = 0; i < coords.length; i++) {
              const dLat = coords[i][0] - latlng.lat;
              const dLng = coords[i][1] - latlng.lng;
              const d = dLat * dLat + dLng * dLng;
              if (d < bestDist) {
                bestDist = d;
                bestIdx = i;
              }
            }
            props.onHoverStreamIndex!(bestIdx);
          });
        }
      } else {
        // Short-blend continuous Canvas gradient by HR, Power/Pace, or Altitude
        const rawMetricArr =
          colorMode === 'POWER'
            ? wattsArr || (streams?.velocitySmooth || []).map((v) => v * 80)
            : colorMode === 'HR'
              ? hrArr || (streams?.velocitySmooth || []).map((v) => v * 45)
              : altArr || [];

        const validVals = rawMetricArr.filter((v) => v != null && !Number.isNaN(v) && v > 0);
        const minVal = validVals.length > 0 ? Math.min(...validVals) : 0;
        const maxVal = validVals.length > 0 ? Math.max(minVal + 10, Math.max(...validVals)) : 300;

        // 3-point light smoothing preserves interval pickups while eliminating single-sample HR jitter
        const vertexColors: string[] = new Array(coords.length);
        for (let i = 0; i < coords.length; i++) {
          const prev = rawMetricArr[Math.max(0, i - 1)] || minVal;
          const curr = rawMetricArr[Math.min(rawMetricArr.length - 1, i)] || minVal;
          const next = rawMetricArr[Math.min(rawMetricArr.length - 1, i + 1)] || minVal;
          const smoothed = (prev + curr * 2 + next) / 4;
          const frac = (smoothed - minVal) / Math.max(1, maxVal - minVal);
          vertexColors[i] = colorForMetricFraction(frac);
        }

        const gradientLayer = createShortBlendGradientLayer(
          coords,
          vertexColors,
          props.zoomStreamRange ? 0.45 : 0.96
        );
        gradientLayer.addTo(routeGroup);

        // Single invisible wide hit-target polyline for 60fps pointer scrubbing
        if (props.onHoverStreamIndex) {
          const hitPoly = L.polyline(coords, {
            color: '#000000',
            weight: 16,
            opacity: 0,
            lineCap: 'round',
            lineJoin: 'round',
          }).addTo(routeGroup);

          hitPoly.on('mousemove', (ev: L.LeafletMouseEvent) => {
            const latlng = ev.latlng;
            let bestIdx = 0;
            let bestDist = Infinity;
            for (let i = 0; i < coords.length; i++) {
              const dLat = coords[i][0] - latlng.lat;
              const dLng = coords[i][1] - latlng.lng;
              const d = dLat * dLat + dLng * dLng;
              if (d < bestDist) {
                bestDist = d;
                bestIdx = i;
              }
            }
            props.onHoverStreamIndex!(bestIdx);
          });
        }
      }

      // 2. Highlighted Zoomed Section on Map (when user drags/zooms on Power & HR chart)
      let boundsTargetCoords = coords;
      if (props.zoomStreamRange && isStreamAligned) {
        const [zStart, zEnd] = props.zoomStreamRange;
        const clampedStart = Math.max(0, Math.min(coords.length - 2, zStart));
        const clampedEnd = Math.max(clampedStart + 1, Math.min(coords.length - 1, zEnd));
        const zoomSlice = coords.slice(clampedStart, clampedEnd + 1);
        if (zoomSlice.length >= 2) {
          L.polyline(zoomSlice, {
            color: '#0284C7',
            weight: 9,
            opacity: 0.35,
            lineCap: 'round',
          }).addTo(routeGroup);

          L.polyline(zoomSlice, {
            color: '#0284C7',
            weight: 5,
            opacity: 1,
            lineCap: 'round',
          })
            .bindTooltip('Zoomed Chart Window', { sticky: true })
            .addTo(routeGroup);

          if (autoFitZoomWindow) {
            boundsTargetCoords = zoomSlice;
          }
        }
      }

      // 3. Strava Segment Overlays on the Map
      const efforts = props.activity.segmentEfforts || [];
      efforts.forEach((eff: StravaSegmentEffort) => {
        const isSelectedSeg =
          props.selectedSegmentId &&
          (String(eff.segmentId) === props.selectedSegmentId || eff.name === props.selectedSegmentId);

        let segPath = eff.pathLatLngs;
        if (
          (!segPath || segPath.length < 2) &&
          isStreamAligned &&
          eff.startTimeSecs !== undefined &&
          eff.endTimeSecs !== undefined &&
          timeArr
        ) {
          const pts: [number, number][] = [];
          for (let i = 0; i < timeArr.length; i++) {
            if (timeArr[i] >= eff.startTimeSecs && timeArr[i] <= eff.endTimeSecs) {
              pts.push(coords[i]);
            }
          }
          if (pts.length >= 2) segPath = pts;
        }

        if (segPath && segPath.length >= 2) {
          const segLine = L.polyline(segPath, {
            color: isSelectedSeg ? '#D8FF2A' : eff.prRank === 1 ? '#D97706' : '#0284C7',
            weight: isSelectedSeg ? 6.5 : 3.5,
            opacity: isSelectedSeg ? 1 : 0.7,
            dashArray: isSelectedSeg ? undefined : '5 4',
          }).addTo(routeGroup);

          segLine.bindTooltip(
            `<strong>${eff.name}</strong><br/>${formatStopwatch(eff.elapsedTimeSecs)}${
              eff.avgWatts ? ` · ${eff.avgWatts}W` : ''
            }${eff.prRank === 1 ? ' · PR #1' : ''}`,
            { sticky: true }
          );

          if (props.onSelectSegmentId) {
            segLine.on('click', () => {
              props.onSelectSegmentId!(String(eff.segmentId || eff.name));
            });
          }

          if (isSelectedSeg && autoFitZoomWindow && !props.zoomStreamRange) {
            boundsTargetCoords = segPath;
          }
        }
      });

      // 4. Distance Split Markers (every 5 mi / 5 km or 1 mi / 1 km)
      if (isStreamAligned && distArr && distArr.length === coords.length) {
        const unitMeters = props.distanceUnit === 'mi' ? 1609.344 : 1000;
        const totalUnits = (props.activity.distanceMeters || distArr[distArr.length - 1] || 0) / unitMeters;
        const splitStepUnits = totalUnits > 25 ? 10 : totalUnits > 10 ? 5 : totalUnits > 3 ? 1 : 0;

        if (splitStepUnits > 0) {
          let nextSplit = splitStepUnits;
          for (let i = 1; i < distArr.length; i++) {
            const u = (distArr[i] || 0) / unitMeters;
            if (u >= nextSplit) {
              const splitMarker = L.circleMarker(coords[i], {
                radius: 4.5,
                fillColor: '#121413',
                color: '#F6F3EC',
                weight: 1.5,
                fillOpacity: 0.9,
              }).addTo(routeGroup);
              splitMarker.bindTooltip(
                `${nextSplit} ${props.distanceUnit} · ${formatStopwatch(timeArr?.[i] || 0)}`,
                { direction: 'top' }
              );
              nextSplit += splitStepUnits;
            }
          }
        }
      }

      // 5. Start (Green) and Finish (Checkered Red) Markers
      const startPt = coords[0];
      const endPt = coords[coords.length - 1];

      L.circleMarker(startPt, {
        radius: 7,
        fillColor: '#059669',
        color: '#FFFFFF',
        weight: 2.5,
        fillOpacity: 1,
      })
        .bindTooltip(`Start · ${props.activity.name}`, { direction: 'top' })
        .addTo(routeGroup);

      L.circleMarker(endPt, {
        radius: 7,
        fillColor: '#DC2626',
        color: '#FFFFFF',
        weight: 2.5,
        fillOpacity: 1,
      })
        .bindTooltip(
          `Finish · ${formatDistance(props.activity.distanceMeters, props.distanceUnit, 2)} in ${formatStopwatch(
            props.activity.movingTimeSecs
          )}`,
          { direction: 'top' }
        )
        .addTo(routeGroup);

      const bounds = L.latLngBounds(boundsTargetCoords);
      if (bounds.isValid()) {
        map.fitBounds(bounds, { padding: [28, 28], maxZoom: 16 });
      }
    } else {
      // MULTI-ACTIVITY ROUTE EXPLORER MODE
      const allPoints: [number, number][] = [];
      const activitiesWithRoutes = props.activities.filter(
        (a) =>
          (Array.isArray(a.routeLatLngs) && a.routeLatLngs.length >= 2) ||
          (Array.isArray(a.streams?.latlng) && a.streams!.latlng!.length >= 2)
      );

      activitiesWithRoutes.forEach((act) => {
        const pts =
          act.streams?.latlng && act.streams.latlng.length >= 2
            ? act.streams.latlng
            : act.routeLatLngs || [];
        if (pts.length < 2) return;

        const isHighlighted = props.highlightedActivityId === act.id;
        const baseColor =
          act.sportCategory === 'Running'
            ? '#059669'
            : act.sportCategory === 'Cycling'
              ? '#C23800'
              : '#0284C7';

        if (isHighlighted) {
          L.polyline(pts, {
            color: '#D8FF2A',
            weight: 8,
            opacity: 0.4,
            lineCap: 'round',
          }).addTo(routeGroup);
        }

        const poly = L.polyline(pts, {
          color: isHighlighted ? '#D8FF2A' : baseColor,
          weight: isHighlighted ? 4.5 : 3,
          opacity: isHighlighted ? 1 : props.highlightedActivityId ? 0.45 : 0.8,
          lineCap: 'round',
          lineJoin: 'round',
        }).addTo(routeGroup);

        poly.bindTooltip(
          `<div><strong>${act.name}</strong><br/>${act.startDateLocal.slice(0, 10)} · ${
            act.sportCategory
          } · ${formatDistance(act.distanceMeters, props.distanceUnit, 1)}${
            act.stravaPrCount > 0 ? ` · ${act.stravaPrCount} PRs` : ''
          }${act.kudosCount ? ` · ${act.kudosCount} Kudos` : ''}</div>`,
          { sticky: true }
        );

        poly.on('click', () => {
          props.onSelectActivity(act);
        });
        if (props.onHoverActivity) {
          poly.on('mouseover', () => props.onHoverActivity!(act.id));
          poly.on('mouseout', () => props.onHoverActivity!(null));
        }

        // Start pin for each workout
        const startPin = L.circleMarker(pts[0], {
          radius: isHighlighted ? 6.5 : 4.5,
          fillColor: isHighlighted ? '#D8FF2A' : baseColor,
          color: '#FFFFFF',
          weight: 1.5,
          fillOpacity: 0.95,
        }).addTo(routeGroup);

        startPin.on('click', () => props.onSelectActivity(act));

        if (isHighlighted || !props.highlightedActivityId) {
          allPoints.push(...pts);
        }
      });

      if (allPoints.length >= 2) {
        const bounds = L.latLngBounds(allPoints);
        if (bounds.isValid()) {
          map.fitBounds(bounds, { padding: [32, 32], maxZoom: 14 });
        }
      }
    }
  }, [
    props.mode,
    singleCoords,
    colorMode,
    autoFitZoomWindow,
    props.mode === 'SINGLE' ? props.zoomStreamRange : null,
    props.mode === 'SINGLE' ? props.selectedSegmentId : null,
    props.mode === 'MULTI' ? props.activities : null,
    props.mode === 'MULTI' ? props.highlightedActivityId : null,
    props.distanceUnit,
  ]);

  // Synchronized Live Hover Cursor Marker in SINGLE mode
  useEffect(() => {
    const cursorGroup = cursorLayerRef.current;
    if (!cursorGroup) return;
    cursorGroup.clearLayers();

    if (props.mode !== 'SINGLE') return;
    const idx = props.activeStreamIndex;
    if (idx === null || idx === undefined || singleCoords.length < 2) return;

    const streams = props.activity.streams;
    const coordIdx =
      streams?.latlng && streams.latlng.length === singleCoords.length
        ? Math.max(0, Math.min(singleCoords.length - 1, idx))
        : Math.max(
            0,
            Math.min(
              singleCoords.length - 1,
              Math.round((idx / Math.max(1, (streams?.time?.length || 100) - 1)) * (singleCoords.length - 1))
            )
          );

    const pt = singleCoords[coordIdx];
    if (!pt) return;

    // Outer pulse ring + bright telemetry cursor dot
    L.circleMarker(pt, {
      radius: 13,
      fillColor: '#0284C7',
      color: '#0284C7',
      weight: 2,
      fillOpacity: 0.25,
    }).addTo(cursorGroup);

    const timeSecs = streams?.time?.[idx] || 0;
    const watts = streams?.watts?.[idx];
    const hr = streams?.heartrate?.[idx];
    const vel = streams?.velocitySmooth?.[idx];
    const alt = streams?.altitude?.[idx];

    const dot = L.circleMarker(pt, {
      radius: 6.5,
      fillColor: '#0284C7',
      color: '#FFFFFF',
      weight: 2.5,
      fillOpacity: 1,
    }).addTo(cursorGroup);

    const metricParts = [
      `<strong>${formatStopwatch(timeSecs)}</strong>`,
      watts !== undefined ? `${watts}W` : vel && vel > 0.4 ? formatPace(1000 / vel, props.distanceUnit) : null,
      hr !== undefined ? `${hr} bpm` : null,
      alt !== undefined ? `${Math.round(alt)}m elev` : null,
    ].filter(Boolean);

    dot.bindTooltip(metricParts.join(' · '), {
      permanent: true,
      direction: 'top',
      offset: [0, -8],
    });
  }, [props.mode, props.mode === 'SINGLE' ? props.activeStreamIndex : null, singleCoords]);

  const handleRecenter = () => {
    const map = mapInstanceRef.current;
    if (!map) return;
    if (props.mode === 'SINGLE' && singleCoords.length >= 2) {
      const bounds = L.latLngBounds(singleCoords);
      if (bounds.isValid()) map.fitBounds(bounds, { padding: [28, 28], maxZoom: 16 });
    } else if (props.mode === 'MULTI') {
      const pts = props.activities.flatMap((a) => a.routeLatLngs || a.streams?.latlng || []);
      if (pts.length >= 2) {
        const bounds = L.latLngBounds(pts);
        if (bounds.isValid()) map.fitBounds(bounds, { padding: [32, 32], maxZoom: 14 });
      }
    }
  };

  const isCompact = props.mode === 'SINGLE' && Boolean(props.compact);

  return (
    <div
      className={`overflow-hidden ${
        isCompact ? 'h-full w-full flex flex-col' : 'mr-open-surface'
      }`}
    >
      {/* Top Map Controls Bar (Hidden in compact square card mode) */}
      {!isCompact && (
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-[var(--mr-wb-hairline)] bg-[var(--mr-wb-surface)]">
        <div className="flex items-center gap-2">
          <Compass className="w-4 h-4 text-[#B83A24]" />
          <div>
            <h3 className="text-xs sm:text-sm font-bold text-ap-ink dark:text-ap-chalk">
              {props.mode === 'SINGLE'
                ? `Interactive GPS Route & Telemetry Map — ${props.activity.name}`
                : 'Interactive Multi-Activity GPS Route Explorer'}
            </h3>
            <p className="text-xs text-ap-muted dark:text-ap-muted-dark">
              {props.mode === 'SINGLE'
                ? 'Synchronized with Power/Pace & Heart Rate chart cursor, zoomed intervals, and Strava segments'
                : 'Click any GPS route or start pin on the map to inspect workout streams, segments, and Strava kudos'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Route Color-Coding Mode (SINGLE mode) */}
          {props.mode === 'SINGLE' && (
            <div className="mr-pill-group">
              {(
                [
                  { id: 'STRAVA', label: 'Strava Orange' },
                  { id: 'POWER', label: 'Power Gradient' },
                  { id: 'HR', label: 'HR Zones' },
                  { id: 'ALTITUDE', label: 'Elevation' },
                ] as const
              ).map((cm) => (
                <button
                  key={cm.id}
                  type="button"
                  aria-pressed={colorMode === cm.id}
                  onClick={() => setColorMode(cm.id)}
                  className="mr-pill-btn !min-h-[44px] sm:!min-h-[26px] !px-2.5 !py-0.5 !text-xs font-semibold"
                >
                  {cm.label}
                </button>
              ))}
            </div>
          )}

          {/* Auto-Fit Zoom Window Toggle (SINGLE mode) */}
          {props.mode === 'SINGLE' && props.zoomStreamRange && (
            <button
              type="button"
              onClick={() => setAutoFitZoomWindow((prev) => !prev)}
              className={`${
                autoFitZoomWindow ? 'ap-btn-primary' : 'ap-btn-secondary'
              } !min-h-[44px] sm:!min-h-[28px] inline-flex items-center gap-1 !px-3 !py-0.5 !text-xs font-semibold`}
            >
              <Sparkles className="w-3 h-3" />
              <span>{autoFitZoomWindow ? 'Fitted to Zoomed Section' : 'Fit Full Route'}</span>
            </button>
          )}

          {/* Map Tile Switcher */}
          <div className="mr-pill-group">
            <Layers className="w-3.5 h-3.5 text-ap-muted dark:text-ap-muted-dark ml-1.5 mr-0.5" />
            {(Object.keys(tileConfigs) as MapTileStyle[])
              .filter((k) => !(hideSatellite && k === 'SATELLITE'))
              .map((styleKey) => (
              <button
                key={styleKey}
                type="button"
                aria-pressed={tileStyle === styleKey}
                onClick={() => {
                  setHasUserSelectedTile(true);
                  setTileStyle(styleKey);
                }}
                className="mr-pill-btn !min-h-[44px] sm:!min-h-[26px] !px-2.5 !py-0.5 !text-xs font-medium"
              >
                {tileConfigs[styleKey].label}
              </button>
            ))}
            <span
              title="Active Map Tile Provider (Configure Mapbox or OpenStreetMap API key in Data Sources)"
              className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-full ap-status-prime font-mono text-xs font-semibold mr-1"
            >
              {tileConfigs[tileStyle].providerBadge}
            </span>
          </div>

          <button
            type="button"
            onClick={handleRecenter}
            title="Recenter GPS Route Bounds"
            className="ap-btn-secondary !min-h-[44px] sm:!min-h-[28px] inline-flex items-center gap-1 !px-3 !py-0.5 !text-xs font-semibold"
          >
            <Maximize2 className="w-3 h-3" />
            <span>Fit Route</span>
          </button>
        </div>
      </div>
      )}

      {/* Map Canvas Container */}
      <div className={`relative w-full ${isCompact ? 'flex-1 min-h-0 h-full mr-compact-map' : ''} ${tileStyle === 'DARK' ? 'mr-dark-map' : tileStyle === 'CHALK' ? 'mr-chalk-map' : ''}`}>
        <div
          ref={mapContainerRef}
          className={`w-full ${isCompact ? 'h-full min-h-[240px]' : props.heightClass || 'h-80 sm:h-96'} z-10 ${
            tileStyle === 'DARK' || tileStyle === 'SATELLITE' ? 'bg-[#161918]' : 'bg-[var(--mr-wb-inset)]'
          }`}
        />

        {/* Offline Vector fallback indicator when map tiles are unreachable */}
        {isOfflineVectorMode && (
          <div className="absolute bottom-2 left-2 z-[20] px-2 py-0.5 rounded bg-[#121413]/90 border border-white/20 text-[#F6F3EC] font-mono text-[11px] font-bold">
            Offline Vector
          </div>
        )}

        {/* Compact Floating Mode + Style Controls & Continuous Gradient Legend */}
        {isCompact && !props.minimalThumbnail && (() => {
          const styleOrder: MapTileStyle[] = hideSatellite
            ? ['CHALK', 'DARK', 'STREET', 'TOPO']
            : ['CHALK', 'DARK', 'STREET', 'TOPO', 'SATELLITE'];
          const styleLabels: Record<MapTileStyle, string> = {
            CHALK: 'Chalk',
            DARK: 'Dark',
            STREET: 'Map',
            TOPO: 'Topo',
            SATELLITE: 'Sat',
          };
          const cycleTileStyle = () => {
            setHasUserSelectedTile(true);
            const idx = styleOrder.indexOf(tileStyle);
            setTileStyle(styleOrder[(idx + 1) % styleOrder.length]);
          };
          const streams = props.activity.streams;
          const metricArr =
            colorMode === 'HR'
              ? streams?.heartrate || []
              : colorMode === 'POWER'
                ? streams?.watts || (streams?.velocitySmooth || []).map((v) => v * 80)
                : streams?.altitude || [];
          const validVals = metricArr.filter((v) => v != null && !Number.isNaN(v) && v > 0);
          const minVal = validVals.length > 0 ? Math.min(...validVals) : 0;
          const maxVal = validVals.length > 0 ? Math.max(minVal + 10, Math.max(...validVals)) : 0;
          const activeIdx = props.activeStreamIndex;
          const activeVal =
            activeIdx != null && metricArr[activeIdx] != null ? metricArr[activeIdx] : null;
          const caretPct =
            activeVal != null && maxVal > minVal
              ? Math.max(2, Math.min(98, ((activeVal - minVal) / (maxVal - minVal)) * 100))
              : null;

          return (
            <>
              <div className="absolute top-2 right-2 z-[20] inline-flex items-center gap-0.5 rounded-full bg-[#121413]/95 border border-[#F6F3EC]/15 text-[#F6F3EC] p-1 text-xs font-mono font-bold shadow-lg">
                {(
                  [
                    { id: 'HR', label: 'HR' },
                    { id: 'POWER', label: 'Pace' },
                    { id: 'ALTITUDE', label: 'Elev' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={colorMode === m.id}
                    onClick={() => setColorMode(m.id)}
                    className={`min-h-[44px] sm:min-h-[26px] px-2.5 rounded-full transition-colors cursor-pointer ${
                      colorMode === m.id ? 'bg-[#B83A24] text-white' : 'hover:bg-white/15 text-white/85'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
                <button
                  type="button"
                  aria-label="Cycle map style"
                  onClick={cycleTileStyle}
                  className="min-h-[44px] sm:min-h-[26px] px-2.5 rounded-full transition-colors cursor-pointer hover:bg-white/15 text-white/90"
                >
                  {styleLabels[tileStyle]} ▾
                </button>
                <button
                  type="button"
                  onClick={handleRecenter}
                  aria-label="Recenter route"
                  className="min-h-[44px] sm:min-h-[26px] px-2.5 rounded-full transition-colors cursor-pointer hover:bg-white/15 text-white/90"
                >
                  Fit
                </button>
              </div>

              {colorMode !== 'STRAVA' && maxVal > minVal && (
                <div className="pointer-events-none absolute bottom-7 inset-x-2 z-[20] flex items-center gap-2 rounded-full bg-[#121413]/90 px-3 py-1 text-xs font-mono text-[#F6F3EC]">
                  <span className="shrink-0 text-[#93C5FD] font-bold">
                    {colorMode === 'HR' ? `${Math.round(minVal)} bpm` : 'Low'}
                  </span>
                  <div className="relative flex-1 h-1.5 rounded-full" style={{ background: HR_GRADIENT_CSS_RAMP }}>
                    {caretPct != null && (
                      <span
                        className="absolute -top-1.5 w-2 h-2 rotate-45 bg-[#D8FF2A] border border-[#121413]"
                        style={{ left: `calc(${caretPct.toFixed(1)}% - 4px)` }}
                      />
                    )}
                  </div>
                  <span className="shrink-0 text-[#FCA5A5] font-bold">
                    {colorMode === 'HR' ? `${Math.round(maxVal)} bpm` : 'Peak'}
                  </span>
                </div>
              )}
            </>
          );
        })()}

        {/* Legend Overlay Pill in Bottom-Left */}
        {!isCompact && (
        <div className="pointer-events-none absolute bottom-3 left-3 z-[15] flex flex-wrap items-center gap-2.5 rounded-full bg-[#121413]/95 border border-[#F6F3EC]/15 px-3.5 py-1.5 text-xs font-mono text-[#F6F3EC] shadow-lg">
          {props.mode === 'SINGLE' ? (
            <>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />
                Start ({singleCoords[0]?.[0]?.toFixed(3)}, {singleCoords[0]?.[1]?.toFixed(3)})
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-red-500 inline-block" />
                Finish
              </span>
              {colorMode !== 'STRAVA' && (
                <span className="inline-flex items-center gap-1">
                  <span className="text-[#F6F3EC]/70">Low</span>
                  <span className="w-2 h-2 rounded-full bg-blue-500 inline-block" />
                  <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
                  <span className="w-2 h-2 rounded-full bg-amber-500 inline-block" />
                  <span className="w-2 h-2 rounded-full bg-red-500 inline-block" />
                  <span className="text-[#F6F3EC]/70">Peak</span>
                </span>
              )}
              {props.activity.segmentEfforts?.length > 0 && (
                <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
                  <Navigation className="w-3 h-3" />
                  {props.activity.segmentEfforts.length} Strava Segments Plotted
                </span>
              )}
            </>
          ) : (
            <>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-1 rounded bg-[#FC4C02] inline-block" />
                Cycling Routes
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-1 rounded bg-emerald-500 inline-block" />
                Running Routes
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-1 rounded bg-yellow-400 inline-block" />
                Selected Workout
              </span>
            </>
          )}
        </div>
        )}
      </div>
    </div>
  );
};

export const InteractiveRouteMap = React.memo(InteractiveRouteMapInner);
export default InteractiveRouteMap;
