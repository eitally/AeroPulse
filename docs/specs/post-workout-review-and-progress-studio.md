# Post-Workout Review Studio, Inline Compare & Progress Hub

**Status:** Approved / Implementing | **Brand:** MeetReady

## 1. Context & Problem
Previously, post-workout engagement in MeetReady buried subjective inputs (RPE, leg feel, soreness/notes) underneath summary boxes and pushed watch-synced sessions on school teams into secondary tabs. Meanwhile, server Strava/Garmin ingestion relied on daily cron polling rather than per-athlete webhook event ingestion + rapid focus-sync checks.

## 2. User Flows & UI Contract
1. **Unified Review Studio (`Layout A` Mobile + `Layout B` Desktop):**
   - Auto-surfaces for unreviewed activities completed within the last **24 hours** (desktop Spotlight above Readiness/Home; mobile pinned linear RPE dock below stream-first telemetry) and collapses cleanly to a single-line `"Reviewed ✓"` receipt once saved.
   - Reuses the exact same high-density studio whenever the athlete clicks any historical workout, scatter dot, PR row, 90-day context dot, or historical segment dot.
   - **Zero fluff & unprescribed-first:** No `"Solo Athlete"`, `"JUST FINISHED"`, food equivalents, or Smashrun `"Performance Index"`. Uses canonical **TSS / Load**, shows no prescription compliance `%` unless an optional plan link is explicitly chosen for that date, and uses MeetReady's compact **1–10 Dot-on-a-Line Linear RPE rail**.
2. **Stream Graphs, Diverging Splits & Split Map:**
   - Synchronized multi-series SVG telemetry streams (`Pace / Speed`, `Power`, `Heart Rate`, `Elevation`, `Cadence`) with per-series **activate/deactivate toggles** and interactive pointer/touch scrubbers.
   - **Diverging Splits Visualization:** Faster/slower split delta bars around session average centerline + inline elevation delta glyphs (`▲/▼`) + HR-per-split trend sparkline + dense multi-metric columns (`Pace | GAP | Elev ± | Power | HR | Cad`). Clicking any split highlights that exact span on the stream chart and expandable **Split Map (`#map`)** (`Color: Pace | Power | HR | Grade`).
3. **Inline Overlay Head-to-Head Compare:**
   - Clicking `Compare` from any historical dot, similar-distance run, segment attempt, or Auto-Match button overlays Run B inside the same studio: distance-aligned (or `%` aligned) curves, cumulative time ahead/behind ghost curve, and split-by-split `±sec / ±elev / ±W / ±bpm` delta table.
4. **Inline Segments + Trends Progress & Summary Hub:**
   - Activity-level Segment efforts sort PRs first and expand inline historical trend charts where clicking any effort dot opens or compares that full workout.
   - Top of `Trends` adds a **Week | Month | Year | All Time** Progress & Summary hub: goal pacing, trailing 365d / monthly / weekly volume, multi-year weekly consistency heatmap, Pace vs. Distance / Load progression scatter, Repeated Segments leaderboard, and Road/Track PR ladder (with every dot clickable).
5. **Near-Real-Time Sync:**
   - **Strava Push Webhook (`POST /api/webhooks/strava`):** Targeted per-owner single-activity fetch (`GET /activities/{object_id}`) persisted to Postgres tenant vault + cache, rather than global poll.
   - **Garmin Push Webhook (`POST /api/webhooks/garmin`):** Verified hardware pushes persisted straight to tenant vault and merged on `GET /api/garmin/sync`.
   - **Client Fast-Path:** 6-hour recent-arrival pull with 60s refocus cooldown + non-blocking check indicator.

## 3. Security, Clean-Room & Youth Safeguarding
- **Strava Clean-Room Firewall:** Strava-origin telemetry and segments remain strictly private to the athlete; U18 team check-in notes/pain flags sync safely as first-party MeetReady inputs with `Guardian CC` transparency.
- **U18 SafeSport:** Weight and `W/kg` remain hidden across Review Studio, Splits, Compare, Segments, and Progress scatter charts when `safeSportHideWeight` is true.
- **Preserved E2E & Vitest Contracts:** All `today-post-session-*`, `athlete-session-checkin-card`, and `checkin-*` test IDs remain unique and backward-compatible.
