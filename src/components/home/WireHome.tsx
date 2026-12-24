import React, { useState } from 'react';
import {
  ArrowUpRight,
  ArrowUpLeft,
  ArrowDownRight,
  ArrowDownLeft,
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ShoppingBag,
  Sun,
  Moon,
  Menu,
  X,
  Plus,
  Layers,
} from 'lucide-react';
import { Product, Category } from '../../types';
import { useLanguage } from '../../context/LanguageContext';
import { DepthVeil } from '../webgl/DepthVeil';
import { useTheme } from '../../context/ThemeContext';
import { useSale } from '../../context/SaleContext';
import { formatPrice, getLocalizedCategoryName, getLocalizedProductName } from '../../utils/constants';
import { resolveImageUrl } from '../../utils/imageHelper';
import '../../styles/home-wire.css';

interface HeroSlide {
  id: string;
  image_url: string;
  title_line1_ar?: string;
  title_line1_en?: string;
  title_line2_ar?: string;
  title_line2_en?: string;
  subtitle_ar?: string;
  subtitle_en?: string;
  description_ar?: string;
  description_en?: string;
  button_link?: string;
}

interface WireHomeProps {
  announcement?: string;
  products: Product[];
  categories: Category[];
  slides: HeroSlide[];
  activeSlide: number;
  onGoToSlide: (index: number) => void;
  onNavigate: (path: string) => void;
  onSelectProduct: (slug: string) => void;
  cartCount: number;
  onOpenCart: () => void;
}

const primaryImage = (product?: Product) =>
  product?.images?.find((img) => img.is_primary)?.image_url ||
  product?.images?.[0]?.image_url ||
  '';

const LOCAL_CATEGORY_COVERS: Record<string, string> = {
  'box-fit-t-shirts': '/category-covers/box-fit-t-shirts-640.webp',
  'box-fit': '/category-covers/box-fit-t-shirts-640.webp',
  'oversized-t-shirts': '/category-covers/oversized-t-shirts-640.webp',
  oversized: '/category-covers/oversized-t-shirts-640.webp',
  'streetwear-polos': '/category-covers/streetwear-polos-640.webp',
  polos: '/category-covers/streetwear-polos-640.webp',
  'streetwear-shirts': '/category-covers/streetwear-shirts-640.webp',
  shirts: '/category-covers/streetwear-shirts-640.webp',
  bundles: '/category-covers/bundles.webp',
  jackets: '/category-covers/jackets.webp',
  pants: '/category-covers/pants.webp',
  shoes: '/category-covers/shoes.webp',
  'sweatshirts-hoodies': '/category-covers/sweatshirts-hoodies.webp',
  hoodies: '/category-covers/sweatshirts-hoodies.webp',
  't-shirts': '/category-covers/t-shirts.webp',
};

const CategoryCardShot: React.FC<{
  src: string;
  alt: string;
  eager: boolean;
}> = ({ src, alt, eager }) => {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div className="oz-wire-card-shot grid place-items-center bg-[#1c1c22] text-white/35">
        <Layers className="w-8 h-8" aria-hidden="true" />
      </div>
    );
  }

  return (
    <div className="oz-wire-card-shot">
      <img
        src={src}
        alt={alt}
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
      />
    </div>
  );
};

/**
 * Where the hero button may go.
 *
 * The link comes from the hero slider admin. One entry was saved as
 * /product/<slug> (singular), which is not a route in this app, so the button
 * landed on the not-found page. The store route is /products/<slug>. Anything
 * that is still not a route falls back to the shop rather than a dead end.
 */
const resolveHeroLink = (raw?: string) => {
  const value = (raw || '').trim();
  if (!value || !value.startsWith('/')) return '/products';

  const normalized = value.startsWith('/product/')
    ? `/products/${value.slice('/product/'.length)}`
    : value;

  const path = normalized.split('?')[0].split('#')[0];
  const known =
    path === '/' ||
    path === '/products' ||
    path.startsWith('/products/') ||
    path.startsWith('/category/') ||
    path === '/guides' ||
    path.startsWith('/guides/') ||
    path === '/size-calculator' ||
    path === '/about' ||
    path === '/contact' ||
    path === '/track' ||
    path === '/account' ||
    path.startsWith('/account/') ||
    path.startsWith('/policies/');

  return known ? normalized : '/products';
};

