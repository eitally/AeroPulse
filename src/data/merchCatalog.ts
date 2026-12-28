export type MerchFulfillmentChannel = 'PRINTFUL' | 'APLIIQ' | 'LOCAL_PRINT_OPS';

export const MERCH_FREE_SHIPPING_THRESHOLD_USD = 125;
export const MERCH_FLAT_SHIPPING_USD = 8;

export function computeMerchShippingUsd(subtotalUsd: number): number {
  if (!Number.isFinite(subtotalUsd) || subtotalUsd <= 0) return 0;
  return subtotalUsd >= MERCH_FREE_SHIPPING_THRESHOLD_USD ? 0 : MERCH_FLAT_SHIPPING_USD;
}

export interface MerchCatalogProduct {
  id: string;
  sku: string;
  name: string;
  category: 'APPAREL' | 'HEADWEAR' | 'TRACKSIDE';
  priceUsd: number;
  subtitle: string;
  details: string;
  fabricSpec: string;
  shippingEstimate: string;
  imageSrc: string;
  secondaryImageSrc?: string;
  imageLabel?: string;
  secondaryImageLabel?: string;
  imageAlt: string;
  colors: Array<{ name: string; hex: string; inkHex: string }>;
  sizes: string[];
  garmentType: 'TEE' | 'QZIP' | 'HOODIE' | 'ZIP_HOODIE' | 'CAP' | 'VISOR' | 'BANNER' | 'CLIPBOARD';
  nfhsCompliant?: boolean;
  fulfillmentChannel: MerchFulfillmentChannel;
  privateLabelSpec: string;
  requiresWordmarkLockup?: boolean;
}

export interface MerchOrderLineInput {
  sku: string;
  color: string;
  size: string;
  quantity: number;
}

export interface MerchOrderRecipient {
  name: string;
  email: string;
  phone?: string;
  teamName?: string;
  address1: string;
  city: string;
  stateCode: string;
  zip: string;
  countryCode: string;
  notes?: string;
}

