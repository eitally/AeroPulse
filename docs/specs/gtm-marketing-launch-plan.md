# MeetReady Dual-Track GTM & CMO Marketing Launch Plan (Teams & Individuals)

**Status:** Active Launch Playbook · **Canonical Brand:** `MeetReady` (`Golden Gate Strategies, LLC`)  
**Tagline:** `Faster teams. Safer seasons. Watchless.` · **Merch Slogan:** `EVERY SPLIT. ZERO WATCHES.`  
**Generated Campaign Assets:** Saved cleanly in conversation marketing artifacts (`mkt_01_apparel_tee_quarterzip` through `mkt_05_social_ad_athletes_square` + live HD `.webm` product tours).

---

## 1. Dual-Track Positioning Strategy (Teams vs. Individuals)

MeetReady wins by separating **front-door institutional distribution** from **precision individual endurance telemetry** while keeping one unified, ad-free platform:

| Dimension | Track A: **Teams, Track/XC Coaches & Athletic Directors (B2B)** | Track B: **Individual Runners, Cyclists & Triathletes (B2C)** |
| :--- | :--- | :--- |
| **Primary Wedge** | **"Track & Field + Cross Country First"** — works offline with zero mandatory student GPS watches (`70–85%` of HS athletes are watchless). | **"Quiet-Luxury 1Hz Endurance Lab"** — replaces legacy fitness app paywalls with superior load/durability/heat physics at `$0`. |
| **Landing Destination** | `/` (`#coach` / `?demo=1&sample=coach`), `/for-athletic-directors`, `/procurement`, `/merch` | `/` (`#for-individual-athletes`), `/share/workout?preset=8x400`, `/merch` |
| **Headline Value** | `0.01s` offline multi-runner stopwatch, 60s 4-up printable pace-pod clipboards, event-group workouts (sprints, hurdles, jumps, vault, throws, distance), Athletic.net/TFRRS/MileSplit roster reconciliation, Hy-Tek/FinishLynx interop, SafeSport MAAPP Guardian-CC (`403` enforcement). | Dual Cardio + 7d Bone/Tibial Impact PMC, Hadley heat/dewpoint VDOT curves, 400m Oval GPS Fusion Snap, Dynamic Race Predictors (`100m`–`Marathon`), Readiness Workout Morphing, `1Hz telemetry` across GPS watches & `.FIT`/`.GPX` archives. |
| **Pricing Architecture** | **`$0`** Students & Parents forever · **`$0`** Founding Season Pilot · **`$250/yr`** Flat High School PO · **`$1,200/yr`** Combined Collegiate M+W PO · **`$2,000/yr`** District Multi-School | **`$0` Forever** (zero ads, zero data monetization) |
| **Competitor Wedge** | *(Internal strategy only — never name competitors in external ads)* Beats team chat apps (adds timing + pace pods + SafeSport), result boards (adds daily coaching), and paid endurance suites (`$0` vs `$80–$135/yr`). | *(Internal strategy only — zero competitor names in customer-facing copy/creatives)* |

---

## 2. Meet Day Companion QR Viral Flywheel (`/meet/:slug`)

1. **Physical Capture (Zero App-Store Friction):** Coaches, opposing teams, and parents at invitationals scan the **`10×3ft` Fence Banner (`/meet`)**, **Elliot's Tee Back (`/tee`)**, **4-Up Clipboard Footer (`/go/clipboard`)**, or **Stadium Gate Poster (`/meet/:slug`)**.
2. **Instant Stadium Utility (`<15s`):** Visiting coaches filter heats by their school and launch `"Time This Heat"`; volunteer pit officials score jumps/throws offline via `/field-pass/:passCode`; families get live rolling-delay countdowns.
3. **Bus-Ride Share Loop:** Users export branded `1080×1350` PNG split cards (`"Unofficial · Hand-Timed"`).
4. **Pilot Conversion:** Contextual prompt for visiting schools (*"Coaching [School]? Keep season splits & pace pods free — $0 Founding Season Pilot"*) feeds directly into Athletic.net/TFRRS 3-minute setup (`/demo`), compounding across conference schedules.

---

## 3. District AD Procurement & Sales Outbound Playbook

