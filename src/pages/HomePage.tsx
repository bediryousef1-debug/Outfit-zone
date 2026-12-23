import React, { useEffect, useRef, useState } from 'react';
import { Product } from '../types';
import { api } from '../services/api';
import { useStore } from '../context/StoreContext';
import { WireHome } from '../components/home/WireHome';

/**
 * Home page.
 *
 * The composition is the approved render's, built in WireHome. This file owns the
 * live data behind it: the hero slides, the categories, the first products in the
 * store's own order, and the autoplay. Nothing here computes a price.
 */

interface HomePageProps {
  onNavigate: (path: string) => void;
  onSelectProduct: (slug: string) => void;
  cartCount: number;
  onOpenCart: () => void;
}

const FALLBACK_SLIDE = {
  id: 'fallback',
  image_url: '/images/hero_streetwear_editorial_1790342899745.jpg',
  title_line1_ar: 'WEAR IN',
  title_line1_en: 'WEAR IN',
  title_line2_ar: 'THE ZONE',
  title_line2_en: 'THE ZONE',
};

export const HomePage: React.FC<HomePageProps> = ({
  onNavigate,
  onSelectProduct,
  cartCount,
  onOpenCart,
}) => {
  const { categories, heroSlides, content } = useStore();

  const [products, setProducts] = useState<Product[]>([]);
  const [activeSlide, setActiveSlide] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const timerRef = useRef<number | null>(null);

  const slides = (heroSlides && heroSlides.length ? heroSlides : [FALLBACK_SLIDE]) as any[];

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        // The composition shows four pieces, so take the store's own order rather
        // than the featured-only list, which can be shorter than four.
        const page = await api.getProductsPage({ limit: 8 });
        if (!cancelled) setProducts(page.items);
      } catch (err) {
        // The grid stays empty rather than showing a wrong list.
        console.error('Error fetching homepage products:', err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (activeSlide >= slides.length) setActiveSlide(0);
  }, [activeSlide, slides.length]);

  useEffect(() => {
    if (isPaused || slides.length < 2) return;
    timerRef.current = window.setTimeout(() => {
      setActiveSlide((current) => (current + 1) % slides.length);
    }, 7000);
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [activeSlide, isPaused, slides.length]);

  return (
    <div
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      className="w-full max-w-full overflow-x-clip"
    >
      <WireHome
        products={products}
        categories={categories || []}
        slides={slides}
        activeSlide={activeSlide}
        onGoToSlide={(index) => setActiveSlide(index)}
        onNavigate={onNavigate}
        onSelectProduct={onSelectProduct}
        cartCount={cartCount}
        onOpenCart={onOpenCart}
        announcement={content?.announcement_text}
      />
    </div>
  );
};

export default HomePage;
