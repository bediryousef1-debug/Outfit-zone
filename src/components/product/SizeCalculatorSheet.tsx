import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Ruler, X } from 'lucide-react';
import { ProductVariant } from '../../types';
import { useLanguage } from '../../context/LanguageContext';
import { useTheme } from '../../context/ThemeContext';
import { SizeAdvisor, SizeAdvisorProduct } from './SizeAdvisor';

interface SizeCalculatorSheetProps {
  variants: ProductVariant[];
  /** True only for the shoes category. Foot length is a shoe question, nothing else. */
  isShoe: boolean;
  /** True for the trousers categories: numeric waist sizes get one rung up. */
  isTrousers?: boolean;
  /** The colour already picked on the page, so stock is that colour's stock. */
  color?: string;
  product?: SizeAdvisorProduct;
  onSelectSize: (size: string) => void;
  /** Sets the size on the page and adds it to the bag in one step. */
  onAddToBag?: (size: string) => void;
}

/**
 * The product page's size advisor.
 *
 * The panel itself lives in SizeAdvisor; this file is the button and the sheet
 * that holds it. The numbers come from src/utils/sizeEstimate.ts through
 * src/utils/sizeAdvisor.ts, the same engine the size guide page runs, so a
 * customer reading the guide and then opening a product page is never told two
 * different sizes for the same height and weight.
 */
export const SizeCalculatorSheet: React.FC<SizeCalculatorSheetProps> = ({
  variants,
  isShoe,
  isTrousers = false,
  color,
  product,
  onSelectSize,
  onAddToBag,
}) => {
  const { t } = useLanguage();
  const { isDark } = useTheme();
  const [open, setOpen] = useState(false);

  const hasSizes = variants.some((v) => (v.size || '').trim());

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open]);

  if (!hasSizes) return null;

  const surface = isDark
    ? 'bg-[#101014] text-neutral-100 border-white/10'
    : 'bg-white text-[#0d0d10] border-black/10';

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
            className={`relative w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl border ${surface} p-5 pb-6 max-h-[90vh] overflow-y-auto`}
          >
            <SizeAdvisor
              variant="sheet"
              kinds={[isShoe ? 'shoe' : isTrousers ? 'bottom' : 'top']}
              variants={variants}
              color={color}
              product={product}
              onSelectSize={onSelectSize}
              onAddToBag={onAddToBag}
              onClose={() => setOpen(false)}
            />
          </div>
        </div>,
        document.body
      )}
    </>
  );
};

export default SizeCalculatorSheet;
