import React, { useRef, useState } from 'react';
import {
  Heart,
  ArrowUpRight,
  ArrowUpLeft,
  ChevronLeft,
  ChevronRight,
  Shirt,
  Users,
} from 'lucide-react';
import { Product } from '../../types';
import { useLanguage } from '../../context/LanguageContext';
import { useSale } from '../../context/SaleContext';
import { formatPrice, getLocalizedProductName } from '../../utils/constants';
import { getResponsiveImageSrcSet, resolveImageUrl } from '../../utils/imageHelper';
import { isFavorite, toggleFavorite } from '../../utils/favorites';

const getPrimaryRaw = (product: Product) =>
  product.images?.find((img) => img.is_primary)?.image_url ||
  product.images?.[0]?.image_url ||
  '';

const getShortName = (product: Product, language: 'ar' | 'en') => {
  const full = getLocalizedProductName(product, language);
  return full.split(/\s+-\s+/)[0].trim() || full;
};

const useFavoriteSync = (productId: string) => {
  const [favorite, setFavorite] = useState(() => isFavorite(productId));

  React.useEffect(() => {
    setFavorite(isFavorite(productId));
    const sync = () => setFavorite(isFavorite(productId));
    window.addEventListener('oz-favorites-changed', sync);
    return () => window.removeEventListener('oz-favorites-changed', sync);
  }, [productId]);

  const onToggle = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setFavorite(toggleFavorite(productId));
  };

  return { favorite, onToggle };
};

const useCardPrice = (product: Product) => {
  const { priceView } = useSale();
  const view = priceView(product);
  const livePrice = view.price;
  const comparePrice = view.compareAt;
  const hasDiscount =
    comparePrice !== null && comparePrice !== undefined && comparePrice > livePrice;
  const discountPercent = hasDiscount
    ? Math.round(((comparePrice! - livePrice) / comparePrice!) * 100)
    : 0;
  return { livePrice, comparePrice, hasDiscount, discountPercent };
};

const getCardTag = (
  product: Product,
  hasDiscount: boolean,
  discountPercent: number,
  isAr: boolean,
  categoryLabel?: string
) => {
  const totalStock =
    product.variants?.reduce((sum, v) => sum + v.stock_quantity, 0) ?? 0;
  if (totalStock <= 0) return isAr ? 'نفذت الكمية' : 'Sold out';
  if (hasDiscount) return isAr ? `خصم ${discountPercent}%` : `${discountPercent}% off`;
  if (product.is_new) return isAr ? 'جديد' : 'New';
  return categoryLabel || '';
};

const BentoMedia: React.FC<{
  rawUrl: string;
  alt: string;
  priority?: boolean;
  sizes?: string;
}> = ({ rawUrl, alt, priority = false, sizes = '(max-width: 1023px) 50vw, 25vw' }) => {
  const [failed, setFailed] = useState(false);
  const src = resolveImageUrl(rawUrl);

  if (!rawUrl || failed) {
    return (
      <div className="oz-pb-card-fallback" aria-hidden="true">
        <Shirt className="w-8 h-8 opacity-60" />
      </div>
    );
  }

  return (
    <img
      src={src}
      srcSet={getResponsiveImageSrcSet(rawUrl)}
      sizes={sizes}
      alt={alt}
      loading={priority ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : 'auto'}
      decoding={priority ? 'sync' : 'async'}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="oz-pb-dark-card-media"
    />
  );
};

interface BentoCardProps {
  product: Product;
  onSelect: (slug: string) => void;
  priority?: boolean;
  categoryLabel?: string;
  className?: string;
  variant?: 'hero' | 'portrait' | 'notched';
}

