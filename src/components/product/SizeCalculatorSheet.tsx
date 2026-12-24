import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Ruler, X, Minus, Plus } from 'lucide-react';
import { ProductVariant } from '../../types';
import { useLanguage } from '../../context/LanguageContext';
import { useTheme } from '../../context/ThemeContext';
import {
  isLetterSize,
  isNumericSize,
  parseChartFromCopy,
  recommendSize,
  shoeSizeFromFoot,
  Recommendation,
} from '../../data/sizeCharts';

interface SizeCalculatorSheetProps {
  variants: ProductVariant[];
  /** Copy the product carries; a weight table in here beats the default chart. */
  copyText?: Array<string | null | undefined>;
  onSelectSize: (size: string) => void;
}

/**
 * The size calculator that sits beside the size row.
 *
 * Height and weight for garments, foot length for shoes. It never offers a size
 * the product does not sell, and it says when a number is an estimate.
 */
export const SizeCalculatorSheet: React.FC<SizeCalculatorSheetProps> = ({
  variants,
  copyText = [],
  onSelectSize,
}) => {
  const { t, language } = useLanguage();
  const { isDark } = useTheme();
  const [open, setOpen] = useState(false);
  const [height, setHeight] = useState('');
  const [weight, setWeight] = useState('');
  const [foot, setFoot] = useState('');
  const firstFieldRef = useRef<HTMLInputElement | null>(null);

  const sizes = useMemo(() => {
    const seen = new Set<string>();
    variants.forEach((v) => {
      if (v.size && v.size.trim()) seen.add(v.size.trim());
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

  const letterSizes = sizes.filter(isLetterSize);
  const numericSizes = sizes.filter(isNumericSize);
  const mode: 'letters' | 'shoes' | 'none' =
    letterSizes.length > 0 ? 'letters' : numericSizes.length > 0 ? 'shoes' : 'none';

  const ownBands = useMemo(() => parseChartFromCopy(...copyText), [copyText]);

  const result: Recommendation | null = useMemo(() => {
    if (mode !== 'letters') return null;
    const w = Number(weight);
    if (!w || w <= 0) return null;
    return recommendSize({
      heightCm: Number(height) || undefined,
      weightKg: w,
      sizes: letterSizes,
      stockBySize,
      ownBands,
    });
  }, [mode, weight, height, letterSizes, stockBySize, ownBands]);

  const shoeSize = useMemo(() => {
    if (mode !== 'shoes') return null;
    const f = Number(foot);
    if (!f || f <= 0) return null;
    const guess = shoeSizeFromFoot(f);
    if (!guess) return null;
    const available = numericSizes.map((s) => Number(s)).sort((a, b) => a - b);
    if (available.length === 0) return null;
    const exact = numericSizes.find((s) => Number(s) === Number(guess));
    if (exact) return { size: exact, adjusted: false, outOfStock: (stockBySize[exact] || 0) <= 0 };
    const nearest = available.reduce((best, n) =>
      Math.abs(n - Number(guess)) < Math.abs(best - Number(guess)) ? n : best
    , available[0]);
    return { size: String(nearest), adjusted: true, outOfStock: (stockBySize[String(nearest)] || 0) <= 0 };
  }, [mode, foot, numericSizes, stockBySize]);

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

  if (mode === 'none') return null;

  const surface = isDark
    ? 'bg-[#101014] text-neutral-100 border-white/10'
    : 'bg-white text-[#0d0d10] border-black/10';
  const field = isDark
    ? 'bg-[#17171c] border-white/15 text-white'
    : 'bg-[#f7f6f3] border-black/10 text-[#0d0d10]';
  const muted = isDark ? 'text-neutral-400' : 'text-neutral-500';

  const step = (value: string, setValue: (v: string) => void, delta: number, min: number, max: number) => {
    const next = Math.min(max, Math.max(min, (Number(value) || min) + delta));
    setValue(String(next));
  };

  const chosenSize = mode === 'letters' ? result?.size || null : shoeSize?.size || null;
  const chosenOut = mode === 'letters' ? Boolean(result?.outOfStock) : Boolean(shoeSize?.outOfStock);
  const pickable = chosenSize && (!chosenOut || Boolean(result?.inStockSize));

  const apply = () => {
    if (!pickable) return;
    const target = chosenOut && result?.inStockSize ? result.inStockSize : chosenSize;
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
            className="w-16 bg-transparent text-center text-xl font-black outline-none"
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
                  {mode === 'letters'
                    ? t('product.size_calc_hint', 'اكتب طولك ووزنك ونقولك المقاس المناسب للموديل ده.')
                    : t('product.size_calc_hint_shoes', 'اكتب طول قدمك بالسنتيمتر ونقولك مقاس الحذاء.')}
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

            {mode === 'letters' ? (
              <div className="space-y-3">
                {stepper(
                  t('product.size_calc_height', 'الطول'),
                  t('product.unit_cm', 'سم'),
                  height,
                  setHeight,
                  140,
                  210,
                  firstFieldRef
                )}
                {stepper(t('product.size_calc_weight', 'الوزن'), t('product.unit_kg', 'كجم'), weight, setWeight, 35, 180)}
              </div>
            ) : (
              <div className="space-y-3">
                {stepper(t('product.size_calc_foot', 'طول القدم'), t('product.unit_cm', 'سم'), foot, setFoot, 20, 32, firstFieldRef)}
              </div>
            )}

            {mode === 'letters' && result && (
              <div className={`mt-4 rounded-2xl border p-4 ${field}`}>
                {result.kind === 'outside' || !result.size ? (
                  <p className="text-sm font-bold">
                    {t('product.size_calc_outside', 'مقاسات الموديل ده مش داخلة في جدول المقاسات المتاح، كلمنا على واتساب ونظبطه معاك.')}
                  </p>
                ) : (
                  <>
                    <p className={`text-[11px] font-bold mb-1 ${muted}`}>
                      {result.kind === 'largest'
                        ? t('product.size_calc_largest', 'أكبر مقاس متاح')
                        : result.kind === 'smallest'
                          ? t('product.size_calc_smallest', 'أصغر مقاس متاح')
                          : result.kind === 'nearest' || result.adjusted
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

                    {result.heightCaution && (
                      <p className={`text-[11px] mt-2 ${muted}`}>
                        {result.heightUpgrade
                          ? t('product.size_calc_tall', 'طولك طويل على الوزن ده، جرّب مقاس أكبر: ') + result.heightUpgrade
                          : t('product.size_calc_tall_plain', 'طولك طويل على الوزن ده، خد المقاس الأكبر لو متاح.')}
                      </p>
                    )}

                    <p className={`text-[10px] mt-2 ${muted}`}>
                      {result.exactChart
                        ? t('product.size_calc_source_own', 'حسب جدول المورد للموديل ده.')
                        : t('product.size_calc_source_default', 'تقدير من جدول مقاسات المورد.')}
                    </p>
                  </>
                )}
              </div>
            )}

            {mode === 'shoes' && shoeSize && (
              <div className={`mt-4 rounded-2xl border p-4 ${field}`}>
                <p className={`text-[11px] font-bold mb-1 ${muted}`}>
                  {shoeSize.adjusted
                    ? t('product.size_calc_nearest', 'أقرب مقاس متاح')
                    : t('product.size_calc_your', 'مقاسك المقترح')}
                </p>
                <p className="text-3xl font-black leading-none">{shoeSize.size}</p>
                {shoeSize.outOfStock && (
                  <p className="text-xs font-semibold text-amber-500 mt-2">
                    {t('product.size_calc_oos', 'المقاس ده مش متوفر دلوقتي.')}
                  </p>
                )}
                <p className={`text-[10px] mt-2 ${muted}`}>
                  {t('product.size_calc_source_shoes', 'من طول القدم إلى مقاس EU.')}
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={apply}
              disabled={!pickable}
              className={`w-full mt-4 h-13 py-3.5 rounded-2xl font-black text-sm transition-colors ${
                pickable
                  ? isDark
                    ? 'bg-[#f5f2eb] text-[#0d0d10]'
                    : 'bg-[#0d0d10] text-white'
                  : isDark
                    ? 'bg-white/5 text-neutral-500'
                    : 'bg-black/5 text-neutral-400'
              }`}
            >
              {chosenOut && result?.inStockSize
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
