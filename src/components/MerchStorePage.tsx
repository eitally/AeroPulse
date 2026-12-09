import React, { useEffect, useMemo, useState } from 'react';
import {
  computeMerchShippingUsd,
  MERCH_CATALOG_PRODUCTS,
  MERCH_FLAT_SHIPPING_USD,
  MERCH_FREE_SHIPPING_THRESHOLD_USD,
  type MerchCatalogProduct,
  type MerchFulfillmentChannel,
} from '../data/merchCatalog';
import { AeroPulseLogo } from './AeroPulseLogo';
import {
  CaretLeft,
  Check,
  CornersOut,
  Download,
  Lock,
  Moon,
  Send,
  ShieldCheck,
  Sun,
  Trash,
  X,
} from './icons/PhosphorIcons';

export interface MerchStorePageProps {
  isDark: boolean;
  onToggleDark: () => void;
  hasActiveWorkspace: boolean;
  onExitMerch: () => void;
}

export { MERCH_CATALOG_PRODUCTS, type MerchCatalogProduct };

interface MerchBagLine {
  key: string;
  sku: string;
  name: string;
  color: string;
  size: string;
  priceUsd: number;
  quantity: number;
  fulfillmentChannel: MerchFulfillmentChannel;
}

interface MerchOrderReceipt {
  orderRef: string;
  estimatedTotalUsd: number;
  routing: Array<{
    channel: MerchFulfillmentChannel;
    status: 'SUBMITTED_API' | 'QUEUED_CSV_BATCH';
    externalOrderId?: string;
    itemCount: number;
  }>;
  apliiqBatchCsv: string;
  printfulDraftId?: string;
  apliiqOrderId?: string;
  emailDispatched?: boolean;
  paymentStatus?: string;
  shippingName?: string;
}

interface MerchStoreStatus {
  storeMode: 'STRIPE_CHECKOUT' | 'SHOPIFY_STOREFRONT' | 'ORDER_REQUEST';
  stripeCheckoutConfigured: boolean;
  shopifyStorefrontUrl: string | null;
  printfulConfigured: boolean;
  apliiqConfigured: boolean;
  freeShippingThresholdUsd: number;
  flatShippingUsd: number;
  whiteLabelGuarantee: boolean;
}

const DEFAULT_STORE_STATUS: MerchStoreStatus = {
  storeMode: 'ORDER_REQUEST',
  stripeCheckoutConfigured: false,
  shopifyStorefrontUrl: null,
  printfulConfigured: false,
  apliiqConfigured: false,
  freeShippingThresholdUsd: MERCH_FREE_SHIPPING_THRESHOLD_USD,
  flatShippingUsd: MERCH_FLAT_SHIPPING_USD,
  whiteLabelGuarantee: true,
};

const CHANNEL_DISPLAY_LABEL: Record<MerchFulfillmentChannel, string> = {
  PRINTFUL: 'Printful White-Label',
  APLIIQ: 'Apliiq Private-Label',
  LOCAL_PRINT_OPS: 'Trackside Print Ops',
};

