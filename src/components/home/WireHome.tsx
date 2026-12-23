import React, { useEffect, useRef, useState } from 'react';
import { Product, Category } from '../../types';
import { useLanguage } from '../../context/LanguageContext';
import { formatPrice, getLocalizedProductName } from '../../utils/constants';
import { getResponsiveImageSrcSet, resolveImageUrl } from '../../utils/imageHelper';
import '../../styles/home-wire.css';

interface HeroSlide { id: string; image_url: string; subtitle_ar?: string; subtitle_en?: string; }
interface WireHomeProps { announcement?: string; products: Product[]; categories: Category[]; slides: HeroSlide[]; activeSlide: number; onGoToSlide: (index: number) => void; onNavigate: (path: string) => void; onSelectProduct: (slug: string) => void; cartCount: number; onOpenCart: () => void; }

const Arrow = ({ external = false }: { external?: boolean }) => <svg viewBox="0 0 24 24" aria-hidden="true">{external ? <path d="M7 17 17 7M9 7h8v8" /> : <path d="M4 12h15M13 6l6 6-6 6" />}</svg>;
const HangerMark = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 7.2a2.1 2.1 0 1 0-2.1-2.1M12 7.2 3.4 13.1a1.4 1.4 0 0 0 .8 2.6h15.6a1.4 1.4 0 0 0 .8-2.6L12 7.2z" /></svg>;
const primaryImage = (product?: Product) => product?.images?.find((img) => img.is_primary)?.image_url || product?.images?.[0]?.image_url || '';

