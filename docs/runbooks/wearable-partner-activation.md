# MeetReady Wearable Partner Activation Runbook (`MEE-19`)

Use this runbook to register OAuth applications, configure push webhooks, and activate all five non-Strava wearable integrations for **`https://meetready.app`**.

All Express OAuth routes, PKCE/state verification, token vaults, and fail-closed webhook verifiers are already implemented and tested in the MeetReady backend. Activating each provider only requires registering the app in that partner portal and adding its environment variables in Vercel Production.

---

## 1. Provider Activation Matrix (Ordered by Speed-to-Live)

| Priority | Provider | Lead Time | OAuth Callback URL | Webhook URL | OAuth Scopes | Vercel Production Env Vars |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | **Intervals.icu** | Same day *(self-serve)* | `https://meetready.app/auth/intervals/callback` | `https://meetready.app/api/webhooks/intervals` | `ACTIVITY:READ,WELLNESS:READ,CALENDAR:WRITE` | `INTERVALS_CLIENT_ID`, `INTERVALS_CLIENT_SECRET`, `INTERVALS_WEBHOOK_SECRET` |
| **2** | **Wahoo Cloud** | Same day – 2 days *(self-serve)* | `https://meetready.app/auth/wahoo/callback` | `https://meetready.app/api/webhooks/wahoo` | `user_read workouts_read workouts_write plans_write` | `WAHOO_CLIENT_ID`, `WAHOO_CLIENT_SECRET`, `WAHOO_WEBHOOK_TOKEN` |
| **3** | **Polar AccessLink** | Same day – 2 days *(self-serve)* | `https://meetready.app/auth/polar/callback` | `https://meetready.app/api/webhooks/polar` | `accesslink.read_all` | `POLAR_CLIENT_ID`, `POLAR_CLIENT_SECRET`, `POLAR_WEBHOOK_SECRET` |
| **4** | **Garmin Connect** | 2–4 weeks *(partner review)* | `https://meetready.app/auth/garmin/callback` | `https://meetready.app/api/webhooks/garmin` | Partner-provisioned *(PKCE S256)* | `GARMIN_CLIENT_ID`, `GARMIN_CLIENT_SECRET`, `GARMIN_WEBHOOK_SECRET` |
| **5** | **COROS Open API** | 2–4 weeks *(partner review)* | `https://meetready.app/auth/coros/callback` | `https://meetready.app/api/webhooks/coros` | Partner-provisioned *(optional `COROS_OAUTH_SCOPE`)* | `COROS_CLIENT_ID`, `COROS_CLIENT_SECRET`, `COROS_WEBHOOK_SECRET` |

> [!NOTE]
> Every wearable connector uses `AES-256-GCM` server-side token storage (`server/tokenVault.ts`), marks imported data `cleanRoomEligibleForAiAndCoaching: true`, and obeys `/api/auth/logout` and per-provider `/api/<provider>/disconnect` revocation.

---

## 2. Step-by-Step Self-Serve Portals (Activate First)

### A. Intervals.icu (Cross-Watch Bridge for Garmin / COROS / Suunto / Zwift)
Activating Intervals.icu immediately unlocks two-way calendar sync and cross-watch workout push while Garmin and COROS partner reviews are pending.

1. Sign in to **Intervals.icu** → **Settings** → **Developer / OAuth Applications** → **Create Application**.
2. Enter:
   - **App Name:** `MeetReady`
   - **Description:** `Track & Field, Cross Country, and endurance training cockpit with adaptive pacing and structured workout sync.`
   - **Website URL:** `https://meetready.app`
   - **Redirect URI:** `https://meetready.app/auth/intervals/callback`
   - **Logo:** Upload `public/brand/meetready-icon-square-512.png`
3. Copy **Client ID** (`INTERVALS_CLIENT_ID`) and **Client Secret** (`INTERVALS_CLIENT_SECRET`).
4. Optional Webhook: Set URL to `https://meetready.app/api/webhooks/intervals` and paste Intervals.icu's generated webhook secret into `INTERVALS_WEBHOOK_SECRET` (MeetReady verifies `req.body.secret` natively, as well as `x-intervals-webhook-secret` and `?secret=`).

### B. Wahoo Cloud API (ELEMNT / RIVAL)
1. Sign in to **Wahoo Developer Portal** (`https://developers.wahooligan.com`) → **Applications** → **New Application**.
2. Enter:
   - **Name:** `MeetReady`
   - **Redirect URI:** `https://meetready.app/auth/wahoo/callback`
   - **Scopes:** `user_read`, `workouts_read`, `workouts_write`, `plans_write`
   - **Webhook URL:** `https://meetready.app/api/webhooks/wahoo`
   - **Webhook Verification Token:** Generate a 32-byte hex secret and store it as `WAHOO_WEBHOOK_TOKEN` (verified against `payload.webhook_token` or `x-wahoo-webhook-token`).
3. Copy **Client ID** (`WAHOO_CLIENT_ID`) and **Client Secret** (`WAHOO_CLIENT_SECRET`).

### C. Polar AccessLink API
1. Sign in to **Polar AccessLink Admin** (`https://admin.polaraccesslink.com`) → **Create Client**.
2. Enter:
   - **Application Name:** `MeetReady`
   - **Authorization Callback URL:** `https://meetready.app/auth/polar/callback`
   - **Requested Scope:** `accesslink.read_all`
