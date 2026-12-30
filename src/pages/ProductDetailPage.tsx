import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowLeft,
  ShoppingBag,
  ShieldCheck,
  RotateCcw,
  Truck,
  MessageCircle,
  Star,
  Send,
  Zap,
} from 'lucide-react';
import {
  Product,
  ProductVariant,
  ProductReview,
  ProductComment,
} from '../types';
import { api } from '../services/api';
import { DepthVeil } from '../components/webgl/DepthVeil';
import { ProductCard } from '../components/product/ProductCard';
import { useCart } from '../context/CartContext';
import { useStore } from '../context/StoreContext';
import { useTheme } from '../context/ThemeContext';
import { useLanguage } from '../context/LanguageContext';
import { useSale } from '../context/SaleContext';
import {
  formatPrice,
  getLocalizedColorName,
  getLocalizedCategoryName,
  getLocalizedProductName,
} from '../utils/constants';
import { VariantSelector } from '../components/product/VariantSelector';
import { SizeCalculatorSheet } from '../components/product/SizeCalculatorSheet';
import { SHOES_CATEGORY_ID } from '../utils/pairsOffer';
import {
  getLocalizedFabricDetails,
  getLocalizedProductDescription,
  getVariantColourLine,
  getVariantSizeLine,
  stripVariantClaims,
} from '../utils/productCopy';
import { resolveImageUrl, getResponsiveImageSrcSet } from '../utils/imageHelper';

interface ProductDetailPageProps {
  slug: string;
  onBack: () => void;
  onNavigate: (path: string) => void;
}

// Products whose gallery carries one photo per colour, in colour order.
// Anything not listed here keeps its main image when a colour is picked,
// so a colour can never show another colour's photo.
const COLOR_SWATCH_GALLERIES = [
  'sneakers-leather-classic',
  'sneakers-suede-casual',
  'sneakers-runner-light',
  'sweatshirt-round-print',
];

// Short clips that play first in the gallery, one per product slug.
// The still is painted first and the clip is only fetched once that still has
// loaded, so a slow phone shows the photo instead of an empty black frame.
const PRODUCT_VIDEOS: Record<string, string> = {
  'tracksuit-box-fit-cotton': '/media/products/tracksuit-box-fit-540.mp4',
    'tracksuit-round-embroidered': '/media/products/tracksuit-round-embroidered-540.mp4',
};

/** True on a connection where fetching a clip behind a photo would cost the visitor real money or seconds. */
const isSlowConnection = (): boolean => {
  if (typeof navigator === 'undefined') return false;
  const connection = (navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string };
  }).connection;
  if (!connection) return false;
  if (connection.saveData) return true;
  return connection.effectiveType === 'slow-2g' || connection.effectiveType === '2g';
};

/**
 * Customer-facing copy only: drop any supplier line that sneaks into product
 * text, and never render a supplier URL as if it were a spec.
 */
/** Sizes that mean "this product has no size", so we never ask the customer to pick one. */
const NO_SIZE_VALUES = ['', '-', '—', 'بدون مقاس', 'بدون قياس', 'متوفر', 'مقاس واحد'];
const isPlaceholderSize = (size?: string | null): boolean =>
  NO_SIZE_VALUES.includes(String(size || '').trim());

const customerCopy = (value?: string | null): string => {
  const raw = String(value || '').trim();
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) return '';
  // He does not know how long his suppliers allow exchanges, so no product copy
  // may promise a 14-day window, whatever the stored description still says.
  const promisesExchangeWindow = (line: string) =>
    /(استبدال|الاستبدال|exchange)/i.test(line) && /(14|١٤)/.test(line);
  return raw
    .split('\n')
    .filter((line) => !/^\s*المصدر\s*[:：]/.test(line))
    .filter((line) => !promisesExchangeWindow(line))
    .map((line) =>
      line
        .replace(/^\s*الخامة كما يذكرها المورد\s*[:：]\s*/, '')
        .trim()
    )
    .filter(Boolean)
    .join('\n')
    .trim();
};

