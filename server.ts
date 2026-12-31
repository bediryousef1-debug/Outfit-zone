import express, { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import crypto from 'crypto';
import sharp from 'sharp';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';
import {
  CustomerRecord,
  normalizePhone,
  recordCustomerFromOrder,
  handleTelegramUpdate,
  getTelegramAdminUserIds,
  getAuthoritativeCustomers,
  getAuthoritativeOrders,
  buildDailyReport,
  telegramSendMessage,
  deleteCustomerAuthoritative,
} from './src/services/customerManagement.ts';
import { registerPushRoutes, sendOrderPushNotification } from './src/services/pushNotifications.ts';
import { SEO_CATEGORIES, getSeoCategory } from './src/data/seoCategories.ts';
import { SEO_GUIDES, getSeoGuide, SIZE_CALCULATOR_COPY } from './src/data/seoGuides.ts';
import { PAGE_DESCRIPTIONS_AR, POLICY_PAGES, POLICY_KEYS, policyPath } from './src/data/pageSeo.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Short-lived in-memory cache so a product page does not pay the
// Supabase round trip on every request.
const PRODUCT_RESPONSE_TTL_MS = 30_000;
const productResponseCache = new Map<string, { at: number; body: any }>();

// Supplier source links live outside the public catalogue: the products row no
// longer carries them, so an unauthenticated read of the API cannot see them.
const SUPPLIER_SOURCES: Record<string, { slug: string; url: string }> = (() => {
  try {
    return JSON.parse(
      fs.readFileSync(path.join(__dirname, 'data', 'supplier-sources.json'), 'utf8')
    );
  } catch {
    return {};
  }
})();

const app = express();

// The HTML shell is never cached.
//
// Every build names its chunks with a content hash, so an index.html that comes
// back from a cache after a deploy points at files that no longer exist: the tab
// then fails to import its route chunk and the page never finishes drawing until
// the visitor reloads. Assets stay cacheable because their names change with
// their content; the shell that names them must not be.
app.use((req, res, next) => {
  const originalEnd = res.end.bind(res);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (res as any).end = (...args: any[]) => {
    try {
      const contentType = String(res.getHeader('Content-Type') || '');
      if (contentType.includes('text/html')) {
        res.setHeader('Cache-Control', 'no-store, must-revalidate');
        res.setHeader('Pragma', 'no-cache');
      }
    } catch {}
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (originalEnd as any)(...args);
  };
  next();
});

app.get(
  '/api/admin/products/:id/supplier-source',
  requireAdmin,
  (req: Request, res: Response) => {
    const entry = SUPPLIER_SOURCES[req.params.id];
    if (!entry) {
      return res.status(404).json({ error: 'لا يوجد رابط مورد مسجّل لهذا المنتج.' });
    }
    res.json(entry);
  }
);

const PORT = process.env.PORT || 3000;
const isProduction = process.env.NODE_ENV === 'production';
const SITE_URL = (process.env.SITE_URL || 'https://outfitzone-eg.vercel.app').replace(/\/+$/, '');

function buildSeoHtmlShell(title: string, description: string, canonical: string): string {
  const escape = (value: string) => value.replace(/&/g, '&amp;').replace(/\"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="UTF-8" />' +
    '<meta name="viewport" content="width=device-width, initial-scale=1.0" />' +
    '<title>' + escape(title) + '</title>' +
    '<meta name="description" content="' + escape(description) + '" />' +
    '<link rel="canonical" href="' + escape(canonical) + '" />' +
    '<link rel="icon" type="image/svg+xml" href="/favicon.svg" />' +
    '<meta name="application-name" content="Outfit Zone" />' +
    '<meta property="og:site_name" content="Outfit Zone" />' +
    '<meta property="og:type" content="website" /><meta property="og:title" content="' + escape(title) + '" />' +
    '<meta property="og:description" content="' + escape(description) + '" />' +
    '<meta property="og:url" content="' + escape(canonical) + '" />' +
    '<meta property="og:image" content="' + escape(SITE_URL + '/og-image.png') + '" />' +
    '<meta property="og:image:width" content="1200" /><meta property="og:image:height" content="630" />' +
    '<script type="application/ld+json">' + JSON.stringify({ '@context': 'https://schema.org', '@graph': [
      { '@type': 'Organization', '@id': SITE_URL + '/#organization', name: 'Outfit Zone', url: SITE_URL + '/' },
      { '@type': 'WebSite', '@id': SITE_URL + '/#website', name: 'Outfit Zone', url: SITE_URL + '/', publisher: { '@id': SITE_URL + '/#organization' } }
    ] }).replace(/</g, '\\u003c') + '</script></head><body><div id="root"></div></body></html>';
}


// The SEO routes below fill their metadata into the built index.html. That file
// only exists after `vite build`: in development the Vite middleware serves the
// app itself, so those routes use the embedded shell instead. Trying to read a
// build that is not there is expected in development and is not worth a log
// line; in production a missing build is a real fault, so it is logged there.
function readBuiltIndexHtml(scope: string): string | null {
  if (!isProduction) return null;
  const builtIndex = path.join(__dirname, 'dist', 'index.html');
  try {
    return fs.readFileSync(builtIndex, 'utf8');
  } catch (error) {
    console.error('[' + scope + '] Could not read the built page ' + builtIndex + '; serving the embedded HTML shell:', error);
    return null;
  }
}

app.use(express.json({ limit: '10mb' }));

// Supabase configuration
const supabaseUrl =
  process.env.VITE_SUPABASE_URL ||
  process.env.SUPABASE_URL ||
  '';

const supabaseAnonKey =
  process.env.VITE_SUPABASE_ANON_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  '';

const supabaseServiceKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  '';

const hasSupabase = Boolean(
  supabaseUrl &&
  (supabaseAnonKey || supabaseServiceKey) &&
  !supabaseUrl.includes('your-project')
);

const supabaseClient = hasSupabase
  ? createClient(
      supabaseUrl,
      supabaseServiceKey || supabaseAnonKey
    )
  : null;

// Dedicated client for user authentication to prevent mutating or polluting the shared service-role client
const supabaseAuthClient = Boolean(hasSupabase && (supabaseAnonKey || supabaseServiceKey))
  ? createClient(
      supabaseUrl,
      supabaseAnonKey || supabaseServiceKey,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      }
    )
  : null;

// The admin product save runs as one database call (admin_save_product), so a
// failure part way through rolls back instead of leaving a live product with
// its pictures or sizes deleted. It is called with the admin's own token, not
// the service key: the function gates on is_admin(), which reads auth.uid().
// Set to false to fall back to the step-by-step path in the route below.
const USE_ATOMIC_PRODUCT_SAVE = true;

// ==============================================================================

// ==============================================================================
// Live store sale
//
// A sale never changes products.price. The sale price only applies while the
// clock is inside [starts_at, ends_at), so the store returns to its normal
// prices on its own when the window closes. The database enforces the same
// rule in effective_product_price(), which create_guest_order() uses.
// ==============================================================================

interface LiveSale {
  id: string;
  name_ar: string;
  name_en: string;
  starts_at: string;
  ends_at: string;
  prices: Record<string, number>;
}

let liveSaleCache: { at: number; sale: LiveSale | null } | null = null;
const LIVE_SALE_TTL_MS = 30 * 1000;

async function getLiveSale(): Promise<LiveSale | null> {
  if (liveSaleCache && Date.now() - liveSaleCache.at < LIVE_SALE_TTL_MS) {
    return liveSaleCache.sale;
  }

  if (!supabaseClient) {
    liveSaleCache = { at: Date.now(), sale: null };
    return null;
  }

  try {
    const nowIso = new Date().toISOString();
    const { data: sales, error: saleError } = await supabaseClient
      .from('store_sales')
      .select('id, name_ar, name_en, starts_at, ends_at')
      .eq('is_active', true)
      .lte('starts_at', nowIso)
      .gt('ends_at', nowIso)
      .order('starts_at', { ascending: false })
      .limit(1);

    if (saleError) throw saleError;

    const sale = Array.isArray(sales) ? sales[0] : null;
    if (!sale) {
      liveSaleCache = { at: Date.now(), sale: null };
      return null;
    }

    const { data: priceRows, error: priceError } = await supabaseClient
      .from('product_sale_prices')
      .select('product_id, sale_price')
      .eq('sale_id', sale.id);

    if (priceError) throw priceError;

    const prices: Record<string, number> = {};
    for (const row of priceRows || []) {
      const price = Number((row as any).sale_price);
      if (Number.isFinite(price) && price >= 0) {
        prices[String((row as any).product_id)] = price;
      }
    }

    const live: LiveSale = {
      id: String(sale.id),
      name_ar: String(sale.name_ar || ''),
      name_en: String(sale.name_en || ''),
      starts_at: String(sale.starts_at),
      ends_at: String(sale.ends_at),
      prices,
    };

    liveSaleCache = { at: Date.now(), sale: live };
    return live;
  } catch (error) {
    console.error('[Sale] Could not read the live sale:', error);
    // Keep serving the last known state rather than flipping prices mid-sale.
    return liveSaleCache ? liveSaleCache.sale : null;
  }
}

// ==============================================================================
// Dynamic Data Store (Mirrors Supabase PostgreSQL tables + Disk Persistence)
// ==============================================================================

const DATA_DIR = path.join(__dirname, 'data');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

interface CategoryRecord {
  id: string;
  name: string;
  slug: string;
  image_url?: string;
  is_active?: boolean;
  created_at: string;
}

interface ProductRecord {
  id: string;
  name: string;
  slug: string;
  description: string;
  fabric_details: string;
  price: number;
  compare_at_price: number | null;
  category_id: string;
  is_active: boolean;
  is_featured: boolean;
  is_new: boolean;
  created_at: string;
  updated_at: string;
}

interface ProductImageRecord {
  id: string;
  product_id: string;
  image_url: string;
  sort_order: number;
  is_primary: boolean;
  created_at: string;
}

interface ProductVariantRecord {
  id: string;
  product_id: string;
  color: string;
  color_hex: string;
  image_url?: string | null;
  size: string;
  stock_quantity: number;
  created_at: string;
  updated_at: string;
}

interface OrderRecord {
  id: string;
  order_number: string;
  customer_id?: string | null;
  receipt_token?: string;
  customer_name: string;
  phone: string;
  governorate: string;
  city: string;
  address: string;
  notes?: string | null;
  subtotal: number;
  shipping_fee: number;
  total: number;
  discount_amount?: number;
  coupon_code?: string | null;
  order_source?: string | null;
  status:
    | 'pending'
    | 'confirmed'
    | 'shipped'
    | 'delivered'
    | 'cancelled'
    | 'returned';
  created_at: string;
  updated_at: string;
}

interface OrderItemRecord {
  id: string;
  order_id: string;
  product_id: string | null;
  product_name_snapshot: string;
  color: string;
  size: string;
  quantity: number;
  unit_price: number;
  line_total: number;
}

interface OrderStatusHistoryRecord {
  id: string;
  order_id: string;
  status:
    | 'pending'
    | 'confirmed'
    | 'shipped'
    | 'delivered'
    | 'cancelled';
  created_at: string;
  changed_by: string;
}

interface ShippingRateRecord {
  id: string;
  governorate: string;
  shipping_fee: number;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

interface StoreSettingsRecord {
  id: string;
  store_name: string;
  shipping_fee: number;
  whatsapp_number: string;
  phone_number: string;
  inspection_available: boolean;
  exchange_policy: string;
  return_policy: string;
  cod_message: string;
  updated_at: string;
}

interface StoreContentRecord {
  id: string;
  hero_title: string;
  hero_subtitle: string;
  hero_button_text: string;
  hero_image_url: string;
  featured_section_title: string;
  new_arrivals_section_title: string;
  categories_section_title: string;
  cta_title: string;
  cta_text: string;
  announcement_text: string;
  show_hero: boolean;
  show_featured: boolean;
  show_new_arrivals: boolean;
  show_categories: boolean;
  show_trust: boolean;
  show_contact_cta: boolean;
  about_text: string;
  about_story: string;
  contact_text: string;
  footer_text: string;
  shipping_text: string;
  inspection_text: string;
  exchange_policy: string;
  return_policy: string;
  cod_text: string;
  updated_at: string;
}

interface ContactSocialRecord {
  id: string;
  whatsapp_number: string;
  phone_number: string;
  facebook_url: string;
  instagram_url: string;
  tiktok_url: string;
  messenger_url: string;
  facebook_enabled: boolean;
  instagram_enabled: boolean;
  tiktok_enabled: boolean;
  messenger_enabled: boolean;
  updated_at: string;
}

interface AdminUserRecord {
  id: string;
  email: string;
  created_at: string;
}

// ==============================================================================
// Memory Database
// ==============================================================================

const db = {
  admin_users: [
    {
      id: 'adm_1111111-1111-1111-1111-111111111111',
      email: 'bediryousef1@gmail.com',
      created_at: '2026-09-01T00:00:00.000Z',
    },
  ] as AdminUserRecord[],

  store_settings: {
    id: 'settings_default',
    store_name: 'Outfit Zone',
    shipping_fee: 80,
    whatsapp_number:
      process.env.VITE_WHATSAPP_NUMBER || '201271061218',
    phone_number: '01271061218',
    inspection_available: true,
    exchange_policy:
      'استبدال المقاس متاح خلال 14 يوم من تاريخ الاستلام.',
    return_policy:
      'إرجاع المنتج متاح خلال 3 أيام في حالته الأصلية وبطاقة المنتج.',
    cod_message:
      'الدفع عند الاستلام فقط لجميع المحافظات داخل مصر.',
    updated_at: new Date().toISOString(),
  } as StoreSettingsRecord,

  store_content: {
    id: 'content_default',
    hero_title: 'WEAR IN THE ZONE',
    hero_subtitle: 'ستايل يومي بروح الشارع المصري',
    hero_button_text: 'تسوق الآن',
    hero_image_url:
      '/src/assets/images/hero_streetwear_editorial_1790342899745.jpg',
    featured_section_title: 'الموديلات الأكثر طلباً',
    new_arrivals_section_title: 'وصل حديثًا',
    categories_section_title: 'تسوق حسب الستايل والقَصّة',
    cta_title: 'انضم إلى مجتمع Outfit Zone',
    cta_text:
      'قصات Box Fit و Oversized مريحة مصممة بعناية من خامات قطنية ثقيلة 240+ GSM تدوم معك.',
    announcement_text:
      'الدفع عند الاستلام فقط داخل جميع محافظات مصر · معاينة مجانية للطلب قبل الدفع والاستلام',
    show_hero: true,
    show_featured: true,
    show_new_arrivals: true,
    show_categories: true,
    show_trust: true,
    show_contact_cta: true,
    about_text:
      'براند مصري متخصص في ملابس الستريت وير الرجالي بقصات Box Fit و Oversized، مصممة بخامات قطنية ثقيلة لتمنحك الراحة والثقة يوميًا بروح الشارع.',
    about_story:
      'انطلق Outfit Zone لتقديم ملابس شارع مصرية بجودة استثنائية وبدون مبالغة في الأسعار.',
    contact_text:
      'فريق خدمة عملاء Outfit Zone جاهز للرد على استفساراتك يوميًا بخصوص المقاسات والشحن.',
    footer_text:
      'براند مصري متخصص في ملابس الستريت وير الرجالي بقصات Box Fit و Oversized، مصممة بخامات قطنية ثقيلة لتمنحك الراحة والثقة يوميًا بروح الشارع.',
    shipping_text:
      'شحن لجميع محافظات مصر خلال 2 إلى 5 أيام عمل.',
    inspection_text:
      'معاينة مجانية للمنتج قبل الدفع والاستلام.',
    exchange_policy:
      'استبدال المقاس متاح خلال 14 يوم من تاريخ الاستلام.',
    return_policy:
      'إرجاع المنتج متاح خلال 3 أيام في حالته الأصلية وبطاقة المنتج.',
    cod_text:
      'الدفع عند الاستلام فقط لجميع المحافظات.',
    updated_at: new Date().toISOString(),
  } as StoreContentRecord,

  contact_social: {
    id: 'contact_social_default',
    whatsapp_number: '201271061218',
    phone_number: '01271061218',
    facebook_url: 'https://facebook.com/outfitzone.eg',
    instagram_url: 'https://instagram.com/outfitzone.eg',
    tiktok_url: 'https://tiktok.com/@outfitzone_eg',
    messenger_url: 'https://m.me/outfitzone.eg',
    facebook_enabled: true,
    instagram_enabled: true,
    tiktok_enabled: true,
    messenger_enabled: true,
    updated_at: new Date().toISOString(),
  } as ContactSocialRecord,

  categories: [
    {
      id: 'a1111111-1111-1111-1111-111111111111',
      name: 'تيشيرتات Box Fit',
      slug: 'box-fit-t-shirts',
      created_at: new Date().toISOString(),
    },
    {
      id: 'a2222222-2222-2222-2222-222222222222',
      name: 'تيشيرتات Oversized',
      slug: 'oversized-t-shirts',
      created_at: new Date().toISOString(),
    },
    {
      id: 'a3333333-3333-3333-3333-333333333333',
      name: 'بولو ستريت وير',
      slug: 'streetwear-polos',
      created_at: new Date().toISOString(),
    },
    {
      id: 'a4444444-4444-4444-4444-444444444444',
      name: 'قمصان ستريت وير',
      slug: 'streetwear-shirts',
      created_at: new Date().toISOString(),
    },
  ] as CategoryRecord[],

  products: [] as ProductRecord[],
  product_images: [] as ProductImageRecord[],
  product_variants: [] as ProductVariantRecord[],
  orders: [] as OrderRecord[],
  order_items: [] as OrderItemRecord[],
  order_status_history: [] as OrderStatusHistoryRecord[],
  shipping_rates: [] as ShippingRateRecord[],
  customers: [] as CustomerRecord[],
  coupons: [] as any[],
  analytics_events: [] as any[],
  abandoned_checkouts: [] as any[],
};

// ==============================================================================
// File Persistence Helpers
// ==============================================================================

function saveToFile(filename: string, data: any) {
  // Vercel serverless deployments have a read-only application filesystem.
  // Supabase is the persistent store in production; JSON files are local-dev fallback only.
  if (process.env.VERCEL === '1') return;

  try {
    fs.writeFileSync(
      path.join(DATA_DIR, filename),
      JSON.stringify(data, null, 2),
      'utf8'
    );
  } catch (err) {
    console.error(`Failed to save ${filename}:`, err);
  }
}

function loadFromFile<T>(filename: string, fallback: T): T {
  try {
    const filePath = path.join(DATA_DIR, filename);

    if (fs.existsSync(filePath)) {
      const content = fs.readFileSync(filePath, 'utf8');
      return JSON.parse(content);
    }
  } catch (err) {
    console.error(`Failed to load ${filename}:`, err);
  }

  return fallback;
}

// ==============================================================================
// Initialize Catalog
// ==============================================================================

function initializeCatalog() {
  const persistedOrders = loadFromFile<OrderRecord[]>(
    'orders.json',
    []
  );

  const persistedCustomers = loadFromFile<CustomerRecord[]>(
    'customers.json',
    []
  );

  const persistedOrderItems = loadFromFile<OrderItemRecord[]>(
    'order_items.json',
    []
  );

  const persistedHistory =
    loadFromFile<OrderStatusHistoryRecord[]>(
      'order_status_history.json',
      []
    );

  const persistedProducts = loadFromFile<ProductRecord[]>(
    'products.json',
    []
  );

  const persistedImages =
    loadFromFile<ProductImageRecord[]>(
      'product_images.json',
      []
    );

  const persistedVariants =
    loadFromFile<ProductVariantRecord[]>(
      'product_variants.json',
      []
    );

  const persistedCategories =
    loadFromFile<CategoryRecord[]>(
      'categories.json',
      []
    );

  const persistedSettings =
    loadFromFile<StoreSettingsRecord | null>(
      'store_settings.json',
      null
    );

  const persistedContent =
    loadFromFile<StoreContentRecord | null>(
      'store_content.json',
      null
    );

  const persistedSocial =
    loadFromFile<ContactSocialRecord | null>(
      'contact_social.json',
      null
    );

  if (persistedOrders.length > 0) {
    db.orders = persistedOrders;
  }

  if (persistedCustomers.length > 0) {
    db.customers = persistedCustomers;
  }

  if (persistedOrderItems.length > 0) {
    db.order_items = persistedOrderItems;
  }

  if (persistedHistory.length > 0) {
    db.order_status_history = persistedHistory;
  }

  if (persistedCategories.length > 0) {
    db.categories = persistedCategories;
  }

  if (persistedSettings) {
    db.store_settings = persistedSettings;
  }

  if (persistedContent) {
    db.store_content = persistedContent;
  }

  if (persistedSocial) {
    db.contact_social = persistedSocial;
  }

  const defaultCoupons = [
    {
      id: 'cpn_oz10',
      code: 'OZ10',
      discount_type: 'percentage',
      discount_value: 10,
      min_order_amount: 0,
      max_uses_per_customer: 1,
      used_count: 0,
      is_active: true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    {
      id: 'cpn_welcome50',
      code: 'WELCOME50',
      discount_type: 'fixed',
      discount_value: 50,
      min_order_amount: 300,
      max_uses_per_customer: null,
      used_count: 0,
      is_active: true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
  ];

  const persistedCoupons = loadFromFile<any[]>('coupons.json', defaultCoupons);
  if (persistedCoupons && persistedCoupons.length > 0) {
    db.coupons = persistedCoupons;
  } else {
    db.coupons = defaultCoupons;
    saveToFile('coupons.json', db.coupons);
  }

  const persistedAnalytics = loadFromFile<any[]>('analytics_events.json', []);
  if (persistedAnalytics && persistedAnalytics.length > 0) {
    db.analytics_events = persistedAnalytics;
  }

  const persistedAbandoned = loadFromFile<any[]>('abandoned_checkouts.json', []);
  if (persistedAbandoned && persistedAbandoned.length > 0) {
    db.abandoned_checkouts = persistedAbandoned;
  }

  const defaultShippingRates: ShippingRateRecord[] = [
    { id: 'sr_cairo', governorate: 'القاهرة', shipping_fee: 65, is_active: true },
    { id: 'sr_giza', governorate: 'الجيزة', shipping_fee: 65, is_active: true },
    { id: 'sr_alexandria', governorate: 'الإسكندرية', shipping_fee: 65, is_active: true },
    { id: 'sr_qalyubia', governorate: 'القليوبية', shipping_fee: 65, is_active: true },
    { id: 'sr_sharqia', governorate: 'الشرقية', shipping_fee: 65, is_active: true },
    { id: 'sr_dakahlia', governorate: 'الدقهلية', shipping_fee: 65, is_active: true },
    { id: 'sr_gharbia', governorate: 'الغربية', shipping_fee: 65, is_active: true },
    { id: 'sr_monufia', governorate: 'المنوفية', shipping_fee: 65, is_active: true },
    { id: 'sr_beheira', governorate: 'البحيرة', shipping_fee: 65, is_active: true },
    { id: 'sr_kafr_el_sheikh', governorate: 'كفر الشيخ', shipping_fee: 65, is_active: true },
    { id: 'sr_damietta', governorate: 'دمياط', shipping_fee: 65, is_active: true },
    { id: 'sr_port_said', governorate: 'بورسعيد', shipping_fee: 65, is_active: true },
    { id: 'sr_ismailia', governorate: 'الإسماعيلية', shipping_fee: 65, is_active: true },
    { id: 'sr_suez', governorate: 'السويس', shipping_fee: 65, is_active: true },
    { id: 'sr_fayoum', governorate: 'الفيوم', shipping_fee: 65, is_active: true },
    { id: 'sr_beni_suef', governorate: 'بني سويف', shipping_fee: 65, is_active: true },
    { id: 'sr_minya', governorate: 'المنيا', shipping_fee: 65, is_active: true },
    { id: 'sr_asyut', governorate: 'أسيوط', shipping_fee: 65, is_active: true },
    { id: 'sr_sohag', governorate: 'سوهاج', shipping_fee: 65, is_active: true },
    { id: 'sr_qena', governorate: 'قنا', shipping_fee: 65, is_active: true },
    { id: 'sr_luxor', governorate: 'الأقصر', shipping_fee: 65, is_active: true },
    { id: 'sr_aswan', governorate: 'أسوان', shipping_fee: 65, is_active: true },
    { id: 'sr_red_sea', governorate: 'البحر الأحمر', shipping_fee: 65, is_active: true },
    { id: 'sr_new_valley', governorate: 'الوادي الجديد', shipping_fee: 65, is_active: true },
    { id: 'sr_matrouh', governorate: 'مطروح', shipping_fee: 65, is_active: true },
    { id: 'sr_north_sinai', governorate: 'شمال سيناء', shipping_fee: 65, is_active: true },
    { id: 'sr_south_sinai', governorate: 'جنوب سيناء', shipping_fee: 65, is_active: true }
  ];
  db.shipping_rates = loadFromFile<ShippingRateRecord[]>('shipping_rates.json', defaultShippingRates);
  if (!db.shipping_rates || db.shipping_rates.length === 0) {
    db.shipping_rates = defaultShippingRates;
    saveToFile('shipping_rates.json', defaultShippingRates);
  }

  if (persistedProducts.length > 0) {
    db.products = persistedProducts;
    db.product_images = persistedImages;
    db.product_variants = persistedVariants;
    return;
  }

  const initialProducts: {
    product: ProductRecord;
    images: string[];
    variants: {
      color: string;
      color_hex: string;
      size: string;
      stock: number;
    }[];
  }[] = [
    {
      product: {
        id: 'b1111111-1111-1111-1111-111111111111',
        name: 'تيشيرت Interlock Box Fit - أسود كربوني',
        slug: 'interlock-box-fit-black',
        description:
          'قصة بوكس فيت مستقيمة ومريحة للأكتاف والصدر تمنح مظهرًا متناسقًا وعصريًا. مصمم للاستخدام اليومي المستمر مع ياقة معززة تحافظ على تماسكها بعد الغسيل المتكرر.',
        fabric_details:
          'قطن مصري 100% ثقيل كثافة 240 جرام/م² (240 GSM) معالج ضد الانكماش بنسيج إنترلوك فائق النعومة.',
        price: 450,
        compare_at_price: 520,
        category_id:
          'a1111111-1111-1111-1111-111111111111',
        is_active: true,
        is_featured: true,
        is_new: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      images: [
        '/src/assets/images/product_boxfit_tee_black_1790342911897.jpg',
      ],
      variants: [
        {
          color: 'أسود كربوني',
          color_hex: '#333333',
          size: 'M',
          stock: 8,
        },
        {
          color: 'أسود كربوني',
          color_hex: '#333333',
          size: 'L',
          stock: 12,
        },
        {
          color: 'أسود كربوني',
          color_hex: '#333333',
          size: 'XL',
          stock: 6,
        },
        {
          color: 'أسود كربوني',
          color_hex: '#333333',
          size: '2XL',
          stock: 4,
        },
        {
          color: 'أوف وايت',
          color_hex: '#F5F5F0',
          size: 'M',
          stock: 5,
        },
        {
          color: 'أوف وايت',
          color_hex: '#F5F5F0',
          size: 'L',
          stock: 7,
        },
        {
          color: 'أوف وايت',
          color_hex: '#F5F5F0',
          size: 'XL',
          stock: 0,
        },
      ],
    },

    {
      product: {
        id: 'b2222222-2222-2222-2222-222222222222',
        name: 'تيشيرت Drop Shoulder Oversized - أوف وايت',
        slug: 'drop-shoulder-oversized-offwhite',
        description:
          'قصة أوفرسايز مع أكتاف منسدلة وأكمام واسعة تصل إلى الكوع. يعكس روح الشارع الكاجوال مع ثبات ممتاز للشكل وسلاسة في الحركة.',
        fabric_details:
          'قطن ميلتون صيفي فاخر 260 GSM ممشط، خيوط غزل مبروم متينة ومقاومة للوبرة.',
        price: 480,
        compare_at_price: 550,
        category_id:
          'a2222222-2222-2222-2222-222222222222',
        is_active: true,
        is_featured: true,
        is_new: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      images: [
        '/src/assets/images/product_oversized_tee_offwhite_1790342923739.jpg',
      ],
      variants: [
        {
          color: 'أوف وايت',
          color_hex: '#F5F5F0',
          size: 'M',
          stock: 10,
        },
        {
          color: 'أوف وايت',
          color_hex: '#F5F5F0',
          size: 'L',
          stock: 14,
        },
        {
          color: 'أوف وايت',
          color_hex: '#F5F5F0',
          size: 'XL',
          stock: 9,
        },
        {
          color: 'أوف وايت',
          color_hex: '#F5F5F0',
          size: '2XL',
          stock: 3,
        },
      ],
    },

    {
      product: {
        id: 'b3333333-3333-3333-3333-333333333333',
        name: 'بولو تريكو إنترلوك Boxy Fit - شاركول',
        slug: 'interlock-knit-polo-charcoal',
        description:
          'بولو بياقة ستريت وير مبسطة وقصة مربعة واسعة تناسب الخروج والجامعة والأمسيات.',
        fabric_details:
          'مزيج قطن إنترلوك محبوك 250 GSM ذو تهوية ممتازة ومرونة طبيعية وملمس بارد على الجسم.',
        price: 520,
        compare_at_price: 590,
        category_id:
          'a3333333-3333-3333-3333-333333333333',
        is_active: true,
        is_featured: true,
        is_new: false,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      images: [
        '/src/assets/images/product_interlock_polo_charcoal_1790342934447.jpg',
      ],
      variants: [
        {
          color: 'شاركول',
          color_hex: '#36454F',
          size: 'M',
          stock: 6,
        },
        {
          color: 'شاركول',
          color_hex: '#36454F',
          size: 'L',
          stock: 8,
        },
        {
          color: 'شاركول',
          color_hex: '#36454F',
          size: 'XL',
          stock: 5,
        },
        {
          color: 'شاركول',
          color_hex: '#36454F',
          size: '2XL',
          stock: 2,
        },
      ],
    },

    {
      product: {
        id: 'b4444444-4444-4444-4444-444444444444',
        name: 'قمصان ستريت وير بياقة كوبية - زيتي شاحب',
        slug: 'streetwear-resort-shirt-olive',
        description:
          'قميص صيفي واسع بياقة مفتوحة وأكمام نصفية، يمكن ارتداؤه مفتوحًا فوق تيشيرت بيسيك أو مغلقًا لمظهر ستريت وير أنيق.',
        fabric_details:
          'قطن تويل خفيف الوزن منسوج بنقشة بارزة وتهوية عالية مقاوم للتجعد السريع.',
        price: 580,
        compare_at_price: null,
        category_id:
          'a4444444-4444-4444-4444-444444444444',
        is_active: true,
        is_featured: true,
        is_new: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      images: [
        '/src/assets/images/product_streetwear_shirt_olive_1790342946975.jpg',
      ],
      variants: [
        {
          color: 'زيتي شاحب',
          color_hex: '#808000',
          size: 'M',
          stock: 4,
        },
        {
          color: 'زيتي شاحب',
          color_hex: '#808000',
          size: 'L',
          stock: 6,
        },
        {
          color: 'زيتي شاحب',
          color_hex: '#808000',
          size: 'XL',
          stock: 4,
        },
        {
          color: 'زيتي شاحب',
          color_hex: '#808000',
          size: '2XL',
          stock: 0,
        },
      ],
    },
  ];

  for (const item of initialProducts) {
    db.products.push(item.product);

    item.images.forEach((url, idx) => {
      db.product_images.push({
        id: `img_${item.product.id}_${idx}`,
        product_id: item.product.id,
        image_url: url,
        sort_order: idx,
        is_primary: idx === 0,
        created_at: new Date().toISOString(),
      });
    });

    item.variants.forEach((v, idx) => {
      db.product_variants.push({
        id: `var_${item.product.id}_${idx}`,
        product_id: item.product.id,
        color: v.color,
        color_hex: v.color_hex || '#333333',
        size: v.size,
        stock_quantity: v.stock,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
    });
  }

  saveToFile('products.json', db.products);
  saveToFile('product_images.json', db.product_images);
  saveToFile('product_variants.json', db.product_variants);
  saveToFile('categories.json', db.categories);
}

initializeCatalog();

function generateOrderNumber(): string {
  const dateStr = new Date()
    .toISOString()
    .slice(0, 10)
    .replace(/-/g, '');

  const existingToday = db.orders.filter((o) =>
    o.order_number.startsWith(`OZ-${dateStr}`)
  ).length;

  const seq = String(1001 + existingToday).padStart(4, '0');

  return `OZ-${dateStr}-${seq}`;
}

// ==============================================================================
// Admin Authorization Middleware
// ==============================================================================

async function requireAdmin(
  req: Request,
  res: Response,
  next: express.NextFunction
) {
  const authHeader =
    req.headers.authorization;

  if (
    !authHeader ||
    !authHeader.startsWith(
      'Bearer '
    )
  ) {
    return res.status(401).json({
      error:
        'غير مصرح لك بالوصول. يرجى تسجيل الدخول كمسؤول.',
    });
  }

  const token =
    authHeader
      .slice(7)
      .trim();

  if (!token) {
    return res.status(401).json({
      error:
        'جلسة الدخول غير صالحة.',
    });
  }

  if (!supabaseClient) {
    return res.status(503).json({
      error:
        'خدمة المصادقة غير متاحة.',
    });
  }

  try {
    const {
      data: { user },
      error: authError,
    } =
      await supabaseClient.auth.getUser(
        token
      );

    if (
      authError ||
      !user?.email
    ) {
      return res.status(401).json({
        error:
          'جلسة الدخول غير صالحة.',
      });
    }

    const {
      data: adminRecord,
      error: adminError,
    } =
      await supabaseClient
        .from('admin_users')
        .select(
          'id, email'
        )
        .eq(
          'user_id',
          user.id
        )
        .maybeSingle();

    if (adminError) {
      console.error(
        '[Admin Authorization] Supabase error:',
        adminError
      );

      return res.status(500).json({
        error:
          'تعذر التحقق من صلاحيات الأدمن.',
      });
    }

    if (!adminRecord) {
      return res.status(403).json({
        error:
          'غير مصرح لك بالوصول إلى لوحة التحكم.',
      });
    }

    (req as any).adminUser = adminRecord;
    (req as any).authUser = user;

    return next();
  } catch (error) {
    console.error(
      '[Admin Authorization] Unexpected error:',
      error
    );

    return res.status(500).json({
      error:
        'حدث خطأ أثناء التحقق من صلاحيات الأدمن.',
    });
  }
}

// ==============================================================================

/* New-order desktop notifications (Web Push). */
registerPushRoutes(app, requireAdmin, supabaseClient);

// ==============================================================================

/* Admin account and role management. Service-role access stays server-side. */
app.get('/api/admin/users', requireAdmin, async (_req: Request, res: Response) => {
  if (!supabaseServiceKey || !supabaseClient) {
    return res.status(503).json({ error: 'إدارة المستخدمين تتطلب ضبط SUPABASE_SERVICE_ROLE_KEY في بيئة السيرفر.' });
  }
  try {
    const [{ data: adminRows, error: adminsError }, users] = await Promise.all([
      supabaseClient.from('admin_users').select('id, email, user_id, created_at'),
      (async () => {
        const all: any[] = [];
        for (let page = 1; page <= 100; page++) {
          const { data, error } = await supabaseClient!.auth.admin.listUsers({ page, perPage: 1000 });
          if (error) throw error;
          all.push(...(data.users || []));
          if (!data.users || data.users.length < 1000) break;
        }
        return all;
      })(),
    ]);
    if (adminsError) throw adminsError;
    const adminIds = new Set((adminRows || []).map((row: any) => row.user_id).filter(Boolean));
    const adminEmails = new Set((adminRows || []).map((row: any) => String(row.email || '').toLowerCase()));
    const accounts = users.map((user: any) => ({
      id: user.id,
      email: user.email || '',
      created_at: user.created_at,
      role: adminIds.has(user.id) || adminEmails.has(String(user.email || '').toLowerCase()) ? 'admin' : 'user',
    })).sort((a: any, b: any) => a.role !== b.role ? (a.role === 'admin' ? -1 : 1) : a.email.localeCompare(b.email));
    return res.json({ users: accounts, total: accounts.length, admins: accounts.filter((account: any) => account.role === 'admin').length });
  } catch (error: any) {
    console.error('[Admin Users] Failed to list accounts:', error?.message || error);
    return res.status(500).json({ error: 'تعذر تحميل حسابات المستخدمين.' });
  }
});

app.post('/api/admin/users/admin', requireAdmin, async (req: Request, res: Response) => {
  if (!supabaseServiceKey || !supabaseClient) {
    return res.status(503).json({ error: 'إدارة الصلاحيات تتطلب ضبط SUPABASE_SERVICE_ROLE_KEY في بيئة السيرفر.' });
  }
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'أدخل بريدًا إلكترونيًا صحيحًا.' });
  }
  try {
    let targetUser: any = null;
    for (let page = 1; page <= 100 && !targetUser; page++) {
      const { data, error } = await supabaseClient.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) throw error;
      targetUser = (data.users || []).find((user: any) => String(user.email || '').toLowerCase() === email) || null;
      if (!data.users || data.users.length < 1000) break;
    }
    if (!targetUser) return res.status(404).json({ error: 'لا يوجد حساب مسجل بهذا البريد. يجب أن ينشئ المستخدم حسابًا أولاً.' });
    const { data: existing, error: existingError } = await supabaseClient.from('admin_users').select('id').eq('user_id', targetUser.id).maybeSingle();
    if (existingError) throw existingError;
    if (existing) return res.status(409).json({ error: 'هذا الحساب أدمن بالفعل.' });
    const { error: insertError } = await supabaseClient.from('admin_users').insert({ email: targetUser.email, user_id: targetUser.id });
    if (insertError) throw insertError;
    return res.json({ success: true, message: 'تمت إضافة صلاحية الأدمن بنجاح.' });
  } catch (error: any) {
    console.error('[Admin Users] Failed to grant admin:', error?.message || error);
    return res.status(500).json({ error: 'تعذر إضافة صلاحية الأدمن.' });
  }
});

app.delete('/api/admin/users/:userId/admin', requireAdmin, async (req: Request, res: Response) => {
  if (!supabaseServiceKey || !supabaseClient) {
    return res.status(503).json({ error: 'إدارة الصلاحيات تتطلب ضبط SUPABASE_SERVICE_ROLE_KEY في بيئة السيرفر.' });
  }
  const userId = String(req.params.userId || '');
  const currentUserId = String((req as any).authUser?.id || '');
  if (!userId) return res.status(400).json({ error: 'معرّف الحساب غير صالح.' });
  if (userId === currentUserId) return res.status(400).json({ error: 'لا يمكنك إزالة صلاحية الأدمن من حسابك الحالي.' });
  try {
    const { data: targetUserData, error: targetError } = await supabaseClient.auth.admin.getUserById(userId);
    if (targetError || !targetUserData?.user) return res.status(404).json({ error: 'الحساب غير موجود.' });
    const { data: adminRows, error: listError } = await supabaseClient.from('admin_users').select('id, user_id, email');
    if (listError) throw listError;
    const target = (adminRows || []).find((row: any) => row.user_id === userId || String(row.email || '').toLowerCase() === String(targetUserData.user.email || '').toLowerCase());
    if (!target) return res.status(404).json({ error: 'هذا الحساب ليس أدمن.' });
    if ((adminRows || []).length <= 1) return res.status(400).json({ error: 'لا يمكن إزالة آخر أدمن في الموقع.' });
    const { error: deleteError } = await supabaseClient.from('admin_users').delete().eq('id', target.id);
    if (deleteError) throw deleteError;
    return res.json({ success: true, message: 'تمت إزالة صلاحية الأدمن. الحساب نفسه لم يُحذف.' });
  } catch (error: any) {
    console.error('[Admin Users] Failed to revoke admin:', error?.message || error);
    return res.status(500).json({ error: 'تعذر إزالة صلاحية الأدمن.' });
  }
});

// API Endpoints
// ==============================================================================

// 1. Store Settings

app.get(
  '/api/settings',
  async (_req: Request, res: Response) => {
    if (supabaseClient) {
      const { data, error } =
        await supabaseClient
          .from('store_settings')
          .select('*')
          .limit(1)
          .maybeSingle();

      if (!error && data) {
        return res.json(data);
      }
    }

    res.json(db.store_settings);
  }
);

// 1a. Live store sale (prices, window, and the label the storefront shows)

app.get(
  '/api/sale',
  async (_req: Request, res: Response) => {
    try {
      const sale = await getLiveSale();

      res.set('Cache-Control', 'public, max-age=0, s-maxage=30');

      if (!sale) {
        return res.json({ active: false, sale: null, prices: {} });
      }

      return res.json({
        active: true,
        sale: {
          name_ar: sale.name_ar,
          name_en: sale.name_en,
          starts_at: sale.starts_at,
          ends_at: sale.ends_at,
        },
        prices: sale.prices,
      });
    } catch (error) {
      console.error('[Sale] /api/sale failed:', error);
      return res.json({ active: false, sale: null, prices: {} });
    }
  }
);

// 1a2. What a cart costs right now, priced by variant id.
//
// The cart used to price its lines from a copy of the product it saved when the
// item was added. A product replaced or merged in the admin keeps the variant id
// but changes the product behind it, so the cart could show one price while the
// order was charged another. This answers with the price the order will charge.
// Read-only: no writes, no stock movement.

app.post(
  '/api/cart/quote',
  async (req: Request, res: Response) => {
    if (!enforcePublicRateLimit(req, res, 'cart-quote', 120, 60 * 1000)) return;

    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    const items = rawItems
      .map((item: any) => ({
        variant_id: String(item?.variant_id || ''),
        quantity: Math.max(0, Math.floor(Number(item?.quantity) || 0)),
      }))
      .filter((item: any) => item.variant_id && item.quantity > 0)
      .slice(0, 50);

    if (items.length === 0) {
      return res.status(400).json({ ok: false, error: 'OZ_EMPTY_CART', lines: [], subtotal: 0 });
    }

    if (!supabaseClient) {
      return res.status(503).json({ ok: false, error: 'OZ_QUOTE_UNAVAILABLE' });
    }

    const governorate = typeof req.body?.governorate === 'string' ? req.body.governorate : null;

    try {
      const { data, error } = await supabaseClient.rpc('quote_guest_order', {
        p_items: items,
        p_governorate: governorate,
      });

      if (error) {
        console.error('[Quote] rpc failed:', error.message);
        return res.status(503).json({ ok: false, error: 'OZ_QUOTE_UNAVAILABLE' });
      }

      res.set('Cache-Control', 'no-store');
      return res.json(data);
    } catch (err: any) {
      console.error('[Quote] failed:', err?.message);
      return res.status(503).json({ ok: false, error: 'OZ_QUOTE_UNAVAILABLE' });
    }
  }
);

// 1b. Shipping Rates per Governorate

app.get(
  '/api/shipping-rates',
  async (req: Request, res: Response) => {
    const includeInactive =
      req.query.all === 'true';

    // Inactive shipping rates are admin-only.
    if (includeInactive) {
      const authHeader =
        req.headers.authorization;

      if (
        !authHeader?.startsWith(
          'Bearer '
        )
      ) {
        return res.status(401).json({
          error:
            'غير مصرح لك بالوصول إلى أسعار الشحن غير النشطة.',
        });
      }

      const accessToken =
        authHeader
          .slice(7)
          .trim();

      if (
        !accessToken ||
        !supabaseClient
      ) {
        return res.status(401).json({
          error:
            'جلسة الأدمن غير صالحة.',
        });
      }

      try {
        const {
          data: {
            user,
          },
          error: authError,
        } =
          await supabaseClient.auth.getUser(
            accessToken
          );

        if (
          authError ||
          !user?.email
        ) {
          return res.status(401).json({
            error:
              'جلسة الأدمن غير صالحة.',
          });
        }

        const {
          data: adminRecord,
          error: adminError,
        } =
          await supabaseClient
            .from('admin_users')
            .select('id, email')
            .eq(
              'user_id',
              user.id
            )
            .maybeSingle();

        if (adminError) {
          console.error(
            '[Shipping Rates Admin Auth] Supabase error:',
            adminError
          );

          return res.status(500).json({
            error:
              'تعذر التحقق من صلاحيات الأدمن.',
          });
        }

        if (!adminRecord) {
          return res.status(403).json({
            error:
              'غير مصرح لك بالوصول إلى أسعار الشحن غير النشطة.',
          });
        }
      } catch (authErr) {
        console.error(
          '[Shipping Rates Admin Auth] Unexpected error:',
          authErr
        );

        return res.status(500).json({
          error:
            'حدث خطأ أثناء التحقق من صلاحيات الأدمن.',
        });
      }
    }

    if (supabaseClient) {
      try {
        let query = supabaseClient
          .from('shipping_rates')
          .select('*')
          .order(
            'governorate',
            {
              ascending: true,
            }
          );

        if (!includeInactive) {
          query = query.eq(
            'is_active',
            true
          );
        }

        const {
          data,
          error,
        } = await query;

        if (error) {
          console.error(
            '[Shipping Rates] Supabase error:',
            error
          );

          return res.status(500).json({
            error:
              'تعذر جلب أسعار الشحن.',
          });
        }

        if (data) {
          return res.json(data);
        }
      } catch (err) {
        console.error(
          '[Shipping Rates] Query failed:',
          err
        );

        return res.status(500).json({
          error:
            'تعذر جلب أسعار الشحن.',
        });
      }
    }

    const rates = includeInactive
      ? db.shipping_rates
      : db.shipping_rates.filter(
          (r) => r.is_active
        );

    res.json(rates);
  }
);

// 1.1 Store Content CMS

app.get(
  '/api/content',
  async (_req: Request, res: Response) => {
    if (supabaseClient) {
      const { data, error } =
        await supabaseClient
          .from('store_content')
          .select('*')
          .limit(1)
          .maybeSingle();

      if (!error && data) {
        return res.json(data);
      }
    }

    res.json(db.store_content);
  }
);

app.put(
  '/api/admin/content',
  requireAdmin,
  async (req: Request, res: Response) => {
    const contentData = req.body;

    if (supabaseClient) {
      const { data, error } =
        await supabaseClient
          .from('store_content')
          .update({
            ...contentData,
            updated_at: new Date().toISOString(),
          })
          .neq(
            'id',
            '00000000-0000-0000-0000-000000000000'
          )
          .select()
          .single();

      if (!error && data) {
        db.store_content = data;
        saveToFile(
          'store_content.json',
          db.store_content
        );
        return res.json(data);
      }
    }

    db.store_content = {
      ...db.store_content,
      ...contentData,
      updated_at: new Date().toISOString(),
    };

    saveToFile(
      'store_content.json',
      db.store_content
    );

    res.json(db.store_content);
  }
);

// 1.2 Contact & Social Settings

app.get(
  '/api/contact-social',
  async (_req: Request, res: Response) => {
    if (supabaseClient) {
      const { data, error } =
        await supabaseClient
          .from('contact_social_settings')
          .select('*')
          .limit(1)
          .maybeSingle();

      if (!error && data) {
        return res.json(data);
      }
    }

    res.json(db.contact_social);
  }
);

app.put(
  '/api/admin/contact-social',
  requireAdmin,
  async (req: Request, res: Response) => {
    const socialData = req.body;

    if (supabaseClient) {
      const { data, error } =
        await supabaseClient
          .from('contact_social_settings')
          .update({
            ...socialData,
            updated_at: new Date().toISOString(),
          })
          .neq(
            'id',
            '00000000-0000-0000-0000-000000000000'
          )
          .select()
          .single();

      if (!error && data) {
        db.contact_social = data;
        saveToFile(
          'contact_social.json',
          db.contact_social
        );
        return res.json(data);
      }
    }

    db.contact_social = {
      ...db.contact_social,
      ...socialData,
      updated_at: new Date().toISOString(),
    };

    saveToFile(
      'contact_social.json',
      db.contact_social
    );

    res.json(db.contact_social);
  }
);

// ==============================================================================

// ==============================================================================
// Hero Slider
// ==============================================================================

app.get(
  '/api/hero-slides',
  async (_req: Request, res: Response) => {
    if (!supabaseClient) {
      return res.json([]);
    }

    const { data, error } = await supabaseClient
      .from('hero_slides')
      .select('*')
      .eq('is_active', true)
      .order('sort_order', { ascending: true });

    if (error) {
      return res.status(500).json({ error: error.message });
    }

    res.json(data || []);
  }
);

app.get(
  '/api/admin/hero-slides',
  requireAdmin,
  async (_req: Request, res: Response) => {
    if (!supabaseClient) {
      return res.json([]);
    }

    const { data, error } = await supabaseClient
      .from('hero_slides')
      .select('*')
      .order('sort_order', { ascending: true });

    if (error) {
      return res.status(500).json({ error: error.message });
    }

    res.json(data || []);
  }
);

app.post(
  '/api/admin/hero-slides',
  requireAdmin,
  async (req: Request, res: Response) => {
    if (!supabaseClient) {
      return res.status(503).json({
        error: 'Supabase is not configured',
      });
    }

    const { data, error } = await supabaseClient
      .from('hero_slides')
      .insert(req.body)
      .select()
      .single();

    if (error) {
      return res.status(500).json({ error: error.message });
    }

    res.json(data);
  }
);

app.put(
  '/api/admin/hero-slides/:id',
  requireAdmin,
  async (req: Request, res: Response) => {
    if (!supabaseClient) {
      return res.status(503).json({
        error: 'Supabase is not configured',
      });
    }

    const { data, error } = await supabaseClient
      .from('hero_slides')
      .update(req.body)
      .eq('id', req.params.id)
      .select()
      .single();

    if (error) {
      return res.status(500).json({ error: error.message });
    }

    res.json(data);
  }
);

app.delete(
  '/api/admin/hero-slides/:id',
  requireAdmin,
  async (req: Request, res: Response) => {
    if (!supabaseClient) {
      return res.status(503).json({
        error: 'Supabase is not configured',
      });
    }

    const { error } = await supabaseClient
      .from('hero_slides')
      .delete()
      .eq('id', req.params.id);

    if (error) {
      return res.status(500).json({ error: error.message });
    }

    res.json({ success: true });
  }
);

app.post(
  '/api/admin/hero-slides/reorder',
  requireAdmin,
  async (req: Request, res: Response) => {
    if (!supabaseClient) {
      return res.status(503).json({
        error: 'Supabase is not configured',
      });
    }

    const slides = Array.isArray(req.body)
      ? req.body
      : req.body.slides;

    if (!Array.isArray(slides)) {
      return res.status(400).json({
        error: 'Invalid slides data',
      });
    }

    for (const slide of slides) {
      const { error } = await supabaseClient
        .from('hero_slides')
        .update({
          sort_order: slide.sort_order,
        })
        .eq('id', slide.id);

      if (error) {
        return res.status(500).json({
          error: error.message,
        });
      }
    }

    res.json({ success: true });
  }
);

// Keep crawler access and sitemap URLs aligned with the configured canonical domain.
app.get('/robots.txt', (_req: Request, res: Response) => {
  // Keep private/customer-specific storefront routes unavailable to every crawler.
  // Search and training crawlers are explicitly allowed on public content.
  const protectedPaths = [
    'Disallow: /admin',
    'Disallow: /account',
    'Disallow: /cart',
    'Disallow: /checkout',
    'Disallow: /order-success/',
    'Disallow: /track',
  ];

  const crawlerGroups = [
    '*',
    'OAI-SearchBot',
    'GPTBot',
    'ChatGPT-User',
    'OAI-AdsBot',
    'ClaudeBot',
    'Claude-SearchBot',
    'Claude-User',
    'Google-Extended',
  ];

  const body = crawlerGroups.flatMap((agent) => [
    'User-agent: ' + agent,
    'Allow: /',
    ...protectedPaths,
    '',
  ]);

  body.push('Sitemap: ' + SITE_URL + '/sitemap.xml', '');
  return res.status(200).type('text/plain; charset=utf-8').send(body.join('\n'));
});

// Server-render SEO metadata AND crawlable page content for public storefront routes.
// The React client uses createRoot, so it replaces this lightweight HTML fallback on hydration.
app.get(['/', '/products', '/about', '/contact'], async (req: Request, res: Response) => {
  const routePath = req.path.length > 1 && req.path.endsWith('/')
    ? req.path.slice(0, -1)
    : req.path;
  const pages: Record<string, { title: string; description: string }> = {
    '/': {
      title: 'Outfit Zone | ملابس رجالي وستريت وير في مصر - Wear In The Zone',
      description: PAGE_DESCRIPTIONS_AR['/'],
    },
    '/products': {
      title: 'ملابس رجالي وستريت وير | تشكيلة Outfit Zone',
      description: PAGE_DESCRIPTIONS_AR['/products'],
    },
    '/about': {
      title: 'قصتنا وعن البراند | Outfit Zone',
      description: PAGE_DESCRIPTIONS_AR['/about'],
    },
    '/contact': {
      title: 'تواصل معنا | Outfit Zone',
      description: PAGE_DESCRIPTIONS_AR['/contact'],
    },
  };
  const page = pages[routePath];
  if (!page) return res.status(404).end();

  const siteUrl = SITE_URL;
  const canonical = siteUrl + (routePath === '/' ? '/' : routePath);
  const escapeHtml = (value: unknown) => String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

  try {
    // The crawlable fallback carries two things: full cards for the first page of
    // the catalogue, and a plain link for every product so nothing drops out of
    // the internal link graph as the catalogue grows.
    const SSR_CARD_LIMIT = 24;
    let products: any[] = [];
    let catalogue: Array<{ name: string; slug: string }> = [];

    if (routePath === '/' || routePath === '/products') {
      if (supabaseClient) {
        // Lightweight list of every public product: name + slug only.
        const cataloguePageSize = 500;
        try {
          for (let from = 0; ; from += cataloguePageSize) {
            const { data, error } = await supabaseClient
              .from('products')
              .select('name, slug')
              .eq('is_active', true)
              .not('slug', 'is', null)
              .order('slug', { ascending: true })
              .range(from, from + cataloguePageSize - 1);
            if (error) throw error;
            const rows = data || [];
            catalogue.push(...rows.map((row: any) => ({
              name: String(row.name || 'Outfit Zone'),
              slug: String(row.slug),
            })));
            if (rows.length < cataloguePageSize) break;
          }
        } catch (error: any) {
          console.error('[SEO storefront HTML] Catalogue query failed:', error?.message || error);
          // Keep the public collection URL crawlable during a temporary catalog outage.
          // The client app can retry loading products; do not return a transient 503 to crawlers.
          catalogue = [];
        }

        if (routePath === '/products') {
          const { data, error } = await supabaseClient
            .from('products')
            .select('id, name, slug, description, price, images:product_images(image_url, sort_order, is_primary)')
            .eq('is_active', true)
            .not('slug', 'is', null)
            .order('sort_order', { ascending: true, nullsFirst: false })
            .order('created_at', { ascending: false })
            .limit(SSR_CARD_LIMIT);
          if (error) {
            console.error('[SEO storefront HTML] Product query failed:', error.message);
            products = [];
          } else {
            products = data || [];
          }
        }
      } else {
        const activeProducts = db.products.filter(
          (product: any) => product.is_active !== false && product.slug
        );

        catalogue = activeProducts.map((product: any) => ({
          name: String(product.name || 'Outfit Zone'),
          slug: String(product.slug),
        }));

        products = routePath === '/products'
          ? activeProducts.slice(0, SSR_CARD_LIMIT).map((product: any) => ({
              ...product,
              images: db.product_images.filter((image: any) => image.product_id === product.id),
            }))
          : [];
      }
    }

    const productCards = products.map((product: any) => {
      const images = Array.isArray(product.images) ? [...product.images].sort((a: any, b: any) => {
        if (a.is_primary !== b.is_primary) return a.is_primary ? -1 : 1;
        return (a.sort_order ?? 0) - (b.sort_order ?? 0);
      }) : [];
      const rawImage = images.find((item: any) =>
        typeof item.image_url === 'string' && item.image_url.trim() &&
        !item.image_url.trim().toLowerCase().startsWith('data:')
      )?.image_url;
      const filename = rawImage ? rawImage.split(/[?#]/)[0].split('/').pop() || '' : '';
      const optimizedFiles: Record<string, number[]> = {
        'product_boxfit_tee_black_1790342911897.jpg': [360, 480, 600],
        'product_oversized_tee_offwhite_1790342923739.jpg': [360, 480, 600],
        'product_interlock_polo_charcoal_1790342934447.jpg': [360, 480, 600],
        'product_streetwear_shirt_olive_1790342946975.jpg': [360, 480, 600],
      };
      const widths = optimizedFiles[filename];
      const baseName = filename.replace(/\.jpg$/i, '');
      // Uploaded product photos are stored as -1200 and -640 variants. The card
      // slot is ~320 CSS px, so serve the -640 file by default and let srcset
      // pick the large one only on wide, high-DPR screens.
      const isUploaded1200 = !!rawImage && /-1200\.webp(\?|$)/.test(rawImage);
      const uploaded640 = isUploaded1200
        ? rawImage.replace(/-1200(\.webp)/, '-640$1')
        : '';
      const image = rawImage
        ? widths
          ? siteUrl + '/optimized/' + baseName + '-480.webp'
          : isUploaded1200
            ? (new URL(uploaded640, siteUrl)).toString()
            : (/^https?:\/\//i.test(rawImage) ? rawImage : new URL(rawImage, siteUrl).toString())
        : '';
      const srcSet = widths
        ? widths.map((width) => siteUrl + '/optimized/' + baseName + '-' + width + '.webp ' + width + 'w').join(', ')
        : isUploaded1200
          ? (new URL(uploaded640, siteUrl)).toString() + ' 640w, ' + (new URL(rawImage, siteUrl)).toString() + ' 1200w'
          : '';
      const name = String(product.name || 'Outfit Zone');
      const href = '/products/' + encodeURIComponent(String(product.slug));
      const price = product.price === null || product.price === undefined || product.price === ''
    ? NaN
    : Number(product.price);
      return '<article class="oz-seo-product">' +
        (image && routePath !== '/' ? '<a href="' + escapeHtml(href) + '"><img src="' + escapeHtml(image) +
          '"' + (srcSet ? ' srcset="' + escapeHtml(srcSet) + '" sizes="(max-width: 639px) 50vw, (max-width: 1023px) 33vw, 25vw"' : '') +
          ' alt="' + escapeHtml(name) + '" loading="lazy" decoding="async" width="320" height="429"></a>' : '') +
        '<h2><a href="' + escapeHtml(href) + '">' + escapeHtml(name) + '</a></h2>' +
        (Number.isFinite(price) ? '<p>' + escapeHtml(price.toLocaleString('en-EG')) + ' جنيه مصري</p>' : '') +
        '</article>';
    }).join('');

    const catalogueLinks = catalogue.map((item) =>
      '<li><a href="/products/' + escapeHtml(encodeURIComponent(item.slug)) + '">' +
      escapeHtml(item.name) + '</a></li>'
    ).join('');

    let fallbackContent = '';
    if (routePath === '/' || routePath === '/products') {
      const heading = routePath === '/' ? 'ملابس رجالي وستريت وير من Outfit Zone' : 'تشكيلة ملابس رجالي من Outfit Zone';
      fallbackContent = '<main class="oz-seo-fallback" dir="rtl" lang="ar">' +
        '<h1>' + heading + '</h1>' +
        '<p>' + escapeHtml(page.description) + '</p>' +
        (routePath === '/products'
          ? (productCards
            ? '<section aria-label="المنتجات المتاحة">' + productCards + '</section>'
            : '<p>لا توجد منتجات متاحة حاليًا.</p>')
          : '<p><a href="/products">تصفح جميع المنتجات المتاحة</a></p>') +
        (catalogueLinks
          ? '<section aria-label="كل الموديلات"><ul>' + catalogueLinks + '</ul></section>'
          : '') +
        '</main>';
    } else {
      fallbackContent = '<main class="oz-seo-fallback" dir="rtl" lang="ar">' +
        '<h1>' + escapeHtml(page.title) + '</h1>' +
        '<p>' + escapeHtml(page.description) + '</p>' +
        '<p><a href="/products">تصفح المنتجات</a></p></main>';
    }

    let html = readBuiltIndexHtml('SEO static metadata') ??
      buildSeoHtmlShell(page.title, page.description, canonical);
    const setMeta = (attribute: string, key: string, value: string) => {
      const prefix = '<meta ' + attribute + '="' + key + '"';
      const tag = '<meta ' + attribute + '="' + key + '" content="' + escapeHtml(value) + '" />';
      const start = html.indexOf(prefix);
      if (start >= 0) {
        const end = html.indexOf('>', start);
        if (end >= 0) html = html.slice(0, start) + tag + html.slice(end + 1);
      } else {
        html = html.replace('</head>', '    ' + tag + '\n  </head>');
      }
    };

    html = html.replace(/<title>[\s\S]*?<\/title>/i, '<title>' + escapeHtml(page.title) + '</title>');
    setMeta('name', 'description', page.description);
    setMeta('property', 'og:title', page.title);
    setMeta('property', 'og:description', page.description);
    setMeta('property', 'og:url', canonical);
    setMeta('property', 'og:image', SITE_URL + '/og-image.png');
    setMeta('property', 'og:image:width', '1200');
    setMeta('property', 'og:image:height', '630');
    setMeta('name', 'twitter:title', page.title);
    setMeta('name', 'twitter:description', page.description);
    setMeta('name', 'twitter:image', SITE_URL + '/og-image.png');
    html = html.replaceAll('https://outfitzone-eg.vercel.app', SITE_URL);

    const canonicalTag = '<link rel="canonical" href="' + escapeHtml(canonical) + '" />';
    const canonicalPattern = /<link\s+rel="canonical"[^>]*>/i;
    if (canonicalPattern.test(html)) html = html.replace(canonicalPattern, canonicalTag);
    else html = html.replace('</head>', '    ' + canonicalTag + '\n  </head>');

    if (routePath === '/products') {
      const collectionSchema = {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: page.title,
        description: page.description,
        url: canonical,
        mainEntity: {
          '@type': 'ItemList',
          itemListElement: catalogue.map((product, index: number) => ({
            '@type': 'ListItem',
            position: index + 1,
            url: siteUrl + '/products/' + encodeURIComponent(product.slug),
            name: product.name,
          })),
        },
      };
      html = html.replace('</head>', '<script type="application/ld+json">' +
        JSON.stringify(collectionSchema).replace(/</g, '\\u003c') +
        '</script>\n</head>');
    }

    html = html.replace('<div id="root"></div>',
      '<div id="root">' + fallbackContent + '</div>');
    res.removeHeader('X-Robots-Tag');
    res.set('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=1800');
    return res.status(200).type('html').send(html);
  } catch (error) {
    console.error('[SEO static metadata] Unexpected rendering error; serving embedded HTML shell:', error);
    const page = pages[routePath];
    const canonical = SITE_URL + (routePath === '/' ? '/' : routePath);
    const shell = buildSeoHtmlShell(page.title, page.description, canonical);
    const safePageTitle = String(page.title).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const safePageDescription = String(page.description).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const fallback = '<main class="oz-seo-fallback" dir="rtl" lang="ar"><h1>' +
      safePageTitle + '</h1><p>' + safePageDescription +
      '</p><a href="/products">تصفح المنتجات</a></main>';
    return res.status(200).type('html').send(shell.replace('<div id="root"></div>', '<div id="root">' + fallback + '</div>'));
  }
});

// Policy pages are real, footer-linked content. Without this they fall through to
// the SPA shell, which carries the home page's title and a canonical pointing at
// the home page, so a crawler sees three copies of the home page instead of the
// returns, shipping and size-exchange pages.
app.get(['/policies/returns', '/policies/shipping', '/policies/exchange'], (req: Request, res: Response) => {
  const routePath = req.path.length > 1 && req.path.endsWith('/')
    ? req.path.slice(0, -1)
    : req.path;
  const key = routePath.split('/').pop() as (typeof POLICY_KEYS)[number];
  const copy = POLICY_PAGES[key];
  if (!copy) return sendNotFoundPage(res);

  const canonicalPath = policyPath(key);
  const body =
    '<main class="oz-seo-page" dir="rtl" lang="ar">' +
    seoBreadcrumb([{ name: 'الرئيسية', path: '/' }, { name: copy.title }]) +
    '<h1>' + seoEscape(copy.title) + '</h1>' +
    '<p>' + seoEscape(copy.intro) + '</p>' +
    copy.sections
      .map((section) =>
        '<section><h2>' + seoEscape(section.heading) + '</h2><p>' + seoEscape(section.body) + '</p></section>'
      )
      .join('') +
    '<p class="oz-seo-links">' +
    POLICY_KEYS
      .filter((policyKey) => policyKey !== key)
      .map((policyKey) => '<a href="' + policyPath(policyKey) + '">' + seoEscape(POLICY_PAGES[policyKey].title) + '</a>')
      .join('') +
    '<a href="/contact">تواصل معنا</a>' +
    '</p>' +
    seoSiteNav() +
    '</main>';

  return renderSeoPage(res, {
    title: copy.title + ' | Outfit Zone',
    description: copy.description,
    canonicalPath,
    bodyHtml: body,
    jsonLd: {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebPage',
          name: copy.title,
          description: copy.description,
          url: SITE_URL + canonicalPath,
          inLanguage: 'ar',
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'الرئيسية', item: SITE_URL + '/' },
            { '@type': 'ListItem', position: 2, name: copy.title, item: SITE_URL + canonicalPath },
          ],
        },
      ],
    },
  });
});

// Customer account pages carry no content a search engine should index, and the
// shell would otherwise serve them the home page's title with a self-canonical.
app.get(
  ['/account', '/account/login', '/account/register', '/account/forgot', '/account/reset'],
  (_req: Request, res: Response) => {
    let html: string;
    try {
      html = fs.readFileSync(path.join(__dirname, 'dist', 'index.html'), 'utf8');
    } catch (error) {
      html = buildSeoHtmlShell('حسابي | Outfit Zone', 'صفحة حسابك في Outfit Zone.', SITE_URL + '/account');
    }

    html = html.replaceAll('https://outfitzone-eg.vercel.app', SITE_URL);
    html = html.replace(/<title>[\s\S]*?<\/title>/i, '<title>حسابي | Outfit Zone</title>');
    html = html.replace(/<link\s+rel="canonical"[^>]*>/i, '');
    html = html.replace('</head>', '    <meta name="robots" content="noindex, nofollow" />\n  </head>');

    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.set('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=1800');
    return res.status(200).type('html').send(html);
  }
);


// ============================================================================
// Category, guide and calculator landing pages
//
// These are the pages that can rank for what people actually type (كوتشي رجالي،
// مقاس الكوتاكي، الدفع عند الاستلام). Each one is server-rendered with the same
// Arabic copy the React page shows, so the crawler and the visitor see one page.
// ============================================================================
const seoEscape = (value: unknown): string =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const SEO_CONTENT_STYLE = '<style>' +
  '.oz-seo-page{max-width:1100px;margin:0 auto;padding:24px 16px 64px;line-height:1.85}' +
  '.oz-seo-page h1{font-size:26px;margin:0 0 12px;font-weight:800}' +
  '.oz-seo-page h2{font-size:19px;margin:26px 0 8px;font-weight:700}' +
  '.oz-seo-page h3{font-size:15px;margin:8px 0 4px;font-weight:600}' +
  '.oz-seo-page p{margin:0 0 12px}' +
  '.oz-seo-page ul{padding-inline-start:22px;margin:0 0 12px}' +
  '.oz-seo-breadcrumb{font-size:13px;opacity:.72;margin:0 0 16px;padding:0;list-style:none}' +
  '.oz-seo-breadcrumb li{display:inline}' +
  '.oz-seo-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:14px;margin:18px 0}' +
  '.oz-seo-product{border:1px solid rgba(128,128,128,.35);border-radius:12px;padding:10px}' +
  '.oz-seo-product img{width:100%;height:auto;border-radius:8px;display:block}' +
  '.oz-seo-product p{margin:0;font-size:14px;opacity:.85}' +
  '.oz-seo-product h2{font-size:15px;margin:8px 0 4px;font-weight:600}' +
  '.oz-seo-faq details{border:1px solid rgba(128,128,128,.35);border-radius:10px;padding:10px 12px;margin:0 0 8px}' +
  '.oz-seo-faq summary{cursor:pointer;font-weight:600}' +
  '.oz-seo-links{display:flex;flex-wrap:wrap;gap:8px 18px;margin-top:26px;font-size:14px}' +
  '.oz-seo-nav{border-top:1px solid rgba(128,128,128,.35);margin-top:40px;padding-top:18px;font-size:14px}' +
  '.oz-seo-nav ul{padding-inline-start:18px}' +
  '</style>';

function seoBreadcrumb(trail: Array<{ name: string; path?: string }>): string {
  const items = trail
    .map((crumb) =>
      crumb.path
        ? '<li><a href="' + seoEscape(crumb.path) + '">' + seoEscape(crumb.name) + '</a></li>'
        : '<li aria-current="page">' + seoEscape(crumb.name) + '</li>'
    )
    .join('<li aria-hidden="true">‹</li>');
  return '<ol class="oz-seo-breadcrumb">' + items + '</ol>';
}

function seoFaqHtml(faq: Array<{ q: string; a: string }>): string {
  return '<section class="oz-seo-faq"><h2>أسئلة شائعة</h2>' +
    faq.map((item) =>
      '<details><summary>' + seoEscape(item.q) + '</summary><p>' + seoEscape(item.a) + '</p></details>'
    ).join('') +
    '</section>';
}

function seoSiteNav(): string {
  const categories = Object.values(SEO_CATEGORIES)
    .map((category) => '<li><a href="/category/' + category.slug + '">' + seoEscape(category.nav) + '</a></li>')
    .join('');
  const guides = Object.values(SEO_GUIDES)
    .map((guide) => '<li><a href="/guides/' + guide.slug + '">' + seoEscape(guide.h1) + '</a></li>')
    .join('');
  return '<nav class="oz-seo-nav" aria-label="أقسام الموقع وأدلة الشراء">' +
    '<h2>الأقسام</h2><ul>' + categories + '</ul>' +
    '<h2>أدلة الشراء</h2><ul>' + guides +
    '<li><a href="/size-calculator">حاسبة المقاسات</a></li></ul>' +
    '<p><a href="/products">تصفح كل المنتجات</a></p></nav>';
}

function renderSeoPage(
  res: Response,
  options: {
    title: string;
    description: string;
    canonicalPath: string;
    bodyHtml: string;
    jsonLd?: Record<string, any>;
  }
): Response {
  const canonical = SITE_URL + options.canonicalPath;
  let html = readBuiltIndexHtml('SEO landing') ??
    buildSeoHtmlShell(options.title, options.description, canonical);
  html = html.replaceAll('https://outfitzone-eg.vercel.app', SITE_URL);

  const titleStart = html.indexOf('<title>');
  const titleEnd = html.indexOf('</title>');
  if (titleStart >= 0 && titleEnd > titleStart) {
    html = html.slice(0, titleStart) + '<title>' + seoEscape(options.title) + '</title>' + html.slice(titleEnd + 8);
  }

  const setMeta = (attribute: string, key: string, value: string) => {
    const prefix = '<meta ' + attribute + '="' + key + '"';
    const tag = '<meta ' + attribute + '="' + key + '" content="' + seoEscape(value) + '" />';
    const start = html.indexOf(prefix);
    if (start >= 0) {
      const end = html.indexOf('>', start);
      if (end >= 0) html = html.slice(0, start) + tag + html.slice(end + 1);
    } else {
      html = html.replace('</head>', '    ' + tag + '\n  </head>');
    }
  };
  setMeta('name', 'description', options.description);
  setMeta('property', 'og:title', options.title);
  setMeta('property', 'og:description', options.description);
  setMeta('property', 'og:type', 'website');
  setMeta('property', 'og:url', canonical);
  setMeta('name', 'twitter:title', options.title);
  setMeta('name', 'twitter:description', options.description);
  setMeta('property', 'og:image', SITE_URL + '/og-image.png');
  setMeta('property', 'og:image:width', '1200');
  setMeta('property', 'og:image:height', '630');
  setMeta('name', 'twitter:image', SITE_URL + '/og-image.png');

  const canonicalTag = '<link rel="canonical" href="' + seoEscape(canonical) + '" />';
  const canonicalStart = html.indexOf('<link rel="canonical"');
  if (canonicalStart >= 0) {
    const canonicalEnd = html.indexOf('>', canonicalStart);
    if (canonicalEnd >= 0) html = html.slice(0, canonicalStart) + canonicalTag + html.slice(canonicalEnd + 1);
  } else {
    html = html.replace('</head>', '    ' + canonicalTag + '\n  </head>');
  }

  const head = SEO_CONTENT_STYLE +
    (options.jsonLd
      ? '<script type="application/ld+json">' + JSON.stringify(options.jsonLd).replace(/</g, '\\u003c') + '</script>'
      : '');
  html = html.replace('</head>', head + '\n</head>');
  html = html.replace('<div id="root"></div>', '<div id="root">' + options.bodyHtml + '</div>');

  res.removeHeader('X-Robots-Tag');
  res.set('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=1800');
  return res.status(200).type('html').send(html);
}

function seoProductCards(products: any[], liveSale?: LiveSale | null): string {
  return products
    .map((product) => {
      const images = Array.isArray(product.images) ? product.images : [];
      const sorted = [...images].sort((a: any, b: any) => {
        if (a.is_primary !== b.is_primary) return a.is_primary ? -1 : 1;
        return (a.sort_order ?? 0) - (b.sort_order ?? 0);
      });
      const rawImage = sorted.find((item: any) =>
        typeof item.image_url === 'string' && item.image_url.trim() &&
        !item.image_url.trim().toLowerCase().startsWith('data:')
      )?.image_url;
      const image = rawImage
        ? (/^https?:\/\//i.test(rawImage) ? rawImage : new URL(rawImage, SITE_URL).toString())
        : '';
      const href = '/products/' + encodeURIComponent(String(product.slug));
      const shelfPrice = Number(product.price);
      const salePrice = liveSale && liveSale.prices[String(product.id)] !== undefined
        ? Number(liveSale.prices[String(product.id)])
        : null;
      const onSale = salePrice !== null && Number.isFinite(salePrice) && salePrice < shelfPrice;
      const price = onSale ? salePrice : shelfPrice;
      return '<article class="oz-seo-product">' +
        (image ? '<a href="' + seoEscape(href) + '"><img src="' + seoEscape(image) +
          '" alt="' + seoEscape(product.name) + '" loading="lazy" decoding="async" width="320" height="429"></a>' : '') +
        '<h2><a href="' + seoEscape(href) + '">' + seoEscape(product.name) + '</a></h2>' +
        (Number.isFinite(price) ? '<p>' + seoEscape(price.toLocaleString('en-EG')) + ' جنيه مصري' +
          (onSale ? ' <s>' + seoEscape(shelfPrice.toLocaleString('en-EG')) + ' جنيه</s>' : '') + '</p>' : '') +
        '</article>';
    })
    .join('');
}

app.get('/category/:slug', async (req: Request, res: Response) => {
  const copy = getSeoCategory(String(req.params.slug || ''));
  if (!copy) return sendNotFoundPage(res);

  const canonicalPath = '/category/' + copy.slug;
  let products: any[] = [];

  try {
    if (supabaseClient) {
      const { data: categoryRow } = await supabaseClient
        .from('categories')
        .select('id, slug, is_active')
        .eq('slug', copy.slug)
        .maybeSingle();

      if (categoryRow && categoryRow.is_active !== false) {
        const { data, error } = await supabaseClient
          .from('products')
          .select('id, name, slug, price, images:product_images(image_url, sort_order, is_primary)')
          .eq('is_active', true)
          .eq('category_id', categoryRow.id)
          .not('slug', 'is', null)
          .order('sort_order', { ascending: true, nullsFirst: false })
          .order('created_at', { ascending: false })
          .limit(24);
        if (!error) products = data || [];
      }
    } else {
      const categoryRow = (db.categories || []).find(
        (category: any) => String(category.slug || '').trim().toLowerCase() === copy.slug
      );
      if (categoryRow) {
        products = (db.products || [])
          .filter((product: any) =>
            product.is_active !== false && product.slug && product.category_id === categoryRow.id
          )
          .slice(0, 24)
          .map((product: any) => ({
            ...product,
            images: (db.product_images || []).filter((image: any) => image.product_id === product.id),
          }));
      }
    }
  } catch (error: any) {
    console.error('[SEO category] product query failed for ' + copy.slug + ':', error?.message || error);
    products = [];
  }

  const categorySale = await getLiveSale();

  const body =
    '<main class="oz-seo-page" dir="rtl" lang="ar">' +
    seoBreadcrumb([
      { name: 'الرئيسية', path: '/' },
      { name: 'كل المنتجات', path: '/products' },
      { name: copy.nav },
    ]) +
    '<h1>' + seoEscape(copy.h1) + '</h1>' +
    copy.intro.map((paragraph) => '<p>' + seoEscape(paragraph) + '</p>').join('') +
    '<section aria-label="المنتجات في القسم">' +
    (products.length
      ? '<div class="oz-seo-grid">' + seoProductCards(products, categorySale) + '</div>'
      : '<p>مفيش موديلات متاحة في القسم ده دلوقتي. <a href="/products">شوف كل المنتجات</a>.</p>') +
    '</section>' +
    copy.sections
      .map((section) =>
        '<section><h2>' + seoEscape(section.h2) + '</h2>' +
        section.paragraphs.map((paragraph) => '<p>' + seoEscape(paragraph) + '</p>').join('') +
        (section.list
          ? '<ul>' + section.list.map((item) => '<li>' + seoEscape(item) + '</li>').join('') + '</ul>'
          : '') +
        '</section>'
      )
      .join('') +
    seoFaqHtml(copy.faq) +
    '<p class="oz-seo-links"><a href="/products">تصفح كل المنتجات</a>' +
    (copy.guides || [])
      .map((slug) => {
        const guide = getSeoGuide(slug);
        return guide ? '<a href="/guides/' + guide.slug + '">' + seoEscape(guide.h1) + '</a>' : '';
      })
      .join('') +
    '</p>' +
    seoSiteNav() +
    '</main>';

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        name: copy.title,
        description: copy.description,
        url: SITE_URL + canonicalPath,
        inLanguage: 'ar',
        isPartOf: { '@type': 'WebSite', name: 'Outfit Zone', url: SITE_URL + '/' },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'الرئيسية', item: SITE_URL + '/' },
          { '@type': 'ListItem', position: 2, name: 'كل المنتجات', item: SITE_URL + '/products' },
          { '@type': 'ListItem', position: 3, name: copy.nav, item: SITE_URL + canonicalPath },
        ],
      },
      {
        '@type': 'ItemList',
        itemListElement: products.map((product, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          url: SITE_URL + '/products/' + encodeURIComponent(String(product.slug)),
          name: String(product.name || ''),
        })),
      },
      {
        '@type': 'FAQPage',
        mainEntity: copy.faq.map((item) => ({
          '@type': 'Question',
          name: item.q,
          acceptedAnswer: { '@type': 'Answer', text: item.a },
        })),
      },
    ],
  };

  return renderSeoPage(res, {
    title: copy.title,
    description: copy.description,
    canonicalPath,
    bodyHtml: body,
    jsonLd,
  });
});

