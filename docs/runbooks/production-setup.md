# MeetReady Production Setup & Procurement Runbook

Use this runbook to configure transactional email, Vercel Production environment variables, post-deploy health verification, and the school district procurement desk for **`https://meetready.app`** (tracked under Linear `MEE-17`, `MEE-18`, and `MEE-19`).

---

## 1. Transactional Email (`Resend` + GoDaddy DNS for `meetready.app`)

Outbound transactional email (**Magic Link sign-in**, **Verified Email Changes**, **Team Roster & Staff Invites**, **SafeSport Parent/Guardian CCs**, **Web Push → Email fallbacks**, and **Cross-Device Email OTP**) sends through Resend API.

> [!NOTE]
> Paid GoDaddy email hosting or mailboxes are **not** required for outbound senders (`auth@meetready.app`, `teams@meetready.app`). For inbound district, privacy, and support mail (`procurement@meetready.app`, `privacy@meetready.app`, `support@meetready.app`), configure free GoDaddy Email Forwarding to a monitored inbox.

### Step 1: Add Domain in Resend
1. Sign in at <https://resend.com>, open **Domains**, and click **Add Domain**.
2. Enter **`meetready.app`**.
3. Select **North America (`us-east-1`)** to co-locate with Vercel `iad1` US deployments.

### Step 2: Add DNS Records in GoDaddy
In **GoDaddy -> My Products -> `meetready.app` -> DNS -> Manage Zones**, add the exact records displayed by Resend:

| Record Type | GoDaddy `Name` Field | Value / Host | Priority | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `TXT` | `resend._domainkey` | `p=MIGfMA0G...` *(exact DKIM key from Resend)* | `N/A` | DKIM email signature |
| `MX` | `send` | `feedback-smtp.us-east-1.amazonses.com` *(match Resend region)* | `10` | SPF bounce / return-path |
| `TXT` | `send` | `v=spf1 include:amazonses.com ~all` | `N/A` | SPF sender authorization |
| `TXT` *(required before school launch)* | `_dmarc` | `v=DMARC1; p=quarantine; pct=100; rua=mailto:dmarc@meetready.app` *(upgrade to `p=reject` after 14 days of clean alignment reports)* | `N/A` | DMARC enforcement for K-12 `.edu`/`.k12` gateways |

> [!IMPORTANT]
> **Pre-School Onboarding Email Gate:** Before onboarding the first public school district, upgrade Resend from the free tier (100 emails/day limit) to the **Resend Pro paid tier** so roster invite waves and SafeSport guardian CCs never hit daily quota ceilings, and move `_dmarc` from `p=none` to `p=quarantine` (then `p=reject`) so strict K-12 email security gateways do not quarantine MeetReady Magic Links or parent notices.

> [!IMPORTANT]
> In GoDaddy's **Name** field, enter only the subdomain prefix (`resend._domainkey`, `send`, `_dmarc`). Do **not** append `.meetready.app`, as GoDaddy adds the root domain automatically.

Verify DNS propagation locally before clicking **Verify DNS Records** in Resend:

```zsh
dig +short TXT resend._domainkey.meetready.app
dig +short MX send.meetready.app
dig +short TXT send.meetready.app
dig +short TXT _dmarc.meetready.app
```

### Step 3: Create a Domain-Scoped API Key
1. In Resend → **API Keys** → **Create API Key**, name it `MeetReady Production`.
2. Set **Permission** to **Sending access** and restrict **Domain** to **`meetready.app`**.
3. Copy the `re_...` key immediately and store it in Vercel Production Environment Variables.

> [!TIP]
> [`server/authService.ts`](../../server/authService.ts) defaults `AUTH_EMAIL_FROM` to `MeetReady <auth@meetready.app>`, and [`server/teamEmailAndOtpService.ts`](../../server/teamEmailAndOtpService.ts) sets the sender via `RESEND_FROM_EMAIL`. Setting both variables explicitly in Vercel keeps invite mail (`teams@meetready.app`) and auth links (`auth@meetready.app`) cleanly separated.

---

## 2. Vercel Production Environment Matrix (`MEE-17`, `MEE-19`)

Configure these variables in **Vercel Dashboard → Project → Settings → Environment Variables** under **Production**. Never commit real secret values to Git (use `npm run secrets:generate` only for local dev `.env`).

