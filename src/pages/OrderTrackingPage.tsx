import React, { useState, useEffect } from 'react';
import {
  Search,
  Package,
  Clock,
  Truck,
  CheckCircle,
  XCircle,
  RotateCcw,
  ArrowRight,
  ArrowLeft,
  MapPin,
  Calendar,
  AlertCircle,
  Tag,
} from 'lucide-react';
import { api } from '../services/api';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { formatPrice, getOrderStatusLabel, ORDER_STATUS_LABELS } from '../utils/constants';

interface OrderTrackingPageProps {
  onNavigate: (path: string) => void;
}

export const OrderTrackingPage: React.FC<OrderTrackingPageProps> = ({ onNavigate }) => {
  const { t, isRtl, language } = useLanguage();
  const { isDark } = useTheme();

  const [orderNumber, setOrderNumber] = useState('');
  const [phone, setPhone] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [order, setOrder] = useState<any | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Auto-search if query params exist in URL
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const orderParam = params.get('order');
    const phoneParam = params.get('phone');

    if (orderParam && phoneParam) {
      setOrderNumber(orderParam);
      setPhone(phoneParam);
      performTrack(orderParam, phoneParam);
    }
  }, []);

  const performTrack = async (num: string, ph: string) => {
    setError(null);
    setIsLoading(true);
    setOrder(null);

    try {
      const data = await api.trackOrder(num, ph);
      setOrder(data);
    } catch (err: any) {
      setError(err.message || t('track.error', 'لم يتم العثور على طلب مطابق لرقم الطلب ورقم الهاتف.'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!orderNumber.trim()) {
      setError(t('track.order_required', 'يرجى إدخال رقم الطلب (مثال: OZ-123456)'));
      return;
    }
    if (!phone.trim()) {
      setError(t('track.phone_required', 'يرجى إدخال رقم الهاتف المسجل في الطلب'));
      return;
    }
    performTrack(orderNumber, phone);
  };

  const statusKey = order?.status || 'pending';
  const statusInfo = ORDER_STATUS_LABELS[statusKey]
    ? {
        label: getOrderStatusLabel(statusKey, language),
        color: ORDER_STATUS_LABELS[statusKey].color,
      }
    : {
        label: statusKey,
        color: 'text-neutral-400 bg-neutral-900 border-neutral-700',
      };

  // Timeline steps
  const steps = [
    { key: 'pending', title: t('track.step_placed', 'تم استلام الطلب'), desc: t('track.step_placed_desc', 'قيد المراجعة والتأكيد') },
    { key: 'confirmed', title: t('track.step_processing', 'جاري التجهيز'), desc: t('track.step_processing_desc', 'تجهيز وتغليف الموديلات') },
    { key: 'shipped', title: t('track.step_shipped', 'خرج للشحن'), desc: t('track.step_shipped_desc', 'مع شركة الشحن في الطريق إليك') },
    { key: 'delivered', title: t('track.step_delivered', 'تم التسليم'), desc: t('track.step_delivered_desc', 'تم تسليم الطلب ومعاينته بنجاح') },
  ];

  const getStepStatus = (stepKey: string) => {
    if (statusKey === 'cancelled') return 'cancelled';
    if (statusKey === 'returned') return 'returned';

    const orderHierarchy = ['pending', 'confirmed', 'shipped', 'delivered'];
    const currentIndex = orderHierarchy.indexOf(statusKey);
    const stepIndex = orderHierarchy.indexOf(stepKey);

    if (stepIndex < currentIndex) return 'completed';
    if (stepIndex === currentIndex) return 'current';
    return 'upcoming';
  };

  const BackIcon = isRtl ? ArrowRight : ArrowLeft;

  return (
    <div className={`min-h-screen py-3 sm:py-10 px-2.5 sm:px-6 max-w-5xl mx-auto ${isRtl ? 'text-right' : 'text-left'}`}>
      {/* Architectural Header */}
      <div data-oz-scene className="oz-page-hero px-5 py-6 sm:px-10 sm:py-12 mb-5 sm:mb-8">
        <button
          onClick={() => onNavigate('/')}
          className="inline-flex items-center gap-2 text-xs font-medium text-[#f5f2eb]/70 hover:text-white cursor-pointer transition-colors mb-3.5 sm:mb-5"
        >
          <BackIcon className="w-4 h-4" />
          <span>{t('track.back_to_home', 'العودة للرئيسية')}</span>
        </button>

        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 text-[10px] sm:text-[11px] font-semibold text-[#d8ae73] uppercase tracking-[0.18em]">
              <Truck className="w-3.5 h-3.5" />
              {t('track.eyebrow', 'تتبع الشحنة')}
            </span>
            <h1 className="oz-display-tight text-[1.95rem] sm:text-[3.3rem] text-[#f5f2eb]">
              {t('track.title', 'تتبع حالة طلبك')}
            </h1>
            <p className="text-xs sm:text-sm max-w-md text-[#f5f2eb]/70">
              {t('track.subtitle', 'أدخل رقم الطلب ورقم الهاتف المسجل لمتابعة خط سير الشحنة لحظة بلحظة.')}
            </p>
          </div>
        </div>
      </div>

      {/* Search Card */}
      <div className="oz-surface-stone p-6 sm:p-8 mb-8">
        <form onSubmit={handleSearch} className="space-y-4 sm:space-y-0 sm:grid sm:grid-cols-12 sm:gap-4 items-end">
          <div className="sm:col-span-5">
            <label className={`block text-xs font-bold mb-2 ${isDark ? 'text-neutral-300' : 'text-[#0d0d10]/80'}`}>
              {t('track.order_number_label', 'رقم الطلب')}
            </label>
            <input
              type="text"
              value={orderNumber}
              onChange={(e) => setOrderNumber(e.target.value)}
              placeholder={isRtl ? 'مثال: OZ-2026-1001' : 'e.g. OZ-2026-1001'}
              className={`w-full px-4 h-[46px] rounded-full border text-sm transition-all outline-none font-mono ${
                isDark
                  ? 'bg-[#0d0d10] border-white/15 text-white focus:border-[#d8ae73]'
                  : 'bg-white border-black/10 text-[#0d0d10] focus:border-[#0d0d10]'
              }`}
              dir="ltr"
            />
          </div>

          <div className="sm:col-span-4">
            <label className={`block text-xs font-bold mb-2 ${isDark ? 'text-neutral-300' : 'text-[#0d0d10]/80'}`}>
              {t('track.phone_label', 'رقم الهاتف')}
            </label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="01xxxxxxxxx"
              className={`w-full px-4 h-[46px] rounded-full border text-sm transition-all outline-none font-mono ${
                isDark
                  ? 'bg-[#0d0d10] border-white/15 text-white focus:border-[#d8ae73]'
                  : 'bg-white border-black/10 text-[#0d0d10] focus:border-[#0d0d10]'
              }`}
              dir="ltr"
            />
          </div>

          <div className="sm:col-span-3">
            <button
              type="submit"
              disabled={isLoading}
              className="oz-pill-cta oz-pill-cta--dark w-full justify-between h-[46px] disabled:opacity-50"
            >
              {isLoading ? (
                <div className="w-4 h-4 mx-auto border-2 border-current/25 border-t-current rounded-full animate-spin" />
              ) : (
                <>
                  <span>{t('track.track_btn', 'تتبع الطلب')}</span>
                  <span className="oz-pill-cta__circle">
                    <Search className="w-3.5 h-3.5" />
                  </span>
                </>
              )}
            </button>
          </div>
        </form>

        {error && (
          <div className="mt-4 p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Order Results */}
      {order && (
        <div className="space-y-6 animate-in fade-in slide-in-from-bottom-2 duration-300">
          {/* Status Header Box */}
          <div className="oz-surface-stone p-6 sm:p-8">
            <div className={`flex flex-wrap items-center justify-between gap-4 pb-6 border-b ${
              isDark ? 'border-white/10' : 'border-black/10'
            }`}>
              <div>
                <span className={`text-[11px] font-mono block mb-1 ${isDark ? 'text-neutral-400' : 'text-[#5a5752]'}`}>
                  {t('track.order_ref', 'مرجع الشحنة')}
                </span>
                <span className="text-xl sm:text-2xl font-black font-mono tracking-tight">
                  {order.order_number}
                </span>
                <span className={`text-xs block mt-1 flex items-center gap-1.5 ${isDark ? 'text-neutral-400' : 'text-[#5a5752]'}`}>
                  <Calendar className="w-3.5 h-3.5 opacity-70" />
                  {new Date(order.created_at).toLocaleDateString(isRtl ? 'ar-EG' : 'en-US', {
                    year: 'numeric',
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>

              <div className="text-end">
                <span className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-bold border ${statusInfo.color}`}>
                  {statusInfo.label}
                </span>
              </div>
            </div>

            {/* Special alert if cancelled or returned */}
            {statusKey === 'cancelled' && (
              <div className="mt-6 p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-3">
                <XCircle className="w-5 h-5 shrink-0 text-rose-500 dark:text-rose-400" />
                <div>
                  <div className="font-bold">{isRtl ? 'تم إلغاء هذا الطلب' : 'This order has been cancelled'}</div>
                  <div className="opacity-80 mt-0.5">{isRtl ? 'إذا كان لديك استفسار، تواصل مع فريق الدعم عبر واتساب.' : 'If you have any questions, contact our support team on WhatsApp.'}</div>
                </div>
              </div>
            )}

            {statusKey === 'returned' && (
              <div className="mt-6 p-4 rounded-2xl bg-orange-500/10 border border-orange-500/30 text-orange-700 dark:text-orange-300 text-xs flex items-center gap-3">
                <RotateCcw className="w-5 h-5 shrink-0 text-orange-500 dark:text-orange-400" />
                <div>
                  <div className="font-bold">{isRtl ? 'تم تسجيل هذا الطلب كمرتجع' : 'This order has been marked as returned'}</div>
                  <div className="opacity-80 mt-0.5">{isRtl ? 'تم استرجاع الشحنة بنجاح وفق سياسة الاستبدال والاسترجاع.' : 'The shipment was returned under our exchange and return policy.'}</div>
                </div>
              </div>
            )}

            {/* Step Timeline */}
            {statusKey !== 'cancelled' && statusKey !== 'returned' && (
              <div className="mt-8">
                <div data-oz-tracking-timeline className="grid grid-cols-1 sm:grid-cols-4 gap-3.5 relative">
                  {steps.map((st) => {
                    const stStatus = getStepStatus(st.key);
                    const isDone = stStatus === 'completed';
                    const isCurrent = stStatus === 'current';

                    return (
                      <div
                        key={st.key}
                        className={`relative p-4 rounded-[18px] border transition-all ${
                          isCurrent
                            ? isDark
                              ? 'bg-[#f5f2eb] border-[#f5f2eb] text-[#0d0d10] shadow-lg'
                              : 'bg-[#0d0d10] border-[#0d0d10] text-white shadow-md'
                            : isDone
                            ? isDark
                              ? 'bg-emerald-950/30 border-emerald-800/50 text-neutral-200'
                              : 'bg-emerald-50 border-emerald-200 text-emerald-950'
                            : isDark
                            ? 'bg-white/5 border-white/10 text-neutral-400'
                            : 'bg-white/70 border-black/8 text-[#5a5752]'
                        }`}
                      >
                        <div className="flex items-center gap-2 mb-2">
                          {isDone ? (
                            <CheckCircle className="w-4 h-4 text-emerald-500 dark:text-emerald-400 shrink-0" />
                          ) : isCurrent ? (
                            <div className={`w-3 h-3 rounded-full animate-pulse ${isDark ? 'bg-[#0d0d10]' : 'bg-[#d8ae73]'}`} />
                          ) : (
                            <div className="w-3 h-3 rounded-full border border-current opacity-40" />
                          )}
                          <span className="text-xs font-bold">{st.title}</span>
                        </div>
                        <p className="text-[11px] leading-relaxed opacity-80">{st.desc}</p>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Details & Items Grid */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
            {/* Items Card */}
            <div className="md:col-span-7 oz-surface-stone p-6">
              <h3 className="text-sm font-bold mb-4 flex items-center gap-2">
                <Package className="w-4 h-4 opacity-70" />
                <span>{t('track.ordered_items', 'الموديلات المطلوبة')}</span>
              </h3>

              <div className="space-y-2.5">
                {(order.order_items || order.items || []).map((it: any, i: number) => {
                  const pName =
                    it.product_name ||
                    it.product_name_snapshot ||
                    (isRtl ? 'موديل Outfit Zone' : 'Outfit Zone Piece');
                  const qty = Number(it.quantity) || 1;
                  const price = Number(it.unit_price) || 0;

                  return (
                    <div
                      key={i}
                      className={`p-3.5 rounded-[16px] flex items-center justify-between gap-3 text-xs ${
                        isDark ? 'bg-white/5' : 'bg-white/85'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-bold truncate text-sm">{pName}</div>
                        <div className={`mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 ${isDark ? 'text-neutral-400' : 'text-[#5a5752]'}`}>
                          <span>{isRtl ? 'المقاس:' : 'Size:'} <b>{it.size || '-'}</b></span>
                          <span>{isRtl ? 'اللون:' : 'Color:'} <b>{it.color || '-'}</b></span>
                          <span>{isRtl ? 'الكمية:' : 'Qty:'} <b>{qty}</b></span>
                        </div>
                      </div>
                      <div className="text-end font-mono-numbers font-bold shrink-0 px-3 py-1 rounded-full bg-[#0d0d10] text-white dark:bg-[#f5f2eb] dark:text-[#0d0d10]">
                        {formatPrice(it.line_total || price * qty, language)}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Price Breakdown */}
              <div className={`mt-6 pt-4 border-t space-y-2 text-xs ${
                isDark ? 'border-white/10' : 'border-black/10'
              }`}>
                <div className={`flex justify-between ${isDark ? 'text-neutral-400' : 'text-[#5a5752]'}`}>
                  <span>{t('track.subtotal', 'مجموع الموديلات')}</span>
                  <span className="font-mono-numbers tabular-nums">{formatPrice(order.subtotal, language)}</span>
                </div>

                {order.coupon_code && Number(order.discount_amount) > 0 && (
                  <div className="flex justify-between text-emerald-600 dark:text-emerald-400 font-semibold">
                    <span className="flex items-center gap-1.5">
                      <Tag className="w-3.5 h-3.5" />
                      <span>{isRtl ? `كوبون الخصم (${order.coupon_code})` : `Coupon (${order.coupon_code})`}</span>
                    </span>
                    <span className="font-mono-numbers tabular-nums">-{formatPrice(order.discount_amount, language)}</span>
                  </div>
                )}

                <div className={`flex justify-between ${isDark ? 'text-neutral-400' : 'text-[#5a5752]'}`}>
                  <span>{t('track.shipping_fee', 'الشحن والتوصيل')}</span>
                  <span className="font-mono-numbers tabular-nums">{formatPrice(order.shipping_fee, language)}</span>
                </div>

                <div className={`flex justify-between text-sm font-bold pt-2 border-t ${
                  isDark ? 'border-white/10 text-[#f5f2eb]' : 'border-black/10 text-[#0d0d10]'
                }`}>
                  <span>{t('track.total_cod', 'الإجمالي (دفع عند الاستلام)')}</span>
                  <span className="font-mono-numbers tabular-nums text-base">{formatPrice(order.total, language)}</span>
                </div>
              </div>
            </div>

            {/* Delivery Address Card */}
            <div className="md:col-span-5 oz-page-hero p-6 flex flex-col justify-between">
              <div>
                <h3 className="text-sm font-bold mb-4 flex items-center gap-2 text-[#f5f2eb]">
                  <MapPin className="w-4 h-4 text-[#d8ae73]" />
                  <span>{t('track.delivery_details', 'تفاصيل الشحن والتوصيل')}</span>
                </h3>

                <div className="space-y-3 text-xs text-[#f5f2eb]/85">
                  <div>
                    <span className="text-[#f5f2eb]/55 block mb-0.5">{isRtl ? 'اسم المستلم:' : 'Recipient:'}</span>
                    <span className="font-bold text-sm text-[#f5f2eb]">{order.customer_name}</span>
                  </div>
                  <div>
                    <span className="text-[#f5f2eb]/55 block mb-0.5">{isRtl ? 'رقم الهاتف:' : 'Phone:'}</span>
                    <span className="font-mono-numbers font-semibold text-[#f5f2eb]" dir="ltr">{order.phone}</span>
                  </div>
                  <div>
                    <span className="text-[#f5f2eb]/55 block mb-0.5">{isRtl ? 'عنوان الشحن:' : 'Shipping Address:'}</span>
                    <span className="font-medium leading-relaxed block">
                      {order.governorate} - {order.city} - {order.address}
                    </span>
                  </div>
                  {order.notes && (
                    <div>
                      <span className="text-[#f5f2eb]/55 block mb-0.5">{isRtl ? 'ملاحظات التوصيل:' : 'Delivery Notes:'}</span>
                      <span className="italic text-[#f5f2eb]/75">{order.notes}</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-6 pt-4 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => onNavigate('/products')}
                  className="oz-pill-cta oz-pill-cta--light w-full justify-between"
                >
                  <span>{t('track.continue_shopping', 'تصفح تشكيلة الستريت وير')}</span>
                  <span className="oz-pill-cta__circle text-xs">{isRtl ? '←' : '→'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
