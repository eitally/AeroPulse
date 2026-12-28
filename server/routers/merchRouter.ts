import crypto from 'crypto';
import fs from 'node:fs';
import express, { type Request, type Response } from 'express';
import {
  buildWhiteLabelFulfillmentCsv,
  computeMerchShippingUsd,
  findMerchProductBySku,
  MERCH_FLAT_SHIPPING_USD,
  MERCH_FREE_SHIPPING_THRESHOLD_USD,
  type MerchCatalogProduct,
  type MerchFulfillmentChannel,
  type MerchOrderLineInput,
  type MerchOrderRecipient,
} from '../../src/data/merchCatalog.ts';
import {
  checkDistributedRateLimitAsync,
  getClientRateLimitIp,
} from '../rateLimiter.ts';
import {
  CANONICAL_PROD_ORIGIN,
  escapeHtml,
  getVerifiedSessionClaims,
  isCanonicalAuthenticatedClaims,
  resolveSafeOrigin,
  resolveTrustedCorsOrigin,
} from '../securityUtils.ts';
import { verifyStripeWebhookSignature } from '../teamBillingService.ts';
import {
  isResendConfigured,
  sendEmailViaResend,
} from '../teamEmailAndOtpService.ts';
import {
  deleteTenantVault,
  loadTenantVaultAsync,
  recordStripeEventPostgresAsync,
  saveTenantVaultAsync,
  withVaultLock,
} from '../tokenVault.ts';

export const merchRouter = express.Router();

export interface MerchRouteChannelStatus {
  channel: MerchFulfillmentChannel;
  status: 'SUBMITTED_API' | 'QUEUED_CSV_BATCH';
  externalOrderId?: string;
  itemCount: number;
}

type ValidatedMerchLine = MerchOrderLineInput & {
  product: MerchCatalogProduct;
  lineTotalUsd: number;
};

interface FulfilledMerchRecord {
  orderRef: string;
  routing: MerchRouteChannelStatus[];
  apliiqBatchCsv: string;
  printfulDraftId?: string;
  apliiqOrderId?: string;
  emailDispatched: boolean;
}

interface StoredMerchSessionRecord {
  status: 'PROCESSING' | 'FULFILLED';
  startedAt: string;
  orderRef: string;
  routing: MerchRouteChannelStatus[];
  apliiqBatchCsv: string;
  printfulDraftId?: string;
  apliiqOrderId?: string;
  emailDispatched: boolean;
}

const MERCH_SESSION_VAULT_PREFIX = 'merch_stripe_session_';
const testCreatedMerchVaultKeys = new Set<string>();

function buildMerchSessionVaultKey(sessionId: string): string {
  const digest = crypto.createHash('sha256').update(sessionId).digest('hex').slice(0, 32);
  return `${MERCH_SESSION_VAULT_PREFIX}${digest}`;
}

export function resetMerchCheckoutStateForTesting(): void {
  for (const key of testCreatedMerchVaultKeys) {
    void deleteTenantVault(key).catch(() => undefined);
  }
  testCreatedMerchVaultKeys.clear();
  try {
    for (const file of fs.readdirSync('/tmp')) {
      if (file.startsWith(`thresh-vault-${MERCH_SESSION_VAULT_PREFIX}`) && file.endsWith('.enc')) {
        const tenantKey = file.slice('thresh-vault-'.length, -'.enc'.length);
        void deleteTenantVault(tenantKey).catch(() => undefined);
      }
    }
  } catch {
    // Ignore non-fatal /tmp scan issues outside local test runs
  }
}

function sanitizeShortText(raw: unknown, maxLen: number): string {
  return String(raw ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, maxLen);
}

function resolveShopifyStorefrontUrl(): string | null {
  const raw = sanitizeShortText(
    process.env.SHOPIFY_STOREFRONT_URL || process.env.SHOPIFY_STOREFRONT_DOMAIN || '',
    200
  );
  if (!raw) return null;
  const candidate = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed.origin + (parsed.pathname && parsed.pathname !== '/' ? parsed.pathname : '');
  } catch {
    return null;
  }
}