| Category | Variable | Value / Source Notes | Required For |
| :--- | :--- | :--- | :--- |
| **App Origin** | `APP_URL` | `https://meetready.app` | Canonical OAuth callbacks & origin checks |
| **Database Core** | `DATABASE_URL` | Neon Postgres `-pooler` (PgBouncer) connection string (`server/db.ts` enforces strict TLS `rejectUnauthorized: true` automatically) | Multi-instance roster, comms, vault & billing persistence |
| **Cryptography** | `TOKEN_VAULT_KEY`, `SESSION_SECRET`, `CRON_SECRET` | Independent 64-char hex 256-bit keys (never reuse across environments or share keys; `OAUTH_ENCRYPTION_KEY` supported legacy fallback only) | `AES-256-GCM` token vault, HMAC session cookies & `/api/cron/hourly-sync` bearer auth (`cronAuth`) |
| **Founder Ops** | `FOUNDER_GTM_KEY` | Dedicated 64-char hex secret | Protects `/founder/gtm` internal command center routes |
| **Email** | `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET` | `re_...` domain-scoped Resend key (paid Pro tier) + Svix webhook signing secret (`whsec_...`) | Magic Links, OTP, invites, SafeSport guardian CC, message fallbacks & signed bounce/complaint webhook verification (`resendEmail`) |
| **Email** | `RESEND_FROM_EMAIL` | `MeetReady Teams <teams@meetready.app>` | Roster/staff invites, guardian CCs, OTPs |
| **Email** | `AUTH_EMAIL_FROM` | `MeetReady <auth@meetready.app>` | Magic Link sign-in & verified email changes |
| **Rate Limiting** | `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Upstash Redis REST credentials | Edge auth rate limiting (recommended alongside `thresh_rate_limits`) |
| **Web Push** | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Web Push VAPID keypair + `mailto:support@meetready.app` | Priority Alerts & chat browser push notifications (`webPushVapid`) |
| **Billing** | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_HS_ANNUAL`, `STRIPE_PRICE_COLLEGIATE_ANNUAL`, `STRIPE_PRICE_DISTRICT_ANNUAL` | Live/test Stripe key, webhook secret for `https://meetready.app/api/billing/stripe/webhook`, and annual Price IDs | Team & District Checkout sessions + atomic `thresh_stripe_events` activation |
| **Identity** | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google OAuth web client (`https://meetready.app/api/auth/google/callback`) | Coach & student Google sign-in (`googleAuth`) |
| **AI Coaching** | `GEMINI_API_KEY` | Google Gemini API key | Clean-Room workout & briefing assistance (`geminiAi`, `server/cleanRoomFirewall.ts`) |
| **Observability** | `SENTRY_DSN` *(required in Production)* | Sentry DSN for `meetready-prod` project | Real-time backend & serverless exception telemetry (`sentryObservability`) |
| **Wearables (`MEE-19`)** | `STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET` | Strava API application | Optional athlete Strava connector |
| **Wearables (`MEE-19`)** | `GARMIN_CLIENT_ID`, `GARMIN_CLIENT_SECRET` | Garmin Health / Training API | Optional Garmin OAuth sync & workout push |
| **Wearables (`MEE-19`)** | `WAHOO_CLIENT_ID`, `WAHOO_CLIENT_SECRET` | Wahoo Cloud API | Direct Wahoo workout push & activity webhook |
| **Wearables (`MEE-19`)** | `POLAR_CLIENT_ID`, `POLAR_CLIENT_SECRET` | Polar AccessLink API | Optional Polar activity sync |
| **Wearables (`MEE-19`)** | `COROS_CLIENT_ID`, `COROS_CLIENT_SECRET` | COROS Training Hub API | Optional COROS activity sync |
| **Wearables (`MEE-19`)** | `INTERVALS_CLIENT_ID`, `INTERVALS_CLIENT_SECRET` | Intervals.icu OAuth app | Optional Intervals.icu sync & workout relay |

> [!TIP]
> For copy-pasteable redirect URIs, webhook URLs, OAuth scopes, webhook signing secrets, and Garmin/COROS partner application text, follow [`wearable-partner-activation.md`](wearable-partner-activation.md).

> [!IMPORTANT]
> Vercel only injects newly saved Environment Variables into new deployments. Trigger a **Production Redeploy** after updating any variable above.

