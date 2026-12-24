import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, MessageCircle, SlidersHorizontal } from 'lucide-react';
import { api } from '../services/api';
import { Product } from '../types';
import { ProductCard } from '../components/product/ProductCard';
import { getSeoCategory } from '../data/seoCategories';
import { SEO_GUIDES } from '../data/seoGuides';
import { useLanguage } from '../context/LanguageContext';
import { getLocalizedCategoryName } from '../utils/constants';
import { FilterState, ProductFilterModal } from '../components/product/ProductFilterModal';
import { DepthVeil } from '../components/webgl/DepthVeil';

interface CategoryPageProps {
  slug: string;
  onNavigate: (path: string) => void;
  onSelectProduct: (slug: string) => void;
}

/**
 * A category landing page: the Arabic buying copy that the server also renders,
 * plus the live product grid for this category.
 */
const PAGE_SIZE = 24;

export const CategoryPage: React.FC<CategoryPageProps> = ({ slug, onNavigate, onSelectProduct }) => {
  const { language } = useLanguage();
  const isAr = language === 'ar';
  const copy = useMemo(() => getSeoCategory(slug), [slug]);

  const [products, setProducts] = useState<Product[]>([]);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isFilterOpen, setIsFilterOpen] = useState(false);

  // The same filter and sort controls the products page offers, seeded from the
  // query string so a shared link or a refresh keeps them.
  const initialParams = useMemo(() => new URLSearchParams(window.location.search), []);

  const [filters, setFilters] = useState<FilterState>({
    categoryId: '',
    size: initialParams.get('size') || '',
    color: initialParams.get('color') || '',
    inStockOnly: initialParams.get('stock') === '1',
    minPrice: Number(initialParams.get('min')) || 0,
    maxPrice: Number(initialParams.get('max')) || 2000,
    sortBy: (['newest', 'price_asc', 'price_desc'].includes(initialParams.get('sort') || '')
      ? (initialParams.get('sort') as FilterState['sortBy'])
      : 'recommended'),
  });

  const buildQuery = (offset: number) => ({
    category: slug,
    limit: PAGE_SIZE,
    offset,
    sort: filters.sortBy,
    minPrice: filters.minPrice,
    maxPrice: filters.maxPrice,
    size: filters.size || undefined,
    color: filters.color || undefined,
    inStock: filters.inStockOnly,
  });

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setError(null);
    api
      .getProductsPage(buildQuery(0))
      .then((page) => {
        if (cancelled) return;
        setProducts(page.items || []);
        setTotal(page.total || 0);
      })
      .catch((err: any) => {
        if (cancelled) return;
        console.warn('[category] product load failed', err);
        setError(isAr ? 'تعذّر تحميل المنتجات دلوقتي.' : 'Could not load the products right now.');
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [slug, isAr, filters]);

  // Keep the chosen filters in the address bar.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const put = (key: string, value: string) => {
      if (value) params.set(key, value);
      else params.delete(key);
    };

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
  }, [filters]);

  const loadMore = async () => {
    if (isLoadingMore || products.length >= total) return;

    setIsLoadingMore(true);

    try {
      const page = await api.getProductsPage(buildQuery(products.length));
      setProducts((prev) => [...prev, ...page.items]);
      setTotal(page.total || 0);
    } catch (err) {
      console.warn('[category] load more failed', err);
    } finally {
      setIsLoadingMore(false);
    }
  };

  if (!copy) {
    return (
      <div className="max-w-5xl mx-auto px-4 py-16 text-center" dir={isAr ? 'rtl' : 'ltr'}>
        <h1 className="text-2xl font-bold mb-3">{isAr ? 'القسم غير موجود' : 'Category not found'}</h1>
        <button
          type="button"
          onClick={() => onNavigate('/products')}
          className="text-sm underline"
        >
          {isAr ? 'تصفح كل المنتجات' : 'Browse all products'}
        </button>
      </div>
    );
  }

  const relatedGuides = (copy.guides || [])
    .map((guideSlug) => SEO_GUIDES[guideSlug])
    .filter(Boolean);

  const displayNav = isAr ? copy.nav : getLocalizedCategoryName(slug, 'en') || copy.nav;

  return (
    <div className="max-w-7xl mx-auto px-2.5 sm:px-6 py-3 sm:py-8" dir="rtl">
      <header data-reveal className="oz-page-hero px-5 py-6 sm:px-10 sm:py-11 mb-5 sm:mb-8">
        <DepthVeil intensity={0.2} className="oz-hero-veil" />
        <nav aria-label={isAr ? 'مسار التصفح' : 'Breadcrumb'} className="text-[11px] sm:text-xs mb-3 text-[#f5f2eb]/65">
          <ol className="flex flex-wrap items-center gap-1">
            <li>
              <a href="/" onClick={(e) => { e.preventDefault(); onNavigate('/'); }} className="hover:text-white hover:underline">
                {isAr ? 'الرئيسية' : 'Home'}
              </a>
            </li>
            <li aria-hidden="true"><ChevronLeft size={14} className="inline" /></li>
            <li>
              <a href="/products" onClick={(e) => { e.preventDefault(); onNavigate('/products'); }} className="hover:text-white hover:underline">
                {isAr ? 'كل المنتجات' : 'All Products'}
              </a>
            </li>
            <li aria-hidden="true"><ChevronLeft size={14} className="inline" /></li>
            <li aria-current="page" className="text-[#d8ae73]">{displayNav}</li>
          </ol>
        </nav>

        <h1 className="oz-display-tight text-[1.95rem] sm:text-[3.2rem] text-[#f5f2eb] mb-2.5">{isAr ? copy.h1 : displayNav}</h1>
        {isAr && (
          <div className="max-w-2xl space-y-1.5 sm:space-y-2">
            {copy.intro.map((paragraph, index) => (
              <p key={index} className="text-xs sm:text-sm leading-relaxed text-[#f5f2eb]/75">
                {paragraph}
              </p>
            ))}
          </div>
        )}
      </header>

      <section aria-label={isAr ? 'المنتجات في القسم' : 'Products in this category'} className="mb-12">
        <div className="mb-5 flex items-center justify-between gap-3">
          <p className="text-xs font-mono-numbers tabular-nums opacity-70">
            {total > 0 ? `${products.length} / ${total}` : ''}
          </p>

          <button
            type="button"
            onClick={() => setIsFilterOpen(true)}
            className="inline-flex items-center gap-2 rounded-full border border-black/10 dark:border-white/15 bg-[#ecebe8] dark:bg-[#15151a] px-4 py-2.5 text-xs font-semibold cursor-pointer hover:border-black/25 dark:hover:border-white/30 transition-colors"
          >
            <SlidersHorizontal size={16} />
            {isAr ? 'تصفية وترتيب' : 'Filter & sort'}
          </button>
        </div>

        {isLoading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-6">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="aspect-[3/4] rounded-[22px] bg-[#ecebe8] dark:bg-[#15151a] animate-pulse" />
            ))}
          </div>
        ) : error ? (
          <div className="oz-surface-stone p-8 text-center text-sm">{error}</div>
        ) : products.length === 0 ? (
          <div className="oz-surface-stone p-8 text-center text-sm">
            {isAr ? 'مفيش موديلات متاحة في القسم ده دلوقتي.' : 'No pieces are available in this category right now.'}{' '}
            <a href="/products" onClick={(e) => { e.preventDefault(); onNavigate('/products'); }} className="underline font-bold">
              {isAr ? 'شوف كل المنتجات' : 'View all products'}
            </a>
            .
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-6">
              {products.map((product, index) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  onSelect={onSelectProduct}
                  priority={index < 4}
                  headingLevel={2}
                />
              ))}
            </div>

            {products.length < total && (
              <div className="mt-8 flex justify-center">
                <button
                  type="button"
                  onClick={loadMore}
                  disabled={isLoadingMore}
                  className="oz-pill-cta oz-pill-cta--dark disabled:opacity-60"
                >
                  <span>
                    {isLoadingMore
                      ? isAr ? 'بيتحمّل...' : 'Loading...'
                      : isAr ? 'عرض المزيد' : 'Load more'}
                  </span>
                  <span className="oz-pill-cta__circle text-xs">↓</span>
                </button>
              </div>
            )}
          </>
        )}

        <ProductFilterModal
          isOpen={isFilterOpen}
          onClose={() => setIsFilterOpen(false)}
          categories={[]}
          filters={filters}
          onApplyFilters={(next) => setFilters(next)}
          onResetFilters={() =>
            setFilters({
              categoryId: '',
              size: '',
              color: '',
              inStockOnly: false,
              minPrice: 0,
              maxPrice: 2000,
              sortBy: 'recommended',
            })
          }
        />
      </section>

      {isAr && (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-10">
            {copy.sections.map((section) => (
              <section key={section.h2} data-reveal className="oz-surface-stone p-6">
                <h2 className="oz-display-tight text-xl sm:text-2xl mb-3">{section.h2}</h2>
                {section.paragraphs.map((paragraph, index) => (
                  <p key={index} className="text-xs sm:text-sm leading-relaxed mb-3 opacity-85">
                    {paragraph}
                  </p>
                ))}
                {section.list && (
                  <ul className="list-disc pr-5 text-xs sm:text-sm leading-relaxed opacity-85 space-y-1">
                    {section.list.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </div>

          <section data-reveal className="mb-10">
            <h2 className="oz-display-tight text-2xl sm:text-3xl mb-4">أسئلة شائعة</h2>
            <div className="space-y-2.5">
              {copy.faq.map((item) => (
                <details key={item.q} data-reveal className="oz-surface-stone p-4">
                  <summary className="cursor-pointer text-sm sm:text-base font-bold">{item.q}</summary>
                  <p className="mt-2 text-xs sm:text-sm leading-relaxed opacity-80">{item.a}</p>
                </details>
              ))}
            </div>
          </section>

          {relatedGuides.length > 0 && (
            <section className="mb-10 oz-surface-stone p-6">
              <h2 className="oz-display-tight text-xl sm:text-2xl mb-3">اقرا كمان</h2>
              <ul className="space-y-2">
                {relatedGuides.map((guide) => (
                  <li key={guide.slug}>
                    <a
                      href={`/guides/${guide.slug}`}
                      onClick={(e) => { e.preventDefault(); onNavigate(`/guides/${guide.slug}`); }}
                      className="underline text-sm font-semibold"
                    >
                      {guide.title}
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <a
          href="/products"
          onClick={(e) => { e.preventDefault(); onNavigate('/products'); }}
          className="oz-pill-cta oz-pill-cta--dark"
        >
          <span>{isAr ? 'تصفح كل المنتجات' : 'Browse all products'}</span>
          <span className="oz-pill-cta__circle text-xs">{isAr ? '←' : '→'}</span>
        </a>
        <a
          href="https://wa.me/201271061218"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 rounded-full border border-black/15 dark:border-white/20 px-5 h-[44px] text-xs font-bold hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
        >
          <MessageCircle size={16} />
          {isAr ? 'اسأل على واتساب' : 'Ask on WhatsApp'}
        </a>
      </div>
    </div>
  );
};

export default CategoryPage;
