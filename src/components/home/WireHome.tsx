import React, { useState } from 'react';
import {
  ArrowUpRight,
  ArrowDownRight,
  ArrowDownLeft,
  ArrowLeft,
  ArrowRight,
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
import { useTheme } from '../../context/ThemeContext';
import { formatPrice, getLocalizedProductName } from '../../utils/constants';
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
  const pointerPrice = spotlightProduct
    ? formatPrice(spotlightProduct.price, language)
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

  const renderCategoryCard = (category: Category, index: number) => {
    const name = isAr ? category.name : category.name_en || category.name;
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

  const evenCategories = activeCategories
    .map((category, index) => ({ category, index }))
    .filter(({ index }) => index % 2 === 0);
  const oddCategories = activeCategories
    .map((category, index) => ({ category, index }))
    .filter(({ index }) => index % 2 === 1);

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
          <span className="oz-wire-brand-word">OUTFIT ZONE</span>
          <span className="oz-wire-brand-mark" aria-hidden="true">OZ</span>
        </button>

        <nav className="oz-wire-nav" aria-label={isAr ? 'التنقل الرئيسي' : 'Main navigation'}>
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
            aria-label={isAr ? 'Switch to English' : 'التحويل للعربية'}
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
              className="oz-wire-cta-label hidden min-[900px]:inline"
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
              className="oz-wire-cta-circle hidden min-[900px]:grid"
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
              <span>{isAr ? 'Switch to English' : 'التحويل للعربية'}</span>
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
          fetchPriority="high"
          decoding="async"
          referrerPolicy="no-referrer"
        />
        <div className="oz-wire-hero-scrim" aria-hidden="true" />

        {/* Cutout A + B: Top-left tab (mobile) / inset card + tab (desktop) */}
        <div className="oz-wire-inset-tl-wrap">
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

          <button
            type="button"
            className="oz-wire-step-tab"
            onClick={() => onNavigate('/products?filter=new')}
          >
            <Plus className="w-2.5 h-2.5 sm:w-3 sm:h-3 shrink-0" />
            <span>{isAr ? 'تشكيلة جديدة' : 'NEW'}</span>
          </button>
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
                  {isAr ? cat.name : cat.name_en || cat.name}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Upper-left (mobile) / Mid-left (desktop) editorial description */}
        <p className="oz-wire-hero-desc" dir={isRtl ? 'rtl' : 'ltr'}>
          {heroDesc}
        </p>

        {/* Mid-Right product pointer callout (visible on mobile & desktop) */}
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

        {/* Bottom-Left monumental 2-line display headline + compact mobile CTA pill */}
        <div className="oz-wire-hero-copy" dir={isRtl ? 'rtl' : 'ltr'}>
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
              onClick={() => onNavigate(slide?.button_link || '/products')}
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

      {/* 3. All Categories Showcase (Signature notched cards) */}
      <section className="oz-wire-collection" id="collection">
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

        {activeCategories.length > 0 ? (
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
            <h3>{isAr ? 'استبدال خلال 14 يوم' : '14-Day Exchange'}</h3>
            <p>
              {isAr
                ? 'لو المقاس مش مظبوط، تقدر تستبدله بسهولة خلال 14 يوم.'
                : 'Need another size? Exchange easily within 14 days of delivery.'}
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};

export default WireHome;
