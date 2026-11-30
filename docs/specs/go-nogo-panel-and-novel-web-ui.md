# MeetReady Post-Remediation Go/No-Go Panel & Novel Desktop Web UI Proposals (MEE-34)

**Status:** Review Ready | **Baseline Commit:** `78d32ce` (`Fixes MEE-33`, GitHub CI `46459726589` green — 115 Vitest files / 605 unit tests + 92/92 Playwright E2E + `postgres-integration` PASS) | **Target Gate:** Invite-Only Free Coach Pilot (5–15 High School Track & Field / Cross Country teams; paid Stripe/PO billing deferred post-pilot)

---

## Executive Summary & Go/No-Go Verdict

> **UNANIMOUS PANEL VERDICT: CONDITIONAL GO (~2–3 hours of surgical fixes + Day-0 live prod check to flip to UNCONDITIONAL GO)**

Every single Round 1 architectural blocker across security, youth safeguarding, offline Workbox precache closure, packet persistence, Mile/Relay attribution, watchless onboarding, and theme engine consolidation was verified fixed in `78d32ce`. Four independent re-auditors inspected every modified path line-by-line and unanimously voted **CONDITIONAL GO**:

| Panelist | Domain | Verdict | P0 Code Fixes Blocking Pilot | Est. Fix Time |
| :--- | :--- | :---: | :--- | :---: |
| **Panelist 1** | Head HS Coach & Meet Ops | **CONDITIONAL GO** | **4 surgical bugs:** Cross-meet `key` clobber, reversed `formatOfficialLaneOrHip()` args, `Print Bus + ICE` `noopener` blank tab, multi-event Field Sheet trial leak | ~60 min |
| **Panelist 2** | Athlete, Parent, Fan & Analytics | **CONDITIONAL GO** | **2 surgical bugs:** `FamilyMeetHubCard` false-positive Bus Sign-Out banner on `403`/offline, `PARENT_FOLLOWER` inheriting Athlete tabs & Coach Quick-Start trap | ~60 min |
| **Panelist 3** | Security, Safeguarding, Offline & Perf | **CONDITIONAL GO** | **0 code P0s** (requires Day-0 `npm run check:prod` green on `https://meetready.app` + live smoke test) | Day-0 Ops |
| **Panelist 4** | Design Systems, WCAG & Responsive | **CONDITIONAL GO** | **1 systemic CSS token bug:** `--color-ap-volt`/`clay`/`cobalt` alias button-fill `--ap-school-accent` instead of text/dark-instrument tokens | ~30 min |

**Bottom Line:** Zero architectural rewrites remain. Clearing the **7 surgical P0 fixes below (~2.5 hours total)** plus verifying `npm run check:prod` on live `https://meetready.app` flips all 4 panelists to **UNCONDITIONAL GO** for inviting your first 5–15 real high school coaching staffs. **Do NOT block the invite-only pilot on the desktop web visual redesign**—run the desktop UI transformation immediately after Pilot Week 1 once you choose a visual direction from Part 2 below.

---

## Part 1: Go/No-Go Panel Detailed Findings (`78d32ce`)

### 1.1 The 7 Surgical P0 Fixes Required Before Invite #1 (~2.5 Hours Total)

#### Coach & Meet Operations (Panelist 1 — 4 fixes)
1. **Cross-Meet Lineup Clobber When Switching Meets on `Entries & Heats`:**
   - **Evidence:** `src/components/coach/CoachMeetsAndPlanView.tsx:1134-1158`, `src/components/coach/MeetDayHeatAndFlightModal.tsx:628-645, 801-820`.
   - **Impact:** `<MeetDayHeatAndFlightModal />` mounts without `key={selectedMeet.id}`. Clicking Meet A → Meet B in the calendar rail emits Effect 3 with Meet A's stale local `entries` tagged with Meet B's `meetKey`, poisoning `entriesSnapshotsByMeet[Meet B]`.
   - **Fix:** Add `key={selectedMeet.id}` to `<MeetDayHeatAndFlightModal />`, move `onExternalEntriesChangeRef.current` outside the `setEntriesState` functional updater, and guard Effect 3 on `hydratedOpenRef.current === anchoredKey`.
