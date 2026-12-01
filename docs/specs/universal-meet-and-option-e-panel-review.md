# MeetReady 6-Expert Panel Review: Option E Desktop Audit, FAT Timer & Away-Team Reality Check, and Universal Meet Companion Blueprint

**Status:** Review Ready | **Audited Commit:** `9f3d07a` (`HEAD` — post-`MEE-34` 7 surgical P0 fixes + `MEE-35` Option E MeetReady Signature Desktop) | **Panel Composition:** Live Timing / FAT Company Owner · Opposing ("Away") Team Coach, Athlete & Parent · Principal Design Systems & WCAG Director · Host HS Coach & Meet Ops Auditor · Universal Meet Platform & Viral Growth Strategist · Security, FERPA/COPPA/SafeSport & Perf Auditor

---

## Executive Summary & Overall Verdict

### 1. Go/No-Go Verdict on `9f3d07a` (Invite-Only Free Coach Pilot)

> **PANEL VERDICT: NO-GO on `9f3d07a` as-is → Flips to UNCONDITIONAL GO after a focused ~1-day P0 Remediation Sprint (10 surgical code fixes across `MEE-35` Option E regressions + FAT/Fan timing safety).**

All 7 surgical P0 fixes from `6ab25e3` (`MEE-34`) **passed** verification (`CoachMeetsAndPlanView` cross-meet `key`, `formatOfficialLaneOrHip` arg swap, `Print Bus + ICE` window/HTML escaping, event-scoped Field Sheet trials, `FamilyMeetHubCard` error handling & `isParentMode`, and standard `text-ap-volt`/`clay`/`cobalt` WCAG token remapping).

However, auditing `9f3d07a` (`MEE-35` Option E Signature Desktop) alongside two brand-new voices (**Live Timing / FAT Company Owner** and **Opposing Away Team Coach/Athletes/Parents**) uncovered **10 concrete P0 blockers**:

| Panelist | Role | Verdict (`9f3d07a`) | Top P0 Blockers Surfaced |
| :--- | :--- | :---: | :--- |
| **Panelist 1** | **Live Timing / FAT Company Owner** | **CONDITIONAL GO** | `lynx.evt` swaps Bib & Lane (`Lane 412 / Bib #3`), drops relays & distance events; `.hy3` / Hy-Tek `;` CSV fail real MM 8.0 specs + `.hy3` import discards entries; `CoachMeetDayConsole` badges hand times as `"Official Race"` / `"Watchless FAT Timing"`; stadium Wi-Fi PIN lockout on *valid* PINs |
| **Panelist 2** | **Opposing ("Away") Team Coach, Athlete & Parent** | **NO-GO (for public/away visitors)** / **CONDITIONAL GO (host-only)** | `FanMeetStopwatchPage` pre-gun tap logs `:00.1` ghost split & locks sprints + no Wake Lock/clock recovery; zero `/meet/:slug` route (visitors see host-only `/team/:slug`); `Follow Team` enrolls away parents onto host school's roster |
| **Panelist 3** | **Option E Desktop UI & WCAG Director** | **CONDITIONAL GO** | `MeetDayTrackInstrument` `Space` hijacks focused buttons; `⌘K` palette focuses `X` close button instead of search input (+ missing ARIA); unlayered `.mr-sticky-rail` slides Dossier Rail `~44px` under `CockpitHeader`; `PARENT_FOLLOWER` Calendar still shows `Activity Log` / `Time on Track` |
| **Panelist 4** | **Host HS Coach & Option E Ops Auditor** | **NO-GO** | `DesktopLiveDossierRail` `[ Parent-CC Note ]` opens **`ALL_TEAM`** instead of `DIRECT_TRANSPARENT` (SafeSport/FERPA whole-team broadcast footgun); live `Space`/`1–8` shortcuts lack `e.repeat`, modal & Replay guards; Replay Scrub freezes finished runners past finish line; `StadiumStagingCanvas` has fake `Auto-Seed Lanes`, hover-steal mis-scratch, & assistant-coach RBAC bypass |
| **Panelist 5** | **Universal Meet Platform & Growth Strategist** | **STRATEGIC BLUEPRINT** | **~75% of the Universal Meet Companion already exists in code**, but `parseExternalHeatSheetForRoster` (`meetDayOpsEngine.ts:1463-1963`) parses entire 25-school meets and throws away 24 schools! Flipping public entry from `/team/:slug` to `/meet/:slug` expands organic reach **10x–30x** per invitational |
| **Panelist 6** | **Security, FERPA/COPPA/SafeSport & Perf Auditor** | **CONDITIONAL GO** | **0 XSS/PII leaks** in `6ab25e3`/`9f3d07a`, budgets PASS (**but only `7.2 KB` gzip critical / `53 KB` precache margin left** after `+186` lines in `src/index.css`); block `#coach` hash access for non-staff; defines 6 non-negotiable FERPA/COPPA/SafeSport guardrails for `/meet/:slug` |

