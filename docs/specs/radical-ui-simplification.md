# MeetReady Radical UI Simplification Specification

**Status:** Approved Phase 1 Spec (Ready for Phase 2 Execution)
**Scope:** Cross-role shell, front door (`/`, `/join/:slug`), Coach Workspace, Team Athlete Workspace, Parent Family Hub, and Calendars
**Source Audits:** Live Playwright + DOM audits (`1440×900` desktop & `390×844` mobile) by `ux-coach` and `ux-athlete-parent`
**Rule of Thumb:** Every screen serves **one clear job**, shows **at most one primary (red/accent) CTA**, uses **plain everyday English**, and keeps **<= 4 visible header controls** outside primary navigation tabs.

---

## 1. New User Walkthrough (1 Sentence per Screen)

| Role | Screen | Plain-English Purpose | Single Primary CTA |
| :--- | :--- | :--- | :--- |
| **Front Door** | Landing (`/`) | Choose your role and sign in to MeetReady (or preview the Coach demo). | `Get Started Free →` |
| **Front Door** | Join Step 2 (`/join/:slug`) | Confirm whether you are a Student-Athlete or Parent/Guardian and enter your name to join the team. | `Join <Team>` |
| **Coach** | Coach Home (`#coach`) | See today's practice at a glance and the athletes who need attention today. | `Time Practice` |
| **Coach** | Practice — Timer (`LIVE`) | Pick today's workout group and capture splits or field marks live. | `Start Gun` |
| **Coach** | Practice — Build Workout (`BUILDER`) | Write today's workout once, assign it to a group, and send it to the team. | `Assign Workout` |
| **Coach** | Practice — Training Calendar (`PLAN`) | See, add, or move scheduled practices across the week or month. | `+ Add Workout` |
| **Coach** | Stopwatch (`#coach/stopwatch`) | Run one clean clock and tap athlete cards to record splits trackside. | `Start Gun` |
| **Coach** | Meets — Step 1 (`Roster & Events`) | Pick who is racing which events for the selected meet, then move to heats. | `Next: Heats & Lanes →` |
| **Coach** | Meets — Step 2 (`Heats & Lanes`) | Group runners into heats or lanes (or paste a heat sheet) and advance to review. | `Next: Review & Publish →` |
| **Coach** | Meets — Live Meet Day (`LIVE_MEET_DAY`) | Time the active event and save marks before advancing to the next event. | `Start Gun` |
| **Coach** | Meets — Meet Report (`REPORT`) | Review team results and import official times from Athletic.net. | `Import Official Results` |
| **Coach** | Team — Roster (`ROSTER`) | Find athletes, check status, and add or invite new runners and families. | `+ Add / Import` |
| **Coach** | Team — Readiness (`READINESS`) | Spot who checked in, who is tired or sore, and who needs a lighter day. | `Message Flagged` |
| **Coach** | Team — Health & Injuries (`HEALTH`) | Track active injuries and recovery plans without clutter from empty body areas. | `+ Log Injury` |
| **Coach** | Coach Desk (`DESK`) | Set up your team, import rosters/schedules, and open the Coach Guide. | `Open Setup Wizard` |
| **Coach** | Team Messaging Drawer | Send an announcement, chat message, or workout note to the team or a group. | `Send` |
| **Team Athlete** | Home (`#today`) | Read today's workout, confirm you did it, and answer your next race/bus RSVP. | `I Did Today's Workout` |
| **Team Athlete** | Training (`#workouts`) | View this week's assigned runs and your personal times/PRs. | *(Read-only focus; no competing red CTA)* |
| **Team Athlete** | Meets (`#meets`) | See upcoming meets only and confirm whether you are going and taking the bus. | `Going · Team Bus` (active RSVP) |
| **Team Athlete** | Calendar (`#calendar`) | Check upcoming practices and meets on a clean read-only calendar with a timer shortcut. | `Live Timer` |
| **Parent** | Family Hub — Linked (`#today`) | Confirm your child's meet/bus plan, see their latest marks once, and message the coach. | `Message Coach` |
| **Parent** | Family Hub — Unlinked (`#today`) | Check pending link status while viewing meet dates, times, and directions (no RSVP controls yet). | `Message Coach` |
| **Parent** | Calendar (`#calendar`) | Check meet/practice dates, bus times, and subscribe to the team calendar feed. | `Subscribe to Calendar` |

---

## 2. Measurable Simplification Budgets (BEFORE Baselines → Phase 2 Targets)

All BEFORE counts are **above-the-fold rendered values** from the live Phase 1 Playwright audits (`1440×900` desktop / `390×844` mobile). Phase 2 targets **>= 40–75% reduction** in interactive clutter, **max 1 primary CTA** per screen, **<= 4 header controls** outside primary tabs, **0 duplicate nav/CTAs**, and **0 overlapping timers or popovers**.

### 2.1 Global Header & Sample Banner Chrome

| Surface | BEFORE (Desktop / Mobile) | TARGET (Desktop / Mobile) | Reduction |
| :--- | :--- | :--- | :--- |
| **Coach Header** (outside primary tabs) | `10` total (`WGHS XC`, `◄ Athlete`, 5 tabs, `Chat 4`, Dark, `SA ▾`) + `2` Sample banner CTAs (`Start Free Pilot`, `Exit`) | **`<= 4` controls** outside 4 tabs (`Home \| Practice \| Meets \| Team`): Brand mark, `Chat` icon/badge, Theme toggle, `Account ▾` *(moves `◄ Athlete` & `Desk` inside `Account ▾`)* | **>= 50%** outside-tab chrome |
| **School Athlete Header** (outside primary tabs) | `8` total (`WGHS XC`, 4 tabs, `Chat`, Dark, `Account ▾`) | **`<= 3` controls** outside 4 tabs (`Home \| Training \| Meets \| Calendar`): Brand mark, Theme toggle, `Account ▾` *(fold redundant `Chat` or keep quiet icon)* | **>= 25–40%** outside-tab chrome |
| **Parent Header** (outside primary tabs) | `6` total (`WGHS XC`, 2 tabs, `Chat`, Dark, `Account ▾`) | **`<= 3` controls** outside 2 tabs (`Family Hub \| Calendar`): Brand mark, Theme toggle, `Account ▾` *(removes duplicate `Chat` beside `Message Coach`)* | **>= 50%** outside-tab chrome |
| **Sample Preview Banner** | Red `Start Free Pilot` CTA fighting every screen + mobile `sml=3` (`Connect`, `Exit`, `×` `< 44px`) | Quiet non-primary text pill: `Sample Preview · Start Free` (mobile: `Sample · Exit`, all buttons **`>= 44px`**) | **100%** removal of competing red CTA; **0** small touch targets |