2. **Reversed Arguments to `formatOfficialLaneOrHip()` Corrupt Every Imported Heat Sheet:**
   - **Evidence:** `src/utils/meetDayScheduleHelpers.ts:448, 486, 519` vs. `src/physiology/meetDayOpsEngine.ts:313-318`.
   - **Impact:** Arguments are passed reversed as `formatOfficialLaneOrHip(officialLaneOrHip, group.eventCode)`, causing every imported runner's lane/hip badge to display the event code (`100m`, `1600m`) and stacking all runners into Lane 8 on the 400m oval.
   - **Fix:** Swap the two arguments at lines `448`, `486`, and `519` of `src/utils/meetDayScheduleHelpers.ts`.
3. **"Print Bus + ICE Emergency Sheet" Prints Blank Tab in All Real Browsers:**
   - **Evidence:** `src/components/coach/CoachMeetLogisticsPanel.tsx:228-236`.
   - **Impact:** Passing `'noopener,noreferrer'` to `window.open('', '_blank', ...)` returns `null` per the HTML Living Standard, opening a blank `about:blank` tab and printing the raw webpage via `window.print()`.
   - **Fix:** Open `window.open('', '_blank', 'width=960,height=720')`, write HTML, then set `win.opener = null; win.focus(); win.print();` (matching `openPrintableMeetDayPacketWindow`, with HTML Blob fallback if popups are blocked).
4. **Field Sheet Leaks Unsaved Trials Across Multi-Event Flights (`LJ` → `TJ`, `SP` → `DISCUS`):**
   - **Evidence:** `src/components/coach/CoachMeetDayConsole.tsx:863-883`, `src/components/coach/CoachPracticeLivePanel.tsx:856-875`, `src/components/track/TracksideFieldEventsSheet.tsx:249-267`.
   - **Impact:** Neither parent passes a `key` and the `externalEventCode` effect does not scope/reset `trialsByAthleteId` or `verticalByAthleteId`, leaking a jumper's `21' 6"` LJ trials into their TJ sheet.
   - **Fix:** Namespace `trialsByAthleteId` / `verticalByAthleteId` by `${eventCode}::${athleteId}` (or pass `key={activeItem.id}` / `key={selectedFieldCode}`).

#### Athlete & Parent/Guardian Logistics Safety (Panelist 2 — 2 fixes)
5. **False-Positive "Saved RSVP" / Bus Sign-Out Banner on `403` & Offline Failures:**
   - **Evidence:** `src/components/today/FamilyMeetHubCard.tsx:64, 163-181, 486-563`, `src/hooks/useTeamEvents.ts:402-431`.
   - **Impact:** `useTeamEvents.submitRsvp` returns `false` on failure without throwing; `FamilyMeetHubCard.handleRsvp` ignores the return value and displays a green `Saved RSVP (GOING)` confirmation even when offline or when an unlinked parent gets HTTP `403`—a child bus-pickup safety risk.
   - **Fix:** Check `const ok = await submitRsvp(...)`; render `role="alert"` with `rsvpError` on failure; disable/hide RSVP & `1-Tap Parent Pickup Sign-Out` when `!isAthleteView && !activeSubject`.
6. **`PARENT_FOLLOWER` Inherits Student-Athlete Tabs & Direct Parent Sign-In Traps Parents in Coach Quick-Start:**
   - **Evidence:** `src/App.tsx:1293-1300`, `src/components/CockpitHeader.tsx:508-542, 752-754, 837-859`, `src/components/MobileDock.tsx:81-87`, `src/components/WorkspaceRouter.tsx:261-272`, `src/components/StravaAuthGate.tsx:158`.
   - **Impact:** Parents see 4 athlete tabs (`Home | Workouts | Meets | Calendar`) where `Workouts` and `Meets` are dead no-ops, their account menu says `"School Athlete"` with `"Switch to Performance Analytics"`, and direct sign-in defaults to `COACH` (`Coach Workspace Quick-Start`).
   - **Fix:** Introduce explicit `isParentMode` (2-tab nav: `Family Hub | Calendar`, `"Parent & Family"` menu label, hide Pro Analytics switch) and bypass `Coach Workspace Quick-Start` when the signed-in user already holds a `PARENT_FOLLOWER` membership (plus add a Parent/Family helper on Step 1).

