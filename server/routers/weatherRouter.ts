import express, { type Request, type Response } from 'express';
import { checkDistributedRateLimitAsync, getClientRateLimitIp } from '../rateLimiter.ts';
import { getVerifiedSessionClaims } from '../securityUtils.ts';

export const weatherRouter = express.Router();

export interface HourlyWeatherPayload {
  time?: string[];
  temperature_2m?: number[];
  precipitation_probability?: number[];
  wind_speed_10m?: number[];
}

export interface SmartWindowForecast {
  headline: string;
  detail: string;
  bestStartHour: number;
  bestEndHour: number;
  tempDisplay: string;
  maxPrecipPct: number;
  windDisplay: string;
}

interface CacheEntry {
  expiresAt: number;
  value: SmartWindowForecast;
}

const CACHE_TTL_MS = 15 * 60 * 1000;
const MAX_CACHE_ENTRIES = 256;
const UPSTREAM_TIMEOUT_MS = 4_000;
const OPEN_METEO_ENDPOINT = 'https://api.open-meteo.com/v1/forecast';
const weatherCache = new Map<string, CacheEntry>();

/**
 * Privacy-by-design spatial coarsening: rounds coordinates to 2 decimals (~1.1 km cell)
 * so home GPS coordinates are never cached precisely or sent to any third party.
 */
export function coarsenCoordinate(raw: unknown): number | null {
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 100) / 100;
}

function formatHourShort(hour24: number): string {
  const h = ((hour24 % 24) + 24) % 24;
  if (h === 0) return '12am';
  if (h === 12) return '12pm';
  return h < 12 ? `${h}am` : `${h - 12}pm`;
}

function formatHourRange(startHour: number, endHour: number): string {
  const sPeriod = startHour < 12 ? 'am' : 'pm';
  const ePeriod = endHour % 24 < 12 ? 'am' : 'pm';
  const sNum = startHour % 12 === 0 ? 12 : startHour % 12;
  const eNum = endHour % 12 === 0 ? 12 : endHour % 12;
  if (sPeriod === ePeriod) return `${sNum}–${eNum}${ePeriod}`;
  return `${formatHourShort(startHour)}–${formatHourShort(endHour)}`;
}

/**
 * Scores contiguous 2-hour daytime windows (05:00–20:00) from hourly weather arrays
 * and picks the safest, driest, calmest running window.
 */
export function computeOptimalRunWindowFromHourly(
  hourly: HourlyWeatherPayload,
  unit: 'mi' | 'km',
  nowHour = 6
): SmartWindowForecast | null {
  const times = Array.isArray(hourly.time) ? hourly.time : [];
  const temps = Array.isArray(hourly.temperature_2m) ? hourly.temperature_2m : [];
  const precips = Array.isArray(hourly.precipitation_probability)
    ? hourly.precipitation_probability
    : [];
  const winds = Array.isArray(hourly.wind_speed_10m) ? hourly.wind_speed_10m : [];

  const n = Math.min(times.length, temps.length, 24);
  if (n < 2) return null;

  const idealTemp = unit === 'mi' ? 56 : 13;
  const highWind = unit === 'mi' ? 14 : 22;

  let bestScore = -Infinity;
  let bestIdx = -1;

  for (let i = 0; i < n - 1; i++) {
    const tStr = String(times[i] || '');
    const hourMatch = tStr.match(/T(\d{2}):/);
    const hr = hourMatch ? Number(hourMatch[1]) : i;
    if (hr < 5 || hr > 19) continue;
    // Prefer upcoming windows when day is already underway
    const pastPenalty = hr + 1 < nowHour ? 35 : 0;

    const avgTemp = ((Number(temps[i]) || idealTemp) + (Number(temps[i + 1]) || idealTemp)) / 2;
    const maxPrecip = Math.max(Number(precips[i]) || 0, Number(precips[i + 1]) || 0);
    const maxWind = Math.max(Number(winds[i]) || 0, Number(winds[i + 1]) || 0);

    const tempPenalty = Math.abs(avgTemp - idealTemp) * (unit === 'mi' ? 0.9 : 1.6);
    const rainPenalty = maxPrecip >= 40 ? maxPrecip * 1.15 : maxPrecip * 0.4;
    const windPenalty = maxWind > highWind ? (maxWind - highWind) * 2.1 : maxWind * 0.25;
    const score = 100 - tempPenalty - rainPenalty - windPenalty - pastPenalty;

    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }

  if (bestIdx < 0) bestIdx = Math.min(Math.max(0, nowHour), n - 2);
  const startMatch = String(times[bestIdx] || '').match(/T(\d{2}):/);
  const startHour = startMatch ? Number(startMatch[1]) : bestIdx;
  const endHour = startHour + 2;

  const avgTemp = Math.round(
    ((Number(temps[bestIdx]) || idealTemp) + (Number(temps[bestIdx + 1]) || idealTemp)) / 2
  );
  const maxPrecipPct = Math.round(
    Math.max(Number(precips[bestIdx]) || 0, Number(precips[bestIdx + 1]) || 0)
  );
  const maxWind = Math.round(
    Math.max(Number(winds[bestIdx]) || 0, Number(winds[bestIdx + 1]) || 0)
  );
  const tempUnit = unit === 'mi' ? '°F' : '°C';
  const windUnit = unit === 'mi' ? 'mph' : 'km/h';
  const tempDisplay = `${avgTemp}${tempUnit}`;
  const windDisplay = `${maxWind} ${windUnit}`;

  const conditionTag =
    maxPrecipPct >= 50
      ? `${maxPrecipPct}% rain chance`
      : maxPrecipPct >= 25
        ? 'isolated showers'
        : 'dry';

  // Detect any later rain spike so athlete knows why this window beats afternoon
  let laterRainHour: number | null = null;
  for (let j = bestIdx + 2; j < n; j++) {
    if ((Number(precips[j]) || 0) >= 50) {
      const m = String(times[j] || '').match(/T(\d{2}):/);
      laterRainHour = m ? Number(m[1]) : j;
      break;
    }
  }

  const windowStr = formatHourRange(startHour, endHour);
  const headline = `Best window: ${windowStr} · ${tempDisplay}, ${conditionTag}`;
  const detail =
    laterRainHour !== null
      ? `${windDisplay} wind · rain expected around ${formatHourShort(laterRainHour)}.`
      : `${windDisplay} wind · live local forecast.`;

  return {
    headline,
    detail,
    bestStartHour: startHour,
    bestEndHour: endHour,
    tempDisplay,
    maxPrecipPct,
    windDisplay,
  };
}

