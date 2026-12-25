/**
 * Shared youth safeguarding helpers so HIGH_SCHOOL, MIDDLE_SCHOOL, and YOUTH_CLUB
 * programs receive identical COPPA, FERPA, SafeSport MAAPP, and U18 protections.
 */

export const YOUTH_SAFEGUARDED_ORG_TYPES = new Set<string>([
  'HIGH_SCHOOL',
  'MIDDLE_SCHOOL',
  'YOUTH_CLUB',
]);

export function isYouthSafeguardedOrgType(orgType?: string | null): boolean {
  if (!orgType) return false;
  return YOUTH_SAFEGUARDED_ORG_TYPES.has(String(orgType).trim().toUpperCase());
}