### 2.2 Front Door, Team Athlete & Parent Screens

| Screen | BEFORE Above-the-Fold (`1440×900` / `390×844`) | TARGET Above-the-Fold | Reduction |
| :--- | :--- | :--- | :--- |
| **Landing (`/`)** | `btns=9/7` (`29` tot), `hdr=6/5`, `pills=0/0`, 3 hero buttons | `btns<=4/4`, `hdr<=3/3`, **1 primary CTA** (`Get Started Free →`) + 1 subtle link | **>= 45–55%** buttons |
| **`/join/:slug` Step 2 (Athlete)** | `btns=8/7` (`31` tot), `hdr=62/110px`, `pills=1/1`, **CTA below fold** | `btns<=5/5`, mobile `hdr<=58px`, **Join CTA visible above fold** on `1440×900` | **>= 35–40%** buttons; **-47%** mobile header |
| **`/join/:slug` Step 2 (Parent)** | `btns=10/8` (`11` tot), `hdr=62/110px` | `btns<=5/5`, mobile `hdr<=58px`, **Join CTA visible above fold** | **>= 40–50%** buttons |
| **Team Athlete Home** | **`btns=26/19`**, **`pills=19/4`** (`7` visible + `12` in `<details>`), `cards=5/2` | **`btns<=10/8`**, **`pills<=4/3`**, `cards<=3/2` | **>= 60%** buttons; **>= 78%** pills |
| **Team Athlete Training** | `btns=7/10`, `pills=2/3`, `cards=2/2` | `btns<=5/5`, `pills<=2/2`, `cards=2/2` (plain running copy) | **>= 30–50%** buttons |
| **Team Athlete Meets** | `btns=15/15` (`18/21` tot), 3 meets + 1 practice (count mismatch!), always-open note boxes | `btns<=8/8`, **meets only** (exact count), note box collapsed behind `+ Add note` | **>= 45%** buttons; **~40%** vertical height |
| **Team Athlete Calendar** | **`btns=51/42`** (`94/73` tot), `pills=1/4`, `smallTouch=56` desktop | **`btns<=8/8`**, read-only (no `CTL`/`Form`/`Copy`/`+ Plan`/delete icons!) | **>= 81–84%** buttons |
| **Parent Hub (Linked)** | `btns=13/13`, `pills=3/3`, duplicate race times, auto-open Guide covering mobile RSVPs | `btns<=7/7`, `pills<=2/2`, **1** results card, **0** auto-open popovers | **>= 46%** buttons; **100%** blocker removal |
| **Parent Hub (Unlinked)** | `btns=12/12`, `pills=1/1`, RSVP buttons shown with no linked child | `btns<=5/5`, RSVP & note inputs hidden until child is linked | **>= 58%** buttons |
| **Parent Calendar** | **`btns=24/28`** (`26/29` tot), auto-open Guide, `CTL`/`FORM`/`+ Plan` | **`btns<=6/6`**, read-only meet/practice schedule + `Subscribe` + `Live Timer` | **>= 75–79%** buttons |

### 2.3 Coach Workspace Screens

| Screen | BEFORE Above-the-Fold (`1440×900` / `390×844`) | TARGET Above-the-Fold | Reduction |
| :--- | :--- | :--- | :--- |
| **Coach Home** | **`btns=69/17`** (`115/24` tot), 15 athlete chips, 3 red CTAs, duplicate `Time Practice` + `Team Messaging` | **`btns<=18/10`**, **1 red CTA** (`Time Practice`), calm `Needs Attention` list (5 rows) | **>= 74%** desktop / **>= 41%** mobile |
| **Practice — Today's Practice (`LIVE`)** | `btns=24/22` (`38/36` tot), 2 stacked tab bars, 2 red CTAs | **`btns<=10/8`**, **1 red CTA** (`Start Gun`), `Save Splits` quiet until `>=1` split | **>= 58–64%** buttons |
| **Practice — Build Workout (`BUILDER`)** | **`btns=43/29`** (`47/40` tot), 7 stacked pill rows, duplicate venue bar | **`btns<=16/12`**, **1 red CTA** (`Assign Workout`), 1 merged date/time/venue row | **>= 59–63%** buttons |
| **Practice — Training Calendar (`PLAN`)** | **`btns=43/39`** (`81/60` tot), duplicate `+ New Workout`/`+ Schedule` & `Calendar Feed`/`Feed`, cycling stats | **`btns<=14/10`**, **1 red CTA** (`+ Add Workout`), 1 `Feed`, no `CTL`/`TSS`/`W`/`GAP` in Essentials | **>= 67–74%** buttons |
| **Stopwatch (`#coach/stopwatch`)** | **`btns=42/32`** (`121/117` tot), **2 duplicate timers on mobile**, preset mismatch (`4×1000m` vs `8×400m`), **0 runners visible on mobile** | **`btns<=14/10`**, **1 clock**, **0 duplicate bars**, **>= 4 runner tap cards above fold** on `390×844` | **>= 67–69%** buttons; **100%** dup-timer fix |
| **Meets — Step 1 (`Roster & Events`)** | **`btns=45/18`** (`133/125` tot), 4 toolbars, 3 red CTAs, **0 athletes visible on mobile** | **`btns<=18/10`**, **1 red CTA** (`Next: Heats & Lanes →`), **>= 3 athlete rows above fold** on mobile | **>= 44–60%** buttons |
| **Meets — Step 2 (`Heats & Lanes`)** | `btns=35`, red `Hide Canonical Sheet Importer` | **`btns<=16`**, importer collapsed & secondary (`Import heat sheet`), **1 red CTA** | **>= 54%** buttons |
| **Meets — Live Meet Day** | `btns=33`, duplicate `Sat, Dec 26`, 2 red CTAs, `WGH` truncation | **`btns<=18`**, **1 red CTA** (`Start Gun`), `WGHS`, flight filter inside left rail | **>= 45%** buttons |
| **Meets — Meet Report** | `btns=19`, `Sync Official FAT` jargon | **`btns<=11`**, renamed `Import Official Results (Athletic.net)` | **>= 42%** buttons |
| **Team — Roster** | **`btns=43/27`** (`93/100` tot), 5 stacked rows, dup right rail, 3 conflicting alert counts (`5`/`4`/`6`) | **`btns<=14/10`**, **1 red CTA** (`+ Add / Import`), `More ▾` menu, reconciled counts | **>= 63–67%** buttons |
| **Team — Readiness** | `btns=25`, repeated `1d streak`, `1/0 (100%)`, jargon headers | **`btns<=12`**, plain English headers, `1/1 done`, no noisy `1d streak` on `Good to go` | **>= 52%** buttons |
| **Team — Health & Injuries** | **`btns=53/20`**, **clipped mobile CTA**, 9 empty `0 case` body cards | **`btns<=12/10`**, **full-width/wrapped mobile CTA**, active regions only + filter toggle | **>= 50–77%** buttons |
| **Coach Desk** | `btns=37/18`, truncated mobile title, dup `Personal Settings` | **`btns<=16/10`**, title `Coach Desk`, Appearance/Metrics collapsed | **>= 44–57%** buttons |
| **Team Messaging Drawer** | `14` visible controls inside drawer, red `Enable Device Push` | **`<= 8` controls** visible, Push as quiet link, per-message `⋯` menu, **1 red CTA** (`Send`) | **>= 43%** controls |
| **Mobile Account Sheet** | `33` overlay buttons, 3 redundant help rows | **`<= 14` rows**, 1 unified `Help & Guides` link | **>= 58%** rows |