### 2. Strategic Answer: Making MeetReady Universally Helpful to *Anyone* at a Meet

**YES — and it is MeetReady's highest-leverage product wedge and viral growth engine.**

At a typical 25-school Saturday invitational (~2,800 coaches, athletes, parents, and officials in the stadium):
- Today's team-siloed `/team/:slug` serves **1 school (~105 people, 3.7% of the stadium)** and bounces spectators *off* MeetReady to AthleticLIVE.
- A zero-login, team-agnostic **Universal Meet Companion (`/meet/:meetSlug`)** serves **100% of the stadium (26.7x reach)** — even when the host school doesn't use MeetReady — by filling the **4 exact gaps that FinishLynx, Hy-Tek Meet Manager, and AthleticLIVE cannot or will not solve**:
  1. **Zero-Hardware Lap Splits & Relay Legs** alongside `Official FAT by [Timing Co]` (95% of HS meets have no $15K RFID lap mats).
  2. **Automated Rolling-Schedule & Delay / Call-Time Ticker** (stops 100 coaches/parents from interrupting the timing tent).
  3. **Zero-Login Volunteer Field-Official Pads (`/field-pass/:code`)** outputting valid **FieldLynx `.lff` / Hy-Tek MM8** results (eliminates soggy paper clipboards and 45-min press-box bottlenecks).
  4. **Zero-Login "Follow Any Athlete / School" Watchlist + 1-Tap Pre-Loaded Heat Stopwatch + `1080×1350` PNG Split Cards** (instant bus-ride-home virality across all 25 schools with zero ads and strict FERPA/COPPA isolation).

---

## Part 1: Prioritized Audit of `HEAD 9f3d07a` (`MEE-34` + `MEE-35`)

### 1.1 P0 Blockers — Fix Before Sending Coach Invite #1 (~1 Day Focused Sprint)

#### A. New `MEE-35` Option E Regressions (5 P0s)
1. **SafeSport/FERPA Whole-Team Broadcast Footgun on `[ Parent-CC Note ]`** *(Panelists 4 & 6)*
   - **Citations:** `src/components/coach/CoachPracticeHome.tsx:566`, `src/components/coach/DesktopLiveDossierRail.tsx:13, 262-271`, `src/components/coach/CoachTeamHubView.tsx:506-514`.
   - **Bug:** Clicking `[ Parent-CC Note ]` while inspecting a minor's injury/RTP dossier calls `onOpenTeamMessages('ALL_TEAM')` (whole squad broadcast, no athlete pre-selected).
   - **Fix:** Pass `(athleteMembershipId)` → `onOpenTeamMessages('DIRECT_TRANSPARENT', targetMembershipId)` in both `CoachPracticeHome` and `CoachTeamHubView`, pre-selecting the athlete inside `TeamMessagingDrawer`.
