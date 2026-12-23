import React from 'react';
import { Product, Category } from '../../types';
import { useLanguage } from '../../context/LanguageContext';
import { formatPrice, getLocalizedProductName } from '../../utils/constants';
import { getResponsiveImageSrcSet, resolveImageUrl } from '../../utils/imageHelper';
import '../../styles/home-wire.css';

/**
 * The home composition, built to the approved render's own geometry.
 *
 * The bar is its own strip with a bite cut into its right end and the Shop button
 * seated in that bite. Below it the hero card: the gallery card in the top-left
 * corner with the A NEW COLLECTION tab beside it, the three pills seated in a cut
 * at the top-right corner, the two lead lines at the left-middle, the display line
 * bottom-left and the preview card floating in a cut 20px in from the bottom-right.
 * Then the cream collection band: the section title, the four staggered pieces with
 * a cut for the arrow button at the top-right and a cut for the price pill at the
 * bottom-right, the name at the bottom-left.
 *
 * What is ours: the photos, the products, the prices exactly as the store gives
 * them, the Arabic, and every link going through the app's router.
 *
 * Layout is LTR throughout; only the Arabic copy carries dir="rtl".
 */

interface HeroSlide {
  id: string;
  image_url: string;
  title_line1_ar?: string;
  title_line1_en?: string;
  title_line2_ar?: string;
  title_line2_en?: string;
  subtitle_ar?: string;
  subtitle_en?: string;
}

interface WireHomeProps {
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

const HangerMark = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 7.2a2.1 2.1 0 1 0-2.1-2.1" />
    <path d="M12 7.2 3.4 13.1a1.4 1.4 0 0 0 .8 2.6h15.6a1.4 1.4 0 0 0 .8-2.6L12 7.2z" />
  </svg>
);

const ArrowIn = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M5 12h13M13 6l6 6-6 6" />
  </svg>
);

const ArrowOut = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M7 17 17 7M9 7h8v8" />
  </svg>
);