1. **Self-Serve Compliance Pre-Clearance (`/for-athletic-directors` & `/procurement`):**
   - Print-ready 1-page AD brief (`#adPrintBtn`) + CA SDPC NDPA v1.0 Exhibit E, CA AB-1584, SOPIPA, HECVAT Lite, Sole-Source Justification, and `30-day` verified deletion SLA.
   - Zero third-party trackers on student routes (`https://meetready.app/subprocessors`).
2. **1-Business-Day AP Turnaround (`procurement@meetready.app`):** Attach signed IRS Form W-9 (`Golden Gate Strategies, LLC d/b/a MeetReady`), countersigned NDPA Exhibit E, and Sole-Source Letter.
3. **In-App Net-30 PO Generation (`TeamBillingAndPoModal.tsx`):** Generates instant printable Board/ASB PO packets; `DistrictAdOverviewModal.tsx` rolls multiple high schools up to a `DISTRICT_2000` (`$2,000/yr` flat) pitch once `>= 2` district schools run pilots.
4. **90-Day B2B Sales Targets:**
   - **800** coaches/ADs contacted → **190** sandbox demos / **55** calls → **55** active Founding Pilots (≥45% organic flywheel from meets/clipboards/tees) → **28** paid PO/Stripe accounts (**`$13,900` seasonal ARR** across `HS_250`, `COLLEGIATE_1200`, `DISTRICT_2000`).

*(Full 3-step email templates and 45-second cold call openers for HS/Collegiate Coaches and ADs mirror `docs/runbooks/procurement-templates/sole-source-and-ap-kit.md`.)*

---

## 4. Elliot's Meet-Day Apparel & Physical Merch Kit (Ready-to-Order Spec)

**Print Ink & Fabric Guardrails (`DESIGN.md`):**
- Track Asphalt `#121413` (`PMS Black 6 C`), Mondo Clay `#B83A24` (`PMS 7621 C`), Stadium Chalk `#F6F3EC` (`PMS Warm Gray 1 C` / `#FFFFFF`), Infield Pine `#1E4D36` (`PMS 3435 C`), Starter Volt `#D8FF2A` (**never print flat 4-color CMYK on paper** — convert paper volt accents to Mondo Clay; on dark tees use **Pantone 809 C fluorescent plastisol over white underbase**).
- **QR Rule:** Always dark `#121413` modules on solid matte `#FFFFFF` card (`>= 4-module` quiet zone, EC-M/Q) — never invert QR codes onto dark shirts or banners.

| Merch Item | Repo Vector Source | Vendor & Spec | Qty | Est. Budget |
| :--- | :--- | :--- | :---: | :---: |
| **Performance Track Tee (Black)** | `public/brand/meetready-gauge-symbol-dark.svg` (front chest `1.65"` NFHS compliant) + `public/brand/meetready-merch-tee-back.svg` (update w/ `EVERY SPLIT. ZERO WATCHES.` + `#FFFFFF` QR to `meetready.app/tee`) | **RushOrderTees / Local Screen Printer** (Sport-Tek ST350 / Next Level 6210; screen print w/ white underbase + PMS 809 C, skip DTG) | 15 | `$240–$330` |
| **Coach Quarter-Zip (Infield Pine / Asphalt)** | `public/brand/meetready-sticker-crest.svg` (`2.1"` left chest, `>=1.2mm` satin stitch) + `meetready-wordmark-dark.svg` (back yoke) | **Apliiq / Printful Private-Label** (custom woven neck label, Infield Pine `#1E4D36` / Track Asphalt `#121413`) | 3 | `$144–$186` |
| **Coach Caps & Sun Visors** | `public/brand/meetready-gauge-symbol-dark.svg` + `MeetReady` wordmark lockup | **Apliiq / Printful Embroidery** (structured crown & running visors, 2-thread flat embroidery) | 4 | `$88–$112` |
| **10ft × 3ft Fence Banner** | **Ready:** `public/brand/meetready-banner-10x3-qr-2x.png` (`2400×720`, QR -> `meetready.app/meet`) | **Signs.com / BannerBuzz** (**13oz 70/30 matte wind-slit mesh vinyl** + brass grommets) | 1 | `$75–$110` |
| **Die-Cut Stickers (w/ Back-Liner QR)** | `public/brand/meetready-sticker-crest-2x.png` + `meetready-sticker-mark-diecut-2x.png` (QR `meetready.app/sticker` on peel-off liner) | **Sticker Mule / StickerApp** (matte UV weatherproof vinyl, custom back-print) | 200 | `$90–$130` |
| **Laminated Clipboards & 14pt Cards** | `src/utils/teamQrHelper.ts` (4-up sheet -> `meetready.app/go/clipboard`) + `5.5"×8.5"` stuffer (`meetready.app/clinic` & `/ad`) | **Local Print Shop + 10mil Matte Pouches** (glare-free dry/wet erase in sun) | 75 | `$55–$90` |
| **Complete Founder Weekend Kit Total** | — | — | **22+ apparel / 276 print** | **`~$692–$958`** |

