import {
  Category,
  ContactSocialSettings,
  Order,
  OrderItem,
  OrderCreateRequest,
  OrderCreateResponse,
  OrderReceipt,
  Product,
  AdminSupplierDetails,
  ProductComment,
  ProductReview,
  ShippingRate,
  StoreContent,
  StoreSettings,
  HeroSlide,
  Coupon,
  CouponValidationResult,
  AnalyticsEvent,
  AbandonedCheckout,
  AnalyticsSummary,
} from '../types';

import { supabase, isSupabaseConfigured, optimizeImageForUpload } from '../lib/supabase';
import { EGYPTIAN_GOVERNORATES } from '../utils/constants';

/** Admin product saves go through one transactional database function. */
const USE_ATOMIC_PRODUCT_SAVE = true;

const API_BASE = '/api';

// Every metadata request gets a hard deadline. A request that hangs instead of
// failing would otherwise leave the screen loading forever, which is the same
// dead end as an empty list, just slower.
const METADATA_TIMEOUT_MS = 6000;

function withDeadline<T>(work: Promise<T>, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const err = new Error(`${label} took longer than ${METADATA_TIMEOUT_MS / 1000}s`);
      (err as Error & { isTimeout?: boolean }).isTimeout = true;
      reject(err);
    }, METADATA_TIMEOUT_MS);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

// In-memory cache to prevent repeated fetches during navigation and re-renders
const memoryCache = new Map<string, { data: any; timestamp: number; ttl: number }>();

function getCached<T>(key: string): T | null {
  const entry = memoryCache.get(key);
  if (!entry) return null;

  if (Date.now() - entry.timestamp > entry.ttl) {
    memoryCache.delete(key);
    return null;
  }

  return entry.data as T;
}

function setCached<T>(key: string, data: T, ttlMs = 60_000): void {
  memoryCache.set(key, {
    data,
    timestamp: Date.now(),
    ttl: ttlMs,
  });
}

export function invalidateApiCache(prefix?: string): void {
  if (!prefix) {
    memoryCache.clear();
    return;
  }

  for (const k of memoryCache.keys()) {
    if (k.startsWith(prefix)) {
      memoryCache.delete(k);
    }
  }
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (isSupabaseConfigured && supabase) {
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (session?.access_token) {
        headers['Authorization'] = `Bearer ${session.access_token}`;
        return headers;
      }
    } catch {
      // ignore
    }
  }

  return headers;
}

export interface ProductPageQuery {
  limit?: number;
  offset?: number;
  /** Category id (preferred) or slug. */
  category?: string;
  q?: string;
  sort?: 'recommended' | 'price_asc' | 'price_desc' | 'newest';
  minPrice?: number;
  maxPrice?: number;
  size?: string;
  color?: string;
  inStock?: boolean;
  isNew?: boolean;
  /** 'auto' is the homepage: featured models when any exist, else the normal order. */
  featured?: 'auto' | 'true';
  /** Restrict to these product ids (favourites, cart verification). */
  ids?: string[];
  admin?: boolean;
  fresh?: boolean;
}

export interface ProductPage {
  items: Product[];
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
}

const PRODUCTS_PAGE_SIZE = 24;
const PRODUCTS_PAGE_MAX = 60;

function normalizeProductQuery(query: ProductPageQuery) {
  return {
    limit: Math.min(
      Math.max(Math.trunc(query.limit ?? PRODUCTS_PAGE_SIZE) || PRODUCTS_PAGE_SIZE, 1),
      PRODUCTS_PAGE_MAX
    ),
    offset: Math.max(Math.trunc(query.offset ?? 0) || 0, 0),
    sort: query.sort || 'recommended',
    search: (query.q || '').trim().slice(0, 80),
    category: (query.category || '').trim(),
    minPrice: Number(query.minPrice) || 0,
    maxPrice: Number(query.maxPrice) || 0,
    size: (query.size || '').trim(),
    color: (query.color || '').trim(),
    inStock: Boolean(query.inStock),
    isNew: Boolean(query.isNew),
    featured: query.featured || '',
    ids: (query.ids || []).slice(0, 200),
    admin: Boolean(query.admin),
  };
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
      // Admin-set position first, newest as the tiebreak (the storefront order).
      return query
        .order('sort_order', { ascending: true, nullsFirst: false })
        .order('created_at', { ascending: false });
  }
}

function sortProductRelations(product: any): Product {
  return {
    ...product,
    images: (product.images || [])
      .slice()
      .sort((a: any, b: any) => (a.sort_order ?? 0) - (b.sort_order ?? 0)),
    variants: product.variants || [],
  };
}

/**
 * One page of products.
 *
 * Nothing in the storefront downloads the whole catalogue: the page, the filters
 * and the sort all go to the database, either straight through PostgREST with the
 * anon key or through the Express API, which run the same query.
 */
