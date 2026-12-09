export type MerchFulfillmentChannel = 'PRINTFUL' | 'APLIIQ' | 'LOCAL_PRINT_OPS';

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
    subtitle: 'Left-chest M · MeetReady crest · Back: "EVERY SPLIT. ZERO WATCHES." + QR link',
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
    fulfillmentChannel: 'PRINTFUL',
    privateLabelSpec: 'Inside-neck private-label print + MeetReady white-label packing slip',
  },
  {
    id: 'qzip-infield-pine',
    sku: 'MR-QZ-02',
    name: 'Infield Pine Coach Quarter-Zip',
    category: 'APPAREL',
    priceUsd: 68,
    subtitle: 'Embroidered two-tone M · MeetReady crest · Brushed French terry stretch',
    details:
      'Built for 6:00 AM course walks and foggy invitational warmups. Custom embroidered crest on left chest plus subtle MeetReady yoke wordmark with woven neck label.',
    colors: [
      { name: 'Infield Pine', hex: '#1E4D36', inkHex: '#F6F3EC' },
      { name: 'Track Asphalt', hex: '#121413', inkHex: '#F6F3EC' },
    ],
    sizes: ['S', 'M', 'L', 'XL', '2XL'],
    garmentType: 'QZIP',
    nfhsCompliant: true,
    fulfillmentChannel: 'APLIIQ',
    privateLabelSpec: 'Apliiq Brands private-label woven neck label + plain mailer',
  },
  {
    id: 'cap-performance',
    sku: 'MR-CAP-03',
    name: 'MeetReady Performance Cap',
    category: 'HEADWEAR',
    priceUsd: 32,
    subtitle: 'Laser-perforated crown · Full M · MeetReady lockup embroidery',
    details:
      'Sweat-wicking unstructured performance crown paired cleanly with the full MeetReady emblem & wordmark lockup embroidery (Class 25 distinctiveness compliant).',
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
      'Low-glare matte dark undervisor engineered for bright afternoon sprint finals and XC finish chutes, embroidered with full MeetReady wordmark lockup.',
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
      'Glare-free fence mesh featuring a high-contrast stadium-sun QR block linking visiting coaches & parents straight to your live Meet Companion.',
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
      'Pack of 10 matte laminated 4-up clipboard sleeves and 50 weatherproof die-cut crests with peel-off backing links.',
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