3. Register Webhook (`POST https://www.polaraccesslink.com/v3/webhooks`) pointing to:
   - **URL:** `https://meetready.app/api/webhooks/polar`
   - **Signature Secret:** Save Polar's returned `signature_secret_key` as `POLAR_WEBHOOK_SECRET` (MeetReady verifies HMAC-SHA256 `Polar-Webhook-Signature` against raw request bytes).
4. Copy **Client ID** (`POLAR_CLIENT_ID`) and **Client Secret** (`POLAR_CLIENT_SECRET`).

---

## 3. Garmin & COROS Partner Application Copy-Paste Kit

Submit both partner applications early since commercial review typically takes **2–4 weeks**.

### Shared Company & Compliance Details
- **Legal Entity:** `Golden Gate Strategies, LLC`
- **Product Name:** `MeetReady`
- **Production URL:** `https://meetready.app`
- **Privacy Policy URL:** `https://meetready.app/privacy`
- **Terms of Service URL:** `https://meetready.app/terms`
- **Support / Developer Contact:** `support@meetready.app`
- **Privacy Contact:** `privacy@meetready.app`

### D. Garmin Connect Developer Program (Health API + Activity API + Training API)
Apply via Garmin Connect Developer Program (`https://developer.garmin.com/gc-developer-program/overview/`):
- **OAuth 2.0 PKCE Redirect URI:** `https://meetready.app/auth/garmin/callback`
- **Requested APIs:** **Activity API** (workout history & `.FIT` sync), **Health API** (overnight HRV, RHR, sleep & Body Battery readiness), and **Training API** (1-tap structured workout & pace/power target push).
- **Webhook Endpoint:** `https://meetready.app/api/webhooks/garmin?secret=<GARMIN_WEBHOOK_SECRET>` *(MeetReady verifies `?secret=`, `x-garmin-webhook-secret`, or `Bearer` token against `GARMIN_WEBHOOK_SECRET`)*.
- **Paste-Ready Application Summary:**
  > MeetReady (`https://meetready.app`), operated by Golden Gate Strategies, LLC, is a web/PWA athletic training platform for Track & Field, Cross Country, and endurance runners and cyclists. Athletes explicitly connect Garmin Connect via user-initiated OAuth 2.0 PKCE to sync workouts, readiness biometrics (sleep, HRV, resting HR), and structured pace/power workouts directly to their Garmin watches. OAuth tokens are encrypted at rest (`AES-256-GCM`) in PostgreSQL, never shared with third-party advertisers, and can be revoked in one click from MeetReady's Data Sources settings. COPPA `<13` registration is hard-blocked, and youth safeguarding (FERPA / SafeSport) is enforced across school teams.
- **Vercel Env Vars once approved:** `GARMIN_CLIENT_ID`, `GARMIN_CLIENT_SECRET`, `GARMIN_WEBHOOK_SECRET`.

### E. COROS Open API (Training Hub)
Apply via COROS Open API (`https://open.coros.com` / COROS API Support):
- **OAuth 2.0 Redirect URI:** `https://meetready.app/auth/coros/callback`
- **Webhook Endpoint:** `https://meetready.app/api/webhooks/coros` (configure shared secret `COROS_WEBHOOK_SECRET` via `x-coros-webhook-secret` / Bearer header).
- **Paste-Ready Application Summary:**
  > MeetReady (`https://meetready.app`), operated by Golden Gate Strategies, LLC, is a Track & Field, Cross Country, and endurance training platform. Athletes opt in via OAuth 2.0 to import COROS runs, track intervals, and readiness metrics and push structured pace/HR/power sessions back to COROS Training Hub. Credentials are stored encrypted (`AES-256-GCM`), isolated per athlete session, zero third-party ad pixels exist anywhere on the platform, and full account disconnect/deletion is self-serve.
- **Vercel Env Vars once approved:** `COROS_CLIENT_ID`, `COROS_CLIENT_SECRET`, `COROS_WEBHOOK_SECRET` *(plus optional `COROS_OAUTH_SCOPE` if assigned by COROS)*.

---

## 4. Setting Vercel Production Variables & Verifying

Add credentials to **Production** in Vercel (`vercel env add`), redeploy `main`, and verify via MeetReady's launch audit:

```bash
# Example for Intervals.icu + Wahoo (repeat for Polar, Garmin, COROS when approved)
vercel env add INTERVALS_CLIENT_ID production
vercel env add INTERVALS_CLIENT_SECRET production
vercel env add INTERVALS_WEBHOOK_SECRET production
vercel env add WAHOO_CLIENT_ID production
vercel env add WAHOO_CLIENT_SECRET production
vercel env add WAHOO_WEBHOOK_TOKEN production

# Trigger a Production redeploy so the new env vars take effect
vercel --prod

# Verify live health flags flip to true
npm run check:prod
```

Confirm `[PASS] (P2) Wearable partner OAuth (MEE-19)` flips the activated connectors to `true` (`intervals=true`, `wahoo=true`, `polar=true`, `garmin=true`, `coros=true`), then smoke-test one OAuth connect and disconnect round-trip in **Data Sources**.