All vanity URLs (`/tee`, `/meet`, `/sticker`, `/go/clipboard`, `/clinic`, `/ad`, `/demo`, `/share`, `/merch`) are already mapped cleanly in `vercel.json` to first-party `sessionStorage` UTM parameters (`src/utils/attribution.ts`).

### Stylized `M` Logo Trademark & Brand Distinctiveness Audit
- **Melin** (USPTO Class 25 luxury performance headwear) uses a symmetrical **3-peak architectural geometric `M`** mounted on a heavy solid base. While distinct from MeetReady's double-chevron kinetic lane split (`meetready-gauge-symbol-*`), Class 25 headwear overlaps directly with Melin's core category.
- **TravisMathew**, **Marmot**, **Mizuno** (curved Runbird), and **Merrell** rely on stacked `TM` monograms, mountain peaks, organic ribbons, or text-led marks.
- **Brand Usage Guardrails:** Never stamp the standalone `M` icon solo on caps/visors/tees in retail or `/merch` listings — always lock the double-chevron `M` directly alongside the **`MeetReady` wordmark** (`M · MeetReady`) and preserve the two-tone diagonal lane split (`#B83A24` / `#D8FF2A` / `#FFFFFF`). Schedule formal USPTO Class 25 / Class 9 / Class 42 clearance search before scaling public retail headwear.

### White-Label Online Merch Catalog (`/merch`) & Recommended Fulfillment
MeetReady now ships a live public merch catalog at **`/merch`** (`src/components/MerchStorePage.tsx`, linked from landing & app footers) featuring curated coach and athlete gear with **zero third-party supplier branding**:
1. **Apliiq** *(Primary Pick — Apparel)*: True pure white-label cut-and-sew & private-label fulfillment (custom woven neck labels, hangtags, unbranded poly mailers, zero Apliiq receipts/packing slips).
2. **Printful** *(Secondary — Sublimated Singlets & Tech Tees)*: Supports custom inside-neck print labels, neutral packing slips (`MeetReady` return address), global POP, and seamless API order routing.
3. **Fourthwall** *(Optional Hosted Checkout Layer)*: Useful if `/merch` later delegates Stripe/tax remittance to an invisible headless storefront while keeping `MeetReady` domain & unboxing completely white-labeled. Avoid Cotton Bureau (prominent platform branding on tags and mailers).

---

## 5. Google Ads & Digital Demand-Gen Blueprint (Month 1–3)

### Campaign A — Coaches, Schools & Athletic Directors
- **Channels:** 80% Search + 20% YouTube (coach clinics / split tutorials).
- **Destinations:** `/?utm_source=google&utm_medium=cpc&utm_campaign=coach_search#coach` & `/for-athletic-directors`.
- **Ad Groups:** (1) `[track stopwatch app]`, `[multi runner stopwatch app]`, `"cross country timing app"`; (2) `"vdot pace calculator team"`, `"high school track team software"`; (3) `"meet day timing software"`, `"track split calculator"`, `"finishlynx lif viewer"`; (4) `"ferpa compliant sports team app"`, `"safesport team communication app"`.
- **Negatives:** `-cycling`, `-zwift`, `-bike`, `-garmin watch`, `-smartwatch`, `-apple watch`, `-triathlon`, `-weight loss`, `-nfl`, `-nba`, `-jobs`.
- **Top RSA Headlines (`<=30` chars):** `MeetReady — Track & XC App`, `0.01s Multi-Runner Stopwatch`, `Every Split. Zero Watches.`, `Free Founding Season Pilot`, `$250/Yr Flat High School PO`, `No Advertising. Ever.`