async function fetchProductsPage(query: ProductPageQuery = {}): Promise<ProductPage> {
  const normalized = normalizeProductQuery(query);
  const cacheKey = 'products_page_' + JSON.stringify(normalized);

  if (!query.fresh) {
    const cached = getCached<ProductPage>(cacheKey);
    if (cached) return cached;
  }

  let categoryId = normalized.category;

  if (isSupabaseConfigured && supabase) {
    try {
      if (categoryId && !/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(categoryId)) {
        const { data: categoryRow } = await supabase
          .from('categories')
          .select('id')
          .ilike('slug', categoryId)
          .maybeSingle();

        categoryId = categoryRow?.id || 'missing-category';
      }

      const variantFiltered = Boolean(normalized.size || normalized.color || normalized.inStock);
      const embed = variantFiltered
        ? 'variants:product_variants!inner(*)'
        : 'variants:product_variants(*)';

      const run = async (featuredOnly: boolean) => {
        let prodQuery = supabase!
          .from('products')
          .select('*, category:categories(*), images:product_images(*), ' + embed, { count: 'exact' });

        if (!normalized.admin) prodQuery = prodQuery.neq('is_active', false);
        if (featuredOnly) prodQuery = prodQuery.eq('is_featured', true);
        if (categoryId) prodQuery = prodQuery.eq('category_id', categoryId);
        if (normalized.ids.length) prodQuery = prodQuery.in('id', normalized.ids);
        if (normalized.isNew) prodQuery = prodQuery.eq('is_new', true);

        if (normalized.search) {
          const like = '%' + normalized.search.replace(/[,()%*\\"]/g, ' ').trim() + '%';
          prodQuery = prodQuery.or(
            ['name', 'name_en', 'description', 'description_en', 'fabric_details']
              .map((column) => column + '.ilike.' + like)
              .join(',')
          );
        }

        if (normalized.minPrice > 0) prodQuery = prodQuery.gte('price', normalized.minPrice);
        // 2000 is the filter slider's upper bound and means "no upper limit".
        if (normalized.maxPrice > 0 && normalized.maxPrice < 2000) {
          prodQuery = prodQuery.lte('price', normalized.maxPrice);
        }
        if (normalized.size) prodQuery = prodQuery.eq('variants.size', normalized.size);
        if (normalized.color) prodQuery = prodQuery.eq('variants.color', normalized.color);
        if (normalized.inStock) prodQuery = prodQuery.gt('variants.stock_quantity', 0);

        return applyProductSort(prodQuery, normalized.sort).range(
          normalized.offset,
          normalized.offset + normalized.limit - 1
        );
      };

      const featuredAuto = normalized.featured === 'auto';
      let { data, error, count } = await run(normalized.featured === 'true' || featuredAuto);

      if (featuredAuto && !error && (!data || data.length === 0) && normalized.offset === 0) {
        ({ data, error, count } = await run(false));
      }

      // An offset past the last row comes back as a range error; that is simply
      // an empty page.
      if (error && (error as any).code === 'PGRST103') {
        const empty: ProductPage = {
          items: [],
          total: 0,
          limit: normalized.limit,
          offset: normalized.offset,
          hasMore: false,
        };

        return empty;
      }

      if (!error) {
        let rows: any[] = data || [];

        // An inner-joined variant filter returns only the matching variant rows,
        // so fetch every variant for this page's products.
        if (variantFiltered && rows.length > 0) {
          const { data: variantRows } = await supabase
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

            rows = rows.map((row: any) => ({ ...row, variants: byProduct.get(row.id) || [] }));
          }
        }

        const total = typeof count === 'number' ? count : rows.length;
        const page: ProductPage = {
          items: rows.map(sortProductRelations),
          total,
          limit: normalized.limit,
          offset: normalized.offset,
          hasMore: normalized.offset + rows.length < total,
        };

        setCached(cacheKey, page, 60_000);
        return page;
      }

      console.warn('Supabase getProductsPage notice, falling back to server API:', error.message);
    } catch (sbErr) {
      console.warn('Direct Supabase getProductsPage notice, falling back to server API:', sbErr);
    }
  }

  try {
    const params = new URLSearchParams();
    params.set('limit', String(normalized.limit));
    params.set('offset', String(normalized.offset));
    params.set('sort', normalized.sort);
    if (normalized.admin) params.set('admin', 'true');
    if (categoryId) params.set('category', categoryId);
    if (normalized.search) params.set('q', normalized.search);
    if (normalized.minPrice > 0) params.set('minPrice', String(normalized.minPrice));
    if (normalized.maxPrice > 0) params.set('maxPrice', String(normalized.maxPrice));
    if (normalized.size) params.set('size', normalized.size);
    if (normalized.color) params.set('color', normalized.color);
    if (normalized.inStock) params.set('inStock', 'true');
    if (normalized.isNew) params.set('isNew', 'true');
    if (normalized.featured) params.set('featured', normalized.featured);
    if (normalized.ids.length) params.set('ids', normalized.ids.join(','));

    const res = await fetch(`${API_BASE}/products?${params.toString()}`, {
      headers: await getAuthHeaders(),
    });

    if (res.ok) {
      const json = await res.json();
      const headerTotal = Number.parseInt(res.headers.get('X-Total-Count') || '', 10);
      const items = Array.isArray(json) ? json.map(sortProductRelations) : [];
      const total = Number.isFinite(headerTotal) ? headerTotal : items.length;
      const page: ProductPage = {
        items,
        total,
        limit: normalized.limit,
        offset: normalized.offset,
        hasMore: normalized.offset + items.length < total,
      };

      setCached(cacheKey, page, 60_000);
      return page;
    }

    if (normalized.admin && (res.status === 401 || res.status === 403)) {
      throw new Error('غير مصرح لك بالوصول إلى المنتجات غير النشطة.');
    }
  } catch (error) {
    if (normalized.admin && error instanceof Error) throw error;
  }

  return {
    items: [],
    total: 0,
    limit: normalized.limit,
    offset: normalized.offset,
    hasMore: false,
  };
}

/** The product a merged-away slug now belongs to, if any. */
async function resolveProductRedirect(slug: string): Promise<string | null> {
  if (!slug) return null;

  if (isSupabaseConfigured && supabase) {
    try {
      const { data } = await supabase
        .from('product_redirects')
        .select('products:product_id(slug, is_active)')
        .eq('old_slug', slug)
        .maybeSingle();

      const target = (data as any)?.products;

      if (target?.slug && target.is_active !== false) {
        return String(target.slug);
      }
    } catch {
      // fall through to the API
    }
  }

  try {
    const res = await fetch(`${API_BASE}/products/redirect/${encodeURIComponent(slug)}`);

    if (res.ok) {
      const json = await res.json();
      if (json?.slug) return String(json.slug);
    }
  } catch {
    // no redirect
  }

  return null;
}

async function fetchProductsByIds(ids: string[], options?: { fresh?: boolean }): Promise<Product[]> {
  const wanted = Array.from(new Set((ids || []).filter(Boolean)));
  if (wanted.length === 0) return [];

  const found: Product[] = [];

  for (let index = 0; index < wanted.length; index += 100) {
    const chunk = wanted.slice(index, index + 100);
    const page = await fetchProductsPage({
      ids: chunk,
      limit: Math.min(chunk.length, PRODUCTS_PAGE_MAX),
      fresh: options?.fresh,
    });

    found.push(...page.items);
  }

  return found;
}

export interface CartQuoteLine {
  variant_id: string;
  product_id: string;
  name: string;
  slug: string | null;
  image_url: string | null;
  size: string | null;
  color: string | null;
  quantity: number;
  unit_price: number;
  shelf_price: number;
  line_total: number;
  stock: number;
  in_stock: boolean;
  available: boolean;
}

export interface CartQuote {
  ok: boolean;
  errors?: string[];
  lines: CartQuoteLine[];
  subtotal: number;
  shipping_fee: number | null;
  total: number | null;
}

export interface SalePayload {
  active: boolean;
  sale: {
    name_ar: string;
    name_en: string;
    starts_at: string;
    ends_at: string;
  } | null;
  prices: Record<string, number>;
}

export const api = {
  // 0. Live store sale: the window, and the sale price of each product
  async getSale(): Promise<SalePayload> {
    try {
      const res = await fetch(`${API_BASE}/sale`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`sale ${res.status}`);
      const data = (await res.json()) as SalePayload;
      if (!data || typeof data !== 'object') throw new Error('sale payload');
      return {
        active: Boolean(data.active),
        sale: data.sale || null,
        prices: data.prices && typeof data.prices === 'object' ? data.prices : {},
      };
    } catch (err) {
      console.warn('Sale fetch notice:', err);
      return { active: false, sale: null, prices: {} };
    }
  },

  // 1. Fetch Store Settings
  async getStoreSettings(): Promise<StoreSettings> {
    const cached = getCached<StoreSettings>('settings');
    if (cached) return cached;

    let result: StoreSettings | null = null;

    if (isSupabaseConfigured && supabase) {
      try {
        const { data, error } = await supabase
          .from('store_settings')
          .select('*')
          .limit(1)
          .maybeSingle();

        if (!error && data) result = data;
      } catch (err) {
        console.warn('Supabase getStoreSettings notice:', err);
      }
    }

    if (!result) {
      try {
        const res = await fetch(`${API_BASE}/settings`);

        if (res.ok) {
          result = await res.json();
        }
      } catch {}
    }

    const finalSettings = result
      ? { ...result, shipping_fee_confirmed: true }
      : {
        id: 'settings_default',
        store_name: 'Outfit Zone',
        shipping_fee: 80,
        shipping_fee_confirmed: false,
        whatsapp_number: '201271061218',
        phone_number: '01271061218',
        inspection_available: true,
        exchange_policy:
          'استبدال المقاس بيتم بالتواصل معانا على واتساب، وبنأكد معاك لو التغيير متاح للموديل قبل أي خطوة.',
        return_policy:
          'إرجاع المنتج متاح خلال 3 أيام في حالته الأصلية وبطاقة المنتج.',
        cod_message:
          'الدفع عند الاستلام فقط لجميع المحافظات داخل مصر.',
        updated_at: new Date().toISOString(),
      };

    setCached('settings', finalSettings, 120_000);

    return finalSettings;
  },

  // 1b. Fetch Shipping Rates per Governorate
  async getShippingRates(
    includeInactive = false
  ): Promise<ShippingRate[]> {
    const cacheKey = `shipping_rates_${includeInactive}`;
    const cached = getCached<ShippingRate[]>(cacheKey);

    if (cached) return cached;

    let result: ShippingRate[] | null = null;

    if (isSupabaseConfigured && supabase) {
      try {
        let query = supabase
          .from('shipping_rates')
          .select('*')
          .order('governorate', { ascending: true });

        if (!includeInactive) {
          query = query.eq('is_active', true);
        }

        const { data, error } = await query;

        if (!error && data && data.length > 0) {
          result = data;
        }
      } catch (err) {
        console.warn('Supabase getShippingRates notice:', err);
      }
    }

    if (!result) {
      try {
        const res = await fetch(
          `${API_BASE}/shipping-rates${
            includeInactive ? '?all=true' : ''
          }`
        );

        if (res.ok) {
          const json = await res.json();

          if (Array.isArray(json) && json.length > 0) {
            result = json;
          }
        }
      } catch {}
    }

    const finalRates =
      result ||
      EGYPTIAN_GOVERNORATES.map((gov) => ({
        id: `sr_${gov.id}`,
        governorate: gov.nameAr,
        shipping_fee: 65,
        is_active: true,
      }));

    setCached(cacheKey, finalRates, 120_000);

    return finalRates;
  },

  // 1c. Admin: Update Shipping Rate
  async adminUpdateShippingRate(
    id: string,
    updates: Partial<ShippingRate>
  ): Promise<ShippingRate> {
    if (isSupabaseConfigured && supabase) {
      try {
        const { data, error } = await supabase
          .from('shipping_rates')
          .update({
            ...updates,
            updated_at: new Date().toISOString(),
          })
          .eq('id', id)
          .select()
          .single();

        if (!error && data) return data;

        if (error) {
          throw new Error(error.message);
        }
      } catch (err: any) {
        console.warn(
          'Supabase adminUpdateShippingRate notice:',
          err
        );

        if (err?.message) throw err;
      }
    }

    const authHeaders = await getAuthHeaders();

    const res = await fetch(
      `${API_BASE}/admin/shipping-rates/${id}`,
      {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify(updates),
      }
    );

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));

      throw new Error(
        err.error || 'فشل تحديث سعر الشحن'
      );
    }

    return await res.json();
  },

  // 1d. Public: Get Hero Slides
  async getHeroSlides(): Promise<HeroSlide[]> {
    const cached = getCached<HeroSlide[]>('hero_slides_public');

    if (cached) return cached;

    let result: HeroSlide[] | null = null;

    if (isSupabaseConfigured && supabase) {
      try {
        const { data, error } = await supabase
          .from('hero_slides')
          .select('*')
          .eq('is_active', true)
          .order('sort_order', { ascending: true });

        if (!error && data) {
          result = data as HeroSlide[];
        }
      } catch (err) {
        console.warn('Supabase getHeroSlides notice:', err);
      }
    }

    if (!result) {
      try {
        const res = await fetch(`${API_BASE}/hero-slides`);

        if (res.ok) {
          const json = await res.json();

          if (Array.isArray(json)) {
            result = json;
          }
        }
      } catch {}
    }

    const finalSlides = result || [];

    setCached('hero_slides_public', finalSlides, 60_000);

    return finalSlides;
  },

  // 1e. Admin: Get All Hero Slides
  async adminGetHeroSlides(): Promise<HeroSlide[]> {
    if (isSupabaseConfigured && supabase) {
      try {
        const { data, error } = await supabase
          .from('hero_slides')
          .select('*')
          .order('sort_order', { ascending: true });

        if (!error && data) {
          return data as HeroSlide[];
        }
      } catch (err) {
        console.warn(
          'Supabase adminGetHeroSlides notice:',
          err
        );
      }
    }

    const authHeaders = await getAuthHeaders();

    const res = await fetch(
      `${API_BASE}/admin/hero-slides`,
      {
        headers: authHeaders,
      }
    );

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));

      throw new Error(
        err.error || 'فشل جلب شرائح البانر'
      );
    }

    return res.json();
  },

  // 1f. Admin: Create Hero Slide
  async adminCreateHeroSlide(
    slideData: Partial<HeroSlide>
  ): Promise<HeroSlide> {
    const payload = {
      ...slideData,
      sort_order:
        slideData.sort_order !== undefined
          ? slideData.sort_order
          : 0,
      is_active:
        slideData.is_active !== undefined
          ? slideData.is_active
          : true,
    };

    if (isSupabaseConfigured && supabase) {
      try {
        const { data, error } = await supabase
          .from('hero_slides')
          .insert(payload)
          .select()
          .single();

        if (!error && data) {
          invalidateApiCache('hero_slides');
          return data as HeroSlide;
        }

        if (error) {
          throw new Error(error.message);
        }
      } catch (err) {
        console.warn(
          'Supabase adminCreateHeroSlide notice:',
          err
        );

        if (err instanceof Error) {
          throw err;
        }
      }
    }

    const authHeaders = await getAuthHeaders();

    const res = await fetch(
      `${API_BASE}/admin/hero-slides`,
      {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify(payload),
      }
    );

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));

      throw new Error(
        err.error || 'فشل إضافة شريحة البانر'
      );
    }

    invalidateApiCache('hero_slides');

    return res.json();
  },

  // 1g. Admin: Update Hero Slide
  async adminUpdateHeroSlide(
    id: string,
    updates: Partial<HeroSlide>
  ): Promise<HeroSlide> {
    const payload = {
      ...updates,
      updated_at: new Date().toISOString(),
    };

    if (isSupabaseConfigured && supabase) {
      try {
        const { data, error } = await supabase
          .from('hero_slides')
          .update(payload)
          .eq('id', id)
          .select()
          .single();

        if (!error && data) {
          invalidateApiCache('hero_slides');
          return data as HeroSlide;
        }

        if (error) {
          throw new Error(error.message);
        }
      } catch (err) {
        console.warn(
          'Supabase adminUpdateHeroSlide notice:',
          err
        );

        if (err instanceof Error) {
          throw err;
        }
      }
    }

    const authHeaders = await getAuthHeaders();

    const res = await fetch(
      `${API_BASE}/admin/hero-slides/${id}`,
      {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify(updates),
      }
    );

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));

      throw new Error(
        err.error || 'فشل تحديث شريحة البانر'
      );
    }

    invalidateApiCache('hero_slides');

    return res.json();
  },

  // 1h. Admin: Delete Hero Slide
  async adminDeleteHeroSlide(
    id: string
  ): Promise<void> {
    if (isSupabaseConfigured && supabase) {
      try {
        const { error } = await supabase
          .from('hero_slides')
          .delete()
          .eq('id', id);

        if (!error) {
          invalidateApiCache('hero_slides');
          return;
        }

        throw new Error(error.message);
      } catch (err) {
        console.warn(
          'Supabase adminDeleteHeroSlide notice:',
          err
        );

        if (err instanceof Error) {
          throw err;
        }
      }
    }

    const authHeaders = await getAuthHeaders();

    const res = await fetch(
      `${API_BASE}/admin/hero-slides/${id}`,
      {
        method: 'DELETE',
        headers: authHeaders,
      }
    );

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));

      throw new Error(
        err.error || 'فشل حذف شريحة البانر'
      );
    }

    invalidateApiCache('hero_slides');
  },

  // 1i. Admin: Reorder Hero Slides
  async adminReorderHeroSlides(
    slides: Array<{
      id: string;
      sort_order: number;
    }>
  ): Promise<void> {
    if (isSupabaseConfigured && supabase) {
      try {
        for (const slide of slides) {
          const { error } = await supabase
            .from('hero_slides')
            .update({
              sort_order: slide.sort_order,
              updated_at: new Date().toISOString(),
            })
            .eq('id', slide.id);

          if (error) {
            throw new Error(error.message);
          }
        }

        invalidateApiCache('hero_slides');
        return;
      } catch (err) {
        console.warn(
          'Supabase adminReorderHeroSlides notice:',
          err
        );

        if (err instanceof Error) {
          throw err;
        }
      }
    }

    const authHeaders = await getAuthHeaders();

    const res = await fetch(
      `${API_BASE}/admin/hero-slides/reorder`,
      {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify({ slides }),
      }
    );

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));

      throw new Error(
        err.error || 'فشل ترتيب شرائح البانر'
      );
    }

    invalidateApiCache('hero_slides');
  },

  // 2. Fetch Categories
  //
  // A failed request throws instead of resolving to an empty list. Resolving to
  // [] made "the network hiccuped" and "this store has no categories" the same
  // answer, so one dropped request on a phone left the shop without its
  // categories until the tab was reloaded.
  async getCategories(options: { fresh?: boolean } = {}): Promise<Category[]> {
    if (!options.fresh) {
      const cached = getCached<Category[]>('categories');

      if (cached) return cached;
    }

    if (isSupabaseConfigured && supabase) {
      const { data, error } = await withDeadline(
        supabase
          .from('categories')
          .select('*')
          .neq('is_active', false)
          .order('created_at', { ascending: true }) as unknown as Promise<{
            data: Category[] | null;
            error: { code?: string; message?: string } | null;
          }>,
        'جلب الأقسام'
      );

      if (error) {
        throw new Error(
          error.code === 'PGRST205' ||
          (error.message || '').includes('schema cache')
            ? 'جداول الأقسام غير مهيأة بعد في Supabase. يرجى تشغيل supabase/schema.sql في Supabase SQL Editor.'
            : error.message || 'تعذر جلب الأقسام من Supabase'
        );
      }

      const resData = data || [];

      setCached('categories', resData, 120_000);

      return resData;
    }

    let res: Response;

    try {
      res = await withDeadline(
        fetch(`${API_BASE}/categories`, { cache: 'no-store' }),
        'جلب الأقسام'
      );
    } catch (err) {
      // Keep the timeout marker: the store shows the retry card at once for a
      // request that ran out of time instead of spending two more deadlines.
      if ((err as { isTimeout?: boolean } | null)?.isTimeout) throw err;

      throw new Error(
        err instanceof Error ? err.message : 'تعذر الوصول لبيانات الأقسام'
      );
    }

    if (!res.ok) {
      throw new Error(`تعذر جلب الأقسام (${res.status})`);
    }

    const json = await res.json();

    if (!Array.isArray(json)) {
      throw new Error('بيانات الأقسام وصلت بشكل غير متوقع');
    }

    setCached('categories', json, 120_000);

    return json;
  },

  // 3. Fetch one page of products
  async getProductsPage(query: ProductPageQuery = {}): Promise<ProductPage> {
    return fetchProductsPage(query);
  },

  // 3.1 Fetch products (compatibility wrapper)
  async getProducts(options?: { admin?: boolean; fresh?: boolean }): Promise<Product[]> {
    if (options?.admin) {
      // The admin catalogue needs every row: walk the pages instead of one huge request.
      const all: Product[] = [];
      const pageSize = PRODUCTS_PAGE_MAX;

      for (let offset = 0; offset < 6000; offset += pageSize) {
        const page = await fetchProductsPage({ admin: true, limit: pageSize, offset, fresh: options?.fresh });
        all.push(...page.items);
        if (!page.hasMore) break;
      }

      return all;
    }

    const page = await fetchProductsPage({ fresh: options?.fresh });
    return page.items;
  },

  // 3.2 Fetch specific products by id (cart verification, favourites)
  async getProductsByIds(ids: string[], options?: { fresh?: boolean }): Promise<Product[]> {
    return fetchProductsByIds(ids, options);
  },
  // 4. Fetch Single Product By Slug
  async getProductBySlug(
    slug: string
  ): Promise<Product> {
    let normalizedSlug =
      String(slug || '').trim();

    try {
      normalizedSlug =
        decodeURIComponent(
          normalizedSlug
        );
    } catch {
      // keep the raw value when it is not valid percent-encoding
    }

    normalizedSlug =
      normalizedSlug.replace(
        /\/+$/,
        ''
      );

    const notFound = () => {
      const err: Error & {
        code?: string;
      } =
        new Error(
          'PRODUCT_NOT_FOUND'
        );

      err.code =
        'PRODUCT_NOT_FOUND';

      return err;
    };

    if (!normalizedSlug) {
      throw notFound();
    }

    const cacheKey =
      `product_slug_${normalizedSlug}`;

    const cached =
      getCached<Product>(
        cacheKey
      );

    if (cached) return cached;

    const sortImages = (
      images: any[] = []
    ) =>
      [...images].sort(
        (a: any, b: any) =>
          (a.sort_order ?? 0) -
          (b.sort_order ?? 0)
      );

    // 0) Prefetch started in index.html before the app bundle parsed
    const prefetch = (window as any).__ozProductPrefetch as
      | { slug: string; promise: Promise<any> }
      | undefined;

    if (prefetch && prefetch.slug === normalizedSlug) {
      try {
        const early = await prefetch.promise;

        if (early && early.id) {
          const earlyProduct: Product = {
            ...early,
            images: sortImages(early.images || []),
            variants: early.variants || [],
          };

          setCached(
            cacheKey,
            earlyProduct,
            60_000
          );

          return earlyProduct;
        }
      } catch {
        // fall through to the normal lookup
      }
    }

    // 1) Supabase
    if (
      isSupabaseConfigured &&
      supabase
    ) {
      try {
        const {
          data: pData,
          error: pErr,
        } =
          await supabase
            .from('products')
            .select('*')
            .eq(
              'slug',
              normalizedSlug
            )
            .neq(
              'is_active',
              false
            )
            .maybeSingle();

        if (!pErr && pData) {
          const [
            imgRes,
            varRes,
            catRes,
          ] =
            await Promise.all([
              supabase
                .from(
                  'product_images'
                )
                .select('*')
                .eq(
                  'product_id',
                  pData.id
                ),

              supabase
                .from(
                  'product_variants'
                )
                .select('*')
                .eq(
                  'product_id',
                  pData.id
                ),

              pData.category_id
                ? supabase
                    .from(
                      'categories'
                    )
                    .select('*')
                    .eq(
                      'id',
                      pData.category_id
                    )
                    .maybeSingle()
                : Promise.resolve({
                    data: null,
                  }),
            ]);

          if (varRes.error) {
            throw new Error(
              varRes.error.message ||
                'Failed to load product variants'
            );
          }

          const result: Product = {
            ...pData,
            category:
              catRes.data ||
              undefined,
            images: sortImages(
              imgRes.data || []
            ),
            variants:
              varRes.data || [],
          };

          setCached(
            cacheKey,
            result,
            60_000
          );

          return result;
        }

        if (pErr) {
          console.warn(
            'Supabase getProductBySlug notice:',
            pErr.message
          );
        }
      } catch (err) {
        console.warn(
          'Supabase getProductBySlug notice:',
          err
        );
      }
    }

    const res = await fetch(
      `${API_BASE}/products/${encodeURIComponent(
        normalizedSlug
      )}`
    );

    if (res.status === 404) {
      // A merged product answers for the slugs that folded into it.
      const redirected = await resolveProductRedirect(normalizedSlug);

      if (redirected && redirected !== normalizedSlug) {
        return api.getProductBySlug(redirected);
      }

      throw notFound();
    }

    if (!res.ok) {
      const err =
        await res
          .json()
          .catch(() => ({}));

      throw new Error(
        err.error ||
          `Failed to load product (${res.status})`
      );
    }

    const json =
      await res.json();

    if (!json || !json.id) {
      throw notFound();
    }

    const result: Product = {
      ...json,
      images: sortImages(
        json.images || []
      ),
      variants:
        json.variants || [],
    };

    setCached(
      cacheKey,
      result,
      60_000
    );

    return result;
  },

  // 4b. Fetch Single Product By ID
  async getProductById(
    id: string
  ): Promise<Product> {
    const cacheKey =
      `product_id_${id}`;

    const cached =
      getCached<Product>(
        cacheKey
      );

    if (cached) return cached;

    if (
      isSupabaseConfigured &&
      supabase
    ) {
      try {
        const {
          data: pData,
          error: pErr,
        } =
          await supabase
            .from('products')
            .select(
              '*, category:categories(*), images:product_images(*), variants:product_variants(*)'
            )
            .eq(
              'id',
              id
            )
            .maybeSingle();

        if (!pErr && pData) {
          const result = {
            ...pData,
            images: (
              pData.images || []
            ).sort(
              (
                a: any,
                b: any
              ) =>
                (a.sort_order ?? 0) -
                (b.sort_order ?? 0)
            ),
          };

          setCached(
            cacheKey,
            result,
            60_000
          );

          return result;
        }
      } catch (err) {
        console.warn(
          'Supabase getProductById notice:',
          err
        );
      }
    }

    const res =
      await fetch(
        `${API_BASE}/products/id/${id}`
      );

    if (!res.ok) {
      const err =
        await res
          .json()
          .catch(() => ({}));

      throw new Error(
        err.error ||
          'المنتج غير متوفر'
      );
    }

    const json =
      await res.json();

    setCached(
      cacheKey,
      json,
      60_000
    );

    return json;
  },

  // 5. Submit Guest COD Order
  async submitGuestOrder(
    orderData: OrderCreateRequest
  ): Promise<OrderCreateResponse> {
    const res =
      await fetch(
        `${API_BASE}/orders`,
        {
          method: 'POST',
          headers: {
            'Content-Type':
              'application/json',
          },
          body: JSON.stringify(
            orderData
          ),
        }
      );

    const data =
      await res
        .json()
        .catch(() => ({}));

    if (
      !res.ok ||
      !data.success
    ) {
      const failure: any = new Error(
        data.error ||
          'تعذر إتمام الطلب، يرجى المحاولة مرة أخرى.'
      );
      failure.code = data.error;
      failure.status = res.status;
      failure.quote = data.quote;
      failure.actualSubtotal = data.actual_subtotal;
      throw failure;
    }

    return data;
  },

  // 5b. Authoritative cart quote: what this cart costs right now, by variant id.
  async getCartQuote(
    items: Array<{ variant_id: string; quantity: number }>,
    governorate?: string | null
  ): Promise<CartQuote | null> {
    if (!items.length) return null;
    try {
      const res = await fetch(`${API_BASE}/cart/quote`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items, governorate: governorate || undefined }),
        cache: 'no-store',
      });
      if (!res.ok) throw new Error(`quote ${res.status}`);
      const data = (await res.json()) as CartQuote;
      if (!data || !Array.isArray(data.lines)) throw new Error('quote payload');
      return data;
    } catch (err) {
      console.warn('Cart quote notice:', err);
      return null;
    }
  },

  // 6. Lookup Guest Order
  async lookupOrder(
    orderNumber: string,
    receiptToken?: string
  ): Promise<OrderReceipt> {
    const cleanNum =
      orderNumber.trim();

    const cleanToken =
      receiptToken?.trim() ||
      null;

    if (
      isSupabaseConfigured &&
      supabase
    ) {
      const {
        data,
        error,
      } =
        await supabase.rpc(
          'get_guest_order_receipt',
          {
            p_order_number:
              cleanNum,
            p_receipt_token:
              cleanToken,
          }
        );

      if (error) {
        throw new Error(
          error.message ||
            'الطلب غير موجود'
        );
      }

      if (data) return data;

      throw new Error(
        'الطلب غير موجود'
      );
    }

    const queryParam =
      cleanToken
        ? `?t=${encodeURIComponent(
            cleanToken
          )}`
        : '';

    const res =
      await fetch(
        `${API_BASE}/orders/lookup/${cleanNum}${queryParam}`
      );

    if (!res.ok) {
      throw new Error(
        'الطلب غير موجود'
      );
    }

    return res.json();
  },

  // 7. Verify Admin User
  async verifyAdmin(
    email?: string
  ): Promise<{
    authorized: boolean;
    user?: any;
    error?: string;
  }> {
    if (
      isSupabaseConfigured &&
      supabase
    ) {
      try {
        const {
          data,
          error,
        } =
          await supabase.rpc(
            'is_admin'
          );

        if (!error && data) {
          return {
            authorized: true,
          };
        }
      } catch (err) {
        console.warn(
          'Supabase is_admin check notice:',
          err
        );
      }

      return {
        authorized: false,
        error:
          'هذا الحساب غير مصرح له بالدخول إلى لوحة التحكم.',
      };
    }

    return {
      authorized: false,
      error:
        'قاعدة بيانات Supabase غير متصلة.',
    };
  },

  // 8.0 Admin: every order, walked page by page (dashboard totals, rare lookups)
  async adminGetAllOrders(): Promise<Order[]> {
    const all: Order[] = [];
    const pageSize = 100;

    for (let offset = 0; offset < 10000; offset += pageSize) {
      const { orders, total } = await api.adminGetOrders({ limit: pageSize, offset });
      all.push(...orders);
      if (orders.length === 0 || offset + orders.length >= total) break;
    }

    return all;
  },

  // 8. Admin: Get Orders (one page)
  async adminGetOrders(
    filters?: {
      status?: string;
      search?: string;
      limit?: number;
      offset?: number;
    }
  ): Promise<{ orders: Order[]; total: number }> {
    const limit = Math.min(Math.max(Math.trunc(filters?.limit ?? 25) || 25, 1), 100);
    const offset = Math.max(Math.trunc(filters?.offset ?? 0) || 0, 0);
    const search = (filters?.search || '').trim();

    if (isSupabaseConfigured && supabase) {
      let query = supabase
        .from('orders')
        .select('*, order_items(*)', { count: 'exact' })
        .order('created_at', { ascending: false });

      if (filters?.status && filters.status !== 'all') {
        query = query.eq('status', filters.status);
      }

      if (search) {
        const like = '%' + search.replace(/[,()%*\\"]/g, ' ').trim() + '%';
        query = query.or(
          ['order_number', 'customer_name', 'phone', 'city', 'governorate']
            .map((column) => column + '.ilike.' + like)
            .join(',')
        );
      }

      const { data, error, count } = await query.range(offset, offset + limit - 1);

      if (error) {
        throw new Error(
          error.code === 'PGRST205' || error.message.includes('schema cache')
            ? 'جدول الطلبات غير مهيأ بعد في Supabase. شغل supabase/schema.sql'
            : error.message || 'فشل جلب الطلبات من Supabase'
        );
      }

      const orders = data || [];

      return {
        orders,
        total: typeof count === 'number' ? count : orders.length,
      };
    }

    const params = new URLSearchParams();
    params.set('limit', String(limit));
    params.set('offset', String(offset));
    if (filters?.status) params.set('status', filters.status);
    if (search) params.set('search', search);

    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch(`${API_BASE}/admin/orders?${params.toString()}`, {
        headers: authHeaders,
      });

      if (res.ok) {
        const json = await res.json();
        const headerTotal = Number.parseInt(res.headers.get('X-Total-Count') || '', 10);
        const orders = Array.isArray(json) ? json : [];

        return {
          orders,
          total: Number.isFinite(headerTotal) ? headerTotal : orders.length,
        };
      }
    } catch (e) {
      console.warn('Fallback admin orders fetch notice:', e);
    }

    return { orders: [], total: 0 };
  },

  // 8.1 Admin: Get Order By ID
  async adminGetOrderById(
    orderId: string
  ): Promise<Order> {
    if (
      isSupabaseConfigured &&
      supabase
    ) {
      try {
        const {
          data,
          error,
        } =
          await supabase
            .from('orders')
            .select(
              '*, order_items(*)'
            )
            .or(
              `id.eq.${orderId},order_number.eq.${orderId}`
            )
            .maybeSingle();

        if (
          !error &&
          data
        ) {
          return data;
        }
      } catch (err) {
        console.warn(
          'Supabase getOrderById notice:',
          err
        );
      }
    }

    const authHeaders =
      await getAuthHeaders();

    const res =
      await fetch(
        `${API_BASE}/admin/orders/${orderId}`,
        {
          headers:
            authHeaders,
        }
      );

    if (res.ok)
      return res.json();

    // The list endpoint is paged, so walk it until the order shows up.
    for (let offset = 0; offset < 1000; offset += 100) {
      const { orders, total } = await api.adminGetOrders({ limit: 100, offset });
      const found = orders.find(
        (o) => o.id === orderId || o.order_number === orderId
      );

      if (found) return found;
      if (orders.length === 0 || offset + orders.length >= total) break;
    }

    throw new Error(
      'الطلب غير موجود'
    );
  },

  // 8.9 Admin: Update only an order item's size. RLS limits this to current variants.
  async adminUpdateOrderItemSize(
    orderId: string,
    itemId: string,
    size: string
  ): Promise<Pick<OrderItem, 'id' | 'order_id' | 'size'>> {
    if (!isSupabaseConfigured || !supabase) {
      throw new Error('قاعدة البيانات غير متاحة لتحديث المقاس');
    }

    const { data, error } = await supabase
      .from('order_items')
      .update({ size })
      .eq('id', itemId)
      .eq('order_id', orderId)
      .select('id, order_id, size')
      .single();

    if (error || !data) {
      throw new Error(error?.message || 'فشل تحديث مقاس القطعة');
    }

    return data as Pick<OrderItem, 'id' | 'order_id' | 'size'>;
  },

  // 9. Admin: Update Order Status
  async adminUpdateOrderStatus(
    orderId: string,
    status: string,
    changedBy = 'admin'
  ): Promise<Order> {
    if (
      isSupabaseConfigured &&
      supabase
    ) {
      try {
        const {
          data,
          error,
        } =
          await supabase
            .from('orders')
            .update({
              status,
              updated_at:
                new Date().toISOString(),
            })
            .eq('id', orderId)
            .select(
              '*, order_items(*)'
            )
            .single();

        if (
          !error &&
          data
        ) {
          await supabase
            .from(
              'order_status_history'
            )
            .insert({
              order_id:
                orderId,
              status,
              changed_by:
                changedBy,
            });

          return data;
        }
      } catch (err) {
        console.warn(
          'Supabase adminUpdateOrderStatus notice:',
          err
        );
      }
    }

    const authHeaders =
      await getAuthHeaders();

    const res =
      await fetch(
        `${API_BASE}/admin/orders/${orderId}/status`,
        {
          method:
            'PATCH',
          headers:
            authHeaders,
          body: JSON.stringify({
            status,
            changed_by:
              changedBy,
          }),
        }
      );

    if (!res.ok) {
      const err =
        await res
          .json()
          .catch(() => ({}));

      throw new Error(
        err.error ||
          'فشل تحديث حالة الطلب'
      );
    }

    return res.json();
  },

  // 9.1 Admin: Delete Order
  async adminDeleteOrder(
    orderId: string
  ): Promise<{
    success: boolean;
    message?: string;
  }> {
    if (
      isSupabaseConfigured &&
      supabase
    ) {
      try {
        const {
          data: ord,
        } = await supabase
          .from('orders')
          .select(
            'id, order_number'
          )
          .or(
            `id.eq.${orderId},order_number.eq.${orderId}`
          )
          .maybeSingle();

        const targetId =
          ord?.id ||
          orderId;

        await supabase
          .from(
            'order_status_history'
          )
          .delete()
          .eq(
            'order_id',
            targetId
          );

        await supabase
          .from('order_items')
          .delete()
          .eq(
            'order_id',
            targetId
          );

        const {
          error: delErr,
        } = await supabase
          .from('orders')
          .delete()
          .eq(
            'id',
            targetId
          );

        if (delErr) {
          console.warn(
            'Supabase adminDeleteOrder notice:',
            delErr
          );
        }
      } catch (err) {
        console.warn(
          'Supabase adminDeleteOrder call notice:',
          err
        );
      }
    }

    const authHeaders =
      await getAuthHeaders();

    const res =
      await fetch(
        `${API_BASE}/admin/orders/${orderId}`,
        {
          method:
            'DELETE',
          headers:
            authHeaders,
        }
      );

    if (!res.ok) {
      const err =
        await res
          .json()
          .catch(() => ({}));

      throw new Error(
        err.error ||
          'فشل حذف الطلب'
      );
    }

    return res.json();
  },

  // 9.2 Admin: Get Customers
  async adminGetCustomers(): Promise<any[]> {
    if (isSupabaseConfigured && supabase) {
      try {
        const { data, error } = await supabase
          .from('customers')
          .select('*')
          .order('last_order_at', { ascending: false });

        if (!error && Array.isArray(data)) {
          return data;
        }
      } catch (err) {
        console.warn('Supabase adminGetCustomers error:', err);
      }
    }

    const authHeaders = await getAuthHeaders();
    const res = await fetch(`${API_BASE}/admin/customers`, {
      headers: authHeaders,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'فشل جلب بيانات العملاء');
    }
    const json = await res.json();
    return json.customers || [];
  },

  // 9.3 Admin: Delete Customer
  async adminDeleteCustomer(
    customerId: string
  ): Promise<{
    success: boolean;
    message?: string;
  }> {
    if (isSupabaseConfigured && supabase) {
      try {
        await supabase
          .from('orders')
          .update({ customer_id: null })
          .eq('customer_id', customerId);

        const { error } = await supabase
          .from('customers')
          .delete()
          .eq('id', customerId);

        if (error) {
          console.warn('Supabase adminDeleteCustomer notice:', error);
        }
      } catch (err) {
        console.warn('Supabase adminDeleteCustomer error:', err);
      }
    }

    const authHeaders = await getAuthHeaders();
    const res = await fetch(`${API_BASE}/admin/customers/${customerId}`, {
      method: 'DELETE',
      headers: authHeaders,
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'فشل حذف العميل');
    }

    return res.json();
  },

  // 10. Admin: Create Product
  async adminCreateProduct(
    productData: any
  ): Promise<Product> {
    if (
      isSupabaseConfigured &&
      supabase
    ) {
      try {
        const {
          data: newProd,
          error: prodErr,
        } =
          await supabase
            .from('products')
            .insert({
              name:
                productData.name,
              name_en:
                productData.name_en ||
                null,
              slug:
                productData.slug,
              description:
                productData.description ||
                '',
              description_en:
                productData.description_en ||
                null,
              fabric_details:
                productData.fabric_details ||
                '',
              fabric_details_en:
                productData.fabric_details_en ||
                null,
              price:
                productData.price,
              compare_at_price:
                productData.compare_at_price ||
                null,
              category_id:
                productData.category_id,
              is_active:
                productData.is_active ??
                true,
              is_featured:
                productData.is_featured ??
                false,
              is_new:
                productData.is_new ??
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
              productData.images
            ) &&
            productData.images.length >
              0
          ) {
            await supabase
              .from(
                'product_images'
              )
              .insert(
                productData.images.map(
                  (
                    img: any,
                    idx: number
                  ) => ({
                    product_id:
                      newProd.id,
                    image_url:
                      img.image_url,
                    color:
                      img.color || null,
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
              productData.variants
            ) &&
            productData.variants.length >
              0
          ) {
            await supabase
              .from(
                'product_variants'
              )
              .insert(
                productData.variants.map(
                  (
                    v: any
                  ) => ({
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

          invalidateApiCache(
            'product'
          );

          return newProd;
        }
      } catch (err) {
        console.warn(
          'Supabase adminCreateProduct notice:',
          err
        );
      }
    }

    const authHeaders =
      await getAuthHeaders();

    const res =
      await fetch(
        `${API_BASE}/admin/products`,
        {
          method:
            'POST',
          headers:
            authHeaders,
          body: JSON.stringify(
            productData
          ),
        }
      );

    if (!res.ok) {
      const err =
        await res
          .json()
          .catch(() => ({}));

      throw new Error(
        err.error ||
          'فشل إنشاء المنتج'
      );
    }

    invalidateApiCache(
      'product'
    );

    return res.json();
  },

  // 11. Admin: Update Product
  async adminUpdateProduct(
    id: string,
    productData: any
  ): Promise<Product> {
    if (
      isSupabaseConfigured &&
      supabase
    ) {
      // One database call writes the product, its images and its variants, so a
      // failure part way through rolls the whole save back instead of leaving a
      // live product with its pictures or sizes deleted. Set this to false to
      // fall back to the step-by-step path below.
      if (USE_ATOMIC_PRODUCT_SAVE) {
        // A save that arrives with no variants must not wipe the ones the
        // product already has. The function prunes anything it is not given,
        // so an empty list is only honoured when the database is empty too -
        // otherwise the variants are left alone and the caller is told.
        let variantsPayload = Array.isArray(productData.variants)
          ? productData.variants
          : null;
        if (variantsPayload && variantsPayload.length === 0) {
          const { count } = await supabase
            .from('product_variants')
            .select('id', { count: 'exact', head: true })
            .eq('product_id', id);
          if ((count || 0) > 0) {
            variantsPayload = null;
            console.warn(
              'adminUpdateProduct: the form sent no variants but the product has ' +
                count +
                '. Variants left untouched.'
            );
          }
        }

        const { error: rpcError } = await supabase.rpc('admin_save_product', {
          p_product: {
            id,
            name: productData.name,
            name_en: productData.name_en ?? null,
            slug: productData.slug,
            description: productData.description,
            description_en: productData.description_en ?? null,
            fabric_details: productData.fabric_details,
            fabric_details_en: productData.fabric_details_en ?? null,
            supplier_url: productData.supplier_url ?? null,
            sort_order: productData.sort_order ?? null,
            category_id: productData.category_id || null,
            price: productData.price,
            compare_at_price: productData.compare_at_price ?? null,
            is_active: productData.is_active,
            is_featured: productData.is_featured,
            is_new: productData.is_new,
          },
          p_images: Array.isArray(productData.images)
            ? productData.images.map((img: any, idx: number) => ({
                image_url: img.image_url,
                color: img.color || null,
                sort_order: idx,
                is_primary: idx === 0 || Boolean(img.is_primary),
              }))
            : null,
          p_variants: Array.isArray(variantsPayload)
            ? variantsPayload.map((v: any) => ({
                id: v.id || null,
                color: v.color,
                color_hex: v.color_hex || '#333333',
                size: v.size,
                stock_quantity: Number(v.stock_quantity) || 0,
              }))
            : null,
        });

        if (rpcError) throw rpcError;

        invalidateApiCache('product');

        const { data: saved } = await supabase
          .from('products')
          .select('*, category:categories(*), images:product_images(*), variants:product_variants(*)')
          .eq('id', id)
          .maybeSingle();

        return (saved || { id }) as unknown as Product;
      }

      try {
        const {
          data: updatedProd,
          error: prodErr,
        } =
          await supabase
            .from('products')
            .update({
              name:
                productData.name,
              name_en:
                productData.name_en ||
                null,
              slug:
                productData.slug,
              description:
                productData.description,
              description_en:
                productData.description_en ||
                null,
              fabric_details:
                productData.fabric_details,
              fabric_details_en:
                productData.fabric_details_en ||
                null,
              price:
                productData.price,
              compare_at_price:
                productData.compare_at_price,
              category_id:
                productData.category_id,
              is_active:
                productData.is_active,
              is_featured:
                productData.is_featured,
              is_new:
                productData.is_new,
              sort_order:
                productData.sort_order === undefined ||
                productData.sort_order === null ||
                productData.sort_order === ''
                  ? null
                  : Number(productData.sort_order),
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
              productData.images
            )
          ) {
            await supabase
              .from(
                'product_images'
              )
              .delete()
              .eq(
                'product_id',
                id
              );

            if (
              productData.images.length >
                0
            ) {
              await supabase
                .from(
                  'product_images'
                )
                .insert(
                  productData.images.map(
                    (
                      img: any,
                      idx: number
                    ) => ({
                      product_id:
                        id,
                      image_url:
                        img.image_url,
                      color:
                        img.color || null,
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

          if (
            Array.isArray(
              productData.variants
            )
          ) {
            const {
              error:
                variantsDeleteError,
            } =
              await supabase
                .from(
                  'product_variants'
                )
                .delete()
                .eq(
                  'product_id',
                  id
                );

            if (
              variantsDeleteError
            ) {
              throw variantsDeleteError;
            }

            if (
              productData.variants.length >
              0
            ) {
              const {
                error:
                  variantsInsertError,
              } =
                await supabase
                  .from(
                    'product_variants'
                  )
                  .insert(
                    productData.variants.map(
                      (v: any) => ({
                        product_id:
                          id,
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

              if (
                variantsInsertError
              ) {
                throw variantsInsertError;
              }
            }
          }

          invalidateApiCache(
            'product'
          );

          return updatedProd;
        }
      } catch (err) {
        console.warn(
          'Supabase adminUpdateProduct notice:',
          err
        );
      }
    }

    const authHeaders =
      await getAuthHeaders();

    const res =
      await fetch(
        `${API_BASE}/admin/products/${id}`,
        {
          method:
            'PUT',
          headers:
            authHeaders,
          body: JSON.stringify(
            productData
          ),
        }
      );

    if (!res.ok) {
      const err =
        await res
          .json()
          .catch(() => ({}));

      throw new Error(
        err.error ||
          'فشل تحديث المنتج'
      );
    }

    invalidateApiCache(
      'product'
    );

    return res.json();
  },

  /**
   * Supplier link for one product. It is no longer part of the public catalogue
   * record, so it comes from an authenticated admin route instead.
   */
  async adminGetSupplierSource(
    productId: string
  ): Promise<{ slug: string; url: string } | null> {
    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch(
        `${API_BASE}/admin/products/${productId}/supplier-source`,
        { headers: authHeaders }
      );
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  },

  async adminGetSupplierDetails(): Promise<AdminSupplierDetails[]> {
    const authHeaders = await getAuthHeaders();
    const res = await fetch(`${API_BASE}/admin/products/supplier-details`, {
      headers: authHeaders,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'تعذر تحميل بيانات المورد.');
    }
    return res.json();
  },

  async adminGetSupplierDetailsForProduct(productId: string): Promise<AdminSupplierDetails | null> {
    const authHeaders = await getAuthHeaders();
    const res = await fetch(
      `${API_BASE}/admin/products/${encodeURIComponent(productId)}/supplier-details`,
      { headers: authHeaders }
    );
    if (res.status === 404) return null;
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'تعذر تحميل بيانات المورد.');
    }
    return res.json();
  },

  async adminSaveSupplierDetails(
    productId: string,
    details: Omit<AdminSupplierDetails, 'product_id'>
  ): Promise<AdminSupplierDetails | null> {
    const authHeaders = await getAuthHeaders();
    const res = await fetch(
      `${API_BASE}/admin/products/${encodeURIComponent(productId)}/supplier-details`,
      {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify(details),
      }
    );
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'تعذر حفظ بيانات المورد.');
    }
    return res.json();
  },

  /**
   * Save only the storefront position of a product.
   * Deliberately narrow: the admin list edits the position inline, and a full
   * product update would overwrite the rest of the record with empty values.
   */
  async adminUpdateProductOrder(
    id: string,
    sortOrder: number | null
  ): Promise<boolean> {
    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase
        .from('products')
        .update({
          sort_order: sortOrder,
          updated_at: new Date().toISOString(),
        })
        .eq('id', id);
      if (error) throw error;
      return true;
    }
    return false;
  },

  // 12. Admin: Archive Product
  async adminArchiveProduct(
    id: string
  ): Promise<void> {
    if (
      isSupabaseConfigured &&
      supabase
    ) {
      try {
        const {
          data: archivedProduct,
          error,
        } =
          await supabase
            .from('products')
            .update({
              is_active:
                false,
              updated_at:
                new Date().toISOString(),
            })
            .eq(
              'id',
              id
            )
            .select('id')
            .maybeSingle();

        // Supabase can return no error when row-level security silently
        // filters an UPDATE. Only report success when a row was actually changed.
        if (!error && archivedProduct?.id) {
          invalidateApiCache(
            'product'
          );

          return;
        }
      } catch (err) {
        console.warn(
          'Supabase adminArchiveProduct notice:',
          err
        );
      }
    }

    const authHeaders =
      await getAuthHeaders();

    const res =
      await fetch(
        `${API_BASE}/admin/products/${id}/archive`,
        {
          method:
            'POST',
          headers:
            authHeaders,
        }
      );

    if (!res.ok) {
      const err =
        await res
          .json()
          .catch(() => ({}));

      throw new Error(
        err.error ||
          'فشل أرشفة المنتج'
      );
    }

    invalidateApiCache(
      'product'
    );
  },

  // 12.1 Admin: Permanent Delete Product
  async adminDeleteProduct(
    id: string
  ): Promise<void> {
    if (
      isSupabaseConfigured &&
      supabase
    ) {
      const {
        error,
      } =
        await supabase
          .from('products')
          .delete()
          .eq(
            'id',
            id
          );

      if (error) {
        throw new Error(
          error.message ||
            'فشل حذف المنتج من قاعدة البيانات.'
        );
      }

      invalidateApiCache(
        'product'
      );

      return;
    }

    const authHeaders =
      await getAuthHeaders();

    const res =
      await fetch(
        `${API_BASE}/admin/products/${id}`,
        {
          method:
            'DELETE',
          headers:
            authHeaders,
        }
      );

    if (!res.ok) {
      const err =
        await res
          .json()
          .catch(() => ({}));

      throw new Error(
        err.error ||
          'فشل حذف المنتج'
      );
    }

    invalidateApiCache(
      'product'
    );
  },

  // 13. Admin: Update Store Settings
  async adminUpdateSettings(
    settingsData: Partial<StoreSettings>
  ): Promise<StoreSettings> {
    if (
      isSupabaseConfigured &&
      supabase
    ) {
      try {
        const {
          data,
          error,
        } =
          await supabase
            .from(
              'store_settings'
            )
            .update({
              store_name:
                settingsData.store_name,
              shipping_fee:
                settingsData.shipping_fee,
              whatsapp_number:
                settingsData.whatsapp_number,
              phone_number:
                settingsData.phone_number,
              inspection_available:
                settingsData.inspection_available,
              exchange_policy:
                settingsData.exchange_policy,
              return_policy:
                settingsData.return_policy,
              cod_message:
                settingsData.cod_message,
              updated_at:
                new Date().toISOString(),
            })
            .neq(
              'id',
              '00000000-0000-0000-0000-000000000000'
            )
            .select()
            .single();

        if (
          !error &&
          data
        ) {
          return data;
        }
      } catch (err) {
        console.warn(
          'Supabase adminUpdateSettings notice:',
          err
        );
      }
    }

    const authHeaders =
      await getAuthHeaders();

    const res =
      await fetch(
        `${API_BASE}/admin/settings`,
        {
          method:
            'PUT',
          headers:
            authHeaders,
          body: JSON.stringify(
            settingsData
          ),
        }
      );

    if (!res.ok) {
      const err =
        await res
          .json()
          .catch(() => ({}));

      throw new Error(
        err.error ||
          'فشل تحديث الإعدادات'
      );
    }

    return res.json();
  },

  // 14. Store Content CMS
  async getStoreContent(): Promise<StoreContent> {
    if (
      isSupabaseConfigured &&
      supabase
    ) {
      try {
        const {
          data,
          error,
        } =
          await supabase
            .from(
              'store_content'
            )
            .select('*')
            .limit(1)
            .maybeSingle();

        if (
          !error &&
          data
        ) {
          return data;
        }
      } catch (err) {
        console.warn(
          'Supabase getStoreContent notice:',
          err
        );
      }
    }

    const res =
      await fetch(
        `${API_BASE}/content`
      );

    if (!res.ok) {
      throw new Error(
        'فشل جلب محتوى المتجر'
      );
    }

    return res.json();
  },

  // 14.1 Admin: Upload Store Image
  async uploadStoreImage(
    file: File
  ): Promise<string> {
    if (!isSupabaseConfigured || !supabase) {
      throw new Error('قاعدة بيانات Supabase غير متصلة.');
    }

    if (!file.type.startsWith('image/')) {
      throw new Error('الملف المختار يجب أن يكون صورة.');
    }

    const { main: optimizedFile } = await optimizeImageForUpload(file);
    const fileName = `editorial-${Date.now()}-${Math.random()
      .toString(36)
      .slice(2, 8)}-1200.webp`;
    const path = `editorial/${fileName}`;

    const { error } = await supabase.storage
      .from('site-images')
      .upload(path, optimizedFile, {
        cacheControl: '31536000',
        upsert: false,
        contentType: 'image/webp',
      });

    if (error) {
      throw new Error(error.message || 'فشل رفع الصورة');
    }

    const { data } = supabase.storage
      .from('site-images')
      .getPublicUrl(path);

    if (!data?.publicUrl) {
      throw new Error('تعذر الحصول على رابط الصورة بعد الرفع.');
    }

    return data.publicUrl;
  },

  async adminUpdateStoreContent(
    contentData: Partial<StoreContent>
  ): Promise<StoreContent> {
    if (
      isSupabaseConfigured &&
      supabase
    ) {
      try {
        const {
          data,
          error,
        } =
          await supabase
            .from(
              'store_content'
            )
            .update({
              ...contentData,
              updated_at:
                new Date().toISOString(),
            })
            .neq(
              'id',
              '00000000-0000-0000-0000-000000000000'
            )
            .select()
            .single();

        if (
          !error &&
          data
        ) {
          return data;
        }
      } catch (err) {
        console.warn(
          'Supabase adminUpdateStoreContent notice:',
          err
        );
      }
    }

    const authHeaders =
      await getAuthHeaders();

    const res =
      await fetch(
        `${API_BASE}/admin/content`,
        {
          method:
            'PUT',
          headers:
            authHeaders,
          body: JSON.stringify(
            contentData
          ),
        }
      );

    if (!res.ok) {
      const err =
        await res
          .json()
          .catch(() => ({}));

      throw new Error(
        err.error ||
          'فشل تحديث محتوى المتجر'
      );
    }

    return res.json();
  },

  // 15. Contact & Social Settings
  async getContactSocial(): Promise<ContactSocialSettings> {
    if (
      isSupabaseConfigured &&
      supabase
    ) {
      try {
        const {
          data,
          error,
        } =
          await supabase
            .from(
              'contact_social_settings'
            )
            .select('*')
            .limit(1)
            .maybeSingle();

        if (
          !error &&
          data
        ) {
          return data;
        }
      } catch (err) {
        console.warn(
          'Supabase getContactSocial notice:',
          err
        );
      }
    }

    const res =
      await fetch(
        `${API_BASE}/contact-social`
      );

    if (!res.ok) {
      throw new Error(
        'فشل جلب بيانات التواصل والسوشيال'
      );
    }

    return res.json();
  },

  async adminUpdateContactSocial(
    socialData: Partial<ContactSocialSettings>
  ): Promise<ContactSocialSettings> {
    if (
      isSupabaseConfigured &&
      supabase
    ) {
      try {
        const {
          data,
          error,
        } =
          await supabase
            .from(
              'contact_social_settings'
            )
            .update({
              ...socialData,
              updated_at:
                new Date().toISOString(),
            })
            .neq(
              'id',
              '00000000-0000-0000-0000-000000000000'
            )
            .select()
            .single();

        if (
          !error &&
          data
        ) {
          return data;
        }
      } catch (err) {
        console.warn(
          'Supabase adminUpdateContactSocial notice:',
          err
        );
      }
    }

    const authHeaders =
      await getAuthHeaders();

    const res =
      await fetch(
        `${API_BASE}/admin/contact-social`,
        {
          method:
            'PUT',
          headers:
            authHeaders,
          body: JSON.stringify(
            socialData
          ),
        }
      );

    if (!res.ok) {
      const err =
        await res
          .json()
          .catch(() => ({}));

      throw new Error(
        err.error ||
          'فشل تحديث بيانات التواصل'
      );
    }

    return res.json();
  },

  // 16. Admin Category Management
  async adminGetCategories(): Promise<Category[]> {
    if (
      isSupabaseConfigured &&
      supabase
    ) {
      try {
        const {
          data,
          error,
        } =
          await supabase
            .from(
              'categories'
            )
            .select('*')
            .order(
              'created_at',
              {
                ascending:
                  true,
              }
            );

        if (
          !error &&
          data
        ) {
          return data;
        }
      } catch (err) {
        console.warn(
          'Supabase adminGetCategories notice:',
          err
        );
      }
    }

    const authHeaders =
      await getAuthHeaders();

    const res =
      await fetch(
        `${API_BASE}/admin/categories`,
        {
          headers:
            authHeaders,
        }
      );

    if (!res.ok) {
      throw new Error(
        'فشل جلب الأقسام'
      );
    }

    return res.json();
  },

  async adminCreateCategory(
    catData: {
      name: string;
      name_en?: string;
      slug: string;
      image_url?: string;
    }
  ): Promise<Category> {
    if (
      isSupabaseConfigured &&
      supabase
    ) {
      try {
        const {
          data,
          error,
        } =
          await supabase
            .from(
              'categories'
            )
            .insert({
              name:
                catData.name,
              name_en:
                catData.name_en ||
                null,
              slug:
                catData.slug,
              image_url:
                catData.image_url ||
                null,
              is_active:
                true,
            })
            .select()
            .single();

        if (
          !error &&
          data
        ) {
          invalidateApiCache(
            'categories'
          );

          return data;
        }
      } catch (err) {
        console.warn(
          'Supabase adminCreateCategory notice:',
          err
        );
      }
    }

    const authHeaders =
      await getAuthHeaders();

    const res =
      await fetch(
        `${API_BASE}/admin/categories`,
        {
          method:
            'POST',
          headers:
            authHeaders,
          body: JSON.stringify(
            catData
          ),
        }
      );

    if (!res.ok) {
      const err =
        await res
          .json()
          .catch(() => ({}));

      throw new Error(
        err.error ||
          'فشل إضافة القسم'
      );
    }

    invalidateApiCache(
      'categories'
    );

    return res.json();
  },

  async adminUpdateCategory(
    id: string,
    catData: Partial<Category>
  ): Promise<Category> {
    if (
      isSupabaseConfigured &&
      supabase
    ) {
      try {
        const {
          data,
          error,
        } =
          await supabase
            .from(
              'categories'
            )
            .update({
              name:
                catData.name,
              name_en:
                catData.name_en,
              slug:
                catData.slug,
              image_url:
                catData.image_url,
              is_active:
                catData.is_active,
            })
            .eq(
              'id',
              id
            )
            .select()
            .single();

        if (
          !error &&
          data
        ) {
          invalidateApiCache(
            'categories'
          );

          return data;
        }
      } catch (err) {
        console.warn(
          'Supabase adminUpdateCategory notice:',
          err
        );
      }
    }

    const authHeaders =
      await getAuthHeaders();

    const res =
      await fetch(
        `${API_BASE}/admin/categories/${id}`,
        {
          method:
            'PUT',
          headers:
            authHeaders,
          body: JSON.stringify(
            catData
          ),
        }
      );

    if (!res.ok) {
      const err =
        await res
          .json()
          .catch(() => ({}));

      throw new Error(
        err.error ||
          'فشل تحديث القسم'
      );
    }

    invalidateApiCache(
      'categories'
    );

    return res.json();
  },

  async adminArchiveCategory(
    id: string
  ): Promise<void> {
    if (
      isSupabaseConfigured &&
      supabase
    ) {
      try {
        const {
          error,
        } =
          await supabase
            .from(
              'categories'
            )
            .update({
              is_active:
                false,
            })
            .eq(
              'id',
              id
            );

        if (!error) {
          invalidateApiCache(
            'categories'
          );

          return;
        }
      } catch (err) {
        console.warn(
          'Supabase adminArchiveCategory notice:',
          err
        );
      }
    }

    const authHeaders =
      await getAuthHeaders();

    const res =
      await fetch(
        `${API_BASE}/admin/categories/${id}/archive`,
        {
          method:
            'POST',
          headers:
            authHeaders,
        }
      );

    if (!res.ok) {
      const err =
        await res
          .json()
          .catch(() => ({}));

      throw new Error(
        err.error ||
          'فشل أرشفة القسم'
      );
    }

    invalidateApiCache(
      'categories'
    );
  },

  // 19. Admin: Permanent Delete Category
  async adminDeleteCategory(
    id: string
  ): Promise<void> {
    if (
      isSupabaseConfigured &&
      supabase
    ) {
      const {
        error:
          disassociateError,
      } = await supabase
        .from('products')
        .update({
          category_id:
            null,
        })
        .eq(
          'category_id',
          id
        );

      if (
        disassociateError
      ) {
        console.warn(
          'Disassociate products notice:',
          disassociateError
        );
      }

      const {
        error,
      } =
        await supabase
          .from(
            'categories'
          )
          .delete()
          .eq(
            'id',
            id
          );

      if (error) {
        throw new Error(
          error.message ||
            'فشل حذف القسم من قاعدة البيانات.'
        );
      }

      invalidateApiCache(
        'categories'
      );

      invalidateApiCache(
        'products'
      );

      return;
    }

    const authHeaders =
      await getAuthHeaders();

    const res =
      await fetch(
        `${API_BASE}/admin/categories/${id}`,
        {
          method:
            'DELETE',
          headers:
            authHeaders,
        }
      );

    if (!res.ok) {
      const err =
        await res
          .json()
          .catch(() => ({}));

      throw new Error(
        err.error ||
          'فشل حذف القسم'
      );
    }

    invalidateApiCache(
      'categories'
    );

    invalidateApiCache(
      'products'
    );
  },

  // 20. Admin: Delete Product Variant
  async adminDeleteVariant(
    variantId: string
  ): Promise<void> {
    if (
      isSupabaseConfigured &&
      supabase
    ) {
      const {
        error,
      } =
        await supabase
          .from(
            'product_variants'
          )
          .delete()
          .eq(
            'id',
            variantId
          );

      if (error) {
        throw new Error(
          error.message ||
            'فشل حذف متغير المنتج.'
        );
      }

      return;
    }

    const authHeaders =
      await getAuthHeaders();

    const res =
      await fetch(
        `${API_BASE}/admin/variants/${variantId}`,
        {
          method:
            'DELETE',
          headers:
            authHeaders,
        }
      );

    if (!res.ok) {
      const err =
        await res
          .json()
          .catch(() => ({}));

      throw new Error(
        err.error ||
          'فشل حذف المتغير'
      );
    }
  },

  // 21. Product Reviews
  async getProductReviews(
    productId: string
  ): Promise<ProductReview[]> {
    if (
      isSupabaseConfigured &&
      supabase
    ) {
      const {
        data,
        error,
      } =
        await supabase
          .from(
            'product_reviews'
          )
          .select('*')
          .eq(
            'product_id',
            productId
          )
          .eq(
            'status',
            'approved'
          )
          .order(
            'created_at',
            {
              ascending:
                false,
            }
          );

      if (error) {
        throw new Error(
          error.message ||
            'تعذر جلب تقييمات المنتج'
        );
      }

      return data || [];
    }

    return [];
  },

  async getPublicReviews(): Promise<ProductReview[]> {
    if (
      isSupabaseConfigured &&
      supabase
    ) {
      const {
        data,
        error,
      } =
        await supabase
          .from(
            'product_reviews'
          )
          .select('*')
          .eq(
            'status',
            'approved'
          )
          .order(
            'created_at',
            {
              ascending:
                false,
            }
          )
          .limit(20);

      if (error) {
        throw new Error(
          error.message ||
            'تعذر جلب آراء العملاء'
        );
      }

      return data || [];
    }

    return [];
  },

  async createProductReview(
    data: {
      product_id?: string | null;
      customer_name: string;
      rating: number;
      review_text: string;
    }
  ): Promise<{
    success: boolean;
  }> {
    if (
      isSupabaseConfigured &&
      supabase
    ) {
      const {
        error,
      } =
        await supabase
          .from(
            'product_reviews'
          )
          .insert({
            product_id:
              data.product_id ?? null,
            customer_name:
              data.customer_name.trim(),
            rating:
              Number(
                data.rating
              ),
            review_text:
              data.review_text.trim(),
            status:
              'pending',
          });

      if (error) {
        throw new Error(
          error.message ||
            'تعذر إرسال التقييم'
        );
      }

      return {
        success: true,
      };
    }

    throw new Error(
      'قاعدة بيانات Supabase غير متصلة.'
    );
  },

  // 21.1 Admin: Get All Product Reviews
  async adminGetProductReviews(
    productId?: string
  ): Promise<ProductReview[]> {
    if (
      isSupabaseConfigured &&
      supabase
    ) {
      let query =
        supabase
          .from(
            'product_reviews'
          )
          .select('*')
          .order(
            'created_at',
            {
              ascending:
                false,
            }
          );

      if (productId) {
        query =
          query.eq(
            'product_id',
            productId
          );
      }

      const {
        data,
        error,
      } = await query;

      if (error) {
        throw new Error(
          error.message ||
            'فشل جلب تقييمات المنتجات'
        );
      }

      return data || [];
    }

    throw new Error(
      'قاعدة بيانات Supabase غير متصلة.'
    );
  },

  // 21.2 Admin: Create Product Review
  async adminCreateProductReview(
    data: {
      product_id?: string | null;
      customer_name: string;
      rating: number;
      review_text: string;
      status?: ProductReview['status'];
    }
  ): Promise<ProductReview> {
    if (
      isSupabaseConfigured &&
      supabase
    ) {
      const {
        data: review,
        error,
      } =
        await supabase
          .from(
            'product_reviews'
          )
          .insert({
            product_id:
              data.product_id ?? null,
            customer_name:
              data.customer_name.trim(),
            rating:
              Number(
                data.rating
              ),
            review_text:
              data.review_text.trim(),
            status:
              data.status ||
              'approved',
          })
          .select()
          .single();

      if (
        error ||
        !review
      ) {
        throw new Error(
          error?.message ||
            'فشل إضافة التقييم'
        );
      }

      return review;
    }

    throw new Error(
      'قاعدة بيانات Supabase غير متصلة.'
    );
  },

  // 21.3 Admin: Update Product Review
  async adminUpdateProductReview(
    id: string,
    updates: Partial<
      Pick<
        ProductReview,
        | 'product_id'
        | 'customer_name'
        | 'rating'
        | 'review_text'
        | 'status'
      >
    >
  ): Promise<ProductReview> {
    if (
      isSupabaseConfigured &&
      supabase
    ) {
      const payload: Record<
        string,
        any
      > = {
        updated_at:
          new Date().toISOString(),
      };

      if (
        updates.product_id !==
        undefined
      ) {
        payload.product_id =
          updates.product_id;
      }

      if (
        updates.customer_name !==
        undefined
      ) {
        payload.customer_name =
          updates.customer_name.trim();
      }

      if (
        updates.rating !==
        undefined
      ) {
        payload.rating =
          Number(
            updates.rating
          );
      }

      if (
        updates.review_text !==
        undefined
      ) {
        payload.review_text =
          updates.review_text.trim();
      }

      if (
        updates.status !==
        undefined
      ) {
        payload.status =
          updates.status;
      }

      const {
        data,
        error,
      } =
        await supabase
          .from(
            'product_reviews'
          )
          .update(
            payload
          )
          .eq(
            'id',
            id
          )
          .select()
          .single();

      if (
        error ||
        !data
      ) {
        throw new Error(
          error?.message ||
            'فشل تحديث التقييم'
        );
      }

      return data;
    }

    throw new Error(
      'قاعدة بيانات Supabase غير متصلة.'
    );
  },

  // 21.4 Admin: Delete Product Review
  async adminDeleteProductReview(
    id: string
  ): Promise<void> {
    if (
      isSupabaseConfigured &&
      supabase
    ) {
      const {
        error,
      } =
        await supabase
          .from(
            'product_reviews'
          )
          .delete()
          .eq(
            'id',
            id
          );

      if (error) {
        throw new Error(
          error.message ||
            'فشل حذف التقييم'
        );
      }

      return;
    }

    throw new Error(
      'قاعدة بيانات Supabase غير متصلة.'
    );
  },

  // 22. Product Comments
  async getProductComments(
    productId: string
  ): Promise<ProductComment[]> {
    if (
      isSupabaseConfigured &&
      supabase
    ) {
      const {
        data,
        error,
      } =
        await supabase
          .from(
            'product_comments'
          )
          .select('*')
          .eq(
            'product_id',
            productId
          )
          .eq(
            'status',
            'approved'
          )
          .order(
            'created_at',
            {
              ascending:
                false,
            }
          );

      if (error) {
        throw new Error(
          error.message ||
            'تعذر جلب تعليقات المنتج'
        );
      }

      return data || [];
    }

    return [];
  },

  // Public: Submit a customer comment
  async createProductComment(
    data: {
      product_id: string;
      customer_name: string;
      comment: string;
    }
  ): Promise<{
    success: boolean;
  }> {
    if (
      isSupabaseConfigured &&
      supabase
    ) {
      const {
        error,
      } =
        await supabase
          .from(
            'product_comments'
          )
          .insert({
            product_id:
              data.product_id,
            customer_name:
              data.customer_name.trim(),
            comment:
              data.comment.trim(),
            status:
              'pending',
          });

      if (error) {
        throw new Error(
          error.message ||
            'تعذر إرسال التعليق'
        );
      }

      return {
        success: true,
      };
    }

    throw new Error(
      'قاعدة بيانات Supabase غير متصلة.'
    );
  },

  // 22.1 Admin: Get All Product Comments
  async adminGetProductComments(
    productId?: string
  ): Promise<ProductComment[]> {
    if (
      isSupabaseConfigured &&
      supabase
    ) {
      let query =
        supabase
          .from(
            'product_comments'
          )
          .select('*')
          .order(
            'created_at',
            {
              ascending:
                false,
            }
          );

      if (productId) {
        query =
          query.eq(
            'product_id',
            productId
          );
      }

      const {
        data,
        error,
      } = await query;

      if (error) {
        throw new Error(
          error.message ||
            'فشل جلب تعليقات المنتجات'
        );
      }

      return data || [];
    }

    throw new Error(
      'قاعدة بيانات Supabase غير متصلة.'
    );
  },

  // 22.2 Admin: Create Product Comment
  async adminCreateProductComment(
    data: {
      product_id: string;
      customer_name: string;
      comment: string;
      status?: ProductComment['status'];
    }
  ): Promise<ProductComment> {
    if (
      isSupabaseConfigured &&
      supabase
    ) {
      const {
        data: comment,
        error,
      } =
        await supabase
          .from(
            'product_comments'
          )
          .insert({
            product_id:
              data.product_id,
            customer_name:
              data.customer_name.trim(),
            comment:
              data.comment.trim(),
            status:
              data.status ||
              'approved',
          })
          .select()
          .single();

      if (
        error ||
        !comment
      ) {
        throw new Error(
          error?.message ||
            'فشل إضافة التعليق'
        );
      }

      return comment;
    }

    throw new Error(
      'قاعدة بيانات Supabase غير متصلة.'
    );
  },

  // 22.3 Admin: Update Product Comment
  async adminUpdateProductComment(
    id: string,
    updates: Partial<
      Pick<
        ProductComment,
        | 'customer_name'
        | 'comment'
        | 'status'
      >
    >
  ): Promise<ProductComment> {
    if (
      isSupabaseConfigured &&
      supabase
    ) {
      const payload: Record<
        string,
        any
      > = {
        updated_at:
          new Date().toISOString(),
      };

      if (
        updates.customer_name !==
        undefined
      ) {
        payload.customer_name =
          updates.customer_name.trim();
      }

      if (
        updates.comment !==
        undefined
      ) {
        payload.comment =
          updates.comment.trim();
      }

      if (
        updates.status !==
        undefined
      ) {
        payload.status =
          updates.status;
      }

      const {
        data,
        error,
      } =
        await supabase
          .from(
            'product_comments'
          )
          .update(
            payload
          )
          .eq(
            'id',
            id
          )
          .select()
          .single();

      if (
        error ||
        !data
      ) {
        throw new Error(
          error?.message ||
            'فشل تحديث التعليق'
        );
      }

      return data;
    }

    throw new Error(
      'قاعدة بيانات Supabase غير متصلة.'
    );
  },

  // 22.4 Admin: Delete Product Comment
  async adminDeleteProductComment(
    id: string
  ): Promise<void> {
    if (
      isSupabaseConfigured &&
      supabase
    ) {
      const {
        error,
      } =
        await supabase
          .from(
            'product_comments'
          )
          .delete()
          .eq(
            'id',
            id
          );

      if (error) {
        throw new Error(
          error.message ||
            'فشل حذف التعليق'
        );
      }

      return;
    }

    throw new Error(
      'قاعدة بيانات Supabase غير متصلة.'
    );
  },

  // ============================================================================
  // Customer Order Tracking
  // ============================================================================
  async trackOrder(orderNumber: string, phone: string): Promise<any> {
    const res = await fetch(`${API_BASE}/orders/track`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        order_number: orderNumber.trim(),
        phone: phone.trim(),
      }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
      throw new Error(data.error || 'لم يتم العثور على طلب مطابق.');
    }

    return data.order;
  },

  // ============================================================================
  // Coupon Validation & Admin Management
  // ============================================================================
  async validateCoupon(code: string, subtotal: number, phone?: string): Promise<CouponValidationResult> {
    const res = await fetch(`${API_BASE}/coupons/validate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: code.trim().toUpperCase(), subtotal, phone: phone?.trim() || undefined }),
    });

    return res.json().catch(() => ({ valid: false, error: 'تعذر التحقق من الكوبون' }));
  },

  async adminGetCoupons(): Promise<Coupon[]> {
    const authHeaders = await getAuthHeaders();
    const res = await fetch(`${API_BASE}/admin/coupons`, {
      headers: authHeaders,
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'فشل جلب الكوبونات');
    }

    return res.json();
  },

  async adminCreateCoupon(coupon: Partial<Coupon>): Promise<Coupon> {
    const authHeaders = await getAuthHeaders();
    const res = await fetch(`${API_BASE}/admin/coupons`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify(coupon),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'فشل إنشاء الكوبون');
    }

    return res.json();
  },

  async adminUpdateCoupon(id: string, updates: Partial<Coupon>): Promise<Coupon> {
    const authHeaders = await getAuthHeaders();
    const res = await fetch(`${API_BASE}/admin/coupons/${id}`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify(updates),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'فشل تحديث الكوبون');
    }

    return res.json();
  },

  async adminDeleteCoupon(id: string): Promise<void> {
    const authHeaders = await getAuthHeaders();
    const res = await fetch(`${API_BASE}/admin/coupons/${id}`, {
      method: 'DELETE',
      headers: authHeaders,
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'فشل حذف الكوبون');
    }
  },

  // ============================================================================
  // Product Analytics & Funnel Tracking
  // ============================================================================
  async logAnalyticsEvent(event: AnalyticsEvent): Promise<void> {
    try {
      await fetch(`${API_BASE}/analytics/event`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(event),
      });
    } catch {
      // Non-blocking telemetry
    }
  },

  async adminGetAnalytics(): Promise<AnalyticsSummary | null> {
    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch(`${API_BASE}/admin/analytics`, {
        headers: {
          ...authHeaders,
          Accept: 'application/json',
        },
      });

      if (!res.ok) {
        return null;
      }

      const contentType = res.headers.get('content-type');
      if (contentType && !contentType.includes('application/json')) {
        return null;
      }

      const text = await res.text();
      if (!text || text.trim().startsWith('<')) {
        return null;
      }

      return JSON.parse(text);
    } catch {
      return null;
    }
  },

  // ============================================================================
  // Checkout Abandonment Tracking
  // ============================================================================
  async startCheckout(data: {
    session_id?: string;
    items_count: number;
    subtotal: number;
    customer_name?: string;
    phone?: string;
  }): Promise<void> {
    try {
      await fetch(`${API_BASE}/checkout/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
    } catch {
      // Non-blocking
    }
  },

  async adminGetAbandonedCheckouts(): Promise<AbandonedCheckout[]> {
    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch(`${API_BASE}/admin/abandoned-checkouts`, {
        headers: {
          ...authHeaders,
          Accept: 'application/json',
        },
      });

      if (!res.ok) {
        return [];
      }

      const contentType = res.headers.get('content-type');
      if (contentType && !contentType.includes('application/json')) {
        return [];
      }

      const text = await res.text();
      if (!text || text.trim().startsWith('<')) {
        return [];
      }

      return JSON.parse(text);
    } catch {
      return [];
    }
  },
};

// Every store read the pages depend on gets a deadline.
//
// A request that hangs (a stalled phone connection, a proxy that never
// answers) would otherwise leave its section loading forever, which looks
// exactly like an empty store. Wrapping here covers every caller at once, so a
// new section cannot forget it.
const READ_METHODS_WITH_DEADLINE = [
  'getStoreSettings',
  'getCategories',
  'getStoreContent',
  'getContactSocial',
  'getHeroSlides',
  'getProductsPage',
  'getProducts',
  'getProductBySlug',
  'getProductById',
  'getPublicReviews',
  'getProductReviews',
  'getProductComments',
] as const;

for (const method of READ_METHODS_WITH_DEADLINE) {
  const original = (api as Record<string, unknown>)[method];

  if (typeof original !== 'function') continue;

  (api as Record<string, unknown>)[method] = function deadlineWrapped(
    this: unknown,
    ...args: unknown[]
  ) {
    return withDeadline(
      (original as (...a: unknown[]) => Promise<unknown>).apply(this, args),
      method
    );
  };
}
