import React, { useEffect, useState } from 'react';
import { Product, Category } from '../../types';
import { useLanguage } from '../../context/LanguageContext';
import { formatPrice, getLocalizedProductName } from '../../utils/constants';
import { getResponsiveImageSrcSet, resolveImageUrl } from '../../utils/imageHelper';
import '../../styles/home-wire.css';

/**
 * The home composition, built to the approved render's own geometry.
 *
 * The markup and the measurements are the render's: a bar that is its own strip,
 * a hero card below it with a gap, the gallery card bitten into the hero's left
 * edge, the A NEW COLLECTION tab with its fillet, the pills clear of the subject,
 * the preview card bitten into the bottom-right corner, then the cream collection
 * band with the four staggered pieces and their notched arrow buttons.
 *
 * What is ours: the photos, the products, the prices exactly as the store gives
 * them, the Arabic, and every link going through the app's router.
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
  description_ar?: string;
  description_en?: string;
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
  announcement?: string;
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
  announcement,
}) => {
  const { language, isRtl, toggleLanguage } = useLanguage();

  const slide = slides[activeSlide] || slides[0];
  const nextSlide = slides.length > 1 ? slides[(activeSlide + 1) % slides.length] : undefined;
  const pieces = products.slice(0, 4);
  const pills = categories.slice(0, 3);

  const heroPhoto = slide?.image_url ? resolveImageUrl(slide.image_url) : '';

  // The frame is landscape and his photos are portrait, so the empty sides are filled
  // with the photo's own studio backdrop: its corner colours as a base, plus a heavily
  // blurred copy of the same photo for texture. The sharp photo is never cropped,
  // stretched or recoloured, and nothing is generated.
  const [edgeFill, setEdgeFill] = useState('');
  useEffect(() => {
    if (!heroPhoto) { setEdgeFill(''); return; }
    let alive = true;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0);
        const raw = (x: number, y: number) => Array.from(ctx.getImageData(x, y, 1, 1).data);
        const mix = (a: number[], b: number[]) =>
          `rgb(${Math.round((a[0] + b[0]) / 2)}, ${Math.round((a[1] + b[1]) / 2)}, ${Math.round((a[2] + b[2]) / 2)})`;
        const top = mix(raw(2, 2), raw(canvas.width - 3, 2));
        const bottom = mix(raw(2, canvas.height - 3), raw(canvas.width - 3, canvas.height - 3));
        if (alive) setEdgeFill(`linear-gradient(180deg, ${top} 0%, ${bottom} 100%)`);
      } catch { if (alive) setEdgeFill(''); }
    };
    img.onerror = () => { if (alive) setEdgeFill(''); };
    img.src = heroPhoto;
    return () => { alive = false; };
  }, [heroPhoto]);

  const galleryPhoto = primaryImage(pieces[0]);
  const previewPhoto = nextSlide?.image_url
    ? resolveImageUrl(nextSlide.image_url)
    : primaryImage(pieces[1]);

  // The display line is the brand line, not the slide's product copy: the render's
  // serif two-liner is part of the composition and a product name would break it.
  const titleLine1 = 'WEAR IN';
  const titleLine2 = 'THE ZONE';
  const localizedSubtitle =
    (language === 'en' ? slide?.subtitle_en : slide?.subtitle_ar) ||
    slide?.subtitle_ar ||
    slide?.subtitle_en ||
    '';

  const navLinks = [
    { label: language === 'en' ? 'Home' : 'الرئيسية', path: '/' },
    { label: language === 'en' ? 'Shop' : 'الموديلات', path: '/products' },
    { label: language === 'en' ? 'The brand' : 'عن البراند', path: '/about' },
    { label: language === 'en' ? 'Track order' : 'تتبع طلبك', path: '/track' },
  ];

  return (
    <div className="ozwire" dir={isRtl ? 'rtl' : 'ltr'}>
      {/* The bar is its own strip with a gap above the hero, not the hero's top edge. */}
      <header className="bar" dir="ltr">
        <span className="wordmark" onClick={() => onNavigate('/')}>OUTFIT ZONE</span>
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
        <div className="shop">
          <a className="shopLabel" onClick={() => onNavigate('/products')} role="button" tabIndex={0}>
            {language === 'en' ? 'Shop collection' : 'تسوّق التشكيلة'}
          </a>
          <button
            type="button"
            className="shopCart"
            onClick={onOpenCart}
            aria-label={language === 'en' ? 'Cart' : 'عربة التسوق'}
          >
            <ArrowIn />
          </button>
        </div>
      </header>

      <section className="hero" dir="ltr" style={{ ["--slide-img" as any]: heroPhoto ? `url("${heroPhoto}")` : undefined, background: edgeFill || undefined } as any}>
        {heroPhoto && (
          <img
            className="photo"
            src={heroPhoto}
            alt={slide?.subtitle_ar || titleLine1}
          />
        )}

        <a className="tab" onClick={() => onNavigate('/products')} role="button" tabIndex={0}>
          <b />
          {language === 'en' ? 'A NEW COLLECTION' : 'تشكيلة جديدة'}
        </a>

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

        <div className="pills" dir="rtl">
          {pills.map((category) => (
            <span key={category.id} onClick={() => onNavigate(`/category/${category.slug}`)} role="button" tabIndex={0}>
              {language === 'en' ? category.name_en || category.name : category.name}
            </span>
          ))}
        </div>

        {/* Mid-left: two small lines of the slide's own copy, as in the render.
            The bars that were here were a placeholder for this, not decoration. */}
        {(slide?.description_ar || slide?.description_en || localizedSubtitle) && (
          <p className="para" dir={isRtl ? 'rtl' : 'ltr'}>
            {language === 'en'
              ? slide?.description_en || localizedSubtitle
              : slide?.description_ar || localizedSubtitle}
          </p>
        )}

        {/* Right of the hero: one line from the store with its rule, not an
            invented price. */}
        {announcement && (
          <div className="hero-meta" dir={isRtl ? 'rtl' : 'ltr'}>
            <span aria-hidden="true" />
            <p>{announcement}</p>
          </div>
        )}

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
            Made for
            <br />
            your space
          </h2>
          <div className="headSide">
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
          <button type="button" className="langFoot" onClick={toggleLanguage}>
            {language === 'en' ? 'العربية' : 'English'}
          </button>
        </div>
      </section>
    </div>
  );
};

export default WireHome;