function resolveMerchOrigin(req: Request): string {
  for (const envCandidate of [
    process.env.APP_URL,
    process.env.PUBLIC_APP_URL,
    process.env.APP_BASE_URL,
  ]) {
    const safeEnvOrigin = resolveSafeOrigin(envCandidate);
    if (safeEnvOrigin && !safeEnvOrigin.includes('MY_APP_URL')) {
      return safeEnvOrigin;
    }
  }

  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const scheme = req.secure || proto === 'https' ? 'https' : 'http';
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim()
    .replace(/[^a-zA-Z0-9.:-]/g, '');
  if (host) {
    const candidate = resolveSafeOrigin(`${scheme}://${host}`);
    if (candidate) {
      const trusted = resolveTrustedCorsOrigin(candidate);
      if (trusted) return trusted;
    }
  }

  return CANONICAL_PROD_ORIGIN;
}

type PrintfulVariantMapping =
  | { kind: 'catalog'; id: number }
  | { kind: 'sync'; id: number };

function parsePrintfulVariantMap(): Record<string, PrintfulVariantMapping> {
  const raw = (process.env.PRINTFUL_VARIANT_MAP_JSON || '').trim();
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Record<string, PrintfulVariantMapping> = {};
    for (const [k, v] of Object.entries(parsed)) {
      const key = k.trim().toUpperCase();
      if (typeof v === 'string' && /^sync:\d+$/i.test(v.trim())) {
        const id = Number(v.trim().slice(5));
        if (Number.isInteger(id) && id > 0) {
          out[key] = { kind: 'sync', id };
        }
        continue;
      }
      if (v && typeof v === 'object' && 'sync_variant_id' in v) {
        const id = Number((v as { sync_variant_id?: unknown }).sync_variant_id);
        if (Number.isInteger(id) && id > 0) {
          out[key] = { kind: 'sync', id };
        }
        continue;
      }
      const n = Number(v);
      if (Number.isInteger(n) && n > 0) {
        out[key] = { kind: 'catalog', id: n };
      }
    }
    return out;
  } catch {
    return {};
  }
}

function resolvePrintfulVariantId(
  variantMap: Record<string, PrintfulVariantMapping>,
  item: MerchOrderLineInput
): PrintfulVariantMapping | undefined {
  const specificKey = `${item.sku}|${item.color}|${item.size}`.toUpperCase();
  const sizeKey = `${item.sku}|${item.size}`.toUpperCase();
  return variantMap[specificKey] || variantMap[sizeKey] || variantMap[item.sku.toUpperCase()];
}

function validateMerchLineItems(rawItems: unknown): {
  ok: boolean;
  error?: string;
  items?: ValidatedMerchLine[];
} {
  const list = Array.isArray(rawItems) ? rawItems : [];
  if (list.length === 0 || list.length > 25) {
    return {
      ok: false,
      error: 'Select between 1 and 25 catalog items before submitting an order.',
    };
  }

  const validatedItems: ValidatedMerchLine[] = [];
  for (const raw of list) {
    const row = (raw || {}) as Record<string, unknown>;
    const sku = sanitizeShortText(row.sku, 32).toUpperCase();
    const product = findMerchProductBySku(sku);
    if (!product) {
      return { ok: false, error: `Unknown merch SKU: ${sku}` };
    }
    const quantity = Math.floor(Number(row.quantity || 1));
    if (!Number.isFinite(quantity) || quantity < 1 || quantity > 50) {
      return {
        ok: false,
        error: `Quantity for ${product.name} must be between 1 and 50.`,
      };
    }
    const color = sanitizeShortText(row.color, 60) || product.colors[0]?.name || 'Default';
    const size = sanitizeShortText(row.size, 24) || product.sizes[0] || 'Standard';
    validatedItems.push({
      sku: product.sku,
      color,
      size,
      quantity,
      product,
      lineTotalUsd: product.priceUsd * quantity,
    });
  }
  return { ok: true, items: validatedItems };
}

