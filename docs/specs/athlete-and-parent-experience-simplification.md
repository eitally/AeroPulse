# Athlete & Parent Experience Simplification (MEE-39)

**Status:** Implementing | **Linear:** MEE-39

## 1. Context & Problem
After shipping the auto-seasonal homepage, 3-step Meet Planner (`MEE-37`), and XC-First Program Mode (`MEE-38`), auditing the student-athlete and parent journeys surfaced four friction points:
1. **School Athlete Home buried Today's Workout:** Athletes had to tap a second tab to see today's practice workout, while Next Meet RSVP appeared twice, Parents/Guardians took daily prime vertical space even once configured, and 3 duplicate nav cards repeated the bottom dock.
2. **Duplicate Athlete `Workouts` tab:** Once Today's Workout is inline on Home, the second tab should focus cleanly on **Training** (This Week's Plan, My Timed Splits & PRs, and Self-Log/Check-In).
3. **Parent Family Hub friction:** Unlinked parents saw two stacked warning banners, `Team Alerts & Meet Logistics` used an inconsistent amber box, there was no quick `Message Coach` button, and XC-only teams still showed Track copy (`heat sheets`, `clerk tent`, Track-only demo announcements).
4. **Parent `/join/:slug` footgun:** Parents scanning a preseason QR code were shown the Athlete DOB/Safe-Sport form and accidentally enrolled as `ATHLETE` instead of `PARENT_FOLLOWER`.

## 2. User Flows & UI Contract

### 2.1 Practice-First School Athlete Workspace (`Home` | `Training` | `Meets` | `Calendar`)
- **Home:**
  1. Compact team header (`[WG]` monogram, squad pod, compact verified **Parents / Guardians** pill that expands inline to edit or surfaces a gentle prompt only when missing, plus optional `Have a watch? Performance View` link).
  2. Elevated **Athletic Trainer Return-to-Play banner** (only when `OUT` / `MODIFIED` / `LIMITED`).
  3. **Today's Workout** front-and-center (title, location, pace pod, expandable prescription) paired with 1-tap watchless completion / daily check-in (`AthleteSessionCheckInCard`) and optional on-site practice attendance.
  4. **Next Meet + 1-Tap Boarding & Bus RSVP** (single source of truth; XC-aware course distance & race sheet copy).
  5. **Coach Notes & Recent Splits** (deduplicated from RSVP/schedule).
- **Training Tab (`school_workouts`):** This Week's Team Plan + My Timed Splits & PRs + quick self-log run/check-in.
- **Meets Tab (`school_meets`):** Full meet itinerary, bus & pickup RSVPs, and XC-aware wording (`Starting box 15m prior` for XC vs `Clerk tent 15m prior` for Track).
- **Calendar Tab:** Hides Track-only `"Time on Track"` label on XC-only teams (uses `"Practice Timer"`).

### 2.2 Editorial Parent Family Hub (`ParentFamilyWorkspace` + `FamilyMeetHubCard`)
- **1-Row Action Bar:** `Open Live Fan Stopwatch →`, `Message Coach (SafeSport CC)`, and `Team Calendar` (with 1-tap `.ics` subscribe inside Meet Hub).
- **Unified `Team Alerts & Weather`:** Same white/dark card border, 8px status dot, and clean typography as Coach Home; filters Track-only demo alerts on XC-only teams.
- **My Child's Next Meet front-and-center:** Bus time, race/event time & course, 1-tap Bus/Pickup RSVP + Parent Pickup Sign-Out, and multi-child sibling switcher.
- **Single deduped unlinked-child notice:** Rendered once cleanly when `linkedChildren.length === 0`.

### 2.3 Role-Aware `/join/:slug` Step 2 & FERPA-Safe Parent Linking
- Step 2 displays an **"I'm a Student-Athlete"** vs. **"I'm a Parent / Guardian"** toggle whenever joining a team via `/join/:slug` or team code.
- **Parent Path:** Enters Parent Name + Student's Name (skips DOB, Strava, and athlete weight controls).
  - If the parent's verified sign-in email matches an active student's `parentGuardianEmail` or `guardians[].email`, `resolveLinkedChildMembershipIds` **auto-links immediately**.
  - Otherwise enrolls as `PARENT_FOLLOWER` with `pendingChildName` — unlocking team schedule, bus times, weather alerts, and Fan Stopwatch immediately while queuing a **1-click Coach Approve Link** action in the Coach Roster.
- **Athlete Path:** Confirms Name, Birth Month/Year (COPPA `<13` hard block & U18 SafeSport lock), optional Grade + Event Group (auto-hidden on XC-only teams), and Parent Email.

## 3. Data, Security & Compliance Constraints
- `TeamMembershipRecord.pendingChildName?: string` (sanitized, max 80 chars, stored on `PARENT_FOLLOWER` memberships only when unlinked).
- **FERPA Guardrail:** Unverified parents typing a student's name NEVER gain access to minor splits, medical/RTP, RSVPs, or SafeSport CC threads until either their verified email already matches the student's guardian record OR a verified team coach (`HEAD_COACH` / `ASSISTANT_COACH` / `ORG_ADMIN`) explicitly approves the link via `POST /api/teams/:teamId/members/:membershipId/approve-parent-link`.
- Never downgrade an existing staff member or coach if they test `/join` with `joinRole: 'PARENT_FOLLOWER'`.

## 4. Acceptance Criteria
- Unit tests (`tests/athleteAndParentSimplification.test.ts`): Parent QR join with verified email auto-link, unverified parent QR join creating `PARENT_FOLLOWER` with `pendingChildName` and zero minor PII leakage, Coach 1-click approve endpoint linking guardian email + clearing `pendingChildName`, and RBAC rejection for non-staff callers.
- E2E tests (`e2e/athleteAndParentSimplification.spec.ts`): Practice-First School Athlete Home + Training tab (desktop `1440px` + mobile `390px`), XC-only Athlete/Parent copy hygiene, Parent Family Hub unified alerts + deduped unlinked notice + `Message Coach` button, and `/join` Athlete vs. Parent toggle.