---

## 3. Exact File-by-File Cut Plan (4 Strictly Disjoint Phase 2 Buckets)

Every file below belongs to **exactly one** Phase 2 worker. No two buckets overlap.

### Bucket 1: `shell-simplifier`
**Owned Paths:**
- `src/components/CockpitHeader.tsx` (1,387 lines)
- `src/components/MobileDock.tsx` (231 lines)
- `src/components/CockpitStageBanners.tsx` (402 lines)
- `src/components/CockpitFooter.tsx` (67 lines)
- `src/components/StravaAuthGate.tsx` (1,275 lines; ceiling `1,450`)
- `src/components/auth/**` (`AuthLandingStepOne.tsx`, `AuthOnboardingStepTwo.tsx`, `AuthOnboardingWizardChrome.tsx`, etc.)
- `src/components/ui/PageGuideTrigger.tsx` (28 lines)
- `src/components/ui/BoardingRibbon.tsx` (195 lines)
- **Companion file (flagged from audit):** `src/components/ui/OnboardingTooltipTour.tsx` (153 lines) — *must stop auto-opening the blocking `Workspace Guide` popover on first load!*

**Exact Cuts:**
1. **`CockpitHeader.tsx`:**
   - Unify Coach nav label `Training` → **`Practice`** to match `MobileDock.tsx`.
   - Move `◄ Athlete` workspace switcher (`toggle-coach-workspace` — see §4 test note!) OR keep compact icon-only while moving `Desk` into the `Account ▾` dropdown so desktop header has **`<= 4` controls outside primary tabs** (`Home | Practice | Meets | Team`). Keep `data-testid` compatibility noted in §4.
   - Hide redundant `Chat` header pill in `isParentMode` (Parent Hub already has `Message Coach` as its primary CTA) and optionally simplify in `isSchoolAthleteMode`.
   - Mobile Account Sheet: collapse 3 help rows (`Page Guide`, `Coach Reference Guide`, `Replay Quick Tour`) into **1** `Help & Guides` row.
   - Keep `header-today-date` / `workspace-surface-badge` subtle or verify test updates in §4.
2. **`MobileDock.tsx`:**
   - Fix `MobileSamplePreviewStrip` button heights from `h-7` (`28px`) to **`min-h-[44px]`** (kills `sml=3` on every mobile screen!). Keep copy to `Sample` + quiet `Exit` (remove competing solid red `Connect` button on demo preview).
   - Ensure Coach dock labels match desktop (`Home`, `Practice`, `Meets`, `Team`).
3. **`CockpitStageBanners.tsx`:**
   - Demote `SAMPLE_DEMO` primary CTA (`ap-btn-primary` `Start Free Pilot` / `Connect Strava`) to a quiet secondary outline button (`ap-btn-secondary`) so it stops stealing visual authority from every screen's single primary CTA.
   - Tighten copy to one concise line; ensure all mobile buttons meet `>= 44px`.
4. **`CockpitFooter.tsx`:** Keep lean; ensure no redundant links or small mobile hitboxes.
5. **`StravaAuthGate.tsx` & `src/components/auth/AuthLandingStepOne.tsx`:**
   - Landing header: keep compact (`Schools & ADs`, theme toggle, `Sign in`; drop `Individual Athletes` / `Docs` crowding or tuck to footer).
   - Hero CTAs: **1** primary Starter Volt button (`Get Started Free →`) + **1** subtle text link (`Preview Coach Demo`). Remove `Explore Analytics` from hero.
   - Replace dev copy (`Active season preview: Track & Field`) and technical acronyms (`DMR leg staging`, `Hy-Tek interop`, `FAT finals review`, `NFHS 4-event caps`, `bone-impact guard`, `finish-chute queue`) with plain everyday English across hero and 4 season cards.