app.get('/guides', (_req: Request, res: Response) => {
  const body =
    '<main class="oz-seo-page" dir="rtl" lang="ar">' +
    seoBreadcrumb([{ name: 'الرئيسية', path: '/' }, { name: 'أدلة الشراء' }]) +
    '<h1>أدلة الشراء</h1>' +
    '<p>أدلة قصيرة عن المقاسات والخامات والدفع عند الاستلام، مكتوبة عشان تختار صح من أول مرة.</p>' +
    '<ul>' +
    Object.values(SEO_GUIDES)
      .map((guide) =>
        '<li><a href="/guides/' + guide.slug + '">' + seoEscape(guide.h1) + '</a> — ' + seoEscape(guide.description) + '</li>'
      )
      .join('') +
    '<li><a href="/size-calculator">حاسبة المقاسات</a> — تقدير مبدئي للمقاس من الطول والوزن وطول القدم.</li>' +
    '</ul>' +
    seoSiteNav() +
    '</main>';

  return renderSeoPage(res, {
    title: 'أدلة الشراء | Outfit Zone',
    description: 'أدلة شراء عن المقاسات والخامات والدفع عند الاستلام من Outfit Zone.',
    canonicalPath: '/guides',
    bodyHtml: body,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: 'أدلة الشراء',
      url: SITE_URL + '/guides',
      inLanguage: 'ar',
    },
  });
});