2. **Meet Day `Space` / `1–8` Keyboard Corruption, Button Hijack & Replay Freeze** *(Panelists 3 & 4)*
   - **Citations:** `src/components/coach/MeetDayTrackInstrument.tsx:153-158, 181-206, 458-472`.
   - **Bug:** `keydown` ignores `e.repeat`, hijacks `Space` on focused buttons (`Reset`, `Undo`, `Replay`, shortcut toggle), fires while modal dialogs (`CoachDelegateTimingModal`, `TeamMessagingDrawer`, `⌘K`) are open, records real splits while paused in Replay Scrub, leaks `replayMs` onto the next heat when paused, and passes `splitsRecorded: splits.length` so **finished runners remain frozen past the finish line during Replay Scrub**.
   - **Fix:** Add `if (e.repeat) return;`, bail when `document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')` is present, bail on `Space` when `target?.closest('button, a, [role="button"], [role="slider"], [role="tab"]')`, block `1–8` when `replayMs !== null`, unconditionally reset `replayMs`/`isReplaying` on `item.id` change, and pass `splitsRecorded: replayMs !== null ? splits.filter(s => s * 1000 <= replayMs).length : splits.length`. Also replace `"FinishLynx"` trademark copy (`:565, 626`) with `"MeetReady Split Tape"`.
3. **`StadiumStagingCanvas` Fake `Auto-Seed Lanes`, Hover-Steal Mis-Scratch & Assistant-Coach RBAC Bypass** *(Panelists 4 & 6)*
   - **Citations:** `src/components/coach/StadiumStagingCanvas.tsx:181, 229-232, 264-276, 463, 472-474, 587-595`; `src/components/coach/CoachMeetsAndPlanView.tsx:1218-1242`.
   - **Bug:** `S · Auto-Seed Lanes` only flips a local text label (`BIB 101` → `SEED #1`) with zero sorting or persistence; `onMouseEnter` changes the active athlete while moving toward `[ Scratch ]` (immediate unconfirmed Postgres scratch!); and `allowedEventGroups` (`effectiveMeetGroups`) is not enforced.
   - **Fix:** Wire `Auto-Seed` to real `seedTrackHeats`/`seedFieldFlights` (gated on `HOST_DUAL_MEET`) or remove the fake toggle; select on `onClick` (plus keyboard `onFocus` highlight without overriding pinned scratch target); add 2-tap confirmation or Undo toast on `[ Scratch ]`; pass `key={selectedMeet.id}` and enforce `allowedEventGroups`.
4. **`CoachStarterCommandPalette` (`⌘K`) Focuses `X` Close Button & Lacks ARIA Combobox/Listbox** *(Panelist 3)*
   - **Citations:** `src/components/coach/CoachStarterCommandPalette.tsx:51-67, 153-219`.
   - **Bug:** `dialog.showModal()` focuses `command-palette-close-btn` instead of the search input (typing fails, `Enter` closes the palette); missing `role="combobox"`, `aria-activedescendant`, `role="listbox"`, `role="option"`, and focus restoration.
   - **Fix:** Call `inputRef.current?.focus()` immediately after `dialog.showModal()`, capture/restore `document.activeElement` on close, and wire full ARIA combobox/listbox semantics.
5. **Sticky `DesktopLiveDossierRail` Slides Under `CockpitHeader` + `PARENT_FOLLOWER` Calendar Sub-Bar Leak** *(Panelists 3 & 6)*
   - **Citations:** `src/index.css:1210-1215`, `src/components/coach/DesktopLiveDossierRail.tsx:99, 115`, `src/components/coach/CoachPracticeHome.tsx:555`, `src/components/coach/CoachTeamHubView.tsx:503`, `src/components/WorkspaceRouter.tsx:178-230, 477`.
   - **Bug:** Unlayered `.mr-sticky-rail { top: 1rem; }` overrides `top-20`, clipping `§ LIVE DOSSIER` ~44px under the sticky header; `<aside>` is double-nested; `PARENT_FOLLOWER` sees the `Calendar | Activity Log | Time on Track` sub-bar and can navigate directly to `#coach`.
   - **Fix:** Set `.mr-sticky-rail { top: 4.5rem; max-height: calc(100dvh - 5.5rem); overflow-y: auto; }`, change outer wrappers to `<div>`, hide Calendar sub-bar for `isParentMode`, and clamp `#coach` hash transitions when `!isStaffRole && !isSampleDemoMode`.

