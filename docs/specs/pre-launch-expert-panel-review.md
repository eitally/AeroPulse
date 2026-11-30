# MeetReady Pre-Launch Expert Panel Review

**Date:** 2026-11-30 · **Baseline Commit:** `8d9b87b` (`MEE-32`) · **Status:** Pre-Launch Gate Audit  
**Panel:** (1) Head HS Track & XC Coach · (2) Student-Athlete / Parent / Endurance UX Critic · (3) Principal Design Systems & WCAG 2.1 AA Director · (4) Sports SaaS GTM & School Procurement Advisor · (5) Staff Security, Safeguarding & Reliability Engineer

---

## Executive Verdict: **NO-GO for Public / District Launch (Fix P0 Blockers First)**

MeetReady has a rare, genuine competitive moat for High School Track, Field & Cross Country: watchless `0.01s` multi-lane/chute timing, delegated zero-PII manager passes, 3-layer FAT/hand/watch reconciliation, flat `$250/yr` unlimited-athlete pricing, and code-enforced COPPA / FERPA / SafeSport MAAPP guardrails.

However, our 5-expert adversarial audit uncovered **25 launch-blocking (P0) defects** across security/privacy, data loss/corruption, real-team (non-demo) athlete/parent flows, offline PWA crashes, WCAG 2.1 AA contrast & header overflow, and Hy-Tek/Athletic.net/ICS interoperability. **Demo mode (`?demo=1`) masked several real-team P0 bugs.**

> **Bottom Line:** Clearing the 4 P0 remediation waves below (~3–5 focused engineering sessions) converts MeetReady from a fragile prototype into a rock-solid **Free Founding Season Coach Pilot** and sets up a clean **Paid / District PO** launch.

---

## Competitive Benchmark Snapshot (2025–2026 Market)

| Competitor | Current Pricing (2025–2026) | Where They Win Today | Where MeetReady Wins |
| :--- | :--- | :--- | :--- |
| **Athletic.net / AthleticAPP** | `$0` core coach; `$195/season/sport` Team Site Supporter (late 2026); `$7.97–$9.99/mo` Athletic+ | Official meet registration monopoly, rankings, AthleticLIVE, broad adoption | Daily practice ops, offline `0.01s` multi-lane stopwatch, pace pods, field sheet, AT injury triage, SafeSport MAAPP comms |
| **Final Surge** | `$19/mo` (1–5 athletes); `$39/mo` (`$390/yr`) up to 100 athletes; free athletes | Clean drag-and-drop endurance calendar, watch sync (Garmin/COROS/Apple/Polar/Wahoo) | Watchless HS workflow, Jumps/Throws/Vault, Meet Day ops, delegated timing passes, `$250/yr` flat unlimited school PO |
| **TeamSnap** | `$0` (<15, ads); `$10.83/mo` annual (<=40); `$13.75/mo` annual (unlimited) | Fast 15-second parent/athlete onboarding, reliable native iOS/Android push & RSVPs, volunteer sign-ups | Zero ads/pixels (FERPA), Track/Field/XC native workflows, splits & meet reports, SafeSport Guardian CC |
| **Intervals.icu** | `$0` core (all charts); `$4/mo` optional supporter | Zero-BS empirical physiology, 1Hz durability, custom charts, open API | Coach/school team ops, watchless track timing, readiness-morphed daily prescriptions |
| **TrainingPeaks** | `$134.99/yr` athlete Premium + `$21.99–$54.99/mo` coach + per-athlete fees | Corporate polish, native device push, plan marketplace | Price (`$0` individual / `$250/yr` whole school), Scholastic T&F/XC native tools |

---

## Prioritized Findings & Remediation Options (Grouped by Category)

### Category 1: Security, Medical Privacy, RBAC & Offline Reliability

#### P0 — Launch Blockers
1. **Live Cross-Athlete Medical / Injury Data Leak (`POST /api/teams/:teamId/injuries`)**
   - *Evidence:* `server/teamInjuryService.ts:174-190, 290-296`, `server/routers/teamInjuryRouter.ts:80-86`. `stripClinicalNotesForRole` strips clinical notes but **does not filter `doc.injuryCases` by `membershipId`**. Any athlete or parent submitting an update receives **every teammate's injury records** (`athleteName`, `bodyRegion`, `severity`, `rtpStage`, `restrictions`, `targetReturnDate`) in `res.json({ cases })`.
   - *Remediation:* Scope `visibleCases` in `upsertTeamInjuryCase` using the exact same role filter as `projectTeamSummaryForCaller` (`server/teamStoreCore.ts:1078-1086`): staff = all; parent = linked children only; athlete = self only.
2. **Injured Minor Athletes Can Self-Clear Medical Lockouts (`rtpStage: 'CLEARED'`) + Dropped `reportedBySource`**
   - *Evidence:* `server/teamInjuryService.ts:174-190, 268-270`, `server/routers/teamInjuryRouter.ts:59-69`, `src/components/AthleteSessionCheckInCard.tsx:637-646`. Non-staff callers can submit `rtpStage: 'CLEARED'` (even overwriting AT/Coach-authored `OUT` cases), immediately flipping `status = 'ACTIVE'` and bypassing `MeetLineupMatrixPanel`'s injury lock. Separately, `teamInjuryRouter.ts` omits `reportedBySource` when forwarding `req.body`, silently discarding MD/PT/Parent source attribution.
   - *Remediation:* Block non-staff from setting `rtpStage === 'CLEARED'` or modifying staff-authored `OUT`/`MODIFIED` cases directly (record athlete/parent clearance notes as a pending clearance request requiring Coach/AT confirmation); forward `reportedBySource` in `teamInjuryRouter.ts`; call `onTeamsUpdated(resp.teams)` in `AthleteSessionCheckInCard.tsx`.