app.get('/guides/:slug', (req: Request, res: Response) => {
  const guide = getSeoGuide(String(req.params.slug || ''));
  if (!guide) return sendNotFoundPage(res);

  const canonicalPath = '/guides/' + guide.slug;
  const body =
    '<article class="oz-seo-page" dir="rtl" lang="ar">' +
    seoBreadcrumb([
      { name: 'الرئيسية', path: '/' },
      { name: 'أدلة الشراء', path: '/guides' },
      { name: guide.h1 },
    ]) +
    '<h1>' + seoEscape(guide.h1) + '</h1>' +
    '<p style="font-size:13px;opacity:.65">آخر تحديث: ' + seoEscape(guide.updated) + '</p>' +
    guide.intro.map((paragraph) => '<p>' + seoEscape(paragraph) + '</p>').join('') +
    guide.sections
      .map((section) =>
        '<section><h2>' + seoEscape(section.h2) + '</h2>' +
        section.paragraphs.map((paragraph) => '<p>' + seoEscape(paragraph) + '</p>').join('') +
        (section.list
          ? '<ul>' + section.list.map((item) => '<li>' + seoEscape(item) + '</li>').join('') + '</ul>'
          : '') +
        '</section>'
      )
      .join('') +
    seoFaqHtml(guide.faq) +
    '<p class="oz-seo-links"><a href="/products">تصفح كل المنتجات</a><a href="/guides">كل الأدلة</a></p>' +
    seoSiteNav() +
    '</article>';

  return renderSeoPage(res, {
    title: guide.title,
    description: guide.description,
    canonicalPath,
    bodyHtml: body,
    jsonLd: {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'Article',
          headline: guide.h1,
          description: guide.description,
          image: SITE_URL + '/og-image.png',
          inLanguage: 'ar',
          datePublished: '2026-12-20',
          dateModified: '2026-12-20',
          mainEntityOfPage: { '@id': SITE_URL + canonicalPath },
          author: { '@type': 'Organization', name: 'Outfit Zone' },
          publisher: { '@type': 'Organization', name: 'Outfit Zone' },
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'الرئيسية', item: SITE_URL + '/' },
            { '@type': 'ListItem', position: 2, name: 'أدلة الشراء', item: SITE_URL + '/guides' },
            { '@type': 'ListItem', position: 3, name: guide.h1, item: SITE_URL + canonicalPath },
          ],
        },
        {
          '@type': 'FAQPage',
          mainEntity: guide.faq.map((item) => ({
            '@type': 'Question',
            name: item.q,
            acceptedAnswer: { '@type': 'Answer', text: item.a },
          })),
        },
      ],
    },
  });
});

