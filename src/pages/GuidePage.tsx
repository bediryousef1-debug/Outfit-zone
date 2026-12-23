import React from 'react';
import { ChevronLeft } from 'lucide-react';
import { getSeoGuide } from '../data/seoGuides';

interface GuidePageProps {
  slug: string;
  onNavigate: (path: string) => void;
}

export const GuidePage: React.FC<GuidePageProps> = ({ slug, onNavigate }) => {
  const guide = getSeoGuide(slug);

  if (!guide) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center" dir="rtl">
        <h1 className="text-2xl font-bold mb-3">الدليل غير موجود</h1>
        <button type="button" onClick={() => onNavigate('/guides')} className="text-sm underline">
          كل الأدلة
        </button>
      </div>
    );
  }

  return (
    <article className="max-w-4xl mx-auto px-2.5 sm:px-6 py-3 sm:py-10" dir="rtl">
      <header className="oz-page-hero px-5 py-6 sm:px-10 sm:py-12 mb-5 sm:mb-8">
        <nav aria-label="مسار التصفح" className="text-[11px] sm:text-xs mb-3 text-[#f5f2eb]/65">
          <ol className="flex flex-wrap items-center gap-1">
            <li>
              <a href="/" onClick={(e) => { e.preventDefault(); onNavigate('/'); }} className="hover:text-white hover:underline">الرئيسية</a>
            </li>
            <li aria-hidden="true"><ChevronLeft size={14} className="inline" /></li>
            <li>
              <a href="/guides" onClick={(e) => { e.preventDefault(); onNavigate('/guides'); }} className="hover:text-white hover:underline">أدلة الشراء</a>
            </li>
            <li aria-hidden="true"><ChevronLeft size={14} className="inline" /></li>
            <li aria-current="page" className="text-[#d8ae73]">{guide.h1}</li>
          </ol>
        </nav>

        <h1 className="oz-display-tight text-[1.95rem] sm:text-[3.1rem] text-[#f5f2eb] mb-2">{guide.h1}</h1>
        <p className="text-xs text-[#f5f2eb]/55 mb-3">آخر تحديث: {guide.updated}</p>

        <div className="space-y-2 max-w-2xl">
          {guide.intro.map((paragraph, index) => (
            <p key={index} className="text-xs sm:text-sm leading-relaxed text-[#f5f2eb]/80">{paragraph}</p>
          ))}
        </div>
      </header>

      <div className="space-y-4">
        {guide.sections.map((section) => (
          <section key={section.h2} className="oz-surface-stone p-6">
            <h2 className="oz-display-tight text-xl sm:text-2xl mb-3">{section.h2}</h2>
            {section.paragraphs.map((paragraph, index) => (
              <p key={index} className="text-xs sm:text-sm leading-relaxed mb-3 opacity-85">{paragraph}</p>
            ))}
            {section.list && (
              <ul className="list-disc pr-5 text-xs sm:text-sm leading-relaxed opacity-85 space-y-1">
                {section.list.map((item) => <li key={item}>{item}</li>)}
              </ul>
            )}
          </section>
        ))}
      </div>

      <section className="mt-8">
        <h2 className="oz-display-tight text-2xl sm:text-3xl mb-4">أسئلة شائعة</h2>
        <div className="space-y-2.5">
          {guide.faq.map((item) => (
            <details key={item.q} className="oz-surface-stone p-4">
              <summary className="cursor-pointer text-sm sm:text-base font-bold">{item.q}</summary>
              <p className="mt-2 text-xs sm:text-sm leading-relaxed opacity-80">{item.a}</p>
            </details>
          ))}
        </div>
      </section>

      <div className="mt-8 flex flex-wrap items-center gap-3">
        <a
          href="/products"
          onClick={(e) => { e.preventDefault(); onNavigate('/products'); }}
          className="oz-pill-cta oz-pill-cta--dark"
        >
          <span>تصفح كل المنتجات</span>
          <span className="oz-pill-cta__circle text-xs">←</span>
        </a>
        <a
          href="/guides"
          onClick={(e) => { e.preventDefault(); onNavigate('/guides'); }}
          className="inline-flex items-center h-[44px] px-5 rounded-full border border-black/15 dark:border-white/20 text-xs font-bold hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
        >
          كل الأدلة
        </a>
      </div>
    </article>
  );
};

export default GuidePage;