#### Design System & WCAG 2.1 AA (Panelist 4 — 1 systemic CSS fix)
7. **Systemic `--color-ap-volt` / `--color-ap-clay` / `--color-ap-cobalt` Token Aliasing Failure (`276` call sites):**
   - **Evidence:** `src/index.css:27-35`, `TracksideLiveHeaderPill.tsx:175`, `TracksideFieldEventsSheet.tsx:1303+`, `FieldFlightCardsBoard.tsx:166+`, `CoachWorkspaceView.tsx:674`, `CoachMeetOnlyCalendarRail.tsx:192+`, `MeetDayHeatAndFlightModal.tsx:1526+`.
   - **Impact:** `--color-ap-volt`, `--color-ap-clay`, and `--color-ap-cobalt` alias `--ap-school-accent` (button fill) instead of text/dark-instrument tokens. On always-dark stopwatch/field instruments in Light Mode, `text-ap-volt` drops to `3.31:1` (Mondo Clay) and **`1.05:1` (invisible under Cinder Ink `#18181B`)**. In Dark Mode, `dark:text-ap-volt` fails AA (`2.63:1–3.29:1`) on 4 of 5 school presets.
   - **Fix:** Remap text-on-surface `text-ap-clay dark:text-ap-volt` / `text-ap-cobalt dark:text-ap-volt` to `.ap-text-brand` (`--ap-school-accent-text`, verified `>= 5.53:1` light / `>= 6.21:1` dark), and point always-dark instrument `text-ap-volt` (or `--color-ap-volt` inside dark-instrument surfaces) to `var(--ap-school-accent-dark)` / Starter Volt `#D8FF2A`.

---

### 1.2 High-Priority P1 Items (Pilot Weeks 1–2)

| Area | Finding & File Citation | Impact & Fix |
| :--- | :--- | :--- |
| **Offline PWA** | `vite.config.ts:82, 129, 136` excludes `CoachWorkspaceView` (`31.8 KB`) + 2 static helpers (`16.7 KB`) from precache (`69.5 KB` budget headroom available) | If SW updates overnight before a Saturday meet, `CoachWorkspaceView` can't mount `CoachMeetDayConsole` offline. Remove those 3 globs from `globIgnores` (~`1,779 / 1,800 KB` raw). |
| **Offline SW** | `vite.config.ts:68, 145-170` (`skipWaiting: true` + non-precached `index.html`) | Parking-lot SW update can purge old JS chunk before cached `index.html` refreshes. Switch to reload-prompt or precache navigation shell. |
| **Security / Medical** | `server/teamInjuryService.ts:193-206, 244-255`, `AthleteSessionCheckInCard.tsx:658-666` | Protect parent/MD-reported `OUT`/`MODIFIED` cases from minor downgrade; block non-staff spoofing `COACH`/`ATHLETIC_TRAINER` `reportedBySource`; pass existing `caseId` on clearance request. |
| **Security / Auth** | `server/routers/authRouter.ts:720-965`, `server/apiRouter.ts:84` | Add IP rate limiting (`30/10m`) to all 4 `/api/auth/passkey/*` routes; fix CSRF exemption typo `/api/billing/webhook` → `/api/billing/stripe/webhook`. |
| **SafeSport CC** | `server/teamWorkoutAndGovernanceService.ts:971, 1062, 1373` | Loop `getMemberGuardianEmails(targetMem)` so secondary guardians also receive pain flags, safety alerts, and minor comment CCs. |
| **Postgres Locking** | `server/teamEventsService.ts:424-644` | Wrap `upsertTeamEvent` sign-off read-validate-write in `withTeamRowLock(params.teamId)` to prevent concurrent assistant-coach sign-off races. |
| **Coach Ops** | `CoachPracticeLivePanel.tsx:531-608` | Save splits for ALL timed athletes across pods (not just currently filtered `visiblePracticeAthletes`) before calling `handleReset()`. |
| **Coach Ops** | `server/teamEventsService.ts:554-618` | Preserve `prevEvent.packetId`, `notes`, `startTime`, `meetDelayMinutes` on partial updates (e.g. saving bus info or photo albums). |
| **Coach Ops** | `CoachMeetReportView.tsx:153-163, 228-274` | Filter `if (!log.isCompetition) continue;` so practice field contacts don't pollute Meet Reports or PR baselines. |
| **Coach Ops** | `AthleticNetTfrrsSyncModal.tsx:311-317, 1102-1105`, `meetDayOpsEngine.ts:861, 939-1010` | Label `.hy3` export `"Hy-Tek .hy3 (Beta)"` immediately; wire `parsedHy3.entries` into packet save and validate fixed-width MM 8.0 column offsets in Week 1–2. |
| **Athlete / Fan** | `SchoolAthleteWorkspace.tsx:485-605, 841-849` | Pass `hideUpcomingRsvps` to `AthleteTeamStatusAndNotesCard` so Home doesn't render two desynchronized RSVP cards. |
| **Athlete / Fan** | `AthleteSessionCheckInCard.tsx:350, 849, 861` | Pass `logWatchless: !hasSyncedToday && didTodayWorkout` when flagging pain so pain-day watchless runs aren't dropped. |
| **Fan Stopwatch** | `FanMeetStopwatchPage.tsx:154-175, 224-228` | Add Wake Lock + `localStorage` clock/splits survival for bleacher Safari reloads; prevent stopped-clock `0.1s` ghost tap. |
| **Design / A11y** | `MobileDock.tsx:52, 66`, `CockpitHeader.tsx:346, 535, 593`, `index.css:251` | Fix Light Mode `MobileDock` active tab contrast (`#FFF` on `#FAF8F4` = `1.05:1`); add `max-w-[130px] lg:max-w-[200px] truncate` on header school name + `hidden lg:inline` on athlete nav icons; fix dark focus ring & `<44px` mobile controls in `CoachMeetOnlyCalendarRail` & `CoachPracticeLivePanel`. |
| **Analytics** | `FitnessSnapshotMetricCards.tsx:49, 62`, `FitnessHealthView.tsx:717`, `TodayPhysiologyDeepDive.tsx:470-472, 1058-1083`, `PhysiologyView.tsx:976-986` | Show `'—'`/`'Calibrating'` on zero activities instead of `ACWR 0.92x` / `310W` / `250s/km`; add cooldown to auto-calibration button. |

