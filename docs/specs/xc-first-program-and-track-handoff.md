# XC-First Program Mode & Fall XC → Track Handoff (MEE-38)

**Status:** Approved / Implementing | **Linear:** MEE-38

## 1. Context & Problem

High school and collegiate Cross Country coaches frequently adopt MeetReady in August–November for an **XC-only roster** where every athlete is a distance runner. Previously, teams only stored `orgType` and `primarySport: 'Running'`, leaking Track & Field chrome across every screen:
- `CoachOnboardingWizard` Step 2 forced coaches to pick from 8 Track & Field event groups (Sprints, Hurdles, Jumps, Pole Vault, Throws).
- `CoachingStaffPanel` rendered a 7-lane Track Staff Coverage Matrix flagging 5 "Uncovered" Track event areas and defaulted staff invites to `Pole Vault`.
- `CoachPracticeHome`, `CoachTrainingPlanView`, `CoachPracticeLivePanel`, `CoachMeetsAndPlanView`, `TeamRosterMemberModal`, and `TeamMessagingDrawer` surfaced Sprints/Field filters, Field Events sheets, Track eligible events, and Sprints messaging channels.
- At the end of XC season, transitioning a school into Indoor/Spring Track is complex: many XC runners carry over as Distance athletes, spring-sport-only runners go `OFF_SEASON`, new sprinters/jumpers/throwers onboard, and frequently a **different coach** leads overall Track & Field while the XC Head Coach stays on as Distance Coach / Co-Head Coach.

## 2. User Flows & UI Contract

### 2.1 Team Program Mode (`TeamBrandConfig.programDiscipline`)
- Explicit `programDiscipline?: 'CROSS_COUNTRY' | 'TRACK_FIELD' | 'XC_AND_TRACK'` on `TeamBrandConfig`.
- Legacy teams without `programDiscipline` default to `'XC_AND_TRACK'` for full backward compatibility.
- Editable anytime in Team Settings, or upgraded via the guided **Expand to Track & Field** handoff wizard.

### 2.2 Streamlined 2-Step XC Onboarding
- `CoachOnboardingWizard` Step 1 adds a 3-way **Program Discipline** selector (`Cross Country` | `Track & Field` | `XC + Track`), **Custom Primary/Accent Color pickers** alongside presets, and an optional **Team Logo upload** (secure raster PNG/WebP/JPG crest downscaled to 128px).
- Selecting **Cross Country**:
  - Skips the 8-group Track Event Groups step entirely (2 steps: **Name & Program** → **Your XC Clipboard Is Ready**).
  - Defaults to **Infield Pine (`#1E4D36`)**, `/cross-country` Athletic.net URL example, and `DISTANCE` event group under the hood.
  - Does **not** lock the team to a single fixed race distance (high school XC courses vary: 5K gold standard, plus 3-mile, 2.95-mile, 2-mile). Per-meet `courseDistanceLabel` is supported on XC meets.
- Athlete `/join/:slug` hides Track event-group pickers while the team is in `CROSS_COUNTRY` mode and auto-tags incoming athletes as `DISTANCE`.

### 2.3 Zero-Clutter XC-Only Coach Workspace (`isXcOnlyTeam`)
Centralized in `src/utils/workspaceScope.ts`:
- **Coach Home (`CoachPracticeHome`):** Replaces `Distance | Sprints | Field` dossier filter pills with XC-native squad filters (`All | Flagged | Varsity | JV | Frosh/Soph`) and updates quick CTA copy (`XC Meets & Lineups →`).
- **Training (`CoachPracticeLivePanel`, `CoachTrainingPlanView`):** Hides the Track `Field Events` sheet toggle and 7-group Track event chips; surfaces XC squad filters cleanly.
- **Meets (`CoachMeetsAndPlanView`, `CoachMeetOnlyCalendarRail`):** Hides the Track `Event Group` dropdown, defaults meets to Cross Country (`Varsity Top 7 | JV | Frosh/Soph` buckets + optional per-meet course distance like `5K`, `3 Mile`, `2.95 mi`, `2 Mile`), and hides Track-only Relay Optimizer / Visual 400m Oval clutter.
- **Team & Staff (`TeamRosterMemberModal`, `CoachingStaffPanel`):** Hides Track Event Group & Track Eligible Events selectors on athlete profiles; replaces the 7-lane Track Staff Coverage Matrix with an **XC Coaching Staff** panel (defaulting assistant invites to `DISTANCE` instead of `POLE_VAULT`), plus a prominent **"Expand to Track & Field"** banner.
- **Messaging (`TeamMessagingDrawer`, `TeamMessagingChannelRail`):** Replaces Track `Event Group` channels with XC Squad channels (`Varsity`, `Junior Varsity`, `Frosh/Soph`).

