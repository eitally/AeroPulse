import crypto from 'crypto';
import express, { type Request, type Response } from 'express';
import {
  buildWhiteLabelFulfillmentCsv,
  findMerchProductBySku,
  type MerchCatalogProduct,
  type MerchFulfillmentChannel,
  type MerchOrderLineInput,
  type MerchOrderRecipient,
} from '../../src/data/merchCatalog.ts';
import {
  checkDistributedRateLimitAsync,
  getClientRateLimitIp,
} from '../rateLimiter.ts';
import { escapeHtml } from '../securityUtils.ts';
import {
  isResendConfigured,
  sendEmailViaResend,
} from '../teamEmailAndOtpService.ts';

export const merchRouter = express.Router();

interface MerchRouteChannelStatus {
  channel: MerchFulfillmentChannel;
  status: 'SUBMITTED_API' | 'QUEUED_CSV_BATCH';
  externalOrderId?: string;
  itemCount: number;
}

function sanitizeShortText(raw: unknown, maxLen: number): string {
  return String(raw ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, maxLen);
}

function parsePrintfulVariantMap(): Record<string, number> {
  const raw = (process.env.PRINTFUL_VARIANT_MAP_JSON || '').trim();
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      const n = Number(v);
      if (Number.isInteger(n) && n > 0) {
        out[k.trim().toUpperCase()] = n;
      }
    }
    return out;
  } catch {
    return {};
  }
}

function resolvePrintfulVariantId(
  variantMap: Record<string, number>,
  item: MerchOrderLineInput
): number | undefined {
  const specificKey = `${item.sku}|${item.color}|${item.size}`.toUpperCase();
  const sizeKey = `${item.sku}|${item.size}`.toUpperCase();
  return variantMap[specificKey] || variantMap[sizeKey] || variantMap[item.sku.toUpperCase()];
}

merchRouter.get('/api/merch/status', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    printfulConfigured: Boolean((process.env.PRINTFUL_API_KEY || '').trim()),
    apliiqConfigured: Boolean(
      (process.env.APLIIQ_API_KEY || '').trim() &&
        (process.env.APLIIQ_API_URL || '').trim()
    ),
    resendConfigured: isResendConfigured(),
    whiteLabelGuarantee: true,
  });
});

merchRouter.post('/api/merch/orders', async (req: Request, res: Response) => {
  try {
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

    const rawItems = Array.isArray(body.items) ? body.items : [];
    if (rawItems.length === 0 || rawItems.length > 25) {
      res.status(400).json({
        ok: false,
        error: 'Select between 1 and 25 catalog items before submitting an order kit.',
      });
      return;
    }

    const validatedItems: Array<
      MerchOrderLineInput & { product: MerchCatalogProduct; lineTotalUsd: number }
    > = [];
    for (const raw of rawItems) {
      const row = (raw || {}) as Record<string, unknown>;
      const sku = sanitizeShortText(row.sku, 32).toUpperCase();
      const product = findMerchProductBySku(sku);
      if (!product) {
        res.status(400).json({ ok: false, error: `Unknown merch SKU: ${sku}` });
        return;
      }
      const quantity = Math.floor(Number(row.quantity || 1));
      if (!Number.isFinite(quantity) || quantity < 1 || quantity > 50) {
        res.status(400).json({
          ok: false,
          error: `Quantity for ${product.name} must be between 1 and 50.`,
        });
        return;
      }
      const color =
        sanitizeShortText(row.color, 60) || product.colors[0]?.name || 'Default';
      const size =
        sanitizeShortText(row.size, 24) || product.sizes[0] || 'Standard';
      validatedItems.push({
        sku: product.sku,
        color,
        size,
        quantity,
        product,
        lineTotalUsd: product.priceUsd * quantity,
      });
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
      countryCode:
        sanitizeShortText(rawRecipient.countryCode, 4).toUpperCase() || 'US',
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

    const estimatedTotalUsd = validatedItems.reduce(
      (sum, line) => sum + line.lineTotalUsd,
      0
    );
    const dateSlug = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const orderRef = `MR-ORD-${dateSlug}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const apliiqBatchCsv = buildWhiteLabelFulfillmentCsv({
      orderRef,
      recipient,
      items: validatedItems,
    });

    const routing: MerchRouteChannelStatus[] = [];

    // 1. Printful REST API Draft/Confirm Order (100% White-Label packing_slip)
    const printfulItems = validatedItems.filter(
      (i) => i.product.fulfillmentChannel === 'PRINTFUL'
    );
    let printfulDraftId: string | undefined;
    if (printfulItems.length > 0) {
      const printfulApiKey = (process.env.PRINTFUL_API_KEY || '').trim();
      const variantMap = parsePrintfulVariantMap();
      const mappedPrintfulItems = printfulItems
        .map((line) => ({
          variant_id: resolvePrintfulVariantId(variantMap, line),
          quantity: line.quantity,
          retail_price: line.product.priceUsd.toFixed(2),
          name: `${line.product.name} (${line.color} · ${line.size})`,
        }))
        .filter((i) => typeof i.variant_id === 'number' && i.variant_id > 0);

      let submittedPrintful = false;
      if (printfulApiKey && mappedPrintfulItems.length === printfulItems.length) {
        const autoConfirm = process.env.PRINTFUL_AUTO_CONFIRM === 'true';
        const endpoint = `https://api.printful.com/orders${autoConfirm ? '?confirm=true' : ''}`;
        const storeId = (process.env.PRINTFUL_STORE_ID || '').trim();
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
              email: 'merch@meetready.app',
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

    // 2. Apliiq Brands Private-Label Fulfillment (REST API when provisioned, or ready CSV manifest)
    const apliiqItems = validatedItems.filter(
      (i) => i.product.fulfillmentChannel === 'APLIIQ'
    );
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
      const lineHtml = validatedItems
        .map(
          (i) =>
            `<li><code>${escapeHtml(i.sku)}</code> (${escapeHtml(i.product.fulfillmentChannel)}): <strong>${escapeHtml(i.product.name)}</strong> — ${escapeHtml(i.color)}, ${escapeHtml(i.size)} × ${i.quantity} ($${i.lineTotalUsd})</li>`
        )
        .join('');
      const emailRes = await sendEmailViaResend({
        to: opsEmail,
        subject: `[MeetReady Merch] ${orderRef} · $${estimatedTotalUsd} · ${recipient.teamName || recipient.name}`,
        html: `<p><strong>White-Label Kit Request ${escapeHtml(orderRef)}</strong></p><ul>${lineHtml}</ul><p>Estimated Total: <strong>$${estimatedTotalUsd}</strong></p><pre>${escapeHtml(apliiqBatchCsv)}</pre>`,
        text: `MeetReady White-Label Kit Request ${orderRef}\nTotal: $${estimatedTotalUsd}\n\n${apliiqBatchCsv}`,
      });
      emailDispatched = emailRes.delivered;
    }

    res.status(201).json({
      ok: true,
      orderRef,
      estimatedTotalUsd,
      routing,
      apliiqBatchCsv,
      ...(printfulDraftId ? { printfulDraftId } : {}),
      ...(apliiqOrderId ? { apliiqOrderId } : {}),
      emailDispatched,
    });
  } catch (err) {
    res.status(400).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to process white-label merch order.',
    });
  }
});