3. **Zero Server-Side RBAC on Coach Area Sign-Offs + Over-Privileged `ATHLETIC_TRAINER` on Meet Events**
   - *Evidence:* `server/teamEventsService.ts:318-320, 423-450, 679-681`. `POST /api/teams/:teamId/events` accepts an arbitrary client-supplied `coachAreaSignOffs` map without verifying `callerMem.coachEventGroups` or stamping `coachName` server-side, AND authorizes via `canViewSafeguardingMedicalRole`—granting `ATHLETIC_TRAINER` full create/edit/delete control over meets & schedules.
   - *Remediation:* Restrict `upsertTeamEvent`/`deleteTeamEvent` to `HEAD_COACH | ASSISTANT_COACH | ORG_ADMIN`. Enforce `canCoachSignOffArea` server-side by diffing incoming sign-offs against stored state (or add `PATCH /api/teams/:teamId/events/:eventId/sign-off`) and stamp `coachName` + `signedOffAt` on the server.
4. **Broken Workbox Offline Precache Dependency Graph Crashes Stopwatch & Pocket Timing Pad Offline**
   - *Evidence:* Verified against `dist/sw.js` & `vite.config.ts:69-145`:
     - `TracksideStopwatchView-*.js` (precached) statically imports `shareWorkoutEngine-*.js` (excluded) → **crashes offline**.
     - `timingDelegationApi-*.js` (precached, used by `DelegatedTimingPadPage`) statically imports `vendor-zip-*.js` (excluded) → **Pocket Timing Pad crashes offline**.
     - `CalendarView-*.js` (precached) statically imports `VisualWorkoutBuilder`, `shareWorkoutEngine`, `workoutExportActions` (all excluded) → **crashes offline**.
     - `CoachMeetDayConsole` & `MeetDayTrackInstrument` are excluded from precache, breaking offline away-meet launch after a deploy.
   - *Remediation:*
     - *Option A (Recommended):* Convert `openShareWorkoutRoute`, `workoutExportActions`, and `fflate` in `timingDelegationApi` to dynamic `import()` on action; exclude `CalendarView` (~87 KB) from precache so `CoachMeetDayConsole` + `MeetDayTrackInstrument` fit comfortably under 1,800 KB; add an automated precache closure check to `scripts/checkBundleBudget.mjs` that fails CI if any precached chunk statically imports a non-precached chunk.

#### P1 — High Priority
- **Exhausted Structural & Bundle Ceilings (`src/App.tsx` at `2,091/2,100` lines; Critical Initial Bundle at `289.07/290 KB` gzip):**
  - *Remediation:* Lazy-load eager outbox/diagnostics/swim helpers (`fieldEventsEngine`, `fieldEventsOutbox`, `stopwatchTeamSync`, `teamLifecycleApi`, `supportDiagnostics`, `swimZones`, `stopwatchWearableFusion`) on demand to reclaim **~22–25 KB gzip** (dropping critical initial to ~265 KB); extract `PublicStandaloneRoutes.tsx`, `useWorkspaceContextValues.ts`, and `workspaceRouting.ts` from `App.tsx` to drop `App.tsx` from `2,091` to **~1,500 lines**.
- **Sleep-Only Athlete Check-Ins Mutated into Fake RPE + Sleep Dropped from Coach Sync:**
  - *Evidence:* `src/hooks/useAthleteCloudSync.ts:468` clamps `rpe: 0` to `1`, and `server/teamWorkoutAndGovernanceService.ts:868-884` coerces `0` to `5` while stripping `sleepQuality` & `sleepHours`.
  - *Remediation:* Allow `rpe: 0` (sleep-only check-in) end-to-end and persist bounded `sleepQuality (1..5)` & `sleepHours (3..14)` in team snapshots.
- **Offline Outbox & Live Meet Timer Durability Gaps:**
  - *Evidence:* `src/utils/stopwatchTeamSync.ts:179-191` uses `localStorage` only (silent `QuotaExceededError`); `flushPendingChatOutboxQuietly` (`src/hooks/useStopwatchSyncBridge.ts:115-117`) skips Dexie when `localStorage` is empty; `CoachMeetDayConsole.tsx:109-117` holds live heat clock/splits purely in React state (lost on Safari reload).
  - *Remediation:* Mirror `stopwatchTeamSync` to Dexie, flush Dexie chat outbox unconditionally on reconnect, and persist live Meet Day heat clock/splits + Wake Lock.
- **Missing `Origin`/`Sec-Fetch-Site` CSRF Guard & Unthrottled Team Endpoints:**
  - *Evidence:* `server/apiRouter.ts:43`; missing `checkDistributedRateLimitAsync` on `/teams/join-preview`, `/join-claim`, `/invites/bulk`, `/invites/resend`, `/messages`, `/announcements`, `/comments`, `/safety-alerts`, and passkey verification routes.
  - *Remediation:* Add `Origin`/`Sec-Fetch-Site` middleware for mutating `/api/*` calls (exempting webhooks & token-bound forms) and apply distributed rate limits to the above routes.

#### P2 — Post-Launch Hardening
- `Permissions-Policy: microphone=()` (`server/securityUtils.ts:788`) blocks Web Speech API used by `MeetDayFieldInstruments` (allow `microphone=(self)` once wired, or remove Dictate button).
- `updateTeamMemberPhotoRelease` (`server/teamWorkoutAndGovernanceService.ts:142-146`) only checks `parentGuardianEmail`, blocking secondary guardians in `guardians[]` with `403` (switch to `getMemberGuardianEmails`).
- 7 mutations in `server/teamWorkoutAndGovernanceService.ts` (including HS senior graduation to `ALUMNI` at `:769`) call `saveTenantVaultAsync` directly instead of `saveTeamDocRaw`, bypassing Postgres `thresh_team_members` sync.

