# Trademark Class 25 Clearance & Lockup Brief (`MeetReady` Stylized `M` Monogram)

- **Status:** Legal Clearance Brief Ready for Counsel / USPTO TEAS Plus Filing
- **Scope:** Primary brand mark (`MeetReady`), Stylized Lane-Split Double-Chevron `M` Monogram, and Apparel / Headwear SKUs in [`src/data/merchCatalog.ts`](../../src/data/merchCatalog.ts)

---

## 1. Competitive Clearance Findings (Classes `025`, `009`, `042`)

Web & brand clearance screening for stylized geometric `"M"` monograms in athletic apparel, headwear, and sports timing software highlighted the following prior marks to distinguish cleanly:

1. **Melin (`Alohat, LLC`) — USPTO Class 25 Headwear Priority Watch**
   - Melin holds active USPTO registrations in **Class 25** (hats, caps, athletic apparel) for a stylized three-pillar geometric `"M"` monogram as well as distinctive headwear trim/emblem placements (front-panel rubberized/metallic badges, interior crown taping, and visor under-brim stamps).
   - **Clearance Risk:** High if an isolated `"M"` glyph is placed solo on the front panel of a cap or visor without the accompanying `MeetReady` wordmark.
   - **Design Mitigation:** MeetReady enforces `requiresWordmarkLockup: true` on `MR-CAP-03` (Starter Cap) and `MR-VIS-04` (Meet Official Visor). Both headwear SKUs require the horizontal `M · MeetReady` lockup rather than an isolated `"M"` monogram badge.

2. **TravisMathew (`TravisMathew, LLC`) — Class 25 Golf & Lifestyle Apparel**
   - Uses an angular intertwined `TM` / overlapping double-peak `"M"` monogram on chests, left sleeves, and cap crowns.
   - **Clearance Distinction:** MeetReady's mark is a symmetrical twin-track running-lane chevron (`M`) with chamfered `2px` inner lane stripes in Mondo Clay (`#B83A24`) + Track Asphalt (`#121413`), never an overlapping cursive or single-weight script `TM`.

3. **Marmot Mountain, LLC — Class 25 Outerwear & Packs**
   - Circular/arc double-peak `"M"` mountain glyph with rounded terminals.
   - **Clearance Distinction:** MeetReady uses sharp 12-degree forward-leaning track-lane uprights with flat track-kerb horizontal terminals.

4. **Mizuno Corporation — Class 25 Footwear & Track Apparel (`RunBird`)**
   - Sweeping continuous dynamic stroke ribbon (`RunBird`), not a serifed or block letter `M`. Low confusion risk with `M · MeetReady`.

5. **Wolverine Outdoors / Merrell — Class 25 Trail Footwear & Caps**
   - Condensed triangle/mountain `"M"` mark in outdoor trail contexts. Avoid placing solo `"M"` inside a circular badge on knit beanies or trail caps.

---

## 2. Mandatory Product Lockup Rules (`requiresWordmarkLockup`)

| SKU Category | Example SKUs | Placement Rule | Rationale |
| :--- | :--- | :--- | :--- |
| **Headwear (Caps & Visors)** | `MR-CAP-03`, `MR-VIS-04` | **Horizontal Lockup Only (`M · MeetReady`)** | Mitigates Class 25 ornamental/monogram likelihood-of-confusion against Melin & TravisMathew standalone `M` headwear emblems. |
| **Chest / Sleeve Apparel** | `MR-TEE-01`, `MR-QZ-02` | Left-chest embroidery paired with `MeetReady` wordmark or back QR + slogan (`EVERY SPLIT. ZERO WATCHES.`) | Establishes clear composite source-identifier commercial impression (`M + MeetReady`). |
| **Event Collateral & Stickers** | `MR-BNR-05`, `MR-KIT-06` | Composite lockup + canonical URL (`meetready.app/meet`, `meetready.app/sticker`) | Reinforces Class 009/042 sports timing software provenance. |

---

## 3. USPTO TESS / Trademark Search Queries & Design Search Codes

Run these exact queries in **USPTO Trademark Search** (`tmsearch.uspto.gov`) prior to filing:

- **Wordmark Search (All Classes):**
  - `("MeetReady" OR "Meet Ready")[COMB]` — check Classes `009`, `025`, `041`, `042`.
- **Combined Class 025 Stylized `M` Design Query:**
  - `IC:(025) AND (270305[DC] OR 260521[DC] OR 261709[DC]) AND (M)[COMB]`
- **USPTO Design Search Codes to Clear:**
  - `27.03.05` — Letters or numerals forming geometrical figures / ribbons / stripes
  - `26.05.21` — Shaded triangles / chevrons
  - `26.17.09` — Curved or angled bands / stripes representing lanes or tracks

---

## 4. TEAS Plus Filing Checklist & Specimen Notes

- [ ] **Class 009 (Downloadable / PWA Timing Software):** Track timing stopwatch, split recording, and telemetry visualization web/mobile software (`use in commerce` specimen: live production screenshot of `https://meetready.app` stopwatch & check-in console showing download/PWA install cue).
- [ ] **Class 042 (SaaS Athletic Analytics & Coach Platform):** Cloud hosting of non-downloadable software for team training blocks, meet pacing, and physiological load tracking (`specimen`: live team workout builder & analytics page with `MeetReady` header).
- [ ] **Class 025 (`Intent-to-Use §1(b)` -> Statement of Use on First Shipment):** `M · MeetReady` lockup tees, quarter-zips, windbreakers, and caps (`specimen`: high-resolution woven neck label + hangtag photograph + live `/merch` e-commerce page with `Add to order` / white-label checkout button).
- [ ] **Keep Solo `M` Out of Ornamentation-Only Refusals:** Avoid oversized solo `M` chest prints as pure front-of-shirt decoration; anchor the mark on woven neck tags (`Apliiq` private label), left-chest crests with `MeetReady`, and `/merch` product pages.