async function dispatchWhiteLabelMerchFulfillment(params: {
  orderRef: string;
  recipient: MerchOrderRecipient;
  validatedItems: ValidatedMerchLine[];
  autoConfirmPaid: boolean;
  paymentLabel?: string;
}): Promise<FulfilledMerchRecord> {
  const { orderRef, recipient, validatedItems, autoConfirmPaid, paymentLabel } = params;
  const estimatedTotalUsd = validatedItems.reduce((sum, line) => sum + line.lineTotalUsd, 0);
  const apliiqBatchCsv = buildWhiteLabelFulfillmentCsv({
    orderRef,
    recipient,
    items: validatedItems,
  });

  const routing: MerchRouteChannelStatus[] = [];

  // 1. Printful REST API Order (100% White-Label packing_slip)
  const printfulItems = validatedItems.filter((i) => i.product.fulfillmentChannel === 'PRINTFUL');
  let printfulDraftId: string | undefined;
  if (printfulItems.length > 0) {
    const printfulApiKey = (process.env.PRINTFUL_API_KEY || '').trim();
    const variantMap = parsePrintfulVariantMap();
    const mappedPrintfulItems = printfulItems
      .map((line) => {
        const mapping = resolvePrintfulVariantId(variantMap, line);
        if (!mapping) return null;
        return {
          ...(mapping.kind === 'sync'
            ? { sync_variant_id: mapping.id }
            : { variant_id: mapping.id }),
          quantity: line.quantity,
          retail_price: line.product.priceUsd.toFixed(2),
          name: `${line.product.name} (${line.color} · ${line.size})`,
        };
      })
      .filter((i): i is NonNullable<typeof i> => i !== null);

    let submittedPrintful = false;
    if (printfulApiKey && mappedPrintfulItems.length === printfulItems.length) {
      const autoConfirm = autoConfirmPaid || process.env.PRINTFUL_AUTO_CONFIRM === 'true';
      const endpoint = `https://api.printful.com/orders${autoConfirm ? '?confirm=true' : ''}`;
      const storeId = (process.env.PRINTFUL_STORE_ID || '').trim();
      const opsPackingSlipEmail =
        sanitizeShortText(process.env.MERCH_OPS_EMAIL, 120) || 'merch@meetready.app';
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${printfulApiKey}`,
        ...(storeId ? { 'X-PF-Store-Id': storeId } : {}),
      };
      const pfResp = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          external_id: orderRef,
          shipping: 'STANDARD',
          recipient: {
            name: recipient.name,
            address1: recipient.address1,
            city: recipient.city,
            state_code: recipient.stateCode,
            country_code: recipient.countryCode,
            zip: recipient.zip,
            email: recipient.email,
            ...(recipient.phone ? { phone: recipient.phone } : {}),
          },
          items: mappedPrintfulItems,
          packing_slip: {
            email: opsPackingSlipEmail,
            message: 'MeetReady — Every split. Zero watches. White-label direct dispatch.',
            logo_url: 'https://meetready.app/brand/meetready-lockup-light-2x.png',
            store_name: 'MeetReady',
            custom_order_id: orderRef,
          },
        }),
      });
      const pfJson = (await pfResp.json().catch(() => ({}))) as {
        result?: { id?: number | string };
      };
      if (pfResp.ok && pfJson.result?.id) {
        submittedPrintful = true;
        printfulDraftId = String(pfJson.result.id);
      }
    }
    routing.push({
      channel: 'PRINTFUL',
      status: submittedPrintful ? 'SUBMITTED_API' : 'QUEUED_CSV_BATCH',
      ...(printfulDraftId ? { externalOrderId: printfulDraftId } : {}),
      itemCount: printfulItems.reduce((n, l) => n + l.quantity, 0),
    });
  }

  // 2. Apliiq Brands Private-Label Fulfillment
  const apliiqItems = validatedItems.filter((i) => i.product.fulfillmentChannel === 'APLIIQ');
  let apliiqOrderId: string | undefined;
  if (apliiqItems.length > 0) {
    const apliiqKey = (process.env.APLIIQ_API_KEY || '').trim();
    const apliiqUrl = (process.env.APLIIQ_API_URL || '').trim();
    let submittedApliiq = false;
    if (apliiqKey && /^https:\/\//i.test(apliiqUrl)) {
      const aqResp = await fetch(apliiqUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apliiqKey}`,
        },
        body: JSON.stringify({
          externalOrderId: orderRef,
          paidConfirmed: autoConfirmPaid,
          whiteLabel: true,
          brandLabel: 'MeetReady Private-Label Woven Neck Tag',
          recipient,
          items: apliiqItems.map((l) => ({
            sku: l.sku,
            name: l.product.name,
            color: l.color,
            size: l.size,
            quantity: l.quantity,
          })),
        }),
      });
      const aqJson = (await aqResp.json().catch(() => ({}))) as { id?: string | number };
      if (aqResp.ok && aqJson.id) {
        submittedApliiq = true;
        apliiqOrderId = String(aqJson.id);
      }
    }
    routing.push({
      channel: 'APLIIQ',
      status: submittedApliiq ? 'SUBMITTED_API' : 'QUEUED_CSV_BATCH',
      ...(apliiqOrderId ? { externalOrderId: apliiqOrderId } : {}),
      itemCount: apliiqItems.reduce((n, l) => n + l.quantity, 0),
    });
  }

  // 3. Trackside Print Ops (Mesh Fence Banners & Clipboards/Stickers)
  const localItems = validatedItems.filter(
    (i) => i.product.fulfillmentChannel === 'LOCAL_PRINT_OPS'
  );
  if (localItems.length > 0) {
    routing.push({
      channel: 'LOCAL_PRINT_OPS',
      status: 'QUEUED_CSV_BATCH',
      itemCount: localItems.reduce((n, l) => n + l.quantity, 0),
    });
  }

  let emailDispatched = false;
  if (isResendConfigured()) {
    const opsEmail = sanitizeShortText(process.env.MERCH_OPS_EMAIL, 120) || 'merch@meetready.app';
    const prefix = paymentLabel ? `[${paymentLabel}] ` : '';
    const lineHtml = validatedItems
      .map(
        (i) =>
          `<li><code>${escapeHtml(i.sku)}</code> (${escapeHtml(i.product.fulfillmentChannel)}): <strong>${escapeHtml(i.product.name)}</strong> — ${escapeHtml(i.color)}, ${escapeHtml(i.size)} × ${i.quantity} ($${i.lineTotalUsd})</li>`
      )
      .join('');
    const emailRes = await sendEmailViaResend({
      to: opsEmail,
      subject: `[MeetReady Merch] ${prefix}${orderRef} · $${estimatedTotalUsd} · ${recipient.teamName || recipient.name}`,
      html: `<p><strong>White-Label Kit Order ${escapeHtml(prefix + orderRef)}</strong></p><ul>${lineHtml}</ul><p>Subtotal: <strong>$${estimatedTotalUsd}</strong></p><pre>${escapeHtml(apliiqBatchCsv)}</pre>`,
      text: `MeetReady White-Label Kit Order ${prefix}${orderRef}\nSubtotal: $${estimatedTotalUsd}\n\n${apliiqBatchCsv}`,
    });
    emailDispatched = emailRes.delivered;
  }

  return {
    orderRef,
    routing,
    apliiqBatchCsv,
    printfulDraftId,
    apliiqOrderId,
    emailDispatched,
  };
}

