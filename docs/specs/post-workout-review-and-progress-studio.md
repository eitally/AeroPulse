# Post-Workout Review Studio, Inline Compare & Progress Hub

**Status:** Shipped | **Brand:** MeetReady

## 1. Context & Problem
Previously, post-workout engagement in MeetReady buried subjective inputs (RPE, leg feel, soreness/notes) underneath summary boxes and pushed watch-synced sessions on school teams into secondary tabs. Meanwhile, athlete default views prioritized morning planning over analytics and lacked deep cross-workout stream overlays, interactive period summaries, and physiological diagnostics.

## 2. User Flows & UI Contract
1. **Analytics-First Today & Full-Width Review Studio (`Layout A` Mobile + `Layout B` Desktop):**
   - Default `Today` (`Overview`) foregrounds `TodayLatestActivityCard` (interactive Leaflet route map with dark zoom chrome + top segments + split-metric zones + `Session Studio →` & `[Compare | Inspect]` actions) alongside `TodayReadinessPanel` (dual-arc Infield Pine & Mondo Clay dial) and the drillable `TodayVolumeSplineChart` (`7D | 28D`, daily impulse bars, clickable bucket drilldown & compare tray).
   - Post-Session Review expands across the full 12-column grid for unreviewed sessions completed within **24 hours**, collapsing to a single-line `"Reviewed ✓"` receipt once logged, and reuses the same studio across any historical session, PR row, scatter dot, 90-day context dot, or segment effort dot.
   - **Zero fluff & unprescribed-first:** No `"Solo Athlete"`, `"JUST FINISHED"`, food equivalents, or Smashrun `"Performance Index"`. Uses canonical **TSS / Load**, keeps planned-workout linking optional, and retains a single **1–10 Dot-on-a-Line Linear RPE rail** per studio view (`>= 44px` mobile hit targets).
2. **Stacked Multi-Channel Stream Lab, Diverging Splits & Interactive Split Map:**
   - Synchronized stacked SVG telemetry tracks (`Pace / Speed` + `Power` on Track 1; `Heart Rate` + `Elevation` on Track 2; plus `Cadence` toggle) with dedicated right-aligned left & right Y-axis gutters (`pX = 44`), `Time | Dist` alignment, pointer/touch scrubbers, **click-to-pin (`Unpin · Esc`)**, **brush-to-zoom + `‹ Pan` / `Pan ›` / `Reset Zoom`**, and physiological diagnostics (`1st -> 2nd Half`, `CV%`, `EF Drift`, Skiba `W'` nadir, `HRR60`, clickable `1m/5m/20m` peak efforts).
   - **Diverging Splits (`Mile/Km | Laps | Halves`):** Linearly interpolated exact crossing timestamps at split boundaries, Minetti GAP & GAP-normalized `splitEf`, `0.8m` elevation hysteresis, HR sparkline, and zero-clipping responsive columns. Clicking any split highlights the span on the stream chart and dynamically zooms **Expanded Split Map (`#map`)** (`Color: Pace | Power | HR | Grade`) with synced bidirectional pin/hover.
3. **Inline Overlay Head-to-Head Compare:**
   - Accessible from `Review Studio`, `Today`, `90d Context`, `Segments`, or `Progress & Summary` via `ScrollableComparisonTimeline` (archetype- & stream-ranked candidates with `All | Similar Dist | Shared Seg` tabs and horizon pan controls).
   - Overlays Run B against Run A across equal common-distance spans with `Pace/Power`, `HR/Elev`, and `Ghost Time Δ` tracks (`steps = 96` zoomed reslicing), common-distance idle averages, Run B map route & ghost beacon (`Solid: A · Dashed: B`), and exact 1-second arithmetic parity split comparison rows.
4. **Editorial Broadsheet Architecture (`DESIGN.md` & `.mr-*` Primitives):**
   - Built with Mondo Clay (`#B83A24`), Stadium Chalk (`#F6F3EC`), Track Asphalt (`#121413`), and Infield Pine (`#1E4D36`) using `Barlow Condensed` display headlines/numerals (`28px`), `JetBrains Mono` `tabular-nums`, and flat hairline rules (`.mr-telemetry-sheet`, `.mr-hairline-kpi-strip`, `.mr-detent-bank`, `.mr-tab-rail`, `.mr-channel-toggle`).
   - Progress Hub (`Week | Month | Year | All Time`) unites Volume Over Time, 24-bucket Consistency Heatmap, borderless interactive Scatter (`Pace vs Dist` + Riegel curve / `EF Trend` + OLS / `Load & HR` with box-zoom), Repeated Segments sparkline ledger, and strict-distance Road/School PR ladders.
5. **Near-Real-Time Sync:**
   - **Strava Push Webhook (`POST /api/webhooks/strava`)** + **Garmin Push Webhook (`POST /api/webhooks/garmin`)** + 6-hour client refocus fast-path.

## 3. Security, Clean-Room & Youth Safeguarding
- **Strava Clean-Room Firewall:** Strava-origin telemetry and segments remain strictly private to the athlete; U18 team check-in notes/pain flags sync safely as first-party MeetReady inputs with `Guardian CC` transparency.
- **U18 SafeSport:** Weight and `W/kg` / power cues remain hidden across Review Studio, Splits, Compare, Segments, and Progress scatter charts when `safeSportHideWeight` is true.
- **Preserved E2E & Vitest Contracts:** All `today-post-session-*`, `today-last-run-*`, `athlete-session-checkin-card`, and `checkin-*` test IDs remain unique and backward-compatible.
