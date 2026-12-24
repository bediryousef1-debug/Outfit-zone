import React from 'react';
import { ChevronLeft } from 'lucide-react';
import { SEO_GUIDES } from '../data/seoGuides';
import { SEO_GUIDES_EN } from '../data/seoGuidesEn';
import { useLanguage } from '../context/LanguageContext';
import { DepthVeil } from '../components/webgl/DepthVeil';

interface GuidesPageProps {
  onNavigate: (path: string) => void;
}

const GUIDE_ORDER = ['shoe-size-guide', 'winter-jacket-guide', 'cash-on-delivery-guide'];

const GUIDE_EN_META: Record<string, { title: string; description: string }> = {
  'shoe-size-guide': {
    title: 'How to Choose Your Shoe Size',
    description: 'Measure your foot in cm and compare with EU sizing to pick the right sneakers on the first try.',
  },
  'winter-jacket-guide': {
    title: 'Winter Jacket Buying Guide',
    description: 'How to choose the right fabric, insulation, and boxy or relaxed fit for everyday Egyptian winter weather.',
  },
  'cash-on-delivery-guide': {
    title: 'Cash on Delivery & Inspection Guide',
    description: 'Everything about paying in cash, inspecting your order with the courier, and how we handle a size change on WhatsApp.',
  },
};

export const GuidesPage: React.FC<GuidesPageProps> = ({ onNavigate }) => {
  const { language } = useLanguage();
  const isAr = language === 'ar';
  const guides = GUIDE_ORDER.map((slug) => (isAr ? SEO_GUIDES[slug] : SEO_GUIDES_EN[slug])).filter(Boolean);

  return (
    <div className="max-w-4xl mx-auto px-2.5 sm:px-6 py-3 sm:py-10" dir="rtl">
      <div data-reveal className="oz-page-hero px-5 py-6 sm:px-10 sm:py-12 mb-5 sm:mb-8">
        <DepthVeil intensity={0.2} className="oz-hero-veil" />
        <nav aria-label={isAr ? 'مسار التصفح' : 'Breadcrumb'} className="text-[11px] sm:text-xs mb-3 text-[#f5f2eb]/65">
          <ol className="flex flex-wrap items-center gap-1">
            <li>
              <a href="/" onClick={(e) => { e.preventDefault(); onNavigate('/'); }} className="hover:text-white hover:underline">
                {isAr ? 'الرئيسية' : 'Home'}
              </a>
            </li>
            <li aria-hidden="true"><ChevronLeft size={14} className="inline" /></li>
            <li aria-current="page" className="text-[#d8ae73]">{isAr ? 'أدلة الشراء' : 'Buying Guides'}</li>
          </ol>
        </nav>

        <h1 className="oz-display-tight text-[1.95rem] sm:text-[3.2rem] text-[#f5f2eb] mb-2">
          {isAr ? 'أدلة الشراء' : 'Buying Guides'}
        </h1>
        <p className="text-xs sm:text-sm leading-relaxed text-[#f5f2eb]/75 max-w-xl">
          {isAr
            ? 'أدلة قصيرة عن المقاسات والخامات والدفع عند الاستلام، مكتوبة عشان تختار صح من أول مرة.'
            : 'Short guides on sizing, fabrics, and cash on delivery so you pick the right piece on your first order.'}
        </p>
      </div>

      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {guides.map((guide) => {
          const enMeta = GUIDE_EN_META[guide.slug];
          const title = isAr ? guide.h1 : enMeta?.title || guide.h1;
          const desc = isAr ? guide.description : enMeta?.description || guide.description;
          return (
            <li key={guide.slug} data-reveal className="oz-surface-stone p-6 flex flex-col justify-between gap-3">
              <div>
                <h2 className="oz-display-tight text-xl sm:text-2xl mb-2">
                  <a
                    href={`/guides/${guide.slug}`}
                    onClick={(e) => { e.preventDefault(); onNavigate(`/guides/${guide.slug}`); }}
                    className="hover:underline"
                  >
                    {title}
                  </a>
                </h2>
                <p className="text-xs sm:text-sm leading-relaxed opacity-80">{desc}</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate(`/guides/${guide.slug}`)}
                className="self-start inline-flex items-center gap-1.5 text-xs font-bold hover:underline cursor-pointer"
              >
                <span>{isAr ? 'اقرا الدليل' : 'Read guide'}</span>
                <span>{isAr ? '←' : '→'}</span>
              </button>
            </li>
          );
        })}
        <li data-reveal className="oz-surface-stone p-6 flex flex-col justify-between gap-3">
          <div>
            <h2 className="oz-display-tight text-xl sm:text-2xl mb-2">
              <a
                href="/size-calculator"
                onClick={(e) => { e.preventDefault(); onNavigate('/size-calculator'); }}
                className="hover:underline"
              >
                {isAr ? 'حاسبة المقاسات' : 'Size Calculator'}
              </a>
            </h2>
            <p className="text-xs sm:text-sm leading-relaxed opacity-80">
              {isAr
                ? 'تقدير مبدئي للمقاس من الطول والوزن وطول القدم، مع تنبيه إن جدول المنتج هو المرجع.'
                : 'A quick size estimate from your height, weight, and foot length. Always double-check the product size guide.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/size-calculator')}
            className="self-start inline-flex items-center gap-1.5 text-xs font-bold hover:underline cursor-pointer"
          >
            <span>{isAr ? 'افتح الحاسبة' : 'Open calculator'}</span>
            <span>{isAr ? '←' : '→'}</span>
          </button>
        </li>
      </ul>
    </div>
  );
};

export default GuidesPage;