---

## 3. Post-Deploy Smoke Verification

After saving env vars and redeploying `main`, run the automated production readiness audit and manual smoke checks:

1. **Automated Production Gate (`npm run check:prod`):**
   ```bash
   npm run check:prod
   ```
   Verifies `https://meetready.app/api/health` (`databaseHealthy: true`, non-`MEMORY` rate limiting, `resendEmail: true`, `webPushVapid: true`, `cronAuth: true`, `stripeBilling: true`, `stripeWebhook: true`), root `MX` + Resend DKIM/SPF/DMARC DNS records, and HTTP `200` on all public trust routes.
2. **Stripe Webhook End-to-End:** Complete one Stripe checkout against a test team and verify the webhook at `https://meetready.app/api/billing/stripe/webhook` transitions the team billing state to `ACTIVE_PAID`.
3. **Resend Auth Delivery:** Request one **Continue with Email** Magic Link on `https://meetready.app`, confirm the email arrives cleanly from `MeetReady <auth@meetready.app>`, and verify clicking the link signs into the live app.

---

## 4. School District Procurement Desk (`procurement@meetready.app`, `MEE-18`)

Public school districts and Athletic Directors pay via annual Purchase Orders and route compliance packets to **`procurement@meetready.app`** (matching `/procurement`, `/for-athletic-directors`, and generated PO invoices). Ready-to-send Sole-Source, AP response, Founding Season outreach templates, and countersignable California SDPC NDPA Exhibit E live in [`procurement-templates/sole-source-and-ap-kit.md`](procurement-templates/sole-source-and-ap-kit.md) and [`procurement-templates/ca-sdpc-ndpa-founding-pilot-packet.md`](procurement-templates/ca-sdpc-ndpa-founding-pilot-packet.md).

