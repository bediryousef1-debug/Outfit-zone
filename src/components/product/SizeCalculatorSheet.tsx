import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Ruler, X, Minus, Plus } from 'lucide-react';
import { ProductVariant } from '../../types';
import { useLanguage } from '../../context/LanguageContext';
import { useTheme } from '../../context/ThemeContext';
import {
  estimateBottomSize,
  estimateShoeSize,
  estimateTopSize,
  ladderIndex,
  normaliseSize,
  stepUpRung,
} from '../../utils/sizeEstimate';

interface SizeCalculatorSheetProps {
  variants: ProductVariant[];
  /** True only for the shoes category. Foot length is a shoe question, nothing else. */
  isShoe: boolean;
  /** True for the trousers categories: numeric waist sizes get one rung up. */
  isTrousers?: boolean;
  onSelectSize: (size: string) => void;
}

interface Resolved {
  size: string;
  /** The size shown is not the estimate itself, only the closest one sold. */
  adjusted: boolean;
  /** Above the top of the product's ladder. */
  atTop: boolean;
  /** Below the bottom of the product's ladder. */
  atBottom: boolean;
  outOfStock: boolean;
  inStockSize: string | null;
}

/**
 * The product page's size calculator.
 *
 * It asks the same question the size guide page asks and calls the same
 * functions (src/utils/sizeEstimate.ts), so the two can never disagree. Height
 * and weight everywhere except shoes, where foot length is the right question.
 */