#### B. Live Timing, FAT Integrity & Fan Stopwatch Safety (5 P0s)
6. **FinishLynx `lynx.evt` Parser Swaps Bib & Lane, Drops Relays & Mis-Files Distance Events** *(Panelist 1)*
   - **Citations:** `src/physiology/meetDayOpsEngine.ts:1194-1238, 1538-1608`, `src/components/coach/ExternalHeatSheetImportPanel.tsx:145`.
   - **Bug:** Real `lynx.evt` lines are `,CompID(Bib),Lane,LastName,FirstName,Affiliation`, but MeetReady reads `cols[1]` as Lane and `cols[2]` as Bib (assigning `Lane 412 / Bib #3`), drops 100% of relay squad lines (`School 'A'`), and falls back unrecognized events (`55m/H`, `1500m`, `3000m`, `Steeple`, `5000m`, `SMR`, `4x1600m`, `WT`) to `'100m'`.
   - **Fix:** Swap `cols[1]` (`bibNumber`) and `cols[2]` (`laneOrHip`), add relay squad parsing and full NFHS/NCAA event recognition (never fall back silently to `'100m'`).
7. **Hy-Tek `.hy3` & Semi-Colon CSV Non-Compliance with Meet Manager 8.0 + Dropped `.hy3` Entries** *(Panelist 1)*
   - **Citations:** `src/physiology/meetDayOpsEngine.ts:683-704, 851-1013`, `src/utils/athleticNetAndTfrrsEngine.ts:2083-2385`, `src/components/AthleticNetTfrrsSyncModal.tsx:655-750, 1105`.
   - **Bug:** `.hy3` export emits File Code `02` (Results) instead of `01` (Entries), invalid `unitChar: 'S'` (MM8 requires `F`/`H`/`C`/`M`/`E`), shifted `D1`/`E1`/`F3` columns, and drops relay alternates 5–8; `AthleticNetTfrrsSyncModal` previews `hy3EntriesCount` then discards `parsedHy3.entries` on apply.
   - **Fix:** Gate `.hy3` export behind an explicit `Beta / Experimental` flag (or hide until verified in an actual Hy-Tek MM 8.0 install), ship clean Athletic.net / DirectAthletics CSVs as default for pilot, and either wire `parsedHy3.entries` into packet save or stop promising entry import until MM 8.0 fixtures pass.
8. **Coach Console Hand-Timed Splits Masquerade as `"Official Race"` / `"Watchless FAT Timing"` + Archive Drop** *(Panelist 1)*
   - **Citations:** `src/components/coach/CoachMeetDayConsole.tsx:378, 460-521`, `src/utils/officialRaceSynthesizer.ts:585, 605`, `server/athleticSyncService.ts:659`, `server/teamTimingDelegationService.ts:906-920, 1110-1112`.
   - **Bug:** Console saves never set `timingMethod: 'HAND'` (displaying `"Official Race"` and `"Watchless FAT Timing"`), round hand times to `0.01s` instead of NFHS Rule 3-9-4 slower-tenth rounding (`h` suffix), stamp `HAND_CONVERTED` without applying `+0.24s` on ≤400m events, and `athleticSyncService.ts:659` pushes un-reconciled `activity` (empty splits) into `pendingArchives` instead of `reconciled`.
   - **Fix:** Explicitly stamp `timingMethod: 'HAND'`, `handTimedTotalSecs`, and `"Coach Hand-Timed (Unofficial)"` display copy; apply NFHS slower-tenth rounding; archive `reconciled` at `athleticSyncService.ts:659`; normalize `meetName`/`eventLabel` matching in `doesActivityMatchDelegatedRace`.
