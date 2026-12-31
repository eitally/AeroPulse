/**
 * Compact zero-network offline region resolver for all 50 US states + DC
 * plus frequent running countries (Canada, Mexico, UK, Ireland, Europe, Japan, AU/NZ).
 * Ordered most-specific-first (small East Coast / border polygons before large states,
 * Ireland before UK, southern Ontario/Quebec before US, NV/AZ/CA diagonal border math).
 */
interface RegionBox {
  code: string;
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

function isInCalifornia(lat: number, lng: number): boolean {
  if (lat < 32.53 || lat > 42.01 || lng < -124.45 || lng > -114.13) return false;
  if (lat >= 39.0) {
    // Straight vertical CA/NV border at -120.00
    return lng <= -120.0;
  }
  if (lat >= 35.0) {
    // Diagonal CA/NV border from (39.0, -120.0) to (35.0, -114.63)
    const eastLng = -120.0 + ((39.0 - lat) / 4.0) * 5.37;
    return lng <= eastLng;
  }
  // Below 35°N (CA/AZ Colorado River approximation)
  const eastLng = -114.63 + ((35.0 - lat) / 2.3) * 0.1;
  return lng <= eastLng;
}

// Small / tucked East Coast & Mid-Atlantic states checked BEFORE larger neighbors
const PRIORITY_US_BOXES: RegionBox[] = [
  { code: 'DC', minLat: 38.79, maxLat: 38.995, minLng: -77.12, maxLng: -76.91 },
  { code: 'RI', minLat: 41.14, maxLat: 42.02, minLng: -71.86, maxLng: -71.12 },
  { code: 'DE', minLat: 38.45, maxLat: 39.84, minLng: -75.79, maxLng: -75.04 },
  { code: 'CT', minLat: 40.98, maxLat: 42.05, minLng: -73.73, maxLng: -71.79 },
  { code: 'MA', minLat: 41.24, maxLat: 42.89, minLng: -73.5, maxLng: -69.93 },
  { code: 'NJ', minLat: 38.93, maxLat: 41.36, minLng: -75.56, maxLng: -73.89 },
  { code: 'MD', minLat: 37.91, maxLat: 39.72, minLng: -79.49, maxLng: -75.05 },
  { code: 'VT', minLat: 42.73, maxLat: 45.02, minLng: -73.44, maxLng: -71.47 },
  { code: 'NH', minLat: 42.7, maxLat: 45.31, minLng: -72.56, maxLng: -70.61 },
  { code: 'ME', minLat: 42.98, maxLat: 47.46, minLng: -71.08, maxLng: -66.95 },
  { code: 'WV', minLat: 37.2, maxLat: 40.64, minLng: -82.64, maxLng: -77.72 },
  { code: 'HI', minLat: 18.9, maxLat: 22.25, minLng: -160.25, maxLng: -154.8 },
  { code: 'AK', minLat: 51.2, maxLat: 71.4, minLng: -179.1, maxLng: -129.9 },
];

const REMAINING_US_BOXES: RegionBox[] = [
  { code: 'WA', minLat: 45.55, maxLat: 49.01, minLng: -124.8, maxLng: -116.92 },
  { code: 'OR', minLat: 41.99, maxLat: 46.29, minLng: -124.6, maxLng: -116.46 },
  { code: 'NV', minLat: 35.0, maxLat: 42.0, minLng: -120.0, maxLng: -114.04 },
  { code: 'ID', minLat: 41.99, maxLat: 49.0, minLng: -117.24, maxLng: -111.04 },
  { code: 'MT', minLat: 44.36, maxLat: 49.0, minLng: -116.05, maxLng: -104.04 },
  { code: 'WY', minLat: 41.0, maxLat: 45.0, minLng: -111.05, maxLng: -104.05 },
  { code: 'UT', minLat: 37.0, maxLat: 42.0, minLng: -114.05, maxLng: -109.04 },
  { code: 'AZ', minLat: 31.33, maxLat: 37.0, minLng: -114.82, maxLng: -109.04 },
  { code: 'CO', minLat: 36.99, maxLat: 41.0, minLng: -109.06, maxLng: -102.04 },
  { code: 'NM', minLat: 31.33, maxLat: 37.0, minLng: -109.05, maxLng: -103.0 },
  { code: 'ND', minLat: 45.94, maxLat: 49.0, minLng: -104.05, maxLng: -96.55 },
  { code: 'SD', minLat: 42.48, maxLat: 45.95, minLng: -104.06, maxLng: -96.44 },
  { code: 'NE', minLat: 40.0, maxLat: 43.0, minLng: -104.05, maxLng: -95.31 },
  { code: 'KS', minLat: 37.0, maxLat: 40.0, minLng: -102.05, maxLng: -94.59 },
  { code: 'OK', minLat: 33.62, maxLat: 37.0, minLng: -103.0, maxLng: -94.43 },
  { code: 'TX', minLat: 25.84, maxLat: 36.5, minLng: -106.65, maxLng: -93.51 },
  { code: 'MN', minLat: 43.5, maxLat: 49.38, minLng: -97.24, maxLng: -89.49 },
  { code: 'IA', minLat: 40.37, maxLat: 43.5, minLng: -96.64, maxLng: -90.14 },
  { code: 'MO', minLat: 35.99, maxLat: 40.61, minLng: -95.77, maxLng: -89.1 },
  { code: 'AR', minLat: 33.0, maxLat: 36.5, minLng: -94.62, maxLng: -89.64 },
  { code: 'LA', minLat: 28.93, maxLat: 33.02, minLng: -94.04, maxLng: -88.82 },
  { code: 'WI', minLat: 42.49, maxLat: 47.08, minLng: -92.89, maxLng: -86.25 },
  { code: 'IL', minLat: 36.97, maxLat: 42.51, minLng: -91.51, maxLng: -87.5 },
  { code: 'MI', minLat: 41.7, maxLat: 48.2, minLng: -90.42, maxLng: -82.4 },
  { code: 'IN', minLat: 37.77, maxLat: 41.76, minLng: -88.1, maxLng: -84.78 },
  { code: 'KY', minLat: 36.5, maxLat: 39.15, minLng: -89.57, maxLng: -81.96 },
  { code: 'TN', minLat: 34.98, maxLat: 36.68, minLng: -90.31, maxLng: -81.65 },
  { code: 'MS', minLat: 30.17, maxLat: 35.0, minLng: -91.65, maxLng: -88.1 },
  { code: 'AL', minLat: 30.22, maxLat: 35.01, minLng: -88.47, maxLng: -84.89 },
  { code: 'OH', minLat: 38.4, maxLat: 41.98, minLng: -84.82, maxLng: -80.52 },
  { code: 'GA', minLat: 30.36, maxLat: 35.0, minLng: -85.61, maxLng: -80.84 },
  { code: 'FL', minLat: 24.52, maxLat: 31.0, minLng: -87.63, maxLng: -80.03 },
  { code: 'SC', minLat: 32.03, maxLat: 35.22, minLng: -83.35, maxLng: -78.54 },
  { code: 'NC', minLat: 33.84, maxLat: 36.59, minLng: -84.32, maxLng: -75.46 },
  { code: 'VA', minLat: 36.54, maxLat: 39.47, minLng: -83.68, maxLng: -75.24 },
  { code: 'PA', minLat: 39.72, maxLat: 42.27, minLng: -80.52, maxLng: -74.69 },
  { code: 'NY', minLat: 40.49, maxLat: 45.01, minLng: -79.76, maxLng: -71.86 },
];

// Southern Canada corridors that sit below 49°N (Toronto/Ottawa/Montreal/Southern Ontario/Atlantic Canada)
function isSouthernCanada(lat: number, lng: number): boolean {
  if (lat >= 43.3 && lat <= 45.0 && lng >= -80.2 && lng <= -76.5) return true; // GTA / Kingston / Golden Horseshoe (north of Lake Ontario/Erie)
  if (lat >= 42.0 && lat < 43.3 && lng >= -83.1 && lng <= -80.2) return true; // Windsor / London / Niagara ON
  if (lat >= 45.0 && lat <= 49.02 && lng >= -79.6 && lng <= -66.95) return true; // Ottawa / Montreal / Quebec / NB / NS
  return false;
}

const COUNTRY_PRIORITY_BOXES: RegionBox[] = [
  { code: 'IE', minLat: 51.4, maxLat: 55.4, minLng: -10.5, maxLng: -5.99 }, // Check Ireland BEFORE UK!
  { code: 'CH', minLat: 45.82, maxLat: 47.81, minLng: 5.96, maxLng: 10.49 }, // Check Switzerland BEFORE FR/IT/DE!
  { code: 'BE', minLat: 49.5, maxLat: 51.5, minLng: 2.55, maxLng: 6.4 },
  { code: 'NL', minLat: 50.75, maxLat: 53.55, minLng: 3.35, maxLng: 7.22 },
  { code: 'AT', minLat: 46.37, maxLat: 49.02, minLng: 9.53, maxLng: 17.16 },
  { code: 'PT', minLat: 36.96, maxLat: 42.15, minLng: -9.5, maxLng: -6.19 },
  { code: 'UK', minLat: 49.9, maxLat: 60.9, minLng: -8.2, maxLng: 1.8 },
  { code: 'FR', minLat: 41.3, maxLat: 51.1, minLng: -5.2, maxLng: 8.2 },
  { code: 'DE', minLat: 47.27, maxLat: 55.1, minLng: 5.87, maxLng: 15.05 },
  { code: 'IT', minLat: 36.6, maxLat: 47.09, minLng: 6.62, maxLng: 18.52 },
  { code: 'ES', minLat: 36.0, maxLat: 43.8, minLng: -9.3, maxLng: 3.33 },
  { code: 'CA', minLat: 49.02, maxLat: 70.0, minLng: -141.0, maxLng: -52.6 },
  { code: 'MX', minLat: 14.5, maxLat: 32.5, minLng: -118.4, maxLng: -86.7 },
  { code: 'JP', minLat: 30.9, maxLat: 45.6, minLng: 129.4, maxLng: 145.8 },
  { code: 'AU', minLat: -43.7, maxLat: -10.7, minLng: 113.0, maxLng: 153.7 },
  { code: 'NZ', minLat: -47.3, maxLat: -34.3, minLng: 166.4, maxLng: 178.6 },
];

export function resolveGeoRegionFromLatLng(
  lat: number,
  lng: number
): { state: string | null; country: string | null } {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return { state: null, country: null };
  // Northern Ireland belongs to UK
  if (lat >= 54.05 && lat <= 55.3 && lng >= -8.19 && lng <= -5.4) {
    return { state: null, country: 'UK' };
  }
  if (isSouthernCanada(lat, lng)) {
    return { state: null, country: 'CA' };
  }
  if (isInCalifornia(lat, lng)) {
    return { state: 'CA', country: 'US' };
  }
  // Specific New Jersey / New York check before generic boxes (NYC vs northern NJ)
  if (lat >= 40.5 && lat <= 41.36 && lng >= -75.56 && lng <= -73.89) {
    if (lng <= -74.02 && lat <= 41.0) return { state: 'NJ', country: 'US' };
  }
  for (const st of PRIORITY_US_BOXES) {
    if (lat >= st.minLat && lat <= st.maxLat && lng >= st.minLng && lng <= st.maxLng) {
      if (st.code === 'MA' && lng <= -73.49 && lat >= 42.73) continue; // VT border
      if (st.code === 'NJ' && lng >= -74.01 && lat >= 40.54) continue; // Manhattan/Brooklyn/Queens
      return { state: st.code, country: 'US' };
    }
  }
  for (const st of REMAINING_US_BOXES) {
    if (lat >= st.minLat && lat <= st.maxLat && lng >= st.minLng && lng <= st.maxLng) {
      return { state: st.code, country: 'US' };
    }
  }
  for (const ct of COUNTRY_PRIORITY_BOXES) {
    if (lat >= ct.minLat && lat <= ct.maxLat && lng >= ct.minLng && lng <= ct.maxLng) {
      return { state: null, country: ct.code };
    }
  }
  return { state: null, country: null };
}