export const MerchStorePage: React.FC<MerchStorePageProps> = ({
  isDark,
  onToggleDark,
  hasActiveWorkspace,
  onExitMerch,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | MerchCatalogProduct['category']>('ALL');
  const [selectedColorById, setSelectedColorById] = useState<Record<string, number>>({});
  const [selectedSizeById, setSelectedSizeById] = useState<Record<string, string>>({});
  const [viewSideById, setViewSideById] = useState<Record<string, 'primary' | 'secondary'>>({});
  const [lightboxProduct, setLightboxProduct] = useState<MerchCatalogProduct | null>(null);
  const [storeStatus, setStoreStatus] = useState<MerchStoreStatus>(DEFAULT_STORE_STATUS);
  const [bagItems, setBagItems] = useState<MerchBagLine[]>([]);
  const [orderNotice, setOrderNotice] = useState<string | null>(null);
  const [recipientName, setRecipientName] = useState('');
  const [recipientEmail, setRecipientEmail] = useState('');
  const [teamName, setTeamName] = useState('');
  const [address1, setAddress1] = useState('');
  const [city, setCity] = useState('');
  const [stateCode, setStateCode] = useState('CA');
  const [zip, setZip] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isStartingStripe, setIsStartingStripe] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [orderReceipt, setOrderReceipt] = useState<MerchOrderReceipt | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/merch/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data?.ok) {
          setStoreStatus({
            storeMode: data.storeMode || 'ORDER_REQUEST',
            stripeCheckoutConfigured: Boolean(data.stripeCheckoutConfigured),
            shopifyStorefrontUrl:
              typeof data.shopifyStorefrontUrl === 'string' ? data.shopifyStorefrontUrl : null,
            printfulConfigured: Boolean(data.printfulConfigured),
            apliiqConfigured: Boolean(data.apliiqConfigured),
            freeShippingThresholdUsd:
              typeof data.freeShippingThresholdUsd === 'number'
                ? data.freeShippingThresholdUsd
                : MERCH_FREE_SHIPPING_THRESHOLD_USD,
            flatShippingUsd:
              typeof data.flatShippingUsd === 'number'
                ? data.flatShippingUsd
                : MERCH_FLAT_SHIPPING_USD,
            whiteLabelGuarantee: data.whiteLabelGuarantee !== false,
          });
        }
      })
      .catch(() => {
        // Offline / local preview gracefully keeps defaults
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const checkoutState = params.get('checkout');
    const sessionId = params.get('session_id');

    if (checkoutState === 'cancelled') {
      setOrderNotice('Stripe checkout was cancelled — your kit items are still waiting below.');
      return;
    }
    if (checkoutState === 'success' && sessionId) {
      let cancelled = false;
      fetch(`/api/merch/checkout/session?session_id=${encodeURIComponent(sessionId)}`)
        .then(async (resp) => {
          const data = (await resp.json().catch(() => ({}))) as {
            ok?: boolean;
            error?: string;
          } & Partial<MerchOrderReceipt>;
          if (cancelled) return;
          if (!resp.ok || !data.ok || !data.orderRef) {
            setSubmitError(data.error || 'Could not confirm completed Stripe merch session.');
            return;
          }
          setOrderReceipt({
            orderRef: data.orderRef,
            estimatedTotalUsd: data.estimatedTotalUsd ?? 0,
            routing: data.routing || [],
            apliiqBatchCsv: data.apliiqBatchCsv || '',
            printfulDraftId: data.printfulDraftId,
            apliiqOrderId: data.apliiqOrderId,
            emailDispatched: data.emailDispatched,
            paymentStatus: data.paymentStatus || 'paid',
            shippingName: data.shippingName,
          });
          setOrderNotice(`Paid via Stripe Checkout · Confirmed ${data.orderRef} for dispatch.`);
        })
        .catch(() => {
          if (!cancelled) {
            setSubmitError('Network error verifying completed Stripe merch session.');
          }
        });
      return () => {
        cancelled = true;
      };
    }
  }, []);

  useEffect(() => {
    if (!lightboxProduct) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setLightboxProduct(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxProduct]);

  const visibleProducts = useMemo(
    () =>
      categoryFilter === 'ALL'
        ? MERCH_CATALOG_PRODUCTS
        : MERCH_CATALOG_PRODUCTS.filter((p) => p.category === categoryFilter),
    [categoryFilter]
  );

  const bagItemCount = useMemo(
    () => bagItems.reduce((sum, item) => sum + item.quantity, 0),
    [bagItems]
  );

  const bagSubtotal = useMemo(
    () => bagItems.reduce((sum, item) => sum + item.priceUsd * item.quantity, 0),
    [bagItems]
  );

  const bagShippingUsd = useMemo(
    () => computeMerchShippingUsd(bagSubtotal),
    [bagSubtotal]
  );

  const bagGrandTotal = bagSubtotal + bagShippingUsd;
  const remainingForFreeShipping = Math.max(
    0,
    storeStatus.freeShippingThresholdUsd - bagSubtotal
  );

  const handleAddToKit = (product: MerchCatalogProduct) => {
    const colorIdx = selectedColorById[product.id] ?? 0;
    const chosenColor = product.colors[colorIdx] || product.colors[0];
    const chosenSize = selectedSizeById[product.id] || product.sizes[0];
    const lineKey = `${product.sku}|${chosenColor.name}|${chosenSize}`;
    setOrderReceipt(null);
    setSubmitError(null);
    setBagItems((prev) => {
      const existing = prev.find((l) => l.key === lineKey);
      if (existing) {
        return prev.map((l) =>
          l.key === lineKey ? { ...l, quantity: Math.min(50, l.quantity + 1) } : l
        );
      }
      return [
        ...prev,
        {
          key: lineKey,
          sku: product.sku,
          name: product.name,
          color: chosenColor.name,
          size: chosenSize,
          priceUsd: product.priceUsd,
          quantity: 1,
          fulfillmentChannel: product.fulfillmentChannel,
        },
      ];
    });
    setOrderNotice(`Added ${product.name} (${chosenColor.name} · ${chosenSize}) to kit.`);
  };

  const handleStripeCheckout = async (preferShopify = false) => {
    if (bagItems.length === 0 || isStartingStripe || isSubmitting) return;
    setIsStartingStripe(true);
    setSubmitError(null);
    try {
      const resp = await fetch('/api/merch/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: bagItems.map((l) => ({
            sku: l.sku,
            color: l.color,
            size: l.size,
            quantity: l.quantity,
          })),
          customerEmail: recipientEmail.trim() || undefined,
          teamName: teamName.trim() || undefined,
          preferShopify,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        checkoutUrl?: string;
        error?: string;
      };
      if (!resp.ok || !data.ok || !data.checkoutUrl) {
        setSubmitError(
          data.error || 'Could not launch hosted Stripe Checkout. Try the Direct PO form below.'
        );
        return;
      }
      window.location.assign(data.checkoutUrl);
    } catch {
      setSubmitError('Network error starting hosted checkout.');
    } finally {
      setIsStartingStripe(false);
    }
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (bagItems.length === 0 || isSubmitting || isStartingStripe) return;
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const resp = await fetch('/api/merch/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: bagItems.map((l) => ({
            sku: l.sku,
            color: l.color,
            size: l.size,
            quantity: l.quantity,
          })),
          recipient: {
            name: recipientName,
            email: recipientEmail,
            teamName,
            address1,
            city,
            stateCode,
            zip,
            countryCode: 'US',
          },
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      } & Partial<MerchOrderReceipt>;
      if (!resp.ok || !data.ok || !data.orderRef) {
        setSubmitError(data.error || 'Could not submit white-label kit order.');
        return;
      }
      setOrderReceipt({
        orderRef: data.orderRef,
        estimatedTotalUsd: data.estimatedTotalUsd ?? bagSubtotal,
        routing: data.routing || [],
        apliiqBatchCsv: data.apliiqBatchCsv || '',
        printfulDraftId: data.printfulDraftId,
        apliiqOrderId: data.apliiqOrderId,
        emailDispatched: data.emailDispatched,
      });
      setBagItems([]);
      setOrderNotice(`Order ${data.orderRef} queued cleanly for white-label fulfillment.`);
    } catch {
      setSubmitError('Network error submitting white-label order.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDownloadReceiptCsv = () => {
    if (!orderReceipt?.apliiqBatchCsv) return;
    const blob = new Blob([orderReceipt.apliiqBatchCsv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${orderReceipt.orderRef}-white-label-batch.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const mailtoOrderHref = useMemo(() => {
    const summary = bagItems
      .map(
        (i, idx) =>
          `${idx + 1}. ${i.sku} — ${i.name} (${i.color}, ${i.size}) × ${i.quantity} — $${i.priceUsd * i.quantity}`
      )
      .join('\n');
    const subject = encodeURIComponent(`MeetReady Trackside Merch Order (${bagItemCount} items)`);
    const body = encodeURIComponent(
      `Hi MeetReady Merch Desk,\n\nPlease fulfill my white-label trackside apparel & kit order:\n\n${summary}\n\nSubtotal: $${bagSubtotal}\nShipping: $${bagShippingUsd}\nTotal: $${bagGrandTotal}\n\nShipping Address & Team Name (if applicable):\n`
    );
    return `mailto:merch@meetready.app?subject=${subject}&body=${body}`;
  }, [bagItems, bagItemCount, bagSubtotal, bagShippingUsd, bagGrandTotal]);

  const activeLightboxSide = lightboxProduct
    ? viewSideById[lightboxProduct.id] || 'primary'
    : 'primary';
  const activeLightboxSrc =
    lightboxProduct && activeLightboxSide === 'secondary' && lightboxProduct.secondaryImageSrc
      ? lightboxProduct.secondaryImageSrc
      : lightboxProduct?.imageSrc || '';

  return (
    <div
      data-testid="merch-store-page"
      className="min-h-screen bg-[var(--ap-outer-bg)] text-ap-ink dark:text-ap-chalk flex flex-col"
    >
      <header className="sticky top-0 z-30 border-b border-[var(--mr-wb-hairline)] bg-[var(--ap-header-bg)]/95 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onExitMerch}
              className="min-h-[44px] sm:min-h-[36px] px-3 rounded-full bg-[var(--mr-wb-inset)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <CaretLeft className="w-3.5 h-3.5" />
              <span>{hasActiveWorkspace ? 'Back to App' : 'Back'}</span>
            </button>
            <AeroPulseLogo size="sm" surface="auto" />
          </div>

          <nav aria-label="Merch editorial navigation" className="hidden md:flex items-center gap-6 text-xs font-semibold">
            <a
              href="/for-athletic-directors"
              className="text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk transition-colors"
            >
              Schools &amp; ADs
            </a>
            <a
              href="/#for-individual-athletes"
              className="text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk transition-colors"
            >
              Individual Athletes
            </a>
            <a
              href="/docs/"
              className="text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk transition-colors"
            >
              Docs
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {bagItemCount > 0 && (
              <a
                href="#merch-checkout-panel"
                className="min-h-[36px] px-3.5 rounded-full ap-nav-volt-active font-mono text-2xs font-bold inline-flex items-center gap-1.5"
              >
                <span>Kit ({bagItemCount})</span>
                <span className="tabular-nums">${bagGrandTotal}</span>
              </a>
            )}
            <button
              type="button"
              data-testid="merch-theme-toggle"
              onClick={onToggleDark}
              aria-label="Toggle color theme"
              className="w-11 h-11 sm:w-10 sm:h-10 rounded-full bg-[var(--mr-wb-inset)] inline-flex items-center justify-center cursor-pointer"
            >
              {isDark ? (
                <Sun className="w-4 h-4 text-[#FBBF24]" weight="fill" />
              ) : (
                <Moon className="w-4 h-4 text-ap-ink" weight="fill" />
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl w-full mx-auto px-4 sm:px-8 py-8 space-y-8 flex-1">
        <div className="flex flex-wrap items-end justify-between gap-4 pb-6 border-b border-[var(--mr-wb-hairline)]">
          <div className="space-y-2 max-w-2xl">
            <div className="font-mono text-2xs font-bold uppercase tracking-widest ap-text-brand">
              MeetReady Official Storefront · Zero Third-Party Branding
            </div>
            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight">
              Meet-Day Apparel &amp; Trackside Gear
            </h1>
            <p className="text-sm text-ap-muted dark:text-ap-muted-dark leading-relaxed">
              Studio-crafted private-label apparel and field equipment fulfilled to order via Printful white-label packing slips and Apliiq woven neck labels. Free US shipping at ${storeStatus.freeShippingThresholdUsd}+.
            </p>
          </div>

          <div className="flex flex-col sm:items-end gap-2 w-full sm:w-auto">
            <div className="inline-flex items-center gap-1.5 text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
              <ShieldCheck className="w-3.5 h-3.5 ap-ink-emerald" />
              <span>
                {storeStatus.stripeCheckoutConfigured
                  ? 'Live Stripe Checkout · Apple Pay & Cards'
                  : storeStatus.shopifyStorefrontUrl
                    ? 'Shopify Storefront Checkout Connected'
                    : 'Direct White-Label & School PO Dispatch'}
              </span>
            </div>
            <div className="mr-pill-group" role="group" aria-label="Filter merch catalog">
              {(['ALL', 'APPAREL', 'HEADWEAR', 'TRACKSIDE'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={categoryFilter === cat}
                  onClick={() => setCategoryFilter(cat)}
                  className="mr-pill-btn min-h-[44px] sm:min-h-[34px]"
                >
                  {cat === 'ALL'
                    ? 'All Gear'
                    : cat === 'APPAREL'
                      ? 'Apparel'
                      : cat === 'HEADWEAR'
                        ? 'Headwear'
                        : 'Trackside'}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {visibleProducts.map((product) => {
            const colorIdx = selectedColorById[product.id] ?? 0;
            const activeColor = product.colors[colorIdx] || product.colors[0];
            const activeSize = selectedSizeById[product.id] || product.sizes[0];
            const activeSide = viewSideById[product.id] || 'primary';
            const shownSrc =
              activeSide === 'secondary' && product.secondaryImageSrc
                ? product.secondaryImageSrc
                : product.imageSrc;

            return (
              <article
                key={product.id}
                data-testid={`merch-card-${product.id}`}
                className="mr-open-surface p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-4">
                  <div className="relative aspect-square rounded-2xl overflow-hidden bg-[#F6F3EC] group">
                    <button
                      type="button"
                      onClick={() => setLightboxProduct(product)}
                      aria-label={`Zoom ${product.name} studio photograph`}
                      className="w-full h-full block cursor-zoom-in focus:outline-none"
                    >
                      <img
                        src={shownSrc}
                        alt={product.imageAlt}
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                      />
                    </button>

                    <button
                      type="button"
                      onClick={() => setLightboxProduct(product)}
                      aria-label={`Inspect ${product.name}`}
                      className="absolute top-3 right-3 w-9 h-9 rounded-full bg-[#121413]/75 text-[#F6F3EC] backdrop-blur-sm inline-flex items-center justify-center opacity-85 hover:opacity-100 cursor-pointer"
                    >
                      <CornersOut className="w-4 h-4" />
                    </button>

                    {product.secondaryImageSrc && (
                      <div
                        className="absolute bottom-3 left-3 inline-flex rounded-full bg-[#121413]/82 p-0.5 backdrop-blur-sm"
                        role="group"
                        aria-label={`${product.name} angle selector`}
                      >
                        <button
                          type="button"
                          data-testid={`merch-view-front-${product.id}`}
                          aria-pressed={activeSide === 'primary'}
                          onClick={() =>
                            setViewSideById((prev) => ({ ...prev, [product.id]: 'primary' }))
                          }
                          className={`px-2.5 py-1 rounded-full text-[11px] font-mono font-semibold transition-colors cursor-pointer ${
                            activeSide === 'primary'
                              ? 'bg-[#F6F3EC] text-[#121413]'
                              : 'text-[#F6F3EC]/85 hover:text-[#F6F3EC]'
                          }`}
                        >
                          {product.imageLabel || 'Front'}
                        </button>
                        <button
                          type="button"
                          data-testid={`merch-view-back-${product.id}`}
                          aria-pressed={activeSide === 'secondary'}
                          onClick={() =>
                            setViewSideById((prev) => ({ ...prev, [product.id]: 'secondary' }))
                          }
                          className={`px-2.5 py-1 rounded-full text-[11px] font-mono font-semibold transition-colors cursor-pointer ${
                            activeSide === 'secondary'
                              ? 'bg-[#D8FF2A] text-[#121413]'
                              : 'text-[#F6F3EC]/85 hover:text-[#F6F3EC]'
                          }`}
                        >
                          {product.secondaryImageLabel || 'Back'}
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <h2 className="text-base font-bold text-ap-ink dark:text-ap-chalk">
                        {product.name}
                      </h2>
                      <span className="font-mono text-base font-extrabold tabular-nums">
                        ${product.priceUsd}
                      </span>
                    </div>
                    <p className="text-xs font-semibold ap-text-brand">{product.subtitle}</p>
                    <p className="text-xs text-ap-muted dark:text-ap-muted-dark leading-relaxed">
                      {product.details}
                    </p>
                    <div className="text-[11px] font-mono text-ap-muted dark:text-ap-muted-dark pt-0.5">
                      {product.fabricSpec} · {product.shippingEstimate}
                    </div>
                  </div>
                </div>

                <div className="space-y-3 pt-3 border-t border-[var(--mr-wb-hairline)]">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-2xs">
                    <div className="flex items-center gap-1.5">
                      {product.colors.map((c, idx) => (
                        <button
                          key={c.name}
                          type="button"
                          aria-label={`${product.name} color ${c.name}`}
                          aria-pressed={colorIdx === idx}
                          onClick={() =>
                            setSelectedColorById((prev) => ({ ...prev, [product.id]: idx }))
                          }
                          className={`w-6 h-6 rounded-full border-2 cursor-pointer ${
                            colorIdx === idx
                              ? 'ring-2 ring-[var(--ap-school-accent)] border-white dark:border-black'
                              : 'border-black/20 dark:border-white/25'
                          }`}
                          style={{ backgroundColor: c.hex }}
                        />
                      ))}
                      <span className="ml-1 text-ap-muted dark:text-ap-muted-dark font-medium">
                        {activeColor.name}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1">
                      {product.sizes.map((sz) => (
                        <button
                          key={sz}
                          type="button"
                          aria-pressed={activeSize === sz}
                          onClick={() =>
                            setSelectedSizeById((prev) => ({ ...prev, [product.id]: sz }))
                          }
                          className={`min-h-[30px] px-2 rounded-full text-2xs font-mono font-semibold cursor-pointer ${
                            activeSize === sz
                              ? 'ap-nav-volt-active'
                              : 'bg-[var(--mr-wb-inset)] text-ap-muted dark:text-ap-muted-dark'
                          }`}
                        >
                          {sz}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleAddToKit(product)}
                    className="ap-btn-primary w-full !min-h-[44px] text-xs font-bold cursor-pointer"
                  >
                    Add to Order Kit · ${product.priceUsd}
                  </button>
                </div>
              </article>
            );
          })}
        </div>

        {(bagItems.length > 0 || orderNotice || orderReceipt || submitError) && (
          <section
            id="merch-checkout-panel"
            data-testid="merch-checkout-panel"
            className="mr-open-surface p-5 sm:p-6 space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-sm font-bold text-ap-ink dark:text-ap-chalk">
                  <Check className="w-4 h-4 ap-ink-emerald" />
                  <span>
                    {orderReceipt
                      ? `White-Label Order Confirmed · ${orderReceipt.orderRef}`
                      : bagItems.length > 0
                        ? `Kit Summary (${bagItemCount} ${bagItemCount === 1 ? 'item' : 'items'} · Subtotal $${bagSubtotal} + $${bagShippingUsd} shipping)`
                        : 'MeetReady Storefront Status'}
                  </span>
                </div>
                {orderNotice && (
                  <p className="text-xs text-ap-muted dark:text-ap-muted-dark">{orderNotice}</p>
                )}
                {bagItems.length > 0 && (
                  <p className="text-[11px] font-mono text-ap-muted dark:text-ap-muted-dark">
                    {remainingForFreeShipping > 0
                      ? `Add $${remainingForFreeShipping} more to unlock free US shipping ($${storeStatus.freeShippingThresholdUsd}+).`
                      : `Free US shipping unlocked ($${storeStatus.freeShippingThresholdUsd}+ threshold met).`}
                  </p>
                )}
              </div>

              {bagItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setBagItems([]);
                    setOrderNotice(null);
                  }}
                  className="ap-btn-secondary !min-h-[38px] px-3.5 text-xs font-semibold cursor-pointer"
                >
                  Clear Kit
                </button>
              )}
            </div>

            {orderReceipt && (
              <div
                data-testid="merch-order-receipt"
                className="rounded-2xl ap-card-inset p-4 space-y-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono font-bold text-ap-ink dark:text-ap-chalk">
                    Ref {orderReceipt.orderRef} · Total ${orderReceipt.estimatedTotalUsd}
                    {orderReceipt.paymentStatus === 'paid' ? ' · Paid via Stripe' : ''}
                  </span>
                  <button
                    type="button"
                    data-testid="merch-download-csv-btn"
                    onClick={handleDownloadReceiptCsv}
                    className="ap-btn-secondary !min-h-[36px] px-3 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Apliiq/Printful Batch CSV</span>
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {orderReceipt.routing.map((route) => (
                    <span
                      key={route.channel}
                      className="px-2.5 py-1 rounded-full font-mono text-2xs font-semibold ap-status-prime"
                    >
                      {CHANNEL_DISPLAY_LABEL[route.channel]} ·{' '}
                      {route.status === 'SUBMITTED_API'
                        ? `API Submitted (#${route.externalOrderId})`
                        : `White-Label Batch Queued (${route.itemCount})`}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {bagItems.length > 0 && (
              <form
                onSubmit={(e) => void handleSubmitOrder(e)}
                data-testid="merch-checkout-form"
                className="space-y-4"
              >
                <div className="divide-y divide-[var(--mr-wb-hairline)]">
                  {bagItems.map((line) => (
                    <div
                      key={line.key}
                      className="py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-ap-ink dark:text-ap-chalk">
                          {line.name}{' '}
                          <span className="font-mono font-normal text-ap-muted dark:text-ap-muted-dark">
                            ({line.color} · {line.size})
                          </span>
                        </div>
                        <div className="font-mono text-2xs text-ap-muted dark:text-ap-muted-dark">
                          {line.sku} · {CHANNEL_DISPLAY_LABEL[line.fulfillmentChannel]}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          aria-label={`Decrease quantity for ${line.name}`}
                          onClick={() =>
                            setBagItems((prev) =>
                              prev
                                .map((l) =>
                                  l.key === line.key ? { ...l, quantity: l.quantity - 1 } : l
                                )
                                .filter((l) => l.quantity > 0)
                            )
                          }
                          className="w-8 h-8 rounded-full bg-[var(--mr-wb-inset)] font-mono font-bold cursor-pointer"
                        >
                          -
                        </button>
                        <span className="font-mono font-bold tabular-nums w-6 text-center">
                          {line.quantity}
                        </span>
                        <button
                          type="button"
                          aria-label={`Increase quantity for ${line.name}`}
                          onClick={() =>
                            setBagItems((prev) =>
                              prev.map((l) =>
                                l.key === line.key
                                  ? { ...l, quantity: Math.min(50, l.quantity + 1) }
                                  : l
                              )
                            )
                          }
                          className="w-8 h-8 rounded-full bg-[var(--mr-wb-inset)] font-mono font-bold cursor-pointer"
                        >
                          +
                        </button>
                        <span className="font-mono font-bold tabular-nums w-14 text-right">
                          ${line.priceUsd * line.quantity}
                        </span>
                        <button
                          type="button"
                          aria-label={`Remove ${line.name}`}
                          onClick={() =>
                            setBagItems((prev) => prev.filter((l) => l.key !== line.key))
                          }
                          className="p-1.5 text-ap-muted hover:text-[#DC2626] cursor-pointer"
                        >
                          <Trash className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {(storeStatus.stripeCheckoutConfigured || storeStatus.shopifyStorefrontUrl) && (
                  <div className="rounded-2xl ap-card-inset p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="text-xs font-bold text-ap-ink dark:text-ap-chalk inline-flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 ap-ink-emerald" />
                        <span>Express Hosted Store Checkout</span>
                      </div>
                      <p className="text-[11px] text-ap-muted dark:text-ap-muted-dark">
                        Card &amp; Apple Pay capture with automatic Printful &amp; Apliiq white-label dispatch (${bagGrandTotal} total incl. ${bagShippingUsd} US shipping).
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {storeStatus.stripeCheckoutConfigured && (
                        <button
                          type="button"
                          data-testid="merch-stripe-checkout-btn"
                          disabled={isStartingStripe}
                          onClick={() => void handleStripeCheckout(false)}
                          className="ap-btn-primary !min-h-[44px] px-5 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Lock className="w-3.5 h-3.5" />
                          <span>
                            {isStartingStripe
                              ? 'Opening Stripe Checkout…'
                              : `Pay with Stripe · $${bagGrandTotal}`}
                          </span>
                        </button>
                      )}
                      {storeStatus.shopifyStorefrontUrl && (
                        <button
                          type="button"
                          data-testid="merch-shopify-checkout-btn"
                          disabled={isStartingStripe}
                          onClick={() => void handleStripeCheckout(true)}
                          className="ap-btn-secondary !min-h-[44px] px-4 text-xs font-semibold cursor-pointer"
                        >
                          Open Storefront
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <div className="space-y-2.5 pt-2 border-t border-[var(--mr-wb-hairline)]">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
                    Direct School PO / White-Label Fulfillment Dispatch
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 text-xs">
                    <input
                      required
                      type="text"
                      data-testid="merch-ship-name"
                      aria-label="Full Name"
                      placeholder="Full Name *"
                      value={recipientName}
                      onChange={(e) => setRecipientName(e.target.value)}
                      className="sm:col-span-4 min-h-[42px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 text-ap-ink dark:text-ap-chalk"
                    />
                    <input
                      required
                      type="email"
                      data-testid="merch-ship-email"
                      aria-label="Email"
                      placeholder="Email *"
                      value={recipientEmail}
                      onChange={(e) => setRecipientEmail(e.target.value)}
                      className="sm:col-span-4 min-h-[42px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 text-ap-ink dark:text-ap-chalk"
                    />
                    <input
                      type="text"
                      aria-label="School or Club Name"
                      placeholder="School / Team Name (optional)"
                      value={teamName}
                      onChange={(e) => setTeamName(e.target.value)}
                      className="sm:col-span-4 min-h-[42px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 text-ap-ink dark:text-ap-chalk"
                    />
                    <input
                      required
                      type="text"
                      data-testid="merch-ship-address"
                      aria-label="Street Address"
                      placeholder="Street Address *"
                      value={address1}
                      onChange={(e) => setAddress1(e.target.value)}
                      className="sm:col-span-6 min-h-[42px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 text-ap-ink dark:text-ap-chalk"
                    />
                    <input
                      required
                      type="text"
                      data-testid="merch-ship-city"
                      aria-label="City"
                      placeholder="City *"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="sm:col-span-3 min-h-[42px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 text-ap-ink dark:text-ap-chalk"
                    />
                    <input
                      required
                      type="text"
                      data-testid="merch-ship-state"
                      aria-label="State"
                      placeholder="State *"
                      value={stateCode}
                      onChange={(e) => setStateCode(e.target.value)}
                      className="sm:col-span-1 min-h-[42px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2 text-ap-ink dark:text-ap-chalk"
                    />
                    <input
                      required
                      type="text"
                      data-testid="merch-ship-zip"
                      aria-label="ZIP Code"
                      placeholder="ZIP *"
                      value={zip}
                      onChange={(e) => setZip(e.target.value)}
                      className="sm:col-span-2 min-h-[42px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 text-ap-ink dark:text-ap-chalk"
                    />
                  </div>
                </div>

                {submitError && (
                  <p role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                    {submitError}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <a
                    href={mailtoOrderHref}
                    className="text-xs font-semibold text-ap-muted dark:text-ap-muted-dark hover:underline"
                  >
                    Or open draft in Email Client
                  </a>
                  <button
                    type="submit"
                    data-testid="merch-submit-order-btn"
                    disabled={isSubmitting}
                    className="ap-btn-secondary !min-h-[44px] px-5 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>
                      {isSubmitting
                        ? 'Submitting to White-Label Queue…'
                        : `Submit PO / Kit Request (${bagItemCount} · $${bagSubtotal})`}
                    </span>
                  </button>
                </div>
              </form>
            )}

            {bagItems.length === 0 && submitError && (
              <p role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                {submitError}
              </p>
            )}
          </section>
        )}
      </main>

      <footer className="border-t border-[var(--mr-wb-hairline)] py-6 px-4 sm:px-8 text-xs text-ap-muted dark:text-ap-muted-dark">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <span>
            <strong className="text-ap-ink dark:text-ap-chalk">
              Golden Gate Strategies, LLC (d/b/a MeetReady)
            </strong>{' '}
            · Zero Ads · 100% White-Label Storefront
          </span>
          <div className="flex flex-wrap items-center gap-4 font-semibold">
            <a href="/brand" className="hover:underline">
              Brand
            </a>
            <a href="/merch" className="hover:underline">
              Merch
            </a>
            <a href="/procurement" className="hover:underline">
              Trust &amp; Safety
            </a>
            <a href="/privacy" className="hover:underline">
              Privacy
            </a>
            <a href="/terms" className="hover:underline">
              Terms
            </a>
          </div>
        </div>
      </footer>

      {lightboxProduct && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${lightboxProduct.name} studio detail`}
          data-testid="merch-lightbox-modal"
          onClick={() => setLightboxProduct(null)}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-2xl w-full rounded-3xl bg-[var(--mr-wb-surface)] text-ap-ink dark:text-ap-chalk overflow-hidden shadow-2xl border border-[var(--mr-wb-hairline)]"
          >
            <div className="relative bg-[#F6F3EC] flex items-center justify-center max-h-[68vh]">
              <img
                src={activeLightboxSrc}
                alt={lightboxProduct.imageAlt}
                className="w-full max-h-[68vh] object-contain"
              />
              <button
                type="button"
                aria-label="Close studio lightbox"
                onClick={() => setLightboxProduct(null)}
                className="absolute top-3 right-3 w-11 h-11 rounded-full bg-[#121413]/85 text-[#F6F3EC] inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
              {lightboxProduct.secondaryImageSrc && (
                <div className="absolute bottom-3 left-3 inline-flex rounded-full bg-[#121413]/85 p-1 backdrop-blur-sm">
                  <button
                    type="button"
                    onClick={() =>
                      setViewSideById((prev) => ({ ...prev, [lightboxProduct.id]: 'primary' }))
                    }
                    className={`px-3 py-1 rounded-full text-xs font-mono font-semibold cursor-pointer ${
                      activeLightboxSide === 'primary'
                        ? 'bg-[#F6F3EC] text-[#121413]'
                        : 'text-[#F6F3EC]'
                    }`}
                  >
                    {lightboxProduct.imageLabel || 'Front'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setViewSideById((prev) => ({ ...prev, [lightboxProduct.id]: 'secondary' }))
                    }
                    className={`px-3 py-1 rounded-full text-xs font-mono font-semibold cursor-pointer ${
                      activeLightboxSide === 'secondary'
                        ? 'bg-[#D8FF2A] text-[#121413]'
                        : 'text-[#F6F3EC]'
                    }`}
                  >
                    {lightboxProduct.secondaryImageLabel || 'Back'}
                  </button>
                </div>
              )}
            </div>
            <div className="p-5 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="font-mono text-2xs text-ap-muted dark:text-ap-muted-dark">
                  {lightboxProduct.sku} · {CHANNEL_DISPLAY_LABEL[lightboxProduct.fulfillmentChannel]} ·{' '}
                  {lightboxProduct.privateLabelSpec}
                </div>
                <div className="text-base font-bold">
                  {lightboxProduct.name} — ${lightboxProduct.priceUsd}
                </div>
                <p className="text-xs text-ap-muted dark:text-ap-muted-dark">
                  {lightboxProduct.fabricSpec}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  handleAddToKit(lightboxProduct);
                  setLightboxProduct(null);
                }}
                className="ap-btn-primary !min-h-[44px] px-5 text-xs font-bold cursor-pointer"
              >
                Add to Kit · ${lightboxProduct.priceUsd}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default MerchStorePage;
