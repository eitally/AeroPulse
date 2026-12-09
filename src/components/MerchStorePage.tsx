import React, { useMemo, useState } from 'react';
import {
  MERCH_CATALOG_PRODUCTS,
  type MerchCatalogProduct,
  type MerchFulfillmentChannel,
} from '../data/merchCatalog';
import { AeroPulseLogo } from './AeroPulseLogo';
import { CaretLeft, Check, Download, Moon, Send, Sun, Trash } from './icons/PhosphorIcons';

export interface MerchStorePageProps {
  isDark: boolean;
  onToggleDark: () => void;
  hasActiveWorkspace: boolean;
  onExitMerch: () => void;
}

export { MERCH_CATALOG_PRODUCTS, type MerchCatalogProduct };

const MerchProductIllustration: React.FC<{
  product: MerchCatalogProduct;
  colorHex: string;
  inkHex: string;
}> = ({ product, colorHex, inkHex }) => {
  const isLightGarment = colorHex.toUpperCase() === '#F6F3EC';
  const strokeCol = isLightGarment ? 'rgba(18,20,19,0.22)' : 'rgba(255,255,255,0.18)';

  return (
    <div className="relative h-52 rounded-2xl bg-[var(--mr-wb-inset)] flex items-center justify-center p-5 overflow-hidden">
      <svg viewBox="0 0 240 160" className="w-full h-full max-w-[230px]" aria-hidden="true">
        {product.garmentType === 'TEE' && (
          <g>
            <path
              d="M72 28 L96 22 Q120 34 144 22 L168 28 L194 56 L176 74 L162 62 L162 142 L78 142 L78 62 L64 74 L46 56 Z"
              fill={colorHex}
              stroke={strokeCol}
              strokeWidth="1.5"
            />
            <path d="M113 42 L117 30 L120 30 L121.5 34.5 L120 39 L118 35 L115 42 Z" fill={inkHex} />
            <path d="M119.5 42 L123.5 30 L126.5 30 L130.5 42 L127.5 42 L125 34.5 L122.5 42 Z" fill="#B83A24" />
            <text
              x="120"
              y="56"
              textAnchor="middle"
              fill={inkHex}
              fontSize="6.5"
              fontWeight="800"
              letterSpacing="0.5"
              fontFamily="system-ui, -apple-system, sans-serif"
            >
              EVERY SPLIT.
            </text>
            <text
              x="120"
              y="65"
              textAnchor="middle"
              fill={inkHex}
              fontSize="6.5"
              fontWeight="800"
              letterSpacing="0.5"
              fontFamily="system-ui, -apple-system, sans-serif"
            >
              ZERO WATCHES.
            </text>
            <rect x="108" y="72" width="24" height="24" rx="3" fill="#FFFFFF" />
            <rect x="112" y="76" width="6" height="6" fill="#121413" />
            <rect x="122" y="76" width="6" height="6" fill="#121413" />
            <rect x="112" y="86" width="6" height="6" fill="#121413" />
            <rect x="121" y="85" width="7" height="7" fill="#B83A24" />
          </g>
        )}
        {product.garmentType === 'QZIP' && (
          <g>
            <path
              d="M70 28 L96 18 L144 18 L170 28 L198 62 L180 78 L164 62 L164 144 L76 144 L76 62 L60 78 L42 62 Z"
              fill={colorHex}
              stroke={strokeCol}
              strokeWidth="1.5"
            />
            <rect x="102" y="14" width="36" height="14" rx="3" fill={colorHex} stroke={strokeCol} />
            <line x1="120" y1="22" x2="120" y2="62" stroke="#D6D1C7" strokeWidth="2" />
            <circle cx="143" cy="58" r="8" fill="#121413" stroke="#F6F3EC" strokeWidth="1" />
            <path d="M138 61 L141 53 L143 53 L145 61 Z" fill="#B83A24" />
          </g>
        )}
        {(product.garmentType === 'CAP' || product.garmentType === 'VISOR') && (
          <g>
            {product.garmentType === 'CAP' ? (
              <path
                d="M65 88 C65 44 175 44 175 88 L196 102 C164 114 96 112 65 98 Z"
                fill={colorHex}
                stroke={strokeCol}
                strokeWidth="1.5"
              />
            ) : (
              <path
                d="M62 84 C70 68 170 68 178 84 L198 104 C160 116 94 114 60 98 Z"
                fill={colorHex}
                stroke={strokeCol}
                strokeWidth="1.5"
              />
            )}
            <text
              x="120"
              y="76"
              textAnchor="middle"
              fill={inkHex}
              fontSize="9"
              fontWeight="800"
              fontFamily="Archivo, sans-serif"
            >
              MeetReady
            </text>
          </g>
        )}
        {product.garmentType === 'BANNER' && (
          <g>
            <rect x="20" y="42" width="200" height="72" rx="4" fill="#121413" stroke="#B83A24" strokeWidth="2" />
            <text x="36" y="72" fill="#F6F3EC" fontSize="13" fontWeight="800" fontFamily="Archivo, sans-serif">
              MeetReady
            </text>
            <text x="36" y="92" fill="#D8FF2A" fontSize="8" fontWeight="700" fontFamily="JetBrains Mono, monospace">
              0.01s SPLITS · ZERO WATCHES
            </text>
            <rect x="172" y="54" width="36" height="44" rx="4" fill="#FFFFFF" />
            <rect x="178" y="60" width="10" height="10" fill="#121413" />
            <rect x="192" y="60" width="10" height="10" fill="#121413" />
            <rect x="178" y="76" width="10" height="10" fill="#121413" />
          </g>
        )}
        {product.garmentType === 'CLIPBOARD' && (
          <g>
            <rect x="52" y="26" width="96" height="114" rx="8" fill="#FAF8F4" stroke="rgba(18,20,19,0.22)" strokeWidth="1.5" />
            <rect x="82" y="18" width="36" height="14" rx="3" fill="#57544D" />
            <line x1="66" y1="54" x2="134" y2="54" stroke="#B83A24" strokeWidth="2" />
            <line x1="66" y1="72" x2="134" y2="72" stroke="rgba(18,20,19,0.18)" />
            <line x1="66" y1="88" x2="134" y2="88" stroke="rgba(18,20,19,0.18)" />
            <circle cx="166" cy="96" r="28" fill="#1E4D36" stroke="#F6F3EC" strokeWidth="2" />
            <text x="166" y="100" textAnchor="middle" fill="#F6F3EC" fontSize="8" fontWeight="800">
              MeetReady
            </text>
          </g>
        )}
      </svg>
      {product.nfhsCompliant && (
        <span className="absolute top-3 left-3 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#1E4D36]/12 text-[#1E4D36] dark:bg-[#34D399]/15 dark:text-[#6EE7B7]">
          NFHS Meet Compliant
        </span>
      )}
      {product.requiresWordmarkLockup && (
        <span className="absolute top-3 left-3 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#B83A24]/12 text-[#9E2E1A] dark:bg-[#F07A65]/15 dark:text-[#FCA5A5]">
          Full M · MeetReady Lockup
        </span>
      )}
    </div>
  );
};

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
}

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
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [orderReceipt, setOrderReceipt] = useState<MerchOrderReceipt | null>(null);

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

  const bagTotal = useMemo(
    () => bagItems.reduce((sum, item) => sum + item.priceUsd * item.quantity, 0),
    [bagItems]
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

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (bagItems.length === 0 || isSubmitting) return;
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
        estimatedTotalUsd: data.estimatedTotalUsd ?? bagTotal,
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
      `Hi MeetReady Merch Desk,\n\nPlease fulfill my white-label trackside apparel & kit order:\n\n${summary}\n\nEstimated Total: $${bagTotal}\n\nShipping Address & Team Name (if applicable):\n`
    );
    return `mailto:merch@meetready.app?subject=${subject}&body=${body}`;
  }, [bagItems, bagItemCount, bagTotal]);

  return (
    <div
      data-testid="merch-store-page"
      className="min-h-screen bg-[var(--ap-outer-bg)] text-ap-ink dark:text-ap-chalk flex flex-col"
    >
      <header className="sticky top-0 z-30 border-b border-[var(--mr-wb-hairline)] bg-[var(--ap-header-bg)]/95 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onExitMerch}
              className="min-h-[44px] sm:min-h-[36px] px-3 rounded-full bg-[var(--mr-wb-inset)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <CaretLeft className="w-3.5 h-3.5" />
              <span>{hasActiveWorkspace ? 'Back to App' : 'Back'}</span>
            </button>
            <AeroPulseLogo size="sm" surface="auto" />
          </div>

          <div className="flex items-center gap-2">
            <div className="mr-pill-group hidden sm:inline-flex" role="group" aria-label="Filter merch catalog">
              {(['ALL', 'APPAREL', 'HEADWEAR', 'TRACKSIDE'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={categoryFilter === cat}
                  onClick={() => setCategoryFilter(cat)}
                  className="mr-pill-btn min-h-[32px]"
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

            <button
              type="button"
              data-testid="merch-theme-toggle"
              onClick={onToggleDark}
              aria-label="Toggle color theme"
              className="w-10 h-10 rounded-full bg-[var(--mr-wb-inset)] inline-flex items-center justify-center cursor-pointer"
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
              MeetReady Official Kit · 100% White-Label
            </div>
            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight">
              Meet-Day Apparel &amp; Trackside Gear
            </h1>
            <p className="text-sm text-ap-muted dark:text-ap-muted-dark leading-relaxed">
              Private-label coaching apparel and stadium gear produced to order with zero third-party supplier branding on tags, garments, or unboxing.
            </p>
          </div>

          <div className="mr-pill-group sm:hidden" role="group" aria-label="Filter merch catalog mobile">
            {(['ALL', 'APPAREL', 'HEADWEAR', 'TRACKSIDE'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                aria-pressed={categoryFilter === cat}
                onClick={() => setCategoryFilter(cat)}
                className="mr-pill-btn min-h-[44px]"
              >
                {cat === 'ALL' ? 'All' : cat === 'APPAREL' ? 'Apparel' : cat === 'HEADWEAR' ? 'Hats' : 'Field'}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {visibleProducts.map((product) => {
            const colorIdx = selectedColorById[product.id] ?? 0;
            const activeColor = product.colors[colorIdx] || product.colors[0];
            const activeSize = selectedSizeById[product.id] || product.sizes[0];
            return (
              <article
                key={product.id}
                data-testid={`merch-card-${product.id}`}
                className="mr-open-surface p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-4">
                  <MerchProductIllustration
                    product={product}
                    colorHex={activeColor.hex}
                    inkHex={activeColor.inkHex}
                  />
                  <div className="space-y-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <h2 className="text-base font-bold text-ap-ink dark:text-ap-chalk">
                        {product.name}
                      </h2>
                      <span className="font-mono text-base font-extrabold tabular-nums">
                        ${product.priceUsd}
                      </span>
                    </div>
                    <p className="text-xs font-semibold ap-text-brand">{product.subtitle}</p>
                    <p className="text-xs text-ap-muted dark:text-ap-muted-dark leading-relaxed pt-1">
                      {product.details}
                    </p>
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

        {(bagItems.length > 0 || orderNotice || orderReceipt) && (
          <section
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
                      : `Kit Request (${bagItemCount} ${bagItemCount === 1 ? 'item' : 'items'} · $${bagTotal})`}
                  </span>
                </div>
                {orderNotice && (
                  <p className="text-xs text-ap-muted dark:text-ap-muted-dark">{orderNotice}</p>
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

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 text-xs pt-2 border-t border-[var(--mr-wb-hairline)]">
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
                    className="ap-btn-primary !min-h-[44px] px-5 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>
                      {isSubmitting
                        ? 'Submitting to White-Label Queue…'
                        : `Place White-Label Order (${bagItemCount} · $${bagTotal})`}
                    </span>
                  </button>
                </div>
              </form>
            )}
          </section>
        )}
      </main>
    </div>
  );
};

export default MerchStorePage;
