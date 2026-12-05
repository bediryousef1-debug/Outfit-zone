import express, { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import crypto from 'crypto';
import sharp from 'sharp';
import { isIP } from 'node:net';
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

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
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
    '<meta property="og:image" content="' + escape(SITE_URL + '/og-image.svg') + '" />' +
    '<script type="application/ld+json">' + JSON.stringify({ '@context': 'https://schema.org', '@graph': [
      { '@type': 'Organization', '@id': SITE_URL + '/#organization', name: 'Outfit Zone', url: SITE_URL + '/' },
      { '@type': 'WebSite', '@id': SITE_URL + '/#website', name: 'Outfit Zone', url: SITE_URL + '/', publisher: { '@id': SITE_URL + '/#organization' } }
    ] }).replace(/</g, '\\u003c') + '</script></head><body><div id="root"></div></body></html>';
}


app.use(express.json({ limit: '1mb' }));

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
    shipping_fee: 65,
    whatsapp_number:
      process.env.VITE_WHATSAPP_NUMBER || '201012345678',
    phone_number: '01012345678',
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
    whatsapp_number: '201012345678',
    phone_number: '01012345678',
    facebook_url: 'https://facebook.com/outfitzone.eg',
    instagram_url: 'https://instagram.com/outfitzone.eg',
    tiktok_url: 'https://tiktok.com/@outfitzone.eg',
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

async function findAdminRecordForAuthUser(
  userId: string,
  email?: string | null
): Promise<{ record: any | null; failed: boolean }> {
  if (!supabaseClient || !supabaseServiceKey) {
    return { record: null, failed: true };
  }

  const { data: linkedAdmin, error: linkedError } = await supabaseClient
    .from('admin_users')
    .select('id, email, user_id')
    .eq('user_id', userId)
    .maybeSingle();

  if (linkedError) return { record: null, failed: true };
  if (linkedAdmin) return { record: linkedAdmin, failed: false };

  if (!email) return { record: null, failed: false };

  // Legacy email-only admin rows are accepted only while user_id is NULL.
  // Exact equality avoids wildcard matching through SQL ILIKE patterns.
  const { data: legacyAdmin, error: legacyError } = await supabaseClient
    .from('admin_users')
    .select('id, email, user_id')
    .eq('email', email.toLowerCase())
    .is('user_id', null)
    .maybeSingle();

  if (legacyError) return { record: null, failed: true };
  return { record: legacyAdmin || null, failed: false };
}