export const SizeCalculatorSheet: React.FC<SizeCalculatorSheetProps> = ({
  variants,
  isShoe,
  isTrousers = false,
  onSelectSize,
}) => {
  const { t, language } = useLanguage();
  const { isDark } = useTheme();
  const isAr = language === 'ar';
  const [open, setOpen] = useState(false);
  const [height, setHeight] = useState('');
  const [weight, setWeight] = useState('');
  const [foot, setFoot] = useState('');
  const firstFieldRef = useRef<HTMLInputElement | null>(null);

  const sizes = useMemo(() => {
    const seen = new Set<string>();
    variants.forEach((v) => {
      const s = (v.size || '').trim();
      if (s) seen.add(s);
    });
    return Array.from(seen);
  }, [variants]);

  const stockBySize = useMemo(() => {
    const map: Record<string, number> = {};
    variants.forEach((v) => {
      const key = (v.size || '').trim();
      if (!key) return;
      map[key] = (map[key] || 0) + (Number(v.stock_quantity) || 0);
    });
    return map;
  }, [variants]);

  /** Sizes that carry a number (waist inches, EU shoe sizes). */
  const numericSizes = useMemo(
    () => sizes.filter((s) => /^\d{2,3}$/.test(s)).sort((a, b) => Number(a) - Number(b)),
    [sizes]
  );
  const letterSizes = useMemo(
    () => sizes.filter((s) => ladderIndex(s) >= 0).sort((a, b) => ladderIndex(a) - ladderIndex(b)),
    [sizes]
  );

  const hasSomethingToSay = isShoe ? numericSizes.length > 0 : sizes.length > 0;

  const resolve = (estimate: string | null): Resolved | null => {
    if (!estimate) return null;
    const pool = isShoe ? numericSizes : letterSizes.length > 0 ? letterSizes : numericSizes;
    if (pool.length === 0) return null;

    const target = normaliseSize(estimate);
    const exact = pool.find((s) => normaliseSize(s) === target);

    let chosen = exact || pool[0];
    let adjusted = false;
    let atTop = false;
    let atBottom = false;

    if (!exact) {
      adjusted = true;
      if (letterSizes.length > 0 && ladderIndex(estimate) >= 0) {
        const idx = ladderIndex(estimate);
        const top = ladderIndex(pool[pool.length - 1]);
        const bottom = ladderIndex(pool[0]);
        if (idx > top) {
          chosen = pool[pool.length - 1];
          atTop = true;
          adjusted = false;
        } else if (idx < bottom) {
          chosen = pool[0];
          atBottom = true;
          adjusted = false;
        } else {
          chosen = pool.reduce((best, s) =>
            Math.abs(ladderIndex(s) - idx) < Math.abs(ladderIndex(best) - idx) ? s : best
          , pool[0]);
        }
      } else {
        // A numeric ladder (waist inches): place the estimate by its position on
        // the standard letter ladder rather than inventing a measurement.
        const idx = Math.max(0, Math.min(6, ladderIndex(estimate)));
        const pos = Math.round((idx / 6) * (pool.length - 1));
        chosen = pool[pos];
      }
    }

    const stock = stockBySize[chosen] ?? 0;
    let inStockSize: string | null = null;
    if (stock <= 0) {
      const chosenIdx = pool.indexOf(chosen);
      const candidates = pool
        .filter((s) => (stockBySize[s] ?? 0) > 0)
        .sort((a, b) => Math.abs(pool.indexOf(a) - chosenIdx) - Math.abs(pool.indexOf(b) - chosenIdx));
      inStockSize = candidates[0] || null;
    }

    return { size: chosen, adjusted, atTop, atBottom, outOfStock: stock <= 0, inStockSize };
  };

  const result = useMemo<Resolved | null>(() => {
    if (isShoe) {
      const f = Number(foot);
      if (!f || f <= 0) return null;
      return resolve(estimateShoeSize(f));
    }
    const w = Number(weight);
    const h = Number(height);
    if (!w || w <= 0) return null;
    // The guide page needs both numbers; with only one we say nothing rather
    // than guess a height.
    if (!h || h <= 0) return null;

    if (isTrousers) {
      const base = estimateBottomSize(h, w, isAr)?.size || null;
      const plain = resolve(base);
      // Only a numeric waist ladder gets the deliberate step up: a 32 runs
      // tight, an L does not, and that is his rule in his words.
      if (!plain || numericSizes.length === 0) return plain;
      const up = stepUpRung(plain.size, numericSizes);
      if (!up) return plain;
      const stock = stockBySize[up] ?? 0;
      let inStock: string | null = null;
      if (stock <= 0) {
        const idx = numericSizes.indexOf(up);
        const candidates = numericSizes
          .slice(idx + 1)
          .filter((x) => (stockBySize[x] ?? 0) > 0);
        inStock = candidates[0] || null;
      }
      return { size: up, adjusted: false, atTop: false, atBottom: false, outOfStock: stock <= 0, inStockSize: inStock };
    }

    return resolve(estimateTopSize(h, w, isAr)?.size || null);
  }, [isShoe, isTrousers, foot, height, weight, isAr, numericSizes, letterSizes, stockBySize]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const timer = window.setTimeout(() => firstFieldRef.current?.focus(), 60);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
      window.clearTimeout(timer);
    };
  }, [open]);

  if (!hasSomethingToSay) return null;

  const surface = isDark
    ? 'bg-[#101014] text-neutral-100 border-white/10'
    : 'bg-white text-[#0d0d10] border-black/10';
  const field = isDark ? 'bg-[#17171c] border-white/15 text-white' : 'bg-[#f7f6f3] border-black/10 text-[#0d0d10]';
  const muted = isDark ? 'text-neutral-400' : 'text-neutral-500';

  const step = (value: string, setValue: (v: string) => void, delta: number, min: number, max: number) => {
    const next = Math.min(max, Math.max(min, (Number(value) || min) + delta));
    setValue(String(next));
  };

  const pickable = Boolean(result && (!result.outOfStock || result.inStockSize));

  const apply = () => {
    if (!result) return;
    const target = result.outOfStock && result.inStockSize ? result.inStockSize : result.size;
    if (!target) return;
    onSelectSize(target);
    setOpen(false);
  };

  const stepper = (
    label: string,
    unit: string,
    value: string,
    setValue: (v: string) => void,
    min: number,
    max: number,
    inputRef?: React.RefObject<HTMLInputElement | null>
  ) => (
    <label className="block">
      <span className={`block text-xs font-bold mb-1.5 ${muted}`}>{label}</span>
      <div className={`flex items-center gap-2 rounded-2xl border px-2 h-14 ${field}`}>
        <button
          type="button"
          aria-label={`${label} -`}
          onClick={() => step(value, setValue, -1, min, max)}
          className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${isDark ? 'bg-white/5' : 'bg-white shadow-xs'}`}
        >
          <Minus className="w-4 h-4" />
        </button>
        <div className="flex-1 flex items-baseline justify-center gap-1">
          <input
            ref={inputRef}
            type="number"
            inputMode="numeric"
            value={value}
            min={min}
            max={max}
            onChange={(e) => setValue(e.target.value)}
            className="w-16 bg-transparent text-center text-xl font-black outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
            placeholder="—"
          />
          <span className={`text-[11px] font-semibold ${muted}`}>{unit}</span>
        </div>
        <button
          type="button"
          aria-label={`${label} +`}
          onClick={() => step(value, setValue, 1, min, max)}
          className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${isDark ? 'bg-white/5' : 'bg-white shadow-xs'}`}
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>
    </label>
  );

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`inline-flex items-center gap-2 text-xs font-bold px-3.5 py-2 rounded-full border transition-colors cursor-pointer ${
          isDark
            ? 'border-white/15 text-neutral-200 hover:border-white/40'
            : 'border-black/10 text-neutral-700 hover:border-black/30 bg-white'
        }`}
      >
        <Ruler className="w-4 h-4" />
        {t('product.size_calc', 'حاسبة المقاسات')}
      </button>

      {open && createPortal(
        <div
          className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center"
          role="dialog"
          aria-modal="true"
          aria-label={t('product.size_calc', 'حاسبة المقاسات')}
        >
          <button
            type="button"
            aria-label={t('common.close', 'إغلاق')}
            onClick={() => setOpen(false)}
            className="absolute inset-0 bg-black/55 backdrop-blur-[2px] cursor-default"
          />
          <div
            className={`relative w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl border ${surface} p-5 pb-6 max-h-[88vh] overflow-y-auto`}
          >
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h2 className="text-base font-black flex items-center gap-2">
                  <Ruler className="w-4 h-4" />
                  {t('product.size_calc', 'حاسبة المقاسات')}
                </h2>
                <p className={`text-[11px] mt-1 ${muted}`}>
                  {isShoe
                    ? t('product.size_calc_hint_shoes', 'اكتب طول قدمك بالسنتيمتر ونقولك مقاس الحذاء.')
                    : t('product.size_calc_hint', 'اكتب طولك ووزنك ونقولك المقاس المناسب للموديل ده.')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label={t('common.close', 'إغلاق')}
                className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${isDark ? 'bg-white/5' : 'bg-black/5'}`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isShoe ? (
              <div className="space-y-3">
                {stepper(t('product.size_calc_foot', 'طول القدم'), t('product.unit_cm', 'سم'), foot, setFoot, 20, 32, firstFieldRef)}
              </div>
            ) : (
              <div className="space-y-3">
                {stepper(t('product.size_calc_height', 'الطول'), t('product.unit_cm', 'سم'), height, setHeight, 140, 210, firstFieldRef)}
                {stepper(t('product.size_calc_weight', 'الوزن'), t('product.unit_kg', 'كجم'), weight, setWeight, 35, 180)}
              </div>
            )}

            {result && (
              <div className={`mt-4 rounded-2xl border p-4 ${field}`}>
                <p className={`text-[11px] font-bold mb-1 ${muted}`}>
                  {result.atTop
                    ? t('product.size_calc_largest', 'أكبر مقاس متاح')
                    : result.atBottom
                      ? t('product.size_calc_smallest', 'أصغر مقاس متاح')
                      : result.adjusted
                        ? t('product.size_calc_nearest', 'أقرب مقاس متاح')
                        : t('product.size_calc_your', 'مقاسك المقترح')}
                </p>
                <p className="text-3xl font-black leading-none">{result.size}</p>

                {result.outOfStock && (
                  <p className="text-xs font-semibold text-amber-500 mt-2">
                    {result.inStockSize
                      ? t('product.size_calc_oos_alt', 'المقاس ده مش متوفر دلوقتي. أقرب مقاس متوفر: ') + result.inStockSize
                      : t('product.size_calc_oos', 'المقاس ده مش متوفر دلوقتي.')}
                  </p>
                )}

                {isTrousers && numericSizes.length > 0 && !result.atTop && !result.atBottom && (
                  <p className={`text-[11px] mt-2 font-semibold ${muted}`}>
                    {t('product.size_calc_trousers_note', 'المقاس ده مقاس واحد أكبر عشان البنطلون ميجيش ضيّق.')}
                  </p>
                )}

                <p className={`text-[10px] mt-2 ${muted}`}>
                  {t('product.size_calc_source_default', 'تقدير من جدول مقاسات المتجر.')}
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={apply}
              disabled={!pickable}
              className={`w-full mt-4 py-3.5 rounded-2xl font-black text-sm transition-colors ${
                pickable
                  ? isDark
                    ? 'bg-[#f5f2eb] text-[#0d0d10]'
                    : 'bg-[#0d0d10] text-white'
                  : isDark
                    ? 'bg-white/5 text-neutral-500'
                    : 'bg-black/5 text-neutral-400'
              }`}
            >
              {result?.outOfStock && result?.inStockSize
                ? t('product.size_calc_pick_alt', 'اختر أقرب مقاس متوفر')
                : t('product.size_calc_pick', 'اختر المقاس ده')}
            </button>
          </div>
        </div>,
        document.body
      )}
    </>
  );
};

export default SizeCalculatorSheet;