---

### 1.3 Pilot Day-0 Live Production Ops Gate (Required Before Invite #1)

1. **Vercel Production Env Vars (with fresh Production Redeploy):** `APP_URL=https://meetready.app`, `DATABASE_URL` (Neon Postgres with strict TLS), `TOKEN_VAULT_KEY`, `SESSION_SECRET`, `CRON_SECRET`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `AUTH_EMAIL_FROM`, `GOOGLE_CLIENT_ID/SECRET`, `VAPID_PUBLIC_KEY/PRIVATE_KEY/SUBJECT`, `UPSTASH_REDIS_REST_URL/TOKEN` (or Postgres fallback), `SENTRY_DSN`, `GEMINI_API_KEY`.
2. **GoDaddy DNS & Email Forwarding:** Verify Resend `DKIM`/`SPF`/`DMARC` green in Resend Dashboard; confirm active inbound forwarding for `privacy@meetready.app`, `support@meetready.app`, and `procurement@meetready.app`.
3. **Run `npm run check:prod` against `https://meetready.app`:** Must exit `0` with `storageBackend: "POSTGRES"`, `databaseHealthy: true`, `rateLimitBackend !== "MEMORY"`, `resendEmail: true`, `googleAuth: true`, `webPushVapid: true`, `cronAuth: true`, and HTTP `200` on `/`, `/privacy`, `/terms`, `/subprocessors`, `/procurement`, `/for-athletic-directors`.
4. **3-Minute Live Human Smoke Test:** Magic Link sign-in → create test team → join as U18 minor → verify parent consent email + quarantine → approve parent consent → verify `ParentFamilyWorkspace` → test Airplane Mode stopwatch save & online flush → delete test team.

---

## Part 2: Novel Desktop Web UI Design Exploration

### Why Desktop MeetReady Currently Feels "Tabular Everywhere with Identical Pill Buttons" (Panelist 4 Diagnosis)

