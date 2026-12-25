# MeetReady Founder Marketing Automation Stack (Low-Time, Bootstrapped, FERPA-Safe)

**Goal:** Cut your weekly GTM execution time from **4.0 hours/week down to ~90 to 120 minutes/week** while spending **`$0` to `$25/month`**, with **zero third-party tracking pixels** anywhere on student or app routes.

---

## 1. The Recommended `$0/mo` Core Automation Stack (Start Here)

You do not need an expensive HubSpot or enterprise marketing suite. Five lightweight tools automate 80% of the repetitive clicking:

| Job | Best Tool | Cost | Time Saved / Week | Setup Time |
| :--- | :--- | :---: | :---: | :---: |
| **Instagram & LinkedIn Batch Scheduling** | **Metricool (Free)** or **Buffer (Free)** + native Meta Business Suite | `$0/mo` | ~45 min/wk | 15 min |
| **CA CIF Coach & AD Personalized Email + Auto-Follow-Up** | **Google Sheets + GMass** (or **YAMM**) in Gmail | `$0` to `$25/mo` | ~60 min/wk | 20 min |
| **Zero-Scroll Reddit Keyword Listening** | **F5Bot** (instant email alerts on high-intent Reddit threads) | `$0/mo` | ~45 min/wk | 5 min |
| **CA Track Clinics & CIF News Alerts** | **Google Alerts** | `$0/mo` | ~15 min/wk | 3 min |
| **Weekly Planning, Copy & Funnel Audit** | **Antigravity `/schedule` Weekly Automation** | Included | ~45 min/wk | 5 min |

---

## 2. Exact Setup Blueprint by Workflow

### A. Social Media Scheduling (Bulk-Load a Full Month in 20 Minutes)
- **Best Pick: Metricool Free (`$0/mo` for 1 brand) or Buffer Free (`$0/mo` up to 3 channels).**
  - Connect **LinkedIn** (personal founder profile + MeetReady Company Page) and **Instagram** (`@meetready.app`).
  - Upload [`docs/gtm/marketing-calendar-q1-2027.csv`](./marketing-calendar-q1-2027.csv) (or batch-queue 4 weeks of posts on the first Sunday of each month) using the 22 pre-rendered PNGs in [`docs/gtm/assets/`](./assets/).
  - **LinkedIn Tip:** Schedule the main post with the image cleanly attached, and drop the link (`https://meetready.app/demo` or `/ad`) in the post footer or first comment.
  - **Instagram Tip:** Schedule 4:5 Feed posts and 5-slide Carousels through Meta Business Suite (`$0`) or Metricool (`$0`). Post 9:16 Stories natively on Saturday morning so you can tap in a live clickable Link Sticker (`meetready.app/demo` or `meetready.app/meet/new`) and Poll Sticker.

### B. Direct CA CIF Coach & AD Email Automation (Protect Your Transactional Domain!)
> **Critical Deliverability Rule:** **NEVER** send cold coach outreach through your production Resend transactional API (`auth@meetready.app` / `teams@meetready.app`). A single spam complaint on a cold email can hurt inbox placement for real Magic Link sign-in emails!

- **Safe Setup (20 minutes):**
  1. Send personal cold outreach from a dedicated founder inbox (either a secondary domain like `elliot@getmeetready.com` or your regular personal Gmail workspace with proper SPF/DKIM), replying directly like a human coach/founder.
  2. Open [`docs/gtm/ca-cif-starter-prospect-list.csv`](./ca-cif-starter-prospect-list.csv) in **Google Sheets**.
  3. Install **GMass** (`$25/mo` standard, or **Yet Another Mail Merge / YAMM** free up to 50 emails/day).
  4. Configure **1 automatic Day-5 follow-up** that sends **ONLY if the recipient has not replied** (using Email 2 from `ready-to-post-copy-bank.md`).
  5. Schedule batches to drip out slowly (**Tuesday 8:15 AM PST**, 1 email every 90 seconds, max 15/week). That looks 100% human to school district Exchange/Google Workspace filters and takes **under 15 minutes a week** once loaded!