export const WireHome: React.FC<WireHomeProps> = ({ products, categories, slides, activeSlide, onGoToSlide, onNavigate, onSelectProduct, cartCount, onOpenCart }) => {
  const { language, isRtl, toggleLanguage } = useLanguage();
  const [scrollProgress, setScrollProgress] = useState(0);
  const [pointer, setPointer] = useState({ x: 0, y: 0 });
  const heroRef = useRef<HTMLElement>(null);
  const slide = slides[activeSlide] || slides[0];
  const nextSlide = slides.length > 1 ? slides[(activeSlide + 1) % slides.length] : undefined;
  const pieces = products.slice(0, 4);
  const pills = categories.slice(0, 3);
  const heroPhoto = slide?.image_url ? resolveImageUrl(slide.image_url) : '';
  const galleryPhoto = primaryImage(pieces[0]);
  const previewPhoto = nextSlide?.image_url ? resolveImageUrl(nextSlide.image_url) : primaryImage(pieces[1]);

  useEffect(() => {
    const update = () => { const hero = heroRef.current; if (!hero) return; const rect = hero.getBoundingClientRect(); setScrollProgress(Math.min(1, Math.max(0, (window.innerHeight - rect.top) / (window.innerHeight + rect.height)))); };
    update(); window.addEventListener('scroll', update, { passive: true }); window.addEventListener('resize', update);
    return () => { window.removeEventListener('scroll', update); window.removeEventListener('resize', update); };
  }, []);
  const handlePointer = (event: React.PointerEvent<HTMLElement>) => { if (event.pointerType === 'touch') return; const rect = event.currentTarget.getBoundingClientRect(); setPointer({ x: (event.clientX - rect.left) / rect.width - 0.5, y: (event.clientY - rect.top) / rect.height - 0.5 }); };
  const heroStyle = { '--scene-shift': `${pointer.x * -10}px`, '--scene-y': `${scrollProgress * -18 + pointer.y * -6}px`, '--mid-shift': `${pointer.x * 22}px`, '--mid-y': `${scrollProgress * -38 + pointer.y * 10}px`, '--near-shift': `${pointer.x * 34}px`, '--near-y': `${scrollProgress * -70}px` } as React.CSSProperties;

  return <div className="ozwire" dir={isRtl ? 'rtl' : 'ltr'}>
    <header className="bar" dir="ltr">
      <button type="button" className="mark" onClick={() => onNavigate('/')} aria-label="Outfit Zone"><HangerMark /></button>
      <span className="wordmark">OUTFIT ZONE<small>EST. 2025 · EGYPT</small></span>
      <nav className="nav"><button className="on" onClick={() => onNavigate('/')}>{language === 'en' ? 'Home' : 'الرئيسية'}</button><button onClick={() => onNavigate('/products')}>{language === 'en' ? 'Shop' : 'الموديلات'}</button><button onClick={() => onNavigate('/about')}>{language === 'en' ? 'The brand' : 'عن البراند'}</button></nav>
      <button className="shop" onClick={() => onNavigate('/products')}>{language === 'en' ? 'Shop collection' : 'تسوّق التشكيلة'}<i><Arrow /></i></button>
      <button type="button" className="lang" onClick={toggleLanguage} aria-label={language === 'en' ? 'Switch to Arabic' : 'التبديل إلى الإنجليزية'}>{language === 'en' ? 'ع' : 'EN'}</button>
      <button type="button" className="cart" onClick={onOpenCart} aria-label={language === 'en' ? 'Cart' : 'عربة التسوق'}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h2l2.2 10.2a1.6 1.6 0 0 0 1.6 1.3h8.4a1.6 1.6 0 0 0 1.6-1.2L21 8H7" /><circle cx="10" cy="20" r="1.2" /><circle cx="18" cy="20" r="1.2" /></svg>{cartCount > 0 && <b>{cartCount}</b>}</button>
    </header>

    <section ref={heroRef} className="hero" style={heroStyle} onPointerMove={handlePointer} onPointerLeave={() => setPointer({ x: 0, y: 0 })} dir="ltr">
      {heroPhoto && <img className="photo hero-plane scene-plane" src={heroPhoto} alt={slide?.subtitle_ar || 'Outfit Zone streetwear editorial'} />}
      <img className="hero-plane mid-plane" src="/images/parallax-hero-midground.png" alt="" aria-hidden="true" />
      <img className="hero-plane near-plane" src="/images/parallax-hero-near.png" alt="" aria-hidden="true" />
      <div className="hero-grain" aria-hidden="true" />
      <button className="tab" onClick={() => onNavigate('/products')}><b />{language === 'en' ? 'A NEW COLLECTION' : 'تشكيلة جديدة'}</button>
      <button className="gallery" onClick={() => onNavigate('/products')} aria-label={language === 'en' ? 'Explore the collection' : 'تصفح التشكيلة'}>{galleryPhoto && <img src={resolveImageUrl(galleryPhoto)} alt="" />}<span>{language === 'en' ? 'EXPLORE STATEMENT' : 'تصفح التشكيلة'}</span></button>
      <div className="pills" dir="rtl">{pills.map((category) => <button key={category.id} onClick={() => onNavigate(`/category/${category.slug}`)}>{language === 'en' ? category.name_en || category.name : category.name}</button>)}</div>
      <div className="copy"><p className="lead"><b /><b /></p><h1>WEAR IN<br /><em>THE ZONE</em></h1><div className="dots">{slides.map((s, idx) => <button key={s.id} className={idx === activeSlide ? 'on' : undefined} onClick={() => onGoToSlide(idx)} aria-label={`${language === 'en' ? 'Slide' : 'الشريحة'} ${idx + 1}`} />)}</div></div>
      <button className="preview" onClick={() => (nextSlide ? onGoToSlide((activeSlide + 1) % slides.length) : onNavigate('/products'))}>{previewPhoto && <img src={resolveImageUrl(previewPhoto)} alt="" />}<span>{language === 'en' ? 'NEXT DROP' : 'القطعة التالية'}</span><i><Arrow /></i></button>
    </section>

    <section className="collection" id="collection" dir="ltr"><div className="head"><div><span className="eyebrow">01 / THE EDIT</span><h2>Made for<br /><em>your space</em></h2></div><p dir={isRtl ? 'rtl' : 'ltr'}>{isRtl ? 'قطع مختارة بعناية بتجمع بين التصميم الخالد والراحة اليومية والشخصية المميزة.' : 'Thoughtfully made menswear for the way you move through the city.'}</p></div>
      <div className="grid">{pieces.map((product, index) => <article key={product.id} className={`card c${index + 1}`}><button className="inner" onClick={() => onSelectProduct(product.slug)} aria-label={getLocalizedProductName(product, language)}><span className="shot"><img src={resolveImageUrl(primaryImage(product))} srcSet={getResponsiveImageSrcSet(primaryImage(product))} sizes="(min-width: 900px) 25vw, 50vw" alt={getLocalizedProductName(product, language)} /></span><span className="meta"><span className="name" dir="rtl">{getLocalizedProductName(product, language)}</span><span className="price" dir="rtl">{formatPrice(product.price, language)}</span></span></button><button className="go" onClick={() => onSelectProduct(product.slug)} aria-label={language === 'en' ? 'View product' : 'عرض المنتج'}><span><Arrow external /></span></button></article>)}</div>
      <div className="foot"><span>OUTFIT ZONE — CAIRO</span><button onClick={() => onNavigate('/products')}>{language === 'en' ? 'VIEW ALL PIECES' : 'كل القطع'} <Arrow /></button></div>
    </section>
  </div>;
};

export default WireHome;
