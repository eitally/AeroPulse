# MeetReady Founding Season Pilot Order & California SDPC NDPA Exhibit E Packet (`MEE-18`)

> [!NOTE]
> Countersignable single-packet agreement covering a **`\$0` Founding Season Pilot** (Track, Field & Cross Country), **California Student Data Privacy Alliance (SDPC) NDPA v1.0 / CA AB-1584 / SOPIPA / FERPA School Official** Exhibit E privacy protections, and optional **Sole-Source Justification**. Print-ready version is live at [`https://meetready.app/procurement`](https://meetready.app/procurement).

---

## 1. `\$0` Founding Season Pilot Order Form (Zero Auto-Renewal)

| Item | Terms |
| :--- | :--- |
| **Provider / Payee** | **Golden Gate Strategies, LLC (d/b/a MeetReady)** (`procurement@meetready.app`) |
| **Participating School / District (LEA)** | `[School or District Legal Name]` |
| **Pilot Term** | `[Founding Track / XC Season Start Date]` through `[Season End Date]` |
| **Pilot Fee** | **`\$0.00` (Free Founding Season Pilot — no credit card required, zero automatic renewal)** |
| **Student & Parent Pricing** | **`\$0.00` forever** for all student-athletes, parents, guardians, and fans |
| **Optional Post-Pilot Institutional Renewal (Year 2+)** | **`\$250/year` flat** per High School or Youth/Community Club (`HS_250`), or **`\$2,000/year` flat** across every school in a District (`DISTRICT_2000`), billed only upon written LEA Purchase Order (Net-30) |

---

## 2. California SDPC NDPA v1.0 / AB-1584 / FERPA School Official Exhibit E General Offer of Privacy Terms

1. **FERPA School Official Designation & Ownership (34 CFR § 99.31(a)(1), CA Ed Code § 49073.1 / AB-1584, SOPIPA):**
   - Golden Gate Strategies, LLC (d/b/a MeetReady) operates strictly as a **"School Official"** performing institutional team management, timing, practice logistics, and injury/clearance coordination under the direct control of the LEA with respect to all Student Data.
   - All Student Data remains the exclusive property of the LEA and the student/parent. MeetReady sells **zero** ads, maintains **zero** third-party behavioral advertising or analytics pixels on authenticated student, parent, or coach routes, and never uses Student Data to train foundation or third-party AI models.
2. **Code-Enforced Youth Safeguarding Controls:**
   - **COPPA `<13` Hard Rejection:** Account registration enforces birth month/year checks and blocks users under age `13`.
   - **Verified U18 Consent & Quarantine:** Ages `13–17` and high school rosters enforce guardian contact capture, consent tracking, and immutable minor birth dates.
   - **SafeSport MAAPP Mandatory Guardian-CC:** Direct adult-to-minor comments without a verified Parent/Guardian CC are blocked server-side with `HTTP 403`.
   - **U18 Body-Weight Shielding & FERPA Photo-Release Warnings:** Body-weight metrics remain shielded on U18 rosters, and `photoReleaseOptOut` flags trigger visible warnings on curated meet photo album links.
   - **Clean-Room Firewall & Wearables Isolation:** Third-party Strava payloads and minor body-weight fields are stripped server-side (`server/cleanRoomFirewall.ts`) before any optional adult-only Gemini AI workflow; minors default to AI Coach OFF.
3. **Security Controls, Incident Notice & Data Deletion:**
   - **Encryption & Access Controls:** `AES-256-GCM` tenant token vault, verified TLS PostgreSQL (`rejectUnauthorized: true`), `FIDO2/WebAuthn` passkey signature verification, `HMAC-SHA256` session cookies, append-only team governance audit log (`HEAD_COACH` & `ORG_ADMIN`), and dedicated `ATHLETIC_TRAINER` / `ORG_ADMIN` RBAC separation.
   - **Incident Notification:** In the event of unauthorized disclosure affecting LEA Student Data, MeetReady notifies the LEA within **72 hours** of confirmation (or any shorter statutory window specified by an executed LEA addendum).
   - **Export & Erasure:** Upon LEA written request to `privacy@meetready.app` or `procurement@meetready.app` (or at pilot end without renewal), MeetReady exports roster records and purges all LEA Student Data within **30 calendar days** (verified via permanent deletion cascades and token vault purge).

---

## 3. Schedule of Data Elements (Exhibit B) & Subprocessor Summary

| Data Category | Collected For District Roster Ops | Purpose |
| :--- | :--- | :--- |
| Student Name, Squad Group, Graduation Year | Optional coach/school entry | Heat sheets, lane assignments, attendance & timed splits |
| Birth Month/Year & Age Tier | Age gate (`<13` block, `13–17` SafeSport/COPPA guard) | Youth safeguarding & age-verified consent rules |
| Guardian Name & Email / Phone | Minor rosters & high schools | SafeSport MAAPP mandatory CC & emergency/bus RSVP notices |
| Coach-Recorded Splits & Field Marks | Meet & practice timing (`/time` & Stopwatch) | Official team performance records, relays & NFHS 4-event audits |
| Daily Readiness Check-In & RTP Stage | Optional athlete check-in & AT hub | Sleep/RPE triage and Athletic Trainer injury restriction clearance |
| Ad Tech / Behavioral Tracking / Cross-Site Pixels | **Never Collected** | Strictly zero student behavioral tracking or targeted ads |

Live subprocessor disclosure (zero ad networks): [`https://meetready.app/subprocessors`](https://meetready.app/subprocessors).

---

## 4. Countersignature Block (Founding Season Pilot + CA SDPC NDPA Exhibit E)

```text
FOR Golden Gate Strategies, LLC (d/b/a MeetReady) (Provider):
Authorized Signature: ________________________________   Date: ____________________
Name & Title:         Elliot Tally, Founder
Contact Email:        procurement@meetready.app

FOR SCHOOL DISTRICT / LEA (Customer):
Authorized Signature: ________________________________   Date: ____________________
Printed Name & Title: ___________________________________________________________
District / School:    ___________________________________________________________
PO / Reference # (if applicable): $0 Founding Season Pilot (No PO Required for Year 1)
```

> Return signed PDF to **`procurement@meetready.app`** — Golden Gate Strategies, LLC (d/b/a MeetReady) will countersign (if District-initiated) and activate your team/district workspace within **1 business day**.
