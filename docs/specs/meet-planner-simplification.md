# Meet Planner Simplification & Sport-Aware 3-Step Workflow

**Status:** Approved & In Implementation  
**Date:** 2026-12-02  
**Owner:** MeetReady Product & Engineering

---

## 1. Problem Statement

The legacy Meet Planning workspace stacked **three levels of nested tabs** (`Meet Planning` -> `Entries | Stadium Staging | Relays | Logistics` -> `Entries | Schedule | Track Heats | Field Flights`), forced coaches to enter athletes one dropdown at a time, hid the preferred Month Calendar + simple `+ Add Meet` form behind an unintuitive `SeasonHorizonBar`, surfaced an exposed `Saved Meet Packets (+ New Packet)` concept that conflicted with the selected meet, and locked publishing behind 7 anonymous hardcoded area checkboxes regardless of staff size or sport.

MeetReady is a **lightweight team operations companion** alongside canonical meet execution engines (Hy-Tek, Athletic.net, FinishLynx), not a replacement for them. Planning a meet should take minutes, adapt to both Track & Field and Cross Country, and make assistant coach handoffs unmistakable.

---

## 2. Core Architectural Decisions

1. **100% Full-Width Shell + Slide-Over Calendar Drawer (No `SeasonHorizonBar`):**
   - Remove `SeasonHorizonBar` from Meet Planning completely.
   - Top header holds a **Meet Switcher dropdown**, a **`Calendar & Schedule`** button (opens a crisp slide-over drawer containing `CoachMeetOnlyCalendarRail` with Month Calendar, Meet List, and the simple `+ Add Meet` form), and a direct **`+ Add Meet`** trigger.
2. **1 Meet = 1 Auto-Saved Lineup (Retire "Packets" from UI):**
   - Remove the `Saved Meet Packets` dropdown and standalone `Save Entries` button from the planning workflow.
   - Every entry/heat edit auto-saves locally and syncs to the meet's canonical packet automatically, surfacing a quiet status indicator (`Draft saved` / `Unpublished changes` / `Published ✓`).
   - One single **`Publish to Team`** button in Step 3 publishes the lineup to athletes, families, and the Meet Day console.
3. **Linear 3-Step Flow (Sport-Aware: Track & Field vs. Cross Country):**
   - **Step 1 — Roster & Events:**
     - **Profile-Mapped Eligible Events (`TeamMembershipRecord.eligibleEventCodes`):** Every athlete profile stores default events (auto-inferred from `eventGroup`, editable in `TeamRosterMemberModal` or inline).
     - **Track & Field (`By Athlete | By Event` + `Copy from Last Meet`):**
       - *By Athlete:* Eligible roster (RSVP Going prioritized, injured/OUT athletes locked) with 1-click chips for profile events + `+ Exception` cross-over picker + inline 4-leg Relay builder + live NFHS 4-event compliance check.
       - *By Event:* Profile-eligible athletes auto-listed at the top for 1-tap toggle, plus `+ Add Exception Athlete` for cross-overs.
     - **Cross Country (`meetSportMode === 'CROSS_COUNTRY'`):** Clean `Varsity (Top 7) | JV | Frosh/Soph` race buckets with 1-click promote/demote controls for moving 5th-7th runners week-to-week.
     - **Tied Assistant Coach Handoff:** Scoped event coaches see a prominent **"Submit [Area] Entries to Head Coach ✓"** action directly in Step 1.
   - **Step 2 — Heats & Lanes (or Starting Boxes for XC):**
     - Clear companion notice noting Hy-Tek / Athletic.net / FinishLynx as canonical meet timing sources.
     - **Paste / Import Canonical Heat Sheet** available on **both Away and Home meets**.
     - **Open Reconciliation Review Queue** (never collapsed) surfacing:
       1. Spelling / fuzzy roster matches (1-click link),
       2. JV <-> Varsity division/race moves (1-click accept),
       3. Walk-ons / unmatched team lines (1-click add as walk-on or ignore opponent),
       4. Entered athletes missing from the pasted heat sheet.
     - Home/Dual meets retain 1-click **Auto-Seed Heats & Flights** + optional **`Visual 400m Oval`** toggle (`StadiumStagingCanvas`).
   - **Step 3 — Review, Logistics & Publish:**
     - **Staff-Driven Readiness Table:** Displays only areas that have an assigned staff coach or active entries, showing **Area, Assigned Coach, Entry Count, Warnings, and Status (`Submitted ✓` vs. `Waiting on Coach X`)** with 1-click jump to edit.
     - **Frictionless Head Coach Publish:** Head Coach can always click **`Publish to Team`** directly, showing a clear soft warning if an assigned assistant has not submitted yet (no hard lock or override dance).
     - Integrated **Bus, Travel, Live Timing Link & RSVPs** (`CoachMeetLogisticsPanel`) plus `Print Heat Sheet` and `.HY3` / Athletic.net exports.

---

## 3. Data & Bundle Invariants

- **Types:** `TeamMembershipRecord.eligibleEventCodes?: string[]` (`src/types/team.ts`) and `TeamEventRecord.meetSportMode?: 'TRACK_FIELD' | 'CROSS_COUNTRY'` (`src/types/commsAndEvents.ts`), persisted in `server/teamStoreCore.ts`, `server/teamEventsService.ts`, and `server/routers/team/rosterAndLifecycleRouter.ts`.
- **Bundle & Precache:** Step 1/2/3 planner modules live in `src/components/coach/planner/` as lazy chunks listed in `vite.config.ts` `workbox.globIgnores`, keeping critical initial load `<= 290 KB` gzip and PWA precache `<= 1,800 KB` raw with `0` broken closure edges.
- **Safety:** Injured (`OUT`) athletes remain locked from meet entry; NFHS 4-event limit and SafeSport/FERPA guardrails remain enforced.