interface StripeMerchSessionPayload {
  id?: string;
  payment_status?: string;
  amount_total?: number;
  client_reference_id?: string;
  customer_email?: string;
  customer_details?: {
    name?: string;
    email?: string;
    phone?: string;
    address?: {
      line1?: string;
      city?: string;
      state?: string;
      postal_code?: string;
      country?: string;
    };
  };
  shipping_details?: {
    name?: string;
    address?: {
      line1?: string;
      city?: string;
      state?: string;
      postal_code?: string;
      country?: string;
    };
  };
  metadata?: Record<string, string>;
}

function buildRecipientFromStripeSession(session: StripeMerchSessionPayload): MerchOrderRecipient {
  const shipAddr = session.shipping_details?.address || session.customer_details?.address || {};
  return {
    name:
      sanitizeShortText(
        session.shipping_details?.name || session.customer_details?.name || 'MeetReady Customer',
        80
      ) || 'MeetReady Customer',
    email:
      sanitizeShortText(
        session.customer_details?.email || session.customer_email || 'merch@meetready.app',
        120
      ).toLowerCase() || 'merch@meetready.app',
    phone: sanitizeShortText(session.customer_details?.phone, 32) || undefined,
    teamName: sanitizeShortText(session.metadata?.team_name, 80) || undefined,
    address1: sanitizeShortText(shipAddr.line1 || 'Stripe Shipping Verified', 120),
    city: sanitizeShortText(shipAddr.city || 'US', 64),
    stateCode: sanitizeShortText(shipAddr.state || 'CA', 16).toUpperCase(),
    zip: sanitizeShortText(shipAddr.postal_code || '00000', 20),
    countryCode: sanitizeShortText(shipAddr.country || 'US', 4).toUpperCase() || 'US',
    notes: sanitizeShortText(session.metadata?.notes, 300) || undefined,
  };
}