6. **`src/components/auth/AuthOnboardingStepTwo.tsx` & `AuthOnboardingWizardChrome.tsx`:**
   - Compress mobile wizard header to single-row **`<= 58px`** (drop `Guide` link & duplicate team pill).
   - Keep all COPPA/FERPA/SafeSport/NDPA logic **100% intact**, but rewrite visible copy in plain English (`Parent Copy Protected` instead of `Safe-Sport Minor Protection`; plain privacy line instead of `FERPA Family Privacy` acronym wall).
   - Collapse `Import Athletic.net / TFRRS Times` behind a compact toggle so the **`Join <Team>` submit CTA fits above the fold** at `1440×900`.
   - Restyle `Switch account` from monospace to quiet inline text link.
7. **`src/components/ui/OnboardingTooltipTour.tsx`:**
   - **CRITICAL FIX:** Disable automatic timer-driven opening on first login/load (`openReason === 'auto'`). Open strictly on explicit user action (`mr:open-page-guide` event / `forceOpenToken` replay trigger). Eliminates the `01 / 03 · Workspace Guide` popover that covers all 4 RSVP buttons on mobile Parent Hub and floats over Parent Calendar.
8. **`src/components/ui/BoardingRibbon.tsx`:**
   - On mobile (`< 640px`), render 4-button RSVP/transport options as a uniform **`grid-cols-2`** (never a giant full-width bottom `Not Going` button spanning 2 columns — remove `col-span-2 sm:col-span-1` on the odd last item or balance grid to 2×2 / 3-col).
9. **`src/components/ui/PageGuideTrigger.tsx`:** Keep compact/quiet so it never duplicates `?` help icons on read-only calendars.

---

### Bucket 2: `coach-home-team`
**Owned Paths:**
- `src/components/CoachWorkspaceView.tsx` (1,299 lines)
- `src/components/coach/CoachPracticeHome.tsx` (1,022 lines)
- `src/components/coach/CoachDailyOpsPanel.tsx` (1,518 lines)
- `src/components/coach/DesktopLiveDossierRail.tsx` (330 lines)
- `src/components/coach/CoachTeamHubView.tsx` (1,744 lines)
- `src/components/TeamManagementPanel.tsx` (1,338 lines; **ceiling `1,400` — max +62 net lines, prefer net cuts!**)
- `src/components/coach/CoachDeskDrawer.tsx` (769 lines)
- `src/components/coach/TeamMessagingDrawer.tsx` (798 lines; **ceiling `850` — max +52 net lines!**)
- `src/components/coach/CommsHubSecondaryTabs.tsx` (751 lines)
- `src/components/coach/CoachTeamEventsBar.tsx` (688 lines)
- `src/components/coach/messaging/**`
- `src/components/team/**`
- **Companion file (flagged from audit):** `src/components/coach/AthleticTrainerInjuryHub.tsx` (1,382 lines) — *fixes clipped mobile CTA & hides 9 zero-count body cards!*

**Exact Cuts:**
1. **`CoachPracticeHome.tsx` + `DesktopLiveDossierRail.tsx`:**
   - Keep **1** primary red CTA: **`Time Practice`**.
   - Remove the 4 giant shortcut pills (`Today's Practice` = duplicate of `Time Practice`, `Meet Day Hub` = `Meets` tab, `Roster & Pods` = `Team` tab). Keep only quiet secondary `Take Roll Call` beside `Build / Edit`.
   - Replace the 15-pill desktop `Squad Dossier` grid with the calm **`Needs Attention` list** (top 5 flagged rows + `View full squad (80) →`).
   - Do NOT auto-render the `Selected Athlete` right rail on desktop until a coach clicks an athlete row (kills competing red `Inspect Athlete →`, `Pin (P)`, `Parent-CC Note`).
   - Remove duplicate `Team Messaging` card on desktop if header `Chat` is visible — OR keep a sleek 1-line unread preview with quiet `Open Chat` link (note §4 test `coach-home-messaging`).
   - Plain English: `SafeSport Parent CC` → `Parent copied`, `FERPA Photo Release` → `Photo permission`.
2. **`CoachTeamHubView.tsx`:**
   - **Roster tab:** Collapse `Print ICE Binder`, `Export Roster CSV`, `Compliance & Audit Log`, `Graduate Class of 2026`, `Manage Seasons & History →`, and `+ Staff (5)` into a single **`More ▾`** menu (move `+ Staff` under Settings & Staff). Keep **1** red `+ Add / Import` button. Hide redundant `Clipboard` button (lives in `Practice`). Collapse right `Roster Dossier` until a row is clicked.
   - Reconcile and label the 3 alert badges consistently (`Needs Attention`, `Injuries`, `Check-in Flags`) so numbers don't contradict each other without context.
   - Translate `ACWR 1.44` → `Heavy workload`; unify `Prime Readiness` / `On Track` → **`Good to go`**.
   - **Readiness tab:** Remove noisy `1d streak` orange badge on `Good to go` rows; fix `1/0 (100%)` → `1/1 done`; replace `7D COMPLIANCE` / `HIGH STRAIN / STRESS` / `SAFETY SWAPS` → **`Weekly check-ins` / `Tired / sore` / `Modified today`**.
3. **`AthleticTrainerInjuryHub.tsx`:**
   - **CRITICAL MOBILE FIX:** Fix clipped `+ Log Injury / RTP Case` button on `390×844` (allow flex-wrap or full-width row button so it reads cleanly with `>= 44px` height).
   - Rename `RTP` → **`Recovery plan`**, `SafeSport Watch` → **`Needs check-in`**, remove 3-badge eyebrow cluster and stray `×` button.
   - Hide the 9 zero-count body-region cards by default — show **only active regions** plus a compact **`Filter by body area`** toggle so the Active Recovery Board sits above the fold!
4. **`CoachDeskDrawer.tsx`:**
   - Shorten mobile title `Coach Desk & Team Setup` → **`Coach Desk`** (fixes truncation `Coach Desk & Te...`).
   - Collapse the 5 theme swatch cards, `School Accent Color`, and `Physiology & Pro Metrics` inside a closed-by-default **`Appearance & Metrics`** disclosure so Setup / Import / Guide lead immediately.
   - Remove duplicate `Personal Settings` button (currently rendered twice on desktop).
