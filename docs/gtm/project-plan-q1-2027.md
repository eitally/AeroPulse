# MeetReady Q1 2027 GTM Project Plan (Jan to Mar 2027)

**Interactive Kanban, Calendar & Outreach Command Center:** Open [`docs/gtm/gtm-command-center.html`](./gtm-command-center.html) directly in Chrome or Safari (works offline, saves your progress locally in your browser, includes 1-click copy for every post/email, embedded previews + download links for all 22 assets, and 1-click CSV export for Metricool/Buffer and GMass/YAMM).

---

## Phase 0: Pre-Launch Automation & Ops Setup (Dec 26 to Jan 3 | ~2.5 Hours Total)

Complete these one-time setup tasks once so weekly execution drops to **~90 to 110 minutes/week**:

- [ ] **0.1 Real-Device Smoke Test (15 min):** Test `https://meetready.app` on iPhone & Android (Magic Link, Google, Strava, PWA Add to Home Screen, offline Stopwatch in Airplane Mode, and incognito Meet Companion).
- [ ] **0.2 Turn On Sentry Production Alerts (10 min):** Add `SENTRY_DSN` in Vercel Production Environment Variables and redeploy (`npm run check:prod`).
- [ ] **0.3 Verify Inbound Mail & Procurement PDFs (15 min):** Send test emails to `procurement@meetready.app`, `privacy@meetready.app`, and `support@meetready.app`; keep countersigned IRS W-9 + CA SDPC NDPA PDFs in one desktop folder.
- [ ] **0.4 Connect Free Social Scheduler (15 min):** Create free **Metricool** (`metricool.com`) or **Buffer** (`buffer.com`) account, connect LinkedIn + Instagram (`@meetready.app`), and bulk-import [`marketing-calendar-q1-2027.csv`](./marketing-calendar-q1-2027.csv).
- [ ] **0.5 Configure Dedicated Coach Outreach Mail Merge (20 min):** Open [`ca-cif-starter-prospect-list.csv`](./ca-cif-starter-prospect-list.csv) in Google Sheets, connect **GMass** or **Yet Another Mail Merge (YAMM)** on a dedicated founder outreach inbox (never Resend `auth@meetready.app`), and load Email 1 + automatic Day-5 non-reply bump.
- [ ] **0.6 Set Up Zero-Scroll Community Alerts (8 min):** Add 12 Reddit keywords in **F5Bot** (`f5bot.com`) and 2 California clinic alerts in **Google Alerts**.
- [ ] **0.7 Launch Strava Club & Order Physical Print Masters (30 min):** Create the free **MeetReady Track & Endurance Club** on Strava; order 100 copies of `print-clinic-flyer-5.5x8.5.png` (14pt matte) and 100 die-cut 3"x3" stickers (`print-sticker-front-3x3.png` + `print-sticker-liner-back-3x3.png`).
- [ ] **0.8 Schedule Weekly Antigravity Prep Brief (5 min):** Run `/schedule` in Antigravity for Sunday 8:00 AM PST to auto-generate your Monday Action Brief.

---

## Phase 1: Preseason Setup & Clinics (Weeks 1 to 4 | Jan 4 to Jan 31)
**Goal:** 60 CA CIF Coaches & ADs contacted, 150+ live demo sessions, **3 to 5 Founding Teams**, 50+ Individual Athletes.

- **W01 (Jan 4 to 10):** Launch 5-slide Coach Carousel, LinkedIn Coach & AD Compliance posts, Individual Athlete Bone Load card, `r/trackandfield` builder post, Strava Club launch, and **CA CIF Batch #1 (10 CCS Bay Area schools)**.
- **W02 (Jan 11 to 17):** Stopwatch hero, Pace Pod shorthand workflow, Facebook Coach Groups clipboard tips, clinic flyer print order, and **CA CIF Batch #2 (10 NCS East/North Bay schools)** + Day-5 Batch #1 bumps.
- **W03 (Jan 18 to 24):** Whole-Program Field Events push, `r/AdvancedRunning` Dual-Engine Bone Load breakdown, **CA CIF Batch #3 (10 CIF-SS/CS/SJS anchors)**, and first CA clinic flyer drop.
- **W04 (Jan 25 to 31):** AD & CA SDPC NDPA compliance push, SafeSport Parent-CC checklist in Facebook groups, Month 1 Founding Season recap, and **CA CIF Batch #4 (10 CIF-SS schools)**.

---

## Phase 2: Roster Launch, Time Trials & Interop (Weeks 5 to 8 | Feb 1 to Feb 28)
**Goal:** 120 Coaches & ADs contacted, 450+ live demo sessions, **8 to 14 Founding Teams**, 150+ Individual Athletes, 5 live meets.

- **W05 (Feb 1 to 7):** Zero-Code Email Auto-Matching push, `r/CrossCountry` large-roster pace pods post, Athletic Trainer RBAC LinkedIn card, Individual Athlete 5-slide Track Asphalt carousel, and **Batch #5 (CIF-SS & San Diego)**.
- **W06 (Feb 8 to 14):** Injury triage & return-to-play week, Morning Workout Morph card, **Batch #6 (Oregon OSAA & Washington WIAA + CA ADs)**, and first founding team time-trial support.
- **W07 (Feb 15 to 21):** Hy-Tek / Athletic.net / FinishLynx sync week, `r/trackandfield` free FinishLynx `.evt` parser post (`/meet/new`), and parent Saturday heat sheet card.
- **W08 (Feb 22 to 28):** Opening dual meets, bleacher Fan Stopwatch split-card loop, 4-up printed clipboard viral QR (`/go/clipboard`), and Month 2 milestone update.

---

## Phase 3: Opening Invitationals & Viral Flywheel (Weeks 9 to 12 | Mar 1 to Mar 28)
**Goal:** 180 Coaches & ADs contacted, 1,000+ live demo sessions, **10 to 25 Founding Teams**, 250 to 500+ Individual Athletes, 15+ live Saturday meets, 12+ district PO packets requested.

- **W09 (Mar 1 to 7):** First big 30-school Saturday invitationals, offline stadium cell-collapse messaging, warm follow-up to opposing coaches spotted at Week 8 meets.
- **W10 (Mar 8 to 14):** Delegated volunteer field-official passes, Founding Coach spotlight, `r/AdvancedRunning` free Intervals.icu / TrainingPeaks comparison, and coaches hospitality table flyer drop.
- **W11 (Mar 15 to 21):** School Athlete experience & Family Hub week, U18 SafeSport weight shield & FERPA photo opt-out LinkedIn post, mid-season ASB budget outreach.
- **W12 (Mar 22 to 28):** Q1 Founding Season retrospective, convert active Founding Coaches to Fall XC + 2027-28 `$250/yr` school POs, ask each happy coach for 1 league peer intro, and audit vanity URL conversion stats.
