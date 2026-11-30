# MeetReady Signature Desktop — Option E Architecture (MEE-35)

**Status:** Approved (`In Progress`) | **Linear:** `MEE-35` (Follow-up to `MEE-34`)

## 1. Context & Problem

Pre-launch Design Audit (`MEE-34`) identified 5 structural desktop anti-patterns (`>= 1024px`) across Coach, Meet Planning, Meet Day, Roster, Athlete, and Parent screens: stretched single-column mobile feeds (`max-w-[980px]`–`1200px`), nested `rounded-2xl` boxitis, homogenized pill buttons, 4–5 stacked control bars above the fold, and flat typographic hierarchy.

Option E ("The MeetReady Signature Desktop") synthesizes the strongest architectural invention from each of the 4 evaluated design paradigms into one cohesive desktop experience (`>= 1024px`) while preserving 100% of `< 1024px` mobile ergonomics, WCAG 2.1 AA contrast, existing `data-testid`s, and strict bundle/precache budgets.

## 2. The Four Synthesis Pillars

1. **Olympic Monograph Broadsheet (`src/index.css`):**
   - On desktop (`lg:`), `.mr-broadsheet-canvas`, `.mr-masthead` (`2px/1px` ink double rules), and `.mr-section-rule` dissolve nested `rounded-2xl liquid-glass` shells into open Stadium Chalk (`#F6F3EC`) / Track Asphalt (`#121413`) editorial columns divided by `1px` hairlines.
   - Replaces scattered pill buttons with crisp `.mr-bracket-action` monospace actions (`[ ⌘K ]`, `[ + SCHEDULE MEET ]`), `.mr-detent-bank` switchbanks, `.mr-signoff-keyway`, and a single sharp `2px`-radius `.mr-ink-stamp` primary CTA per view, plus zero-drift `@media print` heat/lineup sheet rules.
2. **Horizon Studio Context & Flow (`SeasonHorizonBar`, `DesktopLiveDossierRail`, `BoardingRibbon`):**
   - `SeasonHorizonBar`: `76px` continuous desktop Meet Timeline with 7-segment SVG Sign-Off Rings and `document.startViewTransition` selection (reclaiming `+420px` from the old calendar rail, while retaining `[ MONTH GRID ]` toggle and `< 1024px` mobile rail).
   - `DesktopLiveDossierRail`: sticky right column (`overscroll-behavior: contain`) with 140ms hover-intent preview, `[ P · PIN ]` lock, honest 7d check-in dot strip, Injury/RTP status, FERPA photo release status, and SafeSport Guardian CC indicator.
   - Subtle `< 400B` discipline-adaptive SVG watermarks (`.mr-watermark-sprints`, `.mr-watermark-distance`, `.mr-watermark-field`).
   - `BoardingRibbon`: single-gesture horizontal transit station selector replacing fragmented Athlete/Parent RSVP + Bus pill clusters while preserving SafeSport/unlinked `canSubmitRsvp` error gates.
3. **Stadium Table Spatial Staging (`StadiumStagingCanvas`, `CoachStarterCommandPalette`):**
   - `StadiumStagingCanvas`: interactive 400m 8-lane oval + 6 field sector SVG with clickable magnetic race-bib tokens (`mr-bib-token`), `S` auto-seeding, NFHS 4-event compliance pips, and animated turnaround conflict Bezier arcs across events.
   - `CoachStarterCommandPalette`: native `<dialog closedby="any">` `⌘K` Starter's Box (`#121413` Track Asphalt + `#B83A24` top rule + `#D8FF2A` Starter Volt caret) with keyboard `↑`/`↓`/`Enter` dispatch across views, meets, and athletes.
4. **Chrono-Deck Meet Day Hardware (`MeetDayTrackInstrument`):**
   - Physical `1–8` keyboard split punching + `Space` Gun/Stop toggleable via an explicit WCAG 2.1.4 keyboard-shortcuts control (`chrono-kb-shortcuts-toggle`).
   - 60fps FinishLynx Tape-Scrub Replay (`replayMs`, range scrubber, Play/Pause, Live return) animating every runner dot around the 400m oval SVG.

## 3. Bundle, Compliance & Structural Guardrails

- **Bundle Budgets:** `src/index.css` delta kept compact (`<= 2.5 KB` gzip); heavy desktop modules (`StadiumStagingCanvas`, `DesktopLiveDossierRail`, `CoachStarterCommandPalette`, `BoardingRibbon`) are lazy-loaded (`lazyWithRetry`) and listed in `vite.config.ts` `workbox.globIgnores` so entry stays `<= 220 KB` gzip, critical initial JS+CSS `<= 290 KB` gzip, and PWA precache `<= 1,800 KB` raw with `0` broken static import edges.
- **Youth & Privacy Guardrails:** Zero Strava data exposed to peer views; zero fabricated check-ins or telemetry metrics; FERPA `photoReleaseOptOut` and Guardian CC status surfaced directly in `DesktopLiveDossierRail`; unlinked parent RSVP gates preserved.
- **Zero Backend Changes:** Pure client/CSS/test implementation (`api/index.js` untouched).

## 4. Acceptance Criteria

- Vitest unit suite (`tests/signatureDesktopOptionE.test.ts`): turnaround conflict arcs, NFHS caps, native `<dialog>` compliance, Chrono-Deck replay scrubber + WCAG 2.1.4 shortcut toggle, BoardingRibbon state handling, and structural line-count ceilings.
- Playwright E2E (`e2e/signatureDesktopOptionE.spec.ts` + full existing 92-test matrix): `1440×900` Light/Dark and `390×844` mobile pass with `<= 2px` horizontal overflow, `>= 44px` mobile touch targets, `0` `pageerror`s, and green `npm run lint`, `npm run check:brand`, `npm run build && npm run check:bundle`.
