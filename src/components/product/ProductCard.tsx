import React from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { Heart, ArrowUpLeft, ArrowUpRight } from 'lucide-react';
import { Product } from '../../types';
import {
  formatPrice,
  getLocalizedProductName,
} from '../../utils/constants';
import { getResponsiveImageSrcSet, resolveImageUrl } from '../../utils/imageHelper';
import { useTheme } from '../../context/ThemeContext';
import { useSale } from '../../context/SaleContext';
import { isFavorite, toggleFavorite } from '../../utils/favorites';

// A name such as "تيشيرت Drop Shoulder" is an Arabic run and a Latin run in one
// string. The neutral characters between them follow the paragraph direction,
// so a truncation can land inside the Latin word and the label reads as broken.
// Each Latin run is isolated in its own element so it always stays whole.
const LATIN_RUN = /([A-Za-z0-9][A-Za-z0-9&'’._+-]*)/g;
const renderMixedRuns = (value: string) =>
  value.split(LATIN_RUN).map((part, index) =>
    index % 2 === 1 ? (
      <bdi key={index} dir="ltr">
        {part}
      </bdi>
    ) : (
      <React.Fragment key={index}>{part}</React.Fragment>
    )
  );

interface ProductCardProps {
  product: Product;
  onSelect: (slug: string) => void;
  priority?: boolean;
  headingLevel?: 2 | 3;
}

export const ProductCard: React.FC<ProductCardProps> = React.memo(
  ({ product, onSelect, priority = false, headingLevel = 3 }) => {
    const { t, language, isRtl } = useLanguage();
    const { isDark } = useTheme();
    const { priceView } = useSale();
    const [favorite, setFavorite] = React.useState(() => isFavorite(product.id));
    const [activeImage, setActiveImage] = React.useState(0);
    const galleryRef = React.useRef<HTMLDivElement | null>(null);

    React.useEffect(() => {
      const sync = () => setFavorite(isFavorite(product.id));
      window.addEventListener('oz-favorites-changed', sync);
      return () => window.removeEventListener('oz-favorites-changed', sync);
    }, [product.id]);

    const galleryImages = React.useMemo(() => {
      const seen = new Set<string>();
      return (product.images || [])
        .slice()
        .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
        .map((img) => img.image_url)
        .filter((url): url is string => {
          if (typeof url !== 'string' || !url.trim()) return false;
          if (url.trim().toLowerCase().startsWith('data:')) return false;
          if (seen.has(url)) return false;
          seen.add(url);
          return true;
        })
        .map((url) => resolveImageUrl(url));
    }, [product.images]);

    const rawImage =
      product.images?.find((img) => img.is_primary)?.image_url ||
      product.images?.[0]?.image_url;
    const primaryImage = resolveImageUrl(rawImage);

    // A running sale price is the live price; the normal price is what gets
    // struck through next to it, so the discount reads as a discount and not as
    // a new price. The math comes from the sale context unchanged.
    const view = priceView(product);
    const livePrice = view.price;
    const comparePrice = view.compareAt;

    const hasDiscount =
      comparePrice !== null &&
      comparePrice !== undefined &&
      comparePrice > livePrice;

    const comparePriceLabel = (() => {
      const formatted = formatPrice(comparePrice ?? livePrice, language);
      const at = formatted.indexOf(' ');
      return at > 0
        ? { amount: formatted.slice(0, at), currency: formatted.slice(at + 1) }
        : { amount: formatted, currency: '' };
    })();

    const discountPercent = hasDiscount
      ? Math.round(((comparePrice! - livePrice) / comparePrice!) * 100)
      : 0;

    const inStockVariants = React.useMemo(
      () => (product.variants || []).filter((v) => v.stock_quantity > 0),
      [product.variants]
    );

    const totalStock =
      product.variants?.reduce((sum, v) => sum + v.stock_quantity, 0) ?? 0;
    const isOutOfStock = totalStock <= 0;

    // Extract unique available sizes & color swatches for fast visual browsing
    const availableSizes = React.useMemo(() => {
      const seen = new Set<string>();
      const sizes: string[] = [];
      for (const v of inStockVariants) {
        const size = v.size?.trim();
        if (size && !seen.has(size)) {
          seen.add(size);
          sizes.push(size);
        }
      }
      return sizes;
    }, [inStockVariants]);

    const colorSwatches = React.useMemo(() => {
      const seen = new Set<string>();
      const swatches: { color: string; hex: string }[] = [];
      for (const v of inStockVariants) {
        const hex = v.color_hex?.trim();
        if (hex && !seen.has(hex)) {
          seen.add(hex);
          swatches.push({ color: v.color, hex });
        }
      }
      return swatches.slice(0, 4);
    }, [inStockVariants]);

    const localizedName = getLocalizedProductName(product, language);
    // The colourway already shows as swatches, so a long "name - colour" is
    // shortened to just the name. The name itself is not cut here: two lines are
    // reserved and the browser truncates at the end of the second one, which
    // keeps a mixed Arabic/Latin name from breaking inside a Latin word.
    const cardName =
      localizedName.split(/\s+-\s+/)[0].trim() || localizedName;
    const localizedCategory =
      language === 'en'
        ? product.category?.name_en || product.category?.name
        : product.category?.name;

    const TitleTag: 'h2' | 'h3' = headingLevel === 2 ? 'h2' : 'h3';
    const OpenArrow = isRtl ? ArrowUpLeft : ArrowUpRight;

    return (
      <a
        data-oz-motion-card
        data-oz-lcp-priority={priority ? 'true' : undefined}
        data-tilt-surface
        data-tilt-max="5"
        href={`/products/${product.slug}`}
        onClick={(event) => {
          event.preventDefault();
          onSelect(product.slug);
        }}
        className={`oz-tilt group cursor-pointer oz-card-hover flex flex-col rounded-2xl overflow-hidden border ${
          isDark
            ? 'bg-[#121216] border-white/10 hover:border-[var(--oz-accent-border)]'
            : 'bg-white border-black/8 hover:border-[var(--oz-accent-border)]'
        }`}
      >
        {/* Product Image Slot */}
        <div
          className={`relative aspect-[3/4] w-full overflow-hidden ${
            isDark ? 'bg-[#191920]' : 'bg-[#efede7]'
          }`}
        >
          {galleryImages.length > 1 ? (
            <>
              <div
                ref={galleryRef}
                className="oz-card-gallery flex h-full w-full snap-x snap-mandatory overflow-x-auto overflow-y-hidden"
                style={{
                  scrollbarWidth: 'none',
                  msOverflowStyle: 'none',
                  WebkitOverflowScrolling: 'touch',
                  overscrollBehaviorX: 'contain',
                }}
                onScroll={(event) => {
                  const el = event.currentTarget;
                  const index = Math.round(
                    Math.abs(el.scrollLeft) / Math.max(1, el.clientWidth)
                  );
                  setActiveImage(
                    Math.max(0, Math.min(galleryImages.length - 1, index))
                  );
                }}
                aria-label={
                  language === 'en'
                    ? `${galleryImages.length} photos, swipe to see them`
                    : `${galleryImages.length} صور، اسحب لرؤيتها`
                }
              >
                {galleryImages.map((src, index) => (
                  <img
                    key={src + index}
                    src={src}
                    alt={index === 0 ? localizedName : `${localizedName} ${index + 1}`}
                    width={600}
                    height={800}
                    loading={priority && index === 0 ? 'eager' : 'lazy'}
                    fetchPriority={priority && index === 0 ? 'high' : 'auto'}
                    decoding={priority && index === 0 ? 'sync' : 'async'}
                    referrerPolicy="no-referrer"
                    draggable={false}
                    className="h-full w-full shrink-0 snap-center object-cover object-center transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                  />
                ))}
              </div>

              {/* Gallery indicator dots */}
              <div className="pointer-events-none absolute bottom-2.5 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full bg-black/50 px-2 py-1 backdrop-blur-sm">
                {galleryImages.map((src, index) => (
                  <span
                    key={src + index}
                    className={`h-1 rounded-full transition-all ${
                      index === activeImage
                        ? 'w-4 bg-[var(--oz-accent-dark)]'
                        : 'w-1.5 bg-white/55'
                    }`}
                  />
                ))}
              </div>
            </>
          ) : (
            <img
              src={primaryImage}
              srcSet={getResponsiveImageSrcSet(rawImage)}
              sizes="(max-width: 639px) 50vw, (max-width: 1023px) 33vw, 25vw"
              alt={localizedName}
              width={600}
              height={800}
              loading={priority ? 'eager' : 'lazy'}
              fetchPriority={priority ? 'high' : 'auto'}
              decoding={priority ? 'sync' : 'async'}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-500 ease-out"
            />
          )}

          {/* Status badges */}
          <div className="absolute top-2.5 start-2.5 flex flex-col gap-1.5 items-start pointer-events-none">
            {isOutOfStock ? (
              <span className="text-[10px] font-bold bg-neutral-900/90 text-neutral-200 px-2.5 py-0.5 rounded-full backdrop-blur-sm">
                {t('product.out_of_stock', 'نفذت الكمية')}
              </span>
            ) : product.is_new ? (
              <span className="text-[10px] font-extrabold oz-accent-bg px-2.5 py-0.5 rounded-full shadow-sm uppercase tracking-wider">
                {t('product.badge_new', 'جديد')}
              </span>
            ) : null}

            {hasDiscount && !isOutOfStock && (
              // Written as words: "-13%" puts the minus on the wrong side in an
              // Arabic line, and a discount should read as a discount.
              <span className="text-[10px] font-bold bg-red-600 text-white px-2 py-0.5 rounded-full shadow-sm">
                {language === 'en' ? `${discountPercent}% off` : `خصم ${discountPercent}%`}
              </span>
            )}
          </div>

          {/* Favorite button (fixes navigation leak with preventDefault) */}
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setFavorite(toggleFavorite(product.id));
            }}
            className={`absolute top-2.5 end-2.5 w-8 h-8 rounded-full flex items-center justify-center backdrop-blur-md transition-colors cursor-pointer ${
              isDark
                ? 'bg-black/55 text-neutral-200 hover:text-red-400 hover:bg-black/80'
                : 'bg-white/85 text-stone-700 hover:text-red-500 hover:bg-white'
            }`}
            aria-label={
              favorite
                ? t('product.remove_favorite', 'إزالة من المفضلة')
                : t('product.add_favorite', 'أضف للمفضلة')
            }
            aria-pressed={favorite}
          >
            <Heart className={`w-4 h-4 ${favorite ? 'fill-red-500 text-red-500' : ''}`} />
          </button>

          {/* Subtle quick-view hint on hover (desktop fine pointers) */}
          <div className="pointer-events-none hidden sm:flex absolute bottom-3 end-3 opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-200">
            <span className="inline-flex items-center gap-1 rounded-full bg-black/75 text-white border border-white/15 backdrop-blur-md px-3 py-1 text-[10px] font-bold">
              <span>{language === 'en' ? 'View' : 'معاينة'}</span>
              <OpenArrow className="w-3 h-3" />
            </span>
          </div>
        </div>

        {/* Card Content */}
        <div className="p-3.5 pb-4 sm:p-4 flex flex-col flex-1 justify-between gap-2.5 text-start">
          <div>
            <div className="flex items-center justify-end gap-2 mb-1">
              {/* The category name is already on the tile above the shelf, and
                  on the card it only repeated words from the title. */}

              {colorSwatches.length > 1 && (
                <div className="flex items-center gap-1 shrink-0" aria-hidden="true">
                  {colorSwatches.map((sw) => (
                    <span
                      key={sw.hex}
                      title={sw.color}
                      className={`w-2.5 h-2.5 rounded-full border ${
                        isDark ? 'border-white/25' : 'border-black/20'
                      }`}
                      style={{ backgroundColor: sw.hex }}
                    />
                  ))}
                </div>
              )}
            </div>

            <TitleTag
              dir="auto"
              // A name is never cut mid-word: two lines are reserved and the
              // hyphen in "Box Fit - أسود" is glued to the word before it so a
              // line can never start with it. Each Latin run is isolated so the
              // neutral characters around it cannot drag the cut into the middle
              // of a Latin word.
              className={`text-sm sm:text-[15px] font-bold leading-snug line-clamp-2 min-h-[2.9em] transition-colors ${
                isDark
                  ? 'text-white group-hover:text-[var(--oz-accent)]'
                  : 'text-[#111114] group-hover:text-[var(--oz-accent)]'
              }`}
            >
              {renderMixedRuns(cardName.replace(/\s-\s/g, '\u00A0-\u00A0'))}
            </TitleTag>
          </div>

          {/* Available size pills */}
          {availableSizes.length > 0 && !isOutOfStock && (
            <div className="flex flex-wrap items-center gap-1">
              {availableSizes.slice(0, 4).map((size) => (
                <span
                  key={size}
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono font-semibold border ${
                    isDark
                      ? 'border-white/10 bg-white/4 text-neutral-300'
                      : 'border-black/10 bg-[#f7f6f2] text-stone-700'
                  }`}
                >
                  {size}
                </span>
              ))}
              {availableSizes.length > 4 && (
                <span
                  className={`text-[10px] font-mono font-semibold px-1 ${
                    isDark ? 'text-neutral-400' : 'text-stone-500'
                  }`}
                >
                  +{availableSizes.length - 4}
                </span>
              )}
            </div>
          )}

          {/* Pricing row */}
          <div
            className={`pt-2.5 pb-2 border-t flex items-baseline justify-between gap-2 ${
              isDark ? 'border-white/8' : 'border-black/6'
            }`}
          >
            <div className="flex items-baseline gap-2 min-w-0">
              <span
                className={`text-sm sm:text-base font-extrabold font-mono-numbers whitespace-nowrap ${
                  isDark ? 'text-white' : 'text-[#111114]'
                }`}
              >
                {formatPrice(livePrice, language)}
              </span>

              {hasDiscount && (
                // The strike goes on the number only. Across the Arabic currency
                // word a 12px line-through cuts the joined letterforms in half and
                // the word reads as broken rather than as an old price.
                <span
                  className={`text-[13px] font-mono-numbers whitespace-nowrap ${
                    isDark ? 'text-neutral-400' : 'text-stone-500'
                  }`}
                >
                  <span className="line-through">{comparePriceLabel.amount}</span>
                  <span className="ms-1">{comparePriceLabel.currency}</span>
                </span>
              )}
            </div>

            {isOutOfStock && (
              <span className="text-[10px] font-semibold text-neutral-500 shrink-0">
                {t('product.unavailable', 'غير متوفر')}
              </span>
            )}
          </div>
        </div>
      </a>
    );
  }
);