### Campaign B — Individual Endurance Athletes
- **Channels:** 60% Search + 25% Performance Max (`$1,500+` tier) + 15% YouTube.
- **Destinations:** `/?utm_source=google&utm_medium=cpc&utm_campaign=solo_endurance#for-individual-athletes` & `/share/workout?preset=8x400`.
- **Ad Groups:** (1) `[running analytics lab]`, `[free pmc fitness tracker]`, `[lactate threshold pace calculator]`; (2) `"bone impact load running"`, `"anaerobic speed reserve calculator"`, `"track gps lap correction"`, `"hadley heat running pace"`; (3) `"1hz fit file analyzer"`, `"cardio load analytics"`.
- **Negatives:** `-high school`, `-athletic director`, `-purchase order`, `-ferpa`.
- **Top RSA Headlines (`<=30` chars):** `MeetReady — Free Athlete Lab`, `1Hz Telemetry & Race Splits`, `Bone Impact & Cardio PMC`, `$0 Forever. Zero Subscriptions`, `Lab-Grade Physiology Tools`, `400m Track GPS Fusion Snap`.

### Budget Tiers & Target Unit Economics

| Tier | Allocation (Camp A / B) | Expected Coach Pilot CPA | Expected Solo Athlete CPA | Implied Paid HS PO CAC |
| :--- | :---: | :---: | :---: | :---: |
| **`$500/mo` Lean** | `$350` Search A / `$150` Search B | `$18–$32` (~11–19 pilots/mo) | `$4–$8` (~20–35 athletes/mo) | `~$110–$160` (`$250/yr` PO payback `<8 mos`) |
| **`$1,500/mo` Growth** | `$950` Camp A / `$550` Camp B | `$20–$35` (~27–45 pilots/mo) | `$5–$9` (~60–110 athletes/mo) | `$120–$175` |
| **`$3,500/mo` Scale** | `$2,100` Camp A / `$1,400` Camp B | `$24–$38` (~55–85 pilots/mo) | `$5–$10` (~140–250 athletes/mo) | `$135–$190` *(blended w/ Collegiate & District)* |

**Social & Community Execution Notes:**
- **In-App Browser Rule (`gtm-and-coach-research.md` §4):** IG/FB/TikTok WebViews block Google OAuth (`disallowed_useragent`); always link social CTAs to `/demo` or `/` where interactive preview + Email Magic Link work smoothly inside the WebView.
- **Organic Channels:** Trackside POV Reels/TikToks, **MeetReady Track & Endurance Club** weekly threshold challenges, and technical physiology breakdowns on `r/CrossCountry`, `r/trackandfield`, `r/AdvancedRunning`, `r/velo`, and coaching clinics.

---

## 6. STRICT FERPA / COPPA / CA SDPC NDPA Ad-Tech Privacy Firewall

To preserve `vercel.json`'s clean-room CSP and meet CA SDPC NDPA / FERPA / SOPIPA district procurement standards without compromise:

| Route Pattern | Third-Party Ad Pixels | Enforcement Mechanism |
| :--- | :--- | :--- |
| **`/join/*`, `/team/*`, `/share/*`, `/meet/:slug`, `/field-pass/*`, `/time/*`, `/?view=fan`** | **STRICTLY ZERO PIXELS (`0`)** | Hard URL-prefix/param denylist + strict CSP; zero remarketing or cookies. |
| **All Authenticated Workspace & Onboarding Routes (`Step 2–3`, `/api/*`, `isMinorUser: true`)** | **STRICTLY ZERO PIXELS (`0`)** | Zero third-party scripts loaded inside authenticated shell; first-party telemetry (`POST /api/analytics/event`) sends `credentials: 'omit'` and skips all `<18` / minor users. |
| **`/` (unauth, no student params), `/for-athletic-directors`, `/procurement`, `/docs/*`** | **Privacy-Safe Conversion Only** | Prefer **Server-Side / Enhanced-Privacy First-Party Conversion Reporting** (passing anonymized adult `gclid` stored strictly in `sessionStorage` on adult `COACH` / `ORG_ADMIN` `team_created` & `po_generated` events — zero third-party client pixels anywhere in the bundle). |
