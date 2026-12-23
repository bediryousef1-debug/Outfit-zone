import React from 'react';
import { Product } from '../../types';
import { resolveImageUrl } from '../../utils/imageHelper';
import { getLocalizedProductName } from '../../utils/constants';

/**
 * A piece card for the home band.
 *
 * The rule it is built to: every block is its own silhouette with a bite cut
 * out of its own outline, and the neighbouring piece sits inside that bite, so
 * the blocks read as separate pieces that complete each other. Nothing here is
 * a complete rectangle with things placed on top of it.
 *
 * So the panel carries two cuts of its own - one on the top edge where the
 * circular button seats, one on the bottom edge where the price pill seats -
 * and the cuts are not the same on every card. The button and the pill are
 * siblings of the masked panel, never children of it: a mask masks its own
 * children, so nesting them inside would erase them.
 */

interface HomePieceCardProps {
  product: Product;
  index: number;
  language: string;
  onSelect: (slug: string) => void;
}

const nameOf = (p: Product, language: string) =>
  getLocalizedProductName(p, language === 'en' ? 'en' : 'ar');

const imageOf = (p: Product) => {
  const first = p.images?.[0];
  const url = first && (first as { image_url?: string }).image_url;
  return resolveImageUrl(url || '');
};

const money = (value: number, language: string) =>
  `${new Intl.NumberFormat(language === 'en' ? 'en-EG' : 'ar-EG', {
    maximumFractionDigits: 0,
  }).format(value)} ${language === 'en' ? 'EGP' : 'ج.م'}`;

/* Each card gets its own cut: the radius, how far the cut sits from the corner,
   and which edge carries the second cut. Not one repeated shape. */
const CUTS = [
  { top: 30, topInset: 44, bottom: 0, bottomInset: 0 },
  { top: 24, topInset: 36, bottom: 26, bottomInset: 34 },
  { top: 28, topInset: 40, bottom: 0, bottomInset: 0 },
  { top: 26, topInset: 38, bottom: 30, bottomInset: 30 },
];

export const HomePieceCard: React.FC<HomePieceCardProps> = ({
  product,
  index,
  language,
  onSelect,
}) => {
  const cut = CUTS[index % CUTS.length];
  const radius = cut.top / 2;

  const masks = [
    `radial-gradient(circle ${cut.top}px at calc(100% - ${cut.topInset}px) 0, transparent 98%, #000 100%)`,
  ];
  if (cut.bottom > 0) {
    masks.push(
      `radial-gradient(circle ${cut.bottom}px at ${cut.bottomInset}px 100%, transparent 98%, #000 100%)`
    );
  }
  /* a solid base layer, so the intersect composite has something to keep:
     with a single layer source-in erases the panel entirely */
  masks.push('linear-gradient(#000, #000)');

  return (
    <button
      type="button"
      onClick={() => onSelect(product.slug)}
      dir="ltr"
      className="group relative block h-full w-full cursor-pointer text-left"
      aria-label={nameOf(product, language)}
    >
      {/* the silhouette, with its own bites */}
      <div
        className="oz-piece-panel relative h-full w-full overflow-hidden bg-[#f9f6ef] shadow-[0_1px_0_rgba(0,0,0,0.05),0_10px_30px_rgba(20,20,15,0.06)]"
        style={{
          WebkitMaskImage: masks.join(', '),
          WebkitMaskComposite: 'source-in',
          maskImage: masks.join(', '),
          maskComposite: 'intersect',
        }}
      >
        <div className="absolute inset-0 flex flex-col p-[9%]">
          <div className="min-h-0 flex-1 overflow-hidden rounded-[10px]">
            <img
              src={imageOf(product)}
              alt=""
              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
              loading="lazy"
              decoding="async"
            />
          </div>
          <div className="pt-[7%]" />
        </div>
      </div>

      {/* the button, seated in the top cut */}
      <span
        aria-hidden="true"
        className="absolute z-10 flex items-center justify-center rounded-full bg-white text-[#14140f] shadow-[0_1px_2px_rgba(0,0,0,0.12)]"
        style={{
          width: radius * 2,
          height: radius * 2,
          top: -radius,
          right: cut.topInset - radius,
        }}
      >
        <svg viewBox="0 0 24 24" width={radius} height={radius} fill="none" stroke="currentColor" strokeWidth="2.2">
          <path d="M7 17 17 7M9 7h8v8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>

      {/* the name, and the price pill seated in the bottom cut when the card has one */}
      <span
        dir={language === 'en' ? 'ltr' : 'rtl'}
        className="absolute bottom-[4%] right-[7%] left-[7%] z-10 flex items-center justify-between gap-2"
      >
        <span className="truncate text-[12px] font-bold text-[#14140f] sm:text-[13px]">
          {nameOf(product, language)}
        </span>
        <span
          className="shrink-0 rounded-full bg-[#14140f] px-2.5 py-1 text-[11px] font-bold text-[#f4f1ea]"
          dir={language === 'en' ? 'ltr' : 'rtl'}
        >
          {money(product.price, language)}
        </span>
      </span>
    </button>
  );
};