export const ProductDetailPage: React.FC<ProductDetailPageProps> = ({
  slug,
  onBack,
  onNavigate,
}) => {
  const { addItem } = useCart();
  const { settings, getWhatsAppUrl } = useStore();
  const { isDark } = useTheme();
  const { priceView } = useSale();


  const { t, isRtl, language } = useLanguage();
  const isAr = language === 'ar';


  const [product, setProduct] = useState<Product | null>(null);

  // A small, considered set from the same collection. Quiet failure: if the
  // call fails the section simply does not render.
  useEffect(() => {
    const category = product?.category?.slug || product?.category?.id;
    if (!product?.id || !category) return;
    let cancelled = false;
    (async () => {
      try {
        // Prefer the same collection, but fall back to the shelf when the
        // category filter returns nothing, so the section is never empty.
        const pick = (items: Product[]) =>
          items.filter((item) => item.id !== product.id).slice(0, 3);
        let list: Product[] = [];
        if (category) {
          const page = await api.getProductsPage({ category: String(category), limit: 8 });
          list = pick(page.items || []);
        }
        if (list.length === 0) {
          const fallback = await api.getProductsPage({ limit: 8 });
          list = pick(fallback.items || []);
        }
        if (!cancelled) setRelated(list);
      } catch {
        if (!cancelled) setRelated([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [product?.id, product?.category?.slug, product?.category?.id]);
  // A running sale price is the live price, and the shelf price is what gets
  // struck through next to it. Computed before the structured-data effect below,
  // which publishes the same price to search engines.
  const priceState = priceView(product);
  const livePrice = priceState.price;
  const comparePrice = priceState.compareAt;
  const hasDiscount =
    comparePrice !== null &&
    comparePrice !== undefined &&
    comparePrice > livePrice;
  const [isLoading, setIsLoading] = useState(true);
  // Store an error *kind*, not a translated sentence, so the message always
  // follows the current language (even if the user toggles it on the error screen).
  const [loadError, setLoadError] = useState<'not_found' | 'load_failed' | null>(null);
  const [orderError, setOrderError] = useState<string | null>(null);

  const [selectedImageIndex, setSelectedImageIndex] = useState(0);
  const [customColorImage, setCustomColorImage] = useState<string | null>(null);
  const [selectedColor, setSelectedColor] = useState('');

  // Gallery clip: the still shows first, then the clip fades in over it.
  const [showVideo, setShowVideo] = useState(true);
  const [stillLoaded, setStillLoaded] = useState(false);
  const [videoPaused, setVideoPaused] = useState(false);
  const galleryVideoRef = useRef<HTMLVideoElement | null>(null);

  // Tap to magnify, then drag to inspect. Kept local so the page needs no
  // library for it; without JS the gallery is still a plain image.
  const [zoom, setZoom] = useState({ on: false, x: 50, y: 50 });
  const [related, setRelated] = useState<Product[]>([]);
  const zoomDrag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  // Scroll depth on the gallery. The frame only mounts once the product has
  // loaded, so this is a callback ref: an effect that ran on mount would find
  // nothing and never try again. One passive listener writes two custom
  // properties; the transform itself is CSS, so it stays on the compositor.
  const galleryCleanup = useRef<(() => void) | null>(null);
  const attachGalleryDepth = useCallback((frame: HTMLDivElement | null) => {
    galleryCleanup.current?.();
    galleryCleanup.current = null;
    if (!frame) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    let raf = 0;
    const clear = () => {
      frame.style.setProperty('--oz-tilt', '0deg');
      frame.style.setProperty('--oz-tilt-y', '0deg');
      frame.style.setProperty('--oz-shift', '0px');
    };

    // A mouse can drive the tilt directly, so on a pointer that hovers the
    // frame follows the pointer: that reads at 1280, where a gallery this tall
    // never travels far enough on scroll to show more than a degree or two.
    const hasPointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    if (hasPointer) {
      let box = frame.getBoundingClientRect();
      const measure = () => {
        box = frame.getBoundingClientRect();
      };
      const move = (event: PointerEvent) => {
        if (raf) return;
        raf = window.requestAnimationFrame(() => {
          raf = 0;
          const x = (event.clientX - box.left) / (box.width || 1) - 0.5;
          const y = (event.clientY - box.top) / (box.height || 1) - 0.5;
          frame.style.setProperty('--oz-tilt-y', `${(x * 9).toFixed(2)}deg`);
          frame.style.setProperty('--oz-tilt', `${(-y * 6).toFixed(2)}deg`);
          frame.style.setProperty('--oz-shift', '0px');
        });
      };
      const leave = () => {
        if (raf) {
          window.cancelAnimationFrame(raf);
          raf = 0;
        }
        clear();
      };

      frame.addEventListener('pointerenter', measure, { passive: true });
      frame.addEventListener('pointermove', move, { passive: true });
      frame.addEventListener('pointerleave', leave, { passive: true });
      window.addEventListener('scroll', measure, { passive: true });
      window.addEventListener('resize', measure, { passive: true });
      clear();

      galleryCleanup.current = () => {
        if (raf) window.cancelAnimationFrame(raf);
        frame.removeEventListener('pointerenter', measure);
        frame.removeEventListener('pointermove', move);
        frame.removeEventListener('pointerleave', leave);
        window.removeEventListener('scroll', measure);
        window.removeEventListener('resize', measure);
      };
      return;
    }

    // Touch: no pointer to follow, so the frame tilts as it scrolls past.
    const update = () => {
      raf = 0;
      const box = frame.getBoundingClientRect();
      const viewport = window.innerHeight || 1;
      const travel = (viewport + box.height) / 2;
      const progress = Math.max(-1, Math.min(1, (box.top + box.height / 2 - viewport / 2) / travel));
      frame.style.setProperty('--oz-tilt', `${(progress * 4.5).toFixed(2)}deg`);
      frame.style.setProperty('--oz-shift', `${(progress * 24).toFixed(1)}px`);
    };
    const schedule = () => {
      if (!raf) raf = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });
    galleryCleanup.current = () => {
      if (raf) window.cancelAnimationFrame(raf);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, []);
  const [selectedSize, setSelectedSize] = useState('');
  const [quantity, setQuantity] = useState(1);
  // Bundle products: one size per piece, all of them required.
  const [bundlePicks, setBundlePicks] = useState<Record<string, string>>({});
  const [justAdded, setJustAdded] = useState(false);

  // Reviews / Comments Tab
  const [activeFeedbackTab, setActiveFeedbackTab] = useState<'reviews' | 'comments'>('reviews');

  // Reviews / Comments
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [comments, setComments] = useState<ProductComment[]>([]);
  const [reviewsLoading, setReviewsLoading] = useState(true);
  const [commentsLoading, setCommentsLoading] = useState(true);

  // Review form
  const [reviewName, setReviewName] = useState('');
  const [reviewText, setReviewText] = useState('');
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [reviewMessage, setReviewMessage] = useState<string | null>(null);

  // Comment form
  const [commentName, setCommentName] = useState('');
  const [commentText, setCommentText] = useState('');
  const [commentSubmitting, setCommentSubmitting] = useState(false);
  const [commentMessage, setCommentMessage] = useState<string | null>(null);

  // Load product
  useEffect(() => {
    let isMounted = true;

    const loadProduct = async () => {
      setIsLoading(true);
      setLoadError(null);
      setOrderError(null);
      setProduct(null);
      setSelectedImageIndex(0);
      setCustomColorImage(null);
      setSelectedColor('');
      setSelectedSize('');
      setQuantity(1);
      setReviews([]);
      setComments([]);
      setReviewsLoading(true);
      setCommentsLoading(true);

      try {
        // A product page that fails once on a slow connection used to sit on the
        // "not found" screen until the visitor reloaded by hand. Three attempts
        // with a short backoff, and only a real PRODUCT_NOT_FOUND skips them.
        let data: Awaited<ReturnType<typeof api.getProductBySlug>> | null = null;
        let lastError: any = null;
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            data = await api.getProductBySlug(slug);
            lastError = null;
            break;
          } catch (attemptError: any) {
            lastError = attemptError;
            if (attemptError?.code === 'PRODUCT_NOT_FOUND') break;
            if (attempt < 2) {
              await new Promise((resolve) => setTimeout(resolve, attempt === 0 ? 400 : 1000));
              if (!isMounted) return;
            }
          }
        }
        if (lastError) throw lastError;

        if (!isMounted) return;

        if (!data || !data.id) {
          const notFound: Error & { code?: string } = new Error('PRODUCT_NOT_FOUND');
          notFound.code = 'PRODUCT_NOT_FOUND';
          throw notFound;
        }

        setProduct(data);

        if (data.variants && data.variants.length > 0) {
          const firstInStock =
            data.variants.find((v) => v.stock_quantity > 0) ||
            data.variants[0];

          setSelectedColor(firstInStock.color || '');

          if (!(data.variants as ProductVariant[]).some((v) => !isPlaceholderSize(v.size))) {
            setSelectedSize(firstInStock.size || '');
          }

          if (firstInStock.image_url) {
            setCustomColorImage(firstInStock.image_url);
          }
        }
      } catch (err: any) {
        if (!isMounted) return;

        console.error('Failed to load product detail:', err);

        setLoadError(
          err?.code === 'PRODUCT_NOT_FOUND'
            ? 'not_found'
            : 'load_failed'
        );
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    loadProduct();

    return () => {
      isMounted = false;
    };
  }, [slug]);

  // Update the product-specific title and description once real product data is loaded.
  useEffect(() => {
    if (!product) return;

    const productName = getLocalizedProductName(product, language);
    const descriptionText = stripVariantClaims(product.description).replace(/\s+/g, ' ').trim();
    document.title = `${productName} | Outfit Zone`;

    let description = document.head.querySelector<HTMLMetaElement>('meta[name="description"]');
    if (!description) {
      description = document.createElement('meta');
      description.name = 'description';
      document.head.appendChild(description);
    }
    description.content = (descriptionText || (language === 'ar'
      ? `اكتشف ${productName} من Outfit Zone.`
      : `Discover ${productName} from Outfit Zone.`)).slice(0, 300);

    const ogTitle = document.head.querySelector<HTMLMetaElement>('meta[property="og:title"]');
    if (ogTitle) ogTitle.content = document.title;
    const ogDescription = document.head.querySelector<HTMLMetaElement>('meta[property="og:description"]');
    if (ogDescription) ogDescription.content = description.content;
  }, [product, language]);

  // Add product structured data using the actual public catalog record.
  useEffect(() => {
    const scriptId = 'oz-product-jsonld';
    document.getElementById(scriptId)?.remove();
    if (!product || isLoading || loadError) return;

    const productName = getLocalizedProductName(product, language);
    const productUrl = 'https://outfitzone-eg.vercel.app/products/' + encodeURIComponent(product.slug);
    const productImages = (product.images || [])
      .map((image) => {
        const imageUrl = String(image.image_url || '').trim();
        if (!imageUrl || imageUrl.startsWith('data:')) return null;
        try {
          const absoluteUrl = new URL(imageUrl, window.location.origin).href;
          return /^https?:\/\//i.test(absoluteUrl) ? absoluteUrl : null;
        } catch {
          return null;
        }
      })
      .filter((url): url is string => Boolean(url));
    const productDescription = stripVariantClaims(product.description).replace(/\s+/g, ' ').trim().slice(0, 5000);
    const hasStock = (product.variants || []).some((variant) => Number(variant.stock_quantity) > 0);
    const schema = {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: productName,
      ...(productDescription ? { description: productDescription } : {}),
      sku: product.id,
      url: productUrl,
      ...(productImages.length ? { image: productImages } : {}),
      brand: { '@type': 'Brand', name: 'Outfit Zone' },
      offers: {
        '@type': 'Offer',
        url: productUrl,
        priceCurrency: 'EGP',
        price: Number(livePrice).toFixed(2),
        availability: hasStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
        itemCondition: 'https://schema.org/NewCondition',
      },
    };
    const script = document.createElement('script');
    script.id = scriptId;
    script.type = 'application/ld+json';
    script.textContent = JSON.stringify(schema);
    document.head.appendChild(script);

    return () => {
      document.getElementById(scriptId)?.remove();
    };
  }, [product, language, isLoading, loadError, livePrice]);

  // Load approved reviews/comments
  useEffect(() => {
    if (!product?.id) return;

    let isMounted = true;

    const loadReviewsAndComments = async () => {
      try {
        const [reviewsData, commentsData] = await Promise.all([
          api.getProductReviews(product.id),
          api.getProductComments(product.id),
        ]);

        if (!isMounted) return;

        setReviews(reviewsData || []);
        setComments(commentsData || []);
      } catch (err) {
        if (!isMounted) return;

        console.error('Failed to load reviews/comments:', err);

        setReviews([]);
        setComments([]);
      } finally {
        if (isMounted) {
          setReviewsLoading(false);
          setCommentsLoading(false);
        }
      }
    };

    loadReviewsAndComments();

    return () => {
      isMounted = false;
    };
  }, [product?.id]);

  if (isLoading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 animate-pulse">
          <div
            className={`lg:col-span-7 aspect-[3/4] rounded-3xl ${
              isDark ? 'bg-neutral-900' : 'bg-neutral-200'
            }`}
          />

          <div className="lg:col-span-5 space-y-4">
            <div
              className={`h-6 w-32 rounded ${
                isDark ? 'bg-neutral-900' : 'bg-neutral-200'
              }`}
            />

            <div
              className={`h-10 w-full rounded ${
                isDark ? 'bg-neutral-900' : 'bg-neutral-200'
              }`}
            />

            <div
              className={`h-8 w-48 rounded ${
                isDark ? 'bg-neutral-900' : 'bg-neutral-200'
              }`}
            />

            <div
              className={`h-32 w-full rounded ${
                isDark ? 'bg-neutral-900' : 'bg-neutral-200'
              }`}
            />
          </div>
        </div>
      </div>
    );
  }

  if (isLoading && !product && !loadError) {
    return (
      <div className="max-w-md mx-auto px-4 py-20 text-center" role="status" aria-live="polite">
        <div
          className={`mx-auto mb-4 h-8 w-8 animate-spin rounded-full border-2 ${
            isDark ? 'border-white/20 border-t-white' : 'border-black/15 border-t-black'
          }`}
        />
        <p className={`text-sm ${isDark ? 'text-neutral-300' : 'text-neutral-600'}`}>
          {isAr ? 'جاري تحميل الموديل…' : 'Loading this piece…'}
        </p>
      </div>
    );
  }

  if (loadError || !product) {
    return (
      <div className="max-w-md mx-auto px-4 py-20 text-center">
        <h2
          className={`text-xl font-bold mb-2 ${
            isDark ? 'text-white' : 'text-black'
          }`}
        >
          {t('product.not_found', 'Product not found')}
        </h2>

        <p className="text-xs text-neutral-400 mb-6">
          {loadError === 'load_failed'
            ? t(
                'product.load_error',
                'Failed to load product data'
              )
            : t(
                'product.not_found_detail',
                'This product could not be found.'
              )}
        </p>

        <button
          onClick={() => {
            if (loadError === 'load_failed') {
              // Re-run the load instead of sending the visitor away and back.
              setLoadError(null);
              setProduct(null);
              setIsLoading(true);
              window.location.reload();
              return;
            }
            onBack();
          }}
          className={`py-2.5 px-6 font-bold text-xs rounded-xl transition-all cursor-pointer ${
            isDark
              ? 'bg-white text-black hover:bg-neutral-200'
              : 'bg-black text-white hover:bg-neutral-800'
          }`}
        >
          {loadError === 'load_failed'
            ? isAr
              ? 'جرب تاني'
              : 'Try again'
            : t('product.back_to_products', 'Back to Products')}
        </button>

        {loadError === 'load_failed' && (
          <button
            onClick={onBack}
            className="mt-3 text-xs underline opacity-70 hover:opacity-100 cursor-pointer"
          >
            {t('product.back_to_products', 'Back to Products')}
          </button>
        )}
      </div>
    );
  }

  const images =
    product.images && product.images.length > 0
      ? product.images
      : [
          {
            id: 'fallback',
            image_url:
              '/images/product_boxfit_tee_black_1790342911897.jpg',
            sort_order: 0,
            is_primary: true,
          },
        ];

  const currentGalleryImage =
    images[selectedImageIndex] || images[0];

  const displayedImageUrl =
    customColorImage || currentGalleryImage.image_url;

  // The clip is optional: no entry for this slug means the gallery is stills only.
  const galleryVideoSrc = product ? PRODUCT_VIDEOS[product.slug] || null : null;
  const galleryVideoPoster = images[0]?.image_url || displayedImageUrl;
  const videoSlideActive = Boolean(galleryVideoSrc) && showVideo;
  // Mount the <video> only after the still behind it has painted, and not at all
  // on a metered or 2G connection: the photo alone is the whole gallery there.
  const videoReady = videoSlideActive && stillLoaded && !isSlowConnection();

  const BUNDLE_CATEGORY_ID = '472b6e8e-6416-4ffd-828e-378fa8a5af4c';
  const isBundle = Boolean(product && product.category_id === BUNDLE_CATEGORY_ID);

  const baseVariants = product.variants || [];
  const bundlePieces: string[] = isBundle
    ? Array.from(new Set(baseVariants.map((v) => v.color).filter(Boolean)))
    : [];
  const bundleSizesFor = (piece: string) =>
    baseVariants.filter((v) => v.color === piece && (v.stock_quantity || 0) > 0);
  const bundleComplete = isBundle && bundlePieces.length > 0 &&
    bundlePieces.every((piece) => Boolean(bundlePicks[piece]));
  const bundleStock = isBundle
    ? bundlePieces.reduce((min, piece) => {
        const chosen = baseVariants.find(
          (v) => v.color === piece && v.size === bundlePicks[piece]
        );
        const stock = chosen ? chosen.stock_quantity || 0 : 0;
        return min === null ? stock : Math.min(min, stock);
      }, null as number | null)
    : null;
  const bundleSizeLabel = bundlePieces
    .filter((piece) => bundlePicks[piece])
    .map((piece) => `${piece} ${bundlePicks[piece]}`)
    .join(' · ');

  const bundleVariant: ProductVariant | null = isBundle
    ? ({
        id: `${product.id}-bundle`,
        product_id: product.id,
        color: 'الطقم كامل',
        size: bundleSizeLabel,
        stock_quantity: bundleComplete ? bundleStock || 0 : 0,
      } as unknown as ProductVariant)
    : null;

  const variants = isBundle && bundleVariant ? [bundleVariant] : baseVariants;

  // Foot length is a shoe question and only a shoe question: trousers carry
  // numeric sizes too, and asking for a foot length for a pair of trousers is
  // the wrong question. The category decides, not the shape of the label.
  const categorySlug = String(product?.category?.slug || '').toLowerCase();
  const isTrousersCategory = Boolean(
    product &&
      (categorySlug === 'pants' ||
        categorySlug === 'jeans' ||
        /بنطلون/.test(String(product.category?.name || '')))
  );

  const isShoeCategory = Boolean(
    product &&
      (product.category_id === SHOES_CATEGORY_ID ||
        product.category?.id === SHOES_CATEGORY_ID ||
        product.category?.slug === 'shoes' ||
        product.category?.name === 'أحذية')
  );

  // A product whose only "size" is a placeholder (perfumes, bags, wallets) gets
  // no size selector at all: the single variant is picked for the customer.
  const hasRealSizes = variants.some((v) => !isPlaceholderSize(v.size));

  const selectedVariant: ProductVariant | undefined =
    variants.find(
      (v) =>
        v.color === selectedColor &&
        v.size === selectedSize
    );

  const canAddToCart = Boolean(
    selectedVariant &&
      selectedVariant.stock_quantity > 0 &&
      selectedVariant.stock_quantity >= quantity &&
      quantity > 0
  );


  const averageRating =
    reviews.length > 0
      ? reviews.reduce(
          (sum, review) =>
            sum + Number(review.rating || 0),
          0
        ) / reviews.length
      : 0;

  // Handle color selection: switch to color-specific image + clamp quantity
  const handleSelectColor = (col: string) => {
    setSelectedColor(col);
    // A colour is always a still: picking one leaves the clip.
    setShowVideo(false);

    // Switch to the photo that belongs to this colour. The gallery is
    // ordered one image per colour (colour order = order colours first
    // appear in the variants), so the colour index picks the image.
    const colorOrder: string[] = [];
    variants.forEach((v) => {
      if (!colorOrder.includes(v.color)) colorOrder.push(v.color);
    });
    const colorIdx = colorOrder.indexOf(col);

    setCustomColorImage(null);

    // Prefer the photo that says which colour it shows; fall back to the older
    // position-based gallery for products whose photos carry no colour.
    const colorImageIndex = images.findIndex(
      (img) => (img as { color?: string | null }).color === col
    );

    if (colorImageIndex > -1) {
      setSelectedImageIndex(colorImageIndex);
    } else if (
      COLOR_SWATCH_GALLERIES.includes(product.slug) &&
      colorOrder.length > 1 &&
      images.length >= colorOrder.length &&
      colorIdx > -1
    ) {
      setSelectedImageIndex(colorIdx);
    } else {
      setSelectedImageIndex(0);
    }

    // Clamp or adjust quantity if size was already selected
    if (selectedSize) {
      const newVar = variants.find(
        (v) =>
          v.color === col &&
          v.size === selectedSize
      );

      if (
        newVar &&
        newVar.stock_quantity > 0
      ) {
        setQuantity((prev) =>
          Math.max(
            1,
            Math.min(
              prev,
              newVar.stock_quantity
            )
          )
        );
      } else {
        setSelectedSize('');
        setQuantity(1);
      }
    } else {
      setQuantity(1);
    }
  };

  // Handle size selection + clamp quantity
  const handleSelectSize = (sz: string) => {
    setSelectedSize(sz);

    const newVar = variants.find(
      (v) =>
        v.color === selectedColor &&
        v.size === sz
    );

    if (
      newVar &&
      newVar.stock_quantity > 0
    ) {
      setQuantity((prev) =>
        Math.max(
          1,
          Math.min(
            prev,
            newVar.stock_quantity
          )
        )
      );
    } else {
      setQuantity(1);
    }
  };

  // Re-validates the selection against the loaded variants and adds it to the cart.
  // Returns true only when the exact variant is really in the cart afterwards.
  // `sizeOverride` exists for the size advisor: it picks the size and adds it in
  // one tap, and the state it just set is not readable yet in this tick.
  const addSelectionToCart = (sizeOverride?: string): boolean => {
    setOrderError(null);

    const wantedSize = sizeOverride ?? selectedSize;

    const variant = variants.find(
      (v) =>
        v.color === selectedColor &&
        v.size === wantedSize
    );

    if (
      !variant ||
      !(variant.stock_quantity > 0) ||
      quantity < 1
    ) {
      setOrderError(
        t(
          'product.stock_unavailable',
          'Sorry, the selected size or color is currently unavailable. Please choose another option.'
        )
      );

      return false;
    }

    const result = addItem(
      product,
      variant,
      Math.min(
        quantity,
        variant.stock_quantity
      )
    );

    if (!result.ok) {
      setOrderError(
        t(
          'product.stock_unavailable',
          'Sorry, the selected size or color is currently unavailable. Please choose another option.'
        )
      );

      return false;
    }

    return true;
  };

  // 1. Direct Order — Primary Action
  // The cart is updated synchronously (CartContext keeps a ref), so by the time we
  // navigate the variant is guaranteed to be in the cart that CheckoutPage reads.
  const handleDirectOrder = () => {
    if (!canAddToCart) return;

    if (addSelectionToCart()) {
      onNavigate('/checkout');
    }
  };

  // The size advisor's primary button: set the size on the page and put it in
  // the bag together, the way the reference reel does it.
  const handleAddToBagWithSize = (size: string) => {
    setSelectedSize(size);

    if (addSelectionToCart(size)) {
      setJustAdded(true);
      setTimeout(() => setJustAdded(false), 2000);
    }
  };

  // 2. Add to Cart — Secondary Action
  const handleAddToCart = () => {
    if (!canAddToCart) return;

    if (addSelectionToCart()) {
      setJustAdded(true);

      setTimeout(
        () => setJustAdded(false),
        2000
      );
    }
  };

  const handleSubmitReview = async (
    e: React.FormEvent
  ) => {
    e.preventDefault();
    setReviewMessage(null);

    if (!reviewName.trim()) {
      setReviewMessage(
        t(
          'product.review_name_required',
          'Please enter your name first.'
        )
      );
      return;
    }

    if (!reviewText.trim()) {
      setReviewMessage(
        t(
          'product.review_text_required',
          'Please write your review first.'
        )
      );
      return;
    }

    if (
      reviewRating < 1 ||
      reviewRating > 5
    ) {
      setReviewMessage(
        t(
          'product.review_rating_invalid',
          'Choose a rating from one to 5 stars.'
        )
      );
      return;
    }

    setReviewSubmitting(true);

    try {
      await api.createProductReview({
        product_id: product.id,
        customer_name: reviewName.trim(),
        rating: reviewRating,
        review_text: reviewText.trim(),
      });

      setReviewName('');
      setReviewText('');
      setReviewRating(5);

      setReviewMessage(
        t(
          'product.review_success',
          'Your review was submitted successfully and will appear after review by the Outfit Zone team.'
        )
      );
    } catch (err: any) {
      console.error(
        'Failed to submit review:',
        err
      );

      setReviewMessage(
        err.message ||
          t(
            'product.review_error',
            'Could not submit the review. Please try again.'
          )
      );
    } finally {
      setReviewSubmitting(false);
    }
  };

  const handleSubmitComment = async (
    e: React.FormEvent
  ) => {
    e.preventDefault();
    setCommentMessage(null);

    if (!commentName.trim()) {
      setCommentMessage(
        t(
          'product.comment_name_required',
          'Please enter your name first.'
        )
      );
      return;
    }

    if (!commentText.trim()) {
      setCommentMessage(
        t(
          'product.comment_required',
          'Please enter your comment first.'
        )
      );
      return;
    }

    setCommentSubmitting(true);

    try {
      await api.createProductComment({
        product_id: product.id,
        customer_name: commentName.trim(),
        comment: commentText.trim(),
      });

      setCommentName('');
      setCommentText('');

      setCommentMessage(
        t(
          'product.comment_success',
          'Your comment was submitted successfully and will appear after admin review.'
        )
      );
    } catch (err: any) {
      console.error(
        'Failed to submit comment:',
        err
      );

      setCommentMessage(
        err.message ||
          t(
            'product.comment_error',
            'Could not submit the comment. Please try again.'
          )
      );
    } finally {
      setCommentSubmitting(false);
    }
  };

  const whatsappInquiryUrl = getWhatsAppUrl(
    t(
      'product.whatsapp_message',
      'Hello Outfit Zone, I have a question about the product: "{productName}". Is it available in "{color}" and size "{size}"?'
    )
      .replace(
        '{productName}',
        getLocalizedProductName(
          product,
          language
        )
      )
      .replace(
        '{color}',
        selectedColor
          ? getLocalizedColorName(
              selectedColor,
              language
            )
          : '...'
      )
      .replace(
        '{size}',
        selectedSize || '...'
      )
  );

  const BackIcon = isRtl ? ArrowRight : ArrowLeft;
  const ForwardArrow = isRtl ? ArrowLeft : ArrowRight;

  return (
    <div data-oz-scene className="max-w-7xl mx-auto px-3.5 sm:px-6 pt-2 pb-6 sm:py-10 w-full max-w-full overflow-x-hidden">
      {/* Back button */}
      <button
        onClick={onBack}
        className={`inline-flex items-center gap-2 text-xs font-semibold transition-colors mb-3 group cursor-pointer ${
          isDark
            ? 'text-neutral-400 hover:text-white'
            : 'text-neutral-600 hover:text-black'
        }`}
      >
        <BackIcon className={`w-4 h-4 transition-transform ${isRtl ? 'group-hover:translate-x-1' : 'group-hover:-translate-x-1'}`} />

        <span>
          {t(
            'product.back_to_products',
            'Back to Products'
          )}
        </span>
      </button>

      {/* Main PDP Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
        {/* Left/Right Column: Image Gallery with Color-Specific Images */}
        <div className="lg:col-span-7 space-y-4 min-w-0">
          <div
            ref={attachGalleryDepth}
            data-reveal
            className={`oz-pdp-frame relative aspect-[4/5] sm:aspect-[3/4] w-full overflow-hidden border transition-all duration-300 -mx-3.5 sm:mx-0 rounded-none sm:rounded-[28px] ${
              isDark
                ? 'bg-[#15151a] border-white/10'
                : 'bg-[#ecebe8] border-black/8'
            }`}
            style={{
              // The frame's className must not change when the zoom toggles:
              // React would rewrite the attribute and drop the reveal class the
              // scroll observer added imperatively, leaving the frame invisible.
              touchAction: zoom.on ? 'none' : 'pan-y',
              cursor: zoom.on ? 'zoom-out' : 'zoom-in',
            }}
            onPointerDown={(e) => {
              zoomDrag.current = { x: e.clientX, y: e.clientY, moved: false };
            }}
            onPointerMove={(e) => {
              const drag = zoomDrag.current;
              if (!drag || !zoom.on) return;
              if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 4) drag.moved = true;
              if (!drag.moved) return;
              const box = e.currentTarget.getBoundingClientRect();
              const px = ((e.clientX - box.left) / box.width) * 100;
              const py = ((e.clientY - box.top) / box.height) * 100;
              setZoom({ on: true, x: Math.max(0, Math.min(100, px)), y: Math.max(0, Math.min(100, py)) });
            }}
            onPointerUp={(e) => {
              const drag = zoomDrag.current;
              zoomDrag.current = null;
              if (!drag || drag.moved) return;
              const box = e.currentTarget.getBoundingClientRect();
              const px = ((e.clientX - box.left) / box.width) * 100;
              const py = ((e.clientY - box.top) / box.height) * 100;
              setZoom((prev) =>
                prev.on
                  ? { on: false, x: 50, y: 50 }
                  : { on: true, x: Math.max(0, Math.min(100, px)), y: Math.max(0, Math.min(100, py)) }
              );
            }}
            onPointerCancel={() => {
              zoomDrag.current = null;
            }}
          >
            <img
              data-oz-product-main-image
              key={displayedImageUrl}
              onLoad={() => setStillLoaded(true)}
              src={resolveImageUrl(displayedImageUrl)}
              srcSet={getResponsiveImageSrcSet(displayedImageUrl)}
              sizes="(max-width: 1023px) 100vw, 58vw"
              alt={getLocalizedProductName(
                product,
                language
              )}
              className={`w-full h-full object-cover object-center transition-all duration-500 ease-out motion-reduce:transition-none ${
                zoom.on ? '' : 'oz-pdp-push'
              }`}
              style={
                zoom.on
                  ? {
                      // Magnify by resizing, not by transforming: the point the
                      // finger landed on stays under the finger and the image
                      // can never be transformed out of the frame.
                      position: 'absolute',
                      width: '220%',
                      height: '220%',
                      left: `${-1.2 * zoom.x}%`,
                      top: `${-1.2 * zoom.y}%`,
                      maxWidth: 'none',
                      maxHeight: 'none',
                    }
                  : undefined
              }
              fetchPriority="high"
            />

            {/* The clip sits over the still it was poster-framed from. It is
                muted and inline so Android and iOS autoplay it; if autoplay is
                refused the poster attribute shows the same photo underneath. */}
            {videoReady && (
              <video
                ref={(node) => {
                  galleryVideoRef.current = node;
                  if (!node) return;
                  // Autoplay can be refused without firing any event, so ask
                  // once: a clip still paused after a moment gets its badge.
                  window.setTimeout(() => {
                    if (node.paused) setVideoPaused(true);
                  }, 1200);
                }}
                className="absolute inset-0 w-full h-full object-cover"
                src={galleryVideoSrc || undefined}
                poster={resolveImageUrl(galleryVideoPoster)}
                muted
                loop
                playsInline
                autoPlay
                preload="metadata"
                disablePictureInPicture
                controls={false}
                aria-label={`${getLocalizedProductName(product, language)} — ${language === 'en' ? 'video' : 'فيديو'}`}
                onPlaying={() => setVideoPaused(false)}
                onPause={() => setVideoPaused(true)}
                onCanPlay={(event) => setVideoPaused(event.currentTarget.paused)}
                onClick={() => {
                  const video = galleryVideoRef.current;
                  if (!video) return;
                  if (video.paused) void video.play().catch(() => setVideoPaused(true));
                  else video.pause();
                }}
              />
            )}

            {/* Play badge: only while the clip is paused (autoplay refused, or tapped). */}
            {videoReady && videoPaused && (
              <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <span className="flex h-14 w-14 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm">
                  <svg viewBox="0 0 24 24" className="h-6 w-6 ms-0.5" fill="currentColor" aria-hidden="true">
                    <path d="M8 5v14l11-7z" />
                  </svg>
                </span>
              </span>
            )}

            {/* One quiet hint, gone the moment it is used. */}
            <span
              className={`pointer-events-none absolute bottom-3 start-3 rounded-full bg-black/55 px-2.5 py-1 text-[10px] font-semibold tracking-wide text-white/85 backdrop-blur-sm transition-opacity ${
                zoom.on || videoSlideActive ? 'opacity-0' : 'opacity-100'
              }`}
            >
              {t('product.tap_to_zoom', 'اضغط للتكبير')}
            </span>


          </div>

          {/* Thumbnails row */}
          {(images.length > 1 || galleryVideoSrc) && (
            <div className="flex gap-2.5 sm:gap-3 overflow-x-auto pb-2 scrollbar-none w-full max-w-full min-w-0">
              {galleryVideoSrc && (
                <button
                  type="button"
                  onClick={() => {
                    setShowVideo(true);
                    setZoom({ on: false, x: 50, y: 50 });
                  }}
                  aria-label={language === 'en' ? 'Play the video' : 'شغّل الفيديو'}
                  className={`relative w-20 h-24 rounded-xl overflow-hidden border-2 transition-all shrink-0 cursor-pointer active:scale-95 motion-reduce:transition-none ${
                    videoSlideActive
                      ? isDark
                        ? 'border-white ring-2 ring-white/30 opacity-100 scale-102'
                        : 'border-black ring-2 ring-black/20 opacity-100 scale-102'
                      : isDark
                      ? 'border-neutral-800 opacity-60 hover:opacity-100'
                      : 'border-neutral-300 opacity-60 hover:opacity-100'
                  }`}
                >
                  <img
                    src={resolveImageUrl(galleryVideoPoster).replace(/-1200\.webp/, '-640.webp')}
                    alt={language === 'en' ? 'Video preview' : 'معاينة الفيديو'}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute inset-0 flex items-center justify-center bg-black/25">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/90 text-black">
                      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 ms-0.5" fill="currentColor" aria-hidden="true">
                        <path d="M8 5v14l11-7z" />
                      </svg>
                    </span>
                  </span>
                </button>
              )}
              {images.map((img, idx) => {
                const isCurrent =
                  displayedImageUrl ===
                    img.image_url ||
                  (!customColorImage &&
                    selectedImageIndex ===
                      idx);

                return (
                  <button
                    key={img.id || idx}
                    type="button"
                    onClick={() => {
                      setSelectedImageIndex(
                        idx
                      );
                      setCustomColorImage(null);
                      setShowVideo(false);
                    }}
                    className={`relative w-20 h-24 rounded-xl overflow-hidden border-2 transition-all shrink-0 cursor-pointer active:scale-95 motion-reduce:transition-none ${
                      isCurrent
                        ? isDark
                          ? 'border-white ring-2 ring-white/30 opacity-100 scale-102'
                          : 'border-black ring-2 ring-black/20 opacity-100 scale-102'
                        : isDark
                        ? 'border-neutral-800 opacity-60 hover:opacity-100'
                        : 'border-neutral-300 opacity-60 hover:opacity-100'
                    }`}
                  >
                    <img
                      src={resolveImageUrl(
                        img.image_url
                      ).replace(
                        /-1200\.webp/,
                        '-640.webp'
                      )}
                      alt={`${getLocalizedProductName(product, language) || 'Outfit Zone'} — ${language === 'en' ? 'Photo' : 'صورة'} ${idx + 1}`}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover"
                    />
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right/Left Column: Purchase Module */}
        <div className="lg:col-span-5 space-y-6 lg:sticky lg:top-24">
          {/* The same gold dust as the home page, kept very low so the price and
              the colour buttons stay the loudest thing in the column. */}
          <DepthVeil intensity={0.12} className="oz-pdp-veil" />
          {/* Category & Title */}
          <div data-reveal>
            <div className="text-xs font-bold text-neutral-400 uppercase tracking-wider mb-1.5 flex items-center gap-2">
              <span>
                {getLocalizedCategoryName(
                  product.category?.name,
                  language
                ) ||
                  t(
                    'product.category_streetwear',
                    'Streetwear'
                  )}
              </span>

              <span>·</span>

              <span>Outfit Zone</span>
            </div>

            <h1
              className={`oz-display-tight text-[2.2rem] sm:text-[3rem] lg:text-[3.4rem] ${
                isDark
                  ? 'text-[#f5f2eb]'
                  : 'text-[#0d0d10]'
              }`}
            >
              {getLocalizedProductName(
                product,
                language
              )}
            </h1>
          </div>

          {/* Rating Summary */}
          {reviews.length > 0 && (
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-0.5">
                {[1, 2, 3, 4, 5].map(
                  (star) => (
                    <Star
                      key={star}
                      className={`w-4 h-4 ${
                        star <=
                        Math.round(
                          averageRating
                        )
                          ? 'fill-yellow-400 text-yellow-400'
                          : 'text-neutral-700'
                      }`}
                    />
                  )
                )}
              </div>

              <span
                className={`text-sm font-bold ${
                  isDark
                    ? 'text-white'
                    : 'text-neutral-900'
                }`}
              >
                {averageRating.toFixed(1)}
              </span>

              <span className="text-xs text-neutral-400">
                ({reviews.length}{' '}
                {t(
                  'product.reviews_count',
                  'reviews'
                )}
                )
              </span>
            </div>
          )}

          {/* Pricing. On a phone the price keeps the whole line and the cash
              note drops underneath, so a long price never wraps mid-number. */}
          <div
            data-reveal
            className={`pb-4 border-b ${
              isDark
                ? 'border-neutral-800'
                : 'border-neutral-200'
            }`}
          >
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span
                className={`text-3xl sm:text-4xl font-black font-mono-numbers whitespace-nowrap ${
                  isDark
                    ? 'text-white'
                    : 'text-neutral-950'
                }`}
              >
                {formatPrice(
                  livePrice,
                  language
                )}
              </span>

              {hasDiscount && (
                // Strike the number only: a line through the Arabic currency
                // word cuts the joined letters in half and reads as a broken
                // word rather than an old price.
                <span className="text-base sm:text-lg text-neutral-400 font-mono-numbers whitespace-nowrap">
                  <span className="line-through">
                    {formatPrice(comparePrice!, language).split(' ')[0]}
                  </span>
                  <span className="ms-1">
                    {formatPrice(comparePrice!, language).split(' ').slice(1).join(' ')}
                  </span>
                </span>
              )}

              <span className="hidden sm:inline text-xs text-neutral-400 ms-auto">
                {t(
                  'product.cash_on_delivery',
                  '(Cash on Delivery)'
                )}
              </span>
            </div>

            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
              {hasDiscount && (
                <span className="text-[11px] font-semibold tracking-wide text-[var(--oz-accent)]">
                  {t('product.discount', 'خصم')}{' '}
                  <span dir="ltr">
                    {Math.round(((comparePrice! - livePrice) / comparePrice!) * 100)}%
                  </span>
                </span>
              )}
              {/* The price row above already carries the cash note from sm up,
                  so this copy only shows on a phone. */}
              <span className="text-[11px] text-neutral-400 sm:hidden">
                {t(
                  'product.cash_on_delivery',
                  '(Cash on Delivery)'
                )}
              </span>
            </div>
          </div>

          {/* =================================================================
              LOGICAL FLOW:
              1. Color Selector
              2. Size Selector
              3. Quantity Selector
              ================================================================= */}
          {isBundle ? (
            <div className="space-y-4 mb-5">
              <p className={`text-xs font-bold ${isDark ? 'text-neutral-300' : 'text-neutral-700'}`}>
                {language === 'en'
                  ? 'Choose a size for each piece in the set'
                  : 'اختار مقاس كل قطعة في الطقم'}
              </p>
              {bundlePieces.map((piece) => {
                const options = bundleSizesFor(piece);
                return (
                  <div key={piece}>
                    <div className="flex items-center justify-between mb-1.5">
                      <span className={`text-[13px] font-bold ${isDark ? 'text-white' : 'text-black'}`}>
                        {piece}
                      </span>
                      {bundlePicks[piece] ? (
                        <span className="text-[11px] font-bold text-emerald-500">
                          {bundlePicks[piece]}
                        </span>
                      ) : (
                        <span className={`text-[11px] ${isDark ? 'text-neutral-500' : 'text-neutral-500'}`}>
                          {language === 'en' ? 'Required' : 'مطلوب'}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {options.map((v) => {
                        const active = bundlePicks[piece] === v.size;
                        return (
                          <button
                            key={`${piece}-${v.size}`}
                            type="button"
                            onClick={() => {
                              setQuantity(1);
                              setBundlePicks((prev) => {
                                const next = { ...prev, [piece]: v.size };
                                const complete = bundlePieces.every((pc) => Boolean(next[pc]));
                                if (complete) {
                                  setSelectedColor('الطقم كامل');
                                  setSelectedSize(
                                    bundlePieces.map((pc) => `${pc} ${next[pc]}`).join(' · ')
                                  );
                                } else {
                                  setSelectedColor('');
                                  setSelectedSize('');
                                }
                                return next;
                              });
                            }}
                            className={`min-w-[54px] px-3.5 py-2.5 rounded-xl border text-[13px] font-bold transition-all cursor-pointer ${
                              active
                                ? 'bg-emerald-600 border-emerald-500 text-white'
                                : isDark
                                ? 'bg-neutral-900 border-neutral-700 text-neutral-200 hover:border-neutral-500'
                                : 'bg-white border-neutral-300 text-neutral-800 hover:border-neutral-400'
                            }`}
                          >
                            {v.size}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
              {!bundleComplete && (
                <p className="text-[11px] text-amber-500">
                  {language === 'en'
                    ? 'Please choose a size for each piece before adding to your bag.'
                    : 'لازم تختار مقاس لكل قطعة قبل الإضافة للسلة.'}
                </p>
              )}
            </div>
          ) : (
          <VariantSelector
            variants={variants}
            hideSizeSelector={!hasRealSizes}
            selectedColor={selectedColor}
            selectedSize={selectedSize}
            quantity={quantity}
            onSelectColor={handleSelectColor}
            onSelectSize={handleSelectSize}
            onChangeQuantity={(qty) =>
              setQuantity(qty)
            }
          />
          )}

          {/* =================================================================
              ACTIONS HIERARCHY:
              1. [ Order Now ] — PRIMARY CTA (Largest, most prominent, direct)
              2. [ Add to Bag ] — SECONDARY CTA
              3. WhatsApp size inquiry
              ================================================================= */}
          <div data-reveal className="space-y-3 pt-2">
            {/* Primary CTA: DIRECT ORDER */}
            <button
              onClick={handleDirectOrder}
              disabled={!canAddToCart}
              className={`w-full py-4 sm:py-4.5 px-6 rounded-full font-bold text-base sm:text-lg flex flex-col items-center justify-center gap-0.5 transition-all duration-200 shadow-xl cursor-pointer active:scale-[0.98] motion-reduce:transition-none ${
                !canAddToCart
                  ? isDark
                    ? 'bg-neutral-800 text-neutral-500 cursor-not-allowed border border-neutral-700/60'
                    : 'bg-[#e5e4e0] text-[#5a5752]/60 cursor-not-allowed border border-black/10'
                  : isDark
                  ? 'bg-[#f5f2eb] text-[#0d0d10] hover:bg-white'
                  : 'bg-[#0d0d10] text-white hover:bg-[#1a1a20]'
              }`}
            >
              <span className="flex items-center gap-2">
                <Zap className="w-5 h-5 fill-current" />

                <span>
                  {!selectedColor
                    ? t(
                        'product.select_color',
                        'Please select a color'
                      )
                    : hasRealSizes && !selectedSize
                    ? t(
                        'product.select_size',
                        'Please select a size'
                      )
                    : selectedVariant &&
                      selectedVariant.stock_quantity <= 0
                    ? t(
                        'product.out_of_stock',
                        'Selected size is out of stock'
                      )
                    : t(
                        'product.direct_order',
                        'Order Now'
                      )}
                </span>
              </span>

              {canAddToCart && (
                <span className="text-[11px] opacity-80 font-normal">
                  {t(
                    'product.direct_order_sub',
                    t(
                      'product.cod_full_notice',
                      'Cash on Delivery • Full order inspection'
                    )
                  )}
                </span>
              )}
            </button>

            {orderError && (
              <p
                role="alert"
                className="text-[11px] text-red-400 text-center"
              >
                {orderError}
              </p>
            )}

            {/* Secondary CTA: ADD TO CART */}
            <button
              onClick={handleAddToCart}
              disabled={!canAddToCart}
              className={`w-full py-3.5 px-6 rounded-full font-bold text-sm sm:text-base flex items-center justify-center gap-2.5 border transition-all duration-200 cursor-pointer active:scale-[0.98] motion-reduce:transition-none ${
                !canAddToCart
                  ? isDark
                    ? 'border-white/10 bg-[#15151a] text-neutral-600 cursor-not-allowed'
                    : 'border-black/10 bg-[#ecebe8] text-[#5a5752]/50 cursor-not-allowed'
                  : justAdded
                  ? 'bg-emerald-600 border-emerald-600 text-white'
                  : isDark
                  ? 'bg-[#15151a] border-white/15 text-[#f5f2eb] hover:bg-white/10'
                  : 'bg-[#ecebe8] border-black/10 text-[#0d0d10] hover:bg-[#e2e1dd]'
              }`}
            >
              <ShoppingBag className="w-4 h-4 stroke-[2]" />

              <span>
                {justAdded
                  ? t(
                      'product.added_success',
                      'Added to Bag! ✓'
                    )
                  : t(
                      'product.add_to_cart',
                      'Add to Bag'
                    )}
              </span>
            </button>

            {/* Size help row: the calculator and WhatsApp sit together, on one
                line, so the order button above stays where it is. */}
            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 pt-1">
              <SizeCalculatorSheet
                variants={variants}
                isShoe={isShoeCategory}
                isTrousers={isTrousersCategory}
                color={selectedColor}
                product={{
                  name: getLocalizedProductName(product, language),
                  slug: product.slug,
                  imageUrl: displayedImageUrl,
                  priceLabel: formatPrice(livePrice, language),
                }}
                onSelectSize={handleSelectSize}
                onAddToBag={handleAddToBagWithSize}
              />

              <a
                href={whatsappInquiryUrl}
                target="_blank"
                rel="noreferrer noopener"
                className="py-2 text-center text-xs text-neutral-400 hover:text-emerald-500 flex items-center justify-center gap-1.5 transition-colors"
              >
                <MessageCircle className="w-4 h-4 text-[#25D366]" />

                <span>
                  {t(
                    'product.whatsapp_help',
                    'Need size help via WhatsApp?'
                  )}
                </span>
              </a>
            </div>
          </div>

          {/* Trust Highlights */}
          <div
            data-reveal
            className="oz-surface-stone p-5 space-y-3 text-xs transition-colors"
          >
            <div className="flex items-center gap-2.5">
              <Truck className="w-4 h-4 text-neutral-400 shrink-0" />

              <span>
                {t(
                  'product.delivery_notice',
                  'Delivery to all governorates within 2 - 4 business days'
                )}
              </span>
            </div>

            {settings?.inspection_available && (
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />

                <span className="font-semibold">
                  {t(
                    'product.free_inspection',
                    'Free inspection on delivery before paying anything'
                  )}
                </span>
              </div>
            )}

            <div className="flex items-center gap-2.5">
              <MessageCircle className="w-4 h-4 text-neutral-400 shrink-0" />

              <span>
                {t(
                  'product.track_whatsapp',
                  language === 'en'
                    ? 'Send your order number on WhatsApp and we will tell you where it is.'
                    : 'ابعت رقم الطلب على واتساب وهنقولك هو وصل فين.'
                )}
              </span>
            </div>
          </div>

        </div>
      </div>

      {/* Editorial body: the page keeps doing brand work after the buy module.
          Materials and construction, set wide and quiet, not a spec table. */}
      <section
        className={`mt-12 sm:mt-20 border-t pt-10 sm:pt-14 ${
          isDark ? 'border-neutral-800' : 'border-neutral-200'
        }`}
      >
        <div data-reveal className="max-w-3xl">
          <span className="oz-accent-text font-mono text-[11px] font-bold uppercase tracking-[0.18em] block mb-2.5">
            {t('product.story_eyebrow', 'القصة والخامة')}
          </span>
          <h2
            className={`oz-display-tight text-[2rem] sm:text-[2.6rem] ${
              isDark ? 'text-[#f5f2eb]' : 'text-[#0d0d10]'
            }`}
          >
            {getLocalizedProductName(product, language)}
          </h2>
        </div>

        <div className="mt-8 sm:mt-10 grid gap-8 sm:gap-10 lg:grid-cols-2 lg:gap-16">
          {customerCopy(stripVariantClaims(getLocalizedProductDescription(product, language))) && (
            <div data-reveal>
              <h3
                className={`font-mono text-[11px] font-bold uppercase tracking-[0.18em] mb-3 ${
                  isDark ? 'text-neutral-400' : 'text-neutral-500'
                }`}
              >
                {t('product.description', 'Product Description')}
              </h3>
              <p
                className={`text-sm sm:text-base leading-[1.85] whitespace-pre-line ${
                  isDark ? 'text-neutral-300' : 'text-neutral-700'
                }`}
              >
                {customerCopy(stripVariantClaims(getLocalizedProductDescription(product, language)))}
              </p>
              {(() => {
                const colourLine = getVariantColourLine(product.variants, language, getLocalizedProductName(product, language));
                const sizeLine = getVariantSizeLine(product.variants, language);
                const variantLine = [colourLine, sizeLine].filter(Boolean).join(' · ');
                if (!variantLine) return null;
                return (
                  <p
                    className={`mt-3 font-mono text-[11px] font-bold uppercase tracking-[0.14em] ${
                      isDark ? 'text-neutral-400' : 'text-neutral-500'
                    }`}
                  >
                    {variantLine}
                  </p>
                );
              })()}
            </div>
          )}

          {customerCopy(getLocalizedFabricDetails(product, language)) && (
            <div data-reveal>
              <h3
                className={`font-mono text-[11px] font-bold uppercase tracking-[0.18em] mb-3 ${
                  isDark ? 'text-neutral-400' : 'text-neutral-500'
                }`}
              >
                {t('product.fabric_details', 'Fabric Details')}
              </h3>
              <p
                className={`text-sm sm:text-base leading-[1.85] ${
                  isDark ? 'text-neutral-300' : 'text-neutral-700'
                }`}
              >
                {customerCopy(getLocalizedFabricDetails(product, language))}
              </p>
            </div>
          )}
        </div>
      </section>

      {/* Related pieces: a small, considered set from the same collection. */}
      {related.length > 0 && (
        <section
          className={`mt-12 sm:mt-20 border-t pt-10 sm:pt-14 ${
            isDark ? 'border-neutral-800' : 'border-neutral-200'
          }`}
        >
          <div data-reveal className="flex items-end justify-between gap-4 mb-6 sm:mb-8">
            <div className="text-start min-w-0">
              <span className="oz-eyebrow oz-accent-text font-mono text-[11px] font-bold uppercase tracking-[0.18em] block mb-2">
                {t('product.related_eyebrow', 'من نفس التشكيلة')}
              </span>
              <h2
                className={`oz-display-tight text-[1.9rem] sm:text-[2.6rem] ${
                  isDark ? 'text-[#f5f2eb]' : 'text-[#0d0d10]'
                }`}
              >
                {t('product.related_title', 'قطع تكمّل الإطلالة')}
              </h2>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('/products')}
              className={`shrink-0 inline-flex items-center gap-1.5 text-xs font-bold transition-colors cursor-pointer ${
                isDark
                  ? 'text-neutral-300 hover:text-[var(--oz-accent)]'
                  : 'text-stone-600 hover:text-[var(--oz-accent)]'
              }`}
            >
              <span>{t('home.view_all_products', 'عرض الكل')}</span>
              <ForwardArrow className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-5">
            {related.map((item) => (
              <ProductCard
                key={item.id}
                product={item}
                onSelect={(slug) => onNavigate(`/products/${slug}`)}
              />
            ))}
          </div>
        </section>
      )}

      {/* Reviews & Comments Section */}
      <section
        className={`mt-12 sm:mt-16 border-t pt-10 ${
          isDark
            ? 'border-neutral-800'
            : 'border-neutral-200'
        }`}
      >
        {/* Section Tabs Switcher */}
        <div className={`flex items-center gap-2.5 mb-8 border-b pb-4 ${
          isDark ? 'border-white/10' : 'border-black/10'
        }`}>
          <button
            type="button"
            onClick={() =>
              setActiveFeedbackTab('reviews')
            }
            className={`flex items-center gap-2 py-2.5 px-5 rounded-full text-xs sm:text-sm font-bold transition-all cursor-pointer ${
              activeFeedbackTab === 'reviews'
                ? isDark
                  ? 'bg-[#f5f2eb] text-[#0d0d10] shadow-sm'
                  : 'bg-[#0d0d10] text-white shadow-sm'
                : isDark
                ? 'text-neutral-300 bg-[#15151a] hover:bg-white/10'
                : 'text-[#0d0d10]/75 bg-[#ecebe8] hover:bg-[#e2e1dd]'
            }`}
          >
            <Star className="w-4 h-4 fill-current" />

            <span>
              {t(
                'product.reviews_tab',
                'Customer Reviews'
              )}
            </span>

            <span className="text-[11px] font-mono-numbers opacity-80">
              ({reviews.length})
            </span>
          </button>

          <button
            type="button"
            onClick={() =>
              setActiveFeedbackTab('comments')
            }
            className={`flex items-center gap-2 py-2.5 px-5 rounded-full text-xs sm:text-sm font-bold transition-all cursor-pointer ${
              activeFeedbackTab === 'comments'
                ? isDark
                  ? 'bg-[#f5f2eb] text-[#0d0d10] shadow-sm'
                  : 'bg-[#0d0d10] text-white shadow-sm'
                : isDark
                ? 'text-neutral-300 bg-[#15151a] hover:bg-white/10'
                : 'text-[#0d0d10]/75 bg-[#ecebe8] hover:bg-[#e2e1dd]'
            }`}
          >
            <MessageCircle className="w-4 h-4" />

            <span>
              {t(
                'product.comments_title',
                'الأسئلة والاستفسارات'
              )}
            </span>

            <span className="text-[11px] font-mono-numbers opacity-80">
              ({comments.length})
            </span>
          </button>
        </div>

        {activeFeedbackTab === 'reviews' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12">
            {/* Reviews List */}
            <div className="lg:col-span-7">
              <div className="flex items-center gap-2 mb-6">
                <Star className="w-5 h-5 text-yellow-400 fill-yellow-400" />

                <div>
                  <h2
                    className={`text-xl sm:text-2xl font-black ${
                      isDark
                        ? 'text-white'
                        : 'text-black'
                    }`}
                  >
                    {t(
                      'product.reviews_tab',
                      'Customer Reviews'
                    )}
                  </h2>

                  <p className="text-xs text-neutral-400 mt-1">
                    {t(
                      'product.review_about',
                      'Customer experiences and reviews of this product'
                    )}
                  </p>
                </div>
              </div>

              {reviewsLoading ? (
                <div className="space-y-3">
                  <div
                    className={`h-28 rounded-2xl animate-pulse ${
                      isDark
                        ? 'bg-neutral-900'
                        : 'bg-neutral-100'
                    }`}
                  />

                  <div
                    className={`h-28 rounded-2xl animate-pulse ${
                      isDark
                        ? 'bg-neutral-900'
                        : 'bg-neutral-100'
                    }`}
                  />
                </div>
              ) : reviews.length === 0 ? (
                <div
                  className={`rounded-2xl border p-6 text-center ${
                    isDark
                      ? 'border-neutral-800 bg-neutral-900/40'
                      : 'border-neutral-200 bg-white shadow-xs'
                  }`}
                >
                  <Star className="w-7 h-7 text-neutral-400 mx-auto mb-2" />

                  <p
                    className={`text-sm font-bold ${
                      isDark
                        ? 'text-neutral-300'
                        : 'text-neutral-700'
                    }`}
                  >
                    {t(
                      'product.no_reviews',
                      'No reviews yet'
                    )}
                  </p>

                  <p className="text-xs text-neutral-400 mt-1">
                    {t(
                      'product.first_review',
                      'Be the first to review this product.'
                    )}
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {reviews.map((review) => (
                    <article
                      key={review.id}
                      className={`rounded-2xl border p-4 sm:p-5 ${
                        isDark
                          ? 'border-neutral-800 bg-neutral-900/50'
                          : 'border-neutral-200 bg-white shadow-xs'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-4 mb-3">
                        <div>
                          <h3
                            className={`text-sm font-bold mb-1 ${
                              isDark
                                ? 'text-white'
                                : 'text-black'
                            }`}
                          >
                            {review.customer_name}
                          </h3>

                          <div className="flex items-center gap-0.5">
                            {[1, 2, 3, 4, 5].map(
                              (star) => (
                                <Star
                                  key={star}
                                  className={`w-3.5 h-3.5 ${
                                    star <=
                                    Number(
                                      review.rating
                                    )
                                      ? 'fill-yellow-400 text-yellow-400'
                                      : 'text-neutral-300 dark:text-neutral-700'
                                  }`}
                                />
                              )
                            )}
                          </div>
                        </div>

                        <span className="text-[10px] text-neutral-400 shrink-0">
                          {new Date(
                            review.created_at
                          ).toLocaleDateString(
                            isRtl
                              ? 'ar-EG'
                              : 'en-US'
                          )}
                        </span>
                      </div>

                      <p
                        className={`text-sm leading-7 ${
                          isDark
                            ? 'text-neutral-300'
                            : 'text-neutral-700'
                        }`}
                      >
                        {review.review_text}
                      </p>
                    </article>
                  ))}
                </div>
              )}
            </div>

            {/* Review Form */}
            <div className="lg:col-span-5">
              <div
                className={`rounded-2xl border p-5 sm:p-6 ${
                  isDark
                    ? 'border-neutral-800 bg-neutral-900/40'
                    : 'border-neutral-200 bg-white shadow-xs'
                }`}
              >
                <div className="flex items-center gap-2 mb-1">
                  <Star className="w-5 h-5 text-yellow-400" />

                  <h3
                    className={`text-lg font-black ${
                      isDark
                        ? 'text-white'
                        : 'text-black'
                    }`}
                  >
                    {t(
                      'product.write_review',
                      'Write a Review'
                    )}
                  </h3>
                </div>

                <p className="text-xs text-neutral-400 mb-5">
                  {t(
                    'product.share_experience',
                    'Share your opinion and experience with this product.'
                  )}
                </p>

                <form
                  onSubmit={handleSubmitReview}
                  className="space-y-4"
                >
                  <div>
                    <label className="block text-xs font-bold text-neutral-400 mb-1.5">
                      {t(
                        'product.your_rating',
                        'Your Rating'
                      )}
                    </label>

                    <div className="flex items-center gap-2">
                      {[1, 2, 3, 4, 5].map(
                        (star) => (
                          <button
                            key={star}
                            type="button"
                            onClick={() =>
                              setReviewRating(
                                star
                              )
                            }
                            className="p-1 cursor-pointer transition-transform hover:scale-110"
                          >
                            <Star
                              className={`w-6 h-6 ${
                                star <=
                                reviewRating
                                  ? 'fill-yellow-400 text-yellow-400'
                                  : 'text-neutral-300 dark:text-neutral-700'
                              }`}
                            />
                          </button>
                        )
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-neutral-400 mb-1.5">
                      {t(
                        'product.name',
                        'Name'
                      )}
                    </label>

                    <input
                      type="text"
                      value={reviewName}
                      onChange={(e) =>
                        setReviewName(
                          e.target.value
                        )
                      }
                      maxLength={100}
                      placeholder={t(
                        'product.name_placeholder',
                        'Enter your name'
                      )}
                      className={`w-full rounded-xl border text-sm px-4 py-3 outline-none transition-colors ${
                        isDark
                          ? 'bg-neutral-950 border-neutral-800 text-white focus:border-neutral-500'
                          : 'bg-neutral-50 border-neutral-300 text-black focus:border-neutral-700'
                      }`}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-neutral-400 mb-1.5">
                      {t(
                        'product.review_text_label',
                        'Your Review'
                      )}
                    </label>

                    <textarea
                      value={reviewText}
                      onChange={(e) =>
                        setReviewText(
                          e.target.value
                        )
                      }
                      maxLength={2000}
                      rows={4}
                      placeholder={t(
                        'product.review_placeholder',
                        'Write the details of your experience...'
                      )}
                      className={`w-full rounded-xl border text-sm px-4 py-3 outline-none resize-none transition-colors ${
                        isDark
                          ? 'bg-neutral-950 border-neutral-800 text-white focus:border-neutral-500'
                          : 'bg-neutral-50 border-neutral-300 text-black focus:border-neutral-700'
                      }`}
                    />
                  </div>

                  {reviewMessage && (
                    <div
                      className={`rounded-xl border px-3.5 py-2.5 text-xs ${
                        isDark
                          ? 'bg-neutral-950 border-neutral-800 text-neutral-300'
                          : 'bg-neutral-100 border-neutral-300 text-neutral-700'
                      }`}
                    >
                      {reviewMessage}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={reviewSubmitting}
                    className={`w-full rounded-xl py-3.5 px-4 text-sm font-black disabled:opacity-50 disabled:cursor-not-allowed transition-all cursor-pointer flex items-center justify-center gap-2 ${
                      isDark
                        ? 'bg-white text-black hover:bg-neutral-200'
                        : 'bg-black text-white hover:bg-neutral-800'
                    }`}
                  >
                    <Send className="w-4 h-4" />

                    <span>
                      {reviewSubmitting
                        ? t(
                            'product.submitting_review',
                            'Submitting...'
                          )
                        : t(
                            'product.submit_review',
                            'Submit Review'
                          )}
                    </span>
                  </button>
                </form>
              </div>
            </div>
          </div>
        ) : (
          /* Comments / Inquiries tab */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12">
            {/* Comments List */}
            <div className="lg:col-span-7">
              <div className="flex items-center gap-2 mb-6">
                <MessageCircle className="w-5 h-5 text-emerald-400" />

                <div>
                  <h2
                    className={`text-xl sm:text-2xl font-black ${
                      isDark
                        ? 'text-white'
                        : 'text-black'
                    }`}
                  >
                    {t(
                      'product.comments_title',
                      'الأسئلة والاستفسارات'
                    )}
                  </h2>

                  <p className="text-xs text-neutral-400 mt-1">
                    {t(
                      'product.comment_about',
                      'Customer questions and Outfit Zone team answers'
                    )}
                  </p>
                </div>
              </div>

              {commentsLoading ? (
                <div className="space-y-3">
                  <div
                    className={`h-24 rounded-2xl animate-pulse ${
                      isDark
                        ? 'bg-neutral-900'
                        : 'bg-neutral-100'
                    }`}
                  />

                  <div
                    className={`h-24 rounded-2xl animate-pulse ${
                      isDark
                        ? 'bg-neutral-900'
                        : 'bg-neutral-100'
                    }`}
                  />
                </div>
              ) : comments.length === 0 ? (
                <div
                  className={`rounded-2xl border p-6 text-center ${
                    isDark
                      ? 'border-neutral-800 bg-neutral-900/40'
                      : 'border-neutral-200 bg-white shadow-xs'
                  }`}
                >
                  <MessageCircle className="w-7 h-7 text-neutral-400 mx-auto mb-2" />

                  <p
                    className={`text-sm font-bold ${
                      isDark
                        ? 'text-neutral-300'
                        : 'text-neutral-700'
                    }`}
                  >
                    {t(
                      'product.no_comments',
                      'لا توجد استفسارات حتى الآن'
                    )}
                  </p>

                  <p className="text-xs text-neutral-400 mt-1">
                    {t(
                      'product.first_comment',
                      'لديك سؤال حول المقاس أو الخامة؟ اسألنا هنا.'
                    )}
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {comments.map((comment) => (
                    <article
                      key={comment.id}
                      className={`rounded-2xl border p-4 sm:p-5 ${
                        isDark
                          ? 'border-neutral-800 bg-neutral-900/50'
                          : 'border-neutral-200 bg-white shadow-xs'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-4 mb-2">
                        <h3
                          className={`text-sm font-bold ${
                            isDark
                              ? 'text-white'
                              : 'text-black'
                          }`}
                        >
                          {comment.customer_name}
                        </h3>

                        <span className="text-[10px] text-neutral-400 shrink-0">
                          {new Date(
                            comment.created_at
                          ).toLocaleDateString(
                            isRtl
                              ? 'ar-EG'
                              : 'en-US'
                          )}
                        </span>
                      </div>

                      <p
                        className={`text-sm leading-relaxed ${
                          isDark
                            ? 'text-neutral-300'
                            : 'text-neutral-700'
                        }`}
                      >
                        {comment.comment}
                      </p>
                    </article>
                  ))}
                </div>
              )}
            </div>

            {/* Comment Form */}
            <div className="lg:col-span-5">
              <div
                className={`rounded-2xl border p-5 sm:p-6 ${
                  isDark
                    ? 'border-neutral-800 bg-neutral-900/40'
                    : 'border-neutral-200 bg-white shadow-xs'
                }`}
              >
                <div className="flex items-center gap-2 mb-1">
                  <MessageCircle className="w-5 h-5 text-emerald-400" />

                  <h3
                    className={`text-lg font-black ${
                      isDark
                        ? 'text-white'
                        : 'text-black'
                    }`}
                  >
                    {t(
                      'product.write_comment',
                      'أضف استفسارك'
                    )}
                  </h3>
                </div>

                <p className="text-xs text-neutral-400 mb-5">
                  {t(
                    'product.first_comment',
                    'لديك سؤال حول المقاس أو الخامة؟ اسألنا هنا.'
                  )}
                </p>

                <form
                  onSubmit={handleSubmitComment}
                  className="space-y-4"
                >
                  <div>
                    <label className="block text-xs font-bold text-neutral-400 mb-1.5">
                      {t(
                        'product.comment_name',
                        'Name'
                      )}
                    </label>

                    <input
                      type="text"
                      value={commentName}
                      onChange={(e) =>
                        setCommentName(
                          e.target.value
                        )
                      }
                      maxLength={100}
                      placeholder={t(
                        'product.name_placeholder',
                        'Enter your name'
                      )}
                      className={`w-full rounded-xl border text-sm px-4 py-3 outline-none transition-colors ${
                        isDark
                          ? 'bg-neutral-950 border-neutral-800 text-white focus:border-neutral-500'
                          : 'bg-neutral-50 border-neutral-300 text-black focus:border-neutral-700'
                      }`}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-neutral-400 mb-1.5">
                      {t(
                        'product.comments_title',
                        'الاستفسار'
                      )}
                    </label>

                    <textarea
                      value={commentText}
                      onChange={(e) =>
                        setCommentText(
                          e.target.value
                        )
                      }
                      maxLength={2000}
                      rows={4}
                      placeholder={t(
                        'product.comment_placeholder',
                        'اكتب استفسارك بخصوص الموديل...'
                      )}
                      className={`w-full rounded-xl border text-sm px-4 py-3 outline-none resize-none transition-colors ${
                        isDark
                          ? 'bg-neutral-950 border-neutral-800 text-white focus:border-neutral-500'
                          : 'bg-neutral-50 border-neutral-300 text-black focus:border-neutral-700'
                      }`}
                    />
                  </div>

                  {commentMessage && (
                    <div
                      className={`rounded-xl border px-3.5 py-2.5 text-xs ${
                        isDark
                          ? 'bg-neutral-950 border-neutral-800 text-neutral-300'
                          : 'bg-neutral-100 border-neutral-300 text-neutral-700'
                      }`}
                    >
                      {commentMessage}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={commentSubmitting}
                    className={`w-full rounded-xl py-3.5 px-4 text-sm font-black disabled:opacity-50 disabled:cursor-not-allowed transition-all cursor-pointer flex items-center justify-center gap-2 ${
                      isDark
                        ? 'bg-white text-black hover:bg-neutral-200'
                        : 'bg-black text-white hover:bg-neutral-800'
                    }`}
                  >
                    <Send className="w-4 h-4" />

                    <span>
                      {commentSubmitting
                        ? t(
                            'product.submitting_comment',
                            'Submitting...'
                          )
                        : t(
                            'product.submit_comment',
                            'Submit Question'
                          )}
                    </span>
                  </button>
                </form>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
