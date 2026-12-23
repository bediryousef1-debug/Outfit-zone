import React from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { Heart, ArrowUpRight, ArrowUpLeft } from 'lucide-react';
import { Product } from '../../types';
import {
  formatPrice,
  getLocalizedProductName,
} from '../../utils/constants';
import { getResponsiveImageSrcSet, resolveImageUrl } from '../../utils/imageHelper';
import { useTheme } from '../../context/ThemeContext';
import { useSale } from '../../context/SaleContext';
import { isFavorite, toggleFavorite } from '../../utils/favorites';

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

/**
 * Shared architectural product card matching the homepage's notched wireframe language:
 * soft stone panel with a concentric concave cutout at the top corner cradling a
 * floating circular arrow button, clean photography, unboxed metadata, and a compact
 * dark capsule price tag at the bottom.
 */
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
    const cardName =
      localizedName.split(/\s+-\s+/)[0].trim() || localizedName;

    const TitleTag: 'h2' | 'h3' = headingLevel === 2 ? 'h2' : 'h3';
    const OpenArrow = isRtl ? ArrowUpLeft : ArrowUpRight;

    // Concentric cutout corner matches floating 40px circular button (r=20px, scoop=28px)
    const cutCenterX = isRtl ? '20px' : 'calc(100% - 20px)';
    const notchMask = `radial-gradient(circle 28px at ${cutCenterX} 20px, transparent 27.5px, #000 28px), linear-gradient(#000, #000)`;

    const statusText = isOutOfStock
      ? t('product.out_of_stock', 'نفذت الكمية')
      : hasDiscount
        ? language === 'en'
          ? `${discountPercent}% off`
          : `خصم ${discountPercent}%`
        : product.is_new
          ? t('product.badge_new', 'جديد')
          : '';

    return (
      <div
        data-oz-motion-card
        data-oz-lcp-priority={priority ? 'true' : undefined}
        className="group relative flex flex-col min-w-0"
      >
        <a
          href={`/products/${product.slug}`}
          onClick={(event) => {
            event.preventDefault();
            onSelect(product.slug);
          }}
          className={`flex flex-col h-full rounded-[22px] p-2.5 pb-3.5 transition-transform duration-300 ease-out group-hover:-translate-y-1 cursor-pointer ${
            isDark ? 'bg-[#17171c] text-[#f5f2eb]' : 'bg-[#eae9e5] text-[#0d0d10]'
          }`}
          style={{
            WebkitMaskImage: notchMask,
            WebkitMaskComposite: 'source-in',
            maskImage: notchMask,
            maskComposite: 'intersect',
          }}
        >
          {/* Product Image */}
          <div
            className={`relative aspect-[3/3.8] w-full overflow-hidden rounded-[14px] ${
              isDark ? 'bg-[#202027]' : 'bg-[#dedcd7]'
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
                      height={760}
                      loading={priority && index === 0 ? 'eager' : 'lazy'}
                      fetchPriority={priority && index === 0 ? 'high' : 'auto'}
                      decoding={priority && index === 0 ? 'sync' : 'async'}
                      referrerPolicy="no-referrer"
                      draggable={false}
                      className="h-full w-full shrink-0 snap-center object-cover object-top transition-transform duration-500 ease-out group-hover:scale-[1.04]"
                    />
                  ))}
                </div>

                {/* Gallery indicator dots */}
                <div className="pointer-events-none absolute bottom-2 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full bg-black/45 px-2 py-1 backdrop-blur-sm">
                  {galleryImages.map((src, index) => (
                    <span
                      key={src + index}
                      className={`h-1 rounded-full transition-all ${
                        index === activeImage
                          ? 'w-3.5 bg-white'
                          : 'w-1 bg-white/50'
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
                height={760}
                loading={priority ? 'eager' : 'lazy'}
                fetchPriority={priority ? 'high' : 'auto'}
                decoding={priority ? 'sync' : 'async'}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover object-top transition-transform duration-500 ease-out group-hover:scale-[1.04]"
              />
            )}

            {/* Quiet favorite toggle tucked cleanly opposite the notch */}
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setFavorite(toggleFavorite(product.id));
              }}
              className={`absolute top-2.5 start-2.5 w-8 h-8 rounded-full flex items-center justify-center backdrop-blur-md transition-colors cursor-pointer ${
                isDark
                  ? 'bg-black/50 text-white hover:bg-black/75'
                  : 'bg-white/85 text-[#0d0d10] hover:bg-white'
              }`}
              aria-label={
                favorite
                  ? t('product.remove_favorite', 'إزالة من المفضلة')
                  : t('product.add_favorite', 'أضف للمفضلة')
              }
              aria-pressed={favorite}
            >
              <Heart className={`w-3.5 h-3.5 ${favorite ? 'fill-red-500 text-red-500' : ''}`} />
            </button>
          </div>

          {/* Card Content — Clean unboxed metadata + compact dark price pill */}
          <div className="mt-3 px-0.5 flex flex-col flex-1 justify-between gap-2 text-start">
            <div className="space-y-1">
              {(statusText || colorSwatches.length > 1) && (
                <div className="flex items-center justify-between gap-2 min-h-[16px]">
                  <span
                    className={`text-[10.5px] font-semibold truncate ${
                      isOutOfStock
                        ? 'text-neutral-500'
                        : hasDiscount
                          ? isDark
                            ? 'text-amber-300'
                            : 'text-[#8c6227]'
                          : isDark
                            ? 'text-neutral-400'
                            : 'text-[#5a5752]'
                    }`}
                  >
                    {statusText}
                  </span>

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
              )}

              <TitleTag
                dir="auto"
                className={`text-[13px] sm:text-sm font-bold leading-snug line-clamp-2 min-h-[2.6em] transition-colors ${
                  isDark
                    ? 'text-[#f5f2eb] group-hover:text-[#d8ae73]'
                    : 'text-[#0d0d10] group-hover:text-[#8c6227]'
                }`}
              >
                {renderMixedRuns(cardName.replace(/\s-\s/g, '\u00A0-\u00A0'))}
              </TitleTag>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <div className="min-w-0 truncate text-[10.5px] font-medium opacity-70">
                {!isOutOfStock && availableSizes.length > 0 ? (
                  <span className="font-mono tabular-nums">
                    {availableSizes.slice(0, 3).join(' · ')}
                    {availableSizes.length > 3 ? ` +${availableSizes.length - 3}` : ''}
                  </span>
                ) : hasDiscount ? (
                  <span className="tabular-nums line-through">
                    {comparePriceLabel.amount} {comparePriceLabel.currency}
                  </span>
                ) : (
                  <span>{isOutOfStock ? t('product.unavailable', 'غير متوفر') : ''}</span>
                )}
              </div>

              {/* Signature dark capsule price pill */}
              <span
                className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-extrabold tabular-nums whitespace-nowrap ${
                  isDark
                    ? 'bg-[#f5f2eb] text-[#0d0d10]'
                    : 'bg-[#0d0d10] text-white'
                }`}
              >
                {formatPrice(livePrice, language)}
              </span>
            </div>
          </div>
        </a>

        {/* Floating circular button seated concentrically inside the concave notch */}
        <button
          type="button"
          onClick={() => onSelect(product.slug)}
          aria-label={isRtl ? `عرض ${localizedName}` : `View ${localizedName}`}
          className={`absolute top-0 end-0 z-10 w-10 h-10 rounded-full flex items-center justify-center border shadow-md cursor-pointer transition-all duration-200 group-hover:scale-105 ${
            isDark
              ? 'bg-[#1f1f26] border-white/12 text-[#f5f2eb] group-hover:bg-[#f5f2eb] group-hover:text-[#0d0d10]'
              : 'bg-white border-black/10 text-[#0d0d10] group-hover:bg-[#0d0d10] group-hover:text-white'
          }`}
        >
          <OpenArrow className="w-4 h-4 stroke-[1.8]" />
        </button>
      </div>
    );
  }
);
