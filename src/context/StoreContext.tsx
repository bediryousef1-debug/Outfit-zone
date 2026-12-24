import React, { createContext, useContext, useEffect, useState } from 'react';
import { Category, ContactSocialSettings, HeroSlide, StoreContent, StoreSettings } from '../types';
import { api } from '../services/api';

interface StoreContextType {
settings: StoreSettings | null;
content: StoreContent | null;
contactSocial: ContactSocialSettings | null;
categories: Category[];
categoriesLoading: boolean;
categoriesError: string | null;
refreshCategories: () => Promise<void>;
heroSlides: HeroSlide[];
isLoading: boolean;
error: string | null;
refreshData: () => Promise<void>;
getWhatsAppUrl: (contextualMessage?: string) => string;
socialLinks: {
instagram?: string;
facebook?: string;
tiktok?: string;
messenger?: string;
};
}

const StoreContext = createContext<StoreContextType | undefined>(undefined);

// The last good category list, kept on the device.
//
// A phone on a flaky connection can lose one request and get an empty shop.
// This is the answer we already know, so the screen has something real to show
// while the request is retried instead of an empty state that looks like the
// store has nothing in it.
const CATEGORIES_CACHE_KEY = 'oz_categories_cache_v1';
const CATEGORIES_FRESH_MS = 5 * 60_000;

type CategoriesCache = { at: number; list: Category[] };

