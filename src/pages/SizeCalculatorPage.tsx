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
    'w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent px-3 py-2 text-sm';

  return (
    <div className="max-w-3xl mx-auto px-4 py-6 sm:py-10" dir="rtl">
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
          <li aria-current="page">حاسبة المقاسات</li>
        </ol>
      </nav>

      <h1 className="text-2xl sm:text-3xl font-bold mb-3">{copy.h1}</h1>
      {copy.intro.map((paragraph, index) => (
        <p key={index} className="text-sm sm:text-base leading-relaxed mb-3 opacity-90">{paragraph}</p>
      ))}

      <form className="rounded-xl border border-neutral-200 dark:border-neutral-800 p-4 my-6" onSubmit={(e) => e.preventDefault()}>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="text-sm">
            <span className="block mb-1 opacity-80">الطول (سم)</span>
            <input className={inputClass} type="number" inputMode="decimal" min="120" max="220" value={height}
              onChange={(e) => setHeight(e.target.value)} placeholder="175" />
          </label>
          <label className="text-sm">
            <span className="block mb-1 opacity-80">الوزن (كجم)</span>
            <input className={inputClass} type="number" inputMode="decimal" min="35" max="200" value={weight}
              onChange={(e) => setWeight(e.target.value)} placeholder="75" />
          </label>
          <label className="text-sm">
            <span className="block mb-1 opacity-80">طول القدم (سم)</span>
            <input className={inputClass} type="number" inputMode="decimal" min="20" max="33" step="0.1" value={foot}
              onChange={(e) => setFoot(e.target.value)} placeholder="26" />
          </label>
        </div>

        <div className="mt-4 rounded-lg bg-neutral-100 dark:bg-neutral-900 p-4" aria-live="polite">
          <p className="text-base sm:text-lg font-semibold mb-1">
            {top ? `المقاس العلوي التقديري: ${top.size}` : 'اكتب الطول والوزن لتقدير المقاس العلوي'}
          </p>
          {top && <p className="text-sm opacity-80 mb-2">{top.note}</p>}
          <p className="text-base sm:text-lg font-semibold">
            {shoe ? `مقاس الحذاء التقديري: ${shoe}` : 'اكتب طول القدم لتقدير مقاس الحذاء'}
          </p>
          <p className="text-xs mt-3 opacity-70 flex items-start gap-1">
            <Ruler size={14} className="mt-0.5 shrink-0" />
            <span>
              تقدير مبدئي فقط. راجع جدول المقاسات في صفحة المنتج قبل الطلب، والاستبدال متاح لو المقاس مش مظبوط.
            </span>
          </p>
        </div>
      </form>

      {copy.sections.map((section) => (
        <section key={section.h2} className="mt-6">
          <h2 className="text-lg sm:text-xl font-semibold mb-2">{section.h2}</h2>
          {section.paragraphs.map((paragraph, index) => (
            <p key={index} className="text-sm sm:text-base leading-relaxed mb-3 opacity-90">{paragraph}</p>
          ))}
        </section>
      ))}

      <section className="mt-8">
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

      <p className="mt-8 text-sm">
        <a href="/guides/shoe-size-guide" onClick={(e) => { e.preventDefault(); onNavigate('/guides/shoe-size-guide'); }} className="underline">
          إزاي تختار مقاس الكوتشي
        </a>
        {' · '}
        <a href="/products" onClick={(e) => { e.preventDefault(); onNavigate('/products'); }} className="underline">
          تصفح كل المنتجات
        </a>
      </p>
    </div>
  );
};

export default SizeCalculatorPage;
