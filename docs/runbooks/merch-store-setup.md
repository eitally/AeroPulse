# MeetReady Merch Store Setup Guide (Stripe Checkout + Printful + Apliiq)

Use this step-by-step checklist to take `https://meetready.app/merch` from unconfigured to live credit card / Apple Pay payments and automated white-label fulfillment — starting from zero Stripe account.

> [!NOTE]
> Launch in two stages: **Stage 1 (Steps 1, 2, 4, 5)** gets live Stripe card & Apple Pay payments + itemized order emails running in ~15 minutes at \$0/month. **Stage 2 (Step 3)** turns on hands-free Printful & Apliiq auto-dispatch whenever your garments are ready.

---

## Step 1 — Create Your Stripe Account (~10 min · \$0/month)

1. Go to <https://dashboard.stripe.com/register> and create a Stripe account.
2. Complete **Activate Payments**:
   - **Legal entity:** `Golden Gate Strategies, LLC (d/b/a MeetReady)` + EIN (or Sole Proprietor + SSN if not using the LLC yet)
   - **Website:** `https://meetready.app`
   - **Statement descriptor:** `MeetReady Merch`
   - **Payout bank account:** Checking account where card proceeds deposit
3. *(Optional)* To collect US sales tax automatically during checkout, go to **Stripe Dashboard → Settings → Tax**, click **Get started**, and set `STRIPE_AUTOMATIC_TAX=true` in Step 4.
4. **Apple Pay & Google Pay** enable automatically on hosted Stripe Checkout once your Stripe account is activated.

---

## Step 2 — Get Your Secret Key & Create the Merch Webhook (~3 min)

Run through this once with **Test mode ON** (top-right toggle in Stripe Dashboard) to test with card `4242 4242 4242 4242`, then repeat with **Test mode OFF** when ready for live customers.

1. **Copy Secret Key:**
   - Go to **Developers → API keys**.
   - Click **Reveal key** on **Secret key** and save it (`sk_test_...` for testing, `sk_live_...` for production).
2. **Create the Merch Webhook Endpoint:**
   - Go to **Developers → Webhooks → Add endpoint**.
   - **Endpoint URL:**
     ```text
     https://meetready.app/api/merch/stripe/webhook
     ```
   - Click **Select events**, expand **Checkout**, and select **both**:
     - `checkout.session.completed`
     - `checkout.session.async_payment_succeeded`
   - Click **Add endpoint**, then click **Reveal** under **Signing secret** (`whsec_...`).

> [!IMPORTANT]
> If you also set up Stripe billing for Team/District subscriptions later, use a separate webhook endpoint (`https://meetready.app/api/billing/stripe/webhook`) or store this merch endpoint's secret under `STRIPE_MERCH_WEBHOOK_SECRET`.

---

## Step 3 — Connect White-Label Fulfillment (Optional on Day 1, Automate Anytime)

Every paid Stripe session automatically emails your `MERCH_OPS_EMAIL` inbox with itemized line details and an attached CSV batch manifest, so you can fulfill manually right away and connect APIs whenever ready:

1. **Printful (`PRINTFUL` channel — Tees `MR-TEE-01`, Caps `MR-CAP-03`, Visors `MR-VIS-04`):**
   - Sign up free at <https://www.printful.com>.
   - Open **Stores → Choose platform → Manual order platform / API** and name the store **`MeetReady`**.
   - Add a billing card inside Printful **Billing** (Printful only charges wholesale cost when an order prints).
   - Find your numeric Store ID under **Settings → Stores → MeetReady** (`PRINTFUL_STORE_ID`).
   - Generate a private API token at <https://developers.printful.com> (**Tokens → Create token**) with `orders` read/write scope (`PRINTFUL_API_KEY`).
   - Choose your blank garments/sizes and map each SKU/size to its numeric Printful `variant_id` as `PRINTFUL_VARIANT_MAP_JSON` (for example: `{"MR-TEE-01|L":4013,"MR-CAP-03|One Size":7854}`).
   - Paid Stripe orders automatically send Printful `?confirm=true` along with MeetReady's unbranded `packing_slip` payload (`store_name: "MeetReady"`, `email: "merch@meetready.app"`).