app.get('/size-calculator', (_req: Request, res: Response) => {
  const copy = SIZE_CALCULATOR_COPY;
  const body =
    '<main class="oz-seo-page" dir="rtl" lang="ar">' +
    seoBreadcrumb([
      { name: 'الرئيسية', path: '/' },
      { name: 'أدلة الشراء', path: '/guides' },
      { name: 'حاسبة المقاسات' },
    ]) +
    '<h1>' + seoEscape(copy.h1) + '</h1>' +
    copy.intro.map((paragraph) => '<p>' + seoEscape(paragraph) + '</p>').join('') +
    '<p><strong>الحاسبة التفاعلية بتفتح مع الصفحة.</strong> اكتب الطول والوزن وطول القدم، والنتيجة بتظهر على طول.</p>' +
    copy.sections
      .map((section) =>
        '<section><h2>' + seoEscape(section.h2) + '</h2>' +
        section.paragraphs.map((paragraph) => '<p>' + seoEscape(paragraph) + '</p>').join('') +
        '</section>'
      )
      .join('') +
    seoFaqHtml(copy.faq) +
    '<p class="oz-seo-links"><a href="/guides/shoe-size-guide">إزاي تختار مقاس الكوتشي</a><a href="/products">تصفح كل المنتجات</a></p>' +
    seoSiteNav() +
    '</main>';

  return renderSeoPage(res, {
    title: copy.title,
    description: copy.description,
    canonicalPath: '/size-calculator',
    bodyHtml: body,
    jsonLd: {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebApplication',
          name: 'حاسبة المقاسات',
          applicationCategory: 'UtilityApplication',
          operatingSystem: 'Any',
          inLanguage: 'ar',
          url: SITE_URL + '/size-calculator',
          offers: { '@type': 'Offer', price: '0', priceCurrency: 'EGP' },
        },
        {
          '@type': 'FAQPage',
          mainEntity: copy.faq.map((item) => ({
            '@type': 'Question',
            name: item.q,
            acceptedAnswer: { '@type': 'Answer', text: item.a },
          })),
        },
      ],
    },
  });
});

// Dynamic XML sitemap: include every public, active product and keep it fresh for crawlers.
app.get('/sitemap.xml', async (_req: Request, res: Response) => {
  const siteUrl = SITE_URL;
  let productSlugs: Array<{ slug: string; updated_at?: string | null }> = [];

  if (supabaseClient) {
    // Supabase/PostgREST may cap a single response (commonly at 1,000 rows).
    const pageSize = 500;
    try {
      for (let from = 0; ; from += pageSize) {
        const { data, error } = await supabaseClient
          .from('products')
          .select('slug, updated_at')
          .eq('is_active', true)
          .not('slug', 'is', null)
          .order('slug', { ascending: true })
          .range(from, from + pageSize - 1);
        if (error) throw error;
        const page = (data || []).filter((p: any) => typeof p.slug === 'string' && p.slug.trim());
        productSlugs.push(...page);
        if (page.length < pageSize) break;
      }
    } catch (error) {
      console.error('[SEO sitemap] Supabase query failed; serving the stable public-page sitemap without product URLs:', error);
      productSlugs = [];
    }
  } else {
    productSlugs = db.products
      .filter((p: any) => p.is_active !== false && typeof p.slug === 'string' && p.slug.trim())
      .map((p: any) => ({ slug: p.slug, updated_at: p.updated_at || p.created_at || null }));
  }

  const xmlEscape = (value: string) => value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
  const validDate = (value?: string | null): string | undefined => {
    if (!value) return undefined;
    const timestamp = Date.parse(value);
    return Number.isNaN(timestamp) ? undefined : new Date(timestamp).toISOString().slice(0, 10);
  };

  // The home page and product listing change when the active catalog changes.
  const latestProductUpdate = productSlugs
    .map((product) => validDate(product.updated_at))
    .filter((value): value is string => Boolean(value))
    .sort()
    .at(-1);

  const urls: Array<{ loc: string; lastmod?: string }> = [
    { loc: siteUrl + '/', lastmod: latestProductUpdate },
    { loc: siteUrl + '/products', lastmod: latestProductUpdate },
    { loc: siteUrl + '/about' },
    { loc: siteUrl + '/contact' },
    { loc: siteUrl + '/guides' },
    { loc: siteUrl + '/size-calculator' },
    ...Object.keys(SEO_CATEGORIES).map((slug) => ({ loc: siteUrl + '/category/' + slug })),
    ...Object.keys(SEO_GUIDES).map((slug) => ({ loc: siteUrl + '/guides/' + slug })),
    ...POLICY_KEYS.map((key) => ({ loc: siteUrl + policyPath(key) })),
    ...productSlugs.map((product) => ({
      loc: siteUrl + '/products/' + encodeURIComponent(product.slug.trim()),
      lastmod: validDate(product.updated_at),
    })),
  ];

  const entries = urls.map(({ loc, lastmod }) =>
    '  <url><loc>' + xmlEscape(loc) + '</loc>' +
    (lastmod ? '<lastmod>' + lastmod + '</lastmod>' : '') +
    '</url>'
  );

  // Avoid serving a stale sitemap for a full day after products change.
  res.removeHeader('X-Robots-Tag');
  res.status(200)
    .set('Cache-Control', 'public, max-age=0, s-maxage=300, stale-while-revalidate=600')
    .type('application/xml')
    .send('<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
      entries.join('\n') + '\n</urlset>');
});

// Server-render product-specific SEO metadata for crawlers and social previews.
// Social previews: Facebook, WhatsApp and X do not render WebP, so a product's
// og:image is a JPEG sibling generated from the same photo, padded to the
// preview ratio instead of cropped. Nothing is stored; Vercel's CDN holds it.
const OG_IMAGE_WIDTH = 1200;
const OG_IMAGE_HEIGHT = 630;
const OG_IMAGE_BACKGROUND = { r: 12, g: 12, b: 14 };

function ogImageVersion(imageUrl: string): string {
  return crypto.createHash('sha1').update(imageUrl).digest('hex').slice(0, 10);
}

async function findProductImageUrl(slug: string): Promise<string> {
  if (supabaseClient) {
    const { data, error } = await supabaseClient
      .from('products')
      .select('images:product_images(image_url, sort_order, is_primary)')
      .eq('slug', slug)
      .eq('is_active', true)
      .maybeSingle();
    if (error) throw error;
    const rows = Array.isArray(data?.images) ? [...data.images] : [];
    rows.sort((a: any, b: any) => {
      if (a.is_primary !== b.is_primary) return a.is_primary ? -1 : 1;
      return (a.sort_order ?? 0) - (b.sort_order ?? 0);
    });
    const found = rows
      .map((row: any) => String(row.image_url || '').trim())
      .find((value: string) => value && !value.startsWith('data:'));
    if (found) return /^https?:\/\//i.test(found) ? found : new URL(found, SITE_URL).toString();
    return '';
  }
  const product = db.products.find((item: any) => item.slug === slug && item.is_active !== false);
  if (!product) return '';
  const image = (db.product_images || [])
    .filter((row: any) => row.product_id === product.id)
    .sort((a: any, b: any) => (a.sort_order ?? 0) - (b.sort_order ?? 0))[0];
  const value = String(image?.image_url || '').trim();
  if (!value) return '';
  return /^https?:\/\//i.test(value) ? value : new URL(value, SITE_URL).toString();
}

app.get('/og/product/:file', async (req: Request, res: Response) => {
  const slug = String(req.params.file || '').replace(/\.jpe?g$/i, '');
  try {
    const imageUrl = await findProductImageUrl(slug);
    if (!imageUrl) return res.redirect(302, '/og-image.png');
    const upstream = await fetch(imageUrl);
    if (!upstream.ok) throw new Error('Upstream image responded ' + upstream.status);
    const source = Buffer.from(await upstream.arrayBuffer());
    const jpeg = await sharp(source)
      .resize(OG_IMAGE_WIDTH, OG_IMAGE_HEIGHT, {
        fit: 'contain',
        background: { ...OG_IMAGE_BACKGROUND, alpha: 1 },
      })
      .flatten({ background: OG_IMAGE_BACKGROUND })
      .jpeg({ quality: 86, mozjpeg: true })
      .toBuffer();
    res.set('Content-Type', 'image/jpeg');
    res.set('Cache-Control', 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400');
    return res.status(200).send(jpeg);
  } catch (error: any) {
    console.error('[OG image] Falling back to the default card:', error?.message || error);
    res.set('Cache-Control', 'public, max-age=300');
    return res.redirect(302, '/og-image.png');
  }
});

app.get('/products/:slug', async (req: Request, res: Response) => {
  const slug = String(req.params.slug || '');
  const siteUrl = SITE_URL;
  let product: any = null;

  if (supabaseClient) {
    try {
      const { data, error } = await supabaseClient
        .from('products')
        .select('id, name, slug, description, price, is_active, images:product_images(image_url, sort_order, is_primary)')
        .eq('slug', slug)
        .eq('is_active', true)
        .maybeSingle();
      if (error) throw error;
      product = data;
    } catch (error) {
      console.error('[SEO product metadata] Supabase query failed; product details cannot be verified:', error);
      res.set('Retry-After', '300');
      res.set('Cache-Control', 'no-store');
      res.set('X-Robots-Tag', 'noindex, nofollow');
      return res.status(503).type('text/plain; charset=utf-8').send('Product details temporarily unavailable. Please retry.');
    }
  } else {
    const found = db.products.find((item: any) => item.slug === slug && item.is_active !== false);
    if (found) {
      product = {
        ...found,
        images: db.product_images
          .filter((item: any) => item.product_id === found.id)
          .sort((a: any, b: any) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
      };
    }
  }

  // A merged product answers for every slug that folded into it.
  if (!product && supabaseClient) {
    try {
      const { data: redirect } = await supabaseClient
        .from('product_redirects')
        .select('product_id')
        .eq('old_slug', slug)
        .maybeSingle();

      if (redirect?.product_id) {
        const { data: target } = await supabaseClient
          .from('products')
          .select('slug, is_active')
          .eq('id', redirect.product_id)
          .maybeSingle();

        if (target?.slug && target.is_active !== false) {
          res.set('Cache-Control', 'public, max-age=0, s-maxage=86400');
          return res.redirect(301, '/products/' + encodeURIComponent(String(target.slug)));
        }
      }
    } catch (redirectError) {
      console.error('[SEO product metadata] Redirect lookup failed:', redirectError);
    }
  }

  if (!product) return sendNotFoundPage(res);

  const escapeHtml = (value: unknown) => String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
  const name = String(product.name || 'Outfit Zone').trim();
  const description = String(product.description || '').trim() ||
    (name + ' من Outfit Zone. اكتشف تفاصيل المنتج واطلب أونلاين مع الدفع عند الاستلام داخل مصر.');
  const canonical = siteUrl + '/products/' + encodeURIComponent(String(product.slug || slug));
  // Two active products can share a display name; each still needs its own title.
  let nameIsShared = false;
  if (supabaseClient) {
    try {
      const { data: sameName } = await supabaseClient
        .from('products')
        .select('slug')
        .eq('name', name)
        .eq('is_active', true)
        .limit(2);
      nameIsShared = Array.isArray(sameName) && sameName.length > 1;
    } catch (sameNameError) {
      console.error('[SEO product metadata] Duplicate-name check failed:', sameNameError);
    }
  }
  let title = name + ' | Outfit Zone';
  const imageRows = Array.isArray(product.images) ? [...product.images].sort((a: any, b: any) => {
    if (a.is_primary !== b.is_primary) return a.is_primary ? -1 : 1;
    return (a.sort_order ?? 0) - (b.sort_order ?? 0);
  }) : [];
  const imageValue = imageRows.map((item: any) => item.image_url).find((value: any) =>
    typeof value === 'string' && value.trim() && !value.trim().startsWith('data:')
  );
  const image = imageValue ? (/^https?:\/\//i.test(imageValue) ? imageValue : new URL(imageValue, siteUrl).toString()) : '';
  // A running sale price is the price the customer actually pays, so the
  // structured data and the server-rendered block both carry it.
  const productSale = await getLiveSale();
  const shelfPrice = Number(product.price);
  const productSalePrice = productSale && productSale.prices[String(product.id)] !== undefined
    ? Number(productSale.prices[String(product.id)])
    : null;
  const onSale = productSalePrice !== null && Number.isFinite(productSalePrice) && productSalePrice < shelfPrice;
  const price = onSale ? productSalePrice : shelfPrice;
  let stockKnown = false;
  let totalStock = 0;
  let variantRows: any[] = [];

  if (supabaseClient) {
    try {
      const { data: variants, error: variantsError } = await supabaseClient
        .from('product_variants')
        .select('color, size, stock_quantity')
        .eq('product_id', product.id);
      if (variantsError) throw variantsError;
      if (Array.isArray(variants)) {
        stockKnown = true;
        variantRows = variants as any[];
        totalStock = variants.reduce((sum: number, variant: any) =>
          sum + Math.max(0, Number(variant.stock_quantity) || 0), 0);
      }
    } catch (variantsError) {
      console.error('[SEO product metadata] Could not read stock for structured data:', variantsError);
    }
  } else {
    const variants = db.product_variants.filter((item: any) => item.product_id === product.id);
    variantRows = variants as any[];
    stockKnown = true;
    totalStock = variants.reduce((sum: number, variant: any) =>
      sum + Math.max(0, Number(variant.stock_quantity) || 0), 0);
  }

  if (nameIsShared) {
    const sizeList = Array.from(new Set(
      variantRows
        .filter((variant: any) => !stockKnown || Number(variant.stock_quantity) > 0)
        .map((variant: any) => String(variant.size || '').trim())
        .filter((size: string) => Boolean(size) && !size.includes('بدون'))
    ));
    const allNumeric = sizeList.length > 0 && sizeList.every((size) => /^\d+(\.\d+)?$/.test(size));
    const sizeLabel = sizeList.length === 0
      ? ''
      : allNumeric
        ? 'مقاس ' + Math.min(...sizeList.map(Number)) + '–' + Math.max(...sizeList.map(Number))
        : 'مقاسات ' + sizeList.slice(0, 4).join('، ');
    if (sizeLabel) title = name + ' — ' + sizeLabel + ' | Outfit Zone';
    else if (Number.isFinite(price)) title = name + ' — ' + price.toLocaleString('en-EG') + ' جنيه | Outfit Zone';
  }

  const offer: Record<string, any> = {
    '@type': 'Offer',
    url: canonical,
    priceCurrency: 'EGP',
    itemCondition: 'https://schema.org/NewCondition'
  };
  if (stockKnown) {
    offer.availability = totalStock > 0
      ? 'https://schema.org/InStock'
      : 'https://schema.org/OutOfStock';
  }
  if (Number.isFinite(price) && price >= 0) offer.price = price;
  const productNode: Record<string, any> = {
    '@type': 'Product',
    name,
    description,
    url: canonical,
    brand: { '@type': 'Brand', name: 'Outfit Zone' },
    offers: offer,
  };
  if (image) productNode.image = [image];
  const jsonLd: Record<string, any> = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'الرئيسية', item: siteUrl + '/' },
          { '@type': 'ListItem', position: 2, name: 'كل المنتجات', item: siteUrl + '/products' },
          { '@type': 'ListItem', position: 3, name: name, item: canonical },
        ],
      },
      productNode,
    ],
  };

  try {
    let html = readBuiltIndexHtml('SEO product metadata') ??
      buildSeoHtmlShell(title, description, canonical);
    html = html.replaceAll('https://outfitzone-eg.vercel.app', SITE_URL);
    const replaceMeta = (attribute: string, key: string, value: string) => {
      const prefix = '<meta ' + attribute + '="' + key + '"';
      const start = html.indexOf(prefix);
      const tag = '<meta ' + attribute + '="' + key + '" content="' + escapeHtml(value) + '" />';
      if (start >= 0) {
        const end = html.indexOf('>', start);
        if (end >= 0) html = html.slice(0, start) + tag + html.slice(end + 1);
      } else {
        html = html.replace('</head>', '    ' + tag + '\n  </head>');
      }
    };
    const titleStart = html.indexOf('<title>');
    const titleEnd = html.indexOf('</title>');
    if (titleStart >= 0 && titleEnd > titleStart) {
      html = html.slice(0, titleStart) + '<title>' + escapeHtml(title) + '</title>' + html.slice(titleEnd + 8);
    }
    replaceMeta('name', 'description', description);
    replaceMeta('property', 'og:title', title);
    replaceMeta('property', 'og:description', description);
    replaceMeta('property', 'og:type', 'product');
    replaceMeta('property', 'og:url', canonical);
    // A WebP never renders in a Facebook, WhatsApp or X preview, so the card
    // points at the JPEG sibling of the same photo.
    const socialImage = image
      ? SITE_URL + '/og/product/' + encodeURIComponent(String(product.slug || slug)) +
        '.jpg?v=' + ogImageVersion(image)
      : SITE_URL + '/og-image.png';
    replaceMeta('property', 'og:image', socialImage);
    replaceMeta('name', 'twitter:title', title);
    replaceMeta('name', 'twitter:description', description);
    replaceMeta('name', 'twitter:image', socialImage);
    replaceMeta('property', 'og:image:width', '1200');
    replaceMeta('property', 'og:image:height', '630');
    const canonicalTag = '<link rel="canonical" href="' + escapeHtml(canonical) + '" />';
    const canonicalStart = html.indexOf('<link rel="canonical"');
    if (canonicalStart >= 0) {
      const canonicalEnd = html.indexOf('>', canonicalStart);
      if (canonicalEnd >= 0) html = html.slice(0, canonicalStart) + canonicalTag + html.slice(canonicalEnd + 1);
    } else {
      html = html.replace('</head>', '    ' + canonicalTag + '\n  </head>');
    }
    // The server-rendered product block carries its own inline styles, so the
    // app stylesheet does not need to block the first paint. Nothing else is on
    // screen before React mounts, and the sheet is loaded well before that.
    html = html.replace(/<link rel="stylesheet"([^>]*?)href="(\/assets\/[^"]+\.css)"([^>]*?)>/g,
      function (match: string, pre: string, href: string, post: string) {
        if (match.indexOf('media=') >= 0) return match;
        return '<link rel="stylesheet"' + pre + 'href="' + href + '"' + post +
          ' media="print" onload="this.media=\'all\'">';
      });

    // Same id the client uses, so hydration replaces this block instead of adding a second Product.
    html = html.replace('</head>', '    <script type="application/ld+json" id="oz-product-jsonld">' +
      JSON.stringify(jsonLd).replace(/</g, '\\u003c') + '</script>\n  </head>');

    const fmtPrice = (value: number) => Number(value).toLocaleString('en-US');

    const seenSizes = new Set<string>();
    const sizeChips = variantRows
      .filter((v: any) => Number(v.stock_quantity) > 0 && v.size)
      .map((v: any) => String(v.size).trim())
      .filter((size: string) => {
        if (!size || seenSizes.has(size)) return false;
        seenSizes.add(size);
        return true;
      })
      .slice(0, 14);

    const colourList = Array.from(
      new Set(
        variantRows
          .map((v: any) => String(v.color || '').trim())
          .filter(Boolean)
      )
    ).slice(0, 6);

    const galleryImages = imageRows
      .map((row: any) => row.image_url)
      .filter((value: any) =>
        typeof value === 'string' && value.trim() && !value.trim().startsWith('data:')
      )
      .slice(0, 4);

    const comparePrice = onSale ? shelfPrice : Number(product.compare_at_price);

    const chipStyle =
      'display:inline-flex;align-items:center;justify-content:center;min-width:52px;' +
      'padding:9px 14px;border:1px solid rgba(128,128,128,.45);border-radius:12px;' +
      'font-size:14px;font-weight:700;line-height:1;color:inherit;';

    const thumbStyle =
      'width:72px;height:88px;object-fit:cover;border-radius:10px;' +
      'border:1px solid rgba(128,128,128,.28);background:rgba(128,128,128,.08);';

    // Uploaded photos ship as a 1200px file with a 640px sibling. The shell is
    // painted before the app hydrates, so its thumbs must not pull the 1200px
    // originals into a 72px box: that alone was ~520 KB on a five-photo gallery.
    const widthSibling = (url: string, width: number): string =>
      url.replace(/-1200\.webp(\?|$)/, '-' + width + '.webp$1');

    const thumbsHtml = galleryImages
      .slice(1)
      .map((url: string, index: number) => '<img src="' + escapeHtml(widthSibling(url, 640)) + '" alt="' +
        escapeHtml(name + ' — صورة ' + (index + 2)) + '" loading="lazy" decoding="async" style="' + thumbStyle + '">')
      .join('');

    const sizeChipsHtml = sizeChips.length
      ? '<p style="font-size:13px;opacity:.65;margin:18px 0 8px">المقاسات المتوفرة</p>' +
        '<div style="display:flex;flex-wrap:wrap;gap:8px">' +
        sizeChips
          .map((size: string) => '<span style="' + chipStyle + '">' + escapeHtml(size) + '</span>')
          .join('') +
        '</div>'
      : '';

    const colourHtml = colourList.length
      ? '<p style="font-size:13px;opacity:.65;margin:0 0 6px">اللون: ' +
        escapeHtml(colourList.join(' · ')) +
        '</p>'
      : '';

    const compareHtml =
      Number.isFinite(comparePrice) && comparePrice > price
        ? '<span style="font-size:15px;text-decoration:line-through;opacity:.5">' +
          fmtPrice(comparePrice) +
          ' جنيه</span>'
        : '';

    const productBodyHtml =
      '<main class="oz-seo-fallback" dir="rtl" lang="ar" style="' +
      'max-width:1200px;margin:0 auto;padding:28px 16px 44px;display:grid;' +
      'grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:32px;align-items:start;' +
      'font-family:Cairo,system-ui,-apple-system,Segoe UI,sans-serif;color:inherit">' +
      '<div style="display:flex;flex-direction:column;gap:10px">' +
      (image
        ? '<img src="' + escapeHtml(image) + '" alt="' + escapeHtml(name) +
          (widthSibling(image, 640) !== image
            ? '" srcset="' + escapeHtml(widthSibling(image, 640)) + ' 640w, ' + escapeHtml(image) + ' 1200w' +
              '" sizes="(max-width:1023px) 100vw, 50vw'
            : '') +
          '" loading="eager" fetchpriority="high" width="600" height="800" style="' +
          'width:100%;aspect-ratio:3/4;object-fit:cover;border-radius:20px;' +
          'background:rgba(128,128,128,.08)">'
        : '') +
      (thumbsHtml ? '<div style="display:flex;gap:8px">' + thumbsHtml + '</div>' : '') +
      '</div>' +
      '<div>' +
      '<p style="font-size:11px;letter-spacing:.14em;opacity:.55;margin:0 0 10px">OUTFIT ZONE</p>' +
      '<h1 style="font-size:clamp(22px,2.6vw,34px);line-height:1.25;margin:0 0 14px;font-weight:800">' +
      escapeHtml(name) +
      '</h1>' +
      '<div style="display:flex;align-items:baseline;gap:12px;margin:0 0 16px;flex-wrap:wrap">' +
      (Number.isFinite(price)
        ? '<span style="font-size:clamp(24px,2.4vw,30px);font-weight:800">' +
          fmtPrice(price) +
          ' جنيه</span>'
        : '') +
      compareHtml +
      '<span style="font-size:12px;opacity:.6">(الدفع عند الاستلام)</span>' +
      '</div>' +
      colourHtml +
      sizeChipsHtml +
      '<p style="font-size:12px;opacity:.55;margin:20px 0 0">جارٍ تجهيز خيارات الطلب…</p>' +
      '<p style="font-size:13px;opacity:.7;margin:14px 0 0;line-height:1.7">' +
      escapeHtml(description.slice(0, 220)) +
      '</p>' +
      '<p style="margin:18px 0 0"><a href="/products" style="color:inherit;opacity:.7;font-size:13px">العودة إلى جميع المنتجات</a></p>' +
      '</div>' +
      '</main>' +
      '<style>@media (max-width:860px){.oz-seo-fallback{grid-template-columns:1fr!important;gap:18px!important}}</style>';

    html = html.replace('<div id="root"></div>',
      '<div id="root">' + productBodyHtml + '</div>');

    res.removeHeader('X-Robots-Tag');
    res.set('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=1800');
    return res.status(200).type('html').send(html);
  } catch (error) {
    console.error('[SEO product metadata] Unexpected rendering error:', error);
    res.set('Retry-After', '300');
    res.set('Cache-Control', 'no-store');
    res.set('X-Robots-Tag', 'noindex, nofollow');
    return res.status(503).type('text/plain; charset=utf-8').send('Product page temporarily unavailable. Please retry.');
  }
});