5. **`TeamMessagingDrawer.tsx` & `coach/messaging/**`:**
   - Demote `Enable Device Push` from red primary CTA to a quiet dismissible banner/link so **`Send`** owns primary emphasis.
   - Tuck per-message `Receipts`, `Copy Remind`, and `Flag` actions into a **`⋯`** tap/hover menu per message.
   - Keep `Chat | Announcements | Notes` clean and preserve all SafeSport Parent-CC controls!
6. **`CoachWorkspaceView.tsx`:**
   - Unify tab labels (`Today's Practice` / `Calendar` / `Build Workout` → **`Timer | Calendar | Build`** or crisp single-row tabs matching `CoachPracticeLivePanel`). Keep all `CoachWorkspaceViewProps` unchanged.
   - Ensure `TeamManagementPanel.tsx` edits reduce or stay comfortably below `1,400` lines.

---

### Bucket 3: `coach-practice-meets`
**Owned Paths:**
- `src/components/coach/CoachPracticeLivePanel.tsx` (1,133 lines)
- `src/components/CoachClipboardWorkoutBuilder.tsx` (2,497 lines; **CRITICAL ceiling `2,500` — strictly NET NEGATIVE lines!**)
- `src/components/coach/CoachTrainingPlanView.tsx` (268 lines)
- `src/components/coach/CoachMeetsAndPlanView.tsx` (1,629 lines)
- `src/components/coach/CoachMeetDayConsole.tsx` (938 lines)
- `src/components/coach/CoachMeetLogisticsPanel.tsx` (1,755 lines)
- `src/components/coach/CoachMeetOnlyCalendarRail.tsx` (673 lines)
- `src/components/coach/MeetDayFieldInstruments.tsx` (269 lines)
- `src/components/coach/MeetDayTrackInstrument.tsx` (1,188 lines)
- `src/components/coach/ExternalHeatSheetImportPanel.tsx` (532 lines)
- `src/components/coach/planner/**` (`MeetPlannerStepOneRoster.tsx`, `MeetPlannerStepTwoHeats.tsx`, `MeetPlannerStepThreePublish.tsx`)
- `src/components/TracksideStopwatchView.tsx` (1,128 lines; **ceiling `1,150` — prefer net cuts / edits in `stopwatch/**`!**)
- `src/components/stopwatch/**`
- **Companion file (flagged from audit):** `src/components/coach/CoachMeetReportView.tsx` (559 lines) — *renames `Sync Official FAT` jargon!*