### C. Zero-Scroll Community Monitoring (Never Waste Hours Browsing Reddit or Facebook)
Instead of checking Reddit every day hoping to spot a relevant thread, let **F5Bot (`https://f5bot.com`, `$0/mo`)** email you the exact second someone asks a question MeetReady solves:
- **Coach & Meet-Day Keywords to Monitor on Reddit (`r/trackandfield`, `r/CrossCountry`, `r/trackandfieldcoaches`):**
  - `"track stopwatch"`
  - `"multi-runner stopwatch"`
  - `"FinishLynx"`
  - `"Hy-Tek"`
  - `"Athletic.net"`
  - `"TeamSnap track"`
  - `"pace pods"`
  - `"high school track app"`
- **Individual Athlete Keywords to Monitor (`r/AdvancedRunning`, `r/running`, `r/cycling`, `r/triathlon`):**
  - `"intervals.icu"`
  - `"TrainingPeaks alternative"`
  - `"bone stress"` / `"tibial stress"`
  - `"orthopedic load"`
  - `"heat adjusted pace"`
- When an alert hits your inbox, spend **3 minutes** writing a genuinely helpful answer (with zero sales pitch; mention MeetReady only when it directly answers their question).
- Pair with **Google Alerts (`$0`)** for `"California track and field clinic" 2027` and `"CIF track coaches clinic"` so you never miss a local clinic flyer drop.

### D. Zero-Admin Pipeline & Product-Led Triggers (`$0/mo`)
- **Simple CRM:** Keep everything in ONE Google Sheet with 2 tabs:
  - Tab 1: `CA CIF Prospects` (imported directly from `ca-cif-starter-prospect-list.csv`, add columns `Last Sent`, `Replied?`, `Demo Booked`, `Pilot Active`, `PO Year`).
  - Tab 2: `Weekly KPI Scorecard` (log every Saturday in 5 minutes: emails sent, replies, active founding teams, rostered athletes, solo signups).
- **Optional Future Upgrade (When Volume Grows):** Add a tiny server-side notification (via Resend to your founder inbox, zero third-party pixels!) whenever a new adult Coach creates a team on `https://meetready.app` so you can send a personal 2-line welcome email within 10 minutes of signup.

### E. Built-In Antigravity Weekly Automation (`/schedule`)
You can offload weekly prep directly to Antigravity using the **`/schedule`** slash command! Example recurring Sunday 8:00 AM automation prompt:
```text
Every Sunday at 8:00 AM, check MeetReady's docs/gtm/marketing-calendar-q1-2027.md for the upcoming week, run npm run check:prod to confirm live health, and generate a crisp 1-page Monday Action Brief listing: (1) this week's exact LinkedIn and Instagram posts with copy and asset filenames ready to schedule, (2) the next 10 California CIF coaches + 5 ADs to email on Tuesday, and (3) one tailored Reddit/Strava Club post draft for Thursday.
```

---

## 3. Your New ~2-Hour Automated Weekly Schedule

| Day | Time | Minutes | What You Actually Do |
| :--- | :--- | :---: | :--- |
| **1st Sunday of Month** | Morning | 30 min | Bulk-upload the full month's LinkedIn & IG posts + PNGs into Metricool/Buffer (`$0`). |
| **Every Tuesday** | 8:00 AM | 30 min | Review 15 rows in your Google Sheet (`ca-cif-starter-prospect-list.csv`) and click Send in GMass/YAMM (Day-5 follow-ups fire automatically!). |
| **Tue / Thu** | Anytime | 30 min | Reply to any F5Bot Reddit alerts, 2 Facebook Coach Group questions, and 3 LinkedIn comments from coaches/ADs. |
| **Saturday** | Morning | 20 min | Drop 1 Instagram Story (using pre-built 9:16 PNG + link sticker), check in with active founding coaches, and update your 5-line KPI tab. |
| **Total Ongoing** | | **~90 to 110 min/wk** | Zero daily scramble. 100% consistent execution all spring. |

---

## 4. What NOT to Automate (Keep These Human)
1. **Never auto-DM coaches on LinkedIn or Instagram:** High school coaches and Athletic Directors immediately block bot DMs. Keep LinkedIn replies and coach emails warm and personal.
2. **Never auto-post to Reddit or Facebook Coach Groups:** Moderators ban automated bots instantly. Use F5Bot to find threads automatically, then type a real human reply.
3. **Never add third-party ad pixels or link-shortener trackers on student pages:** Always link straight to `https://meetready.app/demo`, `/ad`, `/meet/new`, `/clinic`, or `/share` to stay 100% compliant with CA SDPC NDPA, FERPA, and COPPA.
