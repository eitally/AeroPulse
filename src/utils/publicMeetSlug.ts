/**
 * Pure URL-safe slug sanitizer for public `/meet/:slug` companion routes.
 * Safe for both Node 22 native TypeScript ESM (`server/`) and Vite client code.
 */
export function sanitizePublicMeetSlug(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 72);
}
