import React, { useEffect, useState, useMemo } from 'react';
import { SlidersHorizontal, Search, RotateCcw } from 'lucide-react';
import { Product } from '../types';
import { api, ProductPageQuery } from '../services/api';
import { getFavorites } from '../utils/favorites';
import { useStore } from '../context/StoreContext';
import { useTheme } from '../context/ThemeContext';
import { useLanguage } from '../context/LanguageContext';
import { ProductCard } from '../components/product/ProductCard';
import { ZoneMarquee } from '../motion/ZoneMarquee';
import {
  FilterState,
  ProductFilterModal,
} from '../components/product/ProductFilterModal';

interface ProductsPageProps {
  onSelectProduct: (slug: string) => void;
  initialCategory?: string;
  initialFilter?: string;
  /** The header search box lands here as /products?search=... */
  initialSearch?: string;
}

export const ProductsPage: React.FC<ProductsPageProps> = ({
  onSelectProduct,
  initialCategory = '',
  initialFilter = '',
  initialSearch = '',
}) => {
  const { categories } = useStore();
  const { isDark } = useTheme();
  const { t, language } = useLanguage();

  const [products, setProducts] = useState<Product[]>([]);
  const [total, setTotal] = useState(0);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isFilterModalOpen, setIsFilterModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState(initialSearch);

  const activeCategories = useMemo(
    () =>
      (categories || []).filter(
        (category) => category.is_active !== false
      ),
    [categories]
  );

  /**
   * Resolve the category coming from the URL.
   *
   * Home page uses the category slug:
   * /products?category=box-fit
   *
   * Products themselves use category_id:
   * product.category_id = UUID
   *
   * So we support both UUID and slug here.
   */
  const resolvedCategoryId = useMemo(() => {
    if (!initialCategory) return '';

    const byId = activeCategories.find(
      (category) => category.id === initialCategory
    );

    if (byId) return byId.id;

    const normalizedSlug = initialCategory.trim().toLowerCase();

    const bySlug = activeCategories.find(
      (category) =>
        category.slug.trim().toLowerCase() === normalizedSlug
    );

    return bySlug?.id || '';
  }, [initialCategory, activeCategories]);

  // Filters and sort are seeded from the query string so a shared link, a
  // refresh and the back button all restore the same view.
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

  // The heading follows whatever the customer actually selected, not only the
  // category the page was opened with: tapping a chip or coming back must
  // update the title, the subtitle and the tab title together.
  const selectedCategory = useMemo(() => {
    const activeId = filters.categoryId || resolvedCategoryId;
    if (!activeId) return null;

    return (
      activeCategories.find((category) => category.id === activeId) || null
    );
  }, [filters.categoryId, resolvedCategoryId, activeCategories]);

  const PAGE_SIZE = 24; // one screenful, matching the API's default page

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

  // The server applies search, category, price, size, colour and sort, so the
  // page that comes back is already exactly what the customer should see.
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
      setProducts(page.items);
      setTotal(page.total);
    } catch (err: any) {
      console.error('Failed to load products:', err);
      setError(
        err.message ||
          (language === 'en'
            ? 'Unable to load products right now'
            : 'تعذر تحميل المنتجات حاليًا')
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
      setProducts((prev) => [...prev, ...page.items]);
      setTotal(page.total);
    } catch (err) {
      console.error('Failed to load more products:', err);
    } finally {
      setIsLoadingMore(false);
    }
  };

  useEffect(() => {
    setFilters((prev) => ({
      ...prev,
      categoryId: resolvedCategoryId,
    }));
  }, [resolvedCategoryId]);

  // The header search navigates in-app, so this page is already mounted when
  // ?search= changes: the box has to follow the prop, not only read it once.
  useEffect(() => {
    setSearchQuery(initialSearch);
  }, [initialSearch]);

  // Keep the search term, the filters and the sort in the address bar, so a link
  // can be shared and a refresh or the back button lands on the same view.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const put = (key: string, value: string) => {
      if (value) params.set(key, value);
      else params.delete(key);
    };

    put('search', searchQuery.trim());

    const categorySlug = filters.categoryId
      ? activeCategories.find((category) => category.id === filters.categoryId)?.slug ||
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

  // Every search or filter change asks the server for a fresh first page. The
  // short delay keeps typing from firing one request per keystroke.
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

    if (
      filters.minPrice > 0 ||
      filters.maxPrice < 2000
    ) {
      count++;
    }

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
    language === 'en'
      ? category.name_en || category.name
      : category.name;

  const selectedCategoryName = selectedCategory
    ? getCategoryName(selectedCategory)
    : '';

  // Keep the browser tab in step with the selected category.
  useEffect(() => {
    if (!selectedCategoryName) return;
    document.title = `${selectedCategoryName} | Outfit Zone`;
  }, [selectedCategoryName]);

  return (
    <div data-oz-scene className="max-w-7xl mx-auto px-2.5 sm:px-6 py-3 sm:py-8 w-full max-w-full overflow-x-hidden">

      {/* Architectural Hero Banner */}
      <div data-reveal className="mb-5 sm:mb-8 space-y-3.5 sm:space-y-5">
        <div className="oz-page-hero px-5 py-6 sm:px-10 sm:py-11">
          <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 sm:gap-6">
            <div className="space-y-2 max-w-2xl">
              <span className="inline-block text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.18em] text-[#d8ae73]">
                {language === 'en' ? '+ The Collection' : '+ المتجر'}
              </span>
              <h1 className="oz-display-tight text-[1.95rem] sm:text-[3.4rem] text-[#f5f2eb]">
                {initialFilter === 'favorites'
                  ? language === 'en'
                    ? 'Favourites'
                    : 'المفضلة'
                  : selectedCategory
                  ? selectedCategoryName
                  : initialFilter === 'new'
                    ? language === 'en'
                      ? 'New Arrivals'
                      : 'وصل حديثًا'
                    : language === 'en'
                      ? 'Streetwear Collection'
                      : 'تشكيلة الستريت وير'}
              </h1>

              <p className="text-xs sm:text-sm text-[#f5f2eb]/70 leading-relaxed max-w-xl">
                {initialFilter === 'favorites'
                  ? language === 'en'
                    ? 'The models you hearted are saved here.'
                    : 'الموديلات اللي حطيت عليها قلب محفوظة هنا.'
                  : selectedCategory
                  ? language === 'en'
                    ? `Browse all products in ${selectedCategoryName}`
                    : `تصفح جميع منتجات قسم ${selectedCategoryName}`
                  : language === 'en'
                    ? 'Cash on delivery across Egypt, with a free look at the piece before you pay.'
                    : 'الدفع عند الاستلام داخل جميع محافظات مصر، وتقدر تعاين المنتج قبل ما تدفع.'}
              </p>
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-4 pt-4 sm:pt-0 border-t sm:border-t-0 border-white/10">
              <span className="font-mono-numbers text-xs font-semibold uppercase tracking-[0.14em] text-[#f5f2eb]/70 tabular-nums">
                {total} {language === 'en' ? 'pieces' : 'قطعة'}
              </span>

              <label className="hidden sm:flex items-center gap-2 text-xs">
                <span className="text-[#f5f2eb]/60">
                  {language === 'en' ? 'Sort' : 'ترتيب'}
                </span>
                <select
                  value={filters.sortBy}
                  onChange={(event) =>
                    setFilters((prev) => ({
                      ...prev,
                      sortBy: event.target.value as FilterState['sortBy'],
                    }))
                  }
                  className="cursor-pointer rounded-full border border-white/20 bg-white/10 px-4 py-2 text-xs font-semibold text-[#f5f2eb] outline-none backdrop-blur-sm focus-visible:border-[#d8ae73]"
                  aria-label={language === 'en' ? 'Sort products' : 'ترتيب المنتجات'}
                >
                  <option className="bg-[#0d0d10] text-white" value="recommended">{t('filters.recommended', 'Recommended')}</option>
                  <option className="bg-[#0d0d10] text-white" value="newest">{t('filters.newest', 'Newest')}</option>
                  <option className="bg-[#0d0d10] text-white" value="price_asc">{t('filters.price_low', 'Price: Low to High')}</option>
                  <option className="bg-[#0d0d10] text-white" value="price_desc">{t('filters.price_high', 'Price: High to Low')}</option>
                </select>
              </label>
            </div>
          </div>
        </div>

        {/* Search & Filter Controls */}
        <div data-reveal className="flex flex-row gap-2.5 items-center justify-between">

          {/* Search */}
          <div className="relative flex-1 max-w-md">
            <input
              type="text"
              placeholder={
                language === 'en'
                  ? 'Search by model, fabric, or fit...'
                  : 'ابحث عن موديل، خامة، أو قصة...'
              }
              value={searchQuery}
              onChange={(e) =>
                setSearchQuery(e.target.value)
              }
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  const normalized =
                    searchQuery.trim();

                  if (
                    normalized.toLowerCase() ===
                    'admin'
                  ) {
                    e.preventDefault();
                    setSearchQuery('');

                    window.history.pushState(
                      {},
                      '',
                      '/admin'
                    );

                    window.dispatchEvent(
                      new PopStateEvent('popstate')
                    );
                  }
                }
              }}
              className={`w-full min-h-[42px] rounded-full py-2.5 ps-10 pe-4 text-xs transition-colors focus:outline-none border ${
                isDark
                  ? 'bg-[#15151a] border-white/12 text-[#f5f2eb] placeholder-neutral-500 focus:border-[#d8ae73]'
                  : 'bg-[#ecebe8] border-black/10 text-[#0d0d10] placeholder-[#5a5752] focus:border-[#0d0d10]'
              }`}
            />

            <Search className="w-4 h-4 text-[#5a5752] dark:text-neutral-400 absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none" />
          </div>

          {/* Filter */}
          <div className="flex items-center gap-2">
            <button
              onClick={() =>
                setIsFilterModalOpen(true)
              }
              className={`flex shrink-0 items-center gap-2 py-2.5 px-4 sm:px-5 rounded-full border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                activeFiltersCount > 0
                  ? isDark
                    ? 'bg-[#f5f2eb] text-[#0d0d10] border-[#f5f2eb]'
                    : 'bg-[#0d0d10] text-white border-[#0d0d10]'
                  : isDark
                  ? 'bg-[#15151a] text-[#f5f2eb] border-white/12 hover:border-white/30'
                  : 'bg-[#ecebe8] text-[#0d0d10] border-black/10 hover:border-black/25'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" />

              <span>
                {language === 'en'
                  ? 'Filter & Sort'
                  : 'تصفية وترتيب'}
              </span>

              {activeFiltersCount > 0 && (
                <span
                  className={`w-5 h-5 rounded-full font-bold text-[10px] flex items-center justify-center font-mono-numbers ${
                    isDark ? 'bg-[#0d0d10] text-[#f5f2eb]' : 'bg-white text-[#0d0d10]'
                  }`}
                >
                  {activeFiltersCount}
                </span>
              )}
            </button>

            {activeFiltersCount > 0 && (
              <button
                onClick={resetAllFilters}
                className={`p-2.5 rounded-full border transition-colors cursor-pointer ${
                  isDark
                    ? 'border-white/12 bg-[#15151a] text-neutral-300 hover:text-white'
                    : 'border-black/10 bg-[#ecebe8] text-[#0d0d10]/70 hover:text-[#0d0d10]'
                }`}
                title={
                  language === 'en'
                    ? 'Reset filters'
                    : 'إعادة تعيين الفلاتر'
                }
                aria-label={
                  language === 'en'
                    ? 'Reset filters'
                    : 'إعادة تعيين الفلاتر'
                }
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Categories */}
        <div
          data-oz-category-chips
          className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none text-xs w-full max-w-full min-w-0 -mx-3.5 px-3.5 sm:mx-0 sm:px-0"
        >

          <button
            onClick={() => selectCategory('')}
            className={`py-2 px-4 rounded-full border whitespace-nowrap transition-colors cursor-pointer ${
              !filters.categoryId
                ? isDark
                  ? 'bg-[#f5f2eb] text-[#0d0d10] font-bold border-[#f5f2eb]'
                  : 'bg-[#0d0d10] text-white font-bold border-[#0d0d10]'
                : isDark
                ? 'bg-[#15151a] text-neutral-300 border-white/10 hover:border-white/25'
                : 'bg-[#ecebe8] text-[#0d0d10]/80 border-black/8 hover:border-black/25'
            }`}
          >
            {language === 'en'
              ? `All Models (${total})`
              : `جميع الموديلات (${total})`}
          </button>

          {activeCategories.map((cat) => (
            <button
              key={cat.id}
              onClick={() =>
                selectCategory(cat.id)
              }
              className={`py-2 px-4 rounded-full border whitespace-nowrap transition-colors cursor-pointer ${
                filters.categoryId === cat.id
                  ? isDark
                    ? 'bg-[#f5f2eb] text-[#0d0d10] font-bold border-[#f5f2eb]'
                    : 'bg-[#0d0d10] text-white font-bold border-[#0d0d10]'
                  : isDark
                  ? 'bg-[#15151a] text-neutral-300 border-white/10 hover:border-white/25'
                  : 'bg-[#ecebe8] text-[#0d0d10]/80 border-black/8 hover:border-black/25'
              }`}
            >
              {getCategoryName(cat)}
            </button>
          ))}
        </div>
      </div>

      {/* Products */}
      {error ? (
        <div className="oz-surface-stone py-16 text-center p-8 space-y-4">
          <p className="text-base font-bold">
            {error}
          </p>

          <button
            onClick={loadFirstPage}
            className="oz-pill-cta oz-pill-cta--dark"
          >
            <span>
              {language === 'en'
                ? 'Try Again'
                : 'إعادة المحاولة'}
            </span>
            <span className="oz-pill-cta__circle">
              <RotateCcw className="w-3.5 h-3.5" />
            </span>
          </button>
        </div>
      ) : isLoading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-6">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div
              key={n}
              className={`aspect-[3/4] rounded-[22px] animate-pulse ${
                isDark ? 'bg-[#15151a]' : 'bg-[#ecebe8]'
              }`}
            />
          ))}
        </div>
      ) : filteredProducts.length === 0 ? (
        <div className="oz-surface-stone py-16 text-center p-8">

          <p className="text-base font-bold mb-2">
            {initialFilter === 'favorites'
              ? language === 'en'
                ? 'Your favourites list is empty'
                : 'المفضلة فاضية لسه'
              : language === 'en'
              ? 'No products match your search or filters'
              : 'لا توجد منتجات مطابقة لخيارات البحث أو الفلترة'}
          </p>

          <p className={`text-xs mb-6 ${isDark ? 'text-neutral-400' : 'text-[#5a5752]'}`}>
            {initialFilter === 'favorites'
              ? language === 'en'
                ? 'Tap the heart on any model to keep it here for later.'
                : 'دوس على القلب اللي على أي موديل وهتلاقيه هنا في أي وقت.'
              : language === 'en'
              ? 'Try removing some filters or resetting them to see more styles'
              : 'جرب إلغاء بعض الفلاتر المحددة أو إعادة التعيين لرؤية باقي الموديلات'}
          </p>

          <button
            onClick={resetAllFilters}
            className="oz-pill-cta oz-pill-cta--dark"
          >
            <span>
              {language === 'en'
                ? 'Reset Filters'
                : 'إعادة تعيين الفلاتر'}
            </span>
            <span className="oz-pill-cta__circle">
              <RotateCcw className="w-3.5 h-3.5" />
            </span>
          </button>
        </div>
      ) : (
        <>
          <div data-reveal className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-6">
            {filteredProducts.map((product, index) => (
              <ProductCard
                key={product.id}
                product={product}
                priority={index < 2}
                headingLevel={2}
                onSelect={(slug) =>
                  onSelectProduct(slug)
                }
              />
            ))}
          </div>

          {/* One page at a time: the next page is fetched only when asked for. */}
          {hasMore && (
            <div className="mt-10 flex flex-col items-center gap-2.5">
              <button
                onClick={loadMore}
                disabled={isLoadingMore}
                className="oz-pill-cta oz-pill-cta--dark disabled:opacity-60"
              >
                <span>
                  {isLoadingMore
                    ? language === 'en'
                      ? 'Loading...'
                      : 'بيتحمّل...'
                    : language === 'en'
                    ? 'Load more models'
                    : 'عرض المزيد من الموديلات'}
                </span>
                <span className="oz-pill-cta__circle text-xs">↓</span>
              </button>

              <span className={`text-[11px] font-mono-numbers tabular-nums ${isDark ? 'text-neutral-400' : 'text-[#5a5752]'}`}>
                {filteredProducts.length} / {total}
              </span>
            </div>
          )}
        </>
      )}

      <div className="-mx-3.5 sm:-mx-6 my-10" aria-hidden="true">
        <ZoneMarquee />
      </div>

      {/* Filter Modal */}
      <ProductFilterModal
        isOpen={isFilterModalOpen}
        onClose={() =>
          setIsFilterModalOpen(false)
        }
        categories={activeCategories}
        filters={filters}
        onApplyFilters={(f) =>
          setFilters(f)
        }
        onResetFilters={resetAllFilters}
      />
    </div>
  );
};