export const MERCH_CATALOG_PRODUCTS: MerchCatalogProduct[] = [
  {
    id: 'tee-track-asphalt',
    sku: 'MR-TEE-01',
    name: 'Trackside Technical Tee',
    category: 'APPAREL',
    priceUsd: 34,
    subtitle: 'Left-chest M · MeetReady crest · Back: T1 Timing Slip + meetready.app QR',
    details:
      'Lightweight moisture-wicking athletic knit with T1 Timing Slip upper-scapula print ("EVERY SPLIT. ZERO WATCHES.") and high shoulder-blade meetready.app QR. Private-label neck tag; NFHS < 2.25 sq in chest mark compliant.',
    fabricSpec: '190gsm brushed cotton-poly jersey · Woven private neck label',
    shippingEstimate: 'Ships in 3–5 business days',
    imageSrc: '/media/merch/tee-track-asphalt-front.webp',
    secondaryImageSrc: '/media/merch/tee-track-asphalt-back.webp',
    imageLabel: 'Front',
    secondaryImageLabel: 'Back · Timing Slip',
    imageAlt: 'Studio photograph of the Track Asphalt MeetReady Trackside Technical Tee',
    colors: [
      { name: 'Track Asphalt', hex: '#121413', inkHex: '#F6F3EC' },
      { name: 'Stadium Chalk', hex: '#F6F3EC', inkHex: '#121413' },
      { name: 'Infield Pine', hex: '#1E4D36', inkHex: '#F6F3EC' },
    ],
    sizes: ['S', 'M', 'L', 'XL', '2XL'],
    garmentType: 'TEE',
    nfhsCompliant: true,
    fulfillmentChannel: 'PRINTFUL',
    privateLabelSpec: 'Inside-neck private-label print + MeetReady white-label packing slip',
  },
  {
    id: 'qzip-infield-pine',
    sku: 'MR-QZ-02',
    name: 'Trackside Coach Quarter-Zip',
    category: 'APPAREL',
    priceUsd: 68,
    subtitle: 'Embroidered M · MeetReady crest · 3-end ring-spun cotton fleece',
    details:
      'Built for 6:00 AM course walks and foggy invitational warmups. High-density satin-stitch embroidery on left chest on heavyweight Lane Seven LS14014 cotton-face quarter-zip fleece.',
    fabricSpec: '3-end combed ring-spun cotton fleece · Gunmetal quarter-zip',
    shippingEstimate: 'Ships in 4–6 business days',
    imageSrc: '/media/merch/qzip-infield-pine.webp',
    imageAlt: 'Studio photograph of the MeetReady Trackside Coach Quarter-Zip pullover',
    colors: [
      { name: 'Track Asphalt', hex: '#121413', inkHex: '#F6F3EC' },
      { name: 'Stadium Chalk', hex: '#F6F3EC', inkHex: '#121413' },
    ],
    sizes: ['S', 'M', 'L', 'XL', '2XL'],
    garmentType: 'QZIP',
    nfhsCompliant: true,
    fulfillmentChannel: 'PRINTFUL',
    privateLabelSpec: 'Left-chest embroidery + Printful neutral white-label return slip',
  },
  {
    id: 'hoodie-pullover-pine',
    sku: 'MR-HD-07',
    name: 'Heritage Cotton Pullover Hoodie',
    category: 'APPAREL',
    priceUsd: 64,
    subtitle: 'Embroidered M · MeetReady crest · Back: T1 Timing Slip + meetready.app QR',
    details:
      'Heavyweight Cotton Heritage M2580 pullover built with a 100% cotton face and plush brushed fleece interior. Pairs understated left-chest embroidery with the T1 Timing Slip back print for cool meet mornings.',
    fabricSpec: '8.5oz 3-end fleece · 100% ring-spun cotton face · Kangaroo pocket',
    shippingEstimate: 'Ships in 4–6 business days',
    imageSrc: '/media/merch/hoodie-pullover-pine.webp',
    imageAlt: 'Studio photograph of the Infield Pine MeetReady Heritage Cotton Pullover Hoodie',
    colors: [
      { name: 'Infield Pine', hex: '#1E4D36', inkHex: '#F6F3EC' },
      { name: 'Track Asphalt', hex: '#121413', inkHex: '#F6F3EC' },
      { name: 'Stadium Chalk', hex: '#F6F3EC', inkHex: '#121413' },
    ],
    sizes: ['S', 'M', 'L', 'XL', '2XL'],
    garmentType: 'HOODIE',
    nfhsCompliant: true,
    fulfillmentChannel: 'PRINTFUL',
    privateLabelSpec: 'Left-chest embroidery + back print + Printful neutral white-label return slip',
  },
  {
    id: 'hoodie-zip-asphalt',
    sku: 'MR-ZH-08',
    name: 'Trackside Cotton Full-Zip Hoodie',
    category: 'APPAREL',
    priceUsd: 68,
    subtitle: 'Minimalist left-chest M · MeetReady embroidery · Full gunmetal zip',
    details:
      'Soft, layer-ready Lane Seven LS14003 full-zip hoodie with a smooth ring-spun cotton face, double-lined hood, and crisp left-chest satin-stitch embroidery designed for warmups and coaching sidelines.',
    fabricSpec: '8.25oz ring-spun cotton-face fleece · Full-length matte zipper',
    shippingEstimate: 'Ships in 4–6 business days',
    imageSrc: '/media/merch/hoodie-zip-asphalt.webp',
    imageAlt: 'Studio photograph of the Track Asphalt MeetReady Trackside Cotton Full-Zip Hoodie',
    colors: [
      { name: 'Track Asphalt', hex: '#121413', inkHex: '#F6F3EC' },
      { name: 'Stadium Chalk', hex: '#F6F3EC', inkHex: '#121413' },
    ],
    sizes: ['S', 'M', 'L', 'XL', '2XL'],
    garmentType: 'ZIP_HOODIE',
    nfhsCompliant: true,
    fulfillmentChannel: 'PRINTFUL',
    privateLabelSpec: 'Left-chest embroidery + Printful neutral white-label return slip',
  },
  {
    id: 'cap-performance',
    sku: 'MR-CAP-03',
    name: 'MeetReady Performance Cap',
    category: 'HEADWEAR',
    priceUsd: 32,
    subtitle: 'Laser-perforated crown · Full M · MeetReady 3D embroidery',
    details:
      'Sweat-wicking 5-panel technical ripstop crown paired cleanly with full composite M · MeetReady 3D raised embroidery (Class 25 distinctiveness compliant).',
    fabricSpec: '5-panel micro-ripstop · Laser-perforated ventilation',
    shippingEstimate: 'Ships in 3–5 business days',
    imageSrc: '/media/merch/cap-performance.webp',
    imageAlt: 'Studio photograph of the Track Asphalt MeetReady Performance Cap with full composite M · MeetReady embroidery',
    colors: [
      { name: 'Track Asphalt', hex: '#121413', inkHex: '#F6F3EC' },
      { name: 'Mondo Clay', hex: '#B83A24', inkHex: '#FFFFFF' },
    ],
    sizes: ['One Size'],
    garmentType: 'CAP',
    fulfillmentChannel: 'PRINTFUL',
    privateLabelSpec: 'Flat embroidery + Printful neutral white-label return slip',
    requiresWordmarkLockup: true,
  },
  {
    id: 'visor-coach',
    sku: 'MR-VIS-04',
    name: 'Finish Chute Sun Visor',
    category: 'HEADWEAR',
    priceUsd: 28,
    subtitle: 'Glare-reducing underbrim · Full M · MeetReady front lockup',
    details:
      'Low-glare matte charcoal undervisor engineered for bright afternoon sprint finals and XC finish chutes, embroidered with full composite M · MeetReady lockup.',
    fabricSpec: 'Woven Stadium Chalk twill · Matte charcoal anti-glare underbill',
    shippingEstimate: 'Ships in 3–5 business days',
    imageSrc: '/media/merch/visor-coach.webp',
    imageAlt: 'Studio photograph of the Stadium Chalk Finish Chute Sun Visor with full M · MeetReady embroidery',
    colors: [
      { name: 'Stadium Chalk', hex: '#F6F3EC', inkHex: '#121413' },
      { name: 'Track Asphalt', hex: '#121413', inkHex: '#F6F3EC' },
    ],
    sizes: ['One Size'],
    garmentType: 'VISOR',
    fulfillmentChannel: 'PRINTFUL',
    privateLabelSpec: 'Flat embroidery + Printful neutral white-label return slip',
    requiresWordmarkLockup: true,
  },
  {
    id: 'banner-mesh-10x3',
    sku: 'MR-BNR-05',
    name: '10ft × 3ft Wind-Slit Track Fence Banner',
    category: 'TRACKSIDE',
    priceUsd: 95,
    subtitle: '13oz matte 70/30 mesh vinyl · Brass grommets every 24"',
    details:
      'Glare-free fence mesh featuring brushed brass grommets and a high-contrast stadium-sun QR block linking visiting coaches and parents straight to your live Meet Companion.',
    fabricSpec: '13oz 70/30 perforated matte vinyl · Solid brass grommets',
    shippingEstimate: 'Ships in 4–6 business days',
    imageSrc: '/media/merch/banner-mesh-10x3.webp',
    imageAlt: 'Photograph of the 10ft by 3ft MeetReady wind-slit mesh track fence banner mounted beside running lanes',
    colors: [{ name: 'Track Asphalt / Mondo Clay', hex: '#121413', inkHex: '#F6F3EC' }],
    sizes: ['10ft × 3ft'],
    garmentType: 'BANNER',
    fulfillmentChannel: 'LOCAL_PRINT_OPS',
    privateLabelSpec: '13oz 70/30 matte wind-slit mesh + PMS 809 C / Mondo Clay direct dropship',
  },
  {
    id: 'kit-clipboard-stickers',
    sku: 'MR-KIT-06',
    name: 'Coach Split Clipboard & 50× Vinyl Stickers',
    category: 'TRACKSIDE',
    priceUsd: 22,
    subtitle: '10mil glare-free split pouches + UV weatherproof vinyls',
    details:
      'Matte-laminated 4-up clipboard kit with brushed stainless low-profile spring clip, crisp lane/split sheets, and 50 weatherproof die-cut UV vinyl stickers.',
    fabricSpec: 'Matte Track Asphalt & Mondo Clay board · 50× UV die-cut vinyls',
    shippingEstimate: 'Ships in 2–4 business days',
    imageSrc: '/media/merch/kit-clipboard-stickers.webp',
    imageAlt: 'Overhead studio flat-lay of the MeetReady Coach Split Clipboard and UV weatherproof vinyl stickers',
    colors: [{ name: 'Mondo Clay & Pine', hex: '#B83A24', inkHex: '#FFFFFF' }],
    sizes: ['Standard Pack'],
    garmentType: 'CLIPBOARD',
    fulfillmentChannel: 'LOCAL_PRINT_OPS',
    privateLabelSpec: 'Unbranded poly kit mailer · custom back-liner QR batch',
  },
];

