import React from 'react';
import gsap from 'gsap';
import {
  ArrowRight,
  ArrowLeft,
  Trash2,
  ShoppingBag,
  ShieldCheck,
  Truck,
  RotateCcw,
} from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useSale } from '../context/SaleContext';
import { useStore } from '../context/StoreContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import {
  formatPrice,
  getLocalizedColorName,
  getLocalizedProductName,
} from '../utils/constants';
import { resolveImageUrl } from '../utils/imageHelper';

interface CartPageProps {
  onNavigate: (path: string) => void;
}

export const CartPage: React.FC<CartPageProps> = ({ onNavigate }) => {
  const { items, removeItem, updateQuantity, subtotal, pairsOffer, pairsPausedBySale, itemDiscount, quotedLine } = useCart();
  const { priceView } = useSale();
  const { settings } = useStore();
  const { t, language, isRtl } = useLanguage();
  const { isDark } = useTheme();
  const BackArrow = isRtl ? ArrowRight : ArrowLeft;
  const ForwardArrow = isRtl ? ArrowLeft : ArrowRight;

  // The store's shipping fee comes from the admin settings row. `??` and not
  // `||`: a deliberate 0 (free shipping) is a real value, not a missing one.
  const shippingFee = settings?.shipping_fee ?? 65;
  // Only show a delivery price the store actually set. If the settings call
  // failed we hide the shipping line and the total rather than show a guess
  // that the order would not match.
  const shippingKnown = settings?.shipping_fee_confirmed !== false;
  const grandTotal = subtotal - pairsOffer.discount + shippingFee;
  const totalRef = React.useRef<HTMLSpanElement>(null);
  const previousTotalRef = React.useRef<number | null>(null);

  React.useEffect(() => {
    const previousTotal = previousTotalRef.current;
    if (
      previousTotal !== null &&
      previousTotal !== grandTotal &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches &&
      totalRef.current
    ) {
      gsap.fromTo(totalRef.current, { y: 4, scale: 0.97 }, {
        y: 0,
        scale: 1,
        duration: 0.24,
        ease: 'power2.out',
        clearProps: 'transform',
      });
    }
    previousTotalRef.current = grandTotal;
    return () => {
      if (totalRef.current) gsap.killTweensOf(totalRef.current);
    };
  }, [grandTotal]);

  const removeCartRow = (event: React.MouseEvent<HTMLButtonElement>, variantId: string) => {
    const row = event.currentTarget.closest<HTMLElement>('[data-oz-cart-row]');
    if (!row || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      removeItem(variantId);
      return;
    }
    row.style.overflow = 'hidden';
    const finish = () => removeItem(variantId);
    gsap.to(row, {
      height: 0,
      opacity: 0,
      y: -5,
      paddingTop: 0,
      paddingBottom: 0,
      marginTop: 0,
      marginBottom: 0,
      duration: 0.18,
      ease: 'power2.in',
      onComplete: finish,
    });
  };

  if (items.length === 0) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-16 text-center w-full max-w-full overflow-x-hidden">
        <div className="oz-surface-stone py-16 px-6 max-w-xl mx-auto">
          <div
            className={`w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-5 ${
              isDark ? 'bg-white/10 text-[#f5f2eb]' : 'bg-[#0d0d10] text-white'
            }`}
          >
            <ShoppingBag className="w-7 h-7 stroke-[1.6]" />
          </div>

          <h1 className="oz-display-tight text-3xl sm:text-4xl mb-3">
            {t('cart.empty_title', 'Your cart is empty')}
          </h1>

          <p className={`text-xs sm:text-sm max-w-md mx-auto mb-8 leading-relaxed ${
            isDark ? 'text-neutral-400' : 'text-[#5a5752]'
          }`}>
            {t(
              'cart.empty_text',
              'You have not added any items to your cart yet. Browse our streetwear collection and choose your size with Cash on Delivery.'
            )}
          </p>

          <button
            onClick={() => onNavigate('/products')}
            className="oz-pill-cta oz-pill-cta--dark"
          >
            <span>
              {t('cart.browse', 'Browse Streetwear Collection')}
            </span>
            <span className="oz-pill-cta__circle">
              <ForwardArrow className="w-4 h-4" />
            </span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div data-oz-scene className="max-w-7xl mx-auto px-2.5 sm:px-6 py-3 sm:py-8 text-start w-full max-w-full overflow-x-hidden">
      <div className="oz-page-hero px-5 py-6 sm:px-10 sm:py-10 mb-5 sm:mb-8">
        <button
          onClick={() => onNavigate('/products')}
          className="inline-flex items-center gap-1.5 text-xs mb-3 text-[#f5f2eb]/70 hover:text-white transition-colors cursor-pointer"
        >
          <BackArrow className="w-4 h-4" />
          <span>
            {t(
              'cart.continue_add',
              'Continue Shopping & Add More Items'
            )}
          </span>
        </button>

        <h1 className="oz-display-tight text-[1.95rem] sm:text-[3.2rem] text-[#f5f2eb]">
          {t('cart.title', 'Shopping Cart')}
        </h1>

        <p className="text-xs sm:text-sm text-[#f5f2eb]/70 mt-1.5 sm:mt-2">
          {items.length}{' '}
          {items.length === 1
            ? t('cart.item_selected', 'item selected')
            : t('cart.items_selected', 'items selected')}{' '}
          {t(
            'cart.ready_shipping',
            'ready for confirmation and shipping.'
          )}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Cart Items List */}
        <div className="lg:col-span-8 space-y-4 min-w-0">
          {items.map((item) => {
            const quoted = quotedLine(item.variantId);
            // The quote describes the product that will actually ship. When the
            // cart's saved copy points at a product that was replaced in the
            // admin, the copy's name, image and link are the old product's.
            const identityIsStale = Boolean(
              quoted && String(quoted.product_id) !== String(item.productId)
            );
            const productSlug =
              identityIsStale && quoted?.slug ? quoted.slug : item.product.slug;
            const primaryImg = resolveImageUrl(
              identityIsStale && quoted?.image_url
                ? quoted.image_url
                : item.product.images?.[0]?.image_url
            );

            const localizedProductName =
              identityIsStale && quoted?.name
                ? quoted.name
                : getLocalizedProductName(item.product, language);

            const localizedColor = getLocalizedColorName(
              item.color,
              language
            );

            return (
              <div
                key={item.variantId}
                data-oz-cart-row
                data-reveal
                className="oz-surface-stone p-4 sm:p-5 flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between transition-colors"
              >
                {/* Product Info */}
                <div className="flex items-center gap-3 sm:gap-4 w-full sm:w-auto min-w-0">
                  <img
                    src={primaryImg}
                    alt={localizedProductName}
                    className="w-20 h-24 sm:w-24 sm:h-28 object-cover rounded-[16px] bg-black/5 shrink-0 cursor-pointer"
                    onClick={() =>
                      onNavigate(
                        `/products/${productSlug}`
                      )
                    }
                  />

                  <div className="space-y-1.5 flex-1 min-w-0">
                    <button
                      onClick={() =>
                        onNavigate(
                          `/products/${productSlug}`
                        )
                      }
                      className={`font-bold text-sm transition-colors text-start line-clamp-2 cursor-pointer ${
                        isDark
                          ? 'text-white hover:text-neutral-300'
                          : 'text-neutral-900 hover:text-neutral-600'
                      }`}
                    >
                      {localizedProductName}
                    </button>

                    <div className="flex items-center gap-2 text-xs text-neutral-400">
                      <span>
                        {t('cart.color', 'Color:')}{' '}
                        <strong
                          className={
                            isDark
                              ? 'text-neutral-200'
                              : 'text-neutral-700'
                          }
                        >
                          {localizedColor}
                        </strong>
                      </span>

                      <span>·</span>

                      <span>
                        {t('cart.size', 'Size:')}{' '}
                        <strong
                          className={`font-mono ${
                            isDark
                              ? 'text-neutral-200'
                              : 'text-neutral-700'
                          }`}
                        >
                          {item.size}
                        </strong>
                      </span>
                    </div>

                    <div
                      className={`text-xs font-mono-numbers pt-1 ${
                        isDark
                          ? 'text-neutral-300'
                          : 'text-neutral-600'
                      }`}
                    >
                      {priceView(item.product).onSale && (
                        <span className="text-neutral-400 line-through me-1">
                          {formatPrice(priceView(item.product).compareAt!, language)}
                        </span>
                      )}
                      {formatPrice(item.unitPrice, language)}{' '}
                      {t('cart.per_item', 'per item')}
                    </div>
                  </div>
                </div>

                {/* Controls: Quantity & Remove */}
                <div
                  className={`flex items-center justify-between sm:justify-end gap-2.5 sm:gap-6 w-full sm:w-auto border-t sm:border-t-0 pt-3 sm:pt-0 ${
                    isDark
                      ? 'border-neutral-800/60'
                      : 'border-neutral-100'
                  }`}
                >
                  <div
                    className={`flex items-center rounded-full overflow-hidden p-0.5 ${
                      isDark
                        ? 'bg-white/10'
                        : 'bg-white'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        updateQuantity(
                          item.variantId,
                          item.quantity - 1
                        )
                      }
                      className={`min-w-[34px] min-h-[34px] rounded-full grid place-items-center text-sm transition-colors cursor-pointer ${
                        isDark
                          ? 'text-neutral-300 hover:text-white hover:bg-neutral-800'
                          : 'text-neutral-600 hover:text-black hover:bg-neutral-200'
                      }`}
                      aria-label={t(
                        'cart.decrease',
                        'Decrease quantity'
                      )}
                    >
                      -
                    </button>

                    <span
                      data-oz-quantity className={`px-2.5 sm:px-3 py-1 text-xs font-mono-numbers font-bold min-w-[1.75rem] text-center ${
                        isDark
                          ? 'text-white'
                          : 'text-neutral-900'
                      }`}
                    >
                      {item.quantity}
                    </span>

                    <button
                      type="button"
                      onClick={() =>
                        updateQuantity(
                          item.variantId,
                          item.quantity + 1
                        )
                      }
                      className={`min-w-[34px] min-h-[34px] rounded-full grid place-items-center text-sm transition-colors cursor-pointer ${
                        isDark
                          ? 'text-neutral-300 hover:text-white hover:bg-neutral-800'
                          : 'text-neutral-600 hover:text-black hover:bg-neutral-200'
                      }`}
                      aria-label={t(
                        'cart.increase',
                        'Increase quantity'
                      )}
                    >
                      +
                    </button>
                  </div>

                  <div
                    className={`font-mono-numbers font-bold text-sm min-w-[4rem] sm:min-w-[5rem] text-end ${
                      isDark
                        ? 'text-white'
                        : 'text-neutral-900'
                    }`}
                  >
                    {(() => {
                      const lineDiscount = itemDiscount(item.variantId);
                      const lineTotal = item.unitPrice * item.quantity;
                      if (lineDiscount <= 0) {
                        return formatPrice(lineTotal, language);
                      }
                      return (
                        <span className="flex flex-col items-end gap-0.5">
                          <span className="text-[11px] font-normal text-neutral-400 line-through">
                            {formatPrice(lineTotal, language)}
                          </span>
                          <span className="text-emerald-500">
                            {formatPrice(lineTotal - lineDiscount, language)}
                          </span>
                        </span>
                      );
                    })()}
                  </div>

                  <button
                    type="button"
                    onClick={(event) =>
                      removeCartRow(event, item.variantId)
                    }
                    className="min-w-[36px] min-h-[36px] grid place-items-center text-neutral-400 hover:text-red-500 hover:bg-neutral-100 dark:hover:bg-neutral-900 rounded-full transition-colors cursor-pointer"
                    title={t(
                      'cart.remove',
                      'Remove from cart'
                    )}
                    aria-label={t(
                      'cart.remove',
                      'Remove from cart'
                    )}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}

          {/* Trust strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4">
            <div
              className={`p-3 rounded-xl border flex items-center gap-2.5 text-xs ${
                isDark
                  ? 'bg-neutral-950/60 border-neutral-900 text-neutral-400'
                  : 'bg-white border-neutral-200 text-neutral-600'
              }`}
            >
              <Truck className="w-4 h-4 text-neutral-400 shrink-0" />
              <span>
                {t('cart.cod', 'Cash on Delivery')}
              </span>
            </div>

            <div
              className={`p-3 rounded-xl border flex items-center gap-2.5 text-xs ${
                isDark
                  ? 'bg-neutral-950/60 border-neutral-900 text-neutral-400'
                  : 'bg-white border-neutral-200 text-neutral-600'
              }`}
            >
              <ShieldCheck className="w-4 h-4 text-neutral-400 shrink-0" />
              <span>
                {t(
                  'cart.inspection',
                  'Inspect before payment'
                )}
              </span>
            </div>

            <div
              className={`p-3 rounded-xl border flex items-center gap-2.5 text-xs ${
                isDark
                  ? 'bg-neutral-950/60 border-neutral-900 text-neutral-400'
                  : 'bg-white border-neutral-200 text-neutral-600'
              }`}
            >
              <RotateCcw className="w-4 h-4 text-neutral-400 shrink-0" />
              <span>
                {t(
                  'cart.exchange',
                  'Track your order on WhatsApp'
                )}
              </span>
            </div>
          </div>
        </div>

        {/* Order Summary Sidebar */}
        <div
          data-reveal
          className="lg:col-span-4 oz-page-hero p-6 sm:p-7 space-y-6 sticky top-24"
        >
          <h2 className="oz-display-tight text-2xl pb-3 border-b border-white/12 text-[#f5f2eb]">
            {t('cart.summary', 'Order Summary')}
          </h2>

          <div className="space-y-3 text-xs text-[#f5f2eb]/70">
            <div className="flex items-center justify-between">
              <span>
                {t('cart.products_total', 'Products Total')} (
                {items.reduce(
                  (s, i) => s + i.quantity,
                  0
                )}{' '}
                {t('cart.pieces', 'pieces')}):
              </span>

              <span className="font-mono-numbers tabular-nums font-semibold text-[#f5f2eb]">
                {formatPrice(subtotal, language)}
              </span>
            </div>

            {pairsOffer.discount > 0 && (
              <div className="flex items-center justify-between text-emerald-400">
                <span>
                  {t('cart.pairs_offer', 'اشتري اتنين وخد 10%')}
                </span>
                <span className="font-mono-numbers tabular-nums font-semibold">
                  -{formatPrice(pairsOffer.discount, language)}
                </span>
              </div>
            )}

            {pairsPausedBySale && (
              <div className="text-[11px] leading-relaxed text-neutral-400">
                {language === 'ar'
                  ? 'عرض «اشتري اتنين وخد 10%» متوقف أثناء عرض نهاية العام، الأسعار بالفعل بأقل سعر. يرجع بعد انتهاء العرض.'
                  : 'Buy 2 get 10% is paused during the year-end sale, prices are already at their lowest. It returns when the sale ends.'}
              </div>
            )}

            {shippingKnown && (
              <div className="flex items-center justify-between">
                <span>
                  {t(
                    'cart.shipping',
                    'Shipping & Delivery:'
                  )}
                </span>

                <span className="font-mono-numbers tabular-nums text-[#f5f2eb]">
                  {formatPrice(shippingFee, language)}
                </span>
              </div>
            )}

            {shippingKnown ? (
            <div className="pt-3 border-t border-white/12 flex items-baseline justify-between text-base">
              <span className="font-bold text-[#f5f2eb]">
                {t('cart.grand_total', 'Grand Total:')}
              </span>

              <div className="text-end">
                <span
                  ref={totalRef}
                  className="font-mono-numbers tabular-nums font-black text-xl text-[#f5f2eb]"
                >
                  {formatPrice(grandTotal, language)}
                </span>

                <span className="block text-[10px] text-[#f5f2eb]/55 font-normal">
                  {t(
                    'cart.shipping_included',
                    'Shipping included for all governorates'
                  )}
                </span>
              </div>
            </div>
            ) : (
              <div className="pt-3 border-t border-white/12 text-[11px] leading-relaxed text-[#f5f2eb]/65 text-center">
                {t(
                  'cart.total_pending',
                  'Shipping and the total appear once the store data loads.'
                )}
              </div>
            )}
          </div>

          <div className="space-y-3 pt-2">
            <button
              onClick={() => onNavigate('/checkout')}
              className="oz-pill-cta oz-pill-cta--light w-full justify-between h-[48px]"
            >
              <span>
                {t(
                  'cart.checkout',
                  'Continue to Checkout'
                )}
              </span>

              <span className="oz-pill-cta__circle">
                <ForwardArrow className="w-4 h-4" />
              </span>
            </button>

            <button
              onClick={() => onNavigate('/products')}
              className="w-full h-[42px] px-4 text-xs font-semibold rounded-full border border-white/15 bg-white/5 hover:bg-white/10 text-[#f5f2eb]/85 transition-colors cursor-pointer"
            >
              {t(
                'cart.continue_shopping',
                'Continue Shopping'
              )}
            </button>
          </div>

          <div className="pt-2 border-t border-white/12 text-[11px] text-[#f5f2eb]/55 text-center">
            {t(
              'cart.cod_all_egypt',
              'Cash on Delivery only, available across all governorates in Egypt'
            )}
          </div>
        </div>
      </div>
    </div>
  );
};