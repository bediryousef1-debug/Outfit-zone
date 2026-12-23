import React, { useMemo, useState } from 'react';
import { ChevronLeft, Ruler } from 'lucide-react';
import { SIZE_CALCULATOR_COPY } from '../data/seoGuides';

interface SizeCalculatorPageProps {
  onNavigate: (path: string) => void;
}

/** Men's tops: a coarse estimate from weight, nudged by height. Labelled as an estimate on the page. */
function estimateTopSize(heightCm: number, weightKg: number): { size: string; note: string } | null {
  if (!heightCm || !weightKg) return null;
  const bands: Array<[number, string]> = [
    [60, 'S'],
    [70, 'M'],
    [82, 'L'],
    [95, 'XL'],
    [Number.POSITIVE_INFINITY, 'XXL'],
  ];
  let size = bands.find(([limit]) => weightKg < limit)?.[1] || 'XXL';
  const order = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL'];
  let index = order.indexOf(size);
  if (heightCm >= 185) index += 1;
  else if (heightCm <= 165) index -= 1;
  index = Math.max(0, Math.min(order.length - 1, index));
  const note =
    heightCm >= 185
      ? 'الطول بياخد مقاس أكبر عادةً في القصّات المظبوطة.'
      : heightCm <= 165
        ? 'الطول القصير بيخلي المقاس الأصغر أنسب في القصّات المظبوطة.'
        : 'تقدير مبني على الوزن مع تعديل بسيط للطول.';
  return { size: order[index], note };
}

/** Shoe size from foot length in cm, rounded to the nearest common EU size. */
function estimateShoeSize(footCm: number): string | null {
  if (!footCm) return null;
  const table: Array<[number, string]> = [
    [24.2, '38'],
    [24.7, '39'],
    [25.2, '40'],
    [25.7, '41'],
    [26.2, '42'],
    [27.0, '43'],
    [27.7, '44'],
    [28.5, '45'],
    [29.2, '46'],
  ];
  for (const [limit, size] of table) {
    if (footCm <= limit) return size;
  }
  return '46+';
}

export const SizeCalculatorPage: React.FC<SizeCalculatorPageProps> = ({ onNavigate }) => {
  const copy = SIZE_CALCULATOR_COPY;
  const [height, setHeight] = useState('');
  const [weight, setWeight] = useState('');
  const [foot, setFoot] = useState('');

  const top = useMemo(() => estimateTopSize(Number(height), Number(weight)), [height, weight]);
  const shoe = useMemo(() => estimateShoeSize(Number(foot)), [foot]);

  const inputClass =
    'w-full rounded-full border border-black/10 dark:border-white/15 bg-white dark:bg-[#0d0d10] px-4 h-[44px] text-sm outline-none focus:border-[#0d0d10] dark:focus:border-[#d8ae73]';

  return (
    <div className="max-w-4xl mx-auto px-2.5 sm:px-6 py-3 sm:py-10" dir="rtl">
      <div className="oz-page-hero px-5 py-6 sm:px-10 sm:py-12 mb-5 sm:mb-8">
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
            <li aria-current="page" className="text-[#d8ae73]">حاسبة المقاسات</li>
          </ol>
        </nav>

        <h1 className="oz-display-tight text-[1.95rem] sm:text-[3.2rem] text-[#f5f2eb] mb-2">{copy.h1}</h1>
        <div className="space-y-2 max-w-2xl">
          {copy.intro.map((paragraph, index) => (
            <p key={index} className="text-xs sm:text-sm leading-relaxed text-[#f5f2eb]/75">{paragraph}</p>
          ))}
        </div>
      </div>

      <form className="oz-surface-stone p-6 sm:p-8 my-6" onSubmit={(e) => e.preventDefault()}>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <label className="text-xs font-bold">
            <span className="block mb-2 opacity-80">الطول (سم)</span>
            <input className={inputClass} type="number" inputMode="decimal" min="120" max="220" value={height}
              onChange={(e) => setHeight(e.target.value)} placeholder="175" />
          </label>
          <label className="text-xs font-bold">
            <span className="block mb-2 opacity-80">الوزن (كجم)</span>
            <input className={inputClass} type="number" inputMode="decimal" min="35" max="200" value={weight}
              onChange={(e) => setWeight(e.target.value)} placeholder="75" />
          </label>
          <label className="text-xs font-bold">
            <span className="block mb-2 opacity-80">طول القدم (سم)</span>
            <input className={inputClass} type="number" inputMode="decimal" min="20" max="33" step="0.1" value={foot}
              onChange={(e) => setFoot(e.target.value)} placeholder="26" />
          </label>
        </div>

        <div className="mt-6 rounded-[20px] bg-[#0d0d10] text-[#f5f2eb] p-5 sm:p-6" aria-live="polite">
          <p className="text-base sm:text-lg font-bold mb-1">
            {top ? `المقاس العلوي التقديري: ${top.size}` : 'اكتب الطول والوزن لتقدير المقاس العلوي'}
          </p>
          {top && <p className="text-xs text-[#f5f2eb]/70 mb-3">{top.note}</p>}
          <p className="text-base sm:text-lg font-bold">
            {shoe ? `مقاس الحذاء التقديري: ${shoe}` : 'اكتب طول القدم لتقدير مقاس الحذاء'}
          </p>
          <p className="text-xs mt-3 text-[#d8ae73] flex items-start gap-1.5">
            <Ruler size={14} className="mt-0.5 shrink-0" />
            <span>
              تقدير مبدئي فقط. راجع جدول المقاسات في صفحة المنتج قبل الطلب، والاستبدال متاح لو المقاس مش مظبوط.
            </span>
          </p>
        </div>
      </form>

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
          href="/guides/shoe-size-guide"
          onClick={(e) => { e.preventDefault(); onNavigate('/guides/shoe-size-guide'); }}
          className="inline-flex items-center h-[44px] px-5 rounded-full border border-black/15 dark:border-white/20 text-xs font-bold hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
        >
          إزاي تختار مقاس الكوتشي
        </a>
      </div>
    </div>
  );
};

export default SizeCalculatorPage;