9. **Stadium Wi-Fi NAT PIN Rate-Limit Locks Out Valid Volunteers** *(Panelist 1)*
   - **Citations:** `server/routers/team/timingRouter.ts:56-74, 112-126`.
   - **Bug:** `timing_pin_try:${clientIp}:${passCode}` increments **before** verifying PIN validity—8 valid volunteers on shared school Wi-Fi lock out the 9th volunteer (`429`) for 10 minutes.
   - **Fix:** Only consume the `timing_pin_try` rate-limit counter on **invalid** PIN attempts (keep a generous CGNAT-safe outer read limit on valid requests).
10. **Fan Stopwatch Pre-Gun `:00.1` Ghost Split & Missing Wake Lock / Clock Recovery** *(Panelists 1 & 2)*
    - **Citations:** `src/components/fan/FanMeetStopwatchPage.tsx:153-175, 224-261`.
    - **Bug:** Tapping a runner or chute before the gun logs a `:00.1` split and locks 100m/200m/400m runners as finished; screen auto-lock or Safari reload erases live race splits.
    - **Fix:** Match `CoachMeetDayConsole.tsx:365-371` (pre-gun tap starts gun cleanly at `0ms`), lift `navigator.wakeLock` + `localStorage` live-clock recovery into `FanMeetStopwatchPage`, and raise runner cap from 8 to 24.

---

### 1.2 High-Priority P1 Findings (Fix in Pilot Weeks 1–2)

- **Option E Polish & WCAG (`9f3d07a`):**
  - Replace `!text-ap-clay dark:!text-ap-volt` in pinned dossier chips (`CoachPracticeHome.tsx:329`, `CoachTeamHubView.tsx:250`) with `ap-text-brand` (current `!` utilities bypass the `MEE-34` token remap: `4.49:1` Light / `2.86:1` Oregon Pine Dark).
  - Fix `SeasonHorizonBar.tsx:79-87, 159, 190` selected dark-node SVG contrast (`#1E4D36` on `#121413` = `1.91:1` → use `#86EFAC` / `var(--ap-school-accent-dark)`), `StadiumStagingCanvas.tsx:399, 482, 498` dark-mode arc/badge contrast (`1.91:1`/`2.97:1`), WCAG 2.1.4 `'s'` global shortcut, and `MobileDock` Light/Dark active contrast (`1.06:1` / `1.19:1`).
  - Fix `CoachStarterCommandPalette.tsx:81, 90` pre-slicing (`meets.slice(0, 8)`, `athletes.slice(0, 14)`) before filtering, reset `openRollCallSignal` after consumption (`CoachPracticeHome.tsx:126-130`), and fix `StadiumStagingCanvas.tsx:73, 105-151` turnaround conflict false alarms (`100m → 200m`, `1600m → 3200m`) using an explicit `NFHS_MEET_ORDER` map.
  - Fix `BoardingRibbon.tsx:130-186` parent-pickup undo trap + mobile 2-col stray borders/orphan 5th cell, and check `submitRsvp()` boolean return in `SchoolAthleteWorkspace.tsx:528-535`.
  - Split desktop `@media (min-width: 1024px)` Option E styles out of eager `src/index.css` (`220 KB` raw) to reclaim critical initial (`282.80 / 290 KB` gzip) and precache (`1,746.87 / 1,800 KB` raw) headroom before adding Universal Meet routes.
- **Trackside Field & Public Hub Ops:**
  - Make `poleSpec`/`approachSteps`/`implementSpec` per-athlete (not flight-wide) in `TracksideFieldEventsSheet.tsx:435-438`, add 5-Alive + Check-Out timer, lift 16-athlete flight cap, and generate crisp black-on-white clipboard print HTML instead of raw `window.print()` on the dark sheet.
  - Render `meet.description` + clickable Google Maps links on `PublicTeamHubPage.tsx:798-813`, explicitly label host bus time (`${shortName} Team Bus`), un-hide `Fan Stopwatch` on mobile homepage (`AuthLandingStepOne.tsx:299`), and remove `busDepartureTime` from unauthenticated public payloads (`server/athleticSyncService.ts:784, 812`) for minor physical safety.