### 2.4 Guided "Expand to Track & Field" Handoff Wizard
Accessible from **Coach Desk**, **Team Settings**, and **Coaching Staff** whenever `programDiscipline === 'CROSS_COUNTRY'` (never cluttering the daily practice header):
1. **Batch-Friendly XC Roster Rollover (built for 75+ runner teams):** Search, Squad filter (`All | Varsity | JV | Frosh/Soph`), 1-click bulk actions (`Keep All Active` / `Keep Shown` and `Mark All Off-Season` / `Off-Season Shown`), and **`Paste Track Sign-Up List`** (paste names from a Google Form or interest sheet to auto-match returning XC runners into `Distance (Track)` and mark non-signups `Off-Season` in one click). 100% of training history, VDOT/PRs, injury/RTP cases, SafeSport DOB locks, and Parent/Guardian CCs remain intact.
2. **Track Leadership Handoff:**
   - **Same Coach:** Stay Head Coach and unlock all Track event groups.
   - **Different Track Head Coach (Co-Head Coach):** Invite the Track Head Coach with `role: 'HEAD_COACH'` and `coachSpecialtyTitle: 'Head Track & Field'`, while updating the XC coach's title to `'Head XC / Distance'` (keeping full Co-Head Coach governance and optional spring `DISTANCE` lens).
3. **Spring Track Onboarding Kit:** Generates the school's Track join link & printable QR poster for incoming sprinters, hurdlers, jumpers, vaulters, and throwers.

### 2.5 Coach Desk Governance & Demo Preview
- All program-scope controls live exclusively inside **Coach Desk** (and Team Settings / Staff), keeping daily XC headers completely distraction-free.
- In Demo Mode, XC + Track coaches see a single `Preview XC-Only Workspace` button inside Coach Desk; XC-Only coaches see `Expand to Track & Field →` plus a subtle `Reset Demo` link (and `?sample=coach&program=xc` auto-launches XC-only mode directly).
- **School Monogram Rule:** Monogram badges always use the first letters of words prior to `"High School"` or institutional suffixes (e.g., `Willow Glen High School XC` → `WG`).

## 3. Data, Security & Compliance Constraints
- `programDiscipline` stored in `TeamBrandConfig` (Postgres `thresh_teams` JSON + vault fallback); `courseDistanceLabel` stored on `TeamEventRecord` (max 32 chars).
- **RBAC Security:** Inviting or promoting a Co-Head Coach (`role: 'HEAD_COACH'`) strictly requires an existing `HEAD_COACH` caller (never `ORG_ADMIN` or `ASSISTANT_COACH`). `POST /api/teams/:teamId/expand-to-track` requires `HEAD_COACH` or `ORG_ADMIN`, and restricts Co-Head Coach creation inside the handoff to `HEAD_COACH` callers.
- Audit logs record `TEAM_EXPANDED_TO_TRACK` with rollover counts and Co-Head Coach invite metadata (zero PII).
- Bundle discipline: `ExpandToTrackWizardModal` is lazy-loaded and excluded from Workbox precache (`globIgnores`) to keep Critical Initial `<= 290 KB` gzip and Precache `<= 1,800 KB` raw.

## 4. Acceptance Criteria
- Unit tests (`tests/xcFirstProgramAndHandoff.test.ts`): `resolveWorkspaceSportAndRoleScope` XC-only flags, backend `createTeamForCoach` with `CROSS_COUNTRY`, `expandXcTeamToTrackAndField` atomic rollover + Co-Head Coach invite + RBAC guard preventing non-Head-Coach Co-Head escalation.
- E2E tests (`e2e/xcFirstProgramAndHandoff.spec.ts`): 2-step XC wizard creation, XC-only Coach workspace hiding all Track/Field/Sprints/7-lane-matrix chrome, Demo `XC Only` toggle, and Expand to Track & Field wizard end-to-end with zero horizontal overflow on `390px` mobile.