const primaryImage = (product?: Product) =>
  product?.images?.find((img) => img.is_primary)?.image_url ||
  product?.images?.[0]?.image_url ||
  '';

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

  const slide = slides[activeSlide] || slides[0];
  const nextSlide = slides.length > 1 ? slides[(activeSlide + 1) % slides.length] : undefined;
  const pieces = products.slice(0, 4);
  const pills = categories.slice(0, 3);

  const heroPhoto = slide?.image_url ? resolveImageUrl(slide.image_url) : '';
  const galleryPhoto = primaryImage(pieces[0]);
  const previewPhoto = nextSlide?.image_url
    ? resolveImageUrl(nextSlide.image_url)
    : primaryImage(pieces[1]);

  // The display line is the brand line, not the slide's product copy: the render's
  // serif two-liner is part of the composition and a product name would break it.
  const titleLine1 = 'WEAR IN';
  const titleLine2 = 'THE ZONE';

  const navLinks = [
    { label: language === 'en' ? 'Home' : 'الرئيسية', path: '/' },
    { label: language === 'en' ? 'Shop' : 'الموديلات', path: '/products' },
    { label: language === 'en' ? 'The brand' : 'عن البراند', path: '/about' },
    { label: language === 'en' ? 'Track order' : 'تتبع طلبك', path: '/track' },
  ];

  return (
    <div className="ozwire" dir="ltr">
      {/* The bar is its own strip, with a bite cut into its right end and the Shop
          button seated in it. The round logo steps out on the phone so nothing
          crowds the strip. */}
      <header className="bar" dir="ltr">
        <button type="button" className="mark" onClick={() => onNavigate('/')} aria-label="Outfit Zone">
          <HangerMark />
        </button>
        <span className="wordmark">
          OUTFIT ZONE
          <small>EST. 2025 · EGYPT</small>
        </span>
        <nav className="nav">
          {navLinks.map((link, i) => (
            <a
              key={link.path}
              className={i === 0 ? 'on' : undefined}
              onClick={() => onNavigate(link.path)}
              role="button"
              tabIndex={0}
            >
              {link.label}
            </a>
          ))}
        </nav>
        <button
          type="button"
          className="lang"
          onClick={toggleLanguage}
          aria-label={language === 'en' ? 'Switch to Arabic' : 'التبديل إلى الإنجليزية'}
        >
          {language === 'en' ? 'ع' : 'EN'}
        </button>
        <button type="button" className="cart" onClick={onOpenCart} aria-label={language === 'en' ? 'Cart' : 'عربة التسوق'}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 5h2l2.2 10.2a1.6 1.6 0 0 0 1.6 1.3h8.4a1.6 1.6 0 0 0 1.6-1.2L21 8H7" />
            <circle cx="10" cy="20" r="1.2" />
            <circle cx="18" cy="20" r="1.2" />
          </svg>
          {cartCount > 0 && <b>{cartCount}</b>}
        </button>
        <a className="shop" onClick={() => onNavigate('/products')} role="button" tabIndex={0}>
          <span dir={isRtl ? 'rtl' : 'ltr'}>{language === 'en' ? 'Shop' : 'تسوّق'}</span>
          <i>
            <ArrowIn />
          </i>
        </a>
      </header>

      <section className="hero" dir="ltr">
        {heroPhoto && (
          <img
            className="photo"
            src={heroPhoto}
            alt={slide?.subtitle_ar || titleLine1}
          />
        )}

        {/* Gallery card in the corner, the tab beside it rather than above it. */}
        <a
          className="gallery"
          onClick={() => onNavigate('/products')}
          role="button"
          tabIndex={0}
          aria-label={language === 'en' ? 'Explore the collection' : 'تصفح التشكيلة'}
        >
          {galleryPhoto && <img src={resolveImageUrl(galleryPhoto)} alt="" />}
          <span>{language === 'en' ? 'EXPLORE STATEMENT' : 'تصفح التشكيلة'}</span>
        </a>

        <a className="tab" onClick={() => onNavigate('/products')} role="button" tabIndex={0}>
          <b />
          {language === 'en' ? 'A NEW COLLECTION' : 'تشكيلة جديدة'}
        </a>

        <div className="pills" dir="rtl">
          {pills.map((category) => (
            <span key={category.id} onClick={() => onNavigate(`/category/${category.slug}`)} role="button" tabIndex={0}>
              {language === 'en' ? category.name_en || category.name : category.name}
            </span>
          ))}
        </div>

        {/* The two lead lines, at the left-middle of the hero. */}
        <p className="lead" dir="rtl">
          <span>ستريت وير رجالي</span>
          <span>معمول في مصر</span>
        </p>

        <div className="copy">
          <h1>
            {titleLine1}
            <br />
            <em>{titleLine2}</em>
          </h1>
          {slides.length > 1 && (
            <div className="dots">
              {slides.map((s, idx) => (
                <i
                  key={s.id}
                  className={idx === activeSlide ? 'on' : undefined}
                  onClick={() => onGoToSlide(idx)}
                  role="button"
                  tabIndex={0}
                  aria-label={`${language === 'en' ? 'Slide' : 'الشريحة'} ${idx + 1}`}
                />
              ))}
            </div>
          )}
        </div>

        <a
          className="preview"
          onClick={() => (nextSlide ? onGoToSlide((activeSlide + 1) % slides.length) : onNavigate('/products'))}
          role="button"
          tabIndex={0}
        >
          {previewPhoto && <img src={resolveImageUrl(previewPhoto)} alt="" />}
          <div className="row" dir="ltr">
            <span>{language === 'en' ? 'EXPLORE ALL' : 'تصفح الكل'}</span>
            <i>
              <ArrowIn />
            </i>
          </div>
        </a>
      </section>

      <section className="collection" id="collection" dir="ltr">
        <div className="head">
          <h2>
            Pick your
            <br />
            <em>zone</em>
          </h2>
          <span className="head-ar" dir="rtl">قطع تتلبس كل يوم</span>
          <svg viewBox="0 0 80 60" aria-hidden="true">
            <path d="M6 10c14 2 30 8 40 22 5 7 7 14 6 20" />
            <path d="M44 50l8 4 3-9" />
          </svg>
          <p dir={isRtl ? 'rtl' : 'ltr'}>
            {isRtl
              ? 'قطع مختارة بعناية بتجمع بين التصميم الخالد والراحة اليومية والشخصية المميزة.'
              : 'Discover thoughtfully crafted menswear that brings together timeless design, everyday comfort and distinctive character.'}
          </p>
        </div>

        <div className="grid">
          {pieces.map((product, index) => (
            <article key={product.id} className={`card c${index + 1}`}>
              <div className="inner">
                <a
                  className="shot"
                  onClick={() => onSelectProduct(product.slug)}
                  role="button"
                  tabIndex={0}
                >
                  <img
                    src={resolveImageUrl(primaryImage(product))}
                    srcSet={getResponsiveImageSrcSet(primaryImage(product))}
                    sizes="(min-width: 900px) 25vw, 50vw"
                    alt={getLocalizedProductName(product, language)}
                  />
                </a>
                <div className="meta" dir="ltr">
                  <span className="name" dir="rtl">
                    {getLocalizedProductName(product, language)}
                  </span>
                  {/* The price is the store's number, presented, never recomputed. */}
                  <span className="price" dir="rtl">
                    {formatPrice(product.price, language)}
                  </span>
                </div>
              </div>
              <button
                className="go"
                aria-label={language === 'en' ? 'View product' : 'عرض المنتج'}
                onClick={() => onSelectProduct(product.slug)}
              >
                <span>
                  <ArrowOut />
                </span>
              </button>
            </article>
          ))}
        </div>

        <div className="foot">
          <span>OUTFIT ZONE — CAIRO</span>
          <span>{language === 'en' ? 'FREE SHIPPING OVER 1500 EGP' : 'شحن مجاني فوق ١٥٠٠ جنيه'}</span>
        </div>
      </section>
    </div>
  );
};

export default WireHome;