export const BentoDarkCard: React.FC<BentoCardProps> = ({
  product,
  onSelect,
  priority = false,
  categoryLabel,
  className = '',
  variant = 'portrait',
}) => {
  const { language, isRtl } = useLanguage();
  const isAr = language === 'ar';
  const { favorite, onToggle } = useFavoriteSync(product.id);
  const { livePrice, hasDiscount, discountPercent } = useCardPrice(product);
  const title = getShortName(product, language);
  const rawUrl = getPrimaryRaw(product);
  const tag = getCardTag(product, hasDiscount, discountPercent, isAr, categoryLabel);
  const OpenArrow = isRtl ? ArrowUpLeft : ArrowUpRight;

  const isHero = variant === 'hero';
  const isNotched = variant === 'notched';

  const cardInner = (
    <article
      className={`oz-pb-dark-card ${isNotched ? 'oz-pb-notch-panel' : ''} ${className}`}
      onClick={() => onSelect(product.slug)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(product.slug);
        }
      }}
      aria-label={`${title} — ${formatPrice(livePrice, language)}`}
    >
      <BentoMedia
        rawUrl={rawUrl}
        alt={title}
        priority={priority}
        sizes={
          isHero
            ? '(max-width: 1023px) 100vw, 55vw'
            : '(max-width: 1023px) 50vw, 22vw'
        }
      />
      <div className="oz-pb-dark-card-scrim" aria-hidden="true" />

      <button
        type="button"
        onClick={onToggle}
        className="oz-pb-heart"
        aria-label={
          favorite
            ? isAr
              ? 'إزالة من المفضلة'
              : 'Remove from favourites'
            : isAr
              ? 'أضف للمفضلة'
              : 'Add to favourites'
        }
        aria-pressed={favorite}
      >
        <Heart className={`w-3.5 h-3.5 ${favorite ? 'fill-red-500 text-red-500' : ''}`} />
      </button>

      {!isNotched && tag && <span className="oz-pb-tag-pill">{tag}</span>}

      <div className="oz-pb-card-bottom">
        <div className="oz-pb-card-copy">
          <h3 className={`oz-pb-card-title ${isHero ? 'is-hero' : ''} ${isAr ? 'is-ar' : ''}`}>
            {title}
          </h3>
          {isHero && categoryLabel && (
            <p className="oz-pb-card-sub">{categoryLabel}</p>
          )}
        </div>
        <span className={`oz-pb-price-pill ${isHero ? 'is-hero' : ''}`}>
          {formatPrice(livePrice, language)}
        </span>
      </div>
    </article>
  );

  if (isNotched) {
    return (
      <div className={`oz-pb-notch-wrap ${className}`}>
        {React.cloneElement(cardInner, { className: 'oz-pb-dark-card oz-pb-notch-panel h-full' })}
        <button
          type="button"
          className="oz-pb-notch-btn"
          onClick={() => onSelect(product.slug)}
          aria-label={isAr ? `عرض ${title}` : `View ${title}`}
        >
          <OpenArrow className="w-4 h-4 stroke-[1.8]" />
        </button>
      </div>
    );
  }

  return cardInner;
};

export const BentoMiniDarkCard: React.FC<{
  product: Product;
  onSelect: (slug: string) => void;
  meta?: string;
  className?: string;
}> = ({ product, onSelect, meta, className = '' }) => {
  const { language } = useLanguage();
  const isAr = language === 'ar';
  const { favorite, onToggle } = useFavoriteSync(product.id);
  const { livePrice, comparePrice, hasDiscount } = useCardPrice(product);
  const title = getShortName(product, language);
  const rawUrl = getPrimaryRaw(product);
  const [failed, setFailed] = useState(false);

  return (
    <article
      className={`oz-pb-mini-dark ${className}`}
      onClick={() => onSelect(product.slug)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(product.slug);
        }
      }}
      aria-label={`${title} — ${formatPrice(livePrice, language)}`}
    >
      <div className="oz-pb-mini-thumb">
        {rawUrl && !failed ? (
          <img
            src={resolveImageUrl(rawUrl)}
            alt={title}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setFailed(true)}
          />
        ) : (
          <div className="w-full h-full grid place-items-center text-white/30">
            <Shirt className="w-5 h-5" />
          </div>
        )}
        <button
          type="button"
          onClick={onToggle}
          className="oz-pb-mini-heart"
          aria-label={
            favorite
              ? isAr
                ? 'إزالة من المفضلة'
                : 'Remove from favourites'
              : isAr
                ? 'أضف للمفضلة'
                : 'Add to favourites'
          }
          aria-pressed={favorite}
        >
          <Heart className={`w-3 h-3 ${favorite ? 'fill-red-500 text-red-500' : ''}`} />
        </button>
      </div>

      <div className="oz-pb-mini-info">
        <span className="oz-pb-mini-title">{title}</span>
        {meta && <span className="oz-pb-mini-meta">{meta}</span>}
        <div className="oz-pb-mini-price-row">
          <span className="oz-pb-mini-price">{formatPrice(livePrice, language)}</span>
          {hasDiscount && comparePrice !== null && (
            <span className="oz-pb-mini-strike">{formatPrice(comparePrice, language)}</span>
          )}
        </div>
      </div>
    </article>
  );
};

const ShelfMiniLightCard: React.FC<{
  product: Product;
  onSelect: (slug: string) => void;
}> = ({ product, onSelect }) => {
  const { language } = useLanguage();
  const isAr = language === 'ar';
  const { favorite, onToggle } = useFavoriteSync(product.id);
  const { livePrice } = useCardPrice(product);
  const title = getShortName(product, language);
  const rawUrl = getPrimaryRaw(product);
  const [failed, setFailed] = useState(false);

  return (
    <div
      className="oz-pb-shelf-card"
      role="button"
      tabIndex={0}
      onClick={() => onSelect(product.slug)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(product.slug);
        }
      }}
      aria-label={`${title} — ${formatPrice(livePrice, language)}`}
    >
      <div className="oz-pb-shelf-thumb">
        {rawUrl && !failed ? (
          <img
            src={resolveImageUrl(rawUrl)}
            alt={title}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setFailed(true)}
          />
        ) : (
          <div className="w-full h-full grid place-items-center text-white/30">
            <Shirt className="w-4 h-4" />
          </div>
        )}
        <button
          type="button"
          onClick={onToggle}
          className="oz-pb-mini-heart"
          aria-label={
            favorite
              ? isAr
                ? 'إزالة من المفضلة'
                : 'Remove from favourites'
              : isAr
                ? 'أضف للمفضلة'
                : 'Add to favourites'
          }
          aria-pressed={favorite}
        >
          <Heart className={`w-2.5 h-2.5 ${favorite ? 'fill-red-500 text-red-500' : ''}`} />
        </button>
      </div>
      <div className="oz-pb-shelf-copy">
        <span className="oz-pb-shelf-name">{title}</span>
        <span className="oz-pb-shelf-price">{formatPrice(livePrice, language)}</span>
      </div>
    </div>
  );
};

