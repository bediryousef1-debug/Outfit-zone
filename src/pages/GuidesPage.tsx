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
    <div className="max-w-3xl mx-auto px-4 py-6 sm:py-10" dir="rtl">
      <nav aria-label="مسار التصفح" className="text-xs sm:text-sm mb-4 opacity-70">
        <ol className="flex flex-wrap items-center gap-1">
          <li>
            <a href="/" onClick={(e) => { e.preventDefault(); onNavigate('/'); }} className="hover:underline">الرئيسية</a>
          </li>
          <li aria-hidden="true"><ChevronLeft size={14} className="inline" /></li>
          <li aria-current="page">أدلة الشراء</li>
        </ol>
      </nav>

      <h1 className="text-2xl sm:text-3xl font-bold mb-3">أدلة الشراء</h1>
      <p className="text-sm sm:text-base leading-relaxed mb-6 opacity-90">
        أدلة قصيرة عن المقاسات والخامات والدفع عند الاستلام، مكتوبة عشان تختار صح من أول مرة.
      </p>

      <ul className="space-y-4">
        {guides.map((guide) => (
          <li key={guide.slug} className="rounded-xl border border-neutral-200 dark:border-neutral-800 p-4">
            <h2 className="text-base sm:text-lg font-semibold mb-1">
              <a
                href={`/guides/${guide.slug}`}
                onClick={(e) => { e.preventDefault(); onNavigate(`/guides/${guide.slug}`); }}
                className="hover:underline"
              >
                {guide.h1}
              </a>
            </h2>
            <p className="text-sm leading-relaxed opacity-85">{guide.description}</p>
          </li>
        ))}
        <li className="rounded-xl border border-neutral-200 dark:border-neutral-800 p-4">
          <h2 className="text-base sm:text-lg font-semibold mb-1">
            <a
              href="/size-calculator"
              onClick={(e) => { e.preventDefault(); onNavigate('/size-calculator'); }}
              className="hover:underline"
            >
              حاسبة المقاسات
            </a>
          </h2>
          <p className="text-sm leading-relaxed opacity-85">
            تقدير مبدئي للمقاس من الطول والوزن وطول القدم، مع تنبيه إن جدول المنتج هو المرجع.
          </p>
        </li>
      </ul>
    </div>
  );
};

export default GuidesPage;
