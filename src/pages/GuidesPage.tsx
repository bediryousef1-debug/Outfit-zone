import React from 'react';
import { ChevronLeft } from 'lucide-react';
import { SEO_GUIDES } from '../data/seoGuides';

interface GuidesPageProps {
  onNavigate: (path: string) => void;
}

const GUIDE_ORDER = ['shoe-size-guide', 'winter-jacket-guide', 'cash-on-delivery-guide'];

export const GuidesPage: React.FC<GuidesPageProps> = ({ onNavigate }) => {
  const guides = GUIDE_ORDER.map((slug) => SEO_GUIDES[slug]).filter(Boolean);

  return (
    <div className="max-w-4xl mx-auto px-2.5 sm:px-6 py-3 sm:py-10" dir="rtl">
      <div className="oz-page-hero px-5 py-6 sm:px-10 sm:py-12 mb-5 sm:mb-8">
        <nav aria-label="مسار التصفح" className="text-[11px] sm:text-xs mb-3 text-[#f5f2eb]/65">
          <ol className="flex flex-wrap items-center gap-1">
            <li>
              <a href="/" onClick={(e) => { e.preventDefault(); onNavigate('/'); }} className="hover:text-white hover:underline">الرئيسية</a>
            </li>
            <li aria-hidden="true"><ChevronLeft size={14} className="inline" /></li>
            <li aria-current="page" className="text-[#d8ae73]">أدلة الشراء</li>
          </ol>
        </nav>

        <h1 className="oz-display-tight text-[1.95rem] sm:text-[3.2rem] text-[#f5f2eb] mb-2">أدلة الشراء</h1>
        <p className="text-xs sm:text-sm leading-relaxed text-[#f5f2eb]/75 max-w-xl">
          أدلة قصيرة عن المقاسات والخامات والدفع عند الاستلام، مكتوبة عشان تختار صح من أول مرة.
        </p>
      </div>

      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {guides.map((guide) => (
          <li key={guide.slug} className="oz-surface-stone p-6 flex flex-col justify-between gap-3">
            <div>
              <h2 className="oz-display-tight text-xl sm:text-2xl mb-2">
                <a
                  href={`/guides/${guide.slug}`}
                  onClick={(e) => { e.preventDefault(); onNavigate(`/guides/${guide.slug}`); }}
                  className="hover:underline"
                >
                  {guide.h1}
                </a>
              </h2>
              <p className="text-xs sm:text-sm leading-relaxed opacity-80">{guide.description}</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate(`/guides/${guide.slug}`)}
              className="self-start inline-flex items-center gap-1.5 text-xs font-bold hover:underline cursor-pointer"
            >
              <span>اقرا الدليل</span>
              <span>←</span>
            </button>
          </li>
        ))}
        <li className="oz-surface-stone p-6 flex flex-col justify-between gap-3">
          <div>
            <h2 className="oz-display-tight text-xl sm:text-2xl mb-2">
              <a
                href="/size-calculator"
                onClick={(e) => { e.preventDefault(); onNavigate('/size-calculator'); }}
                className="hover:underline"
              >
                حاسبة المقاسات
              </a>
            </h2>
            <p className="text-xs sm:text-sm leading-relaxed opacity-80">
              تقدير مبدئي للمقاس من الطول والوزن وطول القدم، مع تنبيه إن جدول المنتج هو المرجع.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/size-calculator')}
            className="self-start inline-flex items-center gap-1.5 text-xs font-bold hover:underline cursor-pointer"
          >
            <span>افتح الحاسبة</span>
            <span>←</span>
          </button>
        </li>
      </ul>
    </div>
  );
};

export default GuidesPage;
