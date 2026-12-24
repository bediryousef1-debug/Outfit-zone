import React from 'react';
import { ChevronLeft } from 'lucide-react';
import { SIZE_CALCULATOR_COPY } from '../data/seoGuides';
import { SIZE_CALCULATOR_COPY_EN } from '../data/seoGuidesEn';
import { useLanguage } from '../context/LanguageContext';
import { SizeAdvisor } from '../components/product/SizeAdvisor';

interface SizeCalculatorPageProps {
  onNavigate: (path: string) => void;
}

/**
 * The size page.
 *
 * It runs the same component and the same engine as the product page's sheet
 * (src/components/product/SizeAdvisor.tsx, src/utils/sizeAdvisor.ts) - there is
 * no second calculator to drift. With no product in hand the advisor asks the
 * customer what they are sizing, then uses the store's standard ladder for that
 * kind instead of one item's sizes.
 */
export const SizeCalculatorPage: React.FC<SizeCalculatorPageProps> = ({ onNavigate }) => {
  const { language } = useLanguage();
  const isAr = language === 'ar';
  const copy = isAr ? SIZE_CALCULATOR_COPY : SIZE_CALCULATOR_COPY_EN;

  return (
    <div className="max-w-4xl mx-auto px-2.5 sm:px-6 pt-5 pb-3 sm:py-10" dir={isAr ? 'rtl' : 'ltr'}>
      <div className="oz-page-hero px-5 py-6 sm:px-10 sm:py-12 mb-5 sm:mb-8">
        <nav aria-label={isAr ? 'مسار التصفح' : 'Breadcrumb'} className="text-[11px] sm:text-xs mb-3 text-[#f5f2eb]/65">
          <ol className="flex flex-wrap items-center gap-1">
            <li>
              <a href="/" onClick={(e) => { e.preventDefault(); onNavigate('/'); }} className="hover:text-white hover:underline">
                {isAr ? 'الرئيسية' : 'Home'}
              </a>
            </li>
            <li aria-hidden="true"><ChevronLeft size={14} className="inline" /></li>
            <li>
              <a href="/guides" onClick={(e) => { e.preventDefault(); onNavigate('/guides'); }} className="hover:text-white hover:underline">
                {isAr ? 'أدلة الشراء' : 'Buying Guides'}
              </a>
            </li>
            <li aria-hidden="true"><ChevronLeft size={14} className="inline" /></li>
            <li aria-current="page" className="text-[#d8ae73]">{isAr ? 'حاسبة المقاسات' : 'Size Calculator'}</li>
          </ol>
        </nav>

        <h1 className="oz-display-tight text-[1.95rem] sm:text-[3.2rem] text-[#f5f2eb] mb-2">
          {isAr ? copy.h1 : 'Size Calculator'}
        </h1>
        <div className="space-y-2 max-w-2xl">
          {isAr ? (
            copy.intro.map((paragraph, index) => (
              <p key={index} className="text-xs sm:text-sm leading-relaxed text-[#f5f2eb]/75">{paragraph}</p>
            ))
          ) : (
            <p className="text-xs sm:text-sm leading-relaxed text-[#f5f2eb]/75">
              Enter your height, weight, or foot length for a quick size estimate before ordering. Always check the product’s own size notes for exact measurements.
            </p>
          )}
        </div>
      </div>

      <div className="my-6 max-w-xl">
        <SizeAdvisor
          variant="inline"
          kinds={['top', 'bottom', 'shoe']}
          onBrowse={() => onNavigate('/products')}
        />
      </div>

      {isAr && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-8">
            {copy.sections.map((section) => (
              <section key={section.h2} className="oz-surface-stone p-6">
                <h2 className="oz-display-tight text-xl sm:text-2xl mb-2">{section.h2}</h2>
                {section.paragraphs.map((paragraph, index) => (
                  <p key={index} className="text-xs sm:text-sm leading-relaxed mb-3 opacity-85">{paragraph}</p>
                ))}
              </section>
            ))}
          </div>

          <section className="mt-8">
            <h2 className="oz-display-tight text-2xl sm:text-3xl mb-4">أسئلة شائعة</h2>
            <div className="space-y-2.5">
              {copy.faq.map((item) => (
                <details key={item.q} className="oz-surface-stone p-4">
                  <summary className="cursor-pointer text-sm sm:text-base font-bold">{item.q}</summary>
                  <p className="mt-2 text-xs sm:text-sm leading-relaxed opacity-80">{item.a}</p>
                </details>
              ))}
            </div>
          </section>
        </>
      )}

      <div className="mt-8 flex flex-wrap items-center gap-3">
        <a
          href="/products"
          onClick={(e) => { e.preventDefault(); onNavigate('/products'); }}
          className="oz-pill-cta oz-pill-cta--dark"
        >
          <span>{isAr ? 'تصفح كل المنتجات' : 'Browse all products'}</span>
          <span className="oz-pill-cta__circle text-xs">{isAr ? '←' : '→'}</span>
        </a>
        <a
          href="/guides/shoe-size-guide"
          onClick={(e) => { e.preventDefault(); onNavigate('/guides/shoe-size-guide'); }}
          className="inline-flex items-center h-[44px] px-5 rounded-full border border-black/15 dark:border-white/20 text-xs font-bold hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
        >
          {isAr ? 'إزاي تختار مقاس الكوتشي' : 'How to choose your sneaker size'}
        </a>
      </div>
    </div>
  );
};

export default SizeCalculatorPage;
