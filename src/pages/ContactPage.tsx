import React from 'react';
import { MessageCircle, ShieldCheck, Clock } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { useTheme } from '../context/ThemeContext';
import { useLanguage } from '../context/LanguageContext';
import { DepthVeil } from '../components/webgl/DepthVeil';

export const ContactPage: React.FC = () => {
  const { content, getWhatsAppUrl, socialLinks, contactSocial } = useStore();
  const { isDark } = useTheme();
  const { isRtl } = useLanguage();

  return (
    <div data-oz-scene className="max-w-5xl mx-auto px-2.5 sm:px-6 py-3 sm:py-10 text-start space-y-5 sm:space-y-8 w-full max-w-full overflow-x-hidden">
      {/* Architectural Header */}
      <div data-reveal className="oz-page-hero px-5 py-7 sm:px-10 sm:py-12 space-y-2.5 sm:space-y-3">
        <DepthVeil intensity={0.2} className="oz-hero-veil" />
        <span className="inline-block text-[10px] sm:text-[11px] font-semibold text-[#d8ae73] uppercase tracking-[0.18em]">
          + {isRtl ? 'خدمة العملاء والدعم' : 'Customer Support'}
        </span>
        <h1 className="oz-display-tight text-[1.95rem] sm:text-[3.4rem] text-[#f5f2eb]">
          {isRtl ? 'تواصل مع Outfit Zone' : 'Contact Outfit Zone'}
        </h1>
        <p className="text-xs sm:text-sm text-[#f5f2eb]/70 max-w-xl leading-relaxed">
          {isRtl
            ? content?.contact_text || 'نحن هنا لمساعدتك في استفسارات المقاسات، تتبع شحنتك، أو أي استفسار يخص طلبك.'
            : content?.contact_text_en || 'We are here to help with sizing questions, tracking your order, or any inquiry.'}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
        {/* WhatsApp & Phone Support Box */}
        <div data-reveal className="oz-surface-stone p-6 sm:p-8 space-y-6">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-full bg-[#25D366]/15 flex items-center justify-center text-[#16a34a] dark:text-[#25D366]">
              <MessageCircle className="w-5 h-5 fill-current" />
            </div>
            <div>
              <h2 className="text-base font-bold">{isRtl ? 'دعم WhatsApp المباشر' : 'Direct WhatsApp Support'}</h2>
              <p className={`text-xs ${isDark ? 'text-neutral-400' : 'text-[#5a5752]'}`}>{isRtl ? 'أسرع وسيلة للتواصل معنا على مدار اليوم' : 'The fastest way to reach us anytime'}</p>
            </div>
          </div>

          <p className={`text-xs leading-relaxed ${isDark ? 'text-neutral-300' : 'text-[#0d0d10]/80'}`}>
            {isRtl ? 'اضغط على الزر أدناه لمراسلتنا مباشرة على واتساب. يمكنك الاستفسار عن تفاصيل أي موديل أو إرسال رقم طلبك لمتابعته فورًا.' : 'Click below to message us directly on WhatsApp for sizing help or order tracking.'}
          </p>

          <a
            href={getWhatsAppUrl(isRtl ? 'مرحبًا Outfit Zone، أريد الاستفسار عن منتجاتكم وخدمة التوصيل.' : 'Hello Outfit Zone, I have an inquiry about your products and delivery.')}
            target="_blank"
            rel="noreferrer noopener"
            className="w-full h-[46px] px-6 bg-[#25D366] hover:bg-[#20ba59] text-white font-bold text-xs sm:text-sm rounded-full flex items-center justify-center gap-2 transition-colors shadow-md cursor-pointer"
          >
            <MessageCircle className="w-4 h-4 fill-current" />
            <span>{isRtl ? 'محادثة واتساب فورية' : 'Instant WhatsApp Chat'}</span>
          </a>

          {/* Direct Phone Number */}
          {contactSocial?.phone_number && (
            <div className={`px-4 py-3 rounded-full flex items-center justify-between text-xs ${
              isDark ? 'bg-white/5' : 'bg-white/80'
            }`}>
              <span className={isDark ? 'text-neutral-400' : 'text-[#5a5752]'}>{isRtl ? 'الاتصال المباشر / هاتف:' : 'Direct Phone Call:'}</span>
              <a
                href={`tel:${contactSocial.phone_number}`}
                className="font-mono-numbers font-bold hover:underline"
                dir="ltr"
              >
                {contactSocial.phone_number}
              </a>
            </div>
          )}

          <div className={`pt-4 border-t flex items-center gap-2 text-[11px] ${
            isDark ? 'border-white/10 text-neutral-400' : 'border-black/10 text-[#5a5752]'
          }`}>
            <Clock className="w-4 h-4" />
            <span>{isRtl ? 'ساعات الرد: يوميًا من 10 صباحًا حتى 11 مساءً' : 'Support hours: Daily 10 AM - 11 PM'}</span>
          </div>
        </div>

        {/* Social Accounts & Trust */}
        <div className="space-y-5">
          <div data-reveal className="oz-surface-stone p-6 sm:p-7 space-y-4">
            <h3 className="text-sm font-bold">{isRtl ? 'حساباتنا على منصات التواصل' : 'Our Social Media Channels'}</h3>
            <p className={`text-xs ${isDark ? 'text-neutral-400' : 'text-[#5a5752]'}`}>
              {isRtl ? 'تابع أحدث دروبات الستريت وير وكواليس التصوير والموديلات الجديدة أولاً بأول.' : 'Follow the latest streetwear drops, behind the scenes, and new releases.'}
            </p>

            <div className="space-y-2.5 pt-1 text-xs">
              {socialLinks.instagram && (
                <a
                  href={socialLinks.instagram}
                  target="_blank"
                  rel="noreferrer noopener"
                  className={`flex items-center justify-between px-4 py-3 rounded-full transition-colors ${
                    isDark ? 'bg-white/5 hover:bg-white/10 text-[#f5f2eb]' : 'bg-white/85 hover:bg-white text-[#0d0d10]'
                  }`}
                >
                  <span className="font-semibold">Instagram</span>
                  <span className="opacity-65 text-[11px]">{isRtl ? 'متابعة ↖' : 'Follow ↗'}</span>
                </a>
              )}

              {socialLinks.facebook && (
                <a
                  href={socialLinks.facebook}
                  target="_blank"
                  rel="noreferrer noopener"
                  className={`flex items-center justify-between px-4 py-3 rounded-full transition-colors ${
                    isDark ? 'bg-white/5 hover:bg-white/10 text-[#f5f2eb]' : 'bg-white/85 hover:bg-white text-[#0d0d10]'
                  }`}
                >
                  <span className="font-semibold">Facebook</span>
                  <span className="opacity-65 text-[11px]">{isRtl ? 'متابعة ↖' : 'Follow ↗'}</span>
                </a>
              )}

              {socialLinks.tiktok && (
                <a
                  href={socialLinks.tiktok}
                  target="_blank"
                  rel="noreferrer noopener"
                  className={`flex items-center justify-between px-4 py-3 rounded-full transition-colors ${
                    isDark ? 'bg-white/5 hover:bg-white/10 text-[#f5f2eb]' : 'bg-white/85 hover:bg-white text-[#0d0d10]'
                  }`}
                >
                  <span className="font-semibold">TikTok</span>
                  <span className="opacity-65 text-[11px]">{isRtl ? 'متابعة ↖' : 'Follow ↗'}</span>
                </a>
              )}

              {socialLinks.messenger && (
                <a
                  href={socialLinks.messenger}
                  target="_blank"
                  rel="noreferrer noopener"
                  className={`flex items-center justify-between px-4 py-3 rounded-full transition-colors ${
                    isDark ? 'bg-white/5 hover:bg-white/10 text-[#f5f2eb]' : 'bg-white/85 hover:bg-white text-[#0d0d10]'
                  }`}
                >
                  <span className="font-semibold">Messenger</span>
                  <span className="opacity-65 text-[11px]">{isRtl ? 'مراسلة ↖' : 'Message ↗'}</span>
                </a>
              )}
            </div>
          </div>

          <div data-reveal className="oz-surface-stone p-6 space-y-2.5 text-xs">
            <div className="flex items-center gap-2 font-bold">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>{isRtl ? 'سياسة التوصيل والمعاينة' : 'Delivery & Inspection Policy'}</span>
            </div>
            <p className={`leading-relaxed ${isDark ? 'text-neutral-400' : 'text-[#5a5752]'}`}>
              {isRtl
                ? content?.shipping_text || 'جميع الطلبات يتم شحنها لجميع المحافظات بنظام الدفع عند الاستلام كاش. يمكنك معاينة الطلب والتأكد من مطابقة المقاس قبل الدفع.'
                : content?.shipping_text_en || 'All orders are shipped across all Egyptian governorates with Cash on Delivery. You can inspect the pieces and check sizes before payment.'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