Across the 8 primary Coach & Athlete screens, `rounded-2xl liquid-glass` / `ap-card-inset` / `liquid-capsule-track` / `ap-btn-*` appear **369 times**, creating 5 structural anti-patterns on wide monitors (`1280–1440px`):
1. **Stretched Single-Column Mobile Feed:** `CoachPracticeHome`, `CoachTeamHubView`, `CoachDeskDrawer` (`max-w-3xl`), `SchoolAthleteWorkspace` (`max-w-[980px]`), and `ParentFamilyWorkspace` stack full-width horizontal slabs vertically instead of using multi-column desktop spatial layouts.
2. **Recursive Boxitis (`Card → Inset Box → Pill Row`):** Even 1-line headers, 2-tab bars, and empty states sit inside bordered `rounded-2xl` white boxes instead of open Stadium Chalk ground divided by `1px` hairlines.
3. **Pill Button Homogenization:** Primary actions, navigation links, RSVP toggles, messaging channel filters, alert bars, and all 8 `CoachDeskDrawer` settings links share the exact same rounded capsule geometry.
4. **4–5 Stacked Horizontal Control Bars Above the Fold:** Coach Meets & Training stack Header → Compact School Banner → Level-2 Tabs → Meet Header/Sign-Offs → Level-3 Tabs before showing a single athlete.
5. **Compressed Typographic Scale:** Page `<h1>` titles (`text-base` = 16px) sit nearly identical in weight/size to section headers (`text-sm`) and buttons (`text-xs`).

To break completely out of generic SaaS tables and mobile pill-soup on desktop—while keeping MeetReady's proven `<768px` mobile ergonomics, `DESIGN.md` tokens (**Mondo Clay `#B83A24`**, **Stadium Chalk `#F6F3EC`**, **Track Asphalt `#121413`**, **Infield Pine `#1E4D36`**, **Starter Volt `#D8FF2A <= 5%`**), zero `backdrop-filter: blur()`, and `<= 220 KB` entry bundle intact—our Design Team produced **4 distinct desktop web UI concepts** plus a **Recommended Hybrid Synthesis**.

*(Interactive clickable visual showcase available in artifact `novel-web-ui-concepts.html`.)*

---

### Concept Comparison Matrix

| Dimension | Concept 1: **The Stadium Table** | Concept 2: **The Olympic Monograph** | Concept 3: **Chrono-Deck** | Concept 4: **Horizon Studio** |
| :--- | :--- | :--- | :--- | :--- |
| **Core Metaphor** | Spatial Track & Field Staging Board (Figma/CAD for Track) | 1972 Munich Olympic Broadsheet / Swiss Almanac | Braun × Omega Photo-Finish × Teenage Engineering Console | Living Trackside Drafting Studio & Contextual Lens Workbench |
| **Desktop Grid (1440px)** | `56px` Scope Rail + `1fr` Interactive Stadium Canvas + `380px` Vernier Inspector | `220px` Left Index + `1fr` Cardless Broadsheet Ledger + `280px` Tufte Margin Notes | `68px` OLED Season Tape Top + `64px` Mode Rail + `1fr` Hardware Bay + `360px` Patchbay | `76px` Dual-Scale Season/Week Horizon + `1fr` Fluid Studio Canvas + `380px` Hover Live Dossier Rail |
| **How It Kills Pills & Tables** | Magnetic race-bib tokens on SVG oval/sectors, mechanical detent switchbanks, 6-slot Sign-Off Keyway, `⌘K` Starter's Box | Zero card boxes, `2px/1px` double-rule mastheads, `[ BRACKET ACTIONS ]`, inline typographic choices (`Going / Late / Out`), superscript event ticks | Recessed `#121413` OLED wells, machined detent faders, backlit annunciator tiles, physical breaker switches with SVG Override flip-guard, pace-pod tachometers | Discipline-adaptive SVG backdrops (lanes / topo contours / sector arcs), in-place View-Transition expanding bands (zero modals), single-gesture Boarding Ribbon |
| **"Feels Like Magic" Moment** | Press `S` to auto-seed magnetic bibs onto lanes; hover any bib to see **Turnaround Conflict Bezier Arcs** (`5m TURNAROUND`) across oval & pits | `J/K` keyboard ledger entry + inline PR superscripts + instant `⌘P` print morph into a 600-DPI Swiss Olympic Heat Sheet | Keyboard `1–8` live split punching + **scrubbing the FinishLynx Tape Drum** to replay every runner's oval position & gap at 60fps | Zero-click **140ms hover-intent Live Dossier Rail** + View-Transition in-place unfolding as discipline drafting geometry shifts smoothly |
| **Strongest Screens** | Meet Planning, Heat/Lane Staging, Practice Station Map | Practice Home, Official Meet Manifest, Athlete Daily Sheet, Print | Meet Day Live Timing, Field Instruments, Multi-Pod Stopwatch | Coach Daily Flow, Roster/Triage Inspection, School Athlete & Parent Hub |
| **Bundle & Rollout Effort** | Lazy SVG canvas + `⌘K` (`~2.5–3 wks`) | Pure CSS + `<3 KB` gzip primitives (`~1.5–2 wks`, **fastest leap**) | `+6–9 KB` gzip CSS/SVG primitives (`~2.5–3 wks`) | `+5–8 KB` gzip CSS Grid + View Transitions (`~2.5–3 wks`) |