**Exact Cuts:**
1. **`TracksideStopwatchView.tsx` & `stopwatch/**`:**
   - **CRITICAL BUG FIX (Mismatch):** Sync the Stopwatch active workout preset header (`8 × 400m · VO2max`) with the selected Practice workout (`4 × 1000m CV + 4 × 200m Strides`) so they never contradict each other! Replace `VO2max` jargon with plain English (or `Hard repeats`).
   - **CRITICAL MOBILE FIX (Duplicate Timers):** Suppress the hero clock / `Start Gun` / `Undo` card block when the sticky bottom timing bar is rendered on mobile (`< 768px`) — or keep **ONE** clock at top with compact `Start Gun` + `Undo` and remove the duplicate sticky bar! Target **>= 4 athlete tap cards visible above the fold** at `390×844`.
   - Collapse `Delegate`, `WORKOUT | RACE`, `Lane & Weather`, `Filters & Heat`, `Cards | Matrix`, `Tools`, `REPS -/+`, and 8 distance pills (`30m`–`1600m`) behind a single compact **`Setup ▾`** drawer (defaulting to the active workout's distance/reps).
2. **`CoachPracticeLivePanel.tsx`:**
   - Eliminate stacked double tab bars (`Timer | Calendar | Build` stacked on `Track Timer | Field Marks | Multi-Pod Waves`) by making `Track | Field | Waves` a compact inline pill inside the card header.
   - Collapse `Workout` + `Pod` + `Search` on mobile into a single `Change workout / group` summary pill.
   - Demote `Save Practice Splits` to quiet disabled/outline styling until `>= 1` split exists so **`Start Gun`** is the sole red CTA.
   - Tuck `Keys 1–8 / Space: ON` and `Full Stopwatch ↗` into a quiet hint / `⋮` menu.
3. **`CoachClipboardWorkoutBuilder.tsx` (MUST reduce line count — currently 2,497 / 2,500!):**
   - Replace the 10 event-group pills + 4 venue pills with **2 compact `<select>` dropdowns** (`Whole Team ▾`, `School Track ▾`) — eliminates 12 pills, 2 rows, and cuts lines cleanly!
   - Delete the duplicate `Schedule, Time & Venue` summary bar (merge Date, Time, and Venue into **ONE** row).
   - Move `Gym / Lift`, `+ Multisport`, `Export / More`, `Quick Presets`, and `Paste Text` into a single **`More / Presets ▾`** menu.
   - Replace `DAILY ROSTER RECONCILIATION · 100% active roster covered` → **`Covers all 80 athletes`**.
4. **`CoachTrainingPlanView.tsx`:**
   - Deduplicate **`+ New Workout` / `+ Schedule`** and **`Calendar Feed` / `Feed`** (keep **1** red `+ Add Workout` and **1** quiet `Feed` control).
   - Collapse 9 `EVENT GROUP` pills into 1 dropdown (`All Groups ▾`).
   - Hide `CTL`, `Form`, `TSS`, `W`, `GAP`, `Threshold`, `Copy`, `Coach`/`AI Coach` unless `Pro Metrics` is enabled in Coach Desk.
5. **`CoachMeetsAndPlanView.tsx` & `coach/planner/**`:**
   - Demote `+ Add Meet` to quiet outline secondary (inside `Calendar & Schedule` or `+ New`), leaving **`Next: Heats & Lanes →`** as the sole red CTA on Step 1. Turn `Draft Auto-Saved` pill into plain muted text (`Saved`).
   - Remove the persistent `Track & Field | Cross Country` toggle from Step 1 toolbar (inherit from meet creation / program discipline).
   - **Step 2 (`MeetPlannerStepTwoHeats.tsx` & `ExternalHeatSheetImportPanel.tsx`):** Stop styling `Hide Canonical Sheet Importer` as a primary red button! Collapse importer by default behind quiet secondary **`Import heat sheet`**, and rewrite jargon (`Hy-Tek, Athletic.net, and FinishLynx remain the canonical meet execution source` → `Optional: paste a heat sheet from your timing app`).
   - **Mobile Step 1:** Collapse 3-step vertical accordion into a 1-line progress bar (`Step 1 of 3 · Roster & Events`), move `Open Meet Day` into a quiet header link, so **>= 3 athlete rows appear above the fold** at `390×844`!
6. **`CoachMeetDayConsole.tsx` & `MeetDayTrackInstrument.tsx`:**
   - Deduplicate `Sat, Dec 26` date string; fix oval truncation `WGH · 400M` → **`WGHS · 400M`**.
   - Move `LJ Flight 1 / PV Flight 1` tabs into the left `Order of Events` rail filter.
   - Demote `Next Event →` to secondary outline so **`Start Gun`** is the single red CTA.
7. **`CoachMeetReportView.tsx`:**
   - Rename `Sync Official FAT (Athletic.net)` → **`Import Official Results (Athletic.net)`**. Keep honest `Hand-Timed` provenance labels whenever a mark is hand-timed.

---

### Bucket 4: `athlete-parent-cal`
**Owned Paths:**
- `src/components/athlete/SchoolAthleteWorkspace.tsx` (852 lines)
- `src/components/athlete/ParentFamilyWorkspace.tsx` (558 lines)
- `src/components/athlete/StudentAthleteProfileCard.tsx` (325 lines)
- `src/components/today/FamilyMeetHubCard.tsx` (895 lines)
- `src/components/today/AthleteTeamStatusAndNotesCard.tsx` (898 lines)
- `src/components/today/PracticeAttendanceCheckInCard.tsx` (319 lines)
- `src/components/AthleteSessionCheckInCard.tsx` (919 lines)
- `src/components/CalendarView.tsx` (2,455 lines; **ceiling `2,500` — max +45 net lines; put new role-gated helpers in `calendar/`!**)
- `src/components/calendar/**` (`CalendarMobileAgenda.tsx`, `TeamCalendarSubscribeButton.tsx`, etc.)

**Exact Cuts:**
1. **`SchoolAthleteWorkspace.tsx`:**
   - Home (`#today`): Remove duplicate `"Week & Splits"` and `"All Meets"` text links inside cards (primary nav tabs already live in header/dock). Remove `"Team Season History (3)"` `<details>` from Home (move into Profile or Training — kills 12 DOM pills!).
   - Replace `"D-2 · ..."` military prefix → **`"Sat Meet in 2 days"`**.
   - Rewrite jargon in Home & Training (`4 x 6m Threshold Tempo + 2m Float` → **`4 × 6 min Tempo`**; remove `CV pace`, `Daniels I-pace`, `VO2max`, `zero tibial impact`, `90–95 rpm`, `Z2/Z3 marathon effort` on high school running/XC views).
   - Remove duplicate `Full Calendar` button on Training tab.
2. **`AthleteSessionCheckInCard.tsx`:**
   - Collapse **14 visible controls** down to **1 primary CTA (`I Did Today's Workout`)** + 1 collapsed disclosure **`Log sleep or pain`**. Move `Share MD / PT Clearance` inside `Log sleep or pain` or Athlete Profile.
3. **`PracticeAttendanceCheckInCard.tsx`:**
   - Replace `"Checked In · 18m"` distance readout → **`"Checked in ✓"`**.
4. **`AthleteTeamStatusAndNotesCard.tsx`:**
   - Replace `"SafeSport Guardian-CC Active"` pill with subtle muted lock/shield caption **`"Parent copied"`** (keeps mandatory Parent CC safeguarding rule intact!).
5. **`ParentFamilyWorkspace.tsx`:**
   - Unify `"Fan Stopwatch"` vs `"Practice Timer"` → **`Live Timer`** across Parent Hub & Calendar.
   - Demote `Link Another Child` from top hero pill into a quiet `+ Add child` inside the child switcher (or Account menu).
   - Replace `"FAT · Official"` jargon → **`"Official"`** (keep honest **`"Hand-Timed"`** when hand-timed!).
   - Ensure **`Message Coach`** is the single primary CTA.
6. **`FamilyMeetHubCard.tsx`:**
   - **Fix Meets count mismatch:** Exclude regular `Practice` events from the `upcoming meets` list & count header (practices live in Calendar/Home).
   - **Eliminate duplicate race times:** Hide `Latest Timed Splits & Marks` when `ParentFamilyWorkspace` renders `Season & Personal Bests` (show results **once**!).
   - **Hide RSVP & note box when unlinked** (`isParentRole && !hasLinkedChild`): show meet date/time/location/directions + pending-link status only.
   - **Collapse `Bus / ride-home note` input** behind `+ Add note` (or after an RSVP tap) — saves ~40% vertical height per meet!
   - Demote `AthleticLIVE Timing` from loud red primary pill to quiet secondary outline link so active green `Going · Team Bus` stays the clear visual anchor.
7. **`CalendarView.tsx` & `calendar/CalendarMobileAgenda.tsx`:**
   - **CRITICAL:** Add a clean **read-only simple mode** when viewing as `isSchoolAthleteMode` OR `isParentMode` (extract helper into `src/components/calendar/` to stay well under `2,500` lines in `CalendarView.tsx`!):
     - **Hide ALL** of: `Page Guide`, `?` button, `Search sessions...`, `All Sports` dropdown, `Actions`, `View`, `+ Schedule`, week-row `Copy` / `Copy Week`, `Coach` / `AI Coach`, `Time` / `Load` / `CTL` / `FORM` / `TSB`, `+ Plan` empty-day buttons, and **delete/trash icons on coach-posted workouts**!
     - **Parent Calendar** keeps **<= 6 buttons above fold**: `< Today >`, `Subscribe to Calendar` (`Feed`), `Live Timer`, and clickable meet/practice event pills (time, bus departure, location).
     - **Team Athlete Calendar** keeps **<= 8 buttons above fold**: `< Today >`, `Live Timer`, optional `Feed`, and clickable workout/meet cards.

---

## 4. Non-Negotiable Invariants, Ceilings & Test Hook Map

### 4.1 Brand, Design System & Performance Invariants
- **Brand casing (`npm run check:brand`):** Always **`MeetReady`** in UI copy, docs, comments, and filenames. Keep lowercase `thresh_*` DB/cookie/`localStorage` keys intact.
- **Canonical Tokens (`DESIGN.md`):** Mondo Clay (`#B83A24`), Stadium Chalk (`#F6F3EC`), Track Asphalt (`#121413`), Infield Pine (`#1E4D36`), Starter Volt (`#D8FF2A`, `<= 5%` viewport).
- **WCAG 2.1 AA & Touch Targets:** `>= 4.5:1` contrast (`>= 4.6:1` accent tokens), `>= 44px` mobile touch targets (`>= 48px` on standalone Strava OAuth), `font-mono tabular-nums` on clocks/splits/telemetry, `0` Impeccable anti-patterns, `0` horizontal overflow (`scrollWidth <= innerWidth + 1`).
- **Button Shape Consistency (`e2e/designSystemConsistency.spec.ts`):** Keep workspace action `<button>` elements **oval/pill (`rounded-full`)** (excluding header nav tabs, underline sub-tabs, Leaflet controls, calendar grid cells, and full-width rows/accordions) and **zero `text-decoration: underline`** on workspace `<button>` elements!
- **Bundle Budgets (`npm run check:bundle`):** Entry chunk `<= 220 KB` gzip, critical initial JS+CSS `<= 290 KB` gzip, PWA precache `<= 1,800 KB` raw; keep eager boot modules decoupled from lazy heavy modules.
- **Monolith Line Ceilings (`tests/monolithCeilingGuard.test.ts`):**
  - `src/components/CoachClipboardWorkoutBuilder.tsx`: **2,497 / 2,500** (**3 lines headroom — net cuts mandatory!**)
  - `src/components/CalendarView.tsx`: **2,455 / 2,500** (put new logic in `src/components/calendar/`)
  - `src/components/TeamManagementPanel.tsx`: **1,338 / 1,400** (62 lines headroom)
  - `src/components/TracksideStopwatchView.tsx`: **1,128 / 1,150** (22 lines headroom — edit inside `src/components/stopwatch/`)
  - `src/components/coach/TeamMessagingDrawer.tsx`: **798 / 850** (52 lines headroom)
  - `src/components/StravaAuthGate.tsx`: **1,275 / 1,450**
  - `src/App.tsx`: **1,849 / 2,100**

### 4.2 Security, Privacy & Data Provenance Invariants (DO NOT WEAKEN)
- **COPPA `< 13` hard block** & conservative `${birthYear}-12` minor verification.
- **Immutable minor DOB locks** once verified.
- **U18 SafeSport weight shielding** (never expose weight fields for minors).
- **Mandatory Parent/Guardian CC** (`403` on un-CC'd minor comments; copy may say `"Parent copied"`, enforcement stays identical!).
- **FERPA `photoReleaseOptOut`** album warnings & zero-PII parent link queuing (copy may say `"Photo permission"`, enforcement stays identical!).
- **Clean-Room Strava firewall** (`server/cleanRoomFirewall.ts` strips 100% of Strava-sourced activities before Gemini/peer views).
- **Honest `Hand-Timed` provenance** on all manual/hand-timed splits (official FAT times may display `"Official"` instead of `"FAT · Official"`, but hand-timed marks MUST still clearly display `"Hand-Timed"`).

### 4.3 Critical Preserved `data-testid` Hooks vs. Tests Needing Assertion Updates

| Hook / Selector | Used By | Phase 2 Guidance |
| :--- | :--- | :--- |
| `coach-subtab-clipboard`, `coach-subtab-workouts`, `coach-subtab-team_plan`, `coach-subtab-roster` | 15+ E2E specs & 3 Vitest suites | **PRESERVE** exact `data-testid`s (label change `Training` → `Practice` is fine; keep IDs!). |
| `coach-subtab-desk`, `mobile-sheet-coach-desk` | `phase2CoachHomeAndDedicatedWorkouts.test.ts`, `coachOnboardingAndGuide.spec.ts`, `coach01AndCoach02Flows.spec.ts`, `xcFirstProgramAndHandoff.spec.ts`, `sprint3cAnd3bParityAndSupport.spec.ts`, `sprint8AllTrackFieldAndCoachEssentials.spec.ts`, `socraticFieldUseAndMeetInterop.spec.ts`, `trackWorkoutWave3B.spec.ts`, `athleticNetAndTfrrsSync.spec.ts` | **Update assertions if `Desk` moves into `Account ▾` menu** (OR keep `coach-subtab-desk` reachable with 1 click inside the menu and update those specs in Phase 2 verification). |
| `header-today-date`, `workspace-surface-badge` | `tests/uxPolishTrackAnd80Roster.test.ts`, `e2e/homepageMockA.spec.ts` | Preserve inside header (muted/quiet) or update those 2 tests if removed from header. |
| `toggle-coach-workspace`, `mobile-sheet-toggle-coach-workspace` | 8 E2E specs (`sprint8`, `sprint9`, `ux03`, `nativeMobileReadiness`, `coreScreens`, etc.) | **Keep `toggle-coach-workspace` absent** for School Athlete/Parent (`athleteAndParentSimplification.spec.ts`); if moved inside `Account ▾` for desktop Coach, update those E2E click helpers! |
| `open-team-messages-btn`, `header-account-menu-trigger` | `sprint9`, `nativeMobileReadiness`, 14+ E2E specs | **PRESERVE** `header-account-menu-trigger`; keep `open-team-messages-btn` for Coach/Athlete (hide or quiet only when `isParentMode`). |
| `coach-quick-ops-strip`, `coach-home-alerts`, `coach-home-messaging`, `quick-ops-roll-call-btn` | `e2e/phase2CoachHomeAndFamilyRsvp.spec.ts`, `e2e/designSystemConsistency.spec.ts` | **PRESERVE** container testids (trimmed inside to remove dup pills & full card bloat). |
| `school-home-today-workout`, `school-training-splits-card`, `school-home-logistics-card`, `student-athlete-profile-card`, `school-home-guardian-card` | `tests/athleteAndParentSimplification.test.ts`, `e2e/athleteAndParentSimplification.spec.ts` | **PRESERVE** exact testids & `hideUpcomingRsvp={true}` contract. |
| `parent-family-workspace`, `parent-workspace-message-coach-btn`, `parent-workspace-fan-stopwatch-link`, `parent-sb-pb-card`, `parent-unlinked-athlete-notice`, `parent-family-announcements`, `parent-link-another-child-btn` | `tests/athleteAndParentSimplification.test.ts`, `e2e/athleteAndParentSimplification.spec.ts` | **PRESERVE** testids (copy/emphasis/visibility adjustments must keep unlinked notice + `Message Coach` + `Live Timer` + `Season & Personal Bests` intact). |
| `step2-join-role-athlete`, `step2-join-role-parent`, `step2-parent-student-name`, `step2-add-sibling-btn`, `step2-confirm-join-btn` | `tests/athleteAndParentSimplification.test.ts`, `e2e/athleteAndParentSimplification.spec.ts` | **PRESERVE** exact testids & role toggle behavior. |
| `stopwatch-filters-toggle`, `stopwatch-filters-drawer`, `clipboard-toggle-shorthand`, `clipboard-toggle-pods`, `clipboard-assign-workout-btn`, `coach-event-more-options-btn`, `meet-live-timing-toggle` | `tests/coachRadicalSimplification.test.ts` | **PRESERVE** exact testids & ordering (`clipboard-assign-workout-btn` BEFORE `clipboard-toggle-pods`); **update** `coachRadicalSimplification.test.ts` only if copy/label assertions change (e.g., `New Workout` or `Hide Canonical Sheet Importer`). |
| `meet-planner-step1`, `meet-planner-step2`, `meet-planner-step3`, `step1-next-heats-btn`, `step2-next-publish-btn`, `meet-publish-plan-btn`, `toggle-external-heat-import-btn`, `meet-calendar-drawer-toggle` | `e2e/meetPlannerSimplification.spec.ts`, `e2e/phase2CoachHomeAndFamilyRsvp.spec.ts` | **PRESERVE** exact testids; note `toggle-external-heat-import-btn` must stay visible (collapsed by default as secondary outline!). |
| `boarding-ribbon`, `school-home-bus-yes`, `school-home-bus-no`, `school-home-rsvp-late`, `school-home-rsvp-out`, `family-rsvp-*` | `BoardingRibbon` unit/E2E specs | **PRESERVE** exact testids when changing mobile grid from odd full-width span to balanced `2×2`. |

---

## 5. Explicit Flag: `src/App.tsx`, `src/contexts/*` & Out-of-Bucket Fixtures

1. **`src/App.tsx` (1,849 lines): NO required edits for Phase 2.** All 4 ownership buckets (`CockpitHeaderProps`, `MobileDockProps`, `CockpitStageBannersProps`, `CoachWorkspaceViewProps`, `StravaAuthGateProps`, and `OnboardingTooltipTourProps`) stay **100% backwards-compatible** with existing props passed from `src/App.tsx` and `src/components/WorkspaceRouter.tsx`.
   - *Optional tiny polish for coordinator/Phase 3:* `src/App.tsx:1728` has an underlined `Dismiss` button inside `billingNotice` (`stripe-billing-return-banner`), which conflicts with the no-underline button convention.
2. **`src/contexts/*` (`SessionAuthContext.tsx`, `TeamCoachContext.tsx`, `TelemetryWorkspaceContext.tsx`): NO edits needed.**
3. **3 companion files added cleanly to existing buckets above** (discovered during the live audits — zero overlap):
   - `src/components/ui/OnboardingTooltipTour.tsx` → **Bucket 1 (`shell-simplifier`)**
   - `src/components/coach/AthleticTrainerInjuryHub.tsx` → **Bucket 2 (`coach-home-team`)**
   - `src/components/coach/CoachMeetReportView.tsx` → **Bucket 3 (`coach-practice-meets`)**
4. **Demo data fixture inconsistency (optional coordinator follow-up):** Default `WGHS XC` sample data mixes Track `800m`/`4×400m` heats & `Westmont Track Stadium` with Cross Country branding (seen on Team Athlete Home/Meets). Outside the 4 component buckets; flag for a quick sample-fixture cleanup pass if desired.

---

## 6. Acceptance Criteria (CI-Parity Verification Gate for Phase 2)

- [ ] `npm run lint` passes with 0 errors.
- [ ] `npm run check:brand` passes (`MeetReady` casing preserved everywhere).
- [ ] `npm test` passes (including `monolithCeilingGuard.test.ts`, `athleteAndParentSimplification.test.ts`, `coachRadicalSimplification.test.ts`).
- [ ] `npm run build && npm run check:bundle` passes all gzip/precache budgets (`api/index.js` reverted unless `server/` changed).
- [ ] `SERVE_BUILT_DIST=1 CI=true npx playwright test` passes (including `designSystemConsistency.spec.ts` oval buttons + zero underlines + zero horizontal overflow, plus updated assertions for relocated `Desk` / `Athlete` header links if moved).
- [ ] Post-simplification live Playwright audit confirms:
  - Every target reduction in §2 met (`>= 40–75%` fewer above-the-fold buttons, `<= 1` primary CTA, `<= 4` header controls outside tabs).
  - Zero duplicate Stopwatch timers on mobile `390×844` and matching workout title/preset.
  - Zero clipped CTAs on mobile Team Health (`+ Log Injury`).
  - Zero auto-opening `Workspace Guide` popovers covering mobile Parent RSVP controls.
  - Read-only simple calendars for both `isSchoolAthleteMode` and `isParentMode` (`<= 8` / `<= 6` buttons above fold).