const SKU_INDEX = new Map<string, MerchCatalogProduct>(
  MERCH_CATALOG_PRODUCTS.map((p) => [p.sku, p])
);

export function findMerchProductBySku(sku: string): MerchCatalogProduct | undefined {
  return SKU_INDEX.get(String(sku || '').trim().toUpperCase());
}

function escapeCsvCell(val: string | number | undefined): string {
  const s = String(val ?? '').replace(/\r?\n/g, ' ').trim();
  return /[",]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function buildWhiteLabelFulfillmentCsv(params: {
  orderRef: string;
  recipient: MerchOrderRecipient;
  items: Array<MerchOrderLineInput & { product: MerchCatalogProduct; lineTotalUsd: number }>;
}): string {
  const header = [
    'OrderRef',
    'FulfillmentChannel',
    'SKU',
    'ProductName',
    'Color',
    'Size',
    'Quantity',
    'UnitPriceUSD',
    'LineTotalUSD',
    'PrivateLabelSpec',
    'RecipientName',
    'RecipientEmail',
    'TeamOrSchool',
    'Address1',
    'City',
    'State',
    'Zip',
    'Country',
  ].join(',');

  const rows = params.items.map((item) =>
    [
      params.orderRef,
      item.product.fulfillmentChannel,
      item.product.sku,
      item.product.name,
      item.color,
      item.size,
      item.quantity,
      item.product.priceUsd,
      item.lineTotalUsd,
      item.product.privateLabelSpec,
      params.recipient.name,
      params.recipient.email,
      params.recipient.teamName || '',
      params.recipient.address1,
      params.recipient.city,
      params.recipient.stateCode,
      params.recipient.zip,
      params.recipient.countryCode,
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  return [header, ...rows].join('\n');
}
