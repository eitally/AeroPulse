# MeetReady Feature Specifications

Short, single-topic specs live here in Git so contributors and agents can read accepted product requirements without digging through chat transcripts.

## Spec Index

| Spec | Linear Epic | Status | Summary |
| :--- | :--- | :--- | :--- |
| [Coach Simplification, Team Events & Unified Comms](coach-simplification-and-team-comms.md) | `MEE-8` / `MEE-9` | **Shipped** | Unified `TeamEvent` spine, 5-tab Coach Workspace, Family Hub, timed `.ics`, Unified Comms Hub, Push→Email fallback, offline Dexie outbox, Curated Albums & FERPA guardrails. |
| [Delegated Race Timing & External Meet Interop](delegated-timing-and-meet-interop.md) | `MEE-7` | **Shipped** | Zero-PII `/time` delegated timing passes, coach approval queue, `EXTERNAL_MEET` vs. `HOST_DUAL_MEET` seeding rules, and 3-layer FAT / Hand-Timed / Watch reconciliation. |
| [GTM Positioning, Pricing & Coach Research](gtm-and-coach-research.md) | `GTM / Brand` | **Active Reference** | Track & XC market positioning, flat-rate pricing, FERPA zero-pixel attribution red line, print/merch fabrication specs, competitive moat, and coach/athlete field research guardrails. |
| [Pre-Launch Expert Panel Review](pre-launch-expert-panel-review.md) | `MEE-33` | **Shipped** | 5-expert adversarial pre-launch review (Coach, Athlete/Parent/Fan, Design/WCAG AA, Competitive/Procurement, Security/Reliability) with prioritized P0/P1/P2 findings, 4-wave remediation roadmap, and launch decisions (resolved in `78d32ce`). |
| [Go/No-Go Panel & Novel Desktop Web UI](go-nogo-panel-and-novel-web-ui.md) | `MEE-34` | **Done** | Post-`MEE-33` 4-expert Go/No-Go re-audit (**Unconditional GO** after `6ab25e3`) and 4 novel desktop web UI design paradigms (*The Stadium Table*, *The Olympic Monograph*, *Chrono-Deck*, *Horizon Studio*, plus Option E Hybrid). |
| [Signature Desktop Architecture (Option E)](signature-desktop-option-e.md) | `MEE-35` | **Shipped** | MeetReady Signature Desktop (`>= 1024px`): Monograph broadsheet hairlines, Horizon Season Bar & Live Dossier Rail, Stadium Oval Staging Canvas + `⌘K` Starter's Box, Boarding Ribbon, and Chrono-Deck Tape-Scrub Replay. |
| [Universal Meet Companion & Option E 6-Expert Review](universal-meet-and-option-e-panel-review.md) | `MEE-36` | **Shipped** | 6-expert panel (adding Live Timing/FAT Co & Opposing Away Team Coach/Athletes/Parents) auditing `9f3d07a` + phased Universal Meet Companion (`/meet/:slug`), FinishLynx `.evt`/`.lif`/`.lff`, Weather/Lightning & Volunteer Field Passes (`8d217b1`, `14f0a10`). |
| [Meet Planner Simplification](meet-planner-simplification.md) | `MEE-37` | **Shipped** | 100% full-width 3-step Meet Planner (`Roster & Events` → `Heats & Lanes / Race Sheets` → `Review & Publish`), slide-over Calendar Drawer, per-athlete Eligible Meet Events, XC Varsity Top-7 buckets, open heat-sheet reconciliation, and staff-driven readiness. |
| [XC-First Program Mode & Fall XC → Track Handoff](xc-first-program-and-track-handoff.md) | `MEE-38` | **Shipped** | Explicit `programDiscipline` (`CROSS_COUNTRY` / `TRACK_FIELD` / `XC_AND_TRACK`), 2-step XC onboarding with custom colors/logo, zero-clutter XC-only Coach workspace, Co-Head Coach governance, and batch-friendly Fall XC → Spring Track handoff wizard. |
| [Athlete & Parent Experience Simplification](athlete-and-parent-experience-simplification.md) | `MEE-39` | **Shipped** | Practice-First School Athlete Home + deduplicated Training tab, editorial Parent Family Hub with Coach Chat & unified alerts, multi-sibling linking (`MEE-40`), XC-only Athlete/Parent copy hygiene, and role-aware `/join` onboarding (`8b4f43a`, `139ffa4`). |
| [Post-Workout Review Studio, Inline Compare & Progress Hub](post-workout-review-and-progress-studio.md) | `Core UX` | **Implementing** | High-density Review Studio (Layout A mobile + B desktop), diverging splits, inline overlay compare, segments history, expandable split map, Progress & Summary hub in Trends, and near-real-time Strava/Garmin ingestion. |
| [Today View v6 Redesign & Athlete Onboarding](today-redesign-and-athlete-onboarding.md) | `MEE-41` | **Shipped** | Unified 2-tab `Plan \| Post-Session` Today cockpit (auto-opens Post-Session after workouts), drag-and-drop Workout Editor with per-zone paces, Strava-style square map + zones + segments + 1–10 RPE + Share Card, full-width mobile, background auto-sync, Athletic.net onboarding import, Clean-Room AI context, and role-aware first-login tooltip tour. |
| [Native Mobile Architecture & Engineering Plan (iOS & Android)](native-mobile-apps-plan.md) | `Mobile` | **Approved Blueprint** | Capacitor 7 + 4 Swift/Kotlin native plugins (`SecureAuth`, `Health`, `Trackside`, `Ble`), `@meetready/core` extraction (`28,333` portable LOC), Bearer/PKCE auth, HealthKit/Health Connect, iOS Live Activities + Android Foreground Service + volume-button splits, APNs HTTP/2 + FCM v1, SQLite offline sync, App Store/Play compliance, and 16-week roadmap. |
| [Dual-Track GTM & CMO Marketing Launch Plan](gtm-marketing-launch-plan.md) | `GTM / CMO` | **Approved Playbook** | Dual-track B2B Schools/ADs + B2C Individual Athletes positioning, Meet Day Companion QR flywheel, District AD procurement funnel, Elliot's ready-to-order Meet-Day Apparel & Merch Kit specs, Google Ads keyword/RSA/budget blueprint, and strict FERPA/COPPA/NDPA ad-tech firewall. |
| [Wearable Partner Activation Runbook](../runbooks/wearable-partner-activation.md) | `MEE-19` | **Ready** | Copy-paste OAuth/PKCE & webhook setup for Intervals.icu, Wahoo, Polar, Garmin & COROS + fail-closed webhook signature/token verification. |
| [Trademark Class 25 Clearance & Lockup Brief](trademark-class25-clearance-brief.md) | `Brand / Legal` | **Ready** | USPTO Classes `025`/`009`/`042` clearance screening (Melin, TravisMathew, Marmot, Mizuno, Merrell), design search codes, and mandatory `M · MeetReady` headwear lockup rules. |
| Independent Athlete 10/10 Upgrade (Waves 1–4) | `Independent` | **Shipped** | Today Adaptive Cockpit, coherent Run/Swap preview, Live Conditions Pacing + Hydration, 1-click `Pro \| Plain` mode, Critical Speed / monotonic curve fixes & security hardening (`6056849`–`8df3f91`). |
| [Athlete Retrospective & Long-Term Observatory](athlete-retrospective-observatory.md) | `Core UX` | **Implementing** | Open-broadsheet 4-lens Retrospective hub, rolling trailing ghosts, 52-week mosaic w/ hover & Day/Week/Month drilldown, All-Time + 12-Mo PR depth, watchless official marks, dual-lens VDOT/aerobic progression, 90d Peak Blueprint, Cohort Clusters & Virtualized Ledger, Track Laps/Territory/Placements/Cross-Sport highlights, 3 Monograph editions, and Clean-Room `/athlete/:handle` Option C. |

---

## Feature Spec Template (`80–150` lines)

```markdown
# Feature Title (MEE-XX)

**Status:** Draft | Approved | Shipped | **Linear:** MEE-XX

## 1. Context & Problem
Why this exists and who hits the friction today.

## 2. User Flows & UI Contract
Primary athlete/coach/parent flows and mobile (`390px`) / desktop (`1440px`) layout expectations.

## 3. Data, Security & Compliance Constraints
Schema changes, RBAC boundaries, SafeSport MAAPP / FERPA / COPPA rules, Clean-Room AI exclusions, and bundle impact.

## 4. Acceptance Criteria
Testable checkpoints for Vitest and CI-parity Playwright E2E.
```
