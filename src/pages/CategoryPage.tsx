import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, MessageCircle } from 'lucide-react';
import { api } from '../services/api';
import { Product } from '../types';
import { ProductCard } from '../components/product/ProductCard';
import { getSeoCategory } from '../data/seoCategories';
import { SEO_GUIDES } from '../data/seoGuides';
import { useLanguage } from '../context/LanguageContext';

interface CategoryPageProps {
  slug: string;
  onNavigate: (path: string) => void;
  onSelectProduct: (slug: string) => void;
}

/**
 * A category landing page: the Arabic buying copy that the server also renders,
 * plus the live product grid for this category.
 */
export const CategoryPage: React.FC<CategoryPageProps> = ({ slug, onNavigate, onSelectProduct }) => {
  const { language } = useLanguage();
  const isAr = language === 'ar';
  const copy = useMemo(() => getSeoCategory(slug), [slug]);

  const [products, setProducts] = useState<Product[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setError(null);
    api
      .getProductsPage({ category: slug, limit: 60 })
      .then((page) => {
        if (cancelled) return;
        setProducts(page.items || []);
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
  }, [slug, isAr]);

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

  return (
    <div className="max-w-6xl mx-auto px-4 py-6 sm:py-10" dir="rtl">
      <nav aria-label="مسار التصفح" className="text-xs sm:text-sm mb-4 opacity-70">
        <ol className="flex flex-wrap items-center gap-1">
          <li>
            <a href="/" onClick={(e) => { e.preventDefault(); onNavigate('/'); }} className="hover:underline">
              الرئيسية
            </a>
          </li>
          <li aria-hidden="true"><ChevronLeft size={14} className="inline" /></li>
          <li>
            <a href="/products" onClick={(e) => { e.preventDefault(); onNavigate('/products'); }} className="hover:underline">
              كل المنتجات
            </a>
          </li>
          <li aria-hidden="true"><ChevronLeft size={14} className="inline" /></li>
          <li aria-current="page">{copy.nav}</li>
        </ol>
      </nav>

      <header className="mb-6">
        <h1 className="text-2xl sm:text-3xl font-bold mb-3">{copy.h1}</h1>
        {copy.intro.map((paragraph, index) => (
          <p key={index} className="text-sm sm:text-base leading-relaxed mb-3 opacity-90">
            {paragraph}
          </p>
        ))}
      </header>

      <section aria-label={isAr ? 'المنتجات في القسم' : 'Products in this category'} className="mb-10">
        {isLoading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-6">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="aspect-[3/4] rounded-xl bg-neutral-200/40 dark:bg-neutral-800/40 animate-pulse" />
            ))}
          </div>
        ) : error ? (
          <p className="text-sm opacity-80">{error}</p>
        ) : products.length === 0 ? (
          <p className="text-sm opacity-80">
            مفيش موديلات متاحة في القسم ده دلوقتي.{' '}
            <a href="/products" onClick={(e) => { e.preventDefault(); onNavigate('/products'); }} className="underline">
              شوف كل المنتجات
            </a>
            .
          </p>
        ) : (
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
        )}
      </section>

      {copy.sections.map((section) => (
        <section key={section.h2} className="mb-8">
          <h2 className="text-lg sm:text-xl font-semibold mb-2">{section.h2}</h2>
          {section.paragraphs.map((paragraph, index) => (
            <p key={index} className="text-sm sm:text-base leading-relaxed mb-3 opacity-90">
              {paragraph}
            </p>
          ))}
          {section.list && (
            <ul className="list-disc pr-5 text-sm sm:text-base leading-relaxed opacity-90 space-y-1">
              {section.list.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          )}
        </section>
      ))}

      <section className="mb-8">
        <h2 className="text-lg sm:text-xl font-semibold mb-3">أسئلة شائعة</h2>
        <div className="space-y-2">
          {copy.faq.map((item) => (
            <details key={item.q} className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-3">
              <summary className="cursor-pointer text-sm sm:text-base font-medium">{item.q}</summary>
              <p className="mt-2 text-sm leading-relaxed opacity-90">{item.a}</p>
            </details>
          ))}
        </div>
      </section>

      {relatedGuides.length > 0 && (
        <section className="mb-8">
          <h2 className="text-lg sm:text-xl font-semibold mb-3">اقرا كمان</h2>
          <ul className="space-y-2">
            {relatedGuides.map((guide) => (
              <li key={guide.slug}>
                <a
                  href={`/guides/${guide.slug}`}
                  onClick={(e) => { e.preventDefault(); onNavigate(`/guides/${guide.slug}`); }}
                  className="underline text-sm sm:text-base"
                >
                  {guide.title}
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="flex flex-wrap gap-3">
        <a
          href="/products"
          onClick={(e) => { e.preventDefault(); onNavigate('/products'); }}
          className="inline-flex items-center gap-2 rounded-full bg-black text-white dark:bg-white dark:text-black px-5 py-2.5 text-sm font-semibold"
        >
          تصفح كل المنتجات
        </a>
        <a
          href="https://wa.me/201271061218"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 rounded-full border border-neutral-300 dark:border-neutral-700 px-5 py-2.5 text-sm font-semibold"
        >
          <MessageCircle size={16} />
          اسأل على واتساب
        </a>
      </div>
    </div>
  );
};

export default CategoryPage;
