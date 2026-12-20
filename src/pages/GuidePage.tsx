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
    <article className="max-w-3xl mx-auto px-4 py-6 sm:py-10" dir="rtl">
      <nav aria-label="مسار التصفح" className="text-xs sm:text-sm mb-4 opacity-70">
        <ol className="flex flex-wrap items-center gap-1">
          <li>
            <a href="/" onClick={(e) => { e.preventDefault(); onNavigate('/'); }} className="hover:underline">الرئيسية</a>
          </li>
          <li aria-hidden="true"><ChevronLeft size={14} className="inline" /></li>
          <li>
            <a href="/guides" onClick={(e) => { e.preventDefault(); onNavigate('/guides'); }} className="hover:underline">أدلة الشراء</a>
          </li>
          <li aria-hidden="true"><ChevronLeft size={14} className="inline" /></li>
          <li aria-current="page">{guide.h1}</li>
        </ol>
      </nav>

      <h1 className="text-2xl sm:text-3xl font-bold mb-2">{guide.h1}</h1>
      <p className="text-xs opacity-60 mb-4">آخر تحديث: {guide.updated}</p>

      {guide.intro.map((paragraph, index) => (
        <p key={index} className="text-sm sm:text-base leading-relaxed mb-3 opacity-90">{paragraph}</p>
      ))}

      {guide.sections.map((section) => (
        <section key={section.h2} className="mt-6">
          <h2 className="text-lg sm:text-xl font-semibold mb-2">{section.h2}</h2>
          {section.paragraphs.map((paragraph, index) => (
            <p key={index} className="text-sm sm:text-base leading-relaxed mb-3 opacity-90">{paragraph}</p>
          ))}
          {section.list && (
            <ul className="list-disc pr-5 text-sm sm:text-base leading-relaxed opacity-90 space-y-1">
              {section.list.map((item) => <li key={item}>{item}</li>)}
            </ul>
          )}
        </section>
      ))}

      <section className="mt-8">
        <h2 className="text-lg sm:text-xl font-semibold mb-3">أسئلة شائعة</h2>
        <div className="space-y-2">
          {guide.faq.map((item) => (
            <details key={item.q} className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-3">
              <summary className="cursor-pointer text-sm sm:text-base font-medium">{item.q}</summary>
              <p className="mt-2 text-sm leading-relaxed opacity-90">{item.a}</p>
            </details>
          ))}
        </div>
      </section>

      <p className="mt-8 text-sm">
        <a href="/products" onClick={(e) => { e.preventDefault(); onNavigate('/products'); }} className="underline">
          تصفح كل المنتجات
        </a>
        {' · '}
        <a href="/guides" onClick={(e) => { e.preventDefault(); onNavigate('/guides'); }} className="underline">
          كل الأدلة
        </a>
      </p>
    </article>
  );
};

export default GuidePage;