---

### Concept 1: **The Stadium Table** *(Spatial Trackside Workbench)*
- **Signature Visual Identity:** Treats the 1440px viewport as a physical stadium operations drafting table on Stadium Chalk (`#F6F3EC`) divided strictly by `1px` Track Asphalt (`#121413`) hairlines—no floating `rounded-2xl` cards or pill clusters.
- **Bespoke Primitives:**
  1. **Magnetic Race-Bib Tokens (`mr-bib-token`):** `2px`-radius paper bib tags with grommet dot, `3px` school-accent edge, `Archivo` surname, and `JetBrains Mono` lane/seed stamp (`L4 · 51.84`); injured athletes show a Mondo Clay hatch + RTP lock. Drag onto lanes or press keys `1–8`.
  2. **Mechanical Detent Switchbanks (`mr-detent-bank`):** Recessed Warm Stone channels divided by `1px` hairlines; active slot fills solid Track Asphalt (`GOING | LATE | OUT`).
  3. **`⌘K` Starter's Box:** Opaque Track Asphalt command palette (`3px` Mondo Clay top rule, Starter Volt caret) replacing scattered launcher pills (`> Enter Maya Lin in 1600m`, `> Post Rain Delay to Parents Only`).
  4. **6-Slot Coach Sign-Off Keyway (`mr-signoff-keyway`):** Machined 6-slot interlock bar (`01 SPR`..`06 THR`) that slides solid locking blocks up with coach initials and illuminates `PUBLISH PLAN` when 6/6 lock or Override engages.
  5. **Telemetry Triage Ticker:** Single `36px` top annunciator strip routing `Flagged / Splits / RSVP / Sync` straight into the `380px` Right Vernier Inspector.
- **Screen Highlights:**
  - *Coach Home:* Interactive Practice Facility Map (Track Oval Pace Pods, Throws Ring, Jump Pit, Turf Warmup) with in-place roll-call tap flip + persistent Right Comms Desk.
  - *Meet Planning:* Horizontal `36px` Season Meet Filmstrip reclaims `+420px` from the old calendar box; center stage toggles between Interactive 400m Oval + 6 Field Sectors (with **Spatial Turnaround Conflict Arcs**) and keyboard Fast Matrix.
  - *School Athlete Home:* 2-pane "Locker Bench" with scaled 400m visual workout bar, notched readiness rulers, and docked Next Meet Boarding Pass.

---

### Concept 2: **The Olympic Monograph** *(Swiss Sports Almanac / Broadsheet)*
- **Signature Visual Identity:** Inspired by 1972 Munich Olympic timing sheets (Otl Aicher) and Linear/Stripe hairline rigor. On desktop (`>= 1024px`), **every `rounded-2xl` card box and `rounded-full` pill button dissolves** into luminous open Stadium Chalk structured by `2px/1px` double-rule mastheads, `1px` ink hairlines, asymmetric columns, and right-hand Tufte margin notes (`§ SIGN-OFF GATE`, `§ CONFLICTS`, `§ SAFESPORT`).
- **Bespoke Primitives:**
  1. **Typographic Bracket Actions (`mr-bracket-action`) & Single Ink Stamp (`mr-ink-stamp`):** Secondary actions become crisp monospace `[ + SCHEDULE MEET ]` / `[ CARRY OVER DUAL #2 ]`; strictly **one** primary action per view uses a sharp `2px`-radius solid Mondo Clay rubber stamp.
  2. **Inline Typographic Choice Statements (`mr-inline-choice`):** Cuts visual button noise by 80%: `ATTENDANCE — Going / Late / Can't Make It` · `TRANSPORT — Team Bus / Own Ride` with a `2px` Mondo Clay underline on the active choice.
  3. **Inline Superscript Event Ticks (`mr-event-tick`):** Replaces checkbox tables—each athlete row lists monospace event codes (`100 200 400 800 1600 LJ`); clicking stamps the code full-ink with a Mondo Clay underline and auto-resolved PR/seed superscript underneath (`4:58.2`).
  4. **Double-Rule Masthead (`mr-masthead`):** High-contrast `Archivo`/`Barlow Condensed` title + right-aligned tabular ledger (`42 ACTIVE | 2 FLAGGED | 6/6 SIGNED`).
  5. **Margin-Note Annotation Blocks (`mr-margin-note`):** Calm `§`-prefixed notices in a dedicated `280–320px` right gutter.
