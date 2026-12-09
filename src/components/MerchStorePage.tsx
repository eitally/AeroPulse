import React, { useMemo, useState } from 'react';
import { AeroPulseLogo } from './AeroPulseLogo';
import { CaretLeft, Check, Moon, Sun } from './icons/PhosphorIcons';

export interface MerchStorePageProps {
  isDark: boolean;
  onToggleDark: () => void;
  hasActiveWorkspace: boolean;
  onExitMerch: () => void;
}

export interface MerchCatalogProduct {
  id: string;
  sku: string;
  name: string;
  category: 'APPAREL' | 'HEADWEAR' | 'TRACKSIDE';
  priceUsd: number;
  subtitle: string;
  details: string;
  colors: Array<{ name: string; hex: string; inkHex: string }>;
  sizes: string[];
  garmentType: 'TEE' | 'QZIP' | 'CAP' | 'VISOR' | 'BANNER' | 'CLIPBOARD';
  nfhsCompliant?: boolean;
}

export const MERCH_CATALOG_PRODUCTS: MerchCatalogProduct[] = [
  {
    id: 'tee-track-asphalt',
    sku: 'MR-TEE-01',
    name: 'Trackside Technical Tee',
    category: 'APPAREL',
    priceUsd: 34,
    subtitle: 'Left-chest M crest · Back: "EVERY SPLIT. ZERO WATCHES." + QR link',
    details:
      'Lightweight moisture-wicking athletic knit. Private-labeled neck print with zero external manufacturer branding. Meets NFHS < 2.25 sq in chest mark rules.',
    colors: [
      { name: 'Track Asphalt', hex: '#121413', inkHex: '#F6F3EC' },
      { name: 'Stadium Chalk', hex: '#F6F3EC', inkHex: '#121413' },
      { name: 'Infield Pine', hex: '#1E4D36', inkHex: '#F6F3EC' },
    ],
    sizes: ['S', 'M', 'L', 'XL', '2XL'],
    garmentType: 'TEE',
    nfhsCompliant: true,
  },
  {
    id: 'qzip-infield-pine',
    sku: 'MR-QZ-02',
    name: 'Infield Pine Coach Quarter-Zip',
    category: 'APPAREL',
    priceUsd: 68,
    subtitle: 'Embroidered two-tone M crest · Brushed French terry stretch',
    details:
      'Built for 6:00 AM course walks and foggy invitational warmups. Custom embroidered crest on left chest plus subtle MeetReady yoke wordmark.',
    colors: [
      { name: 'Infield Pine', hex: '#1E4D36', inkHex: '#F6F3EC' },
      { name: 'Track Asphalt', hex: '#121413', inkHex: '#F6F3EC' },
    ],
    sizes: ['S', 'M', 'L', 'XL', '2XL'],
    garmentType: 'QZIP',
    nfhsCompliant: true,
  },
  {
    id: 'cap-performance',
    sku: 'MR-CAP-03',
    name: 'MeetReady Performance Cap',
    category: 'HEADWEAR',
    priceUsd: 32,
    subtitle: 'Laser-perforated crown · Mondo Clay + Chalk embroidered crest',
    details:
      'Sweat-wicking unstructured performance crown paired cleanly with the full MeetReady emblem & wordmark embroidery.',
    colors: [
      { name: 'Track Asphalt', hex: '#121413', inkHex: '#F6F3EC' },
      { name: 'Mondo Clay', hex: '#B83A24', inkHex: '#FFFFFF' },
    ],
    sizes: ['One Size'],
    garmentType: 'CAP',
  },
  {
    id: 'visor-coach',
    sku: 'MR-VIS-04',
    name: 'Finish Chute Sun Visor',
    category: 'HEADWEAR',
    priceUsd: 28,
    subtitle: 'Glare-reducing underbrim · Quick-dry terry browband',
    details:
      'Low-glare matte dark undervisor engineered for bright afternoon sprint finals and XC finish chutes.',
    colors: [
      { name: 'Stadium Chalk', hex: '#F6F3EC', inkHex: '#121413' },
      { name: 'Track Asphalt', hex: '#121413', inkHex: '#F6F3EC' },
    ],
    sizes: ['One Size'],
    garmentType: 'VISOR',
  },
  {
    id: 'banner-mesh-10x3',
    sku: 'MR-BNR-05',
    name: '10ft × 3ft Wind-Slit Track Fence Banner',
    category: 'TRACKSIDE',
    priceUsd: 95,
    subtitle: '13oz matte 70/30 mesh vinyl · Brass grommets every 24"',
    details:
      'Glare-free fence mesh featuring a high-contrast stadium-sun QR block linking visiting coaches & parents straight to your live Meet Companion.',
    colors: [{ name: 'Track Asphalt / Mondo Clay', hex: '#121413', inkHex: '#F6F3EC' }],
    sizes: ['10ft × 3ft'],
    garmentType: 'BANNER',
  },
  {
    id: 'kit-clipboard-stickers',
    sku: 'MR-KIT-06',
    name: 'Coach Split Clipboard & 50× Vinyl Stickers',
    category: 'TRACKSIDE',
    priceUsd: 22,
    subtitle: '10mil glare-free split pouches + UV weatherproof vinyls',
    details:
      'Pack of 10 matte laminated 4-up clipboard sleeves and 50 weatherproof die-cut crests with peel-off backing links.',
    colors: [{ name: 'Mondo Clay & Pine', hex: '#B83A24', inkHex: '#FFFFFF' }],
    sizes: ['Standard Pack'],
    garmentType: 'CLIPBOARD',
  },
];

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
    </div>
  );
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
  const [bagItems, setBagItems] = useState<
    Array<{ sku: string; name: string; color: string; size: string; priceUsd: number }>
  >([]);
  const [orderNotice, setOrderNotice] = useState<string | null>(null);

  const visibleProducts = useMemo(
    () =>
      categoryFilter === 'ALL'
        ? MERCH_CATALOG_PRODUCTS
        : MERCH_CATALOG_PRODUCTS.filter((p) => p.category === categoryFilter),
    [categoryFilter]
  );

  const bagTotal = useMemo(
    () => bagItems.reduce((sum, item) => sum + item.priceUsd, 0),
    [bagItems]
  );

  const handleAddToKit = (product: MerchCatalogProduct) => {
    const colorIdx = selectedColorById[product.id] ?? 0;
    const chosenColor = product.colors[colorIdx] || product.colors[0];
    const chosenSize = selectedSizeById[product.id] || product.sizes[0];
    setBagItems((prev) => [
      ...prev,
      {
        sku: product.sku,
        name: product.name,
        color: chosenColor.name,
        size: chosenSize,
        priceUsd: product.priceUsd,
      },
    ]);
    setOrderNotice(`Added ${product.name} (${chosenColor.name} · ${chosenSize}) to kit.`);
  };

  const mailtoOrderHref = useMemo(() => {
    const summary = bagItems
      .map((i, idx) => `${idx + 1}. ${i.sku} — ${i.name} (${i.color}, ${i.size}) — $${i.priceUsd}`)
      .join('\n');
    const subject = encodeURIComponent(`MeetReady Trackside Merch Order (${bagItems.length} items)`);
    const body = encodeURIComponent(
      `Hi MeetReady Merch Desk,\n\nPlease fulfill my white-label trackside apparel & kit order:\n\n${summary}\n\nEstimated Total: $${bagTotal}\n\nShipping Address & Team Name (if applicable):\n`
    );
    return `mailto:merch@meetready.app?subject=${subject}&body=${body}`;
  }, [bagItems, bagTotal]);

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

        {(bagItems.length > 0 || orderNotice) && (
          <section className="mr-open-surface p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-sm font-bold text-ap-ink dark:text-ap-chalk">
                <Check className="w-4 h-4 ap-ink-emerald" />
                <span>
                  Kit Request ({bagItems.length} {bagItems.length === 1 ? 'item' : 'items'} · $
                  {bagTotal})
                </span>
              </div>
              {orderNotice && (
                <p className="text-xs text-ap-muted dark:text-ap-muted-dark">{orderNotice}</p>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setBagItems([]);
                  setOrderNotice(null);
                }}
                className="ap-btn-secondary !min-h-[44px] px-4 text-xs font-semibold cursor-pointer"
              >
                Clear
              </button>
              <a
                href={mailtoOrderHref}
                className="ap-btn-primary !min-h-[44px] px-5 text-xs font-bold inline-flex items-center"
              >
                Submit White-Label Order ({bagItems.length}) →
              </a>
            </div>
          </section>
        )}
      </main>
    </div>
  );
};

export default MerchStorePage;
