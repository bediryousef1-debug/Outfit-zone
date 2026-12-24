import React, { useEffect, useState, useMemo, useCallback } from 'react';
import { SlidersHorizontal, Search, RotateCcw, X } from 'lucide-react';
import { Product } from '../types';
import { api, ProductPageQuery } from '../services/api';
import { getFavorites } from '../utils/favorites';
import { useStore } from '../context/StoreContext';
import { useTheme } from '../context/ThemeContext';
import { useLanguage } from '../context/LanguageContext';
import { ProductCard } from '../components/product/ProductCard';
import {
  BentoDarkCard,
  BentoMiniDarkCard,
  BentoPromoCard,
  BentoShelfSection,
  PromoSlideItem,
} from '../components/product/ProductsBentoCards';
import { ZoneMarquee } from '../motion/ZoneMarquee';
import {
  FilterState,
  ProductFilterModal,
} from '../components/product/ProductFilterModal';
import '../styles/products-bento.css';
import { getLocalizedCategoryName } from '../utils/constants';

interface ProductsPageProps {
  onSelectProduct: (slug: string) => void;
  initialCategory?: string;
  initialFilter?: string;
  /** The header search box lands here as /products?search=... */
  initialSearch?: string;
}

const navigateInApp = (path: string) => {
  window.history.pushState({}, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
};

export const ProductsPage: React.FC<ProductsPageProps> = ({
  onSelectProduct,
  initialCategory = '',
  initialFilter = '',
  initialSearch = '',
}) => {
  const { categories, heroSlides, content } = useStore();
  const { isDark } = useTheme();
  const { language, isRtl } = useLanguage();
  const isAr = language === 'ar';

  const [products, setProducts] = useState<Product[]>([]);
  const [total, setTotal] = useState(0);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isFilterModalOpen, setIsFilterModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState(initialSearch);

  // Real sidebar/shelf products fetched once from the live store catalog
  const [featuredShelf, setFeaturedShelf] = useState<Product[]>([]);
  const [newShelf, setNewShelf] = useState<Product[]>([]);
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : false
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(min-width: 1024px)');
    const sync = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    setIsDesktop(mq.matches);
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const activeCategories = useMemo(
    () => (categories || []).filter((category) => category.is_active !== false),
    [categories]
  );

  const categoryNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const cat of activeCategories) {
      map.set(cat.id, getLocalizedCategoryName(cat.name, language, cat.slug));
    }
    return map;
  }, [activeCategories, language]);

  const getProductCategoryLabel = useCallback(
    (product: Product) => {
      if (product.category_id && categoryNameById.has(product.category_id)) {
        return categoryNameById.get(product.category_id) || '';
      }
      if (product.category) {
        return getLocalizedCategoryName(product.category.name, language, product.category.slug);
      }
      return '';
    },
    [categoryNameById, language]
  );

  const getProductMiniMeta = useCallback(
    (product: Product) => {
      const cat = getProductCategoryLabel(product);
      const sizes = Array.from(
        new Set(
          (product.variants || [])
            .filter((v) => v.stock_quantity > 0 && v.size?.trim())
            .map((v) => v.size.trim())
        )
      ).slice(0, 3);
      if (cat && sizes.length > 0) return `${cat} · ${sizes.join(' ')}`;
      if (sizes.length > 0) return sizes.join(' · ');
      return cat;
    },
    [getProductCategoryLabel]
  );

  const resolvedCategoryId = useMemo(() => {
    if (!initialCategory) return '';
    const byId = activeCategories.find((c) => c.id === initialCategory);
    if (byId) return byId.id;
    const normalizedSlug = initialCategory.trim().toLowerCase();
    const bySlug = activeCategories.find(
      (c) => c.slug.trim().toLowerCase() === normalizedSlug
    );
    return bySlug?.id || '';
  }, [initialCategory, activeCategories]);

  const initialParams = useMemo(() => new URLSearchParams(window.location.search), []);

  const [filters, setFilters] = useState<FilterState>({
    categoryId: resolvedCategoryId,
    size: initialParams.get('size') || '',
    color: initialParams.get('color') || '',
    inStockOnly: initialParams.get('stock') === '1',
    minPrice: Number(initialParams.get('min')) || 0,
    maxPrice: Number(initialParams.get('max')) || 2000,
    sortBy: (['newest', 'price_asc', 'price_desc'].includes(initialParams.get('sort') || '')
      ? (initialParams.get('sort') as FilterState['sortBy'])
      : 'recommended'),
  });

  const selectedCategory = useMemo(() => {
    const activeId = filters.categoryId || resolvedCategoryId;
    if (!activeId) return null;
    return activeCategories.find((c) => c.id === activeId) || null;
  }, [filters.categoryId, resolvedCategoryId, activeCategories]);

  const PAGE_SIZE = 24;

  const favouriteIds = useMemo(
    () => (initialFilter === 'favorites' ? getFavorites() : []),
    [initialFilter]
  );

  const buildQuery = (offset: number): ProductPageQuery => ({
    limit: PAGE_SIZE,
    offset,
    q: searchQuery.trim() || undefined,
    category: filters.categoryId || undefined,
    sort: filters.sortBy,
    minPrice: filters.minPrice,
    maxPrice: filters.maxPrice,
    size: filters.size || undefined,
    color: filters.color || undefined,
    inStock: filters.inStockOnly,
    isNew: initialFilter === 'new',
    ids: initialFilter === 'favorites' ? favouriteIds : undefined,
  });

  const filteredProducts = products;
  const hasMore = products.length < total;

  const loadFirstPage = async () => {
    if (initialFilter === 'favorites' && favouriteIds.length === 0) {
      setProducts([]);
      setTotal(0);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const page = await api.getProductsPage(buildQuery(0));
      const seen = new Set<string>();
      setProducts(
        page.items.filter((item) => {
          if (seen.has(item.id)) return false;
          seen.add(item.id);
          return true;
        })
      );
      setTotal(page.total);
    } catch (err: any) {
      console.error('Failed to load products:', err);
      setError(
        err.message ||
          (isAr ? 'تعذر تحميل المنتجات حاليًا' : 'Unable to load products right now')
      );
      setProducts([]);
      setTotal(0);
    } finally {
      setIsLoading(false);
    }
  };

  const loadMore = async () => {
    if (isLoadingMore || !hasMore) return;
    setIsLoadingMore(true);
    try {
      const page = await api.getProductsPage(buildQuery(products.length));
      setProducts((prev) => {
        const seen = new Set(prev.map((item) => item.id));
        const next = [...prev];
        for (const item of page.items) {
          if (!seen.has(item.id)) {
            seen.add(item.id);
            next.push(item);
          }
        }
        return next;
      });
      setTotal(page.total);
    } catch (err) {
      console.error('Failed to load more products:', err);
    } finally {
      setIsLoadingMore(false);
    }
  };

  // Load larger shelf pools once so after main bento claims items, shelves & rail still have distinct real products
  useEffect(() => {
    let active = true;
    const loadShelves = async () => {
      try {
        const [trendingPage, newPage] = await Promise.all([
          api.getProductsPage({ limit: 20, sort: 'recommended' }),
          api.getProductsPage({ limit: 20, isNew: true, sort: 'newest' }),
        ]);
        if (!active) return;
        setFeaturedShelf(trendingPage.items);
        if (newPage.items.length >= 4) {
          setNewShelf(newPage.items);
        } else {
          const newestFallback = await api.getProductsPage({ limit: 20, sort: 'newest' });
          if (active) setNewShelf(newestFallback.items);
        }
      } catch {
        // Shelves hide cleanly when no distinct items are available
      }
    };
    void loadShelves();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    setFilters((prev) => ({
      ...prev,
      categoryId: resolvedCategoryId,
    }));
  }, [resolvedCategoryId]);

  useEffect(() => {
    setSearchQuery(initialSearch);
  }, [initialSearch]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const put = (key: string, value: string) => {
      if (value) params.set(key, value);
      else params.delete(key);
    };

    put('search', searchQuery.trim());

    const categorySlug = filters.categoryId
      ? activeCategories.find((c) => c.id === filters.categoryId)?.slug ||
        filters.categoryId
      : '';
    put('category', categorySlug);

    put('sort', filters.sortBy === 'recommended' ? '' : filters.sortBy);
    put('size', filters.size);
    put('color', filters.color);
    put('stock', filters.inStockOnly ? '1' : '');
    put('min', filters.minPrice > 0 ? String(filters.minPrice) : '');
    put('max', filters.maxPrice < 2000 ? String(filters.maxPrice) : '');

    const query = params.toString();
    const next = window.location.pathname + (query ? '?' + query : '');

    if (next !== window.location.pathname + window.location.search) {
      window.history.replaceState({}, '', next);
    }
  }, [searchQuery, filters, activeCategories]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadFirstPage();
    }, 250);
    return () => clearTimeout(timer);
  }, [
    searchQuery,
    filters.categoryId,
    filters.size,
    filters.color,
    filters.inStockOnly,
    filters.minPrice,
    filters.maxPrice,
    filters.sortBy,
    initialFilter,
  ]);

  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (filters.categoryId) count++;
    if (filters.size) count++;
    if (filters.color) count++;
    if (filters.inStockOnly) count++;
    if (filters.minPrice > 0 || filters.maxPrice < 2000) count++;
    if (filters.sortBy !== 'recommended') count++;
    return count;
  }, [filters]);

  const resetAllFilters = () => {
    setFilters({
      categoryId: '',
      size: '',
      color: '',
      inStockOnly: false,
      minPrice: 0,
      maxPrice: 2000,
      sortBy: 'recommended',
    });
    setSearchQuery('');
  };

  const selectCategory = (categoryId: string) => {
    setFilters((prev) => ({
      ...prev,
      categoryId,
    }));
  };

  const getCategoryName = (category: (typeof activeCategories)[number]) =>
    getLocalizedCategoryName(category.name, language, category.slug);

  const selectedCategoryName = selectedCategory
    ? getCategoryName(selectedCategory)
    : '';

  useEffect(() => {
    if (!selectedCategoryName) return;
    document.title = `${selectedCategoryName} | Outfit Zone`;
  }, [selectedCategoryName]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim().toLowerCase() === 'admin') {
      setSearchQuery('');
      navigateInApp('/admin');
    }
  };

  // Promo banner slides built strictly from live hero slides or local editorial banner
  const promoSlides = useMemo<PromoSlideItem[]>(() => {
    if (heroSlides && heroSlides.length > 0) {
      return heroSlides.map((slide) => ({
        id: slide.id,
        imageUrl: slide.image_url,
        title: isAr
          ? slide.subtitle_ar || slide.title_line1_ar || 'مجتمع Outfit Zone'
          : slide.subtitle_en || slide.title_line1_en || 'Outfit Zone Community',
        subtitle: isAr
          ? slide.description_ar || 'معاينة مجانية قبل الدفع · تتبع الطلب على واتساب'
          : slide.description_en || 'Free inspection before pay · Track your order on WhatsApp',
        ctaLabel: isAr ? 'استكشف الآن' : 'Explore now',
        link: slide.button_link || '/about',
      }));
    }

    return [
      {
        id: 'editorial-default',
        imageUrl: '/images/editorial/brand-banner-1200.webp',
        title: isAr
          ? content?.cta_title || 'انضم إلى مجتمع Outfit Zone'
          : content?.cta_title_en || 'Built for everyday streetwear',
        subtitle: isAr
          ? 'خامات قطنية ثقيلة ومعاينة قبل الدفع داخل كل محافظات مصر'
          : 'Heavyweight cotton cuts with cash on delivery across Egypt',
        ctaLabel: isAr ? 'حاسبة المقاسات' : 'Size Guide',
        link: '/size-calculator',
      },
    ];
  }, [heroSlides, content?.cta_title, content?.cta_title_en, isAr]);

  // Strictly partition every product ID so NO product ever appears twice on the same page
  const {
    useBentoShowcase,
    bentoItems,
    shelf1Products,
    shelf2Products,
    railMinis,
    railTalls,
    remainingProducts,
  } = useMemo(() => {
    const usedIds = new Set<string>();

    const takeUnique = (sources: Product[][], max: number): Product[] => {
      const picked: Product[] = [];
      for (const list of sources) {
        for (const item of list) {
          if (picked.length >= max) return picked;
          if (!usedIds.has(item.id)) {
            usedIds.add(item.id);
            picked.push(item);
          }
        }
      }
      return picked;
    };

    const showBento = filteredProducts.length >= 6;
    const bento = showBento ? takeUnique([filteredProducts], 8) : [];

    // Narrow views (<6 items): reserve all filtered items for the clean grid before populating shelves
    if (!showBento) {
      for (const item of filteredProducts) usedIds.add(item.id);
    }

    const shelf1 = takeUnique([featuredShelf, newShelf], 6);
    const shelf2 = isDesktop ? takeUnique([newShelf, featuredShelf], 6) : [];

    const leftoversFromCatalog = filteredProducts.filter((item) => !usedIds.has(item.id));
    const minis = isDesktop ? takeUnique([leftoversFromCatalog, featuredShelf, newShelf], 3) : [];
    const talls = isDesktop
      ? takeUnique(
          [
            filteredProducts.filter((item) => !usedIds.has(item.id)),
            featuredShelf,
            newShelf,
          ],
          2
        )
      : [];

    const remaining = showBento
      ? filteredProducts.filter((item) => !usedIds.has(item.id))
      : [];

    return {
      useBentoShowcase: showBento,
      bentoItems: bento,
      shelf1Products: shelf1,
      shelf2Products: shelf2,
      railMinis: minis,
      railTalls: talls,
      remainingProducts: remaining,
    };
  }, [filteredProducts, featuredShelf, newShelf, isDesktop]);

  const activeHeading =
    initialFilter === 'favorites'
      ? isAr
        ? 'المفضلة'
        : 'Favourites'
      : selectedCategory
        ? selectedCategoryName
        : initialFilter === 'new'
          ? isAr
            ? 'وصل حديثًا'
            : 'New Arrivals'
          : isAr
            ? 'جميع الموديلات'
            : 'All Models';

  const filterPillLabel = isAr
    ? activeFiltersCount > 0
      ? `تصفية (${activeFiltersCount})`
      : `تصفية وترتيب · ${total} قطعة`
    : activeFiltersCount > 0
      ? `Filters (${activeFiltersCount})`
      : `Filter & Sort · ${total}`;

  const filterPillMobileLabel = isAr ? 'تصفية' : 'Filter';

  return (
    <div data-oz-scene className="oz-pb" dir={isRtl ? 'rtl' : 'ltr'}>
      <h1 className="sr-only">{activeHeading} — Outfit Zone</h1>

      <div className="oz-pb-shell">
        {/* ================= MAIN COLUMN (Start ~70% on Desktop, Full on Mobile) ================= */}
        <div className="oz-pb-main">
          {/* 1. Full-width Dark Pill Search Bar */}
          <form onSubmit={handleSearchSubmit} className="oz-pb-search-form" role="search">
            <input
              type="search"
              placeholder={
                isAr
                  ? 'ابحث عن موديل، خامة، أو قصة...'
                  : 'Search by model, fabric, or fit...'
              }
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="oz-pb-search-input"
              aria-label={isAr ? 'البحث في المنتجات' : 'Search products'}
            />
            {searchQuery && (
              <button
                type="button"
                className="oz-pb-search-clear"
                onClick={() => setSearchQuery('')}
                aria-label={isAr ? 'مسح البحث' : 'Clear search'}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="submit"
              className="oz-pb-search-btn"
              aria-label={isAr ? 'بحث' : 'Search'}
            >
              <Search className="w-4 h-4" />
            </button>
          </form>

          {/* 2. Category Pills + Wide Outlined Filter Pill Row */}
          <div className="oz-pb-chips-bar">
            <div data-oz-category-chips className="oz-pb-chips-scroll">
              <button
                type="button"
                onClick={() => selectCategory('')}
                className={`oz-pb-chip ${!filters.categoryId ? 'is-active' : ''}`}
              >
                {isAr ? `الكل (${total})` : `All (${total})`}
              </button>

              {activeCategories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => selectCategory(cat.id)}
                  className={`oz-pb-chip ${filters.categoryId === cat.id ? 'is-active' : ''}`}
                >
                  {getCategoryName(cat)}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setIsFilterModalOpen(true)}
              className={`oz-pb-filter-pill ${activeFiltersCount > 0 ? 'has-filters' : ''}`}
              aria-label={isAr ? 'تصفية وترتيب المنتجات' : 'Filter and sort products'}
            >
              <span className="inline-flex items-center gap-1.5">
                <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                <span className="lg:hidden">{filterPillMobileLabel}</span>
                <span className="hidden lg:inline">{filterPillLabel}</span>
              </span>
              {activeFiltersCount > 0 && (
                <span className="oz-pb-filter-badge">{activeFiltersCount}</span>
              )}
            </button>

            {activeFiltersCount > 0 && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="oz-pb-reset-icon"
                title={isAr ? 'إعادة تعيين الفلاتر' : 'Reset filters'}
                aria-label={isAr ? 'إعادة تعيين الفلاتر' : 'Reset filters'}
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* 3. Main Catalog States */}
          {error ? (
            <div className="oz-surface-stone py-16 text-center p-8 space-y-4">
              <p className="text-base font-bold">{error}</p>
              <button
                type="button"
                onClick={loadFirstPage}
                className="oz-pill-cta oz-pill-cta--dark"
              >
                <span>{isAr ? 'إعادة المحاولة' : 'Try Again'}</span>
                <span className="oz-pill-cta__circle">
                  <RotateCcw className="w-3.5 h-3.5" />
                </span>
              </button>
            </div>
          ) : isLoading ? (
            <>
              {/* Desktop skeleton matching Image 2 bento */}
              <div className="hidden lg:flex flex-col gap-3.5" aria-busy="true">
                <div className="oz-pb-desk-row-1">
                  <div className="h-[270px] rounded-[20px] animate-pulse bg-black/10 dark:bg-white/10" />
                  <div className="h-[270px] rounded-[20px] animate-pulse bg-black/10 dark:bg-white/10" />
                </div>
                <div className="oz-pb-desk-row-2">
                  <div className="oz-pb-desk-left-stack">
                    <div className="h-[230px] rounded-[20px] animate-pulse bg-black/10 dark:bg-white/10" />
                    <div className="h-[80px] rounded-[16px] animate-pulse bg-black/10 dark:bg-white/10" />
                  </div>
                  <div className="oz-pb-desk-right-grid">
                    <div className="oz-pb-desk-sub-2">
                      <div className="h-[82px] rounded-[16px] animate-pulse bg-black/10 dark:bg-white/10" />
                      <div className="h-[82px] rounded-[16px] animate-pulse bg-black/10 dark:bg-white/10" />
                    </div>
                    <div className="oz-pb-desk-sub-2">
                      <div className="h-[228px] rounded-[20px] animate-pulse bg-black/10 dark:bg-white/10" />
                      <div className="h-[228px] rounded-[20px] animate-pulse bg-black/10 dark:bg-white/10" />
                    </div>
                  </div>
                </div>
              </div>

              {/* Mobile skeleton matching Image 1 bento */}
              <div className="lg:hidden flex flex-col gap-2.5" aria-busy="true">
                <div className="h-[190px] rounded-[20px] animate-pulse bg-black/10 dark:bg-white/10" />
                <div className="oz-pb-mob-pair">
                  <div className="oz-pb-mob-stack">
                    <div className="h-[180px] rounded-[20px] animate-pulse bg-black/10 dark:bg-white/10" />
                    <div className="h-[78px] rounded-[16px] animate-pulse bg-black/10 dark:bg-white/10" />
                  </div>
                  <div className="oz-pb-mob-stack">
                    <div className="h-[78px] rounded-[16px] animate-pulse bg-black/10 dark:bg-white/10" />
                    <div className="h-[180px] rounded-[20px] animate-pulse bg-black/10 dark:bg-white/10" />
                  </div>
                </div>
              </div>
            </>
          ) : filteredProducts.length === 0 ? (
            <div className="oz-surface-stone py-16 text-center p-8">
              <p className="text-base font-bold mb-2">
                {initialFilter === 'favorites'
                  ? isAr
                    ? 'المفضلة فاضية لسه'
                    : 'Your favourites list is empty'
                  : isAr
                    ? 'لا توجد منتجات مطابقة لخيارات البحث أو الفلترة'
                    : 'No products match your search or filters'}
              </p>

              <p
                className={`text-xs mb-6 ${
                  isDark ? 'text-neutral-400' : 'text-[#5a5752]'
                }`}
              >
                {initialFilter === 'favorites'
                  ? isAr
                    ? 'دوس على القلب اللي على أي موديل وهتلاقيه هنا في أي وقت.'
                    : 'Tap the heart on any model to keep it here for later.'
                  : isAr
                    ? 'جرب إلغاء بعض الفلاتر المحددة أو إعادة التعيين لرؤية باقي الموديلات'
                    : 'Try removing some filters or resetting them to see more styles'}
              </p>

              <button
                type="button"
                onClick={resetAllFilters}
                className="oz-pill-cta oz-pill-cta--dark"
              >
                <span>{isAr ? 'إعادة تعيين الفلاتر' : 'Reset Filters'}</span>
                <span className="oz-pill-cta__circle">
                  <RotateCcw className="w-3.5 h-3.5" />
                </span>
              </button>
            </div>
          ) : useBentoShowcase ? (
            <>
              {/* ---------- DESKTOP BENTO (Image 2: Hero 3:1 + Asymmetric 1:3 with Notched Card) ---------- */}
              <div className="oz-pb-desktop-bento">
                {/* Row 1: Wide hero product card + square product card */}
                <div className="oz-pb-desk-row-1">
                  {bentoItems[0] && (
                    <BentoDarkCard
                      product={bentoItems[0]}
                      onSelect={onSelectProduct}
                      priority
                      variant="hero"
                      categoryLabel={getProductCategoryLabel(bentoItems[0])}
                      className="h-[268px] xl:h-[296px]"
                    />
                  )}
                  {bentoItems[1] && (
                    <BentoDarkCard
                      product={bentoItems[1]}
                      onSelect={onSelectProduct}
                      priority
                      variant="portrait"
                      categoryLabel={getProductCategoryLabel(bentoItems[1])}
                      className="h-[268px] xl:h-[296px]"
                    />
                  )}
                </div>

                {/* Row 2–3: Left tall + mini | Right 2 minis above notched + portrait */}
                <div className="oz-pb-desk-row-2">
                  <div className="oz-pb-desk-left-stack">
                    {bentoItems[2] && (
                      <BentoDarkCard
                        product={bentoItems[2]}
                        onSelect={onSelectProduct}
                        variant="portrait"
                        categoryLabel={getProductCategoryLabel(bentoItems[2])}
                        className="flex-1 min-h-[235px]"
                      />
                    )}
                    {bentoItems[3] && (
                      <BentoMiniDarkCard
                        product={bentoItems[3]}
                        onSelect={onSelectProduct}
                        meta={getProductMiniMeta(bentoItems[3])}
                      />
                    )}
                  </div>

                  <div className="oz-pb-desk-right-grid">
                    {(bentoItems[4] || bentoItems[5]) && (
                      <div className="oz-pb-desk-sub-2">
                        {bentoItems[4] && (
                          <BentoMiniDarkCard
                            product={bentoItems[4]}
                            onSelect={onSelectProduct}
                            meta={getProductMiniMeta(bentoItems[4])}
                          />
                        )}
                        {bentoItems[5] && (
                          <BentoMiniDarkCard
                            product={bentoItems[5]}
                            onSelect={onSelectProduct}
                            meta={getProductMiniMeta(bentoItems[5])}
                          />
                        )}
                      </div>
                    )}

                    {(bentoItems[6] || bentoItems[7]) && (
                      <div className="oz-pb-desk-sub-2 flex-1">
                        {bentoItems[6] && (
                          <BentoDarkCard
                            product={bentoItems[6]}
                            onSelect={onSelectProduct}
                            variant="notched"
                            className="min-h-[235px] h-full"
                          />
                        )}
                        {bentoItems[7] && (
                          <BentoDarkCard
                            product={bentoItems[7]}
                            onSelect={onSelectProduct}
                            variant="portrait"
                            categoryLabel={getProductCategoryLabel(bentoItems[7])}
                            className="min-h-[235px] h-full"
                          />
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* ---------- MOBILE BENTO (Image 1: Hero → Pair → Dark Shelf → Promo → Bottom Pair) ---------- */}
              <div className="lg:hidden flex flex-col gap-3">
                {/* 1. Full-width Hero dark card */}
                {bentoItems[0] && (
                  <BentoDarkCard
                    product={bentoItems[0]}
                    onSelect={onSelectProduct}
                    priority
                    variant="hero"
                    categoryLabel={getProductCategoryLabel(bentoItems[0])}
                    className="h-[196px] sm:h-[240px]"
                  />
                )}

                {/* 2. Asymmetric 2-col pair: [Portrait + Mini] | [Mini + Notched] */}
                <div className="oz-pb-mob-pair">
                  <div className="oz-pb-mob-stack">
                    {bentoItems[1] && (
                      <BentoDarkCard
                        product={bentoItems[1]}
                        onSelect={onSelectProduct}
                        priority
                        variant="portrait"
                        categoryLabel={getProductCategoryLabel(bentoItems[1])}
                        className="aspect-[1/1.05]"
                      />
                    )}
                    {bentoItems[3] && (
                      <BentoMiniDarkCard
                        product={bentoItems[3]}
                        onSelect={onSelectProduct}
                        meta={getProductMiniMeta(bentoItems[3])}
                        className="flex-1"
                      />
                    )}
                  </div>

                  <div className="oz-pb-mob-stack">
                    {bentoItems[2] && (
                      <BentoMiniDarkCard
                        product={bentoItems[2]}
                        onSelect={onSelectProduct}
                        meta={getProductMiniMeta(bentoItems[2])}
                      />
                    )}
                    {bentoItems[4] && (
                      <BentoDarkCard
                        product={bentoItems[4]}
                        onSelect={onSelectProduct}
                        variant="notched"
                        className="flex-1 min-h-[188px]"
                      />
                    )}
                  </div>
                </div>

                {/* 3. Full-bleed dark horizontal shelf strip with light cards */}
                {shelf1Products.length > 0 && (
                  <div className="oz-pb-shelf-band oz-pb-shelf-band--mobile">
                    <BentoShelfSection
                      title={isAr ? 'الأكثر طلباً' : 'Trending Now'}
                      products={shelf1Products}
                      onSelect={onSelectProduct}
                    />
                  </div>
                )}

                {/* 4. Lookbook / Community promo banner */}
                <BentoPromoCard slides={promoSlides} onNavigate={navigateInApp} />

                {/* 5. Bottom 2-col asymmetric bento: [2 stacked minis] | [tall portrait] */}
                {(bentoItems[5] || bentoItems[6] || bentoItems[7]) && (
                  <div className="oz-pb-mob-pair">
                    <div className="oz-pb-mob-stack justify-between">
                      {bentoItems[5] && (
                        <BentoMiniDarkCard
                          product={bentoItems[5]}
                          onSelect={onSelectProduct}
                          meta={getProductMiniMeta(bentoItems[5])}
                          className="flex-1"
                        />
                      )}
                      {bentoItems[6] && (
                        <BentoMiniDarkCard
                          product={bentoItems[6]}
                          onSelect={onSelectProduct}
                          meta={getProductMiniMeta(bentoItems[6])}
                          className="flex-1"
                        />
                      )}
                    </div>
                    {bentoItems[7] && (
                      <BentoDarkCard
                        product={bentoItems[7]}
                        onSelect={onSelectProduct}
                        variant="portrait"
                        categoryLabel={getProductCategoryLabel(bentoItems[7])}
                        className="h-full min-h-[184px]"
                      />
                    )}
                  </div>
                )}
              </div>
            </>
          ) : (
            /* Narrow result sets (<6 items): clean cohesive notched ProductCard grid */
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5 pt-1">
              {filteredProducts.map((product, index) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  priority={index < 2}
                  headingLevel={2}
                  onSelect={onSelectProduct}
                />
              ))}
            </div>
          )}
        </div>

        {/* ================= DESKTOP SIDEBAR RAIL (Image 2 Right Column) ================= */}
        <aside className="oz-pb-rail" aria-label={isAr ? 'مجموعات مقترحة' : 'Curated picks'}>
          {/* 1. Stacked Dark Horizontal Collection Shelves */}
          {(shelf1Products.length > 0 || shelf2Products.length > 0) && (
            <div className="oz-pb-shelf-band">
              <BentoShelfSection
                title={isAr ? 'الأكثر طلباً' : 'Trending Now'}
                products={shelf1Products}
                onSelect={onSelectProduct}
              />
              <BentoShelfSection
                title={isAr ? 'وصل حديثاً' : 'New Drops'}
                products={shelf2Products}
                onSelect={onSelectProduct}
              />
            </div>
          )}

          {/* 2. Lookbook / Community Promo Banner */}
          <BentoPromoCard slides={promoSlides} onNavigate={navigateInApp} />

          {/* 3. Mixed Mini Bento Block (3 stacked minis | 2 tall portrait cards) */}
          {(railMinis.length > 0 || railTalls.length > 0) && (
            <div className="oz-pb-rail-bento">
              <div className="oz-pb-rail-mini-col">
                {railMinis.map((item) => (
                  <BentoMiniDarkCard
                    key={`rail-mini-${item.id}`}
                    product={item}
                    onSelect={onSelectProduct}
                    meta={getProductMiniMeta(item)}
                  />
                ))}
              </div>
              {railTalls.length > 0 && (
                <div className="oz-pb-rail-tall-col">
                  {railTalls.map((item) => (
                    <BentoDarkCard
                      key={`rail-tall-${item.id}`}
                      product={item}
                      onSelect={onSelectProduct}
                      variant="portrait"
                      className="flex-1 min-h-[128px]"
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </aside>
      </div>

      {/* ================= FULL CATALOG CONTINUATION (Notched Homepage-Cohesive Cards) ================= */}
      {!isLoading && !error && useBentoShowcase && remainingProducts.length > 0 && (
        <section data-reveal className="mt-8 sm:mt-12 space-y-5" aria-label={isAr ? 'باقي الموديلات' : 'More models'}>
          <div className="oz-pb-more-head">
            <h2 className={`oz-pb-more-title ${isAr ? 'is-ar' : ''}`}>
              {selectedCategory
                ? selectedCategoryName
                : isAr
                  ? 'اكتشف باقي التشكيلة'
                  : 'More from the Collection'}
            </h2>
            <span
              className={`text-[11px] font-semibold tabular-nums whitespace-nowrap ${
                isDark ? 'text-neutral-400' : 'text-[#5a5752]'
              }`}
            >
              {filteredProducts.length} / {total} {isAr ? 'قطعة' : 'pieces'}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5">
            {remainingProducts.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                headingLevel={3}
                onSelect={onSelectProduct}
              />
            ))}
          </div>
        </section>
      )}

      {/* Load More Pagination */}
      {!isLoading && !error && hasMore && (
        <div className="mt-10 flex flex-col items-center gap-2.5">
          <button
            type="button"
            onClick={loadMore}
            disabled={isLoadingMore}
            className="oz-pill-cta oz-pill-cta--dark disabled:opacity-60"
          >
            <span>
              {isLoadingMore
                ? isAr
                  ? 'بيتحمّل...'
                  : 'Loading...'
                : isAr
                  ? 'عرض المزيد من الموديلات'
                  : 'Load more models'}
            </span>
            <span className="oz-pill-cta__circle text-xs">↓</span>
          </button>

          <span
            className={`text-[11px] font-mono-numbers tabular-nums ${
              isDark ? 'text-neutral-400' : 'text-[#5a5752]'
            }`}
          >
            {filteredProducts.length} / {total}
          </span>
        </div>
      )}

      <div className="-mx-[10px] lg:-mx-[18px] mt-10" aria-hidden="true">
        <ZoneMarquee />
      </div>

      {/* Filter Modal */}
      <ProductFilterModal
        isOpen={isFilterModalOpen}
        onClose={() => setIsFilterModalOpen(false)}
        categories={activeCategories}
        filters={filters}
        onApplyFilters={(f) => setFilters(f)}
        onResetFilters={resetAllFilters}
      />
    </div>
  );
};