async function fulfillStripeMerchSessionOnce(
  session: StripeMerchSessionPayload
): Promise<FulfilledMerchRecord | null> {
  const sessionId = sanitizeShortText(session.id, 120);
  if (!sessionId) return null;
  if (session.payment_status !== 'paid') return null;
  if (session.metadata?.kind !== 'MERCH_ORDER') return null;

  let rawItems: unknown = [];
  try {
    rawItems = JSON.parse(session.metadata?.items_json || '[]');
  } catch {
    return null;
  }

  const check = validateMerchLineItems(rawItems);
  if (!check.ok || !check.items) return null;

  const orderRef =
    sanitizeShortText(session.metadata?.order_ref || session.client_reference_id, 48) ||
    `MR-ORD-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  const vaultKey = buildMerchSessionVaultKey(sessionId);

  return withVaultLock(vaultKey, async () => {
    const existing = await loadTenantVaultAsync<StoredMerchSessionRecord | null>(vaultKey, null);
    if (existing && (existing.status === 'FULFILLED' || existing.status === 'PROCESSING')) {
      return {
        orderRef: existing.orderRef,
        routing: existing.routing || [],
        apliiqBatchCsv: existing.apliiqBatchCsv || '',
        printfulDraftId: existing.printfulDraftId,
        apliiqOrderId: existing.apliiqOrderId,
        emailDispatched: Boolean(existing.emailDispatched),
      };
    }

    // Cross-Lambda atomic claim in PostgreSQL thresh_stripe_events (ON CONFLICT DO NOTHING)
    const pgClaim = await recordStripeEventPostgresAsync({
      eventId: `merch_session:${sessionId}`,
      eventType: 'merch.checkout.session.fulfilled',
    });
    if (pgClaim && !pgClaim.inserted) {
      const raced = await loadTenantVaultAsync<StoredMerchSessionRecord | null>(vaultKey, null);
      if (raced) {
        return {
          orderRef: raced.orderRef,
          routing: raced.routing || [],
          apliiqBatchCsv: raced.apliiqBatchCsv || '',
          printfulDraftId: raced.printfulDraftId,
          apliiqOrderId: raced.apliiqOrderId,
          emailDispatched: Boolean(raced.emailDispatched),
        };
      }
      return {
        orderRef,
        routing: [],
        apliiqBatchCsv: '',
        emailDispatched: false,
      };
    }

    const startedAt = new Date().toISOString();
    await saveTenantVaultAsync<StoredMerchSessionRecord>(vaultKey, {
      status: 'PROCESSING',
      startedAt,
      orderRef,
      routing: [],
      apliiqBatchCsv: '',
      emailDispatched: false,
    });
    testCreatedMerchVaultKeys.add(vaultKey);

    const recipient = buildRecipientFromStripeSession(session);
    const fulfilled = await dispatchWhiteLabelMerchFulfillment({
      orderRef,
      recipient,
      validatedItems: check.items!,
      autoConfirmPaid: true,
      paymentLabel: 'PAID · Stripe',
    });

    await saveTenantVaultAsync<StoredMerchSessionRecord>(vaultKey, {
      status: 'FULFILLED',
      startedAt,
      ...fulfilled,
    });

    return fulfilled;
  });
}

merchRouter.get('/api/merch/status', (_req: Request, res: Response) => {
  const stripeCheckoutConfigured = Boolean((process.env.STRIPE_SECRET_KEY || '').trim());
  const stripeWebhookConfigured = Boolean(
    (process.env.STRIPE_MERCH_WEBHOOK_SECRET || process.env.STRIPE_WEBHOOK_SECRET || '').trim()
  );
  const shopifyStorefrontUrl = resolveShopifyStorefrontUrl();
  const storeMode = stripeCheckoutConfigured
    ? 'STRIPE_CHECKOUT'
    : shopifyStorefrontUrl
      ? 'SHOPIFY_STOREFRONT'
      : 'ORDER_REQUEST';

  res.json({
    ok: true,
    printfulConfigured: Boolean((process.env.PRINTFUL_API_KEY || '').trim()),
    apliiqConfigured: Boolean(
      (process.env.APLIIQ_API_KEY || '').trim() && (process.env.APLIIQ_API_URL || '').trim()
    ),
    resendConfigured: isResendConfigured(),
    stripeCheckoutConfigured,
    stripeWebhookConfigured,
    shopifyStorefrontUrl,
    storeMode,
    freeShippingThresholdUsd: MERCH_FREE_SHIPPING_THRESHOLD_USD,
    flatShippingUsd: MERCH_FLAT_SHIPPING_USD,
    whiteLabelGuarantee: true,
  });
});

merchRouter.post('/api/merch/checkout', async (req: Request, res: Response) => {
  try {
    const rl = await checkDistributedRateLimitAsync(
      `merch_checkout:${getClientRateLimitIp(req)}`,
      20,
      15 * 60_000
    );
    if (!rl.allowed) {
      res.status(429).json({
        ok: false,
        error: 'Too many checkout attempts. Please wait a few minutes before retrying.',
      });
      return;
    }

    const body = (req.body || {}) as {
      items?: unknown;
      customerEmail?: unknown;
      teamName?: unknown;
      notes?: unknown;
      preferShopify?: unknown;
    };

    const validated = validateMerchLineItems(body.items);
    if (!validated.ok || !validated.items) {
      res.status(400).json({ ok: false, error: validated.error });
      return;
    }

    const subtotalUsd = validated.items.reduce((sum, l) => sum + l.lineTotalUsd, 0);
    const shippingUsd = computeMerchShippingUsd(subtotalUsd);
    const totalUsd = subtotalUsd + shippingUsd;
    const dateSlug = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const orderRef = `MR-ORD-${dateSlug}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const stripeKey = (process.env.STRIPE_SECRET_KEY || '').trim();
    const shopifyUrl = resolveShopifyStorefrontUrl();

    if (shopifyUrl && (body.preferShopify === true || !stripeKey)) {
      res.json({
        ok: true,
        mode: 'SHOPIFY_STOREFRONT',
        orderRef,
        checkoutUrl: shopifyUrl,
        subtotalUsd,
        shippingUsd,
        totalUsd,
      });
      return;
    }

    if (!stripeKey) {
      res.status(503).json({
        ok: false,
        stripeConfigured: false,
        error: 'Stripe Checkout is not configured yet. Use the Direct White-Label Order form below.',
      });
      return;
    }

    const origin = resolveMerchOrigin(req);
    const cleanEmail = sanitizeShortText(body.customerEmail, 120).toLowerCase();
    const cleanTeam = sanitizeShortText(body.teamName, 80);
    const cleanNotes = sanitizeShortText(body.notes, 240);

    const form = new URLSearchParams();
    form.set('mode', 'payment');
    // Physical white-label merch requires shipping parameters, which are incompatible with Stripe Managed Payments.
    form.set('managed_payments[enabled]', 'false');
    form.set('allow_promotion_codes', 'true');
    form.set('shipping_address_collection[allowed_countries][0]', 'US');
    form.set('phone_number_collection[enabled]', 'true');
    if (process.env.STRIPE_AUTOMATIC_TAX === 'true') {
      form.set('automatic_tax[enabled]', 'true');
    }
    form.set('client_reference_id', orderRef);
    form.set('success_url', `${origin}/merch?checkout=success&session_id={CHECKOUT_SESSION_ID}`);
    form.set('cancel_url', `${origin}/merch?checkout=cancelled`);

    if (cleanEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      form.set('customer_email', cleanEmail);
    }

    validated.items.forEach((line, idx) => {
      const prefix = `line_items[${idx}]`;
      form.set(`${prefix}[quantity]`, String(line.quantity));
      form.set(`${prefix}[price_data][currency]`, 'usd');
      form.set(`${prefix}[price_data][unit_amount]`, String(line.product.priceUsd * 100));
      form.set(`${prefix}[price_data][product_data][name]`, `${line.product.name}`);
      form.set(
        `${prefix}[price_data][product_data][description]`,
        `${line.sku} · ${line.color} · ${line.size} · White-Label`
      );
      if (origin.startsWith('https://')) {
        form.set(`${prefix}[price_data][product_data][images][0]`, `${origin}${line.product.imageSrc}`);
      }
    });

    form.set('shipping_options[0][shipping_rate_data][type]', 'fixed_amount');
    form.set('shipping_options[0][shipping_rate_data][fixed_amount][amount]', String(shippingUsd * 100));
    form.set('shipping_options[0][shipping_rate_data][fixed_amount][currency]', 'usd');
    form.set(
      'shipping_options[0][shipping_rate_data][display_name]',
      shippingUsd === 0
        ? `Free US White-Label Shipping ($${MERCH_FREE_SHIPPING_THRESHOLD_USD}+)`
        : 'Standard US White-Label Shipping'
    );

    const compactItems = validated.items.map((l) => ({
      sku: l.sku,
      color: l.color,
      size: l.size,
      quantity: l.quantity,
    }));
    form.set('metadata[kind]', 'MERCH_ORDER');
    form.set('metadata[order_ref]', orderRef);
    form.set('metadata[items_json]', JSON.stringify(compactItems).slice(0, 490));
    if (cleanTeam) form.set('metadata[team_name]', cleanTeam);
    if (cleanNotes) form.set('metadata[notes]', cleanNotes);

    const postCheckoutSession = async () => {
      const resp = await fetch('https://api.stripe.com/v1/checkout/sessions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${stripeKey}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: form.toString(),
        signal: AbortSignal.timeout(10_000),
      });
      const json = (await resp.json().catch(() => ({}))) as {
        id?: string;
        url?: string;
        error?: { message?: string };
      };
      return { resp, json };
    };

    let { resp: stripeResp, json: stripeData } = await postCheckoutSession();
    if (
      stripeResp.status === 400 &&
      /unknown parameter.*managed_payments/i.test(stripeData.error?.message || '')
    ) {
      form.delete('managed_payments[enabled]');
      ({ resp: stripeResp, json: stripeData } = await postCheckoutSession());
    }

    if (!stripeResp.ok || !stripeData.id || !stripeData.url) {
      res.status(502).json({
        ok: false,
        error: stripeData.error?.message || `Stripe Checkout returned HTTP ${stripeResp.status}.`,
      });
      return;
    }

    res.json({
      ok: true,
      mode: 'STRIPE_CHECKOUT',
      sessionId: stripeData.id,
      checkoutUrl: stripeData.url,
      orderRef,
      subtotalUsd,
      shippingUsd,
      totalUsd,
    });
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to start Stripe Checkout session.',
    });
  }
});

merchRouter.get('/api/merch/checkout/session', async (req: Request, res: Response) => {
  try {
    const sessionId = sanitizeShortText(req.query.session_id, 120);
    if (!/^cs_(test|live)_[a-zA-Z0-9_]+$/.test(sessionId)) {
      res.status(400).json({ ok: false, error: 'Invalid Stripe Checkout session_id.' });
      return;
    }

    const stripeKey = (process.env.STRIPE_SECRET_KEY || '').trim();
    if (!stripeKey) {
      res.status(503).json({ ok: false, error: 'Stripe Checkout is not configured.' });
      return;
    }

    const resp = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${stripeKey}` },
      signal: AbortSignal.timeout(10_000),
    });
    const session = (await resp.json().catch(() => ({}))) as StripeMerchSessionPayload & {
      error?: { message?: string };
    };

    if (!resp.ok || !session.id) {
      res.status(502).json({
        ok: false,
        error: session.error?.message || `Stripe session lookup failed (${resp.status}).`,
      });
      return;
    }

    if (session.payment_status !== 'paid') {
      res.status(402).json({
        ok: false,
        paymentStatus: session.payment_status || 'unpaid',
        error: 'Payment has not completed yet for this Stripe session.',
      });
      return;
    }

    const fulfilled = await fulfillStripeMerchSessionOnce(session);
    if (!fulfilled) {
      res.status(400).json({
        ok: false,
        error: 'Stripe session does not match a valid MeetReady merch order.',
      });
      return;
    }

    res.json({
      ok: true,
      orderRef: fulfilled.orderRef,
      paymentStatus: session.payment_status,
      estimatedTotalUsd:
        typeof session.amount_total === 'number' ? Math.round(session.amount_total / 100) : 0,
      routing: fulfilled.routing,
      ...(fulfilled.printfulDraftId ? { printfulDraftId: fulfilled.printfulDraftId } : {}),
      ...(fulfilled.apliiqOrderId ? { apliiqOrderId: fulfilled.apliiqOrderId } : {}),
      emailDispatched: fulfilled.emailDispatched,
    });
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to verify Stripe Checkout session.',
    });
  }
});

merchRouter.post('/api/merch/stripe/webhook', async (req: Request, res: Response) => {
  const webhookSecret = (
    process.env.STRIPE_MERCH_WEBHOOK_SECRET ||
    process.env.STRIPE_WEBHOOK_SECRET ||
    ''
  ).trim();
  if (!webhookSecret) {
    res.status(503).json({
      ok: false,
      error: 'STRIPE_MERCH_WEBHOOK_SECRET is not configured.',
    });
    return;
  }

  const reqWithRaw = req as Request & { rawBody?: Buffer };
  const rawBody = reqWithRaw.rawBody
    ? reqWithRaw.rawBody
    : Buffer.isBuffer(req.body)
      ? req.body
      : req.body && typeof req.body === 'object' && Object.keys(req.body).length > 0
        ? Buffer.from(JSON.stringify(req.body), 'utf8')
        : undefined;

  if (!rawBody || rawBody.length === 0) {
    res.status(400).json({ ok: false, error: 'Missing raw Stripe webhook payload.' });
    return;
  }

  const sigHeader = String(req.headers['stripe-signature'] || '');
  const sigCheck = verifyStripeWebhookSignature({
    rawBody,
    signatureHeader: sigHeader,
    webhookSecret,
    toleranceSecs: 300,
  });
  if (!sigCheck.valid) {
    res.status(400).json({ ok: false, error: sigCheck.reason || 'Invalid Stripe signature.' });
    return;
  }

  let event: {
    id?: string;
    type?: string;
    data?: { object?: StripeMerchSessionPayload };
  };
  try {
    event = JSON.parse(rawBody.toString('utf8'));
  } catch {
    res.status(400).json({ ok: false, error: 'Invalid JSON payload in Stripe webhook.' });
    return;
  }

  if (
    (event.type === 'checkout.session.completed' ||
      event.type === 'checkout.session.async_payment_succeeded') &&
    event.data?.object
  ) {
    const fulfilled = await fulfillStripeMerchSessionOnce(event.data.object);
    res.json({
      ok: true,
      received: true,
      eventType: event.type,
      fulfilled: Boolean(fulfilled),
      ...(fulfilled ? { orderRef: fulfilled.orderRef, routing: fulfilled.routing } : {}),
    });
    return;
  }

  res.json({ ok: true, received: true, ignored: true, eventType: event.type });
});

merchRouter.post('/api/merch/orders', async (req: Request, res: Response) => {
  try {
    const claims = getVerifiedSessionClaims(req);
    if (!claims || !isCanonicalAuthenticatedClaims(claims)) {
      res.status(401).json({
        ok: false,
        error: 'Sign in with a MeetReady account to submit a direct white-label kit order.',
      });
      return;
    }

    const rl = await checkDistributedRateLimitAsync(
      `merch_order:${getClientRateLimitIp(req)}`,
      15,
      15 * 60_000
    );
    if (!rl.allowed) {
      res.status(429).json({
        ok: false,
        error: 'Too many kit order requests. Please wait a few minutes before retrying.',
      });
      return;
    }

    const body = (req.body || {}) as {
      items?: unknown;
      recipient?: Record<string, unknown>;
    };

    const validated = validateMerchLineItems(body.items);
    if (!validated.ok || !validated.items) {
      res.status(400).json({ ok: false, error: validated.error });
      return;
    }

    const rawRecipient = body.recipient || {};
    const recipient: MerchOrderRecipient = {
      name: sanitizeShortText(rawRecipient.name, 80),
      email: sanitizeShortText(rawRecipient.email, 120).toLowerCase(),
      phone: sanitizeShortText(rawRecipient.phone, 32) || undefined,
      teamName: sanitizeShortText(rawRecipient.teamName, 80) || undefined,
      address1: sanitizeShortText(rawRecipient.address1, 120),
      city: sanitizeShortText(rawRecipient.city, 64),
      stateCode: sanitizeShortText(rawRecipient.stateCode, 16).toUpperCase(),
      zip: sanitizeShortText(rawRecipient.zip, 20),
      countryCode: sanitizeShortText(rawRecipient.countryCode, 4).toUpperCase() || 'US',
      notes: sanitizeShortText(rawRecipient.notes, 300) || undefined,
    };

    if (
      recipient.name.length < 2 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient.email) ||
      recipient.address1.length < 4 ||
      recipient.city.length < 2 ||
      recipient.stateCode.length < 2 ||
      recipient.zip.length < 3
    ) {
      res.status(400).json({
        ok: false,
        error: 'Enter valid name, email, street address, city, state, and ZIP code.',
      });
      return;
    }

    const estimatedTotalUsd = validated.items.reduce((sum, line) => sum + line.lineTotalUsd, 0);
    const dateSlug = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const orderRef = `MR-ORD-${dateSlug}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const fulfilled = await dispatchWhiteLabelMerchFulfillment({
      orderRef,
      recipient,
      validatedItems: validated.items,
      autoConfirmPaid: false,
    });

    res.status(201).json({
      ok: true,
      orderRef: fulfilled.orderRef,
      estimatedTotalUsd,
      routing: fulfilled.routing,
      apliiqBatchCsv: fulfilled.apliiqBatchCsv,
      ...(fulfilled.printfulDraftId ? { printfulDraftId: fulfilled.printfulDraftId } : {}),
      ...(fulfilled.apliiqOrderId ? { apliiqOrderId: fulfilled.apliiqOrderId } : {}),
      emailDispatched: fulfilled.emailDispatched,
    });
  } catch (err) {
    res.status(400).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to process white-label merch order.',
    });
  }
});