async function requireAdmin(
  req: Request,
  res: Response,
  next: express.NextFunction
) {
  res.setHeader('Cache-Control', 'no-store, private');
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

  if (!supabaseClient || !supabaseServiceKey) {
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

    const { record: adminRecord, failed: adminLookupFailed } =
      await findAdminRecordForAuthUser(user.id, user.email);

    if (adminLookupFailed) {
      console.error('[Admin Authorization] Admin lookup failed.');
      return res.status(503).json({ error: 'تعذر التحقق من صلاحيات الأدمن.' });
    }

    if (!adminRecord) {
      return res.status(403).json({
        error:
          'غير مصرح لك بالوصول إلى لوحة التحكم.',
      });
    }

    (req as any).adminUser =
      adminRecord;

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

        const { record: adminRecord, failed: adminLookupFailed } =
          await findAdminRecordForAuthUser(user.id, user.email);

        if (adminLookupFailed) {
          return res.status(503).json({
            error: 'تعذر التحقق من صلاحيات الأدمن.',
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
      return res.status(500).json({ error: 'تعذر تنفيذ العملية حاليًا.' });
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
      return res.status(500).json({ error: 'تعذر تنفيذ العملية حاليًا.' });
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
      return res.status(500).json({ error: 'تعذر تنفيذ العملية حاليًا.' });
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
      return res.status(500).json({ error: 'تعذر تنفيذ العملية حاليًا.' });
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
      return res.status(500).json({ error: 'تعذر تنفيذ العملية حاليًا.' });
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
          error: 'تعذر تنفيذ العملية حاليًا.',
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
      description: 'Outfit Zone متجر ملابس رجالي وشبابي في مصر متخصص في ستايل الستريت وير. اكتشف تيشيرتات Box Fit وOversized والبولو والقمصان المتاحة، مع الدفع عند الاستلام.',
    },
    '/products': {
      title: 'ملابس رجالي وستريت وير | تشكيلة Outfit Zone',
      description: 'تصفح ملابس Outfit Zone الرجالي والشبابي في مصر، واكتشف موديلات التيشيرتات والبولو والقمصان المتاحة بتصميمات ستريت وير.'
    },
    '/about': {
      title: 'قصتنا وعن البراند | Outfit Zone',
      description: 'تعرف على قصة Outfit Zone ورؤيتنا في تقديم ملابس ستريت وير رجالي بتصاميم عصرية.',
    },
    '/contact': {
      title: 'تواصل معنا | Outfit Zone',
      description: 'تواصل مع Outfit Zone للاستفسار عن المنتجات والمقاسات والطلبات.',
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
    let products: any[] = [];
    if (routePath === '/' || routePath === '/products') {
      if (supabaseClient) {
        const { data, error } = await supabaseClient
          .from('products')
          .select('id, name, slug, description, price, images:product_images(image_url, sort_order, is_primary)')
          .eq('is_active', true)
          .not('slug', 'is', null)
          .order('created_at', { ascending: false });
        if (error) {
          console.error('[SEO storefront HTML] Product query failed:', error.message);
          // Keep the public collection URL crawlable during a temporary catalog outage.
          // The client app can retry loading products; do not return a transient 503 to crawlers.
          products = [];
        } else {
          products = data || [];
        }
      } else {
        products = db.products
          .filter((product: any) => product.is_active !== false && product.slug)
          .map((product: any) => ({
            ...product,
            images: db.product_images.filter((image: any) => image.product_id === product.id),
          }));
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
      const image = rawImage
        ? widths
          ? siteUrl + '/optimized/' + baseName + '-480.webp'
          : (/^https?:\/\//i.test(rawImage) ? rawImage : new URL(rawImage, siteUrl).toString())
        : '';
      const srcSet = widths
        ? widths.map((width) => siteUrl + '/optimized/' + baseName + '-' + width + '.webp ' + width + 'w').join(', ')
        : '';
      const name = String(product.name || 'Outfit Zone');
      const href = '/products/' + encodeURIComponent(String(product.slug));
      const price = product.price === null || product.price === undefined || product.price === ''
    ? NaN
    : Number(product.price);
      return '<article class="oz-seo-product">' +
        (image ? '<a href="' + escapeHtml(href) + '"><img src="' + escapeHtml(image) +
          '"' + (srcSet ? ' srcset="' + escapeHtml(srcSet) + '" sizes="(max-width: 639px) 50vw, (max-width: 1023px) 33vw, 25vw"' : '') +
          ' alt="' + escapeHtml(name) + '" loading="lazy" decoding="async" width="320" height="429"></a>' : '') +
        '<h2><a href="' + escapeHtml(href) + '">' + escapeHtml(name) + '</a></h2>' +
        (Number.isFinite(price) ? '<p>' + escapeHtml(price.toLocaleString('en-EG')) + ' جنيه مصري</p>' : '') +
        '</article>';
    }).join('');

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
          : '<p><a href="/products">تصفح جميع المنتجات المتاحة</a></p>' +
            (productCards ? '<section aria-label="منتجات من المتجر">' + productCards + '</section>' : '')) +
        '</main>';
    } else {
      fallbackContent = '<main class="oz-seo-fallback" dir="rtl" lang="ar">' +
        '<h1>' + escapeHtml(page.title) + '</h1>' +
        '<p>' + escapeHtml(page.description) + '</p>' +
        '<p><a href="/products">تصفح المنتجات</a></p></main>';
    }

    let html: string;
    try {
      html = fs.readFileSync(path.join(__dirname, 'dist', 'index.html'), 'utf8');
    } catch (readError) {
      console.error('[SEO static metadata] Could not read dist/index.html; using embedded HTML shell:', readError);
      html = buildSeoHtmlShell(page.title, page.description, canonical);
    }
    const setMeta = (attribute: string, key: string, value: string) => {
      const tag = '<meta ' + attribute + '="' + key + '" content="' + escapeHtml(value) + '" />';
      const pattern = new RegExp('<meta\\s+' + attribute + '="' + key + '"[^>]*>', 'i');
      if (pattern.test(html)) html = html.replace(pattern, tag);
      else html = html.replace('</head>', '    ' + tag + '\n  </head>');
    };

    html = html.replace(/<title>[\s\S]*?<\/title>/i, '<title>' + escapeHtml(page.title) + '</title>');
    setMeta('name', 'description', page.description);
    setMeta('property', 'og:title', page.title);
    setMeta('property', 'og:description', page.description);
    setMeta('property', 'og:url', canonical);
    setMeta('property', 'og:image', SITE_URL + '/og-image.svg');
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
          itemListElement: products.map((product: any, index: number) => ({
            '@type': 'ListItem',
            position: index + 1,
            url: siteUrl + '/products/' + encodeURIComponent(String(product.slug)),
            name: String(product.name || 'Outfit Zone'),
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

  if (!product) return res.status(404).type('text/plain').send('Product not found');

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
  const title = name + ' | Outfit Zone';
  const imageRows = Array.isArray(product.images) ? [...product.images].sort((a: any, b: any) => {
    if (a.is_primary !== b.is_primary) return a.is_primary ? -1 : 1;
    return (a.sort_order ?? 0) - (b.sort_order ?? 0);
  }) : [];
  const imageValue = imageRows.map((item: any) => item.image_url).find((value: any) =>
    typeof value === 'string' && value.trim() && !value.trim().startsWith('data:')
  );
  const image = imageValue ? (/^https?:\/\//i.test(imageValue) ? imageValue : new URL(imageValue, siteUrl).toString()) : '';
  const price = Number(product.price);
  let stockKnown = false;
  let totalStock = 0;

  if (supabaseClient) {
    try {
      const { data: variants, error: variantsError } = await supabaseClient
        .from('product_variants')
        .select('stock_quantity')
        .eq('product_id', product.id);
      if (variantsError) throw variantsError;
      if (Array.isArray(variants)) {
        stockKnown = true;
        totalStock = variants.reduce((sum: number, variant: any) =>
          sum + Math.max(0, Number(variant.stock_quantity) || 0), 0);
      }
    } catch (variantsError) {
      console.error('[SEO product metadata] Could not read stock for structured data:', variantsError);
    }
  } else {
    const variants = db.product_variants.filter((item: any) => item.product_id === product.id);
    stockKnown = true;
    totalStock = variants.reduce((sum: number, variant: any) =>
      sum + Math.max(0, Number(variant.stock_quantity) || 0), 0);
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
  const jsonLd: Record<string, any> = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name,
    description,
    url: canonical,
    brand: { '@type': 'Brand', name: 'Outfit Zone' },
    offers: offer
  };
  if (image) jsonLd.image = [image];

  try {
    let html: string;
    try {
      html = fs.readFileSync(path.join(__dirname, 'dist', 'index.html'), 'utf8');
      html = html.replaceAll('https://outfitzone-eg.vercel.app', SITE_URL);
    } catch (readError) {
      console.error('[SEO product metadata] Could not read dist/index.html; using embedded HTML shell:', readError);
      html = buildSeoHtmlShell(title, description, canonical);
    }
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
    replaceMeta('property', 'og:image', image || SITE_URL + '/og-image.svg');
    replaceMeta('name', 'twitter:title', title);
    replaceMeta('name', 'twitter:description', description);
    replaceMeta('name', 'twitter:image', image || SITE_URL + '/og-image.svg');
    const canonicalTag = '<link rel="canonical" href="' + escapeHtml(canonical) + '" />';
    const canonicalStart = html.indexOf('<link rel="canonical"');
    if (canonicalStart >= 0) {
      const canonicalEnd = html.indexOf('>', canonicalStart);
      if (canonicalEnd >= 0) html = html.slice(0, canonicalStart) + canonicalTag + html.slice(canonicalEnd + 1);
    } else {
      html = html.replace('</head>', '    ' + canonicalTag + '\n  </head>');
    }
    html = html.replace('</head>', '    <script type="application/ld+json">' +
      JSON.stringify(jsonLd).replace(/</g, '\\u003c') + '</script>\n  </head>');

    const productImageHtml = image
      ? '<img src="' + escapeHtml(image) + '" alt="' + escapeHtml(name) +
        '" loading="eager" width="600" height="800">'
      : '';
    const productBodyHtml = '<main class="oz-seo-fallback" dir="rtl" lang="ar">' +
      '<nav aria-label="مسار التنقل"><a href="/">الرئيسية</a> / <a href="/products">المنتجات</a></nav>' +
      '<article>' + productImageHtml +
      '<h1>' + escapeHtml(name) + '</h1>' +
      '<p>' + escapeHtml(description) + '</p>' +
      (Number.isFinite(price) ? '<p>' + escapeHtml(price.toLocaleString('en-EG')) + ' جنيه مصري</p>' : '') +
      '<a href="/products">العودة إلى جميع المنتجات</a>' +
      '</article></main>';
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
 // Shared PostgreSQL-backed API rate limiting (works across Vercel instances)
 // ==============================================================================
function getTrustedClientIp(req: Request): string {
  // Vercel supplies x-real-ip at the platform boundary. Never trust arbitrary X-Forwarded-For.
  const platformIp = req.headers['x-real-ip'];
  if (process.env.VERCEL === '1' && typeof platformIp === 'string' && isIP(platformIp.trim())) {
    return platformIp.trim();
  }

  const socketIp = req.socket.remoteAddress || '';
  return isIP(socketIp) ? socketIp : 'unknown';
}

async function enforceSharedRateLimit(
  req: Request,
  res: Response,
  bucket: string,
  limit: number,
  windowSeconds: number,
  identity = '',
  identityOnly = false
): Promise<boolean> {
  if (!supabaseClient || !supabaseServiceKey) {
    res.status(503).json({ error: 'خدمة الحماية غير متاحة حاليًا.' });
    return false;
  }

  const ip = getTrustedClientIp(req);
  const subjectMaterial = identityOnly
    ? `${bucket}|identity:${identity.toLowerCase()}`
    : `${bucket}|ip:${ip}|identity:${identity.toLowerCase()}`;
  const subject = crypto
    .createHmac('sha256', supabaseServiceKey)
    .update(subjectMaterial)
    .digest('hex');

  try {
    const { data, error } = await supabaseClient.rpc('consume_api_rate_limit', {
      p_bucket: bucket,
      p_subject_hash: subject,
      p_limit: limit,
      p_window_seconds: windowSeconds,
    });

    if (error || !data || typeof data.allowed !== 'boolean') {
      console.error('[Rate Limit] Shared limiter unavailable.');
      res.status(503).json({ error: 'الخدمة مشغولة مؤقتًا. حاول مرة أخرى.' });
      return false;
    }

    if (!data.allowed) {
      const retryAfter = Math.max(1, Number(data.retry_after_seconds) || windowSeconds);
      res.setHeader('Retry-After', String(retryAfter));
      res.status(429).json({ error: 'تم تجاوز عدد الطلبات المسموح به. حاول مرة أخرى لاحقًا.' });
      return false;
    }

    return true;
  } catch {
    res.status(503).json({ error: 'الخدمة مشغولة مؤقتًا. حاول مرة أخرى.' });
    return false;
  }
}

// A shared baseline limit covers public APIs; sensitive routes add stricter buckets below.
app.use('/api', async (req: Request, res: Response, next: express.NextFunction) => {
  if (req.path === '/health') return next();
  if (await enforceSharedRateLimit(req, res, 'public-api', 120, 60)) return next();
});

app.post(
  '/api/admin/login',
  async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store, private');
    const { email, password } = req.body || {};

    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password || password.length > 256) {
      return res.status(400).json({
        authorized: false,
        error: 'يرجى إدخال البريد الإلكتروني وكلمة المرور.',
      });
    }

    const cleanEmail = email.toLowerCase().trim();
    if (cleanEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(401).json({ authorized: false, error: 'بيانات الدخول غير صحيحة أو غير مصرح لك بالوصول.' });
    }

    if (!(await enforceSharedRateLimit(req, res, 'admin-login-ip', 20, 900))) return;
    if (!(await enforceSharedRateLimit(req, res, 'admin-login-account', 8, 900, cleanEmail, true))) return;

    if (!supabaseAuthClient || !supabaseClient || !supabaseServiceKey) {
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
        return res.status(401).json({
          authorized: false,
          error: 'بيانات الدخول غير صحيحة أو غير مصرح لك بالوصول.',
        });
      }

      // 3. Verify admin authorization using shared service-role client
      const { record: adminRecord, failed: adminLookupFailed } =
        await findAdminRecordForAuthUser(authData.user.id, authData.user.email);

      if (adminLookupFailed) {
        console.error('[Admin Login] Admin verification lookup failed.');
        return res.status(503).json({
          authorized: false,
          error: 'تعذر التحقق من صلاحيات الدخول حاليًا.',
        });
      }

      if (!adminRecord) {
        return res.status(401).json({
          authorized: false,
          error: 'بيانات الدخول غير صحيحة أو غير مصرح لك بالوصول.',
        });
      }

      return res.json({
        authorized: true,
        email: adminRecord.email,
        token: authData.session.access_token,
        refresh_token: authData.session.refresh_token,
      });
    } catch (err: any) {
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

        const { record: adminRecord, failed: adminLookupFailed } =
          await findAdminRecordForAuthUser(user.id, user.email);

        if (adminLookupFailed) {
          return res.status(503).json({
            error: 'تعذر التحقق من صلاحيات الأدمن.',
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

    if (supabaseClient) {
      let query = supabaseClient
        .from('products')
        .select(
          '*, category:categories(*), images:product_images(*), variants:product_variants(*)'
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
      } = await query.order(
        'created_at',
        {
          ascending: false,
        }
      );

      if (error) {
        console.error(
          '[Products] Supabase error:',
          error
        );

        return res.status(500).json({
          error:
            'تعذر جلب المنتجات.',
        });
      }

      if (data) {
        const enriched =
          data.map((p: any) => ({
            ...p,
            images: (
              p.images || []
            ).sort(
              (
                a: any,
                b: any
              ) =>
                (a.sort_order ?? 0) -
                (b.sort_order ?? 0)
            ),
          }));

        return res.json(
          enriched
        );
      }
    }

    const products =
      db.products
        .filter(
          (p) =>
            includeInactive ||
            p.is_active
        )
        .map((product) => {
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

          return {
            ...product,
            category,
            images,
            variants,
          };
        });

    res.json(products);
  }
);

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
    res.setHeader('Cache-Control', 'no-store, private');
    if (!(await enforceSharedRateLimit(req, res, 'guest-orders-ip', 6, 600))) return;
    const submittedPhone = typeof req.body?.customer?.phone === 'string' ? normalizePhone(req.body.customer.phone) : '';
    if (submittedPhone && !(await enforceSharedRateLimit(req, res, 'guest-orders-phone', 5, 600, submittedPhone, true))) return;
    try {
      const body = req.body;
      const customer = body?.customer;
      const items = body?.items;
      const couponCode = typeof body?.coupon_code === 'string'
        ? body.coupon_code.trim().toUpperCase()
        : null;
      const idempotencyKey = req.get('Idempotency-Key')?.trim() || '';

      if (!customer || typeof customer !== 'object' || Array.isArray(customer)) {
        return res.status(400).json({ success: false, error: 'بيانات العميل غير صالحة.' });
      }

      const customerName = typeof customer.customer_name === 'string' ? customer.customer_name.trim() : '';
      const cleanPhone = normalizePhone(typeof customer.phone === 'string' ? customer.phone : '');
      const governorate = typeof customer.governorate === 'string' ? customer.governorate.trim() : '';
      const city = typeof customer.city === 'string' ? customer.city.trim() : '';
      const address = typeof customer.address === 'string' ? customer.address.trim() : '';
      const notes = typeof customer.notes === 'string' ? customer.notes.trim() : null;

      if (
        customerName.length < 3 || customerName.length > 100 ||
        !/^(010|011|012|015)[0-9]{8}$/.test(cleanPhone) ||
        governorate.length < 2 || governorate.length > 80 ||
        city.length < 2 || city.length > 100 ||
        address.length < 5 || address.length > 500 ||
        (notes !== null && notes.length > 500)
      ) {
        return res.status(400).json({ success: false, error: 'يرجى مراجعة بيانات العميل ورقم الهاتف.' });
      }

      if (
        !Array.isArray(items) ||
        items.length < 1 ||
        items.length > 30 ||
        items.some((item: any) =>
          !item || typeof item !== 'object' ||
          typeof item.variant_id !== 'string' ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(item.variant_id) ||
          !Number.isInteger(item.quantity) ||
          item.quantity < 1 || item.quantity > 99
        )
      ) {
        return res.status(400).json({ success: false, error: 'السلة غير صالحة. راجع المنتجات والكميات.' });
      }

      if (new Set(items.map((item: any) => item.variant_id.toLowerCase())).size !== items.length) {
        return res.status(400).json({ success: false, error: 'يوجد تكرار غير صالح لأحد المنتجات في السلة.' });
      }

      if (couponCode && (couponCode.length > 64 || !/^[A-Z0-9_-]+$/.test(couponCode))) {
        return res.status(400).json({ success: false, error: 'كود الخصم غير صالح.' });
      }

      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idempotencyKey)) {
        return res.status(400).json({ success: false, error: 'تعذر التحقق من الطلب. حدّث الصفحة وحاول مرة أخرى.' });
      }

      // Checkout must use the server-only service role and the single atomic PostgreSQL RPC.
      if (!supabaseClient || !supabaseServiceKey) {
        return res.status(503).json({ success: false, error: 'خدمة إتمام الطلب غير متاحة حاليًا.' });
      }

      const { data, error } = await supabaseClient.rpc('create_guest_order_atomic', {
        p_customer_name: customerName,
        p_phone: cleanPhone,
        p_governorate: governorate,
        p_city: city,
        p_address: address,
        p_notes: notes,
        p_items: items.map((item: any) => ({
          variant_id: item.variant_id,
          quantity: item.quantity,
        })),
        p_coupon_code: couponCode,
        p_idempotency_key: idempotencyKey,
        p_order_source: typeof body.order_source === 'string' && body.order_source.length <= 64
          ? body.order_source
          : 'Direct',
      });

      if (error || !data?.success) {
        const code = error?.message || '';
        if (code.includes('OZ_INSUFFICIENT_STOCK')) {
          return res.status(409).json({ success: false, error: 'عفوًا، الكمية المطلوبة لم تعد متاحة. راجع السلة وحاول مرة أخرى.' });
        }
        if (code.includes('OZ_PRODUCT_NOT_AVAILABLE') || code.includes('OZ_INVALID_CART_ITEM') || code.includes('OZ_DUPLICATE_VARIANT') || code.includes('OZ_INVALID_CART')) {
          return res.status(409).json({ success: false, error: 'بعض المنتجات أو المقاسات لم تعد متاحة أو أن السلة غير صالحة.' });
        }
        if (code.includes('OZ_COUPON_CUSTOMER_LIMIT')) {
          return res.status(400).json({ success: false, error: 'لقد استنفدت الحد الأقصى المسموح به لاستخدام هذا الكوبون لهذا الرقم.' });
        }
        if (code.includes('OZ_COUPON_INVALID')) {
          return res.status(400).json({ success: false, error: 'كود الخصم غير صالح أو منتهي الصلاحية أو لم تعد شروطه متاحة.' });
        }
        if (code.includes('OZ_SHIPPING_GOVERNORATE_UNAVAILABLE')) {
          return res.status(400).json({ success: false, error: 'تعذر حساب تكلفة الشحن لهذه المحافظة حاليًا.' });
        }
        if (code.includes('OZ_IDEMPOTENCY_CONFLICT')) {
          return res.status(409).json({ success: false, error: 'تغيرت بيانات الطلب أثناء إعادة المحاولة. أعد إرسال الطلب.' });
        }
        if (code.includes('OZ_INVALID_')) {
          return res.status(400).json({ success: false, error: 'بيانات الطلب غير صالحة. راجع بيانات العميل والسلة.' });
        }

        console.error('[Orders] Atomic checkout RPC failed:', code || 'unknown database error');
        return res.status(503).json({ success: false, error: 'تعذر حفظ الطلب بشكل آمن حاليًا. لم يتم تأكيد الطلب؛ حاول مرة أخرى بعد قليل.' });
      }

      const orderRecord: OrderRecord = {
        id: data.order_id,
        order_number: data.order_number,
        customer_name: customerName,
        phone: cleanPhone,
        governorate,
        city,
        address,
        notes,
        subtotal: Number(data.subtotal),
        shipping_fee: Number(data.shipping_fee),
        total: Number(data.total),
        discount_amount: Number(data.discount_amount) || 0,
        coupon_code: data.coupon_code || null,
        order_source: typeof body.order_source === 'string' ? body.order_source : 'Direct',
        status: 'pending',
        created_at: data.created_at || new Date().toISOString(),
        updated_at: data.created_at || new Date().toISOString(),
      };

      // Local cache only; Supabase is the durable source of truth.
      db.orders = [orderRecord, ...db.orders.filter((order) => order.id !== orderRecord.id)].slice(0, 500);

      // A replay returns the original order and must not send duplicate Telegram notifications.
      if (!data.idempotent_replay) {
        try {
          await recordCustomerFromOrder(
            {
              id: data.order_id,
              order_number: data.order_number,
              customer_name: customerName,
              phone: cleanPhone,
              created_at: orderRecord.created_at,
            },
            db,
            saveToFile,
            supabaseClient
          );
        } catch (customerErr) {
          console.warn('[Orders] Customer history sync failed after order creation.');
        }

        try {
          await sendTelegramOrderNotification({
            order_number: data.order_number,
            customer_name: customerName,
            phone: cleanPhone,
            governorate,
            city,
            address,
            notes,
            subtotal: Number(data.subtotal),
            discount_amount: Number(data.discount_amount) || 0,
            coupon_code: data.coupon_code || null,
            shipping_fee: Number(data.shipping_fee),
            total: Number(data.total),
            items: Array.isArray(data.items) ? data.items : [],
          });
        } catch {
          console.warn('[Orders] Telegram notification failed after order creation.');
        }
      }

      return res.json(data);
    } catch {
      return res.status(503).json({ success: false, error: 'تعذر إتمام الطلب حاليًا. حاول مرة أخرى بعد قليل.' });
    }
  }
);

// ==============================================================================
// Get Order Receipt
// ==============================================================================

app.get(
  '/api/orders/lookup/:orderNumber',
  async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store, private');
    if (!(await enforceSharedRateLimit(req, res, 'order-receipt-lookup', 20, 600))) return;
    const { orderNumber } = req.params;
    const token = typeof req.query.t === 'string' ? req.query.t.trim() : null;
    if (
      typeof orderNumber !== 'string' ||
      !/^[A-Za-z0-9-]{3,64}$/.test(orderNumber) ||
      (token !== null && !/^[0-9a-f]{48}$/i.test(token))
    ) {
      return res.status(400).json({ error: 'بيانات الوصول إلى الطلب غير صالحة.' });
    }

    // Check if caller has admin authorization via Bearer token
    let isCallerAdmin = false;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ') && supabaseClient) {
      try {
        const bearerToken = authHeader.slice(7).trim();
        const { data: userData } = await supabaseClient.auth.getUser(bearerToken);
        if (userData?.user?.id) {
          const { record: adminRecord, failed } = await findAdminRecordForAuthUser(
            userData.user.id,
            userData.user.email
          );
          isCallerAdmin = !failed && Boolean(adminRecord);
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
    const {
      status,
      search,
    } = req.query;

    let remoteOrders: any[] =
      [];

    if (supabaseClient) {
      try {
        let query =
          supabaseClient
            .from('orders')
            .select(
              '*, order_items(*)'
            )
            .order(
              'created_at',
              {
                ascending:
                  false,
              }
            );

        if (
          status &&
          status !== 'all'
        ) {
          query =
            query.eq(
              'status',
              status as string
            );
        }

        const {
          data,
          error,
        } = await query;

        if (
          !error &&
          data &&
          data.length > 0
        ) {
          remoteOrders =
            data;
        }
      } catch (err) {
        console.warn(
          'Supabase orders fetch warning:',
          err
        );
      }
    }

    const combinedMap =
      new Map<string, any>();

    for (const o of db.orders) {
      combinedMap.set(
        o.order_number,
        {
          ...o,
          order_items:
            db.order_items.filter(
              (item) =>
                item.order_id ===
                o.id
            ),
        }
      );
    }

    for (const ro of remoteOrders) {
      combinedMap.set(
        ro.order_number,
        ro
      );
    }

    let results =
      Array.from(
        combinedMap.values()
      );

    results.sort(
      (a, b) =>
        new Date(
          b.created_at
        ).getTime() -
        new Date(
          a.created_at
        ).getTime()
    );

    if (
      status &&
      status !== 'all'
    ) {
      results =
        results.filter(
          (o) =>
            o.status ===
            status
        );
    }

    if (search) {
      const term =
        (
          search as string
        )
          .toLowerCase()
          .trim();

      results =
        results.filter(
          (o) =>
            o.order_number
              ?.toLowerCase()
              .includes(term) ||
            o.customer_name
              ?.toLowerCase()
              .includes(term) ||
            o.phone?.includes(
              term
            ) ||
            o.city
              ?.toLowerCase()
              .includes(term) ||
            o.governorate
              ?.toLowerCase()
              .includes(term)
        );
    }

    res.json(results);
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

app.post(
  '/api/admin/products',
  requireAdmin,
  async (req: Request, res: Response) => {
    const {
      name,
      slug,
      description,
      fabric_details,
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
      slug,
      description,
      fabric_details,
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

app.post(
  '/api/admin/upload',
  requireAdmin,
  (req: Request, res: Response, next: express.NextFunction) => {
    if (!req.is('image/webp')) {
      return res.status(415).json({ error: 'يُسمح برفع صور WebP فقط.' });
    }
    express.raw({ type: 'image/webp', limit: '1mb' })(req, res, (error: any) => {
      if (error) {
        const status = error.status === 413 ? 413 : 400;
        return res.status(status).json({ error: 'ملف الصورة غير صالح أو يتجاوز الحد المسموح.' });
      }
      next();
    });
  },
  async (req: Request, res: Response) => {
    if (!(await enforceSharedRateLimit(req, res, 'admin-image-upload', 30, 3600))) return;

    try {
      if (!supabaseClient || !supabaseServiceKey || !Buffer.isBuffer(req.body)) {
        return res.status(503).json({ error: 'خدمة رفع الصور غير متاحة.' });
      }

      const uploadCategory = req.get('x-upload-category');
      if (uploadCategory !== 'product' && uploadCategory !== 'editorial') {
        return res.status(400).json({ error: 'مسار رفع الصور غير صالح.' });
      }

      const imageBuffer = req.body as Buffer;
      if (
        imageBuffer.length < 16 ||
        imageBuffer.length > 1024 * 1024 ||
        imageBuffer.toString('ascii', 0, 4) !== 'RIFF' ||
        imageBuffer.toString('ascii', 8, 12) !== 'WEBP'
      ) {
        return res.status(400).json({ error: 'محتوى الصورة غير صالح.' });
      }

      const metadata = await sharp(imageBuffer, { limitInputPixels: 40000000 }).metadata();
      if (
        metadata.format !== 'webp' ||
        !metadata.width || !metadata.height ||
        metadata.width > 1800 || metadata.height > 1800 ||
        metadata.width * metadata.height > 40000000 ||
        (metadata.pages !== undefined && metadata.pages > 1)
      ) {
        return res.status(400).json({ error: 'أبعاد الصورة أو نوعها غير مسموح به.' });
      }

      // Re-encode server-side to strip embedded metadata and normalize the stored image.
      const sanitizedBuffer = await sharp(imageBuffer, { limitInputPixels: 40000000 })
        .rotate()
        .webp({ quality: 82, effort: 4 })
        .toBuffer();

      if (!sanitizedBuffer.length || sanitizedBuffer.length > 1024 * 1024) {
        return res.status(400).json({ error: 'حجم الصورة بعد المعالجة غير مسموح به.' });
      }

      const folder = uploadCategory === 'product' ? 'products' : 'editorial';
      const filePath = `${folder}/${crypto.randomUUID()}.webp`;
      const { error: uploadError } = await supabaseClient.storage
        .from('site-images')
        .upload(filePath, sanitizedBuffer, {
          cacheControl: '31536000',
          contentType: 'image/webp',
          upsert: false,
        });

      if (uploadError) {
        console.warn('[Image Upload] Storage upload failed:', uploadError.name || 'storage error');
        return res.status(503).json({ error: 'تعذر رفع الصورة حاليًا.' });
      }

      const { data } = supabaseClient.storage.from('site-images').getPublicUrl(filePath);
      if (!data?.publicUrl) {
        return res.status(503).json({ error: 'تعذر إنشاء رابط الصورة.' });
      }

      return res.status(201).json({ success: true, url: data.publicUrl });
    } catch {
      return res.status(400).json({ error: 'تعذر معالجة ملف الصورة.' });
    }
  }
);

app.post('/api/product-comments', async (req: Request, res: Response) => {
  if (!(await enforceSharedRateLimit(req, res, 'public-product-comments', 5, 600))) return;
  try {
    const body = req.body || {};
    const productId = typeof body.product_id === 'string' ? body.product_id.trim() : '';
    const customerName = typeof body.customer_name === 'string' ? body.customer_name.trim() : '';
    const comment = typeof body.comment === 'string' ? body.comment.trim() : '';

    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(productId) ||
      customerName.length < 2 || customerName.length > 80 ||
      comment.length < 2 || comment.length > 1000
    ) {
      return res.status(400).json({ success: false, error: 'يرجى مراجعة الاسم والتعليق.' });
    }

    if (!supabaseClient || !supabaseServiceKey) {
      return res.status(503).json({ success: false, error: 'خدمة التعليقات غير متاحة حاليًا.' });
    }

    const { data: product, error: productError } = await supabaseClient
      .from('products')
      .select('id')
      .eq('id', productId)
      .eq('is_active', true)
      .maybeSingle();

    if (productError || !product) {
      return res.status(404).json({ success: false, error: 'المنتج غير متاح.' });
    }

    const { error } = await supabaseClient.from('product_comments').insert({
      product_id: productId,
      customer_name: customerName,
      comment,
      status: 'pending',
    });

    if (error) {
      console.warn('[Product Comments] Insert failed:', error.code || 'database error');
      return res.status(503).json({ success: false, error: 'تعذر إرسال التعليق حاليًا.' });
    }

    return res.status(201).json({ success: true });
  } catch {
    return res.status(400).json({ success: false, error: 'تعذر معالجة التعليق.' });
  }
});

app.post('/api/analytics/event', async (req: Request, res: Response) => {
  if (!(await enforceSharedRateLimit(req, res, 'analytics-events', 60, 60))) return;
  try {
    const body = req.body || {};
    const allowedEvents = ['product_view', 'add_to_cart', 'checkout_started', 'order_completed'];
    if (typeof body.event_type !== 'string' || !allowedEvents.includes(body.event_type)) {
      return res.status(400).json({ error: 'نوع حدث التحليلات غير صالح.' });
    }

    const productId = body.product_id == null ? null : String(body.product_id);
    if (productId !== null && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(productId)) {
      return res.status(400).json({ error: 'معرّف المنتج غير صالح.' });
    }

    const productName = body.product_name == null ? null : String(body.product_name).trim();
    if (productName !== null && productName.length > 120) {
      return res.status(400).json({ error: 'اسم المنتج أطول من الحد المسموح.' });
    }

    const metadata = body.metadata == null ? null : body.metadata;
    const allowedMetadataKeys = new Set(['name', 'category', 'source', 'variant', 'value']);
    if (
      metadata !== null &&
      (
        typeof metadata !== 'object' ||
        Array.isArray(metadata) ||
        Buffer.byteLength(JSON.stringify(metadata), 'utf8') > 2048 ||
        Object.keys(metadata).length > 10 ||
        Object.keys(metadata).some((key) => !allowedMetadataKeys.has(key))
      )
    ) {
      return res.status(400).json({ error: 'بيانات التحليلات غير صالحة.' });
    }

    const newEvent = {
      id: crypto.randomUUID(),
      event_type: body.event_type,
      product_id: productId,
      product_name: productName,
      metadata,
      created_at: new Date().toISOString(),
    };

    if (supabaseClient) {
      const { error } = await supabaseClient.from('analytics_events').insert([newEvent]);
      if (error) {
        console.warn('[Analytics] Event insert failed:', error.code || 'database error');
        return res.status(503).json({ success: false });
      }
    } else if (!process.env.VERCEL) {
      db.analytics_events.push(newEvent);
      if (db.analytics_events.length > 2000) {
        db.analytics_events = db.analytics_events.slice(-2000);
      }
      saveToFile('analytics_events.json', db.analytics_events);
    }

    return res.json({ success: true });
  } catch {
    return res.status(400).json({ success: false });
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
    res.status(500).json({ error: 'تعذر جلب التحليلات حاليًا.' });
  }
});

// ==============================================================================
// Checkout Abandonment
// ==============================================================================

app.post('/api/checkout/start', async (req: Request, res: Response) => {
  if (!(await enforceSharedRateLimit(req, res, 'checkout-start', 15, 60))) return;
  try {
    const body = req.body || {};
    const sessionId = body.session_id == null ? null : String(body.session_id);
    const items = body.items;

    if (
      (sessionId !== null && !/^[A-Za-z0-9._:-]{1,128}$/.test(sessionId)) ||
      !Array.isArray(items) || items.length < 1 || items.length > 30 ||
      items.some((item: any) =>
        !item || typeof item !== 'object' ||
        typeof item.variant_id !== 'string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(item.variant_id) ||
        !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 99
      ) ||
      new Set(items.map((item: any) => item.variant_id.toLowerCase())).size !== items.length
    ) {
      return res.status(400).json({ success: false, error: 'بيانات بدء إتمام الطلب غير صالحة.' });
    }

    if (!supabaseClient || !supabaseServiceKey) {
      return res.status(503).json({ success: false });
    }

    const variantIds = items.map((item: any) => item.variant_id);
    const { data: variants, error: variantsError } = await supabaseClient
      .from('product_variants')
      .select('id, product_id')
      .in('id', variantIds);

    if (variantsError || !variants || variants.length !== variantIds.length) {
      return res.status(400).json({ success: false, error: 'بعض المنتجات لم تعد متاحة.' });
    }

    const productIds = [...new Set(variants.map((variant: any) => variant.product_id))];
    const { data: products, error: productsError } = await supabaseClient
      .from('products')
      .select('id, price, is_active')
      .in('id', productIds);

    if (productsError || !products || products.length !== productIds.length) {
      return res.status(503).json({ success: false });
    }

    const productsById = new Map(products.map((product: any) => [product.id, product]));
    let subtotal = 0;
    let itemsCount = 0;
    for (const item of items) {
      const variant = variants.find((candidate: any) => candidate.id === item.variant_id);
      const product: any = variant ? productsById.get(variant.product_id) : null;
      const price = Number(product?.price);
      if (!product || product.is_active !== true || !Number.isFinite(price) || price < 0) {
        return res.status(400).json({ success: false, error: 'بعض المنتجات لم تعد متاحة.' });
      }
      subtotal += price * item.quantity;
      itemsCount += item.quantity;
    }

    const record = {
      id: crypto.randomUUID(),
      session_id: sessionId,
      items_count: itemsCount,
      subtotal: Number(subtotal.toFixed(2)),
      customer_name: null,
      phone: null,
      status: 'abandoned',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await supabaseClient
      .from('abandoned_checkouts')
      .insert([{
        session_id: record.session_id,
        items_count: record.items_count,
        subtotal: record.subtotal,
        customer_name: null,
        phone: null,
        status: record.status,
        created_at: record.created_at,
        updated_at: record.updated_at,
      }])
      .select('id')
      .single();

    if (error || !data) {
      console.warn('[Checkout] Abandoned checkout insert failed:', error?.code || 'database error');
      return res.status(503).json({ success: false });
    }

    return res.json({ success: true, id: data.id });
  } catch {
    return res.status(400).json({ success: false });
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
  if (!(await enforceSharedRateLimit(req, res, 'coupon-validation', 20, 60))) return;
  try {
    const body = req.body || {};
    const code = typeof body.code === 'string' ? body.code.trim().toUpperCase() : '';
    const items = body.items;
    const rawPhone = body.phone == null ? '' : String(body.phone);

    if (
      !code || code.length > 64 || !/^[A-Z0-9_-]+$/.test(code) ||
      !Array.isArray(items) || items.length < 1 || items.length > 30 ||
      items.some((item: any) =>
        !item || typeof item !== 'object' ||
        typeof item.variant_id !== 'string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(item.variant_id) ||
        !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 99
      ) ||
      new Set(items.map((item: any) => item.variant_id.toLowerCase())).size !== items.length ||
      rawPhone.length > 32
    ) {
      return res.status(400).json({ valid: false, error: 'بيانات التحقق من الكوبون غير صالحة.' });
    }

    const phone = rawPhone ? normalizePhone(rawPhone) : '';
    if (rawPhone && !/^01[0125][0-9]{8}$/.test(phone)) {
      return res.status(400).json({ valid: false, error: 'رقم الهاتف غير صالح.' });
    }

    if (!supabaseClient || !supabaseServiceKey) {
      return res.status(503).json({ valid: false, error: 'خدمة التحقق من الكوبونات غير متاحة.' });
    }

    const variantIds = items.map((item: any) => item.variant_id);
    const { data: variants, error: variantsError } = await supabaseClient
      .from('product_variants')
      .select('id, product_id')
      .in('id', variantIds);

    if (variantsError || !variants || variants.length !== variantIds.length) {
      return res.status(400).json({ valid: false, error: 'بعض المنتجات أو المقاسات لم تعد متاحة.' });
    }

    const productIds = [...new Set(variants.map((variant: any) => variant.product_id))];
    const { data: products, error: productsError } = await supabaseClient
      .from('products')
      .select('id, price, is_active')
      .in('id', productIds);

    if (productsError || !products || products.length !== productIds.length) {
      return res.status(503).json({ valid: false, error: 'تعذر التحقق من أسعار المنتجات حاليًا.' });
    }

    const productsById = new Map(products.map((product: any) => [product.id, product]));
    let authoritativeSubtotal = 0;
    for (const item of items) {
      const variant = variants.find((candidate: any) => candidate.id === item.variant_id);
      const product: any = variant ? productsById.get(variant.product_id) : null;
      const price = Number(product?.price);
      if (!product || product.is_active !== true || !Number.isFinite(price) || price < 0) {
        return res.status(400).json({ valid: false, error: 'بعض المنتجات لم تعد متاحة.' });
      }
      authoritativeSubtotal += price * item.quantity;
    }
    authoritativeSubtotal = Number(authoritativeSubtotal.toFixed(2));

    const { data: coupon, error: couponError } = await supabaseClient
      .from('coupons')
      .select('*')
      .eq('code', code)
      .maybeSingle();

    if (couponError) {
      return res.status(503).json({ valid: false, error: 'تعذر التحقق من الكوبون حاليًا.' });
    }
    if (!coupon) {
      return res.json({ valid: false, error: 'كود الكوبون غير صحيح.' });
    }
    if (coupon.is_active !== true) {
      return res.json({ valid: false, error: 'هذا الكوبون غير مفعّل حاليًا.' });
    }
    if (coupon.expires_at && new Date(coupon.expires_at).getTime() < Date.now()) {
      return res.json({ valid: false, error: 'عذرًا، هذا الكوبون منتهي الصلاحية.' });
    }

    const maxUsesTotal = coupon.max_uses ?? null;
    if (maxUsesTotal !== null && Number(coupon.used_count || 0) >= Number(maxUsesTotal)) {
      return res.json({ valid: false, error: 'وصل هذا الكوبون للحد الأقصى من مرات الاستخدام.' });
    }

    const minimum = Number(coupon.min_order_amount || 0);
    if (authoritativeSubtotal < minimum) {
      return res.json({
        valid: false,
        error: `الحد الأدنى لتفعيل هذا الكوبون هو ${minimum} ج.م`,
      });
    }

    if (coupon.max_uses_per_customer && Number(coupon.max_uses_per_customer) > 0 && phone) {
      const { data: matchingOrders, error: ordersError } = await supabaseClient
        .from('orders')
        .select('phone, discount_amount, status')
        .eq('coupon_code', code)
        .limit(5000);

      if (ordersError || !matchingOrders || matchingOrders.length >= 5000) {
        return res.status(503).json({ valid: false, error: 'تعذر التحقق من حد استخدام الكوبون لهذا الرقم.' });
      }

      const customerCouponUses = matchingOrders.filter((order: any) =>
        normalizePhone(order.phone) === phone &&
        Number(order.discount_amount) > 0 &&
        order.status !== 'cancelled'
      ).length;

      if (customerCouponUses >= Number(coupon.max_uses_per_customer)) {
        return res.json({
          valid: false,
          error: `لقد استنفدت الحد الأقصى المسموح به لاستخدام هذا الكوبون (${coupon.max_uses_per_customer} مرة لكل عميل).`,
        });
      }
    }

    const discountValue = Number(coupon.discount_value);
    if (
      !Number.isFinite(discountValue) ||
      discountValue <= 0 ||
      !['percentage', 'fixed'].includes(coupon.discount_type) ||
      (coupon.discount_type === 'percentage' && discountValue > 100)
    ) {
      return res.status(503).json({ valid: false, error: 'إعدادات هذا الكوبون غير صالحة.' });
    }

    let discountAmount = coupon.discount_type === 'percentage'
      ? Number(((authoritativeSubtotal * discountValue) / 100).toFixed(2))
      : Math.min(discountValue, authoritativeSubtotal);
    if (coupon.max_discount_amount != null) {
      const maximumDiscount = Number(coupon.max_discount_amount);
      if (!Number.isFinite(maximumDiscount) || maximumDiscount < 0) {
        return res.status(503).json({ valid: false, error: 'إعدادات هذا الكوبون غير صالحة.' });
      }
      discountAmount = Math.min(discountAmount, maximumDiscount);
    }
    discountAmount = Math.min(Math.max(0, discountAmount), authoritativeSubtotal);

    return res.json({
      valid: true,
      coupon: {
        id: coupon.id,
        code: coupon.code,
        discount_type: coupon.discount_type,
        discount_value: coupon.discount_value,
        max_uses_per_customer: coupon.max_uses_per_customer,
      },
      discount_amount: discountAmount,
      final_total: Math.max(0, authoritativeSubtotal - discountAmount),
    });
  } catch {
    return res.status(503).json({ valid: false, error: 'تعذر التحقق من الكوبون حاليًا.' });
  }
});

app.get('/api/admin/coupons', requireAdmin, async (_req: Request, res: Response) => {
  if (!supabaseClient || !supabaseServiceKey) {
    return res.status(503).json({ error: 'خدمة إدارة الكوبونات غير متاحة.' });
  }

  try {
    const { data, error } = await supabaseClient
      .from('coupons')
      .select('*')
      .order('created_at', { ascending: false });

    if (error || !data) {
      return res.status(503).json({ error: 'تعذر جلب الكوبونات حاليًا.' });
    }
    return res.json(data);
  } catch {
    return res.status(503).json({ error: 'تعذر جلب الكوبونات حاليًا.' });
  }
});

app.post('/api/admin/coupons', requireAdmin, async (req: Request, res: Response) => {
  try {
    const payload = req.body || {};
    const code = typeof payload.code === 'string' ? payload.code.trim().toUpperCase() : '';
    const discountType = payload.discount_type;
    const discountValue = Number(payload.discount_value);
    const minOrderAmount = payload.min_order_amount == null || payload.min_order_amount === ''
      ? 0
      : Number(payload.min_order_amount);
    const maxUses = payload.max_uses == null || payload.max_uses === ''
      ? null
      : Number(payload.max_uses);
    const maxUsesPerCustomer = payload.max_uses_per_customer == null || payload.max_uses_per_customer === ''
      ? null
      : Number(payload.max_uses_per_customer);
    const maxDiscountAmount = payload.max_discount_amount == null || payload.max_discount_amount === ''
      ? null
      : Number(payload.max_discount_amount);
    const expiresAt = payload.expires_at ? new Date(payload.expires_at) : null;

    if (payload.is_active !== undefined && typeof payload.is_active !== 'boolean') {
      return res.status(400).json({ error: 'حالة الكوبون غير صالحة.' });
    }

    if (
      !/^[A-Z0-9_-]{3,64}$/.test(code) ||
      !['percentage', 'fixed'].includes(discountType) ||
      !Number.isFinite(discountValue) || discountValue <= 0 ||
      (discountType === 'percentage' && discountValue > 100) ||
      !Number.isFinite(minOrderAmount) || minOrderAmount < 0 ||
      (maxUses !== null && (!Number.isInteger(maxUses) || maxUses < 1)) ||
      (maxUsesPerCustomer !== null && (!Number.isInteger(maxUsesPerCustomer) || maxUsesPerCustomer < 1)) ||
      (maxDiscountAmount !== null && (!Number.isFinite(maxDiscountAmount) || maxDiscountAmount < 0)) ||
      (expiresAt !== null && !Number.isFinite(expiresAt.getTime()))
    ) {
      return res.status(400).json({ error: 'بيانات الكوبون غير صالحة.' });
    }

    if (!supabaseClient || !supabaseServiceKey) {
      return res.status(503).json({ error: 'خدمة إدارة الكوبونات غير متاحة.' });
    }

    const newCoupon = {
      code,
      discount_type: discountType,
      discount_value: discountValue,
      min_order_amount: minOrderAmount,
      max_uses: maxUses,
      max_uses_per_customer: maxUsesPerCustomer,
      max_discount_amount: maxDiscountAmount,
      expires_at: expiresAt ? expiresAt.toISOString() : null,
      used_count: 0,
      is_active: payload.is_active !== false,
    };

    const { data, error } = await supabaseClient
      .from('coupons')
      .insert([newCoupon])
      .select()
      .single();

    if (error || !data) {
      console.error('[Coupons] Create failed:', error?.code || 'database error');
      return res.status(error?.code === '23505' ? 409 : 400).json({
        error: error?.code === '23505' ? 'كود الكوبون مستخدم بالفعل.' : 'تعذر إنشاء الكوبون. راجع البيانات وحاول مرة أخرى.',
      });
    }

    db.coupons.unshift(data);
    return res.status(201).json(data);
  } catch {
    return res.status(500).json({ error: 'فشل إنشاء الكوبون.' });
  }
});

app.patch('/api/admin/coupons/:id', requireAdmin, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
      return res.status(400).json({ error: 'معرّف الكوبون غير صالح.' });
    }
    if (!supabaseClient || !supabaseServiceKey) {
      return res.status(503).json({ error: 'خدمة إدارة الكوبونات غير متاحة.' });
    }

    const input = req.body || {};
    const allowedFields = [
      'code', 'discount_type', 'discount_value', 'min_order_amount',
      'max_uses', 'max_uses_per_customer', 'max_discount_amount',
      'expires_at', 'is_active',
    ];
    const updates: Record<string, any> = {};
    for (const field of allowedFields) {
      if (Object.prototype.hasOwnProperty.call(input, field)) updates[field] = input[field];
    }
    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ error: 'لا توجد بيانات صالحة للتحديث.' });
    }

    if (updates.code !== undefined) {
      if (typeof updates.code !== 'string' || !/^[A-Z0-9_-]{3,64}$/i.test(updates.code.trim())) {
        return res.status(400).json({ error: 'كود الكوبون غير صالح.' });
      }
      updates.code = updates.code.trim().toUpperCase();
    }
    if (updates.discount_type !== undefined && !['percentage', 'fixed'].includes(updates.discount_type)) {
      return res.status(400).json({ error: 'نوع الخصم غير صالح.' });
    }
    if (updates.discount_value !== undefined) {
      updates.discount_value = Number(updates.discount_value);
      if (!Number.isFinite(updates.discount_value) || updates.discount_value <= 0 || (updates.discount_type === 'percentage' && updates.discount_value > 100)) {
        return res.status(400).json({ error: 'قيمة الخصم غير صالحة.' });
      }
    }
    for (const field of ['min_order_amount', 'max_discount_amount'] as const) {
      if (updates[field] !== undefined && updates[field] !== null) {
        updates[field] = Number(updates[field]);
        if (!Number.isFinite(updates[field]) || updates[field] < 0) {
          return res.status(400).json({ error: 'قيمة مالية غير صالحة.' });
        }
      }
    }
    for (const field of ['max_uses', 'max_uses_per_customer'] as const) {
      if (updates[field] !== undefined && updates[field] !== null) {
        updates[field] = Number(updates[field]);
        if (!Number.isInteger(updates[field]) || updates[field] < 1) {
          return res.status(400).json({ error: 'حد الاستخدام غير صالح.' });
        }
      }
    }
    if (updates.expires_at !== undefined && updates.expires_at !== null) {
      const date = new Date(updates.expires_at);
      if (!Number.isFinite(date.getTime())) return res.status(400).json({ error: 'تاريخ انتهاء الكوبون غير صالح.' });
      updates.expires_at = date.toISOString();
    }
    if (updates.is_active !== undefined && typeof updates.is_active !== 'boolean') {
      return res.status(400).json({ error: 'حالة الكوبون غير صالحة.' });
    }

    updates.updated_at = new Date().toISOString();
    const { data, error } = await supabaseClient
      .from('coupons')
      .update(updates)
      .eq('id', id)
      .select()
      .single();

    if (error || !data) {
      return res.status(error?.code === 'PGRST116' ? 404 : 400).json({
        error: error?.code === 'PGRST116' ? 'الكوبون غير موجود.' : 'تعذر تحديث الكوبون.',
      });
    }

    const idx = db.coupons.findIndex((coupon: any) => coupon.id === id);
    if (idx !== -1) db.coupons[idx] = data;
    return res.json(data);
  } catch {
    return res.status(500).json({ error: 'فشل تحديث الكوبون.' });
  }
});

app.delete('/api/admin/coupons/:id', requireAdmin, async (req: Request, res: Response) => {
  const { id } = req.params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return res.status(400).json({ error: 'معرّف الكوبون غير صالح.' });
  }
  if (!supabaseClient || !supabaseServiceKey) {
    return res.status(503).json({ error: 'خدمة إدارة الكوبونات غير متاحة.' });
  }

  try {
    const { data, error } = await supabaseClient
      .from('coupons')
      .delete()
      .eq('id', id)
      .select('id')
      .maybeSingle();

    if (error) {
      return res.status(503).json({ error: 'تعذر حذف الكوبون حاليًا.' });
    }
    if (!data) {
      return res.status(404).json({ error: 'الكوبون غير موجود.' });
    }

    db.coupons = db.coupons.filter((coupon: any) => coupon.id !== id);
    return res.json({ success: true, message: 'تم حذف الكوبون بنجاح' });
  } catch {
    return res.status(503).json({ error: 'تعذر حذف الكوبون حاليًا.' });
  }
});

// ==============================================================================
// Customer Order Tracking
// ==============================================================================
app.post('/api/orders/track', async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store, private');
  if (!(await enforceSharedRateLimit(req, res, 'order-tracking', 10, 600))) return;
  try {
    const { order_number, phone } = req.body || {};
    if (typeof order_number !== 'string' || typeof phone !== 'string') {
      return res.status(400).json({ error: 'يرجى إدخال رقم الطلب ورقم الهاتف' });
    }

    const cleanNum = order_number.trim().toUpperCase();
    if (!/^[A-Z0-9-]{3,64}$/.test(cleanNum) || phone.length > 32) {
      return res.status(400).json({ error: 'بيانات التتبع غير صالحة.' });
    }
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
    if (!(await enforceSharedRateLimit(req, res, 'order-tracking-phone', 20, 600, cleanPhone, true))) return;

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
    return res.status(500).json({ error: 'تعذر تتبع الطلب حاليًا.' });
  }
});

// ==============================================================================
// ==============================================================================
// System Health
// ==============================================================================

app.get(
  '/api/health',
  (_req: Request, res: Response) => {
    // Public health checks intentionally reveal no infrastructure or business metrics.
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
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
    console.error('[Telegram Daily Report] Failed.');
    return res.status(500).json({ error: 'Could not generate daily report.' });
  }
});

// ==============================================================================
// Telegram Webhook & Customer Management Routes
// ==============================================================================

function getTelegramWebhookSecret(): string {
  // A webhook secret must be explicitly provisioned; never derive a predictable fallback.
  return process.env.TELEGRAM_WEBHOOK_SECRET?.trim() || '';
}

app.post(
  ['/api/telegram-webhook', '/api/telegram/webhook'],
  async (req: Request, res: Response) => {
    const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
    const expectedSecret = getTelegramWebhookSecret();
    const incomingSecret = req.headers['x-telegram-bot-api-secret-token'];

    if (!botToken || !/^[A-Za-z0-9_-]{32,256}$/.test(expectedSecret)) {
      console.error('[Telegram Webhook] Required webhook configuration is missing or invalid.');
      return res.status(503).json({ error: 'Webhook temporarily unavailable.' });
    }

    const incoming = typeof incomingSecret === 'string' ? Buffer.from(incomingSecret) : Buffer.alloc(0);
    const expected = Buffer.from(expectedSecret);
    if (incoming.length !== expected.length || !crypto.timingSafeEqual(incoming, expected)) {
      return res.status(401).json({ error: 'Unauthorized webhook request.' });
    }

    if (!(await enforceSharedRateLimit(req, res, 'telegram-webhook', 120, 60))) return;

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
          console.error('[Telegram Webhook] Could not refresh callback subscription.');
        }
      }

      if (update) {
        await handleTelegramUpdate(update, db, supabaseClient, saveToFile);
      }
    } catch (err) {
      console.error('[Telegram Webhook] Error processing update.');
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
      res.status(500).json({ error: 'تعذر تنفيذ العملية حاليًا.' });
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

    const { url } = req.body || {};
    const expectedWebhookUrl = `${SITE_URL}/api/telegram-webhook`;
    if (typeof url !== 'string' || url !== expectedWebhookUrl) {
      return res.status(400).json({
        error: 'Webhook URL must match the configured Outfit Zone endpoint.',
      });
    }

    try {
      const secretToken = getTelegramWebhookSecret();
      if (!/^[A-Za-z0-9_-]{32,256}$/.test(secretToken)) {
        return res.status(503).json({ error: 'Webhook secret is missing or too weak.' });
      }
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
      res.status(500).json({ error: 'تعذر تنفيذ العملية حاليًا.' });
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
      res.status(500).json({ error: 'تعذر تنفيذ العملية حاليًا.' });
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
      res.status(500).json({ error: 'تعذر حذف العميل حاليًا.' });
    }
  }
);

// ==============================================================================
// Vite Dev Server / Static Hosting
// ==============================================================================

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
      (_req: Request, res: Response) => {
        res.sendFile(
          path.join(
            __dirname,
            'dist',
            'index.html'
          )
        );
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
      `[Telegram] Order notification failed for ${order.order_number}.`
    );
    return false;
  }
}