---

### Category 2: Coach Usability, Trackside Ergonomics & Meet Operations

#### P0 — Launch Blockers
1. **`Publish Meet Plan ✓` & `Head Coach Override` Are Ephemeral UI Theater**
   - *Evidence:* `src/components/coach/CoachMeetsAndPlanView.tsx:281-282, 710-747`. Clicking Publish only updates local React state—zero DB write, zero packet save, zero athlete/family notification.
   - *Remediation:*
     - *Option A (Recommended):* Persist `publishedAt`, `publishedByName`, and `headCoachOverride` (server-enforced `HEAD_COACH | ORG_ADMIN`) on `TeamEventRecord` + save active `MeetDayPacket` atomically + dispatch optional Team Announcement/Push.
     - *Option B (Minimal):* Rename to `Save & Lock Lineup` and persist packet + lock status to backend without promising push notifications yet.
2. **`Roster × Event Matrix` Edits Never Persist AND Are Silently Wiped on Tab Switch**
   - *Evidence:* `CoachMeetsAndPlanView.tsx:248-279, 867-946`, `MeetLineupMatrixPanel.tsx:118-171, 340`, `MeetDayHeatAndFlightModal.tsx:673-781`. Matrix toggles only touch React state; switching back to `Entries & Heats` remounts `MeetDayHeatAndFlightModal` from the old saved packet and overwrites `entriesSnapshotsByMeet`, silently erasing every toggle. Also creates blank `seedMark: ''` and uses `28×28px` (`w-7 h-7`) buttons.
   - *Remediation:* Lift canonical `entries` + dirty state + `saveMeetDayPacket` into a shared hook/parent state passed to **both** `MeetLineupMatrixPanel` and `MeetDayHeatAndFlightModal`, auto-seed PRs/season bests on toggle, and enlarge mobile cells to `>= 44px`.
3. **`CoachMeetDayConsole` Corrupts Mile & Relay Saves and Diverges from `TracksideStopwatchView`**
   - *Evidence:* `CoachMeetDayConsole.tsx:73-84, 286-345`, `meetDayScheduleHelpers.ts:421-446`, `useTracksideStopwatch.ts:142-210`.
     - `"Mile"` fails lookup against `"1 Mile"` and falls back to **`400m`**.
     - Relays collapse all 4 legs into Leg 1's `membershipId` (`4x400m` / `SMR` / `DMR` / `4xMile` saved as a single **`400m`** race on Leg 1; Legs 2–4 get nothing).
     - `5000m` splits are 400m-based (`13` splits) but saved with hardcoded `lapSplitDistanceMeters: 1000`.
     - `TracksideStopwatchView` lacks `4x1600m`, `4xMile`, `SMR`, `4x200m` and 409m/300m first-lap math.
   - *Remediation:* Unify `CoachMeetDayConsole`, `MeetDayTrackInstrument`, and `TracksideStopwatchView` onto one canonical config in `splitTimeFormat.ts` (with `legDistancesMeters`), preserve all 4 relay leg `membershipId`s, and save each leg split to its respective athlete (`RELAY_LEADOFF` / `RELAY_FLYING`).
4. **`MeetDayFieldInstruments` Voice Dictation & Crossbar Controls Are Unwired Decoration + Disconnected Field Sheet**
   - *Evidence:* `MeetDayFieldInstruments.tsx:32-35, 130-149`, `CoachMeetDayConsole.tsx:664-692`, `CoachPracticeLivePanel.tsx:598-619`, `TracksideFieldEventsSheet.tsx:59-68`. Neither caller passes `onVoiceTranscriptParsed`, `Raise Bar ↑` only moves an SVG line, and `TracksideFieldEventsSheet` accepts **zero** event/flight/meet props (so selecting "Girls Shot Put Flight 2" renders a Shot Put SVG above a Long Jump sheet with 12 random athletes!).
   - *Remediation:*
     - *Option A (Recommended):* Pass controlled `externalEventCode`, `externalFlightAthletes`, `externalMeetContext`, `incomingDictatedMark`, and `externalBarHeightMeters` into `TracksideFieldEventsSheet`.
     - *Option B (Simpler):* Fold the compact runway/bar visual directly into `TracksideFieldEventsSheet` and remove the disconnected wrapper.
5. **`CoachPracticeLivePanel` Silently Truncates Past 12 Kids, Logs Ghost `:00.1` Splits, Has 1-Tap Destructive Reset & MobileDock Collision**
   - *Evidence:* `CoachPracticeLivePanel.tsx:190-204, 247-283, 350-382`, `MeetDayTrackInstrument.tsx:383-392`, `MobileDock.tsx:30-33`, `CockpitHeader.tsx:603`.
     - `filteredAthletes.slice(0, 12)` silently drops athletes 13–85.
     - Brushing a lane at `0:00.0` starts clock AND logs `:00.1` (instantly locking sprints as Finished).
     - `Reset` wipes all splits on 1 accidental tap (no confirm) and lacks Wake Lock / `localStorage` crash recovery.
     - Multi-set workouts (`5×800m + 4×200m`) label every rep with `sets[0]` distance and use the coach's threshold pace (`line 373`).
     - `MobileDock` stays pinned over `TracksideStopwatchView`'s bottom thumb bar inside `activeTab === 'coach'`, and `TracksideLiveHeaderPill` is hidden on mobile (`hidden lg:inline-flex`).
   - *Remediation:* Add search/pod pagination (no `.slice(0, 12)`), block `:00.1` pre-gun split taps, add 2-step Reset confirm + 350ms debounce + Wake Lock + `localStorage` persistence, suppress `MobileDock` while timing is active, show `TracksideLiveHeaderPill` on mobile, and add a Daylight high-contrast theme for `MeetDayTrackInstrument`.