---

## Part 2: Universal Meet Companion Blueprint (`/meet/:meetSlug`)

> **Core Thesis:** Flip MeetReady's public viral surface from **`/team/:slug` (1 host school = ~3.7% of the stadium)** to **`/meet/:meetSlug` (all 25+ schools = 100% of the stadium — 26.7x reach)**, partnering with live timing companies rather than fighting them.

### 2.1 What Makes Every Persona at the Meet Open MeetReady Voluntarily (Zero Login, Any School)

| Persona | Today's Acute Meet-Day Pain | Universal MeetReady Value in `< 15 Seconds` |
| :--- | :--- | :--- |
| **Live Timing / FAT Company** | 100 people interrupting the press box asking *"What heat are we on?"*; coaches asking for lap/relay splits without $15K RFID mats; soggy paper volunteer field clipboards arriving 45 min late | Co-branded **`Official FAT by [Timing Co] ↗`** hub seeded from 1 `lynx.evt` file; zero-click **`*.lif` folder-watcher** auto-broadcasts rolling schedule & `+Xm` delay; **Zero-Login Volunteer Field Pads (`/field-pass/:code`)** exporting valid **FieldLynx `.lff` / Hy-Tek MM8** results |
| **Opposing ("Away") Coach** | Scrambling with PDF heat sheets, manual stopwatch typing, no easy way to hand an assistant a pre-loaded split pad, hunting for bus drop-off / scratch meeting / weather delays | Filter `/meet/:slug` by **their own school** → **1-Tap `Time This Heat →`** pre-loaded with their runners' real lanes/hips → 1-tap `1080×1350` PNG Split Card for team chat + Visiting Bus/Parking/Scratch briefing card |
| **Visiting & Home Athletes** | Buried in giant PDFs; no idea when 1st call happens during a 25-min rolling delay; never get 400m/800m lap splits or relay-leg times | Search name → personal **"My Events"** card with Heat/Lane/Hip/Flight + **delay-adjusted Call-Time Countdown** + Instagram-ready `1080×1350` Split Card |
| **Visiting & Home Parents / Fans** | Waiting 6 hours for 2 minutes of racing; squinting at PDFs; losing lap splits in iPhone Clock; stuck in parking lot during lightning holds | Tap **★ Follow** on 1–3 athletes (`localStorage` watchlist, zero login, zero host-roster pollution) → chronological **My Runner Itinerary** + pre-loaded **Bleacher Stopwatch** + live **30:00 NFHS Lightning All-Clear Timer** + PNG Split Card to text grandparents |

### 2.2 Phased Rollout Plan (Leveraging ~75% Existing Code)

#### Phase 1 — 1-Week Viral MVP (Zero Host Adoption Required!)
1. **Universal Heat-Sheet Parser (`parseUniversalMeetProgram`):** Refactor `parseExternalHeatSheetForRoster` (`src/physiology/meetDayOpsEngine.ts:1463-1963`) to preserve **all attending schools, divisions, heats, lanes/hips, flights, bibs, and call/start times** (keeping `parseExternalHeatSheetForRoster` as a thin single-team wrapper).
2. **30-Second "Paste Any Heat Sheet → Live Meet Companion" (`/meet/:slug`):** Any host coach, visiting coach, or parent pastes Friday night's Hy-Tek / `lynx.evt` / AthleticLIVE heat sheet → instantly spins up a clean, mobile-first, zero-login `/meet/:slug` Companion (with dynamic OG preview in `server/routers/ogPreviewRouter.ts` + printable `#121413`-on-`#FFFFFF` Stadium Gate QR Poster via `qrCodeSvg.ts`).
3. **Zero-Login "★ Follow Any Runner / School" Watchlist + Delay-Adjusted Countdowns:** Pure `localStorage` watchlist + school filter pills + `applyDelayToMeetTimeString` rolling delay adjustment.
4. **1-Tap `Time This Heat →` + `1080×1350` PNG Split Cards:** Every heat card launches `FanMeetStopwatchPage` pre-populated with real lane/hip names and school codes (filterable to *"My School Only"* or *"Full Heat"*) and wired directly into MeetReady's existing `renderShareCardPngBlob` (`src/utils/shareWorkoutEngine.ts:193-420`) with explicit `Unofficial · Hand-Timed` badging.