### Ready-to-Attach Vendor Packet Checklist
- [x] **Inbound Mail Verified:** `procurement@meetready.app`, `privacy@meetready.app`, `support@meetready.app`, and `billing@meetready.app` MX records verified on ImprovMX (`mx1/mx2.improvmx.com`).
- [x] **CA SDPC NDPA Exhibit E & Founding Pilot Packet Ready:** Ready-to-countersign template published in [`ca-sdpc-ndpa-founding-pilot-packet.md`](procurement-templates/ca-sdpc-ndpa-founding-pilot-packet.md) and printable via [`/procurement`](https://meetready.app/procurement).
- [x] **Sole-Source Justification Letter Ready:** Exportable template in [`sole-source-and-ap-kit.md`](procurement-templates/sole-source-and-ap-kit.md) and Section 5 of [`/procurement`](https://meetready.app/procurement).
- [x] **Public Trust Routes Healthy:** Automated `npm run check:prod` verifies HTTP `200` on `/procurement`, `/for-athletic-directors`, `/privacy`, `/terms`, and `/subprocessors`.
- [ ] **Countersigned IRS Form W-9 (Private Entity Tax File):** Keep your signed local PDF with EIN/SSN and remittance details outside Git and attach to AP replies from `procurement@meetready.app`.
- [ ] **Optional Error Telemetry (`SENTRY_DSN`):** [`server/observability.ts`](../../server/observability.ts) automatically activates live field error reporting when `SENTRY_DSN` is set in Vercel Production env vars.

---

## 5. White-Label Merch Store & Fulfillment (`Stripe Checkout` + `Printful` + `Apliiq` + `/merch`)

The `/merch` storefront and fulfillment API ([`src/components/MerchStorePage.tsx`](../../src/components/MerchStorePage.tsx), [`server/routers/merchRouter.ts`](../../server/routers/merchRouter.ts), [`src/data/merchCatalog.ts`](../../src/data/merchCatalog.ts)) support hosted **Stripe Checkout** (`POST /api/merch/checkout`, `GET /api/merch/checkout/session`, `POST /api/merch/stripe/webhook` with `checkout.session.completed` auto-confirmation), optional **Shopify Storefront** redirect (`SHOPIFY_STOREFRONT_DOMAIN`), and direct white-label kit / PO requests (`POST /api/merch/orders`) across two print partners plus local print/pack fallback:

- **Printful (`PRINTFUL` channel: Tees, Caps, Visors):** Uses `POST https://api.printful.com/orders` with a `packing_slip` payload (`store_name: "MeetReady"`, `email: "merch@meetready.app"`) and custom inside neck-label variant mapping so zero third-party supplier branding appears in boxes. Automatically sets `?confirm=true` upon paid Stripe verification.
- **Apliiq Brands (`APLIIQ` channel: Woven-Label Quarter-Zips):** Supports optional `APLIIQ_API_KEY` REST submission alongside an immediate downloadable `apliiqBatchCsv` batch fulfillment manifest returned with every `/merch` receipt.
- **Local Print Ops (`LOCAL_PRINT_OPS`: Fence Mesh Banners & Laminated 4-Up Clipboards/Stickers):** Dispatches an itemized ops confirmation to `MERCH_OPS_EMAIL` via Resend when `RESEND_API_KEY` is configured.

| Variable | Environment | Purpose |
| :--- | :--- | :--- |
| `STRIPE_SECRET_KEY` | Production | Enables hosted Stripe Checkout for `/merch` (shared with Team Billing). |
| `STRIPE_MERCH_WEBHOOK_SECRET` | Production | Webhook signing secret for `POST /api/merch/stripe/webhook` (falls back to `STRIPE_WEBHOOK_SECRET`). |
| `STRIPE_AUTOMATIC_TAX` | Production | Set `"true"` to enable Stripe Tax calculation at merch checkout. |
| `SHOPIFY_STOREFRONT_DOMAIN` | Production | Optional headless Shopify storefront domain/URL override (`SHOPIFY_STOREFRONT_URL` also supported). |
| `PRINTFUL_API_KEY` | Production | OAuth / Private API token for Printful white-label order creation (`packing_slip` enabled). |
| `PRINTFUL_STORE_ID` | Production | Printful `X-PF-Store-Id` numeric store identifier for multi-store accounts. |
| `PRINTFUL_VARIANT_MAP_JSON` | Production | JSON map of `"SKU\|COLOR\|SIZE"`, `"SKU\|SIZE"`, or `"SKU"` -> numeric Printful `variant_id` for draft/confirmed order lines. |
| `PRINTFUL_AUTO_CONFIRM` | Production | Set `"true"` to also auto-confirm manual PO kit requests; paid Stripe sessions always auto-confirm. |
| `APLIIQ_API_KEY` | Production | Apliiq Brands private-label API bearer token for woven-tag quarter-zips and outerwear. |
| `APLIIQ_API_URL` | Production | Optional override for Apliiq Brands order endpoint. |
| `MERCH_OPS_EMAIL` | Production | Ops notification inbox for white-label PO & custom batch manifests (defaults to `merch@meetready.app`). |

---

## 6. Dedicated Production Secrets & Email Compliance Gate

Before inviting external schools or processing live student records, enforce strict secret isolation and email authentication:

1. **Dedicated Production Keys:** Generate fresh, independent 256-bit keys (`openssl rand -hex 32`) specifically for Vercel **Production** (never reuse Preview/Dev keys or derive one secret from another):
   - `TOKEN_VAULT_KEY`: Primary `AES-256-GCM` key encrypting OAuth credentials, athlete cloud state, and team vault blobs in Postgres.
   - `SESSION_SECRET`: Dedicated HMAC-SHA256 signing secret for `thresh_session` cookies and OAuth state nonces.
   - `FOUNDER_GTM_KEY`: Dedicated secret guarding `/founder/gtm` routes.
   - `SENTRY_DSN`: Production Sentry DSN for serverless error alerting (`server/observability.ts`).
   - `RESEND_WEBHOOK_SECRET`: Svix webhook signing secret from Resend for verifying bounce/complaint webhooks.
2. **Resend Paid Tier & DMARC Enforcement:**
   - Upgrade Resend to the **Pro** tier before onboarding any high school or collegiate roster so meet-day alerts and batch invites do not fail on the 100 emails/day free cap.
   - Publish `_dmarc` with `v=DMARC1; p=quarantine; pct=100; rua=mailto:dmarc@meetready.app` immediately and tighten to `p=reject` once 14 days of aggregate reports show 100% DKIM/SPF alignment.

---

## 7. Neon Postgres Pooling, PITR Backups & Restore Drills

MeetReady serverless functions run in Vercel `iad1` (`us-east-1` co-located with Neon and Resend to honor US data residency commitments in `/subprocessors`).

1. **Mandatory `-pooler` Connection String:**
   - `DATABASE_URL` in Production **must** use the Neon pooled hostname containing `-pooler` (PgBouncer transaction pooling, e.g., `postgresql://user:pass@ep-xxxx-pooler.us-east-1.aws.neon.tech/neondb?sslmode=require`).
   - Never point serverless `api/index.js` at the unpooled direct endpoint, or Saturday invitational spikes will exhaust Postgres `max_connections`.
   - Use the direct (non-pooler) connection string only for one-off offline schema migrations or `pg_dump` exports.
2. **Backup Retention & RPO/RTO Targets:**
   - **PITR Retention:** Enable at least **14 days** of Neon Point-in-Time Recovery (PITR) history on the Production branch (30 days recommended on Neon Scale for district SLA compliance).
   - **RPO (Recovery Point Objective):** `<= 5 minutes` via continuous WAL streaming to Neon storage.
   - **RTO (Recovery Time Objective):** `<= 30 minutes` for full branch point-in-time promotion and Vercel smoke verification.
3. **Quarterly Restore Drill Procedure:**
   1. In Neon Console -> **Branches** -> **Create Branch**, branch from `main` at a timestamp 15 minutes prior (`restore-drill-YYYYMMDD`).
   2. Connect via `psql` to the drill branch and verify row counts on `thresh_teams`, `thresh_team_members`, `thresh_tenant_vault`, and `thresh_audit_log`.
   3. Run a read-only decryption check against a test tenant row using the staged `TOKEN_VAULT_KEY` to confirm zero key/ciphertext drift.
   4. Record the elapsed restore duration and verification result in the ops log, then delete the temporary drill branch.

---

## 8. Vercel Rollback & PWA Service Worker Emergency Cache Purge

### Instant Vercel Production Rollback
1. Open **Vercel Dashboard -> MeetReady -> Deployments** (or run `vercel rollback` via CLI).
2. Select the last known-good Production deployment and click **Instant Rollback** (completes in `< 30 seconds` with zero rebuild).
3. Verify `/api/health` returns HTTP `200` and run `npm run check:prod`.

### Emergency PWA Service Worker Cache Purge
Because `vercel.json` serves `/sw.js`, `/registerSW.js`, `/manifest.webmanifest`, `/`, and `/index.html` with `Cache-Control: no-cache`, browsers check for updated service workers on every navigation. If a bad client bundle ever needs an immediate forced purge on coach devices:
1. Roll back Vercel Production (or deploy a clean fix build) so `/sw.js` serves a new precache revision hash.
2. Instruct affected devices to reload once or visit `https://meetready.app/?reset_sw=1` (or clear site data via browser Settings -> Site Settings -> `meetready.app` -> Clear & Reset), which unregisters the active Service Worker and clears Workbox precaches without touching server-side Postgres data.
3. Confirm the active bundle timestamp in DevTools -> Application -> Service Workers matches the rolled-back deployment.

---

## 9. 30-Day LEA FERPA School Data Purge CLI

Under California SDPC NDPA / FERPA Data Privacy Agreements, MeetReady must permanently purge all student records and team data within **30 calendar days** of a verified Local Education Agency (LEA) written deletion request routed to `privacy@meetready.app`.

### Execution Procedure
1. Verify written authorization from the District Privacy Officer or Athletic Director and record the ticket ID.
2. Run a dry run first (omitting `--confirm`) against the Production `DATABASE_URL` to inspect the exact records slated for deletion:
   ```bash
   node scripts/purgeTeamData.mjs --team-id=<id>
   ```
3. Execute the irreversible purge with `--confirm`:
   ```bash
   node scripts/purgeTeamData.mjs --team-id=<id> --confirm
   ```
4. The CLI removes the school's `thresh_teams` document, `thresh_team_members`, `thresh_team_guardian_emails`, team-scoped `thresh_tenant_vault` entries (meet packets, messages, field/stopwatch logs), and writes a non-PII destruction receipt entry to `thresh_audit_log`.
5. Wait for Neon PITR expiration (or confirm automated retention window in the certificate) and email the signed **Certificate of Data Destruction** from `privacy@meetready.app` to the LEA contact within the 30-day statutory window.
