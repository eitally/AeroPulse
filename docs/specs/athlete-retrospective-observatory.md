# Athlete Retrospective & Long-Term Observatory

**Status:** Implementing | **Brand:** MeetReady

## 1. Context & Problem
Athletes value long-horizon retrospective analytics—multi-year volume waves, consistency mosaics, circadian/weekday habits, PR depth counts, and comeback chapters—without unsolicited coaching noise. MeetReady upgrades classic running retrospectives by adding grade-, surface-, and heat-normalized fitness trends, second-by-second training bands, 90-day pre-peak archaeology, first-class watchless official meet marks (`Athletic.net`, `TFRRS`, `MileSplit`, `Official FAT`), rich cross-sport & territory modules, downloadable print monographs, and an opt-in Clean-Room public athlete page.

## 2. Architecture & Design Contract (Trackside Atelier v5.0)
- **4-Lens Unified Hub (`TodayPhysiologyDeepDive.tsx`):** `Overview` (`SUMMARY`) | `Pace & Fitness` (`TRENDS`) | `Cohorts & Ledger` (`COHORTS`) | `Curves` (`CURVES`). Preserves `#progress`, `#trends`, `#curves`, and all existing `progress-*` E2E test IDs.
- **Open Broadsheet Aesthetic:** Edge-to-edge Stadium Chalk (`#F6F3EC`) / Track Asphalt (`#121413`) with `1px`/`2px` architectural hairlines (`#CFC9BC` / `#2C312E`), flat bottom-underline tabs, bracket actions (`[ Hallmarks ]`, `[ Share ]`), Mondo Clay (`#B83A24`), Infield Pine (`#1E4D36`), locked `Z1–Z6` zones, Starter Volt (`#D8FF2A`) strictly on dark surfaces (`<= 5%`), `>= 44px` mobile hit targets, zero `backdrop-filter: blur()`, and zero filler prose.
- **Universal On-Hover Chart Details:** Every chart, mosaic, bar chart, scatter plot, and radial chart exposes interactive pointer/touch hover and focus datum tooltips (`#121413` Track Asphalt crosshair popover).
- **Mosaic Hover & Drilldown:** Hovering any week/month/day cell reveals each day's workouts (`distance`, `pace/mark`, `source`); clicking opens an inline **Day | Week | Month** drilldown drawer with direct `[ Studio ]`, `[ Compare ]`, and `[ 90d ]` actions.
- **All-Time + 12-Month Trailing PRs:** Every PR matrix, chronometer, and Monograph plate pairs **All-Time PR** with **12-Month Trailing PR** (delta or `★` when matched/set in trailing 365 days).
- **First-Class Watchless Official Marks:** Imported `Athletic.net`, `TFRRS`, `MileSplit`, `RunSignup`, and `Official FAT` results appear directly on PR tables, Peak Frontier VDOT plots (diamond markers), Mosaic meet indicators, Career Ledger (`—` cleanly shown for missing HR/EF/TSS), and School Athlete progression without fabricating physiological channels.

## 3. Rich Configurable Modules & Sharing
1. **Wave 1 (Core Overview & School Edition):** Time-Travel Spine (`All Time | Years | Fall XC / Winter / Spring / Summer` + `Run | Bike | Swim | All Sports`), Rolling Trailing Ribbon (`7d/30d/90d/365d` + Prior Year/Peak Year/Goal Pace ghosts), 52-Week Mosaic w/ hover & drilldown, Habit/Circadian EF payoff & Streaks/Comebacks (Weekly Consistency default for School/U18), Career PR & Depth Matrix, Monograph Hallmarks, Post-Session multi-year notables, and `SchoolCareerProgressionCard`.
2. **Wave 2 (Performance & Archaeology):** Dual-Lens Normalized Progression (`Peak Frontier` incl. official marks + `GAP @ Ref HR` + goal projection), 90-Day Pre-Peak Blueprint Drawer (with Current 90d Overlay), 18-Month Stream Training Bands (`Pace | HR | Grade`), Cadence/Durability, and Footwear Efficiency.
3. **Wave 3 (Highlights, Cohorts, Backfill & Sharing):**
   - `retrospectiveHighlightsEngine.ts`: **Track Laps** (400m eq, monthly + lifetime), **States & Countries** visited, **Unique Hometown Street Miles** (aggregate-only on public URLs), **Strava Segment PRs / KOMs / Local Legends** (**local Monograph & private in-app only**), **Official Timed Event Placements** (`OA/AG` wins & podiums), **Programmed Workout Compliance %**, **Cross-Sport & Strength Lift PRs**, **Negative-Split %**, **Weather Extremes**, and **Elevation Equivalents**.
   - **Cohort Clusters** + **Timeline Brush** + **Virtualized Career Ledger** (60fps on `3,000+` runs, 2-run Compare, CSV/JSON export).
   - **Full Career Backfill (`'all'`)** + companion `activities.csv` enrichment in `.zip` imports.
   - **3 Downloadable `4:5` Monograph Editions** (`BROADSHEET`, `CHRONOGRAPH`, `CLAY_PLATE`, `2400×3000` PNG & SVG, local browser render).
   - **Configurable Public Profile Option C (`/athlete/:handle`):** Mondo Clay track-arc masthead + overlapping Track Asphalt PR Chronometer (`All-Time + 12-Mo`), 365d hover curve, mosaic, and user-selected highlight modules.

## 4. Security, Clean-Room & Youth Safeguarding
- **Strava Clean-Room Firewall:** `PUT /api/athlete/public-monograph` and `GET /api/public/athlete/:handle` enforce `sanitizeTelemetryForCleanRoom(..., { requireFirstPartyProvenance: true })` — zero Strava workouts, zero Strava segments/KOMs, zero GPS routes or lat/lng coordinates ever enter public snapshots.
- **U18 SafeSport & COPPA:** Minors (`resolveAthleteAgeTier` / `safeSportHideWeight`) are hard-blocked (`403`) from publishing public profiles, never see weight/BMI/`W/kg`, and default to Weekly Consistency Streaks.

## 5. Acceptance Criteria
- Vitest suites: `tests/retrospectiveEngine.test.ts`, `tests/retrospectivePerformanceAndCohorts.test.ts`, `tests/publicAthleteMonographApi.test.ts`.
- Playwright E2E: `e2e/athleteRetrospectiveObservatory.spec.ts` (`1440×900` desktop + `390×844` mobile, `>= 44px` hit targets, `0` console/page errors).
- Full CI parity: `npm run lint`, `npm run check:brand`, `npm test`, `npm run build && npm run check:bundle`, `SERVE_BUILT_DIST=1 CI=true npx playwright test`.
