import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  Truck,
  Percent,
  Headphones,
  RotateCcw,
  AlertCircle,
  Star,
  Send,
  X,
  Pause,
  Play,
} from 'lucide-react';
import { Product, ProductReview } from '../types';
import { api } from '../services/api';
import { ProductCard } from '../components/product/ProductCard';
import { useStore } from '../context/StoreContext';
import { useTheme } from '../context/ThemeContext';
import { useLanguage } from '../context/LanguageContext';


// Bundled category covers, used when the catalogue row has no image_url.
const CATEGORY_COVERS: Record<string, string> = {
  'box-fit-t-shirts': '/category-covers/box-fit-t-shirts-1200.webp',
  'oversized-t-shirts': '/category-covers/oversized-t-shirts-1200.webp',
  'streetwear-polos': '/category-covers/streetwear-polos-1200.webp',
  'streetwear-shirts': '/category-covers/streetwear-shirts-1200.webp',
};
import { getResponsiveImageSrcSet, resolveImageUrl } from '../utils/imageHelper';
import { ZoneMarquee } from '../motion/ZoneMarquee';
import { HeroWebGLCanvas } from '../components/webgl/HeroWebGLCanvas';
import { SilkField } from '../components/webgl/SilkField';

interface HomePageProps {
  onNavigate: (path: string) => void;
  onSelectProduct: (slug: string) => void;
}

interface HomepageReview extends ProductReview {
  product?: {
    id: string;
    name: string;
    slug: string;
  };
}