- **Screen Highlights:**
  - *Coach Home:* Daily Practice Broadsheet with numbered Attention Ledger (`01–04`), cardless Messaging Ledger, and right-margin Weather/Roll-Call bulletins.
  - *Meet Planning:* `220px` Season Index + Official Meet Manifest with `J/K` keyboard navigation, `Space` inline dossier accordion, right-margin Sign-Off Gate, and zero-drift `⌘P` print morph.
  - *School Athlete Home:* `1240px` Athlete Daily Sheet with `3px` Mondo Clay accent-ruled Today's Workout, inline check-in choices, and right-margin Meet/Bus/Guardian folio.

---

### Concept 3: **Chrono-Deck** *(Braun × Omega Photo-Finish × Teenage Engineering Hardware Console)*
- **Signature Visual Identity:** Precision-milled Stadium Chalk (`#F6F3EC`) anodized deck with recessed `#121413` Track Asphalt OLED telemetry wells, `1px` machined inset grooves, micro-beveled physical key caps (`0 2px 0` matte press edge, zero blur), and `JetBrains Mono` silkscreen bay indices (`BAY 01 · DISPATCH`).
- **Bespoke Primitives:**
  1. **Season Tape Transport Ribbon (`68px` top OLED ruler):** Scrubbable millimeter-tick timeline with Mondo Clay Meet Marker Pins, `4px` RSVP fill bars, and 6-pip Sign-Off LED clusters—retiring the bulky left monthly calendar grid.
  2. **Machined Detent Faders:** Stepped `<input type="range">` keycap sliders with recessed track slots + `#121413` OLED digit readouts for Sleep, RPE, and NCAA CARA hours.
  3. **Industrial Breaker Switches & Guarded Override Latch:** Raised matte rocker keys that depress `1px` with a top-edge status LED (`#1E4D36` signed, `#D8FF2A` armed), plus a decorative SVG safety flip-guard over `Head Coach Override` → `PUBLISH`.
  4. **Backlit Annunciator Tile Bank (`2×2`):** Flight-deck dark indicator tiles in the right Patchbay—quiet charcoal when `0`, illuminated left edge + big tabular count when active.
  5. **Pace-Pod Tachometer Arcs:** Compact `56×56px` recessed dark `240°` dials painted in locked `Z1–Z6` effort zones + Banister `TSB` needle + 7-dot LED streak.
- **Screen Highlights:**
  - *Coach Home:* Recessed `#121413` Today's Practice Strip + inline `ROLL CALL MATRIX` latch toggle + Pace-Pod Tachometer Rack + Right `360px` Annunciator & Intercom Patchbay.
  - *Meet Planning & Meet Day:* Full `1016px` Main Bay with 6-Breaker Sign-Off Panel & Cross-Point Patch Matrix; Meet Day expands into an **Omega/FinishLynx Photo-Finish Console** with keyboard `1–8` lane keys and **60fps Finish Tape Scrub Replay** driving every runner's dot on the 400m oval SVG.
  - *Athlete & Parent:* Pocket-Console deck with recessed dark workout screen, 3 horizontal check-in faders, mechanical RSVP/Bus switchboard, and docked Grandstand Fan Stopwatch for parents.

---

