/**
 * Plain-Language & Pro-Lab terminology helpers for Today, Readiness, and Progress views.
 * Keeps underlying sports science intact while letting everyday runners toggle to
 * "Plain Conclusion + Real Number" labels with one tap.
 */

export function formatVerdictLabel(rawLabel: string, plainLanguage: boolean): string {
  if (!plainLanguage) return rawLabel;
  if (/polarization deficit/i.test(rawLabel)) {
    return 'Too Much Medium-Hard Effort';
  }
  if (/neuromuscular shortfall/i.test(rawLabel)) {
    return 'Needs Fast Strides / Speed';
  }
  if (/overreaching/i.test(rawLabel)) {
    return 'High Fatigue — Back Off';
  }
  if (/productive/i.test(rawLabel)) {
    return 'Building Fitness';
  }
  if (/peaking/i.test(rawLabel)) {
    return 'Race-Ready Taper';
  }
  if (/recovery/i.test(rawLabel)) {
    return 'Fresh & Rested';
  }
  if (/maintaining/i.test(rawLabel)) {
    return 'Holding Fitness Steady';
  }
  return rawLabel;
}

export function formatOptimalTunnelLabel(plainLanguage: boolean): string {
  return plainLanguage ? 'Healthy Weekly Range' : 'Optimal Tunnel';
}

export function formatOrthoChannelLabel(
  channel: 1 | 2 | 3,
  plainLanguage: boolean
): string {
  if (!plainLanguage) {
    if (channel === 1) return '1. Central Cardiorespiratory (7d)';
    if (channel === 2) return '2. Eccentric Run Impact (7d)';
    return '3. Concentric Bike Torque (7d)';
  }
  if (channel === 1) return '1. Heart & Lungs Load (7d)';
  if (channel === 2) return '2. Leg & Joint Impact · Running (7d)';
  return '3. Leg Muscle Force · Cycling (7d)';
}

export function formatSystemBucketLabel(
  key: 'LOW_AEROBIC' | 'HIGH_AEROBIC' | 'NEUROMUSCULAR',
  plainLanguage: boolean
): string {
  if (!plainLanguage) {
    if (key === 'LOW_AEROBIC') return 'Low Aerobic';
    if (key === 'HIGH_AEROBIC') return 'High Aerobic';
    return 'Neuromuscular';
  }
  if (key === 'LOW_AEROBIC') return 'Easy Endurance (Z1–Z2)';
  if (key === 'HIGH_AEROBIC') return 'Tempo & Threshold (Z3–Z4)';
  return 'Speed & VO2 (Z5+)';
}

export function formatReadinessMetricLabel(
  metric: 'CTL' | 'ATL' | 'TSB' | 'ACWR',
  plainLanguage: boolean
): string {
  if (!plainLanguage) return metric;
  if (metric === 'CTL') return 'Fitness';
  if (metric === 'ATL') return 'Fatigue';
  if (metric === 'TSB') return 'Freshness';
  return 'Load Ratio';
}

export function formatMorphRunLabel(mins: number, plainLanguage: boolean): string {
  return plainLanguage
    ? `Swap Run to Easy ${mins}m Bike / Cross-Train`
    : `Morph Run → ${mins}m Zero-Impact Ride`;
}

export function formatOneHzHint(plainLanguage: boolean): string {
  return plainLanguage
    ? 'View second-by-second pace, heart rate recovery & lap splits'
    : 'Open 1Hz streams for Skiba W’ match-burn, HRR60 & lap splits';
}