function getCachedWeather(key: string): SmartWindowForecast | null {
  const entry = weatherCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    weatherCache.delete(key);
    return null;
  }
  // Refresh LRU recency order
  weatherCache.delete(key);
  weatherCache.set(key, entry);
  return entry.value;
}

function setCachedWeather(key: string, value: SmartWindowForecast): void {
  if (weatherCache.has(key)) weatherCache.delete(key);
  else if (weatherCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = weatherCache.keys().next().value;
    if (oldest) weatherCache.delete(oldest);
  }
  weatherCache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
}

export function clearWeatherCacheForTesting(): void {
  weatherCache.clear();
}

weatherRouter.get('/api/weather/smart-window', async (req: Request, res: Response) => {
  const claims = getVerifiedSessionClaims(req);
  const rlKey = claims?.sub ? `weather_usr:${claims.sub}` : `weather_ip:${getClientRateLimitIp(req)}`;
  const rl = await checkDistributedRateLimitAsync(rlKey, 30, 60_000);
  if (!rl.allowed) {
    res.setHeader('Retry-After', String(rl.retryAfterSecs));
    res.status(429).json({ ok: false, error: 'Too many weather requests.' });
    return;
  }

  const lat = coarsenCoordinate(req.query.lat);
  const lon = coarsenCoordinate(req.query.lon);
  if (lat === null || lon === null || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    res.status(400).json({ ok: false, error: 'Valid lat (-90..90) and lon (-180..180) are required.' });
    return;
  }
  const unit: 'mi' | 'km' = req.query.unit === 'km' ? 'km' : 'mi';
  const cacheKey = `${lat.toFixed(2)}:${lon.toFixed(2)}:${unit}`;

  const cached = getCachedWeather(cacheKey);
  if (cached) {
    res.setHeader('Cache-Control', 'private, max-age=900');
    res.setHeader('X-Cache', 'HIT');
    res.json({ ok: true, live: true, cached: true, window: cached });
    return;
  }

  const params = new URLSearchParams({
    latitude: lat.toFixed(2),
    longitude: lon.toFixed(2),
    hourly: 'temperature_2m,precipitation_probability,wind_speed_10m',
    forecast_days: '1',
    timezone: 'auto',
    temperature_unit: unit === 'mi' ? 'fahrenheit' : 'celsius',
    wind_speed_unit: unit === 'mi' ? 'mph' : 'kmh',
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const upstream = await fetch(`${OPEN_METEO_ENDPOINT}?${params.toString()}`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!upstream.ok) {
      res.setHeader('Cache-Control', 'private, max-age=120');
      res.json({ ok: true, live: false, fallback: true });
      return;
    }
    const data = (await upstream.json()) as { hourly?: HourlyWeatherPayload };
    const nowHour = new Date().getHours();
    const computed = data?.hourly
      ? computeOptimalRunWindowFromHourly(data.hourly, unit, nowHour)
      : null;
    if (!computed) {
      res.json({ ok: true, live: false, fallback: true });
      return;
    }
    setCachedWeather(cacheKey, computed);
    res.setHeader('Cache-Control', 'private, max-age=900');
    res.setHeader('X-Cache', 'MISS');
    res.json({ ok: true, live: true, cached: false, window: computed });
  } catch {
    res.setHeader('Cache-Control', 'private, max-age=60');
    res.json({ ok: true, live: false, fallback: true });
  } finally {
    clearTimeout(timer);
  }
});