#### Phase 2 — Multi-Team Meet Hub & Live Stadium Operations (Weeks 2–4)
5. **1-Tap Host/Clerk "Now on Track / Calls / Rolling Delay" Stepper + WBGT / Lightning Ticker:** Pairs MeetReady's existing `trackEnvironmentPhysics.ts` (Hadley thermal + wind drag) and `QUICK_ALERT_PRESETS` (*Lightning Shelter — 30:00 NFHS All-Clear Countdown*) with optional auto-expiring (midnight local) meet-day Web Push alerts — zero host-roster enrollment.
6. **Structured Visiting-Team Logistics Card:** Add public host meet-director fields (`visitingBusDropOff`, `spectatorParking`, `gateFee`, `coachesMeeting`, `tentMapNotes`, clickable Google Maps links) in `CoachMeetLogisticsPanel.tsx` when `meetHostingMode === 'HOME'`.
7. **Crowd/Coach Verified Lap Splits & Relay Legs Under Official FAT:** Clearly badged `Coach-Timed Splits (Unofficial)` displayed directly beneath Official FAT finishes.

#### Phase 3 — Live Timing Company Partner Ecosystem (Months 2–4)
8. **FinishLynx `.lif` Auto-Ingestion + Local `MeetReady Lynx Bridge`:** Ingest standard `.lif` photo-finish files (triggering non-destructive FAT reconciliation) + optional lightweight folder-watcher script on the timing laptop (`POST /api/meets/:slug/timer-pulse`) that automatically updates *"Now on Track"* and computed rolling delay (`+18m`) with **zero press-box clicks**.
9. **Zero-Login Delegated Field-Official Pads (`/field-pass/:code`) + FieldLynx `.lff` Export:** Extend `timingRouter.ts` & `TracksideFieldEventsSheet` so parent/official volunteers at every pit/ring/apron score all schools offline and export valid `.lff` / Hy-Tek MM8 results straight back to the timing tent.
10. **Live Dual (`5-3-1`) & Invitational Team Scoreboard + Clinch Tracker:** Turns the final 45 minutes (3200m + 4×400m) into a shared stadium scoreboard experience.

### 2.3 Zero-Friction Viral Loop (Zero Ads, Zero Login Walls)
- **Visiting Coach Loop ($K > 1.0$ potential):** Scans gate QR → filters to their school (`Oak Grove HS`) → taps `Time This Heat →` → shares `1080×1350` PNG Split Card → sees one calm post-share inline card: *"Save Oak Grove's splits to a free season roster? `$0` Founding Season Pilot — roster pre-seeded from today's heat sheet."*
- **Visiting Parent Loop:** Texts `1080×1350` Split Card to family/team chat → peers ask how they got it → post-meet footer offers a 1-tap *"Share Free Coach Pilot with Oak Grove Staff →"* warm referral link to `/demo` & `/for-athletic-directors`.

---

## Part 3: Non-Negotiable Security & Youth Safeguarding Architecture for `/meet/:slug` (Panelist 6)

Opening `/meet/:slug` to non-affiliated away teams and spectators in a K-12 minor environment requires **6 strict server-enforced guardrails**:

1. **Strict Public Directory Allowlist (`projectPublicMeetCompanionPayload`) — Never Project Raw Team Docs:**
   - **Allowlist ONLY:** Meet title/date/venue/public maps pin, rolling delay, schedule, allowlisted live-timing HTTPS URL, event/division/heat/flight/lane/hip/bib, `schoolShortName`, seed mark, official result/wind/place, and SafeSport-minimized athlete name (full name only if sourced from public official meet feed, `ADULT_18_PLUS`, or `parentConsentStatus === 'ACKNOWLEDGED'`; otherwise `First L.`, plus per-athlete **FERPA Directory Opt-Out** → `School · Bib #104`).
   - **Hard Denylist (Zero Tolerance):** DOB/age, email, phone, address, guardian/ICE contacts, RSVPs, **bus departure/return times or manifests** (physical safety!), injury/RTP status, `privateClinicalNotes`, pain/RPE/sleep/HRV/weight/BMI, `joinCode`, and internal `membershipId`/`userSid`.
2. **COPPA (`<13`) Zero-Account & Zero-Tracker Default:** Viewing `/meet/:slug` and using the bleacher stopwatch require **no login** and set **zero** tracking cookies/pixels; any account creation or alert signup enforces `validateCoppaAgeInput()` (`<13` hard `400` block).
3. **FERPA `photoReleaseOptOut` Across Host & Visiting Minors:** Zero fan photo uploads and zero minor avatars on `/meet/:slug`; curated photo albums default to `TEAM_AND_FAMILIES_ONLY` and require explicit Meet Director media-clearance attestation (plus hard block on host `photoReleaseOptOut`) before any `PUBLIC_HUB` link renders.
4. **Zero Anonymous or Cross-Team Adult-to-Minor Messaging (SafeSport MAAPP):** No comments, chat, kudos, or free-text shoutouts on `/meet/:slug`; only one-way authenticated Meet Director logistics broadcasts (plain-text escaped, audit-logged).
5. **Strava Clean-Room Firewall (`server/cleanRoomFirewall.ts`):** Only official meet feeds and coach-recorded Trackside Stopwatch marks may ever appear on `/meet/:slug` — zero Strava activities, segments, polylines, or biometrics.
6. **CGNAT-Safe Anti-Scraping & Cryptographic Timing Provenance:**
   - `X-Robots-Tag: noindex, nofollow` by default on K-12 `/meet/:slug`; no public enumeration index; edge-cached public reads (`s-maxage=15, stale-while-revalidate=30`) + `180 req/min/IP` origin limit so cellular bleacher CGNAT never triggers false 429s.
   - Authenticated/HMAC-signed meet ingestion only (`<= 512 KB`, `<= 2,500` entries, SSRF allowlist); fan split sharing defaults to **100% client-local** (`localStorage` + client PNG) so anonymous users cannot write to Postgres or vandalize opposing athletes.
   - Explicit `timingProvenance` enum everywhere: `OFFICIAL_FAT` (immutable) vs. `COACH_HAND_TIMED` (`0.1s`, unofficial) vs. `FAN_UNOFFICIAL` (never persisted to leaderboards/PRs/exports).

---

## Recommended Next Action Sequence

1. **Sprint A — Pilot Unconditional-GO Patch (~1 day):** Fix all **10 P0 blockers** from Part 1.1 (`MEE-35` SafeSport `[ Parent-CC Note ]` channel, Meet Day keyboard/Replay Scrub fixes, `StadiumStagingCanvas` RBAC/hover/Auto-Seed, `⌘K` focus/ARIA, sticky Dossier offset + Parent Calendar guard, `lynx.evt` Bib/Lane swap, `.hy3` Beta gate, strict Hand-Timed vs. FAT labeling + archive fix, Wi-Fi PIN rate-limit fix, and `FanMeetStopwatchPage` pre-gun + Wake Lock).
2. **Day-0 Live Production Gate:** Run `npm run check:prod` against `https://meetready.app` + 3-minute live U18 & Airplane Mode smoke test → send Invite #1 to Founding Pilot Coaches!
3. **Sprint B — Universal Meet Companion Phase 1 MVP (~1 week):** Ship `/meet/:meetSlug` + `parseUniversalMeetProgram()` (30-second heat-sheet paste) + zero-login `★ Follow Any Runner/School` watchlist + 1-tap `Time This Heat →` + `1080×1350` PNG Split Cards under the 6 FERPA/COPPA/SafeSport guardrails above.
