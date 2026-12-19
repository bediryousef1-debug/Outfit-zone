import React from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { Heart } from 'lucide-react';
import { Product } from '../../types';
import {
formatPrice,
getLocalizedProductName,
} from '../../utils/constants';
import { getResponsiveImageSrcSet, resolveImageUrl } from '../../utils/imageHelper';
import { useTheme } from '../../context/ThemeContext';
import { isFavorite, toggleFavorite } from '../../utils/favorites';

interface ProductCardProps {
product: Product;
onSelect: (slug: string) => void;
priority?: boolean;
headingLevel?: 2 | 3;
}

export const ProductCard: React.FC<ProductCardProps> = React.memo(({ product, onSelect, priority = false, headingLevel = 3 }) => {
const { t, language } = useLanguage();
const [favorite, setFavorite] = React.useState(() => isFavorite(product.id));

React.useEffect(() => {
  const sync = () => setFavorite(isFavorite(product.id));
  window.addEventListener('oz-favorites-changed', sync);
  return () => window.removeEventListener('oz-favorites-changed', sync);
}, [product.id]);

const { isDark } = useTheme();

const rawImage =
product.images?.find((img) => img.is_primary)?.image_url ||
product.images?.[0]?.image_url;
const primaryImage = resolveImageUrl(rawImage);

const hasDiscount =
product.compare_at_price !== null &&
product.compare_at_price !== undefined &&
product.compare_at_price > product.price;

const discountPercent = hasDiscount
? Math.round(
((product.compare_at_price! - product.price) /
product.compare_at_price!) *
100
)
: 0;

// Check total stock across variants
const totalStock =
product.variants?.reduce((sum, v) => sum + v.stock_quantity, 0) ?? 0;
const isOutOfStock = totalStock <= 0;

const localizedName = getLocalizedProductName(product, language);

const localizedCategory =
language === 'en'
? product.category?.name_en || product.category?.name
: product.category?.name;

const TitleTag: 'h2' | 'h3' = headingLevel === 2 ? 'h2' : 'h3';

return (
<a
data-oz-motion-card
 data-oz-lcp-priority={priority ? 'true' : undefined}
href={`/products/${product.slug}`}
onClick={(event) => { event.preventDefault(); onSelect(product.slug); }}
className={`group cursor-pointer oz-card-hover flex flex-col rounded-2xl overflow-hidden border ${
        isDark
          ? 'bg-[#121216] border-neutral-800/80 hover:border-neutral-600 shadow-md'
          : 'bg-white border-neutral-200 hover:border-neutral-400 hover:shadow-lg'
      }`}
>
{/* Product Image Slot */} <div className="relative aspect-[3/4] w-full overflow-hidden bg-neutral-900/10"> <img
       src={primaryImage}
       srcSet={getResponsiveImageSrcSet(rawImage)}
       sizes="(max-width: 639px) 50vw, (max-width: 1023px) 33vw, 25vw"
       alt={localizedName}
       width={600}
       height={800}
       loading={priority ? "eager" : "lazy"}
       fetchPriority={priority ? "high" : "auto"}
       decoding={priority ? "sync" : "async"}
       referrerPolicy="no-referrer"
       className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-500 ease-out"
     />

    {/* Status flags */}
    <div className="absolute top-2.5 right-2.5 flex flex-col gap-1.5 items-end">
      {isOutOfStock ? (
        <span className="text-[10px] font-bold bg-neutral-900/90 text-neutral-300 px-2 py-0.5 rounded-full backdrop-blur-sm">
          {t('product.out_of_stock', 'Out of Stock')}
        </span>
      ) : product.is_new ? (
        <span className="text-[10px] font-bold bg-black text-white dark:bg-white dark:text-black px-2.5 py-0.5 rounded-full shadow-sm uppercase tracking-wider">
          {t('product.badge_new', 'NEW')}
        </span>
      ) : null}

      {hasDiscount && !isOutOfStock && (
        <span className="text-[10px] font-bold bg-red-600 text-white px-2 py-0.5 rounded-full font-mono-numbers shadow-sm">
          {t('product.discount', 'خصم')}{' '}
          <span dir="ltr">{discountPercent}%</span>
        </span>
      )}
    </div>

    {/* Favorite Heart Button */}
    <button
      onClick={(e) => {
        e.stopPropagation();
        setFavorite(toggleFavorite(product.id));
      }}
      className={`absolute top-2.5 left-2.5 p-1.5 rounded-full backdrop-blur-md transition-colors ${
        isDark
          ? 'bg-black/40 text-neutral-300 hover:text-red-400 hover:bg-black/70'
          : 'bg-white/70 text-neutral-600 hover:text-red-500 hover:bg-white'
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
  </div>

  {/* Card Info */}
  <div className="p-3.5 sm:p-4 flex flex-col flex-1 justify-between gap-2 text-right">
    <div>
      {/* Category / Style */}
      <div className="text-[11px] text-neutral-600 dark:text-neutral-400 mb-1 flex items-center gap-1.5 font-medium">
        <span>
          {localizedCategory || t('product.streetwear', 'Streetwear')}
        </span>

      </div>

      <TitleTag
        className={`text-sm sm:text-base font-bold transition-colors line-clamp-1 ${
          isDark
            ? 'text-white group-hover:text-neutral-200'
            : 'text-neutral-900 group-hover:text-black'
        }`}
      >
        {localizedName}
      </TitleTag>
    </div>

    {/* Pricing & Stock status */}
    <div
      className={`pt-2 border-t flex items-baseline justify-between ${
        isDark ? 'border-neutral-800/80' : 'border-neutral-100'
      }`}
    >
      <div className="flex items-baseline gap-2">
        <span
          className={`text-sm sm:text-base font-extrabold font-mono-numbers ${
            isDark ? 'text-white' : 'text-black'
          }`}
        >
          {formatPrice(product.price, language)}
        </span>

        {hasDiscount && (
          <span className="text-xs text-neutral-400 line-through font-mono-numbers">
            {formatPrice(product.compare_at_price!, language)}
          </span>
        )}
      </div>

      <span className="text-[10px] text-neutral-400 font-medium">
        {isOutOfStock
          ? t('product.unavailable', 'Unavailable')
          : t('product.available_sizes', 'Available Sizes')}
      </span>
    </div>
  </div>
</a>

);
});