// Categories
// ==============================================================================

app.get(
  '/api/categories',
  async (_req: Request, res: Response) => {
    if (supabaseClient) {
      const { data, error } =
        await supabaseClient
          .from('categories')
          .select('*')
          .eq('is_active', true)
          .order('created_at', {
            ascending: true,
          });

      if (!error && data) {
        return res.json(data);
      }
    }

    res.json(
      db.categories.filter(
        (c) => c.is_active !== false
      )
    );
  }
);

app.get(
  '/api/admin/categories',
  requireAdmin,
  async (_req: Request, res: Response) => {
    if (supabaseClient) {
      const { data, error } =
        await supabaseClient
          .from('categories')
          .select('*')
          .order('created_at', {
            ascending: true,
          });

      if (!error && data) {
        return res.json(data);
      }
    }

    res.json(db.categories);
  }
);

app.post(
  '/api/admin/categories',
  requireAdmin,
  async (req: Request, res: Response) => {
    const { name, slug, image_url } =
      req.body;

    if (!name || !slug) {
      return res.status(400).json({
        error:
          'اسم القسم والرابط مطلوبان.',
      });
    }

    if (supabaseClient) {
      const { data, error } =
        await supabaseClient
          .from('categories')
          .insert({
            name,
            slug,
            image_url: image_url || null,
            is_active: true,
          })
          .select()
          .single();

      if (!error && data) {
        db.categories.push(data);

        saveToFile(
          'categories.json',
          db.categories
        );

        return res.status(201).json(data);
      }
    }

    const newCat: CategoryRecord = {
      id: `cat_${Date.now()}`,
      name,
      slug,
      image_url,
      is_active: true,
      created_at: new Date().toISOString(),
    };

    db.categories.push(newCat);

    saveToFile(
      'categories.json',
      db.categories
    );

    res.status(201).json(newCat);
  }
);

app.put(
  '/api/admin/categories/:id',
  requireAdmin,
  async (req: Request, res: Response) => {
    const { id } = req.params;
    const {
      name,
      slug,
      image_url,
      is_active,
    } = req.body;

    if (supabaseClient) {
      const { data, error } =
        await supabaseClient
          .from('categories')
          .update({
            name,
            slug,
            image_url,
            is_active:
              is_active !== undefined
                ? Boolean(is_active)
                : undefined,
          })
          .eq('id', id)
          .select()
          .single();

      if (!error && data) {
        const idx =
          db.categories.findIndex(
            (c) => c.id === id
          );

        if (idx > -1) {
          db.categories[idx] = data;
        }

        saveToFile(
          'categories.json',
          db.categories
        );

        return res.json(data);
      }
    }

    const cat = db.categories.find(
      (c) => c.id === id
    );

    if (!cat) {
      return res.status(404).json({
        error: 'القسم غير موجود.',
      });
    }

    cat.name = name ?? cat.name;
    cat.slug = slug ?? cat.slug;

    cat.image_url =
      image_url !== undefined
        ? image_url
        : cat.image_url;

    cat.is_active =
      is_active !== undefined
        ? Boolean(is_active)
        : cat.is_active;

    saveToFile(
      'categories.json',
      db.categories
    );

    res.json(cat);
  }
);

// Archive Category

app.post(
  '/api/admin/categories/:id/archive',
  requireAdmin,
  async (req: Request, res: Response) => {
    const { id } = req.params;

    if (supabaseClient) {
      await supabaseClient
        .from('categories')
        .update({ is_active: false })
        .eq('id', id);
    }

    const cat = db.categories.find(
      (c) => c.id === id
    );

    if (cat) {
      cat.is_active = false;
    }

    saveToFile(
      'categories.json',
      db.categories
    );

    res.json({
      success: true,
      message: 'تم أرشفة القسم بنجاح.',
    });
  }
);

// Permanent Delete Category

app.delete(
  '/api/admin/categories/:id',
  requireAdmin,
  async (req: Request, res: Response) => {
    const { id } = req.params;

    if (supabaseClient) {
      try {
        await supabaseClient
          .from('products')
          .update({ category_id: null })
          .eq('category_id', id);

        const { error } =
          await supabaseClient
            .from('categories')
            .delete()
            .eq('id', id);

        if (error) {
          return res.status(400).json({
            error:
              error.message ||
              'فشل حذف القسم من Supabase.',
          });
        }
      } catch (err: any) {
        return res.status(500).json({
          error:
            err.message ||
            'خطأ أثناء حذف القسم.',
        });
      }
    }

    db.products.forEach((p) => {
      if (p.category_id === id) {
        p.category_id = '';
      }
    });

    saveToFile(
      'products.json',
      db.products
    );

    db.categories =
      db.categories.filter(
        (c) => c.id !== id
      );

    saveToFile(
      'categories.json',
      db.categories
    );

    res.json({
      success: true,
      message: 'تم حذف القسم بنجاح.',
    });
  }
);

// ==============================================================================
// Admin Login Rate Limiting & Authentication
// ==============================================================================

interface LoginAttemptRecord {
  count: number;
  firstAttempt: number;
  blockedUntil?: number;
}

const adminLoginAttempts = new Map<string, LoginAttemptRecord>();
const ADMIN_LOGIN_MAX_ATTEMPTS = 5;
const ADMIN_LOGIN_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const ADMIN_LOGIN_BLOCK_MS = 15 * 60 * 1000; // 15 minutes

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string') {
    return forwarded.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown-ip';
}

function checkAdminLoginRateLimit(key: string): { allowed: boolean; retryAfterSeconds?: number } {
  const now = Date.now();
  const record = adminLoginAttempts.get(key);

  if (!record) {
    return { allowed: true };
  }

  if (record.blockedUntil && record.blockedUntil > now) {
    const retryAfterSeconds = Math.ceil((record.blockedUntil - now) / 1000);
    return { allowed: false, retryAfterSeconds };
  }

  if (now - record.firstAttempt > ADMIN_LOGIN_WINDOW_MS) {
    adminLoginAttempts.delete(key);
    return { allowed: true };
  }

  if (record.count >= ADMIN_LOGIN_MAX_ATTEMPTS) {
    record.blockedUntil = now + ADMIN_LOGIN_BLOCK_MS;
    const retryAfterSeconds = Math.ceil(ADMIN_LOGIN_BLOCK_MS / 1000);
    return { allowed: false, retryAfterSeconds };
  }

  return { allowed: true };
}

function recordAdminLoginFailure(key: string): void {
  const now = Date.now();
  const record = adminLoginAttempts.get(key);

  if (!record || now - record.firstAttempt > ADMIN_LOGIN_WINDOW_MS) {
    adminLoginAttempts.set(key, { count: 1, firstAttempt: now });
  } else {
    record.count++;
    if (record.count >= ADMIN_LOGIN_MAX_ATTEMPTS) {
      record.blockedUntil = now + ADMIN_LOGIN_BLOCK_MS;
    }
  }
}

function clearAdminLoginRateLimit(key: string): void {
  adminLoginAttempts.delete(key);
}

// ------------------------------------------------------------------------------
// Public write rate limiting
//
// Per-IP counters for the endpoints a stranger can hit without a session. Kept
// in memory, so on Vercel it protects each warm instance rather than the whole
// fleet; it is the cheap first line, not a substitute for a shared store.
// ------------------------------------------------------------------------------

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

const publicWriteBuckets = new Map<string, RateLimitBucket>();

function enforcePublicRateLimit(
  req: Request,
  res: Response,
  name: string,
  max: number,
  windowMs: number
): boolean {
  const now = Date.now();

  // Keep the map from growing without bound on a long-lived instance.
  if (publicWriteBuckets.size > 5000) {
    for (const [key, bucket] of publicWriteBuckets) {
      if (bucket.resetAt <= now) publicWriteBuckets.delete(key);
    }
  }

  const key = name + ':' + getClientIp(req);
  const bucket = publicWriteBuckets.get(key);

  if (!bucket || bucket.resetAt <= now) {
    publicWriteBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }

  if (bucket.count >= max) {
    const retryAfterSeconds = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
    res.set('Retry-After', String(retryAfterSeconds));
    res.status(429).json({
      error: 'عدد المحاولات كبير. يرجى المحاولة بعد قليل.',
    });
    return false;
  }

  bucket.count += 1;
  return true;
}

app.post(
  '/api/admin/login',
  async (req: Request, res: Response) => {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        authorized: false,
        error: 'يرجى إدخال البريد الإلكتروني وكلمة المرور.',
      });
    }

    const cleanEmail = email.toLowerCase().trim();
    const clientIp = getClientIp(req);
    const rateLimitKey = `${clientIp}_${cleanEmail}`;

    // 1. Rate Limiting Check
    const rateLimitStatus = checkAdminLoginRateLimit(rateLimitKey);
    if (!rateLimitStatus.allowed) {
      return res.status(429).json({
        authorized: false,
        error: 'تم تجاوز عدد محاولات الدخول المسموح بها. يرجى المحاولة بعد 15 دقيقة.',
      });
    }

    if (!supabaseAuthClient || !supabaseClient) {
      return res.status(503).json({
        authorized: false,
        error: 'خدمة المصادقة غير متاحة حالياً.',
      });
    }

    try {
      // 2. Authenticate using dedicated isolated supabaseAuthClient (does not mutate shared service-role client)
      const {
        data: authData,
        error: authErr,
      } = await supabaseAuthClient.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });

      if (authErr || !authData?.user || !authData.session?.access_token) {
        recordAdminLoginFailure(rateLimitKey);
        return res.status(401).json({
          authorized: false,
          error: 'بيانات الدخول غير صحيحة أو غير مصرح لك بالوصول.',
        });
      }

      // 3. Verify admin authorization using shared service-role client
      const {
        data: adminRecord,
        error: adminError,
      } = await supabaseClient
        .from('admin_users')
        .select('id, email, created_at')
        .eq('user_id', authData.user.id)
        .maybeSingle();

      if (adminError || !adminRecord) {
        recordAdminLoginFailure(rateLimitKey);
        if (adminError) {
          console.error('[Admin Login] Admin verification error:', adminError);
        }

        return res.status(403).json({
          authorized: false,
          error: 'بيانات الدخول غير صحيحة أو غير مصرح لك بالوصول.',
        });
      }

      // Successful login: clear any rate limit counters
      clearAdminLoginRateLimit(rateLimitKey);

      return res.json({
        authorized: true,
        email: adminRecord.email,
        token: authData.session.access_token,
      });
    } catch (err: any) {
      recordAdminLoginFailure(rateLimitKey);
      console.error('[Admin Login] Unexpected error:', err);

      return res.status(500).json({
        authorized: false,
        error: 'حدث خطأ أثناء تسجيل الدخول. يرجى المحاولة لاحقاً.',
      });
    }
  }
);
// ==============================================================================
// Products
// ==============================================================================

// Catalogue pages are paged. The storefront asks for one page at a time so a
// growing catalogue never lands on the customer's phone in a single payload.
const PRODUCTS_DEFAULT_LIMIT = 24;
const PRODUCTS_MAX_LIMIT = 60;

function toInt(value: unknown, fallback: number): number {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  return Math.min(Math.max(toInt(value, fallback), min), max);
}