#### P1 — High Priority
- **4 Nested Tab Levels & Duplicated Meet Settings (`CoachMeetsAndPlanView` + `MeetDayHeatAndFlightModal` + `CoachMeetLogisticsPanel`):** `Hosting Mode`, `Live Timing URL`, `Meet Delay`, and `Photo Album` each exist in 2 separate panels writing to different models (`TeamEvent` vs `MeetDayPacket`). Flatten Meet Planning to 3 tabs (`Lineup & Entries | Logistics & RSVPs | Meet Report`) with one source of truth.
- **Disconnected `Relays` Simulator (`ScholasticRelayAndTopTimesPanel.tsx`):** Defaults to `DMR`, exposes `CS + D'` / `ASR` jargon in Simple mode, displays fake sample athletes on real empty teams, and has **no button to push a quartet into Meet Entries**. Wire `"Push Quartet to Meet Entries"`, default HS to `4x100m`/`4x400m`, and hide fake marks on real teams.
- **85-Athlete Roster Management Gaps (`TeamRosterAndAuditSection.tsx`, `TeamRosterMemberModal.tsx`, `CoachTeamHubView.tsx`):** Zero bulk Event Group / Pod assignment; opening a modal for an athlete with no pod silently defaults `podChoice` to `'Pod A — Varsity'` (risking silent overwrites!); single event group only; mobile `Team` tab buries Roster below 25 rows of Triage. Add bulk toolbar + inline Event Group select, default `podChoice` to `''` (Unassigned), and split `Triage` into its own sub-tab.
- **Unpersisted `CoachDeskDrawer` School Color Picker + Header Navigation Traps:** Clicking a color in Desk mutates DOM only (lost on reload); clicking school logo in Coach mode boots coach out to Athlete `fitness` tab; mobile button labeled `< Exit` looks like Logout; `"Bramhall Park"` is hardcoded as a national quick-venue button in `CoachClipboardWorkoutBuilder.tsx:1606, 1687`.
- **Missing Core HS Quick-Wins:** Add `JAVELIN` & `4x200m` to default matrix columns; compute real `PR`/`SB` badges (`isPr` is dead code in `CoachMeetReportView.tsx:43`); add 1-click **"Print Bus + ICE Emergency Sheet"** in `CoachMeetLogisticsPanel` (massive practical win over TeamSnap/Athletic.net).

#### P2 — Post-Launch Polish
- Pre-filter `CoachExecutionDigestPanel` to `'ATTENTION'` when opened via Coach Home's Flagged Athletes alert (`CoachWorkspaceView.tsx:770`).
- Pre-seed `CoachClipboardWorkoutBuilder` defaults by coach's `defaultEventGroup` (not always `5×800m CV` for sprinters/throwers), remove duplicate Venue box, and label non-today fallback workouts clearly in `CoachPracticeLivePanel`.
- Group `CoachMeetReportView` by `Division + Gender + Event` and add `"Copy Meet Recap"` / CSV export.
- Dual-Meet (`5-3-1` / `10-8-6-5-4-3-2-1`) and Cross Country (`5+2` team scorer & 150-runner chute) modes.

---

### Category 3: Student-Athlete, Parent & Fan Experience

#### P0 — Launch Blockers
1. **Real School Athletes Lose Saved Next-Meet RSVP & Bus Status on Reload**
   - *Evidence:* Server returns athlete RSVPs in `myRsvps` (`server/teamEventsService.ts:277-295`), NOT `rsvpsByEventId`, yet `SchoolAthleteWorkspace.tsx:142-147` only reads `rsvpsByEventId` (masked in demo mode!).
   - *Remediation:* Merge `myRsvps` + `rsvpsByEventId` when resolving `nextMeetRsvp` and preserve existing `status` when toggling bus travel mode.
2. **`PARENT_FOLLOWER` Accounts Routed into `SchoolAthleteWorkspace` & Misbound to Arbitrary Roster Athlete**
   - *Evidence:* `src/App.tsx:1378-1385` lumps `PARENT_FOLLOWER` into `isSchoolAthleteMode`, and `SchoolAthleteWorkspace.tsx:82-88` falls back to the **first arbitrary athlete on the roster**, greeting parents with *"Hi [Parent] — Ready for Practice"* and student RPE check-ins while hiding `FamilyMeetHubCard` on a secondary tab.
   - *Remediation:* Split `PARENT_FOLLOWER` into a dedicated `ParentFamilyWorkspace` (`FamilyMeetHubCard` front-and-center, Schedule, Results, Fan Stopwatch) and never fall back `myMembership` to another athlete.
3. **`SchoolAthleteWorkspace` Drops Core Team Features & Hides Athlete's Own Meet Itinerary/Splits on Real Teams**
   - *Evidence:* `AthleteTeamStatusAndNotesCard` (Coach Comments + Guardian-CC replies, AT Return-to-Play injury banners, Delegated Pocket Timing assignments) and `PracticeAttendanceCheckInCard` are only mounted in `FitnessHealthView.tsx`, NOT in `SchoolAthleteWorkspace`! Meanwhile `FamilyMeetHubCard.tsx:79-88` resolves `activeChild` strictly from `myLinkedChildMembershipIds` (empty for `ATHLETE` role), hiding real athletes' meet itineraries & splits and calling them *"Guardian view"*.
   - *Remediation:* Mount streamlined `AthleteTeamStatusAndNotesCard` + `PracticeAttendanceCheckInCard` in `SchoolAthleteWorkspace`; resolve `activeSubject` to `myMembership` when `myRole === 'ATHLETE'` in `FamilyMeetHubCard` and remove the duplicate `myMeetAssignments` list.
4. **Watchless School Athletes & Parents Forced Into Step 3 (5 GPS Wearable APIs) While Strava Users Skip It**
   - *Evidence:* `src/components/StravaAuthGate.tsx:797-806` skips Step 3 if `stravaConnected`, forcing non-Strava watchless HS athletes & parents onto `AuthOptionalAddonsStep` (Garmin Personal API Keys, Intervals.icu IDs, Wahoo, Polar, COROS).
   - *Remediation:* Skip Step 3 automatically whenever joining via team invite (`activeBrand`) or watchless HS flow, routing straight into `SchoolAthleteWorkspace` after Step 2.
5. **Watchless Run Logging Silently Drops Custom `locationName` / Run Note**
   - *Evidence:* `AthleteSessionCheckInCard.tsx:234-241` collects `customLocationNote` and passes `locationName`, but `buildWatchlessSelfLoggedActivity` (`src/utils/delegatedTimingRoute.ts:37-79`) ignores it and hardcodes `notes: 'Watchless self-logged completion'`.
   - *Remediation:* Persist `locationName` into activity notes/subtitle and `SessionCheckInRecord` so it appears in Activity Log & Coach Digest.
6. **Fan Stopwatch (`/fan`) Displays Hardcoded Fake Meet Schedule with Fake Live Statuses & No Link From Team/Family Hubs**
   - *Evidence:* `FanMeetStopwatchPage.tsx:89-104` hardcodes `3:30 PM 4x800m Completed`, `4:15 PM 100m Up Next`, `4:30 PM 1600m Checking In`; `PublicTeamHubPage` and `FamilyMeetHubCard` contain zero links to `/fan`.
   - *Remediation:* Remove fake `Completed/Up Next/Checking In` statuses from the generic fallback template; support `/fan?team=<slug>` pulling real meet schedule & delay badges from `/api/teams/public/<slug>` and link it from `PublicTeamHubPage` and `FamilyMeetHubCard`.

#### P1 — High Priority
- **Public Team Hub "Live Today" Banner Disappears Mid-Meet After 4–5 PM Pacific (`PublicTeamHubPage.tsx:585`):** Uses UTC `new Date().toISOString().slice(0, 10)` instead of `getLocalDateIso()`.
- **Fan Stopwatch Chute Reassignment Duplicates Splits (`FanMeetStopwatchPage.tsx:238-249`):** Changing a chute runner leaves the old time attached to the previous runner; also add lap-by-lap deltas + mobile `navigator.share` in Copy/Share output.
- **Watchless Step 2 Onboarding Overload (`AuthOnboardingStepTwo.tsx:226-720`):** Promoted Strava banner, 5-sport selector (`Cycling/Swimming/Triathlon`), FTP seed zones, and `FULL_STREAMS / LOAD_ONLY` jargon on team joins. Replace with a 2-field Express Team Join when `activeBrand` is a school team.
- **Broken Parent "Follow Team" Loop (`PublicTeamHubPage.tsx:256-284` → `App.tsx:1804-1807`):** Anonymous follow cookie gets rejected by `StravaAuthGate` when clicking "MeetReady Home"; landing page lacks a Parent role option.
- **School Athlete Hash Routing (`App.tsx:100-130`), Stale "Today's Workout" Fallback (`SchoolAthleteWorkspace.tsx:112-131, 300`), and Re-Edit `selectedRpe = 0` Bug (`AthleteSessionCheckInCard.tsx:324-330`).**

#### P2 — Post-Launch Polish
- Hide Pro Analytics escape hatches (`Personal Mode` in team dropdown, `Activity Log` / `Time on Track` sub-bar on Calendar, `Zones & FTP` in footer) while `isSchoolAthleteMode` is active.
- Unify `QuickRunLoggerCard` and `AthleteSessionCheckInCard` watchless completion into one sport-aware manual entry flow.

---

### Category 4: Independent Performance Analytics (vs. Intervals.icu / TrainingPeaks / Final Surge)

#### P0 — Launch Blockers
1. **Durability Deep-Dive Passes Empty `new Map()` — Ignoring Real 1Hz Streams in Dexie**
   - *Evidence:* `src/components/TodayPhysiologyDeepDive.tsx:210-217` hardcodes `streamMap: new Map()` (unlike `PhysiologyView.tsx:64-80` which calls `loadAllActivityStreamsMapFromDexie()`).
   - *Remediation:* Hydrate `streamMap` from Dexie (shared hook) and pass real 1Hz streams into `computeFatigueSlicedDurability`.
2. **Morning Readiness "Link Garmin / Wahoo / Polar / Intervals.icu" CTA Opens Wrong Modal**
   - *Evidence:* `src/components/CircadianFirstTouchHero.tsx:916-923` calls `onOpenAthleteProfileModal` (Thresholds & Zones) instead of `onOpenDataSources`.
   - *Remediation:* Pass and invoke `onOpenDataSources`.

#### P1 — High Priority
- **Fabricated / Naive Telemetry Undermines Credibility vs. Intervals.icu:**
  - *Evidence:* Synthetic Max HR hash (`FitnessHealthView.tsx:572-580`), hardcoded `+2.5%` / `+5.2%` 30d/60d FTP projections (`TodayPhysiologyDeepDive.tsx:268-269`), infinite `+3W / -2s` auto-calibration bumps (`TodayPhysiologyDeepDive.tsx:311-313, 926-947`), fake `65/25/10` zone fallback (`:394-397`), and `Run eFTP 0W · VO2max 0` (`:560`).
  - *Remediation:* Remove all synthetic/hardcoded fallbacks; show honest empty states (`"Requires HR/Power stream"`); gate auto-calibration on real empirical drift with `lastCalibratedAt` cooldown.