### Concept 4: **Horizon Studio** *(Living Trackside Studio & Contextual Lens Workbench)*
- **Signature Visual Identity:** Open-air architectural drafting studio where subtle `<1.5 KB` **Discipline-Adaptive SVG Watermarks** shift gently as you change event groups—parallel Mondo Clay **lane stripes & 10m hurdle ticks** for Sprints/Hurdles, Infield Pine **elevation contour splines** for Distance/XC, and Track Asphalt **34.92° throwing-sector radials & flight arcs** for Field. Zero modals, zero frosted glass.
- **Bespoke Primitives:**
  1. **Dual-Scale Season & Week Horizon (`76px`):** 7-day `Z1–Z6` practice load silhouette on the left flowing directly into proportional Season Meet nodes wearing `24px` 6-segment Sign-Off Rings on the right.
  2. **Discipline Compass Bar:** Inline segmented compass (`All · Sprints · Hurdles · Distance · Jumps · Vault · Throws`) driving the subtle geometric canvas motif and unit formatting.
  3. **In-Place Expanding Lens Bands:** `52px` ruled scan-lines that unfold smoothly via native `document.startViewTransition()` into recessed Warm Stone / Deep Asphalt workbenches right inside the flow (zero modal popups).
  4. **Hover-Intent Live Dossier Rail (`380px` sticky right column):** `140ms` pointer-dwell debounce (plus `↑/↓` keyboard parity & `P` Pin lock) instantly displays the hovered athlete's Banister sparkline, 7d streak, PRs, FERPA status, and inline SafeSport Parent-CC note composer.
  5. **Stadium-Oval Sign-Off Ring & Continuous Boarding Ribbon:** Miniature `400m` 6-sector SVG sign-off ring for coaches; single horizontal 4-station Boarding Ribbon (`Can't Make It — Arriving Late — Going · Own Ride — Going · Team Bus`) replacing 5 separate RSVP/Bus pill buttons for athletes & parents.

---

### Recommended Hybrid Synthesis: **"The MeetReady Signature Desktop"**

Rather than forcing one metaphor onto every workflow, the panel recommends combining the **single strongest invention** from each concept into one cohesive, unmistakable desktop web architecture:

1. **Foundation Across Practice, Roster, Planning & Athlete/Parent (Concept 2 + Concept 4):**
   - Adopt **The Olympic Monograph's** cardless Stadium Chalk ground, `2px/1px` double-rule mastheads, `1px` ink hairlines, typographic `[ BRACKET ACTIONS ]`, inline choices (`Going / Late / Out`), and zero-drift `⌘P` print morph (eliminates 80% of boxy card & pill clutter in ~1.5 weeks!).
   - Pair it with **Horizon Studio's** top `76px` **Season & Week Horizon** (retiring the bulky left monthly calendar rail), **Hover-Intent Live Dossier Rail** (retiring modal popup whiplash), **Discipline-Adaptive SVG Watermarks**, and single-gesture **Boarding Ribbon** for athletes/parents.
2. **Meet Planning Crown Jewel (Concept 1):**
   - Embed **The Stadium Table's** **Interactive Stadium Staging Canvas** (magnetic race-bib tokens + **Spatial Turnaround Conflict Arcs**) alongside the keyboard-accelerated **Monograph Superscript Event Ledger** + **`⌘K` Starter's Box**.
3. **Meet Day & Live Timing Instrumentation (Concept 3):**
   - Snap Meet Day, Trackside Stopwatch, and Field Sheets into **Chrono-Deck's** always-dark `#121413` hardware console with physical `1–8` keyboard split keys, guarded `Publish/Override` switch, and **60fps FinishLynx Tape-Scrub Replay** on the 400m oval.

---

## Decisions Needed From Founder (Reply in Linear `MEE-34` or Chat)

1. **Immediate Pre-Pilot Patch (7 Surgical P0s, ~2.5 hrs):** Approve shipping the 7 surgical P0 fixes right now (`key={selectedMeet.id}`, `formatOfficialLaneOrHip` arg swap, `Print Bus + ICE` window fix, Field Sheet event-scoped trials, `FamilyMeetHubCard` real error check, `isParentMode` separation, and `--color-ap-volt` WCAG token fix) to reach **Unconditional GO**?
2. **Desktop Web UI Direction (Post-Pilot Week 1):** Which direction should we build first?
   - **Option A:** Pure **Concept 2 (*The Olympic Monograph*)** — fastest visual leap (`~1.5–2 wks`), ultra-clean Swiss broadsheet.
   - **Option B:** Pure **Concept 1 (*The Stadium Table*)** — spatial stadium staging board & magnetic bibs.
   - **Option C:** Pure **Concept 3 (*Chrono-Deck*)** — tactile Braun/Omega hardware instrument everywhere.
   - **Option D:** Pure **Concept 4 (*Horizon Studio*)** — living discipline-adaptive drafting studio & hover dossier.
   - **Option E (Recommended):** **The MeetReady Signature Hybrid** — Monograph cardless broadsheet + Horizon top bar & hover dossier + Stadium Staging Canvas + Chrono-Deck Meet Day console.
