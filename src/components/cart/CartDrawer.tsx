import React from 'react';
import gsap from 'gsap';
import { X, Trash2, ShoppingBag, ArrowLeft, ArrowRight, ShieldCheck } from 'lucide-react';
import { useCart } from '../../context/CartContext';
import { useStore } from '../../context/StoreContext';
import { useLanguage } from '../../context/LanguageContext';
import { useTheme } from '../../context/ThemeContext';
import { resolveImageUrl } from '../../utils/imageHelper';
import { formatPrice, getLocalizedColorName, getLocalizedProductName } from '../../utils/constants';

interface CartDrawerProps {
  onNavigate: (path: string) => void;
}

export const CartDrawer: React.FC<CartDrawerProps> = ({ onNavigate }) => {
  const { items, removeItem, updateQuantity, isCartOpen, setIsCartOpen, subtotal, itemCount, pairsOffer, itemDiscount, quotedLine } = useCart();
  const { settings } = useStore();
  const { t, language, isRtl } = useLanguage();
  const { isDark } = useTheme();
  const CheckoutArrow = isRtl ? ArrowLeft : ArrowRight;
  const overlayRef = React.useRef<HTMLDivElement>(null);
  const panelRef = React.useRef<HTMLDivElement>(null);
  const totalRef = React.useRef<HTMLSpanElement>(null);
  const closingRef = React.useRef(false);
  const previousTotalRef = React.useRef<number | null>(null);

  const shippingFee = settings?.shipping_fee ?? 65;
  const grandTotal = subtotal > 0 ? subtotal - pairsOffer.discount + shippingFee : 0;

  React.useEffect(() => {
    const previousTotal = previousTotalRef.current;
    if (previousTotal !== null && previousTotal !== grandTotal && !window.matchMedia('(prefers-reduced-motion: reduce)').matches && totalRef.current) {
      gsap.fromTo(totalRef.current, { y: 4, scale: 0.97 }, {
        y: 0, scale: 1, duration: 0.24, ease: 'power2.out', clearProps: 'transform',
      });
    }
    previousTotalRef.current = grandTotal;
    return () => {
      if (totalRef.current) gsap.killTweensOf(totalRef.current);
    };
  }, [grandTotal]);

  const removeDrawerItem = (event: React.MouseEvent<HTMLButtonElement>, variantId: string) => {
    const row = event.currentTarget.closest<HTMLElement>('[data-oz-cart-row]');
    if (!row || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      removeItem(variantId);
      return;
    }
    row.style.overflow = 'hidden';
    gsap.to(row, {
      height: 0,
      opacity: 0,
      y: -4,
      paddingTop: 0,
      paddingBottom: 0,
      marginTop: 0,
      marginBottom: 0,
      duration: 0.18,
      ease: 'power2.in',
      onComplete: () => removeItem(variantId),
    });
  };

  const closeDrawer = (nextPath?: string) => {
    if (closingRef.current) return;
    const finish = () => {
      closingRef.current = false;
      setIsCartOpen(false);
      if (nextPath) onNavigate(nextPath);
    };
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      finish();
      return;
    }
    const panel = panelRef.current;
    const overlay = overlayRef.current;
    if (!panel || !overlay) {
      finish();
      return;
    }
    closingRef.current = true;
    gsap.to(panel, {
      x: isRtl ? -34 : 34,
      duration: 0.2,
      ease: 'power2.in',
      overwrite: true,
    });
    gsap.to(overlay, {
      opacity: 0,
      duration: 0.18,
      ease: 'power1.in',
      overwrite: true,
      onComplete: finish,
    });
  };

  if (!isCartOpen) return null;

  return (
    <div
      data-oz-cart-drawer
      ref={overlayRef}
      onClick={(event) => {
        if (event.target === event.currentTarget) closeDrawer();
      }}
      className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-sm p-2 sm:p-3"
    >
      <div
        ref={panelRef}
        data-oz-scene
        className={`w-full max-w-md h-full flex flex-col rounded-[26px] overflow-hidden shadow-2xl text-start border ${
          isDark
            ? 'bg-[#121216] border-white/10 text-[#f5f2eb]'
            : 'bg-[#f4f4f2] border-black/10 text-[#0d0d10]'
        }`}
      >
        {/* Header */}
        <div
          className={`p-4 sm:p-5 border-b flex items-center justify-between ${
            isDark ? 'border-white/10 bg-[#141418]' : 'border-black/8 bg-white'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <span
              className={`w-9 h-9 rounded-full grid place-items-center ${
                isDark ? 'bg-[#f5f2eb] text-[#0d0d10]' : 'bg-[#0d0d10] text-white'
              }`}
            >
              <ShoppingBag className="w-4 h-4" />
            </span>
            <h3 className="text-base font-bold tabular-nums">
              {t('cart.title', 'عربة التسوق')} ({itemCount})
            </h3>
          </div>
          <button
            type="button"
            onClick={() => closeDrawer()}
            className={`w-9 h-9 rounded-full border grid place-items-center transition-colors cursor-pointer ${
              isDark
                ? 'border-white/12 text-neutral-300 hover:bg-white/10 hover:text-white'
                : 'border-black/12 text-[#5a5752] hover:bg-black/6 hover:text-[#0d0d10]'
            }`}
            aria-label={t('cart.close', 'إغلاق السلة')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Cart Items List */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
          {items.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-6">
              <div
                className={`w-16 h-16 rounded-full grid place-items-center mb-4 ${
                  isDark ? 'bg-white/6 text-neutral-400' : 'bg-[#eae9e5] text-[#5a5752]'
                }`}
              >
                <ShoppingBag className="w-7 h-7 stroke-[1.5]" />
              </div>
              <p className="text-base font-bold mb-1">
                {t('cart.empty', 'سلتك فارغة حالياً')}
              </p>
              <p
                className={`text-xs mb-6 max-w-xs leading-relaxed ${
                  isDark ? 'text-neutral-400' : 'text-[#5a5752]'
                }`}
              >
                {t('cart.empty_desc', 'لم تقم بإضافة أي قطع إلى عربة التسوق بعد.')}
              </p>
              <button
                type="button"
                onClick={() => closeDrawer('/products')}
                className="oz-pill-cta oz-pill-cta--dark"
              >
                <span>{t('checkout.browse_products', 'تصفح المنتجات الآن')}</span>
                <span className="oz-pill-cta__circle">
                  <CheckoutArrow className="w-4 h-4" />
                </span>
              </button>
            </div>
          ) : (
            items.map((item) => {
              const quoted = quotedLine(item.variantId);
              // Same rule as the cart page: show the product the quote says will
              // ship, not the copy saved when the item was added.
              const identityIsStale = Boolean(
                quoted && String(quoted.product_id) !== String(item.productId)
              );
              const primaryImg = resolveImageUrl(
                identityIsStale && quoted?.image_url
                  ? quoted.image_url
                  : item.product?.images?.find((img) => img.is_primary)?.image_url ||
                      item.product?.images?.[0]?.image_url
              );
              const displayName =
                identityIsStale && quoted?.name
                  ? quoted.name
                  : getLocalizedProductName(item.product, language) || item.product?.name || '';

              return (
                <div
                  key={item.variantId}
                  data-oz-cart-row
                  className={`flex gap-3 p-3 rounded-[20px] items-start border ${
                    isDark
                      ? 'bg-[#191920] border-white/8'
                      : 'bg-[#eae9e5] border-black/6'
                  }`}
                >
                  <img
                    src={primaryImg}
                    alt={displayName}
                    className={`w-16 h-20 object-cover rounded-[12px] shrink-0 ${
                      isDark ? 'bg-[#0d0d10]' : 'bg-[#dedcd7]'
                    }`}
                    referrerPolicy="no-referrer"
                  />

                  <div className="flex-1 flex flex-col justify-between min-h-[80px] min-w-0">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="text-xs font-bold line-clamp-1">
                          {displayName}
                        </h4>
                        <button
                          type="button"
                          onClick={(event) => removeDrawerItem(event, item.variantId)}
                          className={`min-w-[30px] min-h-[30px] grid place-items-center rounded-full transition-colors cursor-pointer shrink-0 ${
                            isDark
                              ? 'text-neutral-400 hover:text-red-400 hover:bg-white/8'
                              : 'text-[#5a5752] hover:text-red-600 hover:bg-black/6'
                          }`}
                          aria-label={t('cart.remove', 'حذف')}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div
                        className={`text-[11px] flex items-center gap-1.5 mt-0.5 ${
                          isDark ? 'text-neutral-400' : 'text-[#5a5752]'
                        }`}
                      >
                        <span>{getLocalizedColorName(item.color, language)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{item.size}</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2">
                      <div
                        className={`inline-flex items-center rounded-full border text-xs overflow-hidden ${
                          isDark
                            ? 'border-white/12 bg-[#0d0d10]'
                            : 'border-black/12 bg-white'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.variantId, item.quantity - 1)}
                          className="min-w-[34px] min-h-[34px] grid place-items-center hover:opacity-70 cursor-pointer"
                          aria-label={t('cart.decrease', 'تقليل الكمية')}
                        >
                          -
                        </button>
                        <span data-oz-quantity className="px-2 tabular-nums font-bold">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.variantId, item.quantity + 1)}
                          className="min-w-[34px] min-h-[34px] grid place-items-center hover:opacity-70 cursor-pointer"
                          aria-label={t('cart.increase', 'زيادة الكمية')}
                        >
                          +
                        </button>
                      </div>

                      <span
                        className={`rounded-full px-2.5 py-1 text-[11px] font-extrabold tabular-nums ${
                          isDark
                            ? 'bg-[#f5f2eb] text-[#0d0d10]'
                            : 'bg-[#0d0d10] text-white'
                        }`}
                      >
                        {formatPrice(
                          item.unitPrice * item.quantity - itemDiscount(item.variantId),
                          language
                        )}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer & Checkout Action */}
        {items.length > 0 && (
          <div
            className={`p-4 sm:p-5 border-t space-y-4 ${
              isDark ? 'border-white/10 bg-[#141418]' : 'border-black/8 bg-white'
            }`}
          >
            <div className="space-y-1.5 text-xs">
              <div
                className={`flex justify-between ${
                  isDark ? 'text-neutral-400' : 'text-[#5a5752]'
                }`}
              >
                <span>{t('cart.subtotal', 'المجموع الفرعي:')}</span>
                <span className="tabular-nums font-semibold text-current">
                  {formatPrice(subtotal, language)}
                </span>
              </div>
              {pairsOffer.discount > 0 && (
                <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                  <span>{t('cart.pairs_offer', 'اشتري اتنين وخد 10%')}</span>
                  <span className="tabular-nums font-semibold">
                    -{formatPrice(pairsOffer.discount, language)}
                  </span>
                </div>
              )}
              <div
                className={`flex justify-between ${
                  isDark ? 'text-neutral-400' : 'text-[#5a5752]'
                }`}
              >
                <span>{t('cart.shipping', 'الشحن والتوصيل:')}</span>
                <span className="tabular-nums font-semibold text-current">
                  {formatPrice(shippingFee, language)}
                </span>
              </div>
              <div
                className={`pt-2.5 border-t flex justify-between text-sm font-bold ${
                  isDark ? 'border-white/10' : 'border-black/8'
                }`}
              >
                <span>{t('checkout.total_on_delivery', 'الإجمالي عند الاستلام:')}</span>
                <span ref={totalRef} className="tabular-nums text-base font-extrabold">
                  {formatPrice(grandTotal, language)}
                </span>
              </div>
            </div>

            <div
              className={`flex items-center gap-2 text-[11px] ${
                isDark ? 'text-neutral-400' : 'text-[#5a5752]'
              }`}
            >
              <ShieldCheck className="w-4 h-4 shrink-0 text-[#8c6227] dark:text-[#d8ae73]" />
              <span>
                {language === 'en'
                  ? 'Cash on delivery with free inspection before paying.'
                  : 'الدفع عند الاستلام مع معاينة الطلب قبل الدفع.'}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2">
              <button
                type="button"
                onClick={() => closeDrawer('/checkout')}
                className="oz-pill-cta oz-pill-cta--dark w-full justify-between"
              >
                <span>{t('cart.checkout', 'إتمام الطلب الآن')}</span>
                <span className="oz-pill-cta__circle">
                  <CheckoutArrow className="w-4 h-4" />
                </span>
              </button>
              <button
                type="button"
                onClick={() => closeDrawer('/cart')}
                className={`w-full py-2.5 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
                  isDark
                    ? 'border-white/14 text-neutral-200 hover:bg-white/8'
                    : 'border-black/14 text-[#0d0d10] hover:bg-black/5'
                }`}
              >
                {t('cart.view_bag', 'عرض صفحة السلة')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