- **Cycling-First Defaults & Redundant Today Stacking Alienate Runners & Triathletes:**
  - *Evidence:* `PhysiologyView.tsx:62` hardcodes `'Cycling'`; `FitnessSnapshotMetricCards.tsx:251-307` displays Bike Watts as primary KPI for pure runners; `CircadianFirstTouchHero` omits Swim/Triathlon toggle; `WorkspaceRouter.tsx:318-343` duplicates `Progress` (`TodayPhysiologyDeepDive`) at the bottom of `Today`.
  - *Remediation:* Default `PhysiologyView` & KPI Card 4 to `athleteProfile.primarySport`, hide Cycling FTP Trajectory for pure runners, and replace the collapsed `TodayPhysiologyDeepDive` on `Today` with a link to `Progress`.

---

### Category 5: Visual Design System, Layout & WCAG 2.1 AA Accessibility

#### P0 — Launch Blockers
1. **Duplicate School Name Lockup + Severe Header Overflow (768–1280px & 390px Landing)**
   - *Evidence:* `CockpitHeader.tsx:337-346` renders `<AeroPulseLogo mode="mark-only" teamBrand={...} />` **plus** `<span data-testid="header-school-name">`, while `AeroPulseLogo.tsx:431-471` STILL renders `shortName || name` in `mode="mark-only"` — displaying the school name **twice** (`[Crest] Willow Glen HS × [M] Willow Glen HS`) and overflowing 768px/1024px viewports by **190–250px** with 5 Coach tabs! On 390px mobile, `AuthLandingStepOne.tsx:235-315` packs ~484px into a non-wrapping header.
   - *Remediation:*
     - Fix `AeroPulseLogo` `mode="mark-only"` to render crest-only (or remove the duplicate `<span>` in `CockpitHeader`).
     - At `md` (768–1023px), hide icons inside the 5 coach nav tabs (`hidden lg:inline`) or place nav on a clean compact 2nd row so zero clipping occurs at any width.
     - On `AuthLandingStepOne` `< 640px`, keep only Logo + Theme + `Team Code` in the top bar (surface `Fan Stopwatch` & `Schools & ADs` cleanly below the fold/hero).
2. **Mathematically Failing WCAG 2.1 AA Contrast Across Dark Mode, School Presets & Always-Dark Instruments**
   - *Evidence (computed luminance ratios, `>= 4.5:1` required):*
     - Dark-mode Mondo Clay button: `#FFFFFF` on `#DF5A42` = **`3.70:1` FAIL** (hover `3.00:1`).
     - `teamThemeEngine.ts:9-13` dark `ap-text-brand` on `#1A1D1B`: `varsity-navy` **`3.29:1`**, `oregon-pine` **`3.20:1`**, `royal-violet` **`2.98:1`**, `mondo-clay` `#D64B33` **`4.27:1`**.
     - Always-dark `MeetDayTrackInstrument` (`bg-[#141514]`) reads light-mode `--ap-school-accent`: `cinder-ink` (`#18181B`) = **`1.03:1` INVISIBLE**, `varsity-navy` = **`2.5:1`**.
     - Legacy `bg-[#121413] text-ap-volt` chips (`CockpitHeader.tsx:700,730`, `TeamBillingAndPoModal.tsx:318`) = **`3.23:1` FAIL** (`#B83A24` on `#121413`).
     - `MeetLineupMatrixPanel.tsx:344` hardcodes `text-white` on `var(--ap-school-accent)` → **`1.92:1` FAIL** with `cinder-ink` dark gold (`#EAB308`).
     - Legacy `text-slate-500` on Warm Stone / Carbon = **`3.57–3.93:1` FAIL**.
   - *Remediation:* Split school accent into **Fill + Ink** (`--ap-school-accent-fill` / `--ap-school-accent-ink`, dark Mondo Clay `#C23F28` + `#FFFFFF` = `5.05:1`) and **Text-on-Surface** (`--ap-school-accent-text-light` / `--ap-school-accent-text-dark`, `>= 4.6:1`); read dark-stage tokens inside always-dark instruments; replace `text-white` on `MeetLineupMatrixPanel.tsx:344` with `text-[var(--ap-school-accent-ink)]`; fix `text-ap-volt` on dark chips.
3. **Two Competing Team-Theming Engines Colliding at Runtime**
   - *Evidence:* `src/utils/teamThemeEngine.ts` sets `--ap-school-accent-*` on `<html>`, while `src/utils/teamBrandDom.ts:39-125` injects `<style id="thresh-team-brand-vars">` overriding `.ap-btn-primary` and `.ap-nav-volt-active` with solid team-colored pills and drop shadows—causing buttons and tabs to render **two different colors** when switching themes in Desk.
   - *Remediation:* Retire the CSS override block in `teamBrandDom.ts` (keep favicon generator only) and route all team theming through `teamThemeEngine.ts`.
4. **Systemic `< 44px` Mobile Touch Target Overrides (`!min-h-[30..38px]`)**
   - *Evidence:* `CoachMeetsAndPlanView.tsx:699-773` (`30–32px`), `MeetDayTrackInstrument.tsx:572-578` (**~16px `Undo` button nested inside a tap-to-split lane strip!**), `MeetDayFieldInstruments.tsx:135-227` (`34px`), `SchoolAthleteWorkspace.tsx:248-730` (`34–38px`), `FanMeetStopwatchPage.tsx:391-777` (`30–38px`), `CoachPracticeHome.tsx:273-507` (`36–40px`).
   - *Remediation:* Prefix all compact heights with `sm:` (`min-h-[44px] sm:!min-h-[36px]`) and give `Undo` in `MeetDayTrackInstrument` a dedicated `44×44px` separated hit area.

#### P1 — High Priority
- **Design System Drift (`DESIGN.md` vs `src/index.css` & 562 legacy color tokens):** Update `DESIGN.md` & `.impeccable/design.json` to match the single-accent system, unify `.ap-btn-*` corner radii (`0.625rem`), retire `.ap-btn-pine` & `bg-[#E3ECE5]`, and sweep legacy `slate-*` / `emerald-*` / `stone-*` classes in `CockpitHeader`, `TeamBrandingStudioForm`, `CoachExecutionDigestPanel`, and `TeamBillingAndPoModal`.
- **Visual Hierarchy & Mobile Density Cleanup:** Keep only 1 primary accent CTA on `CoachPracticeHome`, put Daily Check-In + Next Meet RSVP above the fold on `SchoolAthleteWorkspace` (removing the 3 redundant nav cards), collapse Coach Sign-Off into an expandable header pill (`3/5 Signed Off ▾`), dock `Record Chute Finish` right inside the Fan Stopwatch instrument controls, and adopt `.ap-modal-sheet` + remove 4× repeated free-season copy in `TeamBillingAndPoModal`.
- **Landing Page (`AuthLandingStepOne.tsx`) Polish:** Consolidate 4 competing sample dock buttons into 1 primary `Explore Interactive Demo →` + clean inline links, add a concise **For Parents & Fans** value column, and give the desktop auth card balanced padding (`lg:p-6`).

#### P2 — Post-Launch Polish
- Lift sub-11px HTML/SVG micro-labels (`text-[10px]`, `fontSize="7"`) to `>= 11px`.
- Replace hardcoded `🔒` Unicode emoji (`CoachMeetsAndPlanView.tsx:788`) with Phosphor `<Lock />`.
- Remove uppercase kickers stacked directly above headings (`SchoolAthleteWorkspace`, `MeetDayFieldInstruments`) and retire `"Track Pine"` tint label if deprecated.

---

### Category 6: Competitive Interop (Hy-Tek / Athletic.net / ICS), Monetization & School Procurement

#### P0 — Launch Blockers
1. **Broken Hy-Tek `.hy3` Export (Inverted Checksum & Invalid Record Types) + Phantom `.hy3` Import**
   - *Evidence:* `src/physiology/meetDayOpsEngine.ts:765-949` inverts 0-indexed vs 1-indexed `.hy3` checksum weights, emits `E2`/`F2` (Results records) instead of `E1`/`F1`/`F3` (Entry/Relay-Leg records), and uses non-standard event codes. Meanwhile `AthleticNetTfrrsSyncModal.tsx:861` has `accept=".hy3"` with **zero `.hy3` parser**.
   - *Remediation:*
     - *Option A (Fast Launch):* Remove `.hy3` from `accept=` and replace `.hy3` export with a verified **Meet Entries CSV (Spreadsheet)** until validated against real Hy-Tek Meet Manager 8.0.
     - *Option B (Full Interop):* Implement & fixture-test spec-compliant Hy-Tek Track & Field `.hy3` writer (`D1`/`E1`/`F1`/`F3`, 1-indexed checksum, official event codes) + `.hy3` parser.
2. **Athletic.net Bookmarklet Broken on Meet Results & Imports Rival Athletes in `ROSTER` Mode**
   - *Evidence:* `src/utils/athleticNetAndTfrrsEngine.ts:1305-1379, 1873-1880, 1912-1916`, `AthleticNetTfrrsSyncModal.tsx:193-220`. Bookmarklet never populates `payload.results`, forcing `ROSTER` mode and risking importing 200 rival athletes from an invitational onto the coach's roster; `postMessage` listener misses cold-load payloads before modal opens.
   - *Remediation:* Parse `rawTextFallback` in `parseExternalMeetResults` (filtering by `teamFilterKeyword`), add Angular/div DOM selectors, and buffer bookmarklet `postMessage` at top-level window before modal mount.
3. **ICS Calendar Timezone Bugs (Both Export & Import)**
   - *Evidence:* `server/teamCalendarIcs.ts:138-211` emits `DTSTART;TZID=America/Los_Angeles` **without `VTIMEZONE`** (breaking K-12 Microsoft Outlook calendars); `athleticNetAndTfrrsEngine.ts:480-494` strips/ignores UTC `Z` suffix on import (shifting meet times 5–8 hours!).
   - *Remediation:* Emit UTC `...Z` timestamps (or standard US `VTIMEZONE` blocks) on export, and convert `Z`-suffixed `DTSTART` using team timezone on import.
4. **Production DNS / Email / Forwarding & `privacy@` Alias Not Yet Live**
   - *Evidence:* `docs/runbooks/production-setup.md:12, 99-104`, `public/legal/privacy.html:124`. All 5 checklist items unchecked; `privacy@meetready.app` omitted from GoDaddy forwarding instructions.
   - *Remediation:* Configure forwarding for `procurement@`, `privacy@`, `support@`, and `billing@`, verify Resend DKIM/SPF/DMARC, set Vercel prod env vars, and require `npm run check:prod` green before launch.
5. **Legal Terms & School Procurement Pack Incomplete for District Counsel / AP**
   - *Evidence:* `public/legal/terms.html:68-103` (missing `MeetReady Athletics LLC`, remittance address, contact email, governing law, liability cap, auto-renewal & cancellation terms); `public/legal/procurement.html` has **zero downloadable W-9 / CA SDPC NDPA PDFs**; `schoolPoInvoiceHelper.ts:185, 228-242` lacks physical mailing address & EIN/ACH remittance instructions.
   - *Remediation:* Expand `terms.html` and `privacy.html` with full LLC entity, address, contact, governing law, and CA ARL auto-renewal disclosure; add static downloadable W-9 & standard CA SDPC NDPA PDFs under `public/legal/` and link directly from `/procurement` and `TeamBillingAndPoModal`.

#### P1 — High Priority
- **Billing & PO Lifecycle Holes:** Add authenticated admin `mark-PO-paid` endpoint (`POST /api/admin/billing/po-paid`), Stripe Customer Portal (`POST /api/teams/:teamId/billing/portal`), multi-school `DISTRICT_2000` propagation across sister teams sharing `districtName`, fix unconditional `"Free inaugural season active"` banner when `stripeConfigured === false`, and persist/clean up `"Confirm Free Inaugural Season ($0)"`.
- **Reconcile Pricing & Pilot Scope Copy** across `/for-athletic-directors.html`, `/legal/procurement.html`, and `TeamBillingAndPoModal.tsx` (Track, Field & XC consistently; align Collegiate/District pilot wording; retire orphaned `SANDBOX` `<=5` tier).
- **Honest Onboarding Wizard URL Copy (`CoachOnboardingWizard.tsx:206-224`):** Don't promise automatic Athletic.net schedule sync when it only saves the URL—add a direct `"Import Roster / .ics Now →"` button on Step 3.
- **Rename `Athletic.net CSV` Export (`Meet Entries CSV`) & Demote Bot-Blocked "Direct URL Fetch"** (`AthleticNetTfrrsSyncModal.tsx:930-946`).
- **Remove Watchless Brand Leaks:** Put `Continue with Google` ABOVE `Connect with Strava` for Athletes (`AuthLandingStepOne.tsx:701-753`) and remove `"Please sign in with Strava instead"` from `server/teamEmailAndOtpService.ts:415`.
- **Add Visible `support@meetready.app` Link** in Coach Desk, Landing Footer, and Public Team Hub Footer.

#### P2 — Post-Launch Roadmap
- Dual-Meet Track (`5-3-1` / `10-8-6-5-4-3-2-1`) & Cross Country (`5+2`) Team Scoring.
- Urgent-only SMS add-on (Twilio/A2P-10DLC) or Capacitor native shell for iOS push reliability.
- Pre-participation physical clearance dates & uniform tracking on roster records.
- De-localize hardcoded Bay Area/CCS courses & default `America/Los_Angeles` timezone.

---

## Recommended Execution Roadmap (4 Pre-Launch Waves)

| Wave | Focus | Scope | Target Outcome |
| :--- | :--- | :--- | :--- |
| **Wave 1 (P0 Security, Offline & Architecture)** | Stop leaks, offline crashes & ceiling exhaustion | Injury cross-athlete leak + self-clear block + server sign-off RBAC + Workbox precache closure + `App.tsx` & critical bundle reclamation (`~25 KB` gzip, `~550` lines) | Safe to put real minors & offline coaches on prod |
| **Wave 2 (P0 Coach & Meet Day Integrity)** | Fix broken loops & data corruption | Persist Matrix + `Publish Meet Plan` + fix Mile/Relay saving + unify stopwatch/field sheet + remove 12-kid cap, ghost `:00.1`, 1-tap Reset & MobileDock overlap | Real HS coach survives Week 1 & Saturday invite |
| **Wave 3 (P0 Real-Team Athlete, Parent, Fan & Analytics)** | Fix non-demo flows & analytics trust | Merge `myRsvps`, split `ParentFamilyWorkspace`, mount team notes/RTP in `SchoolAthleteWorkspace`, skip Step 3 for watchless joins, persist `locationName` & sleep-only `rpe: 0`, real team `/fan?team=`, Dexie Durability streams & fix Readiness wearable CTA | Real students, parents & runners succeed without demo scaffolding |
| **Wave 4 (P0 Design, WCAG AA, Interop & Procurement)** | Visual craft, compliance & school readiness | Deduplicate header + fix 768–1280px/390px overflow, unify theme engine + fix AA contrast + `>= 44px` touch targets, fix/honestly scope Hy-Tek `.hy3` & bookmarklet & ICS timezones, complete `terms.html` / W-9 / NDPA / DNS prod check | Ready for public coach & AD procurement launch |

---

## 5 Quick Decisions Needed From You

1. **Launch Sequence:** Should we target an **Invite-Only Free Coach Pilot first** (Waves 1–4 core, deferring Stripe Portal / admin PO-paid / downloadable W-9 PDFs by 1 week), OR complete **Full Public + District Procurement** (including W-9/NDPA PDFs & billing endpoints) before inviting anyone?
2. **Hy-Tek `.hy3` Strategy (Category 6, P0-1):**
   - **Option A (Fast & Honest):** Remove broken `.hy3` upload/export labels for launch and ship clean `Meet Entries CSV (Spreadsheet)` + `Athletic.net Roster CSV`.
   - **Option B (Deep Interop):** Build spec-verified Track & Field `.hy3` import/export tested against a real Hy-Tek Meet Manager 8.0 file before launch.
3. **`Publish Meet Plan ✓` Behavior (Category 2, P0-1):**
   - **Option A (Recommended):** Persist packet + `publishedAt` to Postgres AND automatically send a Team Announcement / Push notification to athletes & parents.
   - **Option B (Quiet Save):** Persist packet + lock lineup (`Save & Lock Lineup`) without auto-sending notifications (coach posts chat/announcement separately).
4. **Desktop Coach Header at `768px–1024px` (Category 5, P0-1):**
   - **Option A (Recommended):** Keep all 5 Coach tabs (`Home | Training | Meets | Team | Desk`), hide tab icons below `1024px` (`hidden lg:inline`), and drop the duplicate school name so everything fits cleanly in 1 line down to `768px`.
   - **Option B:** Keep 4 top-level Coach tabs (`Home | Training | Meets | Team`) and tuck `Desk` into a compact gear/desk icon button on the right cluster.
5. **Field Sheet Architecture (Category 2, P0-4):**
   - **Option A (Recommended):** Fold the compact runway/crossbar graphic + working voice dictation directly into `TracksideFieldEventsSheet` and pass selected flight/event/meet props (1 unified component, zero sync bugs).
   - **Option B:** Keep `MeetDayFieldInstruments` as a separate top visual card and wire bidirectional controlled props to `TracksideFieldEventsSheet`.