export const BentoShelfSection: React.FC<{
  title: string;
  products: Product[];
  onSelect: (slug: string) => void;
}> = ({ title, products, onSelect }) => {
  const { isRtl, language } = useLanguage();
  const isAr = language === 'ar';
  const trackRef = useRef<HTMLDivElement | null>(null);

  if (products.length === 0) return null;

  const scrollTrack = (dir: 'prev' | 'next') => {
    const el = trackRef.current;
    if (!el) return;
    const step = 200;
    const signed = dir === 'next' ? (isRtl ? -step : step) : isRtl ? step : -step;
    el.scrollBy({ left: signed, behavior: 'smooth' });
  };

  const PrevIcon = isRtl ? ChevronRight : ChevronLeft;
  const NextIcon = isRtl ? ChevronLeft : ChevronRight;

  return (
    <section className="oz-pb-shelf-section" aria-label={title}>
      <div className="oz-pb-shelf-head">
        <span className="oz-pb-shelf-pill">{title}</span>
        <div className="oz-pb-shelf-nav">
          <button
            type="button"
            className="oz-pb-shelf-arrow"
            onClick={() => scrollTrack('prev')}
            aria-label={isAr ? 'السابق' : 'Previous'}
          >
            <PrevIcon className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            className="oz-pb-shelf-arrow"
            onClick={() => scrollTrack('next')}
            aria-label={isAr ? 'التالي' : 'Next'}
          >
            <NextIcon className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div ref={trackRef} className="oz-pb-shelf-track">
        {products.map((item) => (
          <ShelfMiniLightCard key={item.id} product={item} onSelect={onSelect} />
        ))}
      </div>
    </section>
  );
};

export interface PromoSlideItem {
  id: string;
  imageUrl: string;
  title: string;
  subtitle?: string;
  ctaLabel: string;
  link: string;
}

export const BentoPromoCard: React.FC<{
  slides: PromoSlideItem[];
  onNavigate: (path: string) => void;
}> = ({ slides, onNavigate }) => {
  const { isRtl, language } = useLanguage();
  const isAr = language === 'ar';
  const [index, setIndex] = useState(0);
  const [imgFailed, setImgFailed] = useState(false);

  const safeIndex = slides.length > 0 ? index % slides.length : 0;
  const active = slides[safeIndex];
  if (!active) return null;

  const PrevIcon = isRtl ? ChevronRight : ChevronLeft;
  const NextIcon = isRtl ? ChevronLeft : ChevronRight;

  const goPrev = (e: React.MouseEvent) => {
    e.stopPropagation();
    setImgFailed(false);
    setIndex((prev) => (prev - 1 + slides.length) % slides.length);
  };

  const goNext = (e: React.MouseEvent) => {
    e.stopPropagation();
    setImgFailed(false);
    setIndex((prev) => (prev + 1) % slides.length);
  };

  return (
    <div
      className="oz-pb-promo"
      role="region"
      aria-label={active.title}
    >
      {!imgFailed && active.imageUrl ? (
        <img
          src={resolveImageUrl(active.imageUrl)}
          alt={active.title}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
        />
      ) : (
        <div className="oz-pb-card-fallback" aria-hidden="true">
          <Users className="w-10 h-10 opacity-45" />
        </div>
      )}
      <div className="oz-pb-promo-scrim" aria-hidden="true" />

      {slides.length > 1 && (
        <>
          <button
            type="button"
            className="oz-pb-promo-arrow is-start"
            onClick={goPrev}
            aria-label={isAr ? 'الشريحة السابقة' : 'Previous banner'}
          >
            <PrevIcon className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            className="oz-pb-promo-arrow is-end"
            onClick={goNext}
            aria-label={isAr ? 'الشريحة التالية' : 'Next banner'}
          >
            <NextIcon className="w-3.5 h-3.5" />
          </button>
        </>
      )}

      <div className="oz-pb-promo-body">
        <div className="min-w-0">
          <p className="m-0 text-xs sm:text-[13px] font-bold text-[#f6f4ef] leading-snug line-clamp-1">
            {active.title}
          </p>
          {active.subtitle && (
            <p className="m-0 mt-0.5 text-[10px] text-[#f6f4ef]/75 line-clamp-1">
              {active.subtitle}
            </p>
          )}
        </div>

        <button
          type="button"
          className="oz-pb-promo-cta"
          onClick={() => onNavigate(active.link)}
        >
          {active.ctaLabel}
        </button>
      </div>
    </div>
  );
};