// PostgREST reads commas, parentheses, `%` and `*` inside an `or()` filter as
// syntax or wildcards, so a search such as "t-shirt, blue" must be neutralised
// before it reaches the query.
function escapeSearchTerm(value: string): string {
  return value
    .replace(/[,()%*\\"]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

function applyProductSort(query: any, sortKey: string) {
  switch (sortKey) {
    case 'price_asc':
      return query.order('price', { ascending: true });
    case 'price_desc':
      return query.order('price', { ascending: false });
    case 'newest':
      return query.order('created_at', { ascending: false });
    default:
      // Admin-set position first (lower number = earlier), newest as the tiebreak.
      return query
        .order('sort_order', { ascending: true, nullsFirst: false })
        .order('created_at', { ascending: false });
  }
}

function sortProductImages(product: any) {
  return {
    ...product,
    images: (product.images || [])
      .slice()
      .sort((a: any, b: any) => (a.sort_order ?? 0) - (b.sort_order ?? 0)),
  };
}

app.get(
  '/api/products',
  async (req: Request, res: Response) => {
    const includeInactive =
      req.query.admin === 'true';

    // Admin-only access for inactive products.
    if (includeInactive) {
      const authHeader =
        req.headers.authorization;

      if (
        !authHeader?.startsWith(
          'Bearer '
        )
      ) {
        return res.status(401).json({
          error:
            'غير مصرح لك بالوصول إلى المنتجات غير النشطة.',
        });
      }

      const accessToken =
        authHeader
          .slice(7)
          .trim();

      if (
        !accessToken ||
        !supabaseClient
      ) {
        return res.status(401).json({
          error:
            'جلسة الأدمن غير صالحة.',
        });
      }

      try {
        const {
          data: {
            user,
          },
          error: authError,
        } =
          await supabaseClient.auth.getUser(
            accessToken
          );

        if (
          authError ||
          !user?.email
        ) {
          return res.status(401).json({
            error:
              'جلسة الأدمن غير صالحة.',
          });
        }

        const {
          data: adminRecord,
          error: adminError,
        } =
          await supabaseClient
            .from('admin_users')
            .select('id, email')
            .eq(
              'user_id',
              user.id
            )
            .maybeSingle();

        if (adminError) {
          console.error(
            '[Products Admin Auth] Supabase error:',
            adminError
          );

          return res.status(500).json({
            error:
              'تعذر التحقق من صلاحيات الأدمن.',
          });
        }

        if (!adminRecord) {
          return res.status(403).json({
            error:
              'غير مصرح لك بالوصول إلى المنتجات غير النشطة.',
          });
        }
      } catch (authErr) {
        console.error(
          '[Products Admin Auth] Unexpected error:',
          authErr
        );

        return res.status(500).json({
          error:
            'حدث خطأ أثناء التحقق من صلاحيات الأدمن.',
        });
      }
    }

    // One page per request: limit + offset, plus the filters the storefront
    // actually offers so filtering happens in Postgres rather than in the browser.
    const limit = clampInt(req.query.limit, PRODUCTS_DEFAULT_LIMIT, 1, PRODUCTS_MAX_LIMIT);
    const offset = clampInt(req.query.offset, 0, 0, 1000000);
    const searchTerm = escapeSearchTerm(typeof req.query.q === 'string' ? req.query.q : '');
    const sortKey = String(req.query.sort || 'recommended');
    const minPrice = toInt(req.query.minPrice, 0);
    const maxPrice = toInt(req.query.maxPrice, 0);
    const sizeFilter = String(req.query.size || '').trim();
    const colorFilter = String(req.query.color || '').trim();
    const inStockOnly = req.query.inStock === 'true';
    const newOnly = req.query.isNew === 'true';
    const featuredMode = String(req.query.featured || '');
    const categoryParam = String(req.query.category || '').trim();
    const idFilter = String(req.query.ids || '')
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean)
      .slice(0, 200);

    res.set('X-Limit', String(limit));
    res.set('X-Offset', String(offset));

    if (!includeInactive) {
      // A page of the public catalogue is identical for every visitor, so let the
      // edge answer repeat requests for a short window.
      res.set('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=120');
    }

    if (supabaseClient) {
      try {
        // A category arrives from the storefront as a slug (or an id from a chip).
        // Resolve it once so the products query stays a plain equality filter.
        let categoryId = '';

        if (categoryParam) {
          if (/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(categoryParam)) {
            categoryId = categoryParam;
          } else {
            const { data: categoryRow } = await supabaseClient
              .from('categories')
              .select('id')
              .ilike('slug', categoryParam)
              .maybeSingle();

            categoryId = categoryRow?.id || '';

            if (!categoryId) {
              res.set('X-Total-Count', '0');
              return res.json([]);
            }
          }
        }

        // Filtering on variants needs an inner join; without one the filter is
        // ignored and every product comes back.
        const variantFiltered = Boolean(sizeFilter || colorFilter || inStockOnly);
        const variantEmbed = variantFiltered
          ? 'variants:product_variants!inner(*)'
          : 'variants:product_variants(*)';

        const runQuery = async (featuredOnly: boolean) => {
          let query = supabaseClient!
            .from('products')
            .select(
              '*, category:categories(*), images:product_images(*), ' + variantEmbed,
              { count: 'exact' }
            );

          if (!includeInactive) query = query.eq('is_active', true);
          if (featuredOnly) query = query.eq('is_featured', true);
          if (categoryId) query = query.eq('category_id', categoryId);
          if (idFilter.length) query = query.in('id', idFilter);
          if (newOnly) query = query.eq('is_new', true);

          if (searchTerm) {
            const like = '%' + searchTerm + '%';
            query = query.or(
              ['name', 'name_en', 'description', 'description_en', 'fabric_details']
                .map((column) => column + '.ilike.' + like)
                .join(',')
            );
          }

          if (minPrice > 0) query = query.gte('price', minPrice);
          // 2000 is the storefront slider's upper bound and means "no limit".
          if (maxPrice > 0 && maxPrice < 2000) query = query.lte('price', maxPrice);
          if (sizeFilter) query = query.eq('variants.size', sizeFilter);
          if (colorFilter) query = query.eq('variants.color', colorFilter);
          if (inStockOnly) query = query.gt('variants.stock_quantity', 0);

          return applyProductSort(query, sortKey).range(offset, offset + limit - 1);
        };

        const featuredAuto = featuredMode === 'auto';
        let { data, error, count } = await runQuery(featuredMode === 'true' || featuredAuto);

        // The homepage asks for "auto": the admin-marked models when there are any,
        // otherwise the top of the normal storefront order.
        if (featuredAuto && !error && (!data || data.length === 0) && offset === 0) {
          ({ data, error, count } = await runQuery(false));
        }

        // PostgREST answers 416 when the offset is past the last row; that is an
        // empty page, not a failure.
        if (error && (error as any).code !== 'PGRST103' && !/range/i.test(error.message || '')) {
          console.error('[Products] Supabase error:', error);

          return res.status(500).json({
            error: 'تعذر جلب المنتجات.',
          });
        }

        if (error) {
          res.set('X-Total-Count', '0');
          return res.json([]);
        }

        let rows: any[] = data || [];

        // An inner-joined variant filter makes PostgREST return only the matching
        // variant rows, so fetch every variant for this page's products.
        if (variantFiltered && rows.length > 0) {
          const { data: variantRows } = await supabaseClient
            .from('product_variants')
            .select('*')
            .in('product_id', rows.map((row: any) => row.id));

          if (variantRows) {
            const byProduct = new Map<string, any[]>();

            for (const variant of variantRows as any[]) {
              const list = byProduct.get(variant.product_id) || [];
              list.push(variant);
              byProduct.set(variant.product_id, list);
            }

            rows = rows.map((row: any) => ({
              ...row,
              variants: byProduct.get(row.id) || [],
            }));
          }
        }

        res.set('X-Total-Count', String(typeof count === 'number' ? count : rows.length));

        return res.json(rows.map(sortProductImages));
      } catch (err) {
        console.error('[Products] Supabase error:', err);

        return res.status(500).json({
          error: 'تعذر جلب المنتجات.',
        });
      }
    }

    // Local JSON fallback (no Supabase configured): same filters, applied in memory.
    const localCategory = categoryParam
      ? db.categories.find(
          (category: any) =>
            category.id === categoryParam ||
            String(category.slug || '').toLowerCase() === categoryParam.toLowerCase()
        )
      : null;

    const localRows = db.products
      .filter((product: any) => includeInactive || product.is_active)
      .filter((product: any) => !categoryParam || product.category_id === (localCategory?.id || categoryParam))
      .filter((product: any) => !idFilter.length || idFilter.includes(product.id))
      .filter((product: any) => !newOnly || product.is_new)
      .filter((product: any) =>
        !searchTerm ||
        [product.name, product.name_en, product.description, product.description_en, product.fabric_details]
          .some((value: any) => String(value || '').toLowerCase().includes(searchTerm.toLowerCase()))
      )
      .filter((product: any) => !(minPrice > 0) || product.price >= minPrice)
      .filter((product: any) => !(maxPrice > 0 && maxPrice < 2000) || product.price <= maxPrice)
      .map((product: any) => ({
        ...product,
        category: db.categories.find((category) => category.id === product.category_id),
        images: db.product_images
          .filter((image) => image.product_id === product.id)
          .sort((a, b) => a.sort_order - b.sort_order),
        variants: db.product_variants.filter((variant) => variant.product_id === product.id),
      }))
      .filter((product: any) => !sizeFilter || product.variants.some((v: any) => v.size === sizeFilter && v.stock_quantity > 0))
      .filter((product: any) => !colorFilter || product.variants.some((v: any) => v.color === colorFilter && v.stock_quantity > 0))
      .filter((product: any) => !inStockOnly || product.variants.some((v: any) => v.stock_quantity > 0));

    const featuredRows = featuredMode === 'auto'
      ? (localRows.some((product: any) => product.is_featured)
          ? localRows.filter((product: any) => product.is_featured)
          : localRows)
      : localRows.filter((product: any) => featuredMode !== 'true' || product.is_featured);

    const sortedRows = featuredRows.slice().sort((a: any, b: any) => {
      if (sortKey === 'price_asc') return a.price - b.price;
      if (sortKey === 'price_desc') return b.price - a.price;
      if (sortKey !== 'newest') {
        const aPos = a.sort_order ?? Number.MAX_SAFE_INTEGER;
        const bPos = b.sort_order ?? Number.MAX_SAFE_INTEGER;
        if (aPos !== bPos) return aPos - bPos;
      }
      return (new Date(b.created_at || '').getTime() || 0) - (new Date(a.created_at || '').getTime() || 0);
    });

    res.set('X-Total-Count', String(sortedRows.length));
    res.json(sortedRows.slice(offset, offset + limit));
  }
);

// A slug that folded into another product after a merge.
app.get('/api/products/redirect/:slug', async (req: Request, res: Response) => {
  const slug = String(req.params.slug || '').trim();

  if (!slug || !supabaseClient) {
    return res.status(404).json({ error: 'لا يوجد منتج بهذا الرابط.' });
  }

  try {
    const { data: redirect } = await supabaseClient
      .from('product_redirects')
      .select('product_id')
      .eq('old_slug', slug)
      .maybeSingle();

    if (!redirect?.product_id) {
      return res.status(404).json({ error: 'لا يوجد منتج بهذا الرابط.' });
    }

    const { data: target } = await supabaseClient
      .from('products')
      .select('slug, is_active')
      .eq('id', redirect.product_id)
      .maybeSingle();

    if (!target?.slug || target.is_active === false) {
      return res.status(404).json({ error: 'لا يوجد منتج بهذا الرابط.' });
    }

    res.set('Cache-Control', 'public, s-maxage=86400');
    return res.json({ slug: target.slug });
  } catch (error) {
    console.error('[Products redirect] Lookup failed:', error);
    return res.status(500).json({ error: 'تعذر التحقق من رابط المنتج.' });
  }
});

app.get(
  '/api/products/id/:id',
  async (req: Request, res: Response) => {
    const { id } = req.params;

    if (supabaseClient) {
      try {
        const { data, error } =
          await supabaseClient
            .from('products')
            .select(
              '*, category:categories(*), images:product_images(*), variants:product_variants(*)'
            )
            .eq('id', id)
            .maybeSingle();

        if (!error && data) {
          return res.json({
            ...data,
            images: (
              data.images || []
            ).sort(
              (
                a: any,
                b: any
              ) =>
                (a.sort_order ?? 0) -
                (b.sort_order ?? 0)
            ),
          });
        }
      } catch (err) {
        console.warn('Supabase product by id error:', err);
      }
    }

    const product =
      db.products.find(
        (p) => p.id === id
      );

    if (!product) {
      return res.status(404).json({
        error:
          'المنتج غير موجود',
      });
    }

    const category =
      db.categories.find(
        (c) =>
          c.id ===
          product.category_id
      );

    const images =
      db.product_images
        .filter(
          (img) =>
            img.product_id === product.id
        )
        .sort(
          (a, b) =>
            a.sort_order -
            b.sort_order
        );

    const variants =
      db.product_variants.filter(
        (v) =>
          v.product_id === product.id
      );

    res.json({
      ...product,
      category,
      images,
      variants,
    });
  }
);

// Product by Slug

app.get(
  '/api/products/:slug',
  async (req: Request, res: Response) => {
    let slug = String(req.params.slug || '');

    // Defensive: tolerate a slug that is still percent-encoded (double-encoded URLs).
    if (slug.includes('%')) {
      try {
        slug = decodeURIComponent(slug);
      } catch {
        // keep as-is
      }
    }

    const cachedProduct = productResponseCache.get(slug);
    if (cachedProduct && Date.now() - cachedProduct.at < PRODUCT_RESPONSE_TTL_MS) {
      res.set('Cache-Control', 'public, max-age=0, s-maxage=30, stale-while-revalidate=300');
      res.set('X-Product-Cache', 'hit');
      return res.json(cachedProduct.body);
    }

    if (supabaseClient) {
      const { data, error } =
        await supabaseClient
          .from('products')
          .select(
            '*, category:categories(*), images:product_images(*), variants:product_variants(*)'
          )
          .eq('slug', slug)
          .neq(
            'is_active',
            false
          )
          .maybeSingle();

      if (!error && data) {
        const body = {
          ...data,
          images: (
            data.images || []
          ).sort(
            (
              a: any,
              b: any
            ) =>
              (a.sort_order ?? 0) -
              (b.sort_order ?? 0)
          ),
        };

        productResponseCache.set(slug, { at: Date.now(), body });
        res.set('Cache-Control', 'public, max-age=0, s-maxage=30, stale-while-revalidate=300');
        res.set('X-Product-Cache', 'miss');
        return res.json(body);
      }
    }

    const product =
      db.products.find(
        (p) =>
          p.slug === slug &&
          p.is_active !== false
      );

    if (!product) {
      return res.status(404).json({
        error:
          'المنتج غير موجود',
      });
    }

    const category =
      db.categories.find(
        (c) =>
          c.id ===
          product.category_id
      );

    const images =
      db.product_images
        .filter(
          (img) =>
            img.product_id ===
            product.id
        )
        .sort(
          (a, b) =>
            a.sort_order -
            b.sort_order
        );

    const variants =
      db.product_variants.filter(
        (v) =>
          v.product_id ===
          product.id
      );

    res.json({
      ...product,
      category,
      images,
      variants,
    });
  }
);

// ==============================================================================
// SECURE GUEST ORDER CREATION
// ==============================================================================

app.post(
  '/api/orders',
  async (req: Request, res: Response) => {
    // A stranger can reach this without a session: cap order creation per IP.
    if (!enforcePublicRateLimit(req, res, 'order-create', 6, 10 * 60 * 1000)) return;
    const {
      customer,
      items,
      coupon_code,
      order_source,
    } = req.body;

    if (
      !customer ||
      !customer.customer_name ||
      !customer.phone ||
      !customer.governorate ||
      !customer.city ||
      !customer.address
    ) {
      return res.status(400).json({
        error:
          'يرجى استكمال جميع بيانات العميل المطلوبة.',
      });
    }

    const cleanPhone =
      customer.phone.replace(
        /[\s-]/g,
        ''
      );

    const egyptPhoneRegex =
      /^(010|011|012|015)[0-9]{8}$/;

    const isEgyptNumber =
      egyptPhoneRegex.test(
        cleanPhone
      ) ||
      (
        cleanPhone.startsWith('+20') &&
        egyptPhoneRegex.test(
          '0' +
            cleanPhone.slice(3)
        )
      ) ||
      (
        cleanPhone.startsWith('20') &&
        cleanPhone.length === 12 &&
        egyptPhoneRegex.test(
          '0' +
            cleanPhone.slice(2)
        )
      );

    if (!isEgyptNumber) {
      return res.status(400).json({
        error:
          'يرجى إدخال رقم هاتف مصري صحيح (مثال: 01012345678).',
      });
    }

    if (
      !Array.isArray(items) ||
      items.length === 0
    ) {
      return res.status(400).json({
        error:
          'سلة المشتريات فارغة.',
      });
    }

    // Resolve authoritative product and category details for Telegram and order processing
    const enrichedItems = items.map((item: any) => {
      let productName = item.product_name || '';
      let categoryName = item.category_name || '';
      let color = item.color || '';
      let size = item.size || '';
      let unitPrice = Number(item.unit_price) || 0;

      // Authoritative lookup from memory/files
      const variant = db.product_variants.find(
        (v: any) => v.id === item.variant_id
      );
      const product = db.products.find(
        (p: any) => p.id === (item.product_id || variant?.product_id)
      );
      const category = product
        ? db.categories.find((c: any) => c.id === product.category_id)
        : null;

      if (product) {
        if (!productName) productName = product.name;
        if (!unitPrice) unitPrice = product.price;
      }
      if (category && !categoryName) {
        categoryName = category.name;
      }
      if (variant) {
        if (!color) color = variant.color;
        if (!size) size = variant.size;
      }

      const quantity = Number(item.quantity) || 1;
      const lineTotal = Number(item.line_total) || (unitPrice * quantity);

      return {
        ...item,
        product_name: productName || 'تيشيرت ستريت وير',
        category_name: categoryName || 'الملابس الرجالي',
        color: color || '-',
        size: size || '-',
        quantity,
        unit_price: unitPrice,
        line_total: lineTotal,
      };
    });

    const computedItemsSubtotal = enrichedItems.reduce(
      (acc: number, it: any) => acc + (Number(it.line_total) || 0),
      0
    );

    // ==========================================================================
    // Authoritative Coupon Validation
    // ==========================================================================
    const cleanCouponCode =
      typeof coupon_code === 'string' && coupon_code.trim()
        ? coupon_code.trim().toUpperCase()
        : null;

    let authoritativeCoupon: any = null;
    let couponDiscountAmount = 0;

    // Same rule as the coupon endpoint: no coupon discount while the sale runs,
    // so an order can never land below the supplier floor.
    const couponAllowedNow = !(await getLiveSale());

    if (cleanCouponCode && couponAllowedNow) {
      if (supabaseClient) {
        try {
          const { data } = await supabaseClient
            .from('coupons')
            .select('*')
            .ilike('code', cleanCouponCode)
            .maybeSingle();
          if (data) authoritativeCoupon = data;
        } catch {}
      }

      if (!authoritativeCoupon) {
        authoritativeCoupon = db.coupons.find(
          (c: any) => c.code && c.code.toUpperCase() === cleanCouponCode
        );
      }

      if (authoritativeCoupon && authoritativeCoupon.is_active !== false) {
        const isExpired =
          authoritativeCoupon.expires_at &&
          new Date(authoritativeCoupon.expires_at).getTime() < Date.now();
        const maxUsesTotal =
          authoritativeCoupon.usage_limit || authoritativeCoupon.max_uses;
        const isLimitReached =
          maxUsesTotal && authoritativeCoupon.used_count >= maxUsesTotal;
        const isBelowMin =
          authoritativeCoupon.min_order_amount &&
          computedItemsSubtotal < authoritativeCoupon.min_order_amount;

        // Strict Server-Side Customer Limit Check using normalizePhone
        let isCustomerLimitReached = false;
        if (authoritativeCoupon.max_uses_per_customer && cleanPhone) {
          const normOrderPhone = normalizePhone(cleanPhone);
          if (normOrderPhone) {
            const allOrders = await getAuthoritativeOrders(db, supabaseClient, saveToFile);
            const priorCustomerUses = allOrders.filter((o) => {
              const isMatchPhone = normalizePhone(o.phone) === normOrderPhone;
              const isSameCoupon = o.coupon_code && o.coupon_code.toUpperCase() === cleanCouponCode;
              const isApplied = Number(o.discount_amount) > 0;
              const notCancelled = o.status !== 'cancelled';
              return isMatchPhone && isSameCoupon && isApplied && notCancelled;
            }).length;

            if (priorCustomerUses >= Number(authoritativeCoupon.max_uses_per_customer)) {
              isCustomerLimitReached = true;
            }
          }
        }

        if (isCustomerLimitReached) {
          return res.status(400).json({
            error: `عذرًا، لقد استنفدت الحد الأقصى المسموح به لاستخدام كود الخصم (${cleanCouponCode}) لهذا الرقم (${authoritativeCoupon.max_uses_per_customer} ${authoritativeCoupon.max_uses_per_customer === 1 ? 'مرة واحدة' : 'مرات'} لكل عميل).`,
          });
        }

        if (!isExpired && !isLimitReached && !isBelowMin) {
          if (authoritativeCoupon.discount_type === 'percentage') {
            couponDiscountAmount = Math.round(
              (computedItemsSubtotal * Number(authoritativeCoupon.discount_value)) / 100
            );
          } else {
            couponDiscountAmount = Math.min(
              Number(authoritativeCoupon.discount_value),
              computedItemsSubtotal
            );
          }
        }
      }
    }

    // The cart prices itself from /api/cart/quote. If the price moved between
    // that quote and this submit, refuse before anything is created, so the
    // customer is shown the new price instead of being charged a different one.
    const expectedSubtotal = Number(req.body?.expected_subtotal);

    if (supabaseClient && Number.isFinite(expectedSubtotal) && expectedSubtotal >= 0) {
      try {
        const { data: quote, error: quoteError } = await supabaseClient.rpc('quote_guest_order', {
          p_items: items.map((item: any) => ({
            variant_id: item.variant_id,
            quantity: item.quantity,
          })),
          p_governorate: customer.governorate,
        });

        if (!quoteError && quote && quote.subtotal !== null && quote.subtotal !== undefined) {
          const quotedSubtotal = Number(quote.subtotal);

          if (Number.isFinite(quotedSubtotal) && Math.abs(quotedSubtotal - expectedSubtotal) > 0.5) {
            return res.status(409).json({
              success: false,
              error: 'OZ_TOTAL_CHANGED',
              message: 'الأسعار اتغيرت أثناء الطلب. راجع السلة وحاول تاني.',
              quote,
              actual_subtotal: quotedSubtotal,
            });
          }
        }
      } catch (quoteError: any) {
        // A failed check must not block a valid order; create_guest_order still
        // charges the authoritative price either way.
        console.warn('[Quote] order pre-check skipped:', quoteError?.message);
      }
    }

    // ==========================================================================
    // Supabase RPC
    // ==========================================================================

    if (supabaseClient) {
      try {
        const {
          data,
          error,
        } = await supabaseClient.rpc(
          'create_guest_order',
          {
            p_customer_name:
              customer.customer_name,
            p_phone:
              cleanPhone,
            p_governorate:
              customer.governorate,
            p_city:
              customer.city,
            p_address:
              customer.address,
            p_notes:
              customer.notes ||
              null,
            p_items:
              items,
          }
        );

        if (
          !error &&
          data &&
          data.success
        ) {
          const rpcSubtotal = Number(data.subtotal) || computedItemsSubtotal;
          const rpcShippingFee = Number(data.shipping_fee) || 0;
          const finalDiscount = couponDiscountAmount;
          const finalTotal = Math.max(0, rpcSubtotal - finalDiscount) + rpcShippingFee;

          const orderRecord: OrderRecord = {
            id:
              data.order_id ||
              `ord_${Date.now()}`,
            order_number:
              data.order_number,
            customer_name:
              customer.customer_name.trim(),
            phone:
              cleanPhone,
            governorate:
              customer.governorate,
            city:
              customer.city.trim(),
            address:
              customer.address.trim(),
            notes:
              customer.notes?.trim() ||
              null,
            subtotal:
              rpcSubtotal,
            shipping_fee:
              rpcShippingFee,
            total:
              finalTotal,
            discount_amount:
              finalDiscount,
            coupon_code:
              finalDiscount > 0 ? cleanCouponCode : null,
            order_source:
              order_source || 'Direct',
            status:
              'pending',
            created_at:
              new Date().toISOString(),
            updated_at:
              new Date().toISOString(),
          };

          // Link the order to the signed-in customer when there is a session.
          // Guest checkout never depends on this: a missing or invalid token is ignored.
          const bearer = req.headers.authorization;
          if (bearer && bearer.startsWith('Bearer ')) {
            try {
              const { data: { user: orderUser } } = await supabaseClient.auth.getUser(bearer.slice(7).trim());
              if (orderUser?.id) {
                await supabaseClient
                  .from('orders')
                  .update({ user_id: orderUser.id })
                  .eq('id', orderRecord.id);
              }
            } catch {
              // Auth is best-effort here; the order itself is already placed.
            }
          }

          db.orders.unshift(
            orderRecord
          );

          saveToFile(
            'orders.json',
            db.orders
          );

          // Update coupon discount and order source in Supabase order record
          if (finalDiscount > 0 || order_source) {
            try {
              await supabaseClient
                .from('orders')
                .update({
                  discount_amount: finalDiscount,
                  coupon_code: finalDiscount > 0 ? cleanCouponCode : null,
                  total: finalTotal,
                  order_source: order_source || 'Direct',
                })
                .eq('order_number', data.order_number);

              if (authoritativeCoupon?.id && finalDiscount > 0) {
                await supabaseClient
                  .from('coupons')
                  .update({ used_count: (authoritativeCoupon.used_count || 0) + 1 })
                  .eq('id', authoritativeCoupon.id);
              }
            } catch (updateErr) {
              console.warn('[Orders] Supabase order coupon metadata notice:', updateErr);
            }
          }

          // Customer Management: safely link and update customer history without blocking order
          await recordCustomerFromOrder(
            {
              id: (data as any)?.id || orderRecord.id,
              order_number: data.order_number,
              customer_name: customer.customer_name.trim(),
              phone: cleanPhone,
              created_at: (data as any)?.created_at || orderRecord.created_at,
            },
            db,
            saveToFile,
            supabaseClient
          );

          // The same order details feed both alerts. Telegram is awaited so the
          // message is out before the response returns; the browser push is
          // awaited too, but it can never fail or delay the order itself.
          const orderNotification = {
            order_number:
              data.order_number,
              customer_name:
                customer.customer_name.trim(),
              phone:
                cleanPhone,
              governorate:
                customer.governorate,
              city:
                customer.city.trim(),
              address:
                customer.address.trim(),
              notes:
                customer.notes?.trim() ||
                null,
              subtotal:
                rpcSubtotal,
              discount_amount:
                finalDiscount,
              coupon_code:
                finalDiscount > 0 ? cleanCouponCode : null,
              shipping_fee:
                rpcShippingFee,
              total:
                finalTotal,
              items: enrichedItems,
          };

          await sendTelegramOrderNotification(orderNotification);

          try {
            await sendOrderPushNotification(supabaseClient, orderNotification);
          } catch (pushError: any) {
            console.error('[Push] Order notification failed:', pushError?.message || pushError);
          }

          return res.json({
            ...data,
            subtotal: rpcSubtotal,
            discount_amount: finalDiscount,
            coupon_code: finalDiscount > 0 ? cleanCouponCode : null,
            total: finalTotal,
          });
        }

        if (error) {
          const errMsg =
            error.message || '';

          if (
            errMsg.includes(
              'OZ_SHIPPING_GOVERNORATE_UNAVAILABLE'
            ) ||
            errMsg.includes(
              'OZ_SHIPPING_SETTINGS_MISSING'
            )
          ) {
            return res.status(400).json({
              error:
                'تعذر حساب تكلفة الشحن لهذه المحافظة حاليًا. يرجى المحاولة مرة أخرى.',
            });
          }

          if (
            errMsg.includes(
              'OZ_INSUFFICIENT_STOCK'
            )
          ) {
            return res.status(409).json({
              error:
                'عفواً، الكمية المطلوبة من بعض المنتجات لم تعد متاحة. راجع السلة وحاول إتمام الطلب مرة أخرى.',
            });
          }

          if (
            errMsg.includes('OZ_VARIANT_NOT_FOUND') ||
            errMsg.includes('OZ_PRODUCT_NOT_AVAILABLE')
          ) {
            return res.status(409).json({
              error:
                'بعض المنتجات أو المقاسات أو الألوان في سلتك لم تعد متاحة. لم يتم تسجيل الطلب؛ حدّث السلة وحاول مرة أخرى.',
            });
          }

          if (
            errMsg.includes('OZ_INVALID_QUANTITY') ||
            errMsg.includes('OZ_EMPTY_CART')
          ) {
            return res.status(400).json({
              error:
                'السلة غير صالحة أو فارغة. راجع المنتجات والكميات ثم حاول مرة أخرى.',
            });
          }

          console.warn(
            '[Orders] Supabase RPC failed; order was not saved:',
            error.message
          );
        }
      } catch (rpcErr: any) {
        console.warn(
          '[Orders] Supabase RPC execution failed; order was not saved:',
          rpcErr?.message || rpcErr
        );
      }
    }
    // Never acknowledge an order when Supabase did not durably save it.
    // Vercel's local filesystem is ephemeral and must not be used as order storage.
    return res.status(503).json({
      error: 'تعذر حفظ الطلب بشكل آمن حاليًا. لم يتم تأكيد الطلب؛ يرجى المحاولة مرة أخرى بعد قليل.',
    });
  }
);

// ==============================================================================
// Get Order Receipt
// ==============================================================================

app.get(
  '/api/orders/lookup/:orderNumber',
  async (req: Request, res: Response) => {
    const { orderNumber } = req.params;
    const token = (req.query.t as string)?.trim() || null;

    // Check if caller has admin authorization via Bearer token
    let isCallerAdmin = false;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ') && supabaseClient) {
      try {
        const bearerToken = authHeader.slice(7).trim();
        const { data: userData } = await supabaseClient.auth.getUser(bearerToken);
        if (userData?.user?.email) {
          const { data: adminRecord } = await supabaseClient
            .from('admin_users')
            .select('id')
            .eq('user_id', userData.user.id)
            .maybeSingle();
          if (adminRecord) {
            isCallerAdmin = true;
          }
        }
      } catch {
        // Not admin
      }
    }

    if (supabaseClient) {
      try {
        const { data, error } = await supabaseClient.rpc(
          'get_guest_order_receipt',
          {
            p_order_number: orderNumber.trim(),
            p_receipt_token: token,
          }
        );

        if (!error && data) {
          if (isCallerAdmin && !data.has_full_access) {
            const { data: fullOrder } = await supabaseClient
              .from('orders')
              .select('*, order_items(*)')
              .eq('order_number', orderNumber.trim())
              .maybeSingle();
            if (fullOrder) {
              return res.json({
                ...fullOrder,
                has_full_access: true,
              });
            }
          }
          return res.json(data);
        }
      } catch {
        // Continue to local lookup
      }
    }

    const order = db.orders.find(
      (o) => o.order_number === orderNumber.trim()
    );

    if (!order) {
      return res.status(404).json({
        error: 'الطلب غير موجود.',
      });
    }

    const isAuthorized = Boolean(
      isCallerAdmin ||
      (token && order.receipt_token && token === order.receipt_token)
    );

    if (!isAuthorized) {
      return res.json({
        order_number: order.order_number,
        status: order.status,
        created_at: order.created_at,
        has_full_access: false,
      });
    }

    const items = db.order_items.filter(
      (item) => item.order_id === order.id
    );

    res.json({
      ...order,
      has_full_access: true,
      order_items: items,
    });
  }
);

// ==============================================================================
// ADMIN: List Orders
// ==============================================================================

app.get(
  '/api/admin/orders',
  requireAdmin,
  async (req: Request, res: Response) => {
    const status = String(req.query.status || 'all');
    const search = String(req.query.search || '').trim();
    const limit = clampInt(req.query.limit, 25, 1, 100);
    const offset = clampInt(req.query.offset, 0, 0, 1000000);

    let remoteOrders: any[] = [];
    let total = 0;

    if (supabaseClient) {
      try {
        let query = supabaseClient
          .from('orders')
          .select('*, order_items(*)', { count: 'exact' })
          .order('created_at', { ascending: false });

        if (status && status !== 'all') {
          query = query.eq('status', status);
        }

        if (search) {
          const term = search.replace(/[,()%*\\"]/g, ' ').trim();

          if (term) {
            const like = '%' + term + '%';
            query = query.or(
              ['order_number', 'customer_name', 'phone', 'city', 'governorate']
                .map((column) => column + '.ilike.' + like)
                .join(',')
            );
          }
        }

        const { data, error, count } = await query.range(offset, offset + limit - 1);

        if (error) throw error;

        remoteOrders = data || [];
        total = typeof count === 'number' ? count : remoteOrders.length;
      } catch (err) {
        console.warn('Supabase orders fetch warning:', err);
      }
    }

    // Seed orders from the local JSON store belong to the first page only; the
    // database is the source of truth for everything else.
    if (offset === 0 && db.orders.length > 0) {
      const term = search.toLowerCase();
      const localOrders = db.orders
        .filter((order) => !status || status === 'all' || order.status === status)
        .filter((order) => {
          if (!term) return true;

          return [order.order_number, order.customer_name, order.phone, order.city, order.governorate]
            .some((value) => String(value || '').toLowerCase().includes(term));
        })
        .map((order) => ({
          ...order,
          order_items: db.order_items.filter((item) => item.order_id === order.id),
        }));

      if (localOrders.length > 0) {
        const seen = new Set(remoteOrders.map((order) => order.order_number));
        const merged = [
          ...localOrders.filter((order) => !seen.has(order.order_number)),
          ...remoteOrders,
        ];

        merged.sort(
          (a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        );

        remoteOrders = merged.slice(0, limit);
        total = Math.max(total, merged.length);
      }
    }

    res.set('X-Total-Count', String(total));
    res.set('X-Limit', String(limit));
    res.set('X-Offset', String(offset));
    res.json(remoteOrders);
  }
);

// ==============================================================================
// ADMIN: Single Order
// ==============================================================================

app.get(
  '/api/admin/orders/:id',
  requireAdmin,
  async (req: Request, res: Response) => {
    const { id } =
      req.params;

    if (supabaseClient) {
      try {
        const {
          data,
          error,
        } =
          await supabaseClient
            .from('orders')
            .select(
              '*, order_items(*)'
            )
            .or(
              `id.eq.${id},order_number.eq.${id}`
            )
            .maybeSingle();

        if (
          !error &&
          data
        ) {
          return res.json(
            data
          );
        }
      } catch {
        // Continue to local lookup
      }
    }

    const order =
      db.orders.find(
        (o) =>
          o.id === id ||
          o.order_number ===
            id
      );

    if (!order) {
      return res.status(404).json({
        error:
          'الطلب غير موجود.',
      });
    }

    const items =
      db.order_items.filter(
        (item) =>
          item.order_id ===
          order.id
      );

    res.json({
      ...order,
      order_items:
        items,
    });
  }
);

// ==============================================================================
// ADMIN: Update Order Status
// ==============================================================================

app.patch(
  '/api/admin/orders/:id/status',
  requireAdmin,
  async (req: Request, res: Response) => {
    const { id } =
      req.params;

    const {
      status,
      changed_by,
    } = req.body;

    const validStatuses = [
      'pending',
      'confirmed',
      'shipped',
      'delivered',
      'cancelled',
      'returned',
    ];

    if (
      !validStatuses.includes(
        status
      )
    ) {
      return res.status(400).json({
        error:
          'حالة الطلب غير صالحة.',
      });
    }

    if (supabaseClient) {
      try {
        const {
          data: updatedOrder,
          error: updateErr,
        } =
          await supabaseClient
            .from('orders')
            .update({
              status,
              updated_at:
                new Date().toISOString(),
            })
            .or(
              `id.eq.${id},order_number.eq.${id}`
            )
            .select(
              '*, order_items(*)'
            )
            .single();

        if (
          !updateErr &&
          updatedOrder
        ) {
          await supabaseClient
            .from(
              'order_status_history'
            )
            .insert({
              order_id:
                updatedOrder.id,
              status,
              changed_by:
                changed_by ||
                'admin',
            });

          const idx =
            db.orders.findIndex(
              (o) =>
                o.id ===
                  updatedOrder.id ||
                o.order_number ===
                  updatedOrder.order_number
            );

          if (idx > -1) {
            db.orders[idx].status =
              status;
          }

          saveToFile(
            'orders.json',
            db.orders
          );

          return res.json(
            updatedOrder
          );
        }
      } catch (err) {
        console.warn(
          'Supabase status update warning:',
          err
        );
      }
    }

    const order =
      db.orders.find(
        (o) =>
          o.id === id ||
          o.order_number ===
            id
      );

    if (!order) {
      return res.status(404).json({
        error:
          'الطلب غير موجود.',
      });
    }

    order.status =
      status;

    order.updated_at =
      new Date().toISOString();

    db.order_status_history.push(
      {
        id:
          `hist_${Date.now()}`,
        order_id:
          order.id,
        status,
        created_at:
          new Date().toISOString(),
        changed_by:
          changed_by ||
          'admin',
      }
    );

    saveToFile(
      'orders.json',
      db.orders
    );

    saveToFile(
      'order_status_history.json',
      db.order_status_history
    );

    const items =
      db.order_items.filter(
        (item) =>
          item.order_id ===
          order.id
      );

    res.json({
      ...order,
      order_items:
        items,
    });
  }
);

// ==============================================================================
// ADMIN: Delete Order
// ==============================================================================

app.delete(
  '/api/admin/orders/:id',
  requireAdmin,
  async (req: Request, res: Response) => {
    const { id } =
      req.params;

    let targetOrderId =
      id;

    let targetOrderNumber =
      id;

    const localOrder =
      db.orders.find(
        (o) =>
          o.id === id ||
          o.order_number ===
            id
      );

    if (localOrder) {
      targetOrderId =
        localOrder.id;

      targetOrderNumber =
        localOrder.order_number;
    }

    if (supabaseClient) {
      try {
        const {
          data: remoteOrder,
        } =
          await supabaseClient
            .from('orders')
            .select(
              'id, order_number'
            )
            .or(
              `id.eq.${id},order_number.eq.${id}`
            )
            .maybeSingle();

        if (remoteOrder) {
          targetOrderId =
            remoteOrder.id;

          targetOrderNumber =
            remoteOrder.order_number;
        }

        await supabaseClient
          .from(
            'order_status_history'
          )
          .delete()
          .eq(
            'order_id',
            targetOrderId
          );

        await supabaseClient
          .from(
            'order_items'
          )
          .delete()
          .eq(
            'order_id',
            targetOrderId
          );

        const {
          error: delErr,
        } =
          await supabaseClient
            .from('orders')
            .delete()
            .or(
              `id.eq.${targetOrderId},order_number.eq.${targetOrderNumber}`
            );

        if (delErr) {
          console.warn(
            'Supabase order delete warning:',
            delErr
          );
        }
      } catch (err) {
        console.warn(
          'Supabase order delete error:',
          err
        );
      }
    }

    db.orders =
      db.orders.filter(
        (o) =>
          o.id !==
            targetOrderId &&
          o.order_number !==
            targetOrderNumber &&
          o.id !== id &&
          o.order_number !==
            id
      );

    db.order_items =
      db.order_items.filter(
        (item) =>
          item.order_id !==
            targetOrderId &&
          item.order_id !== id
      );

    db.order_status_history =
      db.order_status_history.filter(
        (hist) =>
          hist.order_id !==
            targetOrderId &&
          hist.order_id !== id
      );

    saveToFile(
      'orders.json',
      db.orders
    );

    saveToFile(
      'order_items.json',
      db.order_items
    );

    saveToFile(
      'order_status_history.json',
      db.order_status_history
    );

    res.json({
      success: true,
      message:
        'تم حذف الطلب بنجاح',
      deletedOrderId:
        targetOrderId,
    });
  }
);

// ==============================================================================
// ADMIN: Product Management
// ==============================================================================

// Supplier cost and identifiers are kept in a private table and exposed only
// through these authenticated admin endpoints. When the server has the anon
// key, keep the caller's JWT on the database request so RLS also checks is_admin().
function adminSupplierDetailsClient(req: Request) {
  const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
  if (supabaseUrl && supabaseAnonKey && token) {
    return createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
  }
  return supabaseServiceKey ? supabaseClient : null;
}

app.get('/api/admin/products/supplier-details', requireAdmin, async (req: Request, res: Response) => {
  const client = adminSupplierDetailsClient(req);
  if (!client) return res.status(503).json({ error: 'خدمة بيانات المورد غير متاحة.' });
  const { data, error } = await client
    .from('product_supplier_details')
    .select('product_id, supplier_price, supplier_code, supplier_reference');
  if (error) {
    console.error('[Admin supplier details] Read failed:', error);
    return res.status(500).json({ error: 'تعذر تحميل بيانات المورد.' });
  }
  return res.json(data || []);
});

app.get('/api/admin/products/:id/supplier-details', requireAdmin, async (req: Request, res: Response) => {
  const client = adminSupplierDetailsClient(req);
  if (!client) return res.status(503).json({ error: 'خدمة بيانات المورد غير متاحة.' });
  const { data, error } = await client
    .from('product_supplier_details')
    .select('product_id, supplier_price, supplier_code, supplier_reference')
    .eq('product_id', req.params.id)
    .maybeSingle();
  if (error) {
    console.error('[Admin supplier details] Read failed:', error);
    return res.status(500).json({ error: 'تعذر تحميل بيانات المورد.' });
  }
  if (!data) return res.status(404).json({ error: 'لا توجد بيانات مورد مسجّلة لهذا الموديل.' });
  return res.json(data);
});

app.put('/api/admin/products/:id/supplier-details', requireAdmin, async (req: Request, res: Response) => {
  const client = adminSupplierDetailsClient(req);
  if (!client) return res.status(503).json({ error: 'خدمة بيانات المورد غير متاحة.' });

  const rawPrice = req.body?.supplier_price;
  const supplierPrice = rawPrice === null || rawPrice === '' || rawPrice === undefined
    ? null
    : Number(rawPrice);
  const supplierCode = typeof req.body?.supplier_code === 'string' ? req.body.supplier_code.trim() : '';
  const supplierReference = typeof req.body?.supplier_reference === 'string' ? req.body.supplier_reference.trim() : '';

  if (supplierPrice !== null && (!Number.isFinite(supplierPrice) || supplierPrice < 0 || supplierPrice > 99999999.99)) {
    return res.status(400).json({ error: 'سعر المورد يجب أن يكون رقمًا صحيحًا بين 0 و99,999,999.99 جنيه.' });
  }
  if (supplierCode.length > 120 || supplierReference.length > 160) {
    return res.status(400).json({ error: 'كود المورد أو مرجع المخزن أطول من الحد المسموح.' });
  }

  const productId = req.params.id;
  if (supplierPrice === null && !supplierCode && !supplierReference) {
    const { error } = await client
      .from('product_supplier_details')
      .delete()
      .eq('product_id', productId);
    if (error) {
      console.error('[Admin supplier details] Delete failed:', error);
      return res.status(500).json({ error: 'تعذر مسح بيانات المورد.' });
    }
    return res.json(null);
  }

  const { data, error } = await client
    .from('product_supplier_details')
    .upsert({
      product_id: productId,
      supplier_price: supplierPrice,
      supplier_code: supplierCode || null,
      supplier_reference: supplierReference || null,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'product_id' })
    .select('product_id, supplier_price, supplier_code, supplier_reference')
    .single();
  if (error) {
    console.error('[Admin supplier details] Save failed:', error);
    return res.status(500).json({ error: 'تعذر حفظ بيانات المورد.' });
  }
  return res.json(data);
});

app.post(
  '/api/admin/products',
  requireAdmin,
  async (req: Request, res: Response) => {
    const {
      name,
      name_en,
      slug,
      description,
      description_en,
      fabric_details,
      fabric_details_en,
      supplier_url,
      sort_order,
      price,
      compare_at_price,
      category_id,
      is_active,
      is_featured,
      is_new,
      images,
      variants,
    } = req.body;

    if (
      !name ||
      !slug ||
      price === undefined
    ) {
      return res.status(400).json({
        error:
          'اسم المنتج، الرابط (slug)، والسعر حقول مطلوبة.',
      });
    }

    if (supabaseClient) {
      try {
        const {
          data: newProd,
          error: prodErr,
        } =
          await supabaseClient
            .from('products')
            .insert({
              name,
              slug,
              description:
                description || '',
              fabric_details:
                fabric_details ||
                '',
              price:
                Number(price),
              compare_at_price:
                compare_at_price
                  ? Number(
                      compare_at_price
                    )
                  : null,
              category_id:
                category_id ||
                null,
              is_active:
                is_active ??
                true,
              is_featured:
                is_featured ??
                false,
              is_new:
                is_new ??
                false,
            })
            .select()
            .single();

        if (
          !prodErr &&
          newProd
        ) {
          if (
            Array.isArray(
              images
            ) &&
            images.length > 0
          ) {
            await supabaseClient
              .from(
                'product_images'
              )
              .insert(
                images.map(
                  (
                    img: any,
                    idx: number
                  ) => ({
                    product_id:
                      newProd.id,
                    image_url:
                      img.image_url,
                    sort_order:
                      idx,
                    is_primary:
                      idx === 0 ||
                      img.is_primary,
                  })
                )
              );
          }

          if (
            Array.isArray(
              variants
            ) &&
            variants.length > 0
          ) {
            await supabaseClient
              .from(
                'product_variants'
              )
              .insert(
                variants.map(
                  (v: any) => ({
                    product_id:
                      newProd.id,
                    color:
                      v.color,
                    color_hex:
                      v.color_hex ||
                      '#333333',
                    size:
                      v.size,
                    stock_quantity:
                      Number(
                        v.stock_quantity
                      ) || 0,
                  })
                )
              );
          }

          db.products.unshift(
            newProd
          );

          saveToFile(
            'products.json',
            db.products
          );

          return res
            .status(201)
            .json(
              newProd
            );
        }
      } catch (err) {
        console.warn(
          'Supabase product create warning:',
          err
        );
      }
    }

    const productId =
      `prod_${Date.now()}`;

    const newProduct: ProductRecord =
      {
        id: productId,
        name,
        slug,
        description:
          description || '',
        fabric_details:
          fabric_details ||
          '',
        price:
          Number(price),
        compare_at_price:
          compare_at_price
            ? Number(
                compare_at_price
              )
            : null,
        category_id,
        is_active:
          is_active ?? true,
        is_featured:
          is_featured ??
          false,
        is_new:
          is_new ?? false,
        created_at:
          new Date().toISOString(),
        updated_at:
          new Date().toISOString(),
      };

    db.products.unshift(
      newProduct
    );

    if (
      Array.isArray(images)
    ) {
      images.forEach(
        (
          img: any,
          idx: number
        ) => {
          db.product_images.push(
            {
              id:
                `img_${Date.now()}_${idx}`,
              product_id:
                productId,
              image_url:
                img.image_url,
              sort_order:
                idx,
              is_primary:
                idx === 0 ||
                img.is_primary,
              created_at:
                new Date().toISOString(),
            }
          );
        }
      );
    }

    if (
      Array.isArray(variants)
    ) {
      variants.forEach(
        (
          v: any,
          idx: number
        ) => {
          db.product_variants.push(
            {
              id:
                `var_${Date.now()}_${idx}`,
              product_id:
                productId,
              color:
                v.color,
              color_hex:
                v.color_hex ||
                '#333333',
              image_url:
                v.image_url ||
                null,
              size:
                v.size,
              stock_quantity:
                Number(
                  v.stock_quantity
                ) || 0,
              created_at:
                new Date().toISOString(),
              updated_at:
                new Date().toISOString(),
            }
          );
        }
      );
    }

    saveToFile(
      'products.json',
      db.products
    );

    saveToFile(
      'product_images.json',
      db.product_images
    );

    saveToFile(
      'product_variants.json',
      db.product_variants
    );

    res
      .status(201)
      .json(newProduct);
  }
);

app.put(
  '/api/admin/products/:id',
  requireAdmin,
  async (req: Request, res: Response) => {
    const { id } =
      req.params;

    const {
      name,
      name_en,
      slug,
      description,
      description_en,
      fabric_details,
      fabric_details_en,
      supplier_url,
      sort_order,
      price,
      compare_at_price,
      category_id,
      is_active,
      is_featured,
      is_new,
      images,
      variants,
    } = req.body;

    if (supabaseClient) {
      // One call, the admin's own token. The function writes every field the
      // form sends, so a key that is missing here would blank it: send them all.
      const callerToken =
        String(req.headers.authorization || '')
          .replace(/^Bearer\s+/i, '')
          .trim();

      if (USE_ATOMIC_PRODUCT_SAVE && callerToken && supabaseAnonKey) {
        try {
          const adminClient = createClient(supabaseUrl, supabaseAnonKey, {
            auth: { persistSession: false, autoRefreshToken: false },
            global: { headers: { Authorization: `Bearer ${callerToken}` } },
          });

          const { error: rpcError } = await adminClient.rpc('admin_save_product', {
            p_product: {
              id,
              name,
              name_en: name_en ?? null,
              slug,
              description: description ?? '',
              description_en: description_en ?? null,
              fabric_details: fabric_details ?? '',
              fabric_details_en: fabric_details_en ?? null,
              supplier_url: supplier_url ?? null,
              sort_order: sort_order ?? null,
              category_id: category_id || null,
              price,
              compare_at_price: compare_at_price ?? null,
              is_active: is_active ?? true,
              is_featured: is_featured ?? false,
              is_new: is_new ?? false,
            },
            p_images: Array.isArray(images)
              ? images.map((img: any, idx: number) => ({
                  image_url: img.image_url,
                  color: img.color || null,
                  sort_order: idx,
                  is_primary: idx === 0 || Boolean(img.is_primary),
                }))
              : null,
            p_variants: Array.isArray(variants)
              ? variants.map((v: any) => ({
                  id: v.id || null,
                  color: v.color,
                  color_hex: v.color_hex || '#333333',
                  size: v.size,
                  stock_quantity: Number(v.stock_quantity) || 0,
                }))
              : null,
          });

          if (rpcError) throw rpcError;

          const { data: saved } = await supabaseClient
            .from('products')
            .select('*, category:categories(*), images:product_images(*), variants:product_variants(*)')
            .eq('id', id)
            .maybeSingle();

          const pIdx = db.products.findIndex((p) => p.id === id);
          if (pIdx > -1 && saved) {
            db.products[pIdx] = saved as any;
            saveToFile('products.json', db.products);
          }

          return res.json(saved || { id });
        } catch (err) {
          console.warn('Supabase atomic product save warning:', err);
        }
      }

      try {
        const {
          data: updatedProd,
          error: prodErr,
        } =
          await supabaseClient
            .from('products')
            .update({
              name,
              slug,
              description,
              fabric_details,
              price:
                price !== undefined
                  ? Number(price)
                  : undefined,
              compare_at_price:
                compare_at_price !==
                undefined
                  ? compare_at_price
                    ? Number(
                        compare_at_price
                      )
                    : null
                  : undefined,
              category_id:
                category_id || null,
              is_active:
                is_active !==
                undefined
                  ? Boolean(
                      is_active
                    )
                  : undefined,
              is_featured:
                is_featured !==
                undefined
                  ? Boolean(
                      is_featured
                    )
                  : undefined,
              is_new:
                is_new !==
                undefined
                  ? Boolean(is_new)
                  : undefined,
              updated_at:
                new Date().toISOString(),
            })
            .eq('id', id)
            .select()
            .single();

        if (
          !prodErr &&
          updatedProd
        ) {
          if (
            Array.isArray(
              images
            )
          ) {
            await supabaseClient
              .from(
                'product_images'
              )
              .delete()
              .eq(
                'product_id',
                id
              );

            if (
              images.length >
              0
            ) {
              await supabaseClient
                .from(
                  'product_images'
                )
                .insert(
                  images.map(
                    (
                      img: any,
                      idx: number
                    ) => ({
                      product_id:
                        id,
                      image_url:
                        img.image_url,
                      sort_order:
                        idx,
                      is_primary:
                        idx === 0 ||
                        img.is_primary,
                    })
                  )
                );
            }
          }

          if (Array.isArray(variants)) {
            const { error: variantsDeleteError } = await supabaseClient
              .from('product_variants')
              .delete()
              .eq('product_id', id);

            if (variantsDeleteError) {
              throw variantsDeleteError;
            }

            if (variants.length > 0) {
              const { error: variantsInsertError } = await supabaseClient
                .from('product_variants')
                .insert(
                  variants.map((v: any) => ({
                    product_id: id,
                    color: v.color,
                    // The colour swatch the admin picked has to travel too, or
                    // the fallback path resets every variant to the default hex.
                    color_hex: v.color_hex || '#333333',
                    size: v.size,
                    stock_quantity: Number(v.stock_quantity) || 0,
                  }))
                );

              if (variantsInsertError) {
                throw variantsInsertError;
              }
            }
          }

          const pIdx =
            db.products.findIndex(
              (p) =>
                p.id === id
            );

          if (pIdx > -1) {
            db.products[
              pIdx
            ] =
              updatedProd;
          }

          saveToFile(
            'products.json',
            db.products
          );

          return res.json(
            updatedProd
          );
        }
      } catch (err) {
        console.warn(
          'Supabase product update warning:',
          err
        );
      }
    }

    const product =
      db.products.find(
        (p) =>
          p.id === id
      );

    if (!product) {
      return res.status(404).json({
        error:
          'المنتج غير موجود.',
      });
    }

    product.name =
      name ?? product.name;

    product.slug =
      slug ?? product.slug;

    product.description =
      description ??
      product.description;

    product.fabric_details =
      fabric_details ??
      product.fabric_details;

    product.price =
      price !== undefined
        ? Number(price)
        : product.price;

    product.compare_at_price =
      compare_at_price !==
      undefined
        ? compare_at_price
          ? Number(
              compare_at_price
            )
          : null
        : product.compare_at_price;

    product.category_id =
      category_id ??
      product.category_id;

    product.is_active =
      is_active !==
      undefined
        ? Boolean(
            is_active
          )
        : product.is_active;

    product.is_featured =
      is_featured !==
      undefined
        ? Boolean(
            is_featured
          )
        : product.is_featured;

    product.is_new =
      is_new !==
      undefined
        ? Boolean(
            is_new
          )
        : product.is_new;

    product.updated_at =
      new Date().toISOString();

    if (
      Array.isArray(images)
    ) {
      db.product_images =
        db.product_images.filter(
          (img) =>
            img.product_id !==
            id
        );

      images.forEach(
        (
          img: any,
          idx: number
        ) => {
          db.product_images.push(
            {
              id:
                img.id ||
                `img_${Date.now()}_${idx}`,
              product_id:
                id,
              image_url:
                img.image_url,
              sort_order:
                idx,
              is_primary:
                idx === 0 ||
                img.is_primary,
              created_at:
                new Date().toISOString(),
            }
          );
        }
      );
    }

    if (
      Array.isArray(
        variants
      )
    ) {
      db.product_variants =
        db.product_variants.filter(
          (v) =>
            v.product_id !==
            id
        );

      variants.forEach(
        (
          v: any,
          idx: number
        ) => {
          db.product_variants.push(
            {
              id:
                v.id ||
                `var_${Date.now()}_${idx}`,
              product_id:
                id,
              color:
                v.color,
              color_hex:
                v.color_hex ||
                '#333333',
              image_url:
                v.image_url ||
                null,
              size:
                v.size,
              stock_quantity:
                Number(
                  v.stock_quantity
                ) || 0,
              created_at:
                new Date().toISOString(),
              updated_at:
                new Date().toISOString(),
            }
          );
        }
      );
    }

    saveToFile(
      'products.json',
      db.products
    );

    saveToFile(
      'product_images.json',
      db.product_images
    );

    saveToFile(
      'product_variants.json',
      db.product_variants
    );

    res.json(product);
  }
);

// ==============================================================================
// Archive Product
// ==============================================================================

app.post(
  '/api/admin/products/:id/archive',
  requireAdmin,
  async (req: Request, res: Response) => {
    const { id } =
      req.params;

    if (supabaseClient) {
      try {
        await supabaseClient
          .from('products')
          .update({
            is_active: false,
            updated_at:
              new Date().toISOString(),
          })
          .eq('id', id);
      } catch {}
    }

    const product =
      db.products.find(
        (p) =>
          p.id === id
      );

    if (!product) {
      return res.status(404).json({
        error:
          'المنتج غير موجود.',
      });
    }

    product.is_active =
      false;

    product.updated_at =
      new Date().toISOString();

    saveToFile(
      'products.json',
      db.products
    );

    res.json({
      success: true,
      message:
        'تم أرشفة المنتج بنجاح.',
    });
  }
);

// ==============================================================================
// Permanent Delete Product
// ==============================================================================

app.delete(
  '/api/admin/products/:id',
  requireAdmin,
  async (req: Request, res: Response) => {
    const { id } =
      req.params;

    if (supabaseClient) {
      try {
        const {
          error,
        } =
          await supabaseClient
            .from('products')
            .delete()
            .eq('id', id);

        if (error) {
          return res.status(400).json({
            error:
              error.message ||
              'فشل حذف المنتج من Supabase.',
          });
        }
      } catch (err: any) {
        return res.status(500).json({
          error:
            err.message ||
            'خطأ أثناء حذف المنتج.',
        });
      }
    }

    db.order_items.forEach(
      (item) => {
        if (
          item.product_id ===
          id
        ) {
          item.product_id =
            null;
        }
      }
    );

    saveToFile(
      'order_items.json',
      db.order_items
    );

    db.product_images =
      db.product_images.filter(
        (img) =>
          img.product_id !==
          id
      );

    db.product_variants =
      db.product_variants.filter(
        (v) =>
          v.product_id !==
          id
      );

    db.products =
      db.products.filter(
        (p) =>
          p.id !== id
      );

    saveToFile(
      'product_images.json',
      db.product_images
    );

    saveToFile(
      'product_variants.json',
      db.product_variants
    );

    saveToFile(
      'products.json',
      db.products
    );

    res.json({
      success: true,
      message:
        'تم حذف المنتج بنجاح.',
    });
  }
);

// ==============================================================================
// Delete Variant
// ==============================================================================

app.delete(
  '/api/admin/variants/:id',
  requireAdmin,
  async (req: Request, res: Response) => {
    const { id } =
      req.params;

    if (supabaseClient) {
      try {
        const {
          error,
        } =
          await supabaseClient
            .from(
              'product_variants'
            )
            .delete()
            .eq('id', id);

        if (error) {
          return res.status(400).json({
            error:
              error.message ||
              'فشل حذف المتغير.',
          });
        }
      } catch (err: any) {
        return res.status(500).json({
          error:
            err.message ||
            'خطأ أثناء حذف المتغير.',
        });
      }
    }

    db.product_variants =
      db.product_variants.filter(
        (v) =>
          v.id !== id
      );

    saveToFile(
      'product_variants.json',
      db.product_variants
    );

    res.json({
      success: true,
      message:
        'تم حذف المتغير بنجاح.',
    });
  }
);

// ==============================================================================
// Product Analytics & Funnel Tracking
// ==============================================================================

app.post('/api/analytics/event', async (req: Request, res: Response) => {
  if (!enforcePublicRateLimit(req, res, 'analytics-event', 240, 60 * 1000)) return;
  try {
    const { event_type, product_id, product_name, metadata } = req.body;
    if (!event_type) return res.status(400).json({ error: 'event_type is required' });

    const newEvent = {
      id: `ev_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      event_type,
      product_id: product_id || null,
      product_name: product_name || null,
      metadata: metadata || null,
      created_at: new Date().toISOString(),
    };

    db.analytics_events.push(newEvent);
    if (db.analytics_events.length > 2000) {
      db.analytics_events = db.analytics_events.slice(-2000);
    }
    saveToFile('analytics_events.json', db.analytics_events);

    if (supabaseClient) {
      try {
        await supabaseClient.from('analytics_events').insert([newEvent]);
      } catch {}
    }

    res.json({ success: true });
  } catch {
    res.json({ success: false });
  }
});

app.get('/api/admin/analytics', requireAdmin, async (_req: Request, res: Response) => {
  try {
    let events = db.analytics_events || [];
    if (supabaseClient) {
      try {
        const { data } = await supabaseClient.from('analytics_events').select('*').limit(5000);
        if (data && data.length > 0) events = data;
      } catch {}
    }

    let views = 0;
    let add_to_cart = 0;
    let checkout_started = 0;
    let orders_completed = db.orders.length;

    const productViews: Record<string, { name: string; count: number }> = {};
    const productCarted: Record<string, { name: string; count: number }> = {};

    events.forEach((ev: any) => {
      const type = ev.event_type;
      if (type === 'view_product') {
        views++;
        if (ev.product_id) {
          const name = ev.product_name || ev.metadata?.name || 'منتج';
          if (!productViews[ev.product_id]) productViews[ev.product_id] = { name, count: 0 };
          productViews[ev.product_id].count++;
        }
      } else if (type === 'add_to_cart') {
        add_to_cart++;
        if (ev.product_id) {
          const name = ev.product_name || ev.metadata?.name || 'منتج';
          if (!productCarted[ev.product_id]) productCarted[ev.product_id] = { name, count: 0 };
          productCarted[ev.product_id].count++;
        }
      } else if (type === 'checkout_started') {
        checkout_started++;
      } else if (type === 'order_completed') {
        orders_completed++;
      }
    });

    const abandoned_checkouts_count = db.abandoned_checkouts ? db.abandoned_checkouts.length : 0;
    const abandonment_rate =
      checkout_started + abandoned_checkouts_count > 0
        ? Math.round((abandoned_checkouts_count / (checkout_started + abandoned_checkouts_count)) * 100)
        : 0;

    const cart_conversion_rate = views > 0 ? Math.round((add_to_cart / views) * 100) : 0;
    const checkout_conversion_rate = add_to_cart > 0 ? Math.round((checkout_started / add_to_cart) * 100) : 0;
    const order_conversion_rate = checkout_started > 0 ? Math.round((orders_completed / checkout_started) * 100) : 0;
    const overall_conversion_rate = views > 0 ? Math.round((orders_completed / views) * 100) : 0;

    const top_viewed = Object.entries(productViews)
      .map(([product_id, { name, count }]) => ({ product_id, name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    const top_carted = Object.entries(productCarted)
      .map(([product_id, { name, count }]) => ({ product_id, name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    res.json({
      views,
      add_to_cart,
      checkout_started,
      orders_completed,
      cart_conversion_rate,
      checkout_conversion_rate,
      order_conversion_rate,
      overall_conversion_rate,
      abandoned_checkouts_count,
      abandonment_rate,
      top_viewed,
      top_carted,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'فشل جلب التحليلات' });
  }
});

// ==============================================================================
// Checkout Abandonment
// ==============================================================================

app.post('/api/checkout/start', async (req: Request, res: Response) => {
  if (!enforcePublicRateLimit(req, res, 'checkout-start', 30, 10 * 60 * 1000)) return;
  try {
    const { session_id, items_count, subtotal, customer_name, phone } = req.body;
    const record = {
      id: `ab_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      session_id: session_id || null,
      items_count: Number(items_count) || 1,
      subtotal: Number(subtotal) || 0,
      customer_name: customer_name || '',
      phone: phone || '',
      status: 'abandoned',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    db.abandoned_checkouts.unshift(record);
    if (db.abandoned_checkouts.length > 500) {
      db.abandoned_checkouts = db.abandoned_checkouts.slice(0, 500);
    }

    // Persist abandoned checkouts in Supabase because Vercel's filesystem is read-only.
    if (supabaseClient) {
      try {
        const { data, error } = await supabaseClient
          .from('abandoned_checkouts')
          .insert([{
            session_id: record.session_id,
            items_count: record.items_count,
            subtotal: record.subtotal,
            customer_name: record.customer_name,
            phone: record.phone,
            status: record.status,
            created_at: record.created_at,
            updated_at: record.updated_at,
          }])
          .select('*')
          .single();

        if (error) {
          console.warn('[Checkout] Supabase abandoned-checkout insert failed:', error.message);
        } else if (data) {
          record.id = data.id;
        }
      } catch (err: any) {
        console.warn('[Checkout] Supabase abandoned-checkout insert error:', err?.message || err);
      }
    } else {
      saveToFile('abandoned_checkouts.json', db.abandoned_checkouts);
    }

    res.json({ success: true, id: record.id });
  } catch {
    res.json({ success: false });
  }
});

app.get('/api/admin/abandoned-checkouts', requireAdmin, async (_req: Request, res: Response) => {
  if (supabaseClient) {
    try {
      const { data, error } = await supabaseClient
        .from('abandoned_checkouts')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(500);

      if (!error && Array.isArray(data)) {
        return res.json(data);
      }
      if (error) {
        console.warn('[Checkout] Supabase abandoned-checkout query failed:', error.message);
      }
    } catch (err: any) {
      console.warn('[Checkout] Supabase abandoned-checkout query error:', err?.message || err);
    }
  }

  return res.json(db.abandoned_checkouts || []);
});

// ==============================================================================
// Coupons Management & Validation
// ==============================================================================

app.post('/api/coupons/validate', async (req: Request, res: Response) => {
  // Without a cap this endpoint is a code-enumeration oracle.
  if (!enforcePublicRateLimit(req, res, 'coupon-validate', 15, 10 * 60 * 1000)) return;
  try {
    // Prices are already at the supplier floor while a sale runs, so a coupon
    // would take the order below cost. The block follows the sale window and
    // lifts by itself when the sale ends.
    const runningSale = await getLiveSale();
    if (runningSale) {
      return res.json({
        valid: false,
        error: 'الكوبونات متوقفة أثناء عرض نهاية العام، والأسعار بالفعل بأقل سعر. تقدر تستخدم الكوبون بعد انتهاء العرض.',
        sale_active: true,
      });
    }

    const { code, subtotal, phone } = req.body;
    if (!code || typeof code !== 'string') {
      return res.json({ valid: false, error: 'يرجى إدخال كود الكوبون' });
    }

    const cleanCode = code.trim().toUpperCase();
    const cleanSubtotal = Number(subtotal) || 0;

    let coupon = db.coupons.find((c: any) => c.code && c.code.toUpperCase() === cleanCode);
    if (supabaseClient) {
      try {
        const { data } = await supabaseClient.from('coupons').select('*').ilike('code', cleanCode).maybeSingle();
        if (data) coupon = data;
      } catch {}
    }

    if (!coupon) {
      return res.json({ valid: false, error: 'كود الكوبون غير صحيح' });
    }

    if (coupon.is_active === false) {
      return res.json({ valid: false, error: 'هذا الكوبون غير مفعّل حالياً' });
    }

    if (coupon.expires_at && new Date(coupon.expires_at).getTime() < Date.now()) {
      return res.json({ valid: false, error: 'عذراً، هذا الكوبون منتهي الصلاحية' });
    }

    const maxUsesTotal = coupon.usage_limit || coupon.max_uses;
    if (maxUsesTotal && coupon.used_count >= maxUsesTotal) {
      return res.json({ valid: false, error: 'وصل هذا الكوبون للحد الأقصى من مرات الاستخدام' });
    }

    if (coupon.min_order_amount && cleanSubtotal < coupon.min_order_amount) {
      return res.json({
        valid: false,
        error: `الحد الأدنى لتفعيل هذا الكوبون هو ${coupon.min_order_amount} ج.م`,
      });
    }

    // Check max uses per customer if phone is provided
    if (coupon.max_uses_per_customer && coupon.max_uses_per_customer > 0 && phone) {
      const normPhone = normalizePhone(phone);
      if (normPhone) {
        const orders = await getAuthoritativeOrders(db, supabaseClient, saveToFile);
        const customerCouponUses = orders.filter((o) => {
          const isMatchPhone = normalizePhone(o.phone) === normPhone;
          const isSameCoupon = o.coupon_code && o.coupon_code.toUpperCase() === cleanCode;
          const isApplied = Number(o.discount_amount) > 0;
          const notCancelled = o.status !== 'cancelled';
          return isMatchPhone && isSameCoupon && isApplied && notCancelled;
        }).length;

        if (customerCouponUses >= Number(coupon.max_uses_per_customer)) {
          return res.json({
            valid: false,
            error: `لقد استنفدت الحد الأقصى المسموح به لاستخدام هذا الكوبون (${coupon.max_uses_per_customer} ${coupon.max_uses_per_customer === 1 ? 'مرة واحدة' : 'مرات'} لكل عميل)`,
          });
        }
      }
    }

    let discount_amount = 0;
    if (coupon.discount_type === 'percentage') {
      discount_amount = Math.round((cleanSubtotal * Number(coupon.discount_value)) / 100);
    } else {
      discount_amount = Math.min(Number(coupon.discount_value), cleanSubtotal);
    }

    res.json({
      valid: true,
      coupon: {
        id: coupon.id,
        code: coupon.code,
        discount_type: coupon.discount_type,
        discount_value: coupon.discount_value,
        max_uses_per_customer: coupon.max_uses_per_customer,
      },
      discount_amount,
      final_total: Math.max(0, cleanSubtotal - discount_amount),
    });
  } catch (err: any) {
    res.json({ valid: false, error: err.message || 'خطأ أثناء التحقق من الكوبون' });
  }
});

app.get('/api/admin/coupons', requireAdmin, async (_req: Request, res: Response) => {
  try {
    if (supabaseClient) {
      try {
        const { data, error } = await supabaseClient.from('coupons').select('*').order('created_at', { ascending: false });
        if (!error && data) return res.json(data);
      } catch {}
    }
    res.json(db.coupons || []);
  } catch {
    res.json(db.coupons || []);
  }
});

app.post('/api/admin/coupons', requireAdmin, async (req: Request, res: Response) => {
  try {
    const payload = req.body;
    const newCoupon = {
      id: `cpn_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      code: String(payload.code || '').trim().toUpperCase(),
      discount_type: payload.discount_type || 'percentage',
      discount_value: Number(payload.discount_value) || 10,
      min_order_amount: payload.min_order_amount ? Number(payload.min_order_amount) : null,
      expires_at: payload.expires_at || null,
      usage_limit: payload.usage_limit || payload.max_uses ? Number(payload.usage_limit || payload.max_uses) : null,
      max_uses_per_customer: payload.max_uses_per_customer ? Number(payload.max_uses_per_customer) : null,
      used_count: 0,
      is_active: payload.is_active !== false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    if (supabaseClient) {
      try {
        const { data, error } = await supabaseClient.from('coupons').insert([newCoupon]).select().single();
        if (!error && data) {
          db.coupons.unshift(data);
          saveToFile('coupons.json', db.coupons);
          return res.json(data);
        }
      } catch {}
    }

    db.coupons.unshift(newCoupon);
    saveToFile('coupons.json', db.coupons);
    res.json(newCoupon);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'فشل إنشاء الكوبون' });
  }
});

app.patch('/api/admin/coupons/:id', requireAdmin, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const updates = { ...req.body, updated_at: new Date().toISOString() };
    if (updates.code) updates.code = String(updates.code).trim().toUpperCase();
    if (updates.max_uses !== undefined && updates.usage_limit === undefined) {
      updates.usage_limit = updates.max_uses;
    }

    if (supabaseClient) {
      try {
        const { data, error } = await supabaseClient.from('coupons').update(updates).eq('id', id).select().single();
        if (!error && data) {
          const idx = db.coupons.findIndex((c: any) => c.id === id);
          if (idx !== -1) db.coupons[idx] = data;
          saveToFile('coupons.json', db.coupons);
          return res.json(data);
        }
      } catch {}
    }

    const idx = db.coupons.findIndex((c: any) => c.id === id);
    if (idx !== -1) {
      db.coupons[idx] = { ...db.coupons[idx], ...updates };
      saveToFile('coupons.json', db.coupons);
      return res.json(db.coupons[idx]);
    }
    res.status(404).json({ error: 'الكوبون غير موجود' });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'فشل تحديث الكوبون' });
  }
});

app.delete('/api/admin/coupons/:id', requireAdmin, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    if (supabaseClient) {
      try {
        await supabaseClient.from('coupons').delete().eq('id', id);
      } catch {}
    }
    db.coupons = db.coupons.filter((c: any) => c.id !== id);
    saveToFile('coupons.json', db.coupons);
    res.json({ success: true, message: 'تم حذف الكوبون بنجاح' });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'فشل حذف الكوبون' });
  }
});

// ==============================================================================
// Customer Order Tracking
// ==============================================================================
app.get('/api/account/orders', async (req: Request, res: Response) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ') || !supabaseClient) {
    return res.status(401).json({ error: 'سجل الدخول عشان تشوف طلباتك.' });
  }
  const token = authHeader.slice(7).trim();
  try {
    const { data: { user }, error: authError } = await supabaseClient.auth.getUser(token);
    if (authError || !user) {
      return res.status(401).json({ error: 'جلسة الدخول غير صالحة. سجل الدخول من جديد.' });
    }

    // A banned account is refused here, not only in the UI.
    // Order history is keyed by user_id only. A phone number is not an identity:
    // matching on it would let one customer read another customer's orders.
    const { data: byUser } = await supabaseClient
      .from('orders')
      .select('order_number, status, total, created_at, order_items(quantity)')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(50);

    const rows = byUser || [];

    return res.json({
      orders: rows.map((order: any) => ({
        order_number: order.order_number,
        status: order.status,
        total: Number(order.total) || 0,
        created_at: order.created_at,
        items: (order.order_items || []).reduce((sum: number, item: any) => sum + (Number(item.quantity) || 0), 0),
      })),
    });
  } catch (error: any) {
    console.error('[Account Orders] Failed:', error?.message || error);
    return res.status(500).json({ error: 'تعذر تحميل طلباتك حاليًا.' });
  }
});

app.post('/api/orders/track', async (req: Request, res: Response) => {
  if (!enforcePublicRateLimit(req, res, 'order-track', 30, 10 * 60 * 1000)) return;
  try {
    const { order_number, phone } = req.body;
    if (!order_number || !phone) {
      return res.status(400).json({ error: 'يرجى إدخال رقم الطلب ورقم الهاتف' });
    }

    const cleanNum = String(order_number).trim().toUpperCase();
    const normalizeEgyptianMobile = (value: unknown): string | null => {
      let digits = String(value ?? '').replace(/\D/g, '');

      if (digits.startsWith('20')) {
        digits = digits.slice(2);
      } else if (digits.startsWith('0')) {
        digits = digits.slice(1);
      }

      return /^1[0125]\d{8}$/.test(digits) ? digits : null;
    };
    const cleanPhone = normalizeEgyptianMobile(phone);

    if (!cleanPhone) {
      return res.status(400).json({
        error: 'يرجى إدخال رقم هاتف مصري صحيح مسجل في الطلب.',
      });
    }

    let matchedOrder: any = null;

    if (supabaseClient) {
      try {
        const { data, error } = await supabaseClient
          .from('orders')
          .select('*, order_items(*)')
          .eq('order_number', cleanNum)
          .maybeSingle();

        if (error) {
          console.error('[Order Tracking] Supabase lookup failed:', error.message);
          return res.status(503).json({
            error: 'تعذر التحقق من الطلب حاليًا. حاول مرة أخرى بعد قليل.',
          });
        }

        if (data && normalizeEgyptianMobile(data.phone) === cleanPhone) {
          matchedOrder = data;
        }
      } catch (lookupError) {
        console.error('[Order Tracking] Supabase lookup failed:', lookupError);
        return res.status(503).json({
          error: 'تعذر التحقق من الطلب حاليًا. حاول مرة أخرى بعد قليل.',
        });
      }
    } else {
      const local = db.orders.find((o) => o.order_number.toUpperCase() === cleanNum);
      if (local && normalizeEgyptianMobile(local.phone) === cleanPhone) {
        const items = db.order_items.filter((it) => it.order_id === local.id);
        matchedOrder = { ...local, order_items: items };
      }
    }

    if (!matchedOrder) {
      return res.status(404).json({ error: 'لم يتم العثور على طلب مطابق لرقم الطلب ورقم الهاتف المدخلين' });
    }

    return res.json({
      success: true,
      order: {
        id: matchedOrder.id,
        order_number: matchedOrder.order_number,
        status: matchedOrder.status,
        created_at: matchedOrder.created_at,
        customer_name: matchedOrder.customer_name,
        governorate: matchedOrder.governorate,
        city: matchedOrder.city,
        address: matchedOrder.address,
        subtotal: matchedOrder.subtotal,
        shipping_fee: matchedOrder.shipping_fee,
        discount_amount: matchedOrder.discount_amount || 0,
        coupon_code: matchedOrder.coupon_code || null,
        total: matchedOrder.total,
        items: (matchedOrder.order_items || []).map((it: any) => ({
          id: it.id,
          product_name: it.product_name_snapshot || it.product_name,
          color: it.color,
          size: it.size,
          quantity: it.quantity,
          unit_price: it.unit_price,
          total_price: it.line_total ?? it.total_price,
        })),
      },
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'حدث خطأ أثناء تتبع الطلب' });
  }
});

// ==============================================================================
// ==============================================================================
// System Health
// ==============================================================================

app.get(
  '/api/health',
  (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      brand: 'Outfit Zone',
      supabaseConnected:
        hasSupabase,
      supabaseUrlConfigured:
        Boolean(
          supabaseUrl
        ),
      telegramConfigured:
        Boolean(
          process.env.TELEGRAM_BOT_TOKEN?.trim() &&
          process.env.TELEGRAM_CHAT_ID?.trim()
        ),
      timestamp:
        new Date().toISOString(),
    });
  }
);

// ==============================================================================
// Scheduled Telegram Daily Sales Report (Vercel Cron)
// ==============================================================================
app.get('/api/cron/daily-report', async (req: Request, res: Response) => {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const authorization = req.headers.authorization || '';
  if (!cronSecret || authorization !== `Bearer ${cronSecret}`) {
    return res.status(401).json({ error: 'Unauthorized.' });
  }

  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = process.env.TELEGRAM_CHAT_ID?.trim();
  if (!botToken || !chatId) {
    return res.status(503).json({ error: 'Telegram bot configuration is missing.' });
  }

  try {
    const [orders, customers] = await Promise.all([
      getAuthoritativeOrders(db, supabaseClient, saveToFile),
      getAuthoritativeCustomers(db, supabaseClient, saveToFile),
    ]);
    const report = buildDailyReport(orders, customers);
    const result = await telegramSendMessage(chatId, report.text, report.replyMarkup);
    if (!result?.ok) {
      return res.status(502).json({ error: 'Telegram could not deliver the daily report.' });
    }
    return res.status(200).json({ ok: true, report: 'daily-sales', orderCount: orders.length });
  } catch (error: any) {
    console.error('[Telegram Daily Report] Failed:', error?.message || error);
    return res.status(500).json({ error: 'Could not generate daily report.' });
  }
});

// ==============================================================================
// Telegram Webhook & Customer Management Routes
// ==============================================================================

function getTelegramWebhookSecret(): string {
  if (process.env.TELEGRAM_WEBHOOK_SECRET?.trim()) {
    return process.env.TELEGRAM_WEBHOOK_SECRET.trim();
  }
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim() || 'outfit_zone_secret';
  return crypto.createHash('sha256').update(`${botToken}-telegram-webhook-token`).digest('hex');
}

app.post(
  ['/api/telegram-webhook', '/api/telegram/webhook'],
  async (req: Request, res: Response) => {
    const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
    if (botToken) {
      const expectedSecret = getTelegramWebhookSecret();
      const incomingSecret = req.headers['x-telegram-bot-api-secret-token'];
      if (!incomingSecret || incomingSecret !== expectedSecret) {
        return res.status(401).json({ error: 'Unauthorized webhook request.' });
      }
    }

    try {
      const update = req.body;

      // Repair Telegram's persisted update subscription when the admin opens the orders list.
      // Telegram keeps the previous allowed_updates value unless setWebhook is called again.
      const messageText = String(update?.message?.text || '').trim();
      if (botToken && /^\/(?:طلبات|orders)(?:@\w+)?(?:\s|$)/i.test(messageText)) {
        try {
          const webhookUrl = SITE_URL + '/api/telegram-webhook';
          const webhookResult = await fetch(`https://api.telegram.org/bot${botToken}/setWebhook`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              url: webhookUrl,
              secret_token: getTelegramWebhookSecret(),
              drop_pending_updates: false,
              allowed_updates: ['message', 'callback_query'],
            }),
          }).then((r) => r.json());
          console.log('[Telegram Webhook] Orders command refreshed callback subscription:', webhookResult?.ok === true);
        } catch (webhookRepairError: any) {
          console.error('[Telegram Webhook] Could not refresh callback subscription:', webhookRepairError?.message || webhookRepairError);
        }
      }

      if (update) {
        await handleTelegramUpdate(update, db, supabaseClient, saveToFile);
      }
    } catch (err) {
      console.error('[Telegram Webhook] Error processing update:', err);
    } finally {
      if (!res.headersSent) {
        res.status(200).json({ ok: true });
      }
    }
  }
);

app.get(
  '/api/telegram/webhook-info',
  requireAdmin,
  async (_req: Request, res: Response) => {
    const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
    if (!botToken) {
      return res.status(400).json({
        error: 'TELEGRAM_BOT_TOKEN is not configured.',
      });
    }

    try {
      const [meRes, whRes, customers] = await Promise.all([
        fetch(`https://api.telegram.org/bot${botToken}/getMe`).then((r) => r.json()),
        fetch(`https://api.telegram.org/bot${botToken}/getWebhookInfo`).then((r) => r.json()),
        getAuthoritativeCustomers(db, supabaseClient, saveToFile),
      ]);

      res.json({
        bot: meRes,
        webhook: whRes,
        hasConfiguredAdmins: getTelegramAdminUserIds().length > 0,
        customersCount: customers.length,
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  }
);

app.post(
  '/api/telegram/set-webhook',
  requireAdmin,
  async (req: Request, res: Response) => {
    const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
    if (!botToken) {
      return res.status(400).json({
        error: 'TELEGRAM_BOT_TOKEN is not configured.',
      });
    }

    const { url } = req.body;
    if (!url) {
      return res.status(400).json({
        error: 'url is required in request body.',
      });
    }

    try {
      const secretToken = getTelegramWebhookSecret();
      const response = await fetch(`https://api.telegram.org/bot${botToken}/setWebhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url,
          secret_token: secretToken,
          drop_pending_updates: false,
          allowed_updates: ['message', 'callback_query'],
        }),
      }).then((r) => r.json());

      res.json(response);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  }
);

// Admin Customer Management API endpoints
app.get(
  '/api/admin/customers',
  requireAdmin,
  async (_req: Request, res: Response) => {
    try {
      const [customers, orders] = await Promise.all([
        getAuthoritativeCustomers(db, supabaseClient, saveToFile),
        getAuthoritativeOrders(db, supabaseClient, saveToFile),
      ]);
      const customersWithStats = customers.map((c) => {
        const matchingOrders = orders.filter(
          (o) =>
            (o as any).customer_id === c.id ||
            (c.normalized_phone && normalizePhone(o.phone) === c.normalized_phone) ||
            (c.original_phone && o.phone === c.original_phone)
        );
        return {
          ...c,
          actual_orders_count: matchingOrders.length,
        };
      });

      res.json({
        total: customersWithStats.length,
        customers: customersWithStats,
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  }
);

app.get(
  '/api/admin/customers/:identifier',
  requireAdmin,
  async (req: Request, res: Response) => {
    const { identifier } = req.params;
    const normalized = normalizePhone(identifier);

    const [customers, orders] = await Promise.all([
      getAuthoritativeCustomers(db, supabaseClient, saveToFile),
      getAuthoritativeOrders(db, supabaseClient, saveToFile),
    ]);
    const customer = customers.find(
      (c) =>
        c.id === identifier ||
        c.normalized_phone === normalized ||
        c.original_phone === identifier
    );

    if (!customer) {
      return res.status(404).json({ error: 'العميل غير موجود' });
    }

    const customerOrders = orders.filter(
      (o) =>
        (o as any).customer_id === customer.id ||
        (customer.normalized_phone && normalizePhone(o.phone) === customer.normalized_phone) ||
        (customer.original_phone && o.phone === customer.original_phone)
    );

    res.json({
      customer: {
        ...customer,
        order_count: customerOrders.length,
      },
      orders: customerOrders,
    });
  }
);

app.delete(
  '/api/admin/customers/:id',
  requireAdmin,
  async (req: Request, res: Response) => {
    const { id } = req.params;
    try {
      await deleteCustomerAuthoritative(id, db, supabaseClient, saveToFile);
      res.json({
        success: true,
        message: 'تم حذف العميل بنجاح.',
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'فشل حذف العميل' });
    }
  }
);

// ==============================================================================
// Vite Dev Server / Static Hosting
// ==============================================================================

// Routes the React app resolves on the client. Anything else is a real 404:
// answering unknown paths with the SPA shell and a 200 is a soft 404, which makes
// Google treat junk URLs as pages and spend crawl budget on them.
const STOREFRONT_ROUTE_PATTERNS: RegExp[] = [
  /^\/$/,
  /^\/products\/?$/,
  /^\/products\/[^/]+\/?$/,
  /^\/category\/[^/]+\/?$/,
  /^\/guides\/?$/,
  /^\/guides\/[^/]+\/?$/,
  /^\/size-calculator\/?$/,
  /^\/cart\/?$/,
  /^\/checkout\/?$/,
  /^\/order-success\/[^/]+\/?$/,
  /^\/about\/?$/,
  /^\/contact\/?$/,
  /^\/policies\/(returns|shipping|exchange)\/?$/,
  /^\/track\/?$/,
  /^\/account(\/(login|register|forgot|reset))?\/?$/,
  /^\/admin(\/.*)?$/,
];

function sendNotFoundPage(res: Response) {
  res.status(404);
  res.setHeader('X-Robots-Tag', 'noindex');

  const notFoundPage = path.join(__dirname, 'dist', '404.html');
  if (fs.existsSync(notFoundPage)) {
    return res.sendFile(notFoundPage);
  }

  return res.type('text/plain').send('404 — الصفحة غير موجودة | Page not found');
}

function isStorefrontRoute(requestPath: string): boolean {
  const pathname =
    requestPath.length > 1 && requestPath.endsWith('/')
      ? requestPath.slice(0, -1)
      : requestPath;

  return STOREFRONT_ROUTE_PATTERNS.some((pattern) => pattern.test(pathname));
}

async function startServer() {
  if (!isProduction) {
    const { createServer } =
      await import('vite');

    const vite =
      await createServer({
        server: {
          middlewareMode: true,
        },
        appType: 'spa',
      });

    app.use(
      vite.middlewares
    );
  } else {
    app.use(
      express.static(
        path.join(__dirname, 'dist'),
        {
          maxAge: '1y',
          immutable: true,
          etag: true,
          lastModified: true,
          setHeaders: (res, filePath) => {
            const isHashedAsset =
              filePath.includes(`${path.sep}assets${path.sep}`) &&
              /-[A-Za-z0-9_-]{8,}\.(?:js|css|woff2?|png|jpe?g|webp|avif|svg)$/i.test(path.basename(filePath));

            if (isHashedAsset) {
              res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            } else {
              res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
            }
          },
        }
      )
    );

    app.get(
      '*',
      (req: Request, res: Response) => {
        if (isStorefrontRoute(req.path)) {
          return res.sendFile(
            path.join(
              __dirname,
              'dist',
              'index.html'
            )
          );
        }

        // Unknown path: a real 404 status with the not-found page, never the
        // storefront shell. noindex keeps any stray crawler hit out of the index.
        return sendNotFoundPage(res);
      }
    );
  }

  // On Vercel the exported app is invoked per request; binding a port is only for
  // local development and self-hosted production.
  if (!process.env.VERCEL) {
    app.listen(
      PORT,
      () => {
        console.log(
          `[Outfit Zone] Server running on port ${PORT} (Production: ${isProduction})`
        );
      }
    );
  }
}

startServer();

export default app;

// ==============================================================================
 // Telegram Order Notifications
 // ==============================================================================

async function sendTelegramOrderNotification(order: {
  order_number: string;
  customer_name: string;
  phone: string;
  governorate: string;
  city: string;
  address: string;
  notes?: string | null;
  subtotal: number;
  discount_amount?: number;
  coupon_code?: string | null;
  shipping_fee: number;
  total: number;
  items?: any[];
}): Promise<boolean> {
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = process.env.TELEGRAM_CHAT_ID?.trim();

  if (!botToken || !chatId) {
    console.error(
      '[Telegram] Order notification failed: TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID is missing.'
    );
    return false;
  }

  const itemsText = (order.items || [])
    .map((item: any) => {
      const productName = item.product_name || item.product_name_snapshot || item.name || 'منتج Outfit Zone';
      const category = item.category_name || item.category || 'ملابس ستريت وير';
      const color = item.color || '-';
      const size = item.size || '-';
      const quantity = Number(item.quantity) || 1;
      const unitPrice = Number(item.unit_price) || 0;
      const lineTotal = Number(item.line_total) || unitPrice * quantity;

      return [
        `• ${productName}`,
        `  القسم: ${category}`,
        `  اللون: ${color}`,
        `  المقاس: ${size}`,
        `  الكمية: ${quantity}`,
        `  السعر: ${unitPrice} جنيه`,
        `  الإجمالي: ${lineTotal} جنيه`,
      ].join('\n');
    })
    .join('\n\n');

  const hasCoupon = Boolean(order.coupon_code && Number(order.discount_amount) > 0);
  const message = [
    '🔔 طلب جديد - Outfit Zone',
    '',
    `📦 رقم الطلب: ${order.order_number}`,
    '',
    `👤 العميل: ${order.customer_name}`,
    `📱 الهاتف: ${order.phone}`,
    `📍 المحافظة: ${order.governorate}`,
    `🏙️ المدينة: ${order.city}`,
    `🏠 العنوان: ${order.address}`,
    order.notes ? `📝 ملاحظات: ${order.notes}` : null,
    '',
    '🛍️ المنتجات:',
    itemsText || 'لا توجد تفاصيل منتجات متاحة.',
    '',
    hasCoupon
      ? [
          '🎟️ تفاصيل الكوبون والخصم:',
          `• كود الكوبون: ${order.coupon_code}`,
          `• قيمة الخصم: -${Number(order.discount_amount).toFixed(2)} جنيه`,
          `• الإجمالي قبل الخصم: ${Number(order.subtotal).toFixed(2)} جنيه`,
          `• الإجمالي بعد الخصم: ${Math.max(0, Number(order.subtotal) - Number(order.discount_amount)).toFixed(2)} جنيه`,
          '',
          `🚚 مصاريف الشحن: ${Number(order.shipping_fee).toFixed(2)} جنيه`,
          `💵 الإجمالي النهائي: ${Number(order.total).toFixed(2)} جنيه`,
        ].join('\n')
      : [
          `💰 المجموع: ${Number(order.subtotal).toFixed(2)} جنيه`,
          `🚚 مصاريف الشحن: ${Number(order.shipping_fee).toFixed(2)} جنيه`,
          `💵 الإجمالي النهائي: ${Number(order.total).toFixed(2)} جنيه`,
        ].join('\n'),
    '',
    '💳 الدفع: عند الاستلام',
    '⏳ الحالة: قيد المراجعة',
  ].filter(Boolean).join('\n');

  const replyMarkup = {
    inline_keyboard: [
      [
        { text: '🆕 جديد', callback_data: `os:${order.order_number}:pending` },
        { text: '📦 تجهيز', callback_data: `os:${order.order_number}:confirmed` },
        { text: '🚚 شحن', callback_data: `os:${order.order_number}:shipped` },
      ],
      [
        { text: '✅ تم التسليم', callback_data: `os:${order.order_number}:delivered` },
        { text: '❌ إلغاء', callback_data: `os:${order.order_number}:cancelled` },
        { text: '↩️ مرتجع', callback_data: `os:${order.order_number}:returned` },
      ],
    ],
  };

  const chunks: string[] = [];
  let remaining = message;
  const maxMessageLength = 3800;
  while (remaining.length > maxMessageLength) {
    let splitAt = remaining.lastIndexOf('\n', maxMessageLength);
    if (splitAt < maxMessageLength * 0.6) splitAt = maxMessageLength;
    chunks.push(remaining.slice(0, splitAt));
    remaining = remaining.slice(splitAt).trimStart();
  }
  if (remaining) chunks.push(remaining);

  try {
    const telegramUrl = `https://api.telegram.org/bot${botToken}/sendMessage`;

    for (let index = 0; index < chunks.length; index++) {
      const response = await fetch(telegramUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: chunks[index],
          ...(index === 0 ? { reply_markup: replyMarkup } : {}),
        }),
        signal: AbortSignal.timeout(10000),
      });

      const result: any = await response.json().catch(() => null);
      if (!response.ok || result?.ok !== true) {
        const reason = result?.description || response.statusText || 'Invalid Telegram API response';
        console.error(
          `[Telegram] Order notification failed for ${order.order_number} (HTTP ${response.status}): ${reason}`
        );
        return false;
      }
    }

    console.log(
      `[Telegram] Order notification delivered for ${order.order_number} (${chunks.length} message(s)).`
    );
    return true;
  } catch (error: any) {
    console.error(
      `[Telegram] Order notification failed for ${order.order_number}:`,
      error?.message || error
    );
    return false;
  }
}