function formatCategorySubtitle(nameEn?: string, slug?: string): string {
  if (nameEn && nameEn.trim()) return nameEn.trim();
  if (!slug) return 'Collection';
  return slug
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export const HomePage: React.FC<HomePageProps> = ({
  onNavigate,
  onSelectProduct,
}) => {
  const {
    categories,
    categoriesLoading,
    categoriesError,
    refreshCategories,
    content,
    heroSlides,
    isLoading: storeLoading,
  } = useStore();
  const { isDark } = useTheme();
  const { isRtl, t, language } = useLanguage();

  const [products, setProducts] = useState<Product[]>([]);
  const [reviews, setReviews] = useState<HomepageReview[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [reviewsLoading, setReviewsLoading] = useState(true);
  const [reviewsError, setReviewsError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeSlide, setActiveSlide] = useState(0);
  const [isHoverPaused, setIsHoverPaused] = useState(false);
  // Directional slide choreography: the outgoing composition leaves, then the
  // incoming one mounts and animates in as a single unit (copy + visual), so a
  // slide change reads as motion rather than a cut.
  const [slidePhase, setSlidePhase] = useState<'idle' | 'out' | 'in'>('idle');
  const [slideDir, setSlideDir] = useState<1 | -1>(1);
  const slideTimerRef = useRef<number | null>(null);
  const [isUserPaused, setIsUserPaused] = useState(false);

  // Subtle 3D perspective tilt state for the hero visual frame
  const heroFrameRef = useRef<HTMLDivElement | null>(null);

  const handleFramePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return;
    const frame = heroFrameRef.current;
    if (!frame) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const rect = frame.getBoundingClientRect();
    const x = (e.clientX - rect.left) / Math.max(1, rect.width) - 0.5;
    const y = (e.clientY - rect.top) / Math.max(1, rect.height) - 0.5;
    frame.style.transform = `perspective(1100px) rotateX(${(-y * 5).toFixed(2)}deg) rotateY(${(x * 5).toFixed(2)}deg) scale3d(1.01,1.01,1.01)`;
  };

  const handleFramePointerLeave = () => {
    const frame = heroFrameRef.current;
    if (!frame) return;
    frame.style.transform = '';
  };

  // Hero swipe / drag
  const heroPointerStartX = useRef<number | null>(null);
  const heroPointerStartY = useRef<number | null>(null);
  const heroPointerId = useRef<number | null>(null);
  const heroSwipeDetected = useRef(false);
  const SWIPE_THRESHOLD = 50;

  // Review form
  const [showReviewForm, setShowReviewForm] = useState(false);
  const [reviewName, setReviewName] = useState('');
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewText, setReviewText] = useState('');
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [reviewMessage, setReviewMessage] = useState<string | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);

  const currentSlides = heroSlides
    .filter((slide) => slide.is_active !== false)
    .sort((a, b) => a.sort_order - b.sort_order);

  const currentSlide = currentSlides[activeSlide] || currentSlides[0];
  const nextSlideData =
    currentSlides.length > 1
      ? currentSlides[(activeSlide + 1) % currentSlides.length]
      : null;

  // Preload LCP hero image
  useEffect(() => {
    const firstHeroImage = currentSlides[0]?.image_url;
    if (!firstHeroImage) return;

    const href = resolveImageUrl(firstHeroImage);
    let preload = document.querySelector<HTMLLinkElement>('link[data-oz-hero-preload]');
    if (!preload) {
      preload = document.createElement('link');
      preload.rel = 'preload';
      preload.as = 'image';
      preload.setAttribute('data-oz-hero-preload', 'true');
      document.head.appendChild(preload);
    }
    preload.href = href;
    const heroSrcSet = getResponsiveImageSrcSet(firstHeroImage);
    if (heroSrcSet) {
      preload.setAttribute('imagesrcset', heroSrcSet);
      preload.setAttribute('imagesizes', '(max-width: 639px) 100vw, (max-width: 1023px) 50vw, 600px');
    } else {
      preload.removeAttribute('imagesrcset');
      preload.removeAttribute('imagesizes');
    }
    preload.setAttribute('fetchpriority', 'high');
  }, [currentSlides[0]?.image_url]);

  const rawTag = currentSlide
    ? !isRtl && currentSlide.tag_en
      ? currentSlide.tag_en
      : currentSlide.tag_ar
    : '';
  const localizedTag = (rawTag || '').trim() || 'OUTFIT ZONE · DROP';

  const localizedTitleLine1 = currentSlide
    ? !isRtl && currentSlide.title_line1_en
      ? currentSlide.title_line1_en
      : currentSlide.title_line1_ar
    : '';

  const localizedTitleLine2 = currentSlide
    ? !isRtl && currentSlide.title_line2_en
      ? currentSlide.title_line2_en
      : currentSlide.title_line2_ar
    : '';

  const localizedSubtitle = currentSlide
    ? !isRtl && currentSlide.subtitle_en
      ? currentSlide.subtitle_en
      : currentSlide.subtitle_ar
    : '';

  const localizedDescription = currentSlide
    ? !isRtl && currentSlide.description_en
      ? currentSlide.description_en
      : currentSlide.description_ar
    : '';

  const localizedCta = currentSlide
    ? !isRtl && currentSlide.button_text_en
      ? currentSlide.button_text_en
      : currentSlide.button_text_ar
    : '';

  const localizedBadgeTop = currentSlide
    ? !isRtl && currentSlide.badge_top_en
      ? currentSlide.badge_top_en
      : currentSlide.badge_top_ar
    : '';

  const localizedBadgeBottom = currentSlide
    ? !isRtl && currentSlide.badge_bottom_en
      ? currentSlide.badge_bottom_en
      : currentSlide.badge_bottom_ar
    : '';

  const goToSlide = (target: number, dir: 1 | -1) => {
    if (currentSlides.length <= 1 || target === activeSlide) return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setSlideDir(dir);
    if (slideTimerRef.current) {
      window.clearTimeout(slideTimerRef.current);
      slideTimerRef.current = null;
    }
    if (reduceMotion) {
      setActiveSlide(target);
      setSlidePhase('in');
      slideTimerRef.current = window.setTimeout(() => setSlidePhase('idle'), 240);
      return;
    }
    setSlidePhase('out');
    slideTimerRef.current = window.setTimeout(() => {
      setActiveSlide(target);
      setSlidePhase('in');
      slideTimerRef.current = window.setTimeout(() => setSlidePhase('idle'), 780);
    }, 250);
  };

  useEffect(
    () => () => {
      if (slideTimerRef.current) window.clearTimeout(slideTimerRef.current);
    },
    []
  );

  const nextSlide = () => {
    if (currentSlides.length <= 1) return;
    goToSlide((activeSlide + 1) % currentSlides.length, 1);
  };

  const prevSlide = () => {
    if (currentSlides.length <= 1) return;
    goToSlide((activeSlide - 1 + currentSlides.length) % currentSlides.length, -1);
  };

  const handleHeroPointerDown = (event: React.PointerEvent<HTMLElement>) => {
    if (currentSlides.length <= 1) return;
    const target = event.target as HTMLElement;
    if (target.closest('button, a, input, textarea, select')) {
      heroSwipeDetected.current = false;
      return;
    }
    heroPointerStartX.current = event.clientX;
    heroPointerStartY.current = event.clientY;
    heroPointerId.current = event.pointerId;
    heroSwipeDetected.current = false;
  };

  const handleHeroPointerMove = (event: React.PointerEvent<HTMLElement>) => {
    if (
      heroPointerStartX.current === null ||
      heroPointerStartY.current === null ||
      heroPointerId.current !== event.pointerId
    ) {
      return;
    }
    const deltaX = event.clientX - heroPointerStartX.current;
    const deltaY = event.clientY - heroPointerStartY.current;
    if (Math.abs(deltaY) > Math.abs(deltaX)) return;
    if (Math.abs(deltaX) >= SWIPE_THRESHOLD) {
      heroSwipeDetected.current = true;
      if (isRtl ? deltaX > 0 : deltaX < 0) nextSlide();
      else prevSlide();
      heroPointerStartX.current = null;
      heroPointerStartY.current = null;
    }
  };

  const handleHeroPointerUp = () => {
    heroPointerStartX.current = null;
    heroPointerStartY.current = null;
    heroPointerId.current = null;
  };

  const handleHeroClickCapture = (event: React.MouseEvent<HTMLElement>) => {
    if (heroSwipeDetected.current) {
      event.preventDefault();
      event.stopPropagation();
      heroSwipeDetected.current = false;
    }
  };

  // Autoplay honors hover pause, explicit user pause (WCAG 2.2.2), and reduced motion
  useEffect(() => {
    if (isHoverPaused || isUserPaused || currentSlides.length <= 1) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const interval = setInterval(() => {
      goToSlide((activeSlide + 1) % currentSlides.length, 1);
    }, 6000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHoverPaused, isUserPaused, currentSlides.length, activeSlide]);

  useEffect(() => {
    if (activeSlide >= currentSlides.length) {
      setActiveSlide(0);
    }
  }, [activeSlide, currentSlides.length]);

  const loadProducts = async () => {
    setIsLoading(true);
    setReviewsLoading(true);
    setError(null);
    try {
      const page = await api.getProductsPage({ limit: 8, featured: 'auto' });
      setProducts(page.items);
    } catch (err: any) {
      console.error('Error fetching homepage products:', err);
      setError(err.message || t('home.error_products', 'تعذر تحميل المنتجات حاليًا.'));
      // The last good list stays on screen; an empty array here is what made a
      // dropped request look like a store with nothing in it.
    } finally {
      setIsLoading(false);
    }
  };

  const loadReviews = async () => {
    setReviewsLoading(true);
    setReviewsError(null);
    try {
      const publicReviews = await api.getPublicReviews();
      const productMap = new Map(
        products.map((product) => [
          product.id,
          { id: product.id, name: product.name, slug: product.slug },
        ])
      );
      const homepageReviews: HomepageReview[] = publicReviews
        .map((review) => ({
          ...review,
          product: review.product_id ? productMap.get(review.product_id) : undefined,
        }))
        .slice(0, 6);
      setReviews(homepageReviews);
    } catch (err) {
      console.error('Error fetching homepage reviews:', err);
      setReviewsError(
        err instanceof Error ? err.message : t('home.error_reviews', 'تعذر تحميل آراء العملاء.')
      );
    } finally {
      setReviewsLoading(false);
    }
  };

  useEffect(() => {
    loadProducts();
  }, []);

  useEffect(() => {
    if (!isLoading) loadReviews();
  }, [isLoading, products]);

  const featuredProducts = products.some((p) => p.is_featured)
    ? products.filter((p) => p.is_featured).slice(0, 8)
    : products.slice(0, 8);

  const activeCategories = (categories || []).filter((c) => c.is_active !== false);

  const trustFeatures = [
    {
      id: 'cod',
      title: t('home.trust.cod_title', 'دفع عند الاستلام'),
      subtitle: t('home.trust.cod_subtitle', 'كاش'),
      icon: ShieldCheck,
    },
    {
      id: 'shipping',
      title: t('home.trust.shipping_title', 'شحن سريع'),
      subtitle: t('home.trust.shipping_subtitle', 'لجميع المحافظات'),
      icon: Truck,
    },
    {
      id: 'discounts',
      title: t('home.trust.discounts_title', 'خصومات حصرية'),
      subtitle: t('home.trust.discounts_subtitle', 'ولمدة محدودة'),
      icon: Percent,
    },
    {
      id: 'support',
      title: t('home.trust.support_title', 'دعم العملاء'),
      subtitle: t('home.trust.support_subtitle', 'على مدار الساعة'),
      icon: Headphones,
    },
  ];

  const handleCategoryNavigate = (categoryId: string) => {
    onNavigate(`/products?category=${encodeURIComponent(categoryId)}`);
  };

  const handleReviewProduct = (slug?: string) => {
    if (!slug) return;
    onSelectProduct(slug);
  };

  const openReviewForm = () => {
    setReviewMessage(null);
    setReviewError(null);
    setShowReviewForm(true);
  };

  const closeReviewForm = () => {
    if (reviewSubmitting) return;
    setShowReviewForm(false);
    setReviewError(null);
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    setReviewMessage(null);
    setReviewError(null);

    const cleanName = reviewName.trim();
    const cleanText = reviewText.trim();

    if (!cleanName) {
      setReviewError(t('home.review_name_required', 'من فضلك اكتب اسمك.'));
      return;
    }
    if (cleanName.length < 2) {
      setReviewError(t('home.review_name_short', 'الاسم لازم يكون حرفين على الأقل.'));
      return;
    }
    if (!cleanText) {
      setReviewError(t('home.review_text_required', 'من فضلك اكتب رأيك.'));
      return;
    }
    if (cleanText.length < 5) {
      setReviewError(t('home.review_text_short', 'الرأي لازم يكون 5 حروف على الأقل.'));
      return;
    }
    if (reviewRating < 1 || reviewRating > 5) {
      setReviewError(t('home.review_rating_required', 'من فضلك اختر تقييم من 1 إلى 5 نجوم.'));
      return;
    }

    setReviewSubmitting(true);
    try {
      const result = await api.createProductReview({
        product_id: null,
        customer_name: cleanName,
        rating: reviewRating,
        review_text: cleanText,
      });
      if (!result.success) {
        throw new Error(t('home.error_review', 'تعذر إرسال رأيك حاليًا.'));
      }
      setReviewName('');
      setReviewRating(5);
      setReviewText('');
      setShowReviewForm(false);
      setReviewMessage(
        t('home.review_success', 'شكرًا لرأيك سيتم مراجعته واعتماده قبل ظهوره على الموقع.')
      );
    } catch (err: any) {
      console.error('Error submitting homepage review:', err);
      setReviewError(err.message || t('home.error_review', 'تعذر إرسال رأيك حاليًا.'));
    } finally {
      setReviewSubmitting(false);
    }
  };

  const ForwardArrow = isRtl ? ArrowLeft : ArrowRight;
  const PrevChevron = isRtl ? ChevronRight : ChevronLeft;
  const NextChevron = isRtl ? ChevronLeft : ChevronRight;

  // Smart balanced column grid for featured products (no awkward half-empty desktop row!)
  const featuredGridClass =
    featuredProducts.length === 1
      ? 'grid-cols-1 max-w-sm mx-auto'
      : featuredProducts.length === 2
      ? 'grid-cols-2 max-w-3xl mx-auto'
      : featuredProducts.length === 3
      ? 'grid-cols-2 lg:grid-cols-3'
      : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4';

  // If categories leave 1 orphan card on 4-col grid (e.g. 9 items), make the first card span 2 cols!
  const hasCategoryOrphanOnDesktop = activeCategories.length >= 5 && activeCategories.length % 4 === 1;

  return (
    <div className="oz-home-page w-full max-w-full overflow-x-clip">
      {/* =====================================================================
          1. HERO SECTION — WebGL 3D Liquid-Silk Stage (fits above the fold!)
          ===================================================================== */}
      {storeLoading && !currentSlide && (
        <div
          className={`min-h-[500px] lg:min-h-[540px] flex items-center justify-center ${
            isDark ? 'bg-[#09090b]' : 'bg-[#f7f6f2]'
          }`}
          aria-hidden="true"
        >
          <div className="w-8 h-8 rounded-full border-2 border-[var(--oz-accent)]/30 border-t-[var(--oz-accent)] animate-spin" />
        </div>
      )}

      {currentSlide && (
        <section
          data-oz-motion="hero"
          className="oz-hero-stage relative border-b border-[var(--border-main)]"
          data-slide-phase={slidePhase}
          data-slide-dir={slideDir === 1 ? 'next' : 'prev'}
          onMouseEnter={() => setIsHoverPaused(true)}
          onMouseLeave={() => setIsHoverPaused(false)}
          onPointerDown={handleHeroPointerDown}
          onPointerMove={handleHeroPointerMove}
          onPointerUp={handleHeroPointerUp}
          onPointerCancel={handleHeroPointerUp}
          onClickCapture={handleHeroClickCapture}
          style={
            {
              touchAction: 'pan-y',
              '--oz-slide-sign': `${(isRtl ? -1 : 1) * slideDir}`,
            } as React.CSSProperties
          }
          aria-roledescription="carousel"
          aria-label={
            isRtl ? 'عروض وتشكيلات Outfit Zone' : 'Outfit Zone offers and collections'
          }
        >
          {/* Real-time 3D WebGL sculpted fabric/light backdrop */}
          <HeroWebGLCanvas isDark={isDark} />

          {/* Second WebGL plane: gold ribbon mesh drifting behind the copy */}
          <SilkField
            isDark={isDark}
            variant="mesh"
            intensity={0.9}
            className="z-[1] hidden opacity-70 sm:block"
          />

          {/* Film grain: one inline SVG tile, keeps the large flat areas from banding */}
          <div aria-hidden="true" className="oz-grain pointer-events-none absolute inset-0 z-[2]" />

          {/* Subtle ambient radial grid texture for editorial polish */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-[1] opacity-[0.04]"
            style={{
              backgroundImage: isDark
                ? 'radial-gradient(#ffffff 1px, transparent 1px)'
                : 'radial-gradient(#111114 1px, transparent 1px)',
              backgroundSize: '28px 28px',
            }}
          />

          <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 pt-4 pb-10 sm:py-8 lg:py-10">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-12 items-center">
              {/* Text Column */}
              <div
                key={`copy-${currentSlide.id}`}
                className="lg:col-span-6 lg:pe-6 space-y-4 sm:space-y-5 text-start order-2 lg:order-1 oz-hero-slide-copy"
              >
                {/* Eyebrow & Counter */}
                <div className="flex items-center justify-between gap-4">
                  <div className="inline-flex items-center gap-2.5 oz-accent-pill px-3 py-1 rounded-full">
                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--oz-accent)]" aria-hidden="true" />
                    <span className="font-mono text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.14em]">
                      {localizedTag}
                    </span>
                  </div>

                  <div
                    className={`font-mono-numbers text-xs font-semibold ${
                      isDark ? 'text-neutral-400' : 'text-stone-500'
                    }`}
                    dir="ltr"
                  >
                    <span className={isDark ? 'text-white' : 'text-[#111114]'}>
                      0{activeSlide + 1}
                    </span>
                    <span className="mx-1 opacity-50">/</span>
                    <span>0{currentSlides.length}</span>
                  </div>
                </div>

                {/* Headline & Subtitle */}
                <div className="space-y-2">
                  <h1
                    // The headline is two spans, so its text content runs the
                    // two lines together; the label gives assistive tech the
                    // sentence with the space it is meant to have.
                    aria-label={`${localizedTitleLine1} ${localizedTitleLine2 || ''}`.trim()}
                    className={`font-syne text-[2.6rem] sm:text-5xl lg:text-[4.1rem] xl:text-[4.6rem] font-black tracking-[-0.035em] leading-[0.95] text-balance ${
                      isDark ? 'text-white' : 'text-[#111114]'
                    }`}
                  >
                    <span className="block">{localizedTitleLine1}</span>
                    {localizedTitleLine2 && (
                      <span className="oz-hero-outline block mt-0.5">
                        {localizedTitleLine2}
                      </span>
                    )}
                  </h1>

                  {localizedSubtitle && (
                    <h2
                      className={`text-lg sm:text-2xl font-extrabold leading-snug text-balance ${
                        isDark ? 'text-neutral-200' : 'text-stone-800'
                      }`}
                    >
                      {localizedSubtitle}
                    </h2>
                  )}
                </div>

                {localizedDescription && (
                  <p
                    className={`text-sm sm:text-[15px] leading-relaxed max-w-lg ${
                      isDark ? 'text-neutral-300' : 'text-stone-600'
                    }`}
                  >
                    {localizedDescription}
                  </p>
                )}

                {/* Primary & Secondary CTAs */}
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => onNavigate(currentSlide.button_link)}
                    className={`oz-btn-press group py-3 px-7 rounded-full font-extrabold text-sm flex items-center justify-center gap-2.5 shadow-lg cursor-pointer ${
                      isDark
                        ? 'bg-[var(--oz-accent)] text-[#111114] hover:brightness-110 shadow-black/40'
                        : 'bg-[#111114] text-white hover:bg-stone-800 shadow-black/15'
                    }`}
                  >
                    <span>{localizedCta}</span>
                    <ForwardArrow className="w-4 h-4 transition-transform group-hover:-translate-x-0.5 rtl:group-hover:-translate-x-0.5 ltr:group-hover:translate-x-0.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigate('/products')}
                    className={`oz-btn-press py-3 px-6 rounded-full font-bold text-sm border backdrop-blur-sm cursor-pointer ${
                      isDark
                        ? 'border-white/18 bg-white/6 text-white hover:bg-white/12'
                        : 'border-black/15 bg-white/80 text-[#111114] hover:bg-white'
                    }`}
                  >
                    {language === 'en' ? 'Shop All' : 'كل الموديلات'}
                  </button>
                </div>

                {/* Carousel Controls + WCAG 2.2.2 Play/Pause Button */}
                {currentSlides.length > 1 && (
                  <div
                    className={`flex items-center justify-between gap-4 pt-4 border-t max-w-lg ${
                      isDark ? 'border-white/10' : 'border-black/10'
                    }`}
                  >
                    <div
                      className="flex items-center"
                      role="tablist"
                      aria-label={isRtl ? 'شرائح السلايدر' : 'Slider slides'}
                    >
                      {currentSlides.map((slide, idx) => {
                        const isActive = activeSlide === idx;
                        const slideTitle =
                          !isRtl && slide.title_line1_en
                            ? slide.title_line1_en
                            : slide.title_line1_ar;

                        return (
                          <button
                            key={slide.id}
                            type="button"
                            onClick={() => goToSlide(idx, idx > activeSlide ? 1 : -1)}
                            role="tab"
                            aria-selected={isActive}
                            aria-label={
                              isRtl
                                ? `الشريحة ${idx + 1}: ${slideTitle}`
                                : `Slide ${idx + 1}: ${slideTitle}`
                            }
                            className="min-h-[44px] min-w-[36px] inline-flex items-center justify-center cursor-pointer"
                          >
                            <span
                              aria-hidden="true"
                              className={`relative block h-1.5 overflow-hidden rounded-full transition-all duration-300 ${
                                isActive
                                  ? 'w-8 bg-[var(--oz-accent)]'
                                  : isDark
                                  ? 'w-2.5 bg-white/25 hover:bg-white/50'
                                  : 'w-2.5 bg-black/20 hover:bg-black/45'
                              }`}
                            >
                              {isActive && !isUserPaused && !isHoverPaused && (
                                <span className="oz-hero-dot-progress" aria-hidden="true" />
                              )}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setIsUserPaused((prev) => !prev)}
                        aria-label={
                          isUserPaused
                            ? isRtl
                              ? 'تشغيل التبديل التلقائي'
                              : 'Resume autoplay'
                            : isRtl
                            ? 'إيقاف التبديل التلقائي مؤقتًا'
                            : 'Pause autoplay'
                        }
                        className={`w-9 h-9 rounded-full flex items-center justify-center border transition-colors cursor-pointer ${
                          isDark
                            ? 'border-white/15 bg-white/5 text-neutral-200 hover:border-[var(--oz-accent-border)] hover:text-[var(--oz-accent)]'
                            : 'border-black/15 bg-white/80 text-stone-700 hover:border-[var(--oz-accent-border)] hover:text-[var(--oz-accent)]'
                        }`}
                      >
                        {isUserPaused ? (
                          <Play className="w-3.5 h-3.5" />
                        ) : (
                          <Pause className="w-3.5 h-3.5" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={prevSlide}
                        aria-label={isRtl ? 'الشريحة السابقة' : 'Previous slide'}
                        className={`w-9 h-9 rounded-full flex items-center justify-center border transition-colors cursor-pointer ${
                          isDark
                            ? 'border-white/15 bg-white/5 text-white hover:bg-white hover:text-black'
                            : 'border-black/15 bg-white/80 text-[#111114] hover:bg-[#111114] hover:text-white'
                        }`}
                      >
                        <PrevChevron className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={nextSlide}
                        aria-label={isRtl ? 'الشريحة التالية' : 'Next slide'}
                        className={`w-9 h-9 rounded-full flex items-center justify-center border transition-colors cursor-pointer ${
                          isDark
                            ? 'border-white/15 bg-white/5 text-white hover:bg-white hover:text-black'
                            : 'border-black/15 bg-white/80 text-[#111114] hover:bg-[#111114] hover:text-white'
                        }`}
                      >
                        <NextChevron className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* 3D Tilt Visual Showcase Card */}
              <div
                key={`visual-${currentSlide.id}`}
                className="lg:col-span-6 relative order-1 lg:order-2 lg:-ms-14 xl:-ms-20 lg:z-20 oz-hero-slide-visual"
              >
                {currentSlides.length > 1 && nextSlideData && (
                  <button
                    type="button"
                    onClick={nextSlide}
                    className={`absolute -bottom-5 start-5 z-30 hidden lg:flex items-center gap-3 rounded-2xl border p-2.5 pe-3 backdrop-blur-xl transition-transform hover:-translate-y-0.5 cursor-pointer ${
                      isDark
                        ? 'border-white/12 bg-[#111116]/85 shadow-2xl shadow-black/50'
                        : 'border-black/10 bg-white/90 shadow-xl shadow-black/10'
                    }`}
                    aria-label={
                      isRtl ? 'الشريحة التالية' : 'Next slide'
                    }
                  >
                    <img
                      src={resolveImageUrl(nextSlideData.image_url)}
                      alt=""
                      aria-hidden="true"
                      className="h-14 w-14 rounded-xl object-cover"
                      loading="lazy"
                      decoding="async"
                    />
                    <span className="text-start leading-tight">
                      <span className="block font-mono text-[9px] font-bold uppercase tracking-[0.18em] text-[var(--oz-accent)]">
                        {isRtl ? 'التالي' : 'NEXT'}
                      </span>
                      <span
                        className={`block text-xs font-bold ${
                          isDark ? 'text-white' : 'text-[#111114]'
                        }`}
                      >
                        {!isRtl && nextSlideData.title_line1_en
                          ? nextSlideData.title_line1_en
                          : nextSlideData.title_line1_ar}
                      </span>
                    </span>
                    <span
                      className={`flex h-7 w-7 items-center justify-center rounded-full ${
                        isDark ? 'bg-white/10 text-white' : 'bg-black/8 text-[#111114]'
                      }`}
                    >
                      <ForwardArrow className="h-3.5 w-3.5" />
                    </span>
                  </button>
                )}
                <div
                  ref={heroFrameRef}
                  onPointerMove={handleFramePointerMove}
                  onPointerLeave={handleFramePointerLeave}
                  onClick={() => onNavigate(currentSlide.button_link)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onNavigate(currentSlide.button_link);
                    }
                  }}
                  aria-label={isRtl ? `عرض ${localizedSubtitle}` : `View ${localizedSubtitle}`}
                  className={`oz-hero-3d-frame group relative -mx-4 w-[calc(100%+2rem)] sm:mx-auto sm:w-full sm:max-w-[560px] lg:max-w-none aspect-[4/5] sm:aspect-[5/4] lg:aspect-[5/4] max-h-[520px] sm:max-h-[400px] lg:max-h-[470px] rounded-none sm:rounded-3xl overflow-hidden border-x-0 border-y sm:border shadow-2xl cursor-pointer ${
                    isDark
                      ? 'bg-[#121216] border-white/15 hover:border-[var(--oz-accent-border)] shadow-black/60'
                      : 'bg-white border-black/10 hover:border-[var(--oz-accent-border)] shadow-black/15'
                  }`}
                >
                  <img
                    src={resolveImageUrl(currentSlide.image_url)}
                    srcSet={getResponsiveImageSrcSet(currentSlide.image_url)}
                    sizes="(max-width: 639px) 100vw, (max-width: 1023px) 560px, 600px"
                    alt={localizedSubtitle || localizedTitleLine1}
                    className="oz-hero-image w-full h-full object-cover object-center transition-transform duration-700 ease-out group-hover:scale-[1.04]"
                    width={1200}
                    height={960}
                    loading="eager"
                    fetchPriority="high"
                    decoding="async"
                    draggable={false}
                  />

                  {/* Editorial vignette gradient for crisp badge legibility */}
                  <div
                    className="absolute inset-0 pointer-events-none bg-gradient-to-t from-black/65 via-black/10 to-black/20"
                    aria-hidden="true"
                  />

                  {/* Corner editorial crop ticks */}
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-4 start-4 w-5 h-5 border-t-2 border-s-2 border-[var(--oz-accent-dark)]/80 rounded-ts-sm"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute bottom-4 end-4 w-5 h-5 border-b-2 border-e-2 border-[var(--oz-accent-dark)]/80 rounded-be-sm"
                  />

                  {localizedBadgeTop && (
                    <div className="absolute top-5 end-5 pointer-events-none select-none">
                      <span className="inline-block px-3 py-1 rounded-full bg-black/55 backdrop-blur-md border border-white/20 text-[11px] font-mono font-bold tracking-wider text-white">
                        {localizedBadgeTop}
                      </span>
                    </div>
                  )}

                  {localizedBadgeBottom && (
                    <div className="absolute bottom-5 start-5 pointer-events-none select-none text-start">
                      <span className="text-[11px] sm:text-xs font-mono font-bold uppercase tracking-[0.18em] text-white/95 drop-shadow">
                        {localizedBadgeBottom}
                      </span>
                      <div className="w-8 h-[2px] bg-[var(--oz-accent-dark)] mt-1.5" />
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Sleek Accent Marquee */}
      <ZoneMarquee />

      <div className="space-y-20 sm:space-y-28 pt-12 sm:pt-16 pb-10">
        {/* =====================================================================
            2. TRUST FEATURES
            ===================================================================== */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6">
          <div
            data-reveal
            className={`grid grid-cols-2 md:grid-cols-4 gap-y-7 gap-x-4 border-y py-7 ${
              isDark
                ? 'border-white/10 text-white'
                : 'border-black/10 text-[#111114]'
            }`}
          >
            {trustFeatures.map((feat) => {
              const Icon = feat.icon;
              return (
                <div
                  key={feat.id}
                  className="flex items-start gap-3 px-1 text-start"
                >
                  <Icon className="w-4 h-4 mt-0.5 shrink-0 text-[var(--oz-accent)] stroke-[1.6]" />
                  <div className="min-w-0">
                    <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] mb-1">
                      {feat.title}
                    </p>
                    <p
                      className={`text-[11px] leading-snug ${
                        isDark ? 'text-neutral-400' : 'text-stone-500'
                      }`}
                    >
                      {feat.subtitle}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* =====================================================================
            3. CATEGORIES GRID (Zero orphan cards, clean titles, RTL arrows)
            ===================================================================== */}
        {(activeCategories.length > 0 || categoriesLoading || categoriesError) && (
          <section className="oz-cv-section max-w-7xl mx-auto px-4 sm:px-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
              <div className="text-start">
                <span className="oz-accent-text oz-eyebrow font-mono text-[11px] font-bold uppercase tracking-[0.18em] block mb-1.5">
                  {language === 'en' ? 'EXPLORE' : 'تصفح الأقسام'}
                </span>
                <h2
                  className={`text-[1.75rem] sm:text-[2.15rem] font-black tracking-[-0.025em] leading-[1.1] ${
                    isDark ? 'text-white' : 'text-[#111114]'
                  }`}
                >
                  {t('home.categories_title', 'تسوق حسب الفئة')}
                </h2>
              </div>

              <button
                type="button"
                onClick={() => onNavigate('/products')}
                className={`text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer self-start sm:self-auto ${
                  isDark
                    ? 'text-neutral-300 hover:text-[var(--oz-accent)]'
                    : 'text-stone-600 hover:text-[var(--oz-accent)]'
                }`}
              >
                <span>{t('home.view_all_products', 'عرض جميع المنتجات')}</span>
                <ForwardArrow className="w-3.5 h-3.5" />
              </button>
            </div>

            {activeCategories.length === 0 ? (
              categoriesLoading ? (
                // The band keeps its shape while the list is on its way, so a
                // slow phone shows a loading grid instead of an empty store.
                <div
                  className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-5"
                  aria-busy="true"
                  aria-label={language === 'en' ? 'Loading categories' : 'جاري تحميل الأقسام'}
                >
                  {[0, 1, 2, 3].map((n) => (
                    <div
                      key={n}
                      className={`rounded-2xl overflow-hidden border ${
                        isDark ? 'bg-[#121216] border-white/10' : 'bg-white border-black/8'
                      }`}
                    >
                      <div
                        className={`aspect-[3/4.1] sm:aspect-[4/4.8] animate-pulse ${
                          isDark ? 'bg-[#18181f]' : 'bg-[#efede7]'
                        }`}
                      />
                      <div className="p-3.5 sm:p-4 space-y-2">
                        <div
                          className={`h-3 w-2/3 rounded animate-pulse ${
                            isDark ? 'bg-white/10' : 'bg-black/10'
                          }`}
                        />
                        <div
                          className={`h-2 w-1/3 rounded animate-pulse ${
                            isDark ? 'bg-white/5' : 'bg-black/5'
                          }`}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div
                  className={`rounded-2xl border p-6 text-center ${
                    isDark ? 'border-white/10 bg-[#121216]' : 'border-black/8 bg-white'
                  }`}
                >
                  <p
                    className={`text-sm font-bold ${
                      isDark ? 'text-white' : 'text-[#111114]'
                    }`}
                  >
                    {language === 'en'
                      ? 'The categories did not load'
                      : 'الأقسام مجتش'}
                  </p>
                  <p className="text-xs text-neutral-400 mt-1 mb-4">
                    {language === 'en'
                      ? 'The connection dropped while they were loading.'
                      : 'النت قطع وهي بتتحمل.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => void refreshCategories()}
                    className={`inline-flex items-center gap-2 py-2.5 px-5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                      isDark
                        ? 'bg-white text-black hover:bg-neutral-200'
                        : 'bg-black text-white hover:bg-neutral-800'
                    }`}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{language === 'en' ? 'Try again' : 'حاول تاني'}</span>
                  </button>
                </div>
              )
            ) : (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-5" data-reveal>
              {activeCategories.map((cat, idx) => {
                // A category row can exist without a photo of its own. Fall
                // back to the bundled cover so the grid is never four empty
                // boxes; the -1200/-640 pair feeds the srcset below.
                const categoryImage = cat.image_url
                  ? resolveImageUrl(cat.image_url)
                  : CATEGORY_COVERS[cat.slug] ?? null;
                const localizedCategoryName =
                  language === 'en' ? cat.name_en || cat.name : cat.name;
                const cleanSubtitle =
                  language === 'en'
                    ? t('home.browse_category', 'Browse')
                    : formatCategorySubtitle(cat.name_en, cat.slug);
                const isWideFeature = hasCategoryOrphanOnDesktop && idx === 0;

                return (
                  <div
                    key={cat.id}
                    data-tilt-surface
                    data-tilt-max="6"
                    onClick={() => handleCategoryNavigate(cat.id)}
                    className={`oz-tilt group cursor-pointer oz-card-hover rounded-2xl overflow-hidden border flex flex-col ${
                      isWideFeature ? 'lg:col-span-2' : ''
                    } ${
                      isDark
                        ? 'bg-[#121216] border-white/10 hover:border-[var(--oz-accent-border)]'
                        : 'bg-white border-black/8 hover:border-[var(--oz-accent-border)]'
                    }`}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleCategoryNavigate(cat.id);
                      }
                    }}
                    aria-label={`${t('home.browse_category', 'تصفح الفئة')} ${localizedCategoryName}`}
                  >
                    <div
                      className={`relative w-full overflow-hidden ${
                        isWideFeature
                          ? 'aspect-[3/4.1] sm:aspect-[4/4.8] lg:aspect-[16/9.6]'
                          : 'aspect-[3/4.1] sm:aspect-[4/4.8]'
                      } ${isDark ? 'bg-[#18181f]' : 'bg-[#efede7]'}`}
                    >
                      {categoryImage ? (
                        <img
                          src={categoryImage}
                          srcSet={getResponsiveImageSrcSet(categoryImage)}
                          sizes={
                            isWideFeature
                              ? '(max-width: 1023px) 100vw, 50vw'
                              : '(max-width: 639px) 50vw, 25vw'
                          }
                          alt={localizedCategoryName}
                          className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-500 ease-out"
                          loading="lazy"
                          decoding="async"
                        />
                      ) : (
                        <div
                          className={`w-full h-full ${
                            isDark
                              ? 'bg-gradient-to-br from-[#1b1b22] via-[#141419] to-[#0d0d11]'
                              : 'bg-gradient-to-br from-[#eeece6] via-[#e6e3da] to-[#dcd8ce]'
                          }`}
                        />
                      )}
                      <div
                        className="absolute inset-0 bg-gradient-to-t from-black/25 via-transparent to-transparent pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-300"
                        aria-hidden="true"
                      />
                    </div>

                    <div className="p-3.5 sm:p-4 flex flex-col items-stretch gap-3">
                      <div className="text-start min-w-0">
                        <h3
                          className={`text-[12.5px] sm:text-base font-extrabold leading-snug whitespace-nowrap overflow-hidden text-ellipsis transition-colors ${
                            isDark
                              ? 'text-white group-hover:text-[var(--oz-accent)]'
                              : 'text-[#111114] group-hover:text-[var(--oz-accent)]'
                          }`}
                        >
                          {localizedCategoryName}
                        </h3>
                        {/* The English subtitle is a desktop flourish; on a
                            phone it only produced clipped Latin fragments. */}
                        <span
                          className={`hidden sm:block text-[11px] font-medium mt-0.5 line-clamp-1 ${
                            isDark ? 'text-neutral-400' : 'text-stone-500'
                          }`}
                        >
                          {cleanSubtitle}
                        </span>
                      </div>

                      <div
                        className={`self-end shrink-0 w-9 h-9 rounded-full flex items-center justify-center transition-all duration-200 ${
                          isDark
                            ? 'bg-white/6 text-white group-hover:bg-[var(--oz-accent)] group-hover:text-[#111114]'
                            : 'bg-[#f3f1eb] text-[#111114] group-hover:bg-[#111114] group-hover:text-white'
                        }`}
                      >
                        <ForwardArrow className="w-4 h-4" />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            )}
          </section>
        )}

        {/* =====================================================================
            4. FEATURED PRODUCTS (Balanced grid — zero empty half-row!)
            ===================================================================== */}
        <section className="oz-cv-section max-w-7xl mx-auto px-4 sm:px-6">
          <div className="flex items-end justify-between gap-4 mb-8">
            <div className="text-start">
              <span className="oz-accent-text oz-eyebrow font-mono text-[11px] font-bold uppercase tracking-[0.18em] block mb-1.5">
                {t('home.latest_collection', 'أحدث التشكيلات')}
              </span>
              <h2
                className={`text-2xl sm:text-3xl font-black tracking-tight ${
                  isDark ? 'text-white' : 'text-[#111114]'
                }`}
              >
                {t('home.most_requested', 'الموديلات الأكثر طلباً')}
              </h2>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('/products')}
              className={`text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
                isDark
                  ? 'text-neutral-300 hover:text-[var(--oz-accent)]'
                  : 'text-stone-600 hover:text-[var(--oz-accent)]'
              }`}
            >
              <span>{t('home.view_all_products', 'عرض جميع المنتجات')}</span>
              <ForwardArrow className="w-3.5 h-3.5" />
            </button>
          </div>

          {isLoading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-5" data-reveal>
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className={`aspect-[3/4] rounded-2xl animate-pulse ${
                    isDark ? 'bg-white/6' : 'bg-black/6'
                  }`}
                />
              ))}
            </div>
          ) : error ? (
            <div
              className={`p-8 rounded-2xl border text-center space-y-3 ${
                isDark ? 'bg-[#121216] border-white/10' : 'bg-white border-black/10'
              }`}
            >
              <AlertCircle className="w-8 h-8 text-neutral-400 mx-auto" />
              <p className="text-sm text-neutral-400">{error}</p>
              <button
                type="button"
                onClick={loadProducts}
                className="inline-flex items-center gap-2 py-2.5 px-5 oz-accent-bg rounded-full text-xs font-bold cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{t('home.retry', 'إعادة المحاولة')}</span>
              </button>
            </div>
          ) : featuredProducts.length === 0 ? (
            <div
              className={`p-8 rounded-2xl border text-center text-sm ${
                isDark
                  ? 'bg-[#121216] border-white/10 text-neutral-400'
                  : 'bg-white border-black/10 text-stone-500'
              }`}
            >
              {t('home.no_products', 'لا توجد منتجات متاحة حاليًا.')}
            </div>
          ) : (
            // On a phone the featured shelf is one row of two: fewer pieces,
            // each one bigger, instead of a four-up wall.
            <div className={`grid gap-3.5 sm:gap-5 ${featuredGridClass} [&>*:nth-child(n+3)]:hidden sm:[&>*:nth-child(n+3)]:block`}>
              {featuredProducts.map((product, idx) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  onSelect={(slug) => onSelectProduct(slug)}
                  priority={idx < 2}
                />
              ))}
            </div>
          )}
        </section>

        {/* =====================================================================
            5. EDITORIAL BRAND BANNER
            ===================================================================== */}
        <section className="oz-cv-section max-w-7xl mx-auto px-4 sm:px-6">
          <div className="relative rounded-3xl overflow-hidden border border-white/10 bg-[#0d0d11] text-white p-6 sm:p-10 lg:p-14" data-reveal>
            {/* Ambient 3D dust field keeps the editorial band from reading flat */}
            <SilkField isDark variant="mesh" intensity={0.75} className="opacity-80" />
            {/* Warm bronze ambient light corner */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 -end-24 w-96 h-96 rounded-full"
              style={{
                background:
                  'radial-gradient(circle, rgba(216,174,115,0.22) 0%, transparent 65%)',
              }}
            />
            <div className="relative z-10 grid grid-cols-1 md:grid-cols-12 gap-8 lg:gap-12 items-center">
              <div className="md:col-span-5 space-y-4 text-start">
                <div className="inline-flex items-center gap-2.5 text-[11px] font-mono font-bold tracking-[0.2em] uppercase text-[#d8ae73]">
                  <span className="w-8 h-[1px] bg-[#d8ae73]" aria-hidden="true" />
                  <span>OUTFIT ZONE</span>
                </div>

                <div className="space-y-1">
                  <p className="text-sm sm:text-base text-neutral-300 font-medium">
                    {language === 'en'
                      ? content?.editorial_subtitle_en || '...More Than Just Clothes'
                      : content?.editorial_subtitle_ar || '...مش مجرد لبس'}
                  </p>
                  <h3 className="text-3xl sm:text-5xl font-black tracking-tight leading-tight text-white">
                    {language === 'en'
                      ? content?.editorial_title_en || 'It is a Presence'
                      : content?.editorial_title_ar || 'ده حضور'}
                  </h3>
                </div>

                <p className="text-sm text-neutral-300 max-w-md leading-relaxed">
                  {language === 'en'
                    ? content?.editorial_description_en ||
                      'Designs that reflect your modern taste, with refined details and premium cotton fabrics made for every moment.'
                    : content?.editorial_description_ar ||
                      'تصاميم تعكس ذوقك العصري، بتفاصيل راقية وخامات قطنية فاخرة تناسب كل لحظة في يومك.'}
                </p>

                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => onNavigate('/about')}
                    className="oz-btn-press py-3 px-7 rounded-full bg-[#d8ae73] text-[#111114] font-extrabold text-sm hover:brightness-110 inline-flex items-center gap-2 cursor-pointer shadow-lg shadow-black/40"
                  >
                    <span>
                      {language === 'en'
                        ? content?.editorial_button_text_en || 'Discover More'
                        : content?.editorial_button_text_ar || 'اكتشف المزيد'}
                    </span>
                    <ForwardArrow className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="md:col-span-7 relative flex justify-center md:justify-stretch">
                <div className="relative w-full max-w-sm md:max-w-none aspect-[4/5] rounded-2xl overflow-hidden border border-white/20 shadow-2xl bg-black ring-1 ring-inset ring-white/10">
                  <img
                    src={resolveImageUrl(
                      content?.editorial_image_url ||
                        '/images/editorial/brand-banner-1200.webp'
                    )}
                    srcSet={getResponsiveImageSrcSet(
                      content?.editorial_image_url ||
                        '/images/editorial/brand-banner-1200.webp'
                    )}
                    sizes="(max-width: 415px) calc(100vw - 48px), 384px"
                    alt={
                      language === 'en'
                        ? content?.editorial_title_en || 'Streetwear Detail'
                        : content?.editorial_title_ar || 'تفاصيل ستايل'
                    }
                    className="w-full h-full object-cover object-center opacity-95"
                    loading="lazy"
                    decoding="async"
                  />
                  <div className="absolute bottom-4 start-4 px-3 py-1.5 rounded-lg bg-black/75 backdrop-blur-md border border-[#d8ae73]/40 font-syne font-black tracking-[0.2em] text-xs text-white">
                    OUTFIT ZONE
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* =====================================================================
            6. CUSTOMER REVIEWS
            ===================================================================== */}
        {(reviewsLoading || reviewsError || reviews.length > 0) && (
          <section className="oz-cv-section max-w-7xl mx-auto px-4 sm:px-6">
            <div data-reveal className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-8">
              <div className="text-start">
                <span className="oz-accent-text oz-eyebrow font-mono text-[11px] font-bold uppercase tracking-[0.18em] block mb-1.5">
                  {t('home.reviews_title', 'آراء عملائنا')}
                </span>
                <h2
                  className={`text-[1.75rem] sm:text-[2.15rem] font-black tracking-[-0.025em] leading-[1.1] ${
                    isDark ? 'text-white' : 'text-[#111114]'
                  }`}
                >
                  {t('home.reviews_subtitle', 'تجارب حقيقية من عملائنا')}
                </h2>
              </div>

              {!showReviewForm && (
                <button
                  type="button"
                  onClick={openReviewForm}
                  className="oz-btn-press inline-flex items-center justify-center gap-2 py-2.5 px-6 rounded-full oz-accent-bg font-bold text-sm cursor-pointer self-start sm:self-auto"
                >
                  <Star className="w-4 h-4" />
                  <span>{t('home.share_review', 'شاركنا رأيك')}</span>
                </button>
              )}
            </div>

            {reviewsLoading && reviews.length === 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-5" aria-busy="true">
                {[0, 1, 2].map((n) => (
                  <div
                    key={n}
                    className={`h-40 rounded-2xl animate-pulse ${
                      isDark ? 'bg-[#121216]' : 'bg-white border border-black/5'
                    }`}
                  />
                ))}
              </div>
            )}

            {!reviewsLoading && reviewsError && reviews.length === 0 && (
              <div
                className={`rounded-2xl border p-6 text-center ${
                  isDark ? 'bg-[#121216] border-white/10' : 'bg-white border-black/10'
                }`}
              >
                <p className={`text-sm font-bold ${isDark ? 'text-white' : 'text-[#111114]'}`}>
                  {t('home.reviews_failed', 'الآراء مجتش')}
                </p>
                <p className="text-xs text-neutral-400 mt-1 mb-4">
                  {t('home.reviews_failed_hint', 'النت قطع وهي بتتحمل.')}
                </p>
                <button
                  type="button"
                  onClick={() => void loadReviews()}
                  className={`inline-flex items-center gap-2 py-2.5 px-5 rounded-lg text-xs font-bold cursor-pointer ${
                    isDark ? 'bg-white text-black hover:bg-neutral-200' : 'bg-black text-white hover:bg-neutral-800'
                  }`}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{t('home.retry', 'إعادة المحاولة')}</span>
                </button>
              </div>
            )}

            {reviewMessage && (
              <div
                className={`mb-6 rounded-2xl border p-4 text-sm text-start ${
                  isDark
                    ? 'bg-[#121216] border-[var(--oz-accent-border)] text-neutral-100'
                    : 'bg-white border-[var(--oz-accent-border)] text-stone-800'
                }`}
              >
                {reviewMessage}
              </div>
            )}

            {showReviewForm && (
              <div
                className={`mb-8 rounded-3xl border p-5 sm:p-7 ${
                  isDark ? 'bg-[#121216] border-white/10' : 'bg-white border-black/10 shadow-sm'
                }`}
              >
                <div className="flex items-center justify-between gap-4 mb-6">
                  <div className="text-start">
                    <h3 className={`text-lg font-black ${isDark ? 'text-white' : 'text-[#111114]'}`}>
                      {t('home.review_form_title', 'شاركنا تجربتك')}
                    </h3>
                    <p className={`text-xs mt-1 ${isDark ? 'text-neutral-400' : 'text-stone-500'}`}>
                      {t('home.review_form_desc', 'رأيك يهمنا ويساعد عملاءنا يعرفوا تجربتك.')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={closeReviewForm}
                    disabled={reviewSubmitting}
                    aria-label={t('home.close_review', 'إغلاق نموذج الرأي')}
                    className={`w-9 h-9 rounded-full flex items-center justify-center border cursor-pointer ${
                      isDark
                        ? 'border-white/12 text-neutral-300 hover:bg-white/10'
                        : 'border-black/12 text-stone-600 hover:bg-black/5'
                    }`}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <form onSubmit={handleSubmitReview} className="space-y-5">
                  <div>
                    <label className={`block text-sm font-bold mb-2 ${isDark ? 'text-white' : 'text-[#111114]'}`}>
                      {t('home.name', 'الاسم')}
                    </label>
                    <input
                      type="text"
                      value={reviewName}
                      onChange={(e) => setReviewName(e.target.value)}
                      placeholder={t('home.name_placeholder', 'اكتب اسمك')}
                      maxLength={100}
                      disabled={reviewSubmitting}
                      className={`w-full rounded-xl border px-4 py-3 text-sm outline-none transition-colors ${
                        isDark
                          ? 'bg-black/40 border-white/12 text-white placeholder:text-neutral-500 focus:border-[var(--oz-accent)]'
                          : 'bg-[#f7f6f2] border-black/12 text-[#111114] placeholder:text-stone-500 focus:border-[var(--oz-accent)]'
                      }`}
                    />
                  </div>

                  <div>
                    <label className={`block text-sm font-bold mb-2 ${isDark ? 'text-white' : 'text-[#111114]'}`}>
                      {t('home.rating', 'تقييمك')}
                    </label>
                    <div className="flex items-center gap-1" dir="ltr">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => setReviewRating(star)}
                          disabled={reviewSubmitting}
                          aria-label={t('home.rating_aria', 'تقييم {star} من 5').replace('{star}', String(star))}
                          className="p-1 cursor-pointer transition-transform hover:scale-110"
                        >
                          <Star
                            className={`w-7 h-7 ${
                              star <= reviewRating
                                ? 'fill-[var(--oz-accent)] text-[var(--oz-accent)]'
                                : isDark
                                ? 'text-neutral-700'
                                : 'text-stone-300'
                            }`}
                          />
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className={`block text-sm font-bold mb-2 ${isDark ? 'text-white' : 'text-[#111114]'}`}>
                      {t('home.review', 'رأيك')}
                    </label>
                    <textarea
                      value={reviewText}
                      onChange={(e) => setReviewText(e.target.value)}
                      placeholder={t('home.review_placeholder', 'اكتب تجربتك مع Outfit Zone...')}
                      maxLength={1000}
                      rows={4}
                      disabled={reviewSubmitting}
                      className={`w-full rounded-xl border px-4 py-3 text-sm outline-none resize-none transition-colors ${
                        isDark
                          ? 'bg-black/40 border-white/12 text-white placeholder:text-neutral-500 focus:border-[var(--oz-accent)]'
                          : 'bg-[#f7f6f2] border-black/12 text-[#111114] placeholder:text-stone-500 focus:border-[var(--oz-accent)]'
                      }`}
                    />
                    <div className="text-[10px] text-neutral-400 mt-1 text-end">
                      {reviewText.length}/1000
                    </div>
                  </div>

                  {reviewError && (
                    <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-500 dark:text-red-300">
                      {reviewError}
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row gap-3 sm:justify-end">
                    <button
                      type="button"
                      onClick={closeReviewForm}
                      disabled={reviewSubmitting}
                      className={`py-2.5 px-6 rounded-full border font-bold text-sm cursor-pointer ${
                        isDark
                          ? 'border-white/15 text-neutral-300 hover:bg-white/6'
                          : 'border-black/15 text-stone-700 hover:bg-black/5'
                      }`}
                    >
                      {t('home.cancel', 'إلغاء')}
                    </button>
                    <button
                      type="submit"
                      disabled={reviewSubmitting}
                      className="py-2.5 px-7 rounded-full oz-accent-bg font-bold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                    >
                      <Send className="w-4 h-4" />
                      <span>
                        {reviewSubmitting
                          ? t('home.submitting', 'جاري الإرسال...')
                          : t('home.submit_review', 'إرسال رأيي')}
                      </span>
                    </button>
                  </div>
                </form>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5" data-reveal>
              {reviews.map((review) => {
                const productSlug = review.product?.slug;
                return (
                  <article
                    key={review.id}
                    onClick={() => handleReviewProduct(productSlug)}
                    className={`group oz-card-hover rounded-2xl border p-5 flex flex-col justify-between ${
                      productSlug ? 'cursor-pointer' : ''
                    } ${
                      isDark
                        ? 'bg-[#121216] border-white/10 hover:border-[var(--oz-accent-border)]'
                        : 'bg-white border-black/8 hover:border-[var(--oz-accent-border)]'
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-0.5 mb-3.5" dir="ltr">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <Star
                            key={star}
                            className={`w-4 h-4 ${
                              star <= Number(review.rating)
                                ? 'fill-[var(--oz-accent)] text-[var(--oz-accent)]'
                                : isDark
                                ? 'text-neutral-700'
                                : 'text-stone-300'
                            }`}
                          />
                        ))}
                      </div>
                      <p
                        className={`text-sm leading-7 ${
                          isDark ? 'text-neutral-200' : 'text-stone-700'
                        }`}
                      >
                        "{review.review_text}"
                      </p>
                    </div>

                    <div
                      className={`mt-5 pt-4 border-t flex items-center justify-between gap-3 ${
                        isDark ? 'border-white/8' : 'border-black/6'
                      }`}
                    >
                      <div className="text-start min-w-0">
                        <p className={`text-sm font-bold truncate ${isDark ? 'text-white' : 'text-[#111114]'}`}>
                          {review.customer_name}
                        </p>
                        {review.product?.name && (
                          <p className="text-[11px] text-neutral-400 truncate mt-0.5">
                            {review.product.name}
                          </p>
                        )}
                      </div>
                      {productSlug && (
                        <div
                          className={`shrink-0 w-8 h-8 rounded-full flex items-center justify-center transition-colors ${
                            isDark
                              ? 'bg-white/6 text-white group-hover:bg-[var(--oz-accent)] group-hover:text-[#111114]'
                              : 'bg-[#f3f1eb] text-[#111114] group-hover:bg-[#111114] group-hover:text-white'
                          }`}
                        >
                          <ForwardArrow className="w-3.5 h-3.5" />
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