2. **Apliiq Brands (`APLIIQ` channel — Quarter-Zip `MR-QZ-02`):**
   - Create a free account at <https://www.apliiq.com/brands> and configure your woven `MeetReady` private-label neck tag.
   - Upload the emailed CSV batch manually, or set `APLIIQ_API_KEY` + `APLIIQ_API_URL` when provisioned for REST auto-submission.
3. **Trackside Gear (`LOCAL_PRINT_OPS` — 10ft × 3ft Mesh Banner `MR-BNR-05` & Clipboard/Sticker Kit `MR-KIT-06`):**
   - Route to your local/online banner and print shop using the paid confirmation email dispatched to `MERCH_OPS_EMAIL`.

---

## Step 4 — Add Environment Variables in Vercel & Redeploy (~3 min)

Open **Vercel Dashboard → MeetReady Project → Settings → Environment Variables** under **Production**:

| Variable | Value | Required Now? |
| :--- | :--- | :--- |
| `STRIPE_SECRET_KEY` | `sk_test_...` (testing) → swap to `sk_live_...` (live) | **Yes** |
| `STRIPE_MERCH_WEBHOOK_SECRET` | `whsec_...` from Step 2 | **Yes** |
| `MERCH_OPS_EMAIL` | Monitored order inbox (defaults to `merch@meetready.app`) | **Yes** |
| `STRIPE_AUTOMATIC_TAX` | `true` *(only if Stripe Tax is enabled in Step 1)* | Optional |
| `SHOPIFY_STOREFRONT_DOMAIN` | Optional headless Shopify domain override (e.g. `shop.meetready.app`) | Optional |
| `PRINTFUL_API_KEY` | Printful API token from Step 3 | When ready to auto-ship |
| `PRINTFUL_STORE_ID` | Numeric Printful Store ID | When ready to auto-ship |
| `PRINTFUL_VARIANT_MAP_JSON` | `{"MR-TEE-01\|L":4013,...}` | When ready to auto-ship |
| `APLIIQ_API_KEY` | Apliiq Brands API bearer token | Optional |
| `APLIIQ_API_URL` | Apliiq Brands HTTPS endpoint | Optional |

Then open **Vercel → Deployments → ⋮ → Redeploy** on the latest `main` build so Vercel injects the new environment variables.

---

## Step 5 — Verify Live Checkout End-to-End (~2 min)

1. Open `https://meetready.app/api/merch/status` and confirm:
   ```json
   "stripeCheckoutConfigured": true,
   "stripeWebhookConfigured": true,
   "storeMode": "STRIPE_CHECKOUT"
   ```
2. Visit `https://meetready.app/merch` and confirm the status reads **`Live Stripe Checkout · Apple Pay & Cards`**.
3. Add the **Trackside Technical Tee** (`MR-TEE-01`, \$34) and verify **`$8` shipping** shows (`$42 total`), or add `$125+` to verify **`$0` Free US Shipping**.
4. In Stripe **Test mode**, click **`Pay with Stripe`** and pay using Stripe test card **`4242 4242 4242 4242`** (any future expiry + any 3-digit CVC).
5. Confirm redirect back to `/merch?checkout=success&session_id=...` displays **`White-Label Order Confirmed · Paid via Stripe`** with a downloadable batch CSV, and verify the ops notification arrives at `MERCH_OPS_EMAIL`.
6. Toggle Stripe Dashboard to **Live mode**, update `STRIPE_SECRET_KEY` (`sk_live_...`) and `STRIPE_MERCH_WEBHOOK_SECRET` (`whsec_...`) in Vercel, and **Redeploy** once more.

Related reference: [production-setup.md](production-setup.md#5-white-label-merch-store--fulfillment-stripe-checkout--printful--apliiq--merch)
