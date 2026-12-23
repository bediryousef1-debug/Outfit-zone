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
import { HomePieceCard } from '../components/home/HomePieceCard';
import { OutfitZoneLogo } from '../components/common/OutfitZoneLogo';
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
  const heroImgRef = useRef<HTMLImageElement | null>(null);

  // The card is wide, and the slide photos are not all the same shape: the
  // editorial shots are portrait, the product shots are square. Anchoring every
  // photo the same way cuts the model's head off on the tall ones, so the anchor
  // follows the photo's own proportions. Portrait: top-anchored, head kept in.
  // Landscape or square: near centre, so the product stays whole.
  const anchorHeroImage = (img: HTMLImageElement | null) => {
    if (!img || !img.naturalWidth || !img.naturalHeight) return;
    const ratio = img.naturalWidth / img.naturalHeight;
    img.style.objectPosition = ratio < 1.05 ? '50% 0%' : '50% 45%';
  };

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

  // A cached image can finish loading before React attaches onLoad, so re-check
  // on every slide change as well.
  useEffect(() => {
    anchorHeroImage(heroImgRef.current);
  }, [currentSlide?.id]);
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

  // The live catalogue only marks a couple of pieces as featured, and a row of
  // two leaves half the band empty. The row is filled from the rest of the
  // catalogue, featured first, so it always reads as a spread. Nothing about a
  // product changes here; this only decides which pieces are shown.
  const collectionPieces = (() => {
    const featured = featuredProducts.slice(0, 4);
    if (featured.length >= 4) return featured;
    const seen = new Set(featured.map((product) => product.id));
    const fill = products.filter((product) => !seen.has(product.id)).slice(0, 4 - featured.length);
    return [...featured, ...fill];
  })();

  // The live catalogue marks very few pieces as featured, so the row has to look
  // finished with two pieces as well as with four. The cards take a share of the
  // width that matches how many are there, and a short row is narrowed and
  // centred so it reads as a spread rather than as a half-empty shelf.
  const PIECE_SPAN =
    collectionPieces.length <= 2
      ? 'lg:col-span-6'
      : collectionPieces.length === 3
      ? 'lg:col-span-4'
      : 'lg:col-span-3';
  const PIECE_ROW_WIDTH =
    collectionPieces.length <= 2 ? 'lg:max-w-[820px] lg:mx-auto' : '';

  // The collection row is deliberately uneven: each piece sits at a different
  // height so the row reads as a spread rather than as a shelf of tiles.
  const STAGGER_OFFSETS = [
    '',
    'mt-6 sm:mt-10 lg:mt-16 lg:max-w-[92%]',
    'lg:mt-6',
    'mt-6 sm:mt-10 lg:mt-24 lg:max-w-[94%]',
  ];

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
          id="oz-hero"
          data-oz-motion="hero"
          className="oz-hero-stage relative bg-[#f4f1ea] px-3 pb-3 pt-3 sm:px-5 sm:pb-5 sm:pt-5 lg:px-8 lg:pb-8 lg:pt-8"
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
          {/* The photograph lives inside a rounded card inset from the page, not
              edge to edge. That inset and the corner radius are most of why the
              reference reads the way it does. */}
          <div
            ref={heroFrameRef}
            onPointerMove={handleFramePointerMove}
            onPointerLeave={handleFramePointerLeave}
            className="oz-hero-card relative mx-auto w-full overflow-hidden rounded-[26px] bg-[#0f0f11] aspect-[0.82/1] sm:aspect-[4/3] lg:aspect-[1.55/1] lg:max-h-[calc(100svh-186px)] sm:rounded-[34px] lg:rounded-[42px]"
          >
            {/* Below lg the card is nearly the photo's own shape, so the photo
                fills it. From lg the card is wide and the photo is its own
                portrait piece inside it: whole garment, its own outline, with a
                bite cut out of its corner so it reads as a separate block that
                completes the card instead of a backdrop printed on. */}
            <img
              key={`hero-img-sm-${currentSlide.id}`}
              src={resolveImageUrl(currentSlide.image_url)}
              srcSet={getResponsiveImageSrcSet(currentSlide.image_url)}
              sizes="100vw"
              alt={localizedSubtitle || localizedTitleLine1}
              className="oz-hero-image absolute inset-0 h-full w-full object-cover object-[50%_18%] lg:hidden"
              ref={heroImgRef}
              onLoad={(e) => anchorHeroImage(e.currentTarget)}
              width={1200}
              height={960}
              loading="eager"
              fetchPriority="high"
              decoding="async"
              draggable={false}
            />
            <div
              aria-hidden="true"
              className="oz-hero-panel absolute right-[4.5%] top-1/2 hidden h-[88%] aspect-[3/4] -translate-y-1/2 lg:block"
            >
              <div className="relative h-full w-full overflow-hidden rounded-[30px] shadow-[0_30px_80px_rgba(0,0,0,0.45)] ring-1 ring-white/12">
                <img
                  key={`hero-img-lg-${currentSlide.id}`}
                  src={resolveImageUrl(currentSlide.image_url)}
                  srcSet={getResponsiveImageSrcSet(currentSlide.image_url)}
                  sizes="60vw"
                  alt=""
                  aria-hidden="true"
                  className="h-full w-full object-cover"
                  loading="eager"
                  fetchPriority="high"
                  decoding="async"
                  draggable={false}
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/45 to-transparent"
                />
              </div>
              {/* The bite: the card's own field cutting a quarter out of the
                  panel's corner, so the two pieces interlock instead of sitting
                  side by side. */}
              <span
                aria-hidden="true"
                className="absolute -left-[46px] -top-[46px] h-[92px] w-[92px] rounded-full bg-[#0f0f11]"
              />
            </div>
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-black/35 lg:hidden"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-[radial-gradient(ellipse_at_55%_25%,transparent_38%,rgba(0,0,0,0.42)_100%)] lg:hidden"
            />

            {/* A rounded bar inside the card's top edge: wordmark at the left,
                links centred, one light pill at the right. Physical left/right
                only, so Arabic inside it can never move it. */}
            <div
              dir="ltr"
              className="absolute left-[0.7%] right-[0.7%] top-[1%] z-30 flex items-center justify-between gap-3 rounded-[12px] bg-black/45 px-3 py-2 ring-1 ring-white/15 lg:bg-white/[0.07] backdrop-blur-md sm:px-4"
            >
              <button
                type="button"
                onClick={() => onNavigate('/')}
                className="flex shrink-0 items-center cursor-pointer"
                aria-label="Outfit Zone"
              >
                <OutfitZoneLogo
                  variant="lockup"
                  appearance="on-dark"
                  className="h-7 w-auto sm:h-8"
                />
              </button>

              <nav className="hidden items-center gap-5 md:flex" aria-label={isRtl ? 'روابط' : 'Links'}>
                {[
                  { label: language === 'en' ? 'Models' : 'الموديلات', path: '/products' },
                  { label: language === 'en' ? 'The brand' : 'عن البراند', path: '/about' },
                  { label: language === 'en' ? 'Track order' : 'تتبع طلبك', path: '/track' },
                ].map((link) => (
                  <button
                    key={link.path}
                    type="button"
                    onClick={() => onNavigate(link.path)}
                    dir="rtl"
                    className="text-[11px] font-semibold text-white/75 transition-colors hover:text-white cursor-pointer"
                  >
                    {link.label}
                  </button>
                ))}
              </nav>

              <button
                type="button"
                onClick={() => onNavigate('/products')}
                dir="rtl"
                className="shrink-0 rounded-full bg-[#f4f1ea] px-3.5 py-1.5 text-[11px] font-bold text-[#14140f] transition-colors hover:bg-[var(--oz-accent)] cursor-pointer sm:px-4"
              >
                {language === 'en' ? 'Shop collection' : 'تسوّق التشكيلة'}
              </button>
            </div>

            {/* Top left, under the bar: a square product thumbnail with its
                caption underneath. A product, not a person. */}
            <button
              type="button"
              onClick={() => onNavigate('/products')}
              dir="ltr"
              className="absolute left-[0.7%] top-[10.3%] z-20 flex h-[26.4%] w-[15.3%] flex-col overflow-hidden rounded-[12px] border border-white/12 bg-black/50 p-1.5 backdrop-blur-md cursor-pointer text-left"
              aria-label={language === 'en' ? 'Explore the collection' : 'تصفح التشكيلة'}
            >
              <img
                src={resolveImageUrl(currentSlide.image_url)}
                alt=""
                aria-hidden="true"
                className="min-h-0 w-full flex-1 rounded-[8px] object-cover"
                loading="lazy"
                decoding="async"
              />
              <span
                dir="rtl"
                className="mt-1.5 block truncate text-[10px] font-semibold text-white/85"
              >
                {language === 'en' ? 'Explore collection' : 'تصفح التشكيلة'}
              </span>
            </button>

            {/* Beside it, same row: the new-collection tab. Its notch cuts
                inward where it meets the thumbnail, so the two read as one
                outline instead of two chips stacked. */}
            <button
              type="button"
              onClick={() => onNavigate('/products')}
              dir="rtl"
              className="absolute left-[16.5%] top-[10.3%] z-20 hidden h-[6.9%] w-[15.6%] items-center justify-center rounded-[16px] border border-white/20 bg-black/40 text-[10px] font-bold text-white backdrop-blur-md transition-colors hover:bg-black/60 cursor-pointer sm:flex"
              style={{
                WebkitMaskImage:
                  'radial-gradient(circle 16px at 0% 100%, transparent 97%, #000 100%)',
                maskImage:
                  'radial-gradient(circle 16px at 0% 100%, transparent 97%, #000 100%)',
              }}
            >
              {language === 'en' ? '+ NEW COLLECTION' : '+ تشكيلة جديدة'}
            </button>

            {/* Three outlined category pills at the top right. */}
            {activeCategories.length > 0 && (
              <div
                dir="ltr"
                className="absolute right-[1.7%] top-[10.3%] z-20 hidden h-[6.9%] items-center gap-2 lg:flex"
              >
                {activeCategories.slice(0, 3).map((category) => (
                  <button
                    key={category.id}
                    type="button"
                    onClick={() => onNavigate(`/category/${category.slug}`)}
                    dir="rtl"
                    className="flex h-full items-center rounded-full border border-white/30 bg-black/25 px-3 text-[10px] font-semibold text-white/90 backdrop-blur-sm transition-colors hover:bg-white/15 cursor-pointer"
                  >
                    {language === 'en'
                      ? category.name_en || category.name
                      : category.name}
                  </button>
                ))}
              </div>
            )}

            {/* The paragraph mid left, Arabic right-aligned inside its own box. */}
            {(localizedDescription || localizedSubtitle) && (
              <p
                dir="rtl"
                className="absolute left-[2.8%] top-[70%] z-20 hidden w-[26%] text-right text-[11px] leading-relaxed text-white/70 sm:block lg:text-xs"
              >
                {localizedDescription || localizedSubtitle}
              </p>
            )}

            {/* A hairline label mid right: free shipping over 1999 EGP. */}
            <div
              dir="rtl"
              className="absolute left-[2.8%] top-[86%] z-20 hidden items-center gap-2 rounded-full bg-black/35 px-3 py-1 backdrop-blur-sm lg:flex"
            >
              <span className="text-[10px] font-semibold text-white/75">
                {language === 'en' ? 'Free shipping over 1999 EGP' : 'شحن مجاني فوق ١٩٩٩ جنيه'}
              </span>
              <span aria-hidden="true" className="h-px w-10 bg-white/35" />
              <ForwardArrow className="h-3 w-3 shrink-0 text-white/70" />
            </div>

            {/* The headline, flush to the bottom edge at the left. */}
            <div className="absolute bottom-0 left-[2%] z-20 pb-3 lg:bottom-auto lg:top-[40%] lg:w-[31%] lg:pb-0">
              <h1
                key={`copy-${currentSlide.id}`}
                dir="ltr"
                aria-label={`${localizedTitleLine1} ${localizedTitleLine2 || ''}`.trim()}
                className="oz-hero-slide-copy oz-display text-left text-[2.6rem] leading-[0.94] text-white [text-shadow:0_2px_24px_rgba(0,0,0,0.55)] sm:text-[3.8rem] lg:text-[5.2rem]"
              >
                <span className="block">{localizedTitleLine1}</span>
                {localizedTitleLine2 && (
                  <span className="block">{localizedTitleLine2}</span>
                )}
              </h1>
            </div>

            {/* Chrome reduced to small dots. */}
            {currentSlides.length > 1 && (
              <div
                dir="ltr"
                className="absolute bottom-3 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1.5 sm:bottom-5"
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
                      className="inline-flex h-6 w-4 items-center justify-center cursor-pointer"
                    >
                      <span
                        aria-hidden="true"
                        className={`block h-1 rounded-full transition-all duration-300 ${
                          isActive ? 'w-4 bg-white' : 'w-1 bg-white/40 hover:bg-white/70'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            )}

            {/* The inner card at the bottom right: flush into the corner,
                rounded on its bottom corners only, a product photo and a
                small caption. */}
            <button
              type="button"
              onClick={nextSlideData ? nextSlide : () => onNavigate('/products')}
              dir="ltr"
              aria-label={isRtl ? 'الشريحة التالية' : 'Next slide'}
              className="absolute bottom-0 right-0 z-40 hidden h-[26.9%] w-[14.7%] flex-col overflow-hidden rounded-b-[14px] bg-[#f6f3ec] p-1.5 text-left cursor-pointer sm:flex"
            >
              <img
                src={resolveImageUrl(
                  nextSlideData ? nextSlideData.image_url : currentSlide.image_url
                )}
                alt=""
                aria-hidden="true"
                className="min-h-0 w-full flex-1 rounded-[8px] object-cover"
                loading="lazy"
                decoding="async"
              />
              <span
                dir="rtl"
                className="mt-1.5 block truncate text-[10px] font-bold text-[#14140f]"
              >
                {language === 'en' ? 'Explore all' : 'تصفح الكل'}
              </span>
            </button>
          </div>

        </section>
      )}

      {/* =====================================================================
          2. COLLECTION BAND — the light half of the reference: a centred
          statement over plain ground, then the pieces staggered across the
          row at different heights. His own cards, his own prices.
          ===================================================================== */}
      <section
        id="oz-collection"
        data-oz-motion="collection"
        aria-labelledby="oz-collection-heading"
        className="relative w-full overflow-hidden bg-[#f2ede3] text-[#14140f]"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(120% 78% at 50% 0%, rgba(255,255,255,0.85), rgba(242,237,227,0) 62%)',
          }}
        />

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 pt-14 pb-16 sm:pt-20 sm:pb-24">
          <div className="relative max-w-[36rem] mx-auto text-center" data-reveal>
            <span className="font-mono text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.22em] text-[#8a6a1f] block mb-4">
              {language === 'en' ? 'THE COLLECTION' : 'التشكيلة'}
            </span>
            <h2
              id="oz-collection-heading"
              className="text-[2rem] leading-[1.05] sm:text-[3rem] lg:text-[3.5rem] font-light tracking-[-0.03em] text-[#14140f]"
            >
              <span className="block">
                {language === 'en' ? 'Everyday pieces,' : 'قطع تُلبس'}
              </span>
              <span className="block">
                {language === 'en' ? 'made to be worn.' : 'كل يوم.'}
              </span>
            </h2>
            <p dir="rtl" className="mt-3 text-[13.5px] leading-relaxed text-[#4b463b] sm:mt-5 sm:text-[15px] lg:hidden">
              {language === 'en'
                ? 'Heavy cotton and wide cuts, built for daily wear. Pick your size — cash on delivery across Egypt.'
                : 'قطن ثقيل وقصّات واسعة، معمولة للّبس اليومي. اختار مقاسك، والدفع عند الاستلام داخل مصر.'}
            </p>
            <button
              type="button"
              onClick={() => onNavigate('/products')}
              aria-label={
                language === 'en' ? 'Browse the collection' : 'تصفح التشكيلة كاملة'
              }
              className="mt-5 inline-flex h-12 w-12 items-center justify-center rounded-full bg-[#14140f] text-[#f2ede3] transition-colors cursor-pointer hover:bg-[var(--oz-accent)] hover:text-[#14140f] sm:mt-7 sm:h-14 sm:w-14 lg:hidden"
            >
              <ForwardArrow className="h-5 w-5" />
            </button>

            {/* On a wide screen the short paragraph and its arrow sit beside
                the heading, placed absolutely so they cannot move it. */}
            <div
              dir="rtl"
              className="mt-8 hidden items-start justify-center gap-4 text-right lg:flex"
            >
              <p className="text-[15px] leading-relaxed text-[#4b463b]">
                {language === 'en'
                  ? 'Heavy cotton and wide cuts, built for daily wear. Pick your size, cash on delivery across Egypt.'
                  : 'قطن ثقيل وقصّات واسعة، معمولة للّبس اليومي. اختار مقاسك، والدفع عند الاستلام داخل مصر.'}
              </p>
              <button
                type="button"
                onClick={() => onNavigate('/products')}
                aria-label={
                  language === 'en' ? 'Browse the collection' : 'تصفح التشكيلة كاملة'
                }
                className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#14140f] text-[#f2ede3] transition-colors cursor-pointer hover:bg-[var(--oz-accent)] hover:text-[#14140f]"
              >
                <ForwardArrow className="h-5 w-5" />
              </button>
            </div>
          </div>

          <div className="mt-8 sm:mt-12">
            {isLoading ? (
              <div className="grid grid-cols-2 items-start gap-x-3 gap-y-4 sm:gap-x-5 lg:grid-cols-12 lg:gap-x-6">
                {[0, 1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-20 rounded-2xl bg-black/6 animate-pulse"
                  />
                ))}
              </div>
            ) : error ? (
              <div className="mx-auto max-w-md rounded-2xl border border-black/10 bg-white/70 p-7 text-center space-y-3">
                <AlertCircle className="mx-auto h-7 w-7 text-stone-500" />
                <p className="text-sm text-stone-600">{error}</p>
                <button
                  type="button"
                  onClick={loadProducts}
                  className="inline-flex items-center gap-2 rounded-full bg-[#14140f] px-5 py-2.5 text-xs font-bold text-[#f2ede3] cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>{t('home.retry', 'إعادة المحاولة')}</span>
                </button>
              </div>
            ) : collectionPieces.length === 0 ? (
              <div className="mx-auto max-w-md rounded-2xl border border-black/10 bg-white/70 p-7 text-center text-sm text-stone-600">
                {t('home.no_products', 'لا توجد منتجات متاحة حاليًا.')}
              </div>
            ) : (
              <div className="grid grid-cols-2 items-start gap-x-3 gap-y-6 sm:gap-x-5 lg:flex lg:items-start lg:gap-x-6">
                {collectionPieces.slice(0, 4).map((product, idx) => (
                  <div
                    key={product.id}
                    className="min-w-0"
                    style={{
                      flex: `${[380, 340, 340, 420][idx] ?? 340} 1 0%`,
                      aspectRatio: ['380/340', '340/360', '340/340', '420/420'][idx] ?? '1/1',
                      marginTop: ['0px', '4vw', '7vw', '1.5vw'][idx] ?? '0px',
                    }}
                  >
                    <HomePieceCard
                      product={product}
                      index={idx}
                      language={language}
                      onSelect={(slug) => onSelectProduct(slug)}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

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
            5. EDITORIAL BRAND BANNER
            ===================================================================== */}
        <section
          className={`oz-cv-section max-w-7xl mx-auto px-4 sm:px-6 ${content ? '' : 'hidden'}`}
        >
          <div className="relative rounded-3xl overflow-hidden border border-white/10 bg-[#0d0d11] text-white p-6 sm:p-10 lg:p-14">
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
                    className={`h-16 rounded-2xl animate-pulse ${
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