function readCategoriesCache(): CategoriesCache | null {
  try {
    const raw = localStorage.getItem(CATEGORIES_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CategoriesCache;
    if (!parsed || !Array.isArray(parsed.list) || parsed.list.length === 0) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCategoriesCache(list: Category[]) {
  try {
    localStorage.setItem(
      CATEGORIES_CACHE_KEY,
      JSON.stringify({ at: Date.now(), list })
    );
  } catch {
    // storage unavailable: the in-memory copy still holds for this session
  }
}

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
const [settings, setSettings] = useState<StoreSettings | null>(null);
const [content, setContent] = useState<StoreContent | null>(null);
const [contactSocial, setContactSocial] = useState<ContactSocialSettings | null>(null);
const [categories, setCategories] = useState<Category[]>(
  () => readCategoriesCache()?.list ?? []
);
const [categoriesAt, setCategoriesAt] = useState<number>(
  () => readCategoriesCache()?.at ?? 0
);
const [categoriesLoading, setCategoriesLoading] = useState(true);
const [categoriesError, setCategoriesError] = useState<string | null>(null);
const [heroSlides, setHeroSlides] = useState<HeroSlide[]>([]);
const [isLoading, setIsLoading] = useState(true);
const [error, setError] = useState<string | null>(null);

// Three tries with a short backoff, then keep the last good list on screen.
const loadCategories = async (attempt = 0): Promise<void> => {
setCategoriesLoading(true);
setCategoriesError(null);

try {
  const list = await api.getCategories({ fresh: attempt > 0 });

  if (!Array.isArray(list)) throw new Error('بيانات الأقسام وصلت بشكل غير متوقع');

  setCategories(list);
  setCategoriesAt(Date.now());
  writeCategoriesCache(list);
  setCategoriesLoading(false);
  return;
} catch (err) {
  // A request that ran out of time is not a blip to retry three times; the
  // visitor gets the retry card now instead of another eight seconds of grid.
  const timedOut = Boolean((err as { isTimeout?: boolean } | null)?.isTimeout);

  if (!timedOut && attempt < 2) {
    await new Promise((resolve) => setTimeout(resolve, 600 * Math.pow(2, attempt)));
    await loadCategories(attempt + 1);
    return;
  }

  const cached = readCategoriesCache();

  if (cached) {
    setCategories(cached.list);
    setCategoriesAt(cached.at);
  }

  setCategoriesError(
    err instanceof Error ? err.message : 'تعذر تحميل الأقسام'
  );
  setCategoriesLoading(false);
}
};

const loadData = async () => {
setIsLoading(true);
setError(null);

void loadCategories();

// Fetch hero slides independently so slower non-critical metadata cannot delay the first viewport.
void api.getHeroSlides()
  .then((data) => {
    setHeroSlides(data);
    return data;
  })
  .catch(() => {
    setHeroSlides([]);
    return [];
  });

try {
  const [settingsData, contentData, socialData] = await Promise.all([
    api.getStoreSettings().catch(() => ({
      id: 'default',
      store_name: 'Outfit Zone',
      shipping_fee: 80,
      shipping_fee_confirmed: false,
      whatsapp_number: '201271061218',
      phone_number: '01271061218',
      inspection_available: true,
      exchange_policy: 'استبدال المقاس بيتم بالتواصل معانا على واتساب، وبنأكد معاك لو التغيير متاح للموديل قبل أي خطوة.',
      return_policy: 'إرجاع المنتج متاح خلال 3 أيام في حالته الأصلية وبطاقة المنتج.',
      cod_message: 'الدفع عند الاستلام فقط لجميع المحافظات داخل مصر.',
    })),

    api.getStoreContent().catch(() => ({
      id: 'default',
      hero_title: 'WEAR IN THE ZONE',
      hero_subtitle: 'ستايل يومي بروح الشارع المصري',
      hero_button_text: 'تسوق الآن',
      hero_image_url: '/src/assets/images/hero_streetwear_editorial_1790342899745.jpg',
      featured_section_title: 'الموديلات الأكثر طلباً',
      new_arrivals_section_title: 'وصل حديثًا',
      categories_section_title: 'تسوق حسب الستايل والقَصّة',
      cta_title: 'انضم إلى مجتمع Outfit Zone',
      cta_text: 'قصات Box Fit و Oversized مريحة مصممة بعناية من خامات قطنية ثقيلة 240+ GSM تدوم معك.',
      announcement_text: 'الدفع عند الاستلام فقط داخل جميع محافظات مصر · معاينة مجانية للطلب قبل الدفع والاستلام',
      show_hero: true,
      show_featured: true,
      show_new_arrivals: true,
      show_categories: true,
      show_trust: true,
      show_contact_cta: true,
      about_text: 'براند مصري متخصص في ملابس الستريت وير الرجالي بقصات Box Fit و Oversized، مصممة بخامات قطنية ثقيلة لتمنحك الراحة والثقة يوميًا بروح الشارع.',
      about_story: 'انطلق Outfit Zone لتقديم ملابس شارع مصرية بجودة استثنائية وبدون مبالغة في الأسعار.',
      contact_text: 'فريق خدمة عملاء Outfit Zone جاهز للرد على استفساراتك يوميًا بخصوص المقاسات والشحن.',
      footer_text: 'براند مصري متخصص في ملابس الستريت وير الرجالي بقصات Box Fit و Oversized، مصممة بخامات قطنية ثقيلة لتمنحك الراحة والثقة يوميًا بروح الشارع.',
      shipping_text: 'شحن لجميع محافظات مصر خلال 2 إلى 5 أيام عمل.',
      inspection_text: 'معاينة مجانية للمنتج قبل الدفع والاستلام.',
      exchange_policy: 'استبدال المقاس بيتم بالتواصل معانا على واتساب، وبنأكد معاك لو التغيير متاح للموديل قبل أي خطوة.',
      return_policy: 'إرجاع المنتج متاح خلال 3 أيام في حالته الأصلية وبطاقة المنتج.',
      cod_text: 'الدفع عند الاستلام فقط لجميع المحافظات.',
    })),

    api.getContactSocial().catch(() => ({
      id: 'default',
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
    })),

  ]);

  setSettings(settingsData);
  setContent(contentData);
  setContactSocial(socialData);
} catch (err: any) {
  console.error('Failed to load store metadata:', err);
  setError(err.message || 'حدث خطأ في جلب بيانات المتجر');
} finally {
  setIsLoading(false);
}

};

useEffect(() => {
loadData();
}, []);

// Coming back to the app, or getting signal back, is the moment a failed
// categories request can be repaired without a reload.
useEffect(() => {
const refreshIfNeeded = () => {
  const stale = Date.now() - categoriesAt > CATEGORIES_FRESH_MS;
  if (categories.length > 0 && !stale) return;
  void loadCategories();
};

const onVisibility = () => {
  if (document.visibilityState === 'visible') refreshIfNeeded();
};
const onOnline = () => refreshIfNeeded();

document.addEventListener('visibilitychange', onVisibility);
window.addEventListener('online', onOnline);

return () => {
  document.removeEventListener('visibilitychange', onVisibility);
  window.removeEventListener('online', onOnline);
};
}, [categories.length, categoriesAt]);

const getWhatsAppUrl = (contextualMessage?: string): string => {
const rawNumber = contactSocial?.whatsapp_number || settings?.whatsapp_number || '201271061218';
const cleanNumber = rawNumber.replace(/[\s+-]/g, '');
const defaultMsg = 'مرحبًا Outfit Zone، أريد الاستفسار عن الموديلات والمقاسات المتاحة.';
const text = contextualMessage || defaultMsg;
return `https://wa.me/${cleanNumber}?text=${encodeURIComponent(text)}`;
};

const socialLinks = {
instagram: contactSocial?.instagram_enabled ? contactSocial.instagram_url : undefined,
facebook: contactSocial?.facebook_enabled ? contactSocial.facebook_url : undefined,
tiktok: contactSocial?.tiktok_enabled ? contactSocial.tiktok_url : undefined,
messenger: contactSocial?.messenger_enabled ? contactSocial.messenger_url : undefined,
};

return (
<StoreContext.Provider
value={{
settings,
content,
contactSocial,
categories,
categoriesLoading,
categoriesError,
refreshCategories: () => loadCategories(),
heroSlides,
isLoading,
error,
refreshData: loadData,
getWhatsAppUrl,
socialLinks,
}}
>
{children}
</StoreContext.Provider>
);
};

export const useStore = () => {
const context = useContext(StoreContext);

if (!context) {
throw new Error('useStore must be used within a StoreProvider');
}

return context;
};
