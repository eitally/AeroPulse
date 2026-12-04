# Today View v6 Redesign, Companion Surface Cleanup & Athlete Onboarding

**Status:** Shipped | **Linear:** MEE-41

## 1. Context & Problem

The previous three-pane Today analytics view (`Morning Brief | Post-Session | Tonight`) suffered from layout jumping across tabs, duplicate readiness/check-in cards, excessive copy, an under-differentiated `Pro | Plain` toggle, narrow mobile side gutters, and a Post-Session summary that lacked the visual richness athletes expect immediately after finishing a run (route map, zone breakdown, segment PRs, and tactile RPE logging). Additionally, onboarding new track/XC athletes required manual PR entry instead of importing Athletic.net/TFRRS profiles alongside Strava OAuth.

## 2. User Flows & UI Contract

### Today View (`7 / 5` Action-Left / Readiness-Right)
- **2 Tabs (`Plan | Post-Session`)**: Retired `Pro | Plain` toggle and redundant `Tonight` pane.
- **Auto-Open `Post-Session`**: Whenever at least one workout completed today exists (or arrives via background sync), Today opens directly on `Post-Session`.
- **Plan (`7 cols` Left)**:
  - Leads with the prescribed workout and live target splits (`400m`, `800m`, `1 mi`/`1 km`, `Easy`).
  - **`Customize`** toggles `TodayWorkoutBlockEditor` (drag-and-drop blocks across `Warm-up`, `Easy Z2`, `Tempo Z3`, `Threshold Z4`, `VO2 Z5`, `Sprint`, `Cool-down`, duration controls, and per-zone custom pace/watt overrides).
  - **`Send to Watch`** exports `.FIT` for whichever workout is currently active on screen.
  - Quiet `Alternative · XXm Easy Bike` strip renders *below* steps when leg impact is elevated (no `"zero-impact bike"` jargon).
  - Compact `Latest Activity` card renders below `Plan` by default; `Fitness & Form (90d)` PMC starts collapsed.
- **Post-Session (`7 cols` Left)**:
  - Aggregate daily volume across multi-workout/multi-sport days, session switcher, and automatic Brick run detection.
  - Side-by-side **square (`aspect-square`) lazy `InteractiveRouteMap`** (with `Dark | Street | Topo | Satellite` styles and WebP fallback when GPS is absent) + **`HR | Pace | Power` Zone bars**.
  - PR-sorted **Segment Performance** (Top 3 default, `All | PRs` toggle, bounded scroll `max-h-[220px]`).
  - **Per-Activity Check-In** with tactile **1–10 dot-on-a-line RPE rail**, Legs selector, Notes, and shared whole-day tightness/pain flag + Tomorrow preview.
  - **1-tap Shareable Trackside Run Card** (`TodayShareRunCardModal` lazy HTML5 canvas PNG: `1080×1080` Square or `1080×1920` Story, Asphalt / Mondo Clay).
- **Morning Readiness (`5 cols` Right — Zero Duplication)**:
  - Fixed across both tabs; Starter Volt (`#D8FF2A` fill, `#121413` ink) **`High Impact`** badge when impact `>= 1.25×`.
  - Labeled dual concentric rings (`Recovery XX/100 · Morning baseline` + `Run Impact X.XX× · Normal 0.8–1.2×`), 3 distinct biometrics (`Sleep`, `HRV`, `Resting HR`), scrollable **`7D | 30D` Volume spline** with visible day dots and `12px` HTML axis labels (`TodayVolumeSplineChart`), and default-expanded **`7-Day Load & Zones`**.

### Companion Surfaces, Mobile Full-Width & Onboarding
- **Full-Width Mobile (`< 640px`)**: `.ap-container` uses `padding-inline: 0` with edge-to-edge section cards on mobile.
- **Calendar, Progress & Plans**: Mobile 7-day strip on Calendar (`CalendarMobileAgenda`), simplified `Speed & Power Curve` KPI strip on Progress (`PhysiologyView`), and decluttered Plans header with lazy documentary WebP photography (`/media/hero-*.webp`, excluded from Workbox precache) on Plan Archetype cards (`GoalsView`).
- **Silent Background Auto-Sync**: `useTelemetrySync` auto-refreshes connected accounts (including cookie-only Strava sessions) on `visibilitychange`/`focus` (`2m` debounce) and every `10m` while visible.
- **Athletic.net + Strava Onboarding**: `OnboardingAthleticNetCard` in Step 2 supports Athletic.net/TFRRS profile URL auto-fetch + 1-step copy-paste fallback, calibrates seed paces immediately, and hydrates official race PRs on workspace entry (`useAthleteProfileAndGoals`).
- **First-Login Tooltip Tour**: Role-scoped (`COACH | ATHLETE | PARENT`) 3-step `OnboardingTooltipTour`, skipped in demo mode, 1-tap dismiss, replayable via Account Menu (`Replay Quick Tour`).

## 3. Data, Security & Compliance Constraints

- **Clean-Room AI Firewall**: `useCoachChat` enriches Gemini AI prompts with first-party `recentCheckIns` and `officialRacePrs` (Athletic.net) while continuing to strip 100% of Strava-sourced activities; `AICoachDrawer` shows a 1-line transparency note.
- **Youth Safeguarding**: `OnboardingAthleticNetCard` is gated out for U13 accounts; all COPPA/SafeSport/FERPA gates remain intact.
- **Performance Budgets**: `InteractiveRouteMap`, `TodayShareRunCardModal`, and `officialRaceSynthesizer` hydration are dynamically imported; `/media/hero-*.webp` stays excluded from Workbox precache.

## 4. Acceptance Criteria

- `npm run lint`, `npm run check:brand`, `npm test`, `npm run build && npm run check:bundle`, and `SERVE_BUILT_DIST=1 CI=true npx playwright test` all pass with zero regressions.
- `Today` auto-opens `Post-Session` when a workout exists today, supports drag-and-drop workout block editing with per-zone pace overrides, renders zero duplicated text in Readiness, and renders edge-to-edge on `390px` mobile.