export const WireHome: React.FC<WireHomeProps> = ({
  products,
  categories,
  slides,
  activeSlide,
  onGoToSlide,
  onNavigate,
  onSelectProduct,
  cartCount,
  onOpenCart,
}) => {
  const { language, isRtl, toggleLanguage } = useLanguage();
  const { isDark, toggleTheme } = useTheme();
  const { priceView } = useSale();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const swipeStartXRef = React.useRef<number | null>(null);

  const isAr = language === 'ar';
  const slide = slides[activeSlide] || slides[0];
  const nextSlide =
    slides.length > 1 ? slides[(activeSlide + 1) % slides.length] : undefined;

  const pieces = products.slice(0, 4);
  const activeCategories = React.useMemo(() => {
    const seen = new Set<string>();
    return (categories || []).filter((c) => {
      if (c.is_active === false) return false;
      const key = (c.id || c.slug || '').trim().toLowerCase();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [categories]);
  const topCats = activeCategories.slice(0, 3);

  const heroPhoto = slide?.image_url
    ? resolveImageUrl(slide.image_url)
    : '/images/hero_streetwear_editorial_1790342899745.jpg';
  const galleryPhoto = primaryImage(pieces[0]) || heroPhoto;
  const previewPhoto = primaryImage(pieces[1]) || (nextSlide?.image_url
    ? resolveImageUrl(nextSlide.image_url)
    : heroPhoto);

  const spotlightProduct = pieces[0];
  const pointerLabel = spotlightProduct
    ? getLocalizedProductName(spotlightProduct, language)
    : isAr
      ? slide?.subtitle_ar || 'الإصدار الجديد'
      : slide?.subtitle_en || 'New Edition';
  // The home page carries its own bar, so the site header's sale strip never
  // reaches it: the strip is rendered here instead, and the spotlight callout
  // shows the price the customer actually pays today (sale price while a sale
  // is live, shelf price otherwise).
  const pointerPrice = spotlightProduct
    ? formatPrice(priceView(spotlightProduct).price, language)
    : isAr
      ? 'الدفع عند الاستلام'
      : 'Cash on delivery';

  const heroDesc = isAr
    ? slide?.description_ar ||
      'قطع ستريت وير رجالي مختارة بعناية من خامات ثقيلة وقصّات يومية مريحة، مع معاينة كاملة قبل الدفع.'
    : slide?.description_en ||
      'More than streetwear, it is your everyday presence. Clean cuts, heavyweight cotton, and real comfort across Egypt.';

  const customLine1 = isAr ? slide?.title_line1_ar?.trim() : slide?.title_line1_en?.trim();
  const customLine2 = isAr ? slide?.title_line2_ar?.trim() : slide?.title_line2_en?.trim();
  const isFallbackHeadline =
    !customLine1 || (customLine1.toUpperCase() === 'WEAR IN' && (customLine2 || '').toUpperCase() === 'THE ZONE');

  const navItems = [
    { label: isAr ? 'الرئيسية' : 'Home', path: '/', mobile: true },
    { label: isAr ? 'المتجر' : 'Shop', path: '/products', mobile: true },
    { label: isAr ? 'قصتنا' : 'Our Story', path: '/about', mobile: true },
    { label: isAr ? 'تتبع طلبك' : 'Track', path: '/track', mobile: false },
  ];

  const handleHeroTouchStart = (e: React.TouchEvent<HTMLElement>) => {
    swipeStartXRef.current = e.touches[0]?.clientX ?? null;
  };

  const handleHeroTouchEnd = (e: React.TouchEvent<HTMLElement>) => {
    if (slides.length < 2 || swipeStartXRef.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? swipeStartXRef.current;
    const delta = endX - swipeStartXRef.current;
    swipeStartXRef.current = null;
    if (Math.abs(delta) < 42) return;
    if (delta < 0) {
      onGoToSlide((activeSlide + 1) % slides.length);
    } else {
      onGoToSlide((activeSlide - 1 + slides.length) % slides.length);
    }
  };

  const DiagArrow = isRtl ? ArrowDownLeft : ArrowDownRight;
  const ForwardArrow = isRtl ? ArrowLeft : ArrowRight;

  const resolveCategoryCover = (category: Category) => {
    if (category.image_url?.trim()) return resolveImageUrl(category.image_url);
    const slugKey = (category.slug || '').trim().toLowerCase();
    if (LOCAL_CATEGORY_COVERS[slugKey]) return LOCAL_CATEGORY_COVERS[slugKey];
    const matchedProduct = products.find((p) => p.category_id === category.id);
    const productImg = primaryImage(matchedProduct);
    return productImg ? resolveImageUrl(productImg) : '';
  };

  const resolveCategoryName = (category: Category) => {
    if (isAr) return category.name;
    if (category.name_en?.trim()) return category.name_en.trim();
    const bySlug = getLocalizedCategoryName(category.slug, 'en');
    if (bySlug && bySlug !== category.slug) return bySlug;
    return getLocalizedCategoryName(category.name, 'en') || category.name;
  };

  const renderCategoryCard = (category: Category, index: number) => {
    const name = resolveCategoryName(category);
    const imgSrc = resolveCategoryCover(category);
    const isShortMobile = index % 4 === 1 || index % 4 === 2;
    const colVariant = (index % 4) + 1;
    return (
      <article
        key={category.id || category.slug}
        style={{ order: index }}
        className={`oz-wire-card is-col-${colVariant} ${isShortMobile ? 'is-mob-short' : ''} ${index >= 4 ? 'is-row-next' : ''}`.trim()}
        onClick={() => onNavigate(`/category/${category.slug}`)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onNavigate(`/category/${category.slug}`);
          }
        }}
        aria-label={isAr ? `تصفح قسم ${name}` : `Browse ${name}`}
      >
        <div className="oz-wire-card-panel">
          <CategoryCardShot src={imgSrc} alt={name} eager={index < 4} />
          <div className="oz-wire-card-meta">
            <span className="oz-wire-card-name">{name}</span>
            <span className="oz-wire-card-price">
              {isAr ? 'تصفح' : 'Explore'}
            </span>
          </div>
        </div>

        {/* Floating circular button seated concentrically inside the physical top-right notch */}
        <button
          type="button"
          className="oz-wire-card-arrow"
          onClick={(e) => {
            e.stopPropagation();
            onNavigate(`/category/${category.slug}`);
          }}
          aria-label={isAr ? `تصفح ${name}` : `Browse ${name}`}
        >
          <ArrowUpRight className="w-4 h-4 stroke-[1.8]" />
        </button>
      </article>
    );
  };

  const primaryCategories = activeCategories.slice(0, 4);
  const extraCategories = activeCategories.slice(4);

  const evenCategories = primaryCategories
    .map((category, index) => ({ category, index }))
    .filter(({ index }) => index % 2 === 0);
  const oddCategories = primaryCategories
    .map((category, index) => ({ category, index }))
    .filter(({ index }) => index % 2 === 1);

  const OpenCatArrow = isRtl ? ArrowUpLeft : ArrowUpRight;

  const CategoryThumb: React.FC<{ src: string; alt: string }> = ({ src, alt }) => {
    const [failed, setFailed] = useState(false);
    if (!src || failed) {
      return (
        <div className="oz-wire-cat-fallback" aria-hidden="true">
          <Layers className="w-6 h-6" />
        </div>
      );
    }
    return (
      <img
        src={src}
        alt={alt}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
      />
    );
  };

  const renderWideBannerCard = (category: Category, panoramic = false) => {
    const name = resolveCategoryName(category);
    const imgSrc = resolveCategoryCover(category);
    return (
      <article
        key={category.id || category.slug}
        className={`oz-wire-bento-banner ${panoramic ? 'is-panoramic' : ''}`.trim()}
        onClick={() => onNavigate(`/category/${category.slug}`)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onNavigate(`/category/${category.slug}`);
          }
        }}
        aria-label={isAr ? `تصفح قسم ${name}` : `Browse ${name}`}
      >
        <CategoryThumb src={imgSrc} alt={name} />
        <div className="oz-wire-bento-scrim" aria-hidden="true" />
        <div className="oz-wire-bento-body">
          <div className="oz-wire-bento-copy">
            <span className="oz-wire-bento-kicker">
              {isAr ? 'قسم مميز' : 'Featured category'}
            </span>
            <h3 className={`oz-wire-bento-title ${isAr ? 'is-ar' : ''}`}>{name}</h3>
          </div>
          <span className="oz-wire-bento-cta" aria-hidden="true">
            <span>{isAr ? 'تصفح القسم' : 'Explore'}</span>
            <span className="oz-wire-bento-circle">
              <OpenCatArrow className="w-3.5 h-3.5 stroke-[2]" />
            </span>
          </span>
        </div>
      </article>
    );
  };

  const renderHorizontalCatCard = (category: Category, tone: 'dark' | 'stone') => {
    const name = resolveCategoryName(category);
    const imgSrc = resolveCategoryCover(category);
    return (
      <article
        key={category.id || category.slug}
        className={`oz-wire-bento-rowcard ${tone === 'dark' ? 'is-dark' : 'is-stone'}`}
        onClick={() => onNavigate(`/category/${category.slug}`)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onNavigate(`/category/${category.slug}`);
          }
        }}
        aria-label={isAr ? `تصفح قسم ${name}` : `Browse ${name}`}
      >
        <div className="oz-wire-bento-row-thumb">
          <CategoryThumb src={imgSrc} alt={name} />
        </div>
        <div className="oz-wire-bento-row-meta">
          <h3 className="oz-wire-bento-row-name">{name}</h3>
          <span className="oz-wire-bento-row-sub">
            {isAr ? 'تصفح الموديلات' : 'Browse pieces'}
          </span>
        </div>
        <span className="oz-wire-bento-row-arrow" aria-hidden="true">
          <OpenCatArrow className="w-3.5 h-3.5 stroke-[2]" />
        </span>
      </article>
    );
  };

  const renderCompactNotchCard = (category: Category) => {
    const name = resolveCategoryName(category);
    const imgSrc = resolveCategoryCover(category);
    return (
      <article
        key={category.id || category.slug}
        className="oz-wire-bento-notch"
        onClick={() => onNavigate(`/category/${category.slug}`)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onNavigate(`/category/${category.slug}`);
          }
        }}
        aria-label={isAr ? `تصفح قسم ${name}` : `Browse ${name}`}
      >
        <div className="oz-wire-bento-notch-panel">
          <div className="oz-wire-bento-notch-shot">
            <CategoryThumb src={imgSrc} alt={name} />
          </div>
          <div className="oz-wire-card-meta">
            <span className="oz-wire-card-name">{name}</span>
            <span className="oz-wire-card-price">{isAr ? 'تصفح' : 'Explore'}</span>
          </div>
        </div>
        <span className="oz-wire-bento-notch-btn" aria-hidden="true">
          <ArrowUpRight className="w-4 h-4 stroke-[1.8]" />
        </span>
      </article>
    );
  };

  // Partition extra categories into alternating non-repetitive editorial bento rows
  const extraBentoRows = React.useMemo(() => {
    const rows: Array<{
      kind: 'wide-start' | 'strip' | 'wide-end' | 'panoramic';
      items: Category[];
      key: string;
    }> = [];
    let i = 0;
    let step = 0;
    while (i < extraCategories.length) {
      const remaining = extraCategories.length - i;
      if (remaining === 1) {
        rows.push({
          kind: 'panoramic',
          items: [extraCategories[i]],
          key: `row-pano-${i}`,
        });
        i += 1;
      } else if (step % 3 === 0) {
        rows.push({
          kind: 'wide-start',
          items: extraCategories.slice(i, i + 2),
          key: `row-ws-${i}`,
        });
        i += 2;
      } else if (step % 3 === 1 && remaining >= 3) {
        rows.push({
          kind: 'strip',
          items: extraCategories.slice(i, i + 3),
          key: `row-st-${i}`,
        });
        i += 3;
      } else if (step % 3 === 1 && remaining === 2) {
        rows.push({
          kind: 'strip',
          items: extraCategories.slice(i, i + 2),
          key: `row-st-${i}`,
        });
        i += 2;
      } else {
        rows.push({
          kind: 'wide-end',
          items: extraCategories.slice(i, i + 2),
          key: `row-we-${i}`,
        });
        i += 2;
      }
      step += 1;
    }
    return rows;
  }, [extraCategories]);

  return (
    <div className="oz-wire" dir={isRtl ? 'rtl' : 'ltr'}>
      {/* 1. Architectural Top Bar — flush dark bar on mobile (mark + 3 links + Bag pill), floating capsule on desktop */}
      <header className="oz-wire-bar" dir="ltr">
        <button
          type="button"
          className="oz-wire-brand"
          onClick={() => onNavigate('/')}
          aria-label={isAr ? 'Outfit Zone — الرئيسية' : 'Outfit Zone Home'}
        >
          <img
            src="/brand/logo-white.png"
            alt=""
            width={404}
            height={348}
            draggable={false}
            className="oz-wire-brand-logo"
          />
          <img
            src="/brand/mark-white.png"
            alt=""
            width={393}
            height={187}
            draggable={false}
            aria-hidden="true"
            className="oz-wire-brand-hanger"
          />
          <span className="oz-wire-brand-word">OUTFIT ZONE</span>
        </button>

        <nav
          className="oz-wire-nav"
          dir={isRtl ? 'rtl' : 'ltr'}
          aria-label={isAr ? 'التنقل الرئيسي' : 'Main navigation'}
        >
          {navItems.map((item, idx) => (
            <button
              key={item.path}
              type="button"
              className={`${idx === 0 ? 'is-active' : ''} ${!item.mobile ? 'is-desktop-only' : ''}`.trim()}
              aria-current={idx === 0 ? 'page' : undefined}
              onClick={() => onNavigate(item.path)}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="oz-wire-bar-actions">
          <button
            type="button"
            className="oz-wire-icon-btn"
            onClick={toggleLanguage}
            aria-label={isAr ? 'Switch to English' : 'Switch to Arabic'}
          >
            {isAr ? 'EN' : 'ع'}
          </button>

          <button
            type="button"
            className="oz-wire-icon-btn"
            onClick={toggleTheme}
            aria-label={isAr ? 'تبديل المظهر' : 'Toggle theme'}
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            type="button"
            className="oz-wire-mobile-menu-btn"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label={isAr ? 'القائمة' : 'Menu'}
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>

          {/* Mobile: single crisp Bag button (zero duplication with Shop nav link). Desktop: Shop Collection + Bag circle */}
          <div className="oz-wire-cta-pill">
            <button
              type="button"
              className="oz-wire-cta-label oz-wire-cta-desktop-label"
              onClick={() => onNavigate('/products')}
            >
              {isAr ? 'تسوق الآن' : 'Shop Collection'}
            </button>
            <button
              type="button"
              className="oz-wire-cta-mobile-bag"
              onClick={onOpenCart}
              aria-label={
                isAr
                  ? `السلة (${cartCount})`
                  : `Shopping bag (${cartCount})`
              }
            >
              <span className="oz-wire-cta-mobile-text">{isAr ? 'السلة' : 'Bag'}</span>
              <span className="oz-wire-cta-circle" aria-hidden="true">
                <ShoppingBag className="w-3.5 h-3.5" />
                {cartCount > 0 && (
                  <span className="oz-wire-cart-badge tabular-nums">{cartCount}</span>
                )}
              </span>
            </button>
            <button
              type="button"
              className="oz-wire-cta-circle oz-wire-cta-desktop-bag"
              onClick={onOpenCart}
              aria-label={
                isAr
                  ? `عربة التسوق (${cartCount})`
                  : `Shopping bag (${cartCount})`
              }
            >
              <ShoppingBag className="w-4 h-4" />
              {cartCount > 0 && (
                <span className="oz-wire-cart-badge tabular-nums">{cartCount}</span>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Drawer with full routes + Language & Theme controls */}
      {mobileMenuOpen && (
        <nav className="oz-wire-mobile-drawer" aria-label={isAr ? 'قائمة الهاتف' : 'Mobile menu'}>
          <div className="oz-wire-mobile-drawer-links">
            {navItems.map((item, idx) => (
              <button
                key={item.path}
                type="button"
                className={idx === 0 ? 'is-active' : undefined}
                aria-current={idx === 0 ? 'page' : undefined}
                onClick={() => {
                  setMobileMenuOpen(false);
                  onNavigate(item.path);
                }}
              >
                {item.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onNavigate('/account');
              }}
            >
              {isAr ? 'حسابي' : 'Account'}
            </button>
          </div>
          <div className="oz-wire-mobile-drawer-utils">
            <button type="button" onClick={toggleLanguage}>
              <span>{isAr ? 'Switch to English' : 'Switch to Arabic'}</span>
              <span className="opacity-70">{isAr ? 'EN' : 'AR'}</span>
            </button>
            <button type="button" onClick={toggleTheme}>
              {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              <span>{isDark ? (isAr ? 'الوضع الفاتح' : 'Light') : (isAr ? 'الوضع الداكن' : 'Dark')}</span>
            </button>
          </div>
        </nav>
      )}

      {/* 2. Signature Hero Stage — 3 cutouts on mobile, 4 cutouts on desktop */}
      <section
        className="oz-wire-hero"
        dir="ltr"
        aria-label={isAr ? 'عرض Outfit Zone الرئيسي' : 'Outfit Zone Hero'}
        onTouchStart={handleHeroTouchStart}
        onTouchEnd={handleHeroTouchEnd}
      >
        <img
          src={heroPhoto}
          alt={
            isAr
              ? slide?.subtitle_ar || 'تشكيلة Outfit Zone'
              : slide?.subtitle_en || 'Outfit Zone collection'
          }
          className="oz-wire-hero-img"
          data-oz-depth="12"
          data-oz-depth-calm
          fetchPriority="high"
          decoding="async"
          referrerPolicy="no-referrer"
        />
        <div className="oz-wire-hero-scrim" aria-hidden="true" />

        {/* Cutout A + B: Separate tightly-fitted corner cutouts (zero dead block beneath the step tab) */}
        {/* No depth on this wrap: it holds the Explore Collection button, and
            depth moved it up to 26px on desktop. The hero photograph behind it
            still drifts, which is where the depth reads anyway. */}
        <div className="oz-wire-inset-tl-wrap">
          <div className="oz-wire-tl-card-wrap">
            <button
              type="button"
              className="oz-wire-inset-tl"
              onClick={() => onNavigate('/products')}
              aria-label={isAr ? 'استكشف التشكيلة' : 'Explore Collection'}
            >
              <img
                src={resolveImageUrl(galleryPhoto)}
                alt=""
                loading="lazy"
                referrerPolicy="no-referrer"
              />
              <span className="oz-wire-inset-caption" dir={isRtl ? 'rtl' : 'ltr'}>
                {isAr ? 'استكشف التشكيلة' : 'Explore Collection'}
              </span>
            </button>
          </div>

          <div className="oz-wire-step-tab-wrap">
            <button
              type="button"
              className="oz-wire-step-tab"
              onClick={() => onNavigate('/products?filter=new')}
            >
              <Plus className="w-2.5 h-2.5 sm:w-3 sm:h-3 shrink-0" />
              <span>{isAr ? 'تشكيلة جديدة' : 'NEW'}</span>
            </button>
          </div>
        </div>

        {/* Cutout C: Top-right category pills (scrollable without chopping on narrow phones) */}
        {topCats.length > 0 && (
          <div className="oz-wire-pills-wrap" dir={isRtl ? 'rtl' : 'ltr'}>
            <div className="oz-wire-pills-scroll">
              {topCats.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  className="oz-wire-cat-pill"
                  onClick={() => onNavigate(`/category/${cat.slug}`)}
                >
                  {resolveCategoryName(cat)}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Mid-left editorial description (desktop only; on mobile it sits cleanly in the bottom scrim below the model's face) */}
        <p className="oz-wire-hero-desc oz-wire-hero-desc-desktop" dir={isRtl ? 'rtl' : 'ltr'}>
          {heroDesc}
        </p>

        {/* Product pointer callout (desktop only — anchored directly beside the top-left spotlight card) */}
        <button
          type="button"
          className="oz-wire-pointer"
          aria-label={
            spotlightProduct
              ? isAr
                ? `عرض ${pointerLabel}`
                : `View ${pointerLabel}`
              : isAr
                ? 'تصفح المنتجات'
                : 'Browse products'
          }
          onClick={() =>
            spotlightProduct
              ? onSelectProduct(spotlightProduct.slug)
              : onNavigate('/products')
          }
        >
          <span className="oz-wire-pointer-dot" aria-hidden="true" />
          <span className="oz-wire-pointer-line" aria-hidden="true" />
          <span className="oz-wire-pointer-meta" dir={isRtl ? 'rtl' : 'ltr'}>
            <span className="oz-wire-pointer-name">{pointerLabel}</span>
            <span className="oz-wire-pointer-price">{pointerPrice}</span>
          </span>
        </button>

        {/* Bottom-Left monumental 2-line display headline + mobile desc + compact mobile CTA pill */}
        <div className="oz-wire-hero-copy" dir={isRtl ? 'rtl' : 'ltr'}>
          <p className="oz-wire-hero-desc-mobile">{heroDesc}</p>
          <h1 className={`oz-wire-hero-title ${isAr ? 'is-ar' : ''}`}>
            {!isFallbackHeadline ? (
              <>
                {customLine1}
                {customLine2 && (
                  <>
                    <br />
                    <em>{customLine2}</em>
                  </>
                )}
              </>
            ) : isAr ? (
              <>
                ستايل يعبّر عنك
                <br />
                <em>في كل تفصيلة</em>
              </>
            ) : (
              <>
                Streetwear that feels
                <br />
                <em>Like a Statement</em>
              </>
            )}
          </h1>

          <div className="oz-wire-hero-cta-row">
            <button
              type="button"
              className="oz-wire-hero-cta"
              onClick={() => onNavigate(resolveHeroLink(slide?.button_link))}
            >
              {isAr ? 'اكتشف التشكيلة' : 'Explore now'}
            </button>

            {slides.length > 1 && (
              <div className="oz-wire-dots" role="tablist" aria-label={isAr ? 'الشرائح' : 'Slides'}>
                {slides.map((s, idx) => (
                  <button
                    key={s.id}
                    type="button"
                    role="tab"
                    aria-selected={idx === activeSlide}
                    className={idx === activeSlide ? 'is-active' : undefined}
                    onClick={() => onGoToSlide(idx)}
                    aria-label={`${isAr ? 'شريحة' : 'Slide'} ${idx + 1}`}
                  />
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Cutout D: Bottom-right preview card — actually navigates to all products matching its label */}
        <div className="oz-wire-inset-br-wrap">
          <button
            type="button"
            className="oz-wire-inset-br"
            onClick={() => onNavigate('/products')}
            aria-label={isAr ? 'تصفح كل المنتجات' : 'Explore all products'}
          >
            <img
              src={resolveImageUrl(previewPhoto)}
              alt=""
              loading="lazy"
              referrerPolicy="no-referrer"
            />
            <span className="oz-wire-inset-caption" dir={isRtl ? 'rtl' : 'ltr'}>
              {isAr ? 'تصفح الكل' : 'Explore All'}
            </span>
          </button>
        </div>
      </section>

      {/* Fixed-direction hero slide arrows (always left = prev, right = next regardless of language) */}
      {slides.length > 1 && (
        <div
          className="oz-wire-hero-controls"
          dir="ltr"
          role="group"
          aria-label={isAr ? 'التحكم في شرائح العرض' : 'Slide controls'}
        >
          <button
            type="button"
            className="oz-wire-hero-arrow"
            onClick={() => onGoToSlide((activeSlide - 1 + slides.length) % slides.length)}
            aria-label={isAr ? 'الشريحة السابقة' : 'Previous slide'}
          >
            <ChevronLeft className="w-4 h-4 stroke-[2]" />
          </button>

          <div className="oz-wire-hero-counter tabular-nums" aria-live="polite">
            <span className="is-current">{String(activeSlide + 1).padStart(2, '0')}</span>
            <span className="opacity-45">/</span>
            <span className="opacity-65">{String(slides.length).padStart(2, '0')}</span>
          </div>

          <button
            type="button"
            className="oz-wire-hero-arrow"
            onClick={() => onGoToSlide((activeSlide + 1) % slides.length)}
            aria-label={isAr ? 'الشريحة التالية' : 'Next slide'}
          >
            <ChevronRight className="w-4 h-4 stroke-[2]" />
          </button>
        </div>
      )}

      {/* 3. All Categories Showcase (Signature notched cards) */}
      <section className="oz-wire-collection relative" id="collection">
        {/* Depth behind the section: gold dust on a transparent canvas, so the
            section keeps its own paper background and only the field is added. */}
        <DepthVeil intensity={0.3} className="oz-collection-veil" />
        <div className="oz-wire-collection-head">
          <h2 className={`oz-wire-collection-title ${isAr ? 'is-ar' : ''}`}>
            {isAr ? (
              <>
                تصفح
                <br />
                جميع الأقسام
              </>
            ) : (
              <>
                Explore all
                <br />
                categories
              </>
            )}
          </h2>

          <div className="oz-wire-collection-subrow">
            <p className="oz-wire-collection-desc">
              {isAr
                ? 'اختار القسم المناسب لستايلك اليومي وتصفح الموديلات المتاحة بخامات ثقيلة ومعاينة قبل الدفع.'
                : 'Pick your category to explore heavyweight silhouettes, everyday essentials, and full inspection before you pay.'}
            </p>
            <span className="oz-wire-diag-arrow" aria-hidden="true">
              <DiagArrow className="w-4 h-4 min-[900px]:w-8 min-[900px]:h-8 stroke-[1.7]" />
            </span>
          </div>
        </div>

        {primaryCategories.length > 0 ? (
          <>
            {/* First 4 categories — exact original staggered notched layout */}
            <div className="oz-wire-grid">
              <div className="oz-wire-col is-a">
                {evenCategories.map(({ category, index }) =>
                  renderCategoryCard(category, index)
                )}
              </div>
              <div className="oz-wire-col is-b">
                {oddCategories.map(({ category, index }) =>
                  renderCategoryCard(category, index)
                )}
              </div>
            </div>

            {/* Extra categories (5+) — varied editorial bento rhythm */}
            {extraBentoRows.length > 0 && (
              <div className="oz-wire-more-cats" aria-label={isAr ? 'المزيد من الأقسام' : 'More categories'}>
                <div className="oz-wire-more-cats-head">
                  <h3 className={`oz-wire-more-cats-title ${isAr ? 'is-ar' : ''}`}>
                    {isAr ? 'أقسام أكثر لاكتشافها' : 'More to explore'}
                  </h3>
                  <span className="oz-wire-more-cats-count tabular-nums">
                    {extraCategories.length}{' '}
                    {isAr ? (extraCategories.length <= 10 ? 'أقسام' : 'قسم') : 'categories'}
                  </span>
                </div>

                <div className="oz-wire-bento-stack">
                  {extraBentoRows.map((row) => {
                    if (row.kind === 'panoramic') {
                      return (
                        <div key={row.key} className="oz-wire-bento-row">
                          {renderWideBannerCard(row.items[0], true)}
                        </div>
                      );
                    }
                    if (row.kind === 'wide-start') {
                      return (
                        <div key={row.key} className="oz-wire-bento-row is-wide-start">
                          {renderWideBannerCard(row.items[0])}
                          {row.items[1] && renderCompactNotchCard(row.items[1])}
                        </div>
                      );
                    }
                    if (row.kind === 'wide-end') {
                      return (
                        <div key={row.key} className="oz-wire-bento-row is-wide-end">
                          {renderCompactNotchCard(row.items[0])}
                          {row.items[1] && renderWideBannerCard(row.items[1])}
                        </div>
                      );
                    }
                    return (
                      <div
                        key={row.key}
                        className={`oz-wire-bento-row is-strip ${row.items.length === 2 ? 'is-two' : ''}`.trim()}
                      >
                        {row.items.map((cat, idx) =>
                          renderHorizontalCatCard(cat, idx % 2 === 0 ? 'dark' : 'stone')
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="oz-wire-grid" aria-busy="true">
            <div className="oz-wire-col is-a">
              {[0, 2].map((idx) => (
                <div
                  key={idx}
                  style={{ order: idx, pointerEvents: 'none' }}
                  className={`oz-wire-card is-col-${(idx % 4) + 1} ${idx === 2 ? 'is-mob-short' : ''}`}
                >
                  <div className="oz-wire-card-panel">
                    <div className="oz-wire-card-shot animate-pulse" />
                    <div className="oz-wire-card-meta">
                      <span className="h-3 w-20 rounded-full bg-black/10 dark:bg-white/10 animate-pulse" />
                      <span className="h-5 w-12 rounded-full bg-black/15 dark:bg-white/15 animate-pulse" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <div className="oz-wire-col is-b">
              {[1, 3].map((idx) => (
                <div
                  key={idx}
                  style={{ order: idx, pointerEvents: 'none' }}
                  className={`oz-wire-card is-col-${(idx % 4) + 1} ${idx === 1 ? 'is-mob-short' : ''}`}
                >
                  <div className="oz-wire-card-panel">
                    <div className="oz-wire-card-shot animate-pulse" />
                    <div className="oz-wire-card-meta">
                      <span className="h-3 w-20 rounded-full bg-black/10 dark:bg-white/10 animate-pulse" />
                      <span className="h-5 w-12 rounded-full bg-black/15 dark:bg-white/15 animate-pulse" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="oz-wire-collection-foot">
          <span className="oz-wire-foot-label">
            {isAr ? 'OUTFIT ZONE · القاهرة' : 'OUTFIT ZONE · CAIRO'}
          </span>
          <button
            type="button"
            className="oz-pill-cta oz-pill-cta--dark"
            onClick={() => onNavigate('/products')}
          >
            <span>{isAr ? 'عرض جميع الموديلات' : 'View all pieces'}</span>
            <span className="oz-pill-cta__circle">
              <ForwardArrow className="w-4 h-4" />
            </span>
          </button>
        </div>
      </section>

      {/* 4. Compact Architectural Brand Statement Band */}
      <section className="oz-wire-statement" aria-label={isAr ? 'معايير المتجر' : 'Store standards'}>
        <div>
          <h2 className={`oz-wire-statement-title ${isAr ? 'is-ar' : ''}`}>
            {isAr ? 'تجربة شراء واضحة ومضمونة' : 'Built for real comfort.'}
          </h2>
          <p className="text-xs sm:text-sm text-[#f6f4ef]/70 mb-5 leading-relaxed max-w-sm">
            {isAr
              ? 'صور حقيقية لنفس القطعة، مقاسات دقيقة، ومعاينة الطلب قبل ما تدفع جنيه واحد.'
              : 'Actual product photography, accurate sizing, and full inspection before you pay.'}
          </p>
          <button
            type="button"
            className="oz-pill-cta oz-pill-cta--light"
            onClick={() => onNavigate('/size-calculator')}
          >
            <span>{isAr ? 'حاسبة المقاسات' : 'Size Calculator'}</span>
            <span className="oz-pill-cta__circle">
              <ForwardArrow className="w-4 h-4" />
            </span>
          </button>
        </div>

        <div className="oz-wire-statement-grid">
          <div className="oz-wire-stat-cell">
            <h3>{isAr ? 'الدفع عند الاستلام' : 'Cash on Delivery'}</h3>
            <p>
              {isAr
                ? 'توصيل لجميع محافظات مصر مع الدفع كاش للمندوب وقت الاستلام.'
                : 'Shipped nationwide across Egypt with cash payment at your door.'}
            </p>
          </div>
          <div className="oz-wire-stat-cell">
            <h3>{isAr ? 'معاينة قبل الدفع' : 'Free Inspection'}</h3>
            <p>
              {isAr
                ? 'افتح الشحنة وتأكد من الخامة والمقاس بنفسك قبل السداد.'
                : 'Open the package and check fabric & fit with the courier first.'}
            </p>
          </div>
          <div className="oz-wire-stat-cell">
            <h3>{isAr ? 'تتبع طلبك على واتساب' : 'Track your order on WhatsApp'}</h3>
            <p>
              {isAr
                ? 'ابعت رقم الطلب على واتساب وهنقولك هو وصل فين.'
                : 'Send your order number on WhatsApp and we will tell you where it is.'}
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};

export default WireHome;
