import React from 'react';
import { ShieldCheck, Truck, RotateCcw } from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { useTheme } from '../../context/ThemeContext';
import { useLanguage } from '../../context/LanguageContext';
import { SEO_CATEGORIES } from '../../data/seoCategories';
import { OutfitZoneLogo } from '../common/OutfitZoneLogo';

interface FooterProps {
  onNavigate: (path: string) => void;
}

export const Footer: React.FC<FooterProps> = ({ onNavigate }) => {
  const { settings, content, socialLinks } = useStore();
  const { isDark } = useTheme();
  const { t, language } = useLanguage();
  const isAr = language === 'ar';

  const showTrust = content ? content.show_trust : true;
  const brandName = (settings?.store_name || 'Outfit Zone').replace(/\bzone\b/, 'Zone');

  const linkClass = isDark
    ? 'text-neutral-400 hover:text-[var(--oz-accent)] transition-colors cursor-pointer'
    : 'text-stone-600 hover:text-[var(--oz-accent)] transition-colors cursor-pointer';

  const quickLinks = [
    { path: '/', label: t('nav.home', 'الرئيسية') },
    { path: '/products', label: t('footer.all_products', 'جميع المنتجات') },
    ...Object.values(SEO_CATEGORIES).map((category) => ({
      path: `/category/${category.slug}`,
      label: category.nav,
    })),
    { path: '/guides', label: isAr ? 'أدلة الشراء' : 'Buying Guides' },
    { path: '/size-calculator', label: isAr ? 'حاسبة المقاسات' : 'Size Calculator' },
    { path: '/about', label: t('footer.about_brand', 'قصة البراند') },
    { path: '/contact', label: t('nav.contact', 'تواصل معنا') },
    { path: '/track', label: t('nav.track', 'تتبع طلبك') },
    { path: '/account', label: t('nav.account', 'حسابي') },
  ];

  return (
    <footer
      data-oz-motion-footer
      className={`border-t mt-16 pb-20 md:pb-8 transition-colors ${
        isDark
          ? 'bg-[#060608] border-white/10 text-neutral-400'
          : 'bg-[#efede7] border-black/8 text-stone-600'
      }`}
    >
      {/* Trust Elements Band */}
      {showTrust && (
        <div
          className={`border-b py-10 px-4 sm:px-6 ${
            isDark ? 'border-white/10' : 'border-black/8'
          }`}
        >
          <div className="max-w-7xl mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
            {[
              {
                icon: Truck,
                title: t('footer.cod_title', 'الدفع عند الاستلام'),
                text: isAr
                  ? content?.cod_text ||
                    'ادفع كاش فقط عندما تستلم طلبك عند باب بيتك في أي محافظة داخل مصر.'
                  : content?.cod_text_en ||
                    'Pay cash on delivery when you receive your order across Egypt.',
                show: true,
              },
              {
                icon: ShieldCheck,
                title: t('footer.inspection_title', 'معاينة مجانية عند الاستلام'),
                text: isAr
                  ? content?.inspection_text ||
                    'يمكنك فتح الشحنة ومعاينة الخامة والمقاس بحضور مندوب الشحن قبل السداد.'
                  : content?.inspection_text_en ||
                    'Open and inspect your order with the courier before paying.',
                show: Boolean(settings?.inspection_available ?? true),
              },
              {
                icon: RotateCcw,
                title: t('footer.exchange_title', 'استبدال المقاس'),
                text: isAr
                  ? content?.exchange_policy ||
                    settings?.exchange_policy ||
                    'استبدال المقاس متاح خلال 14 يوم من الاستلام بكل سهولة.'
                  : content?.exchange_policy_en ||
                    'Easy size replacement within 14 days of delivery.',
                show: true,
              },
            ]
              .filter((item) => item.show)
              .map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.title}
                    className={`flex items-start gap-3.5 p-5 rounded-2xl border text-start ${
                      isDark
                        ? 'bg-[#0e0e12] border-white/8'
                        : 'bg-white border-black/8'
                    }`}
                  >
                    <div className="w-10 h-10 rounded-xl oz-accent-pill flex items-center justify-center shrink-0">
                      <Icon className="w-5 h-5" />
                    </div>
                    <div>
                      <h3
                        className={`text-sm font-bold mb-1 ${
                          isDark ? 'text-white' : 'text-[#111114]'
                        }`}
                      >
                        {item.title}
                      </h3>
                      <p
                        className={`text-xs leading-relaxed ${
                          isDark ? 'text-neutral-400' : 'text-stone-600'
                        }`}
                      >
                        {item.text}
                      </p>
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* Main Footer Columns */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-12 pb-6">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10 text-start">
          {/* Brand Info */}
          <div className="md:col-span-4 space-y-4">
            <OutfitZoneLogo
              variant="lockup"
              appearance={isDark ? 'on-dark' : 'on-light'}
              className="h-[64px]"
            />

            <p
              className={`text-xs max-w-sm leading-relaxed ${
                isDark ? 'text-neutral-400' : 'text-stone-600'
              }`}
            >
              {isAr
                ? content?.footer_text ||
                  'متجر مصري للأحذية والسنيكرز والملابس الرجالي، بمقاسات حقيقية وصور للمنتج نفسه والدفع عند الاستلام داخل كل المحافظات.'
                : content?.footer_text_en ||
                  t(
                    'footer.brand_desc',
                    'An Egyptian store for shoes, sneakers and men’s clothing, with real sizes, actual product photos and cash on delivery.'
                  )}
            </p>

            {/* Social Links */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {[
                { label: 'Instagram', url: socialLinks.instagram },
                { label: 'Facebook', url: socialLinks.facebook },
                { label: 'TikTok', url: socialLinks.tiktok },
                { label: 'Messenger', url: socialLinks.messenger },
              ]
                .filter((s) => Boolean(s.url))
                .map((social) => (
                  <a
                    key={social.label}
                    href={social.url!}
                    target="_blank"
                    rel="noreferrer noopener"
                    className={`px-3 py-1.5 rounded-full text-[11px] font-bold border transition-colors ${
                      isDark
                        ? 'border-white/10 bg-white/4 text-neutral-200 hover:border-[var(--oz-accent-border)] hover:text-[var(--oz-accent)]'
                        : 'border-black/10 bg-white text-stone-700 hover:border-[var(--oz-accent-border)] hover:text-[var(--oz-accent)]'
                    }`}
                  >
                    {social.label}
                  </a>
                ))}
            </div>
          </div>

          {/* Quick Links — Balanced 2-Column Subgrid */}
          <div className="md:col-span-5 space-y-4">
            <h3
              className={`text-xs font-extrabold uppercase tracking-wider ${
                isDark ? 'text-white' : 'text-[#111114]'
              }`}
            >
              {t('footer.quick_nav', 'التنقل السريع')}
            </h3>

            <ul className="grid grid-cols-2 gap-x-6 gap-y-2.5 text-xs">
              {quickLinks.map((item) => (
                <li key={item.path}>
                  <a
                    href={item.path}
                    onClick={(event) => {
                      event.preventDefault();
                      onNavigate(item.path);
                    }}
                    className={linkClass}
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          {/* Policies & Shipping */}
          <div className="md:col-span-3 space-y-4">
            <h3
              className={`text-xs font-extrabold uppercase tracking-wider ${
                isDark ? 'text-white' : 'text-[#111114]'
              }`}
            >
              {t('footer.policies', 'السياسات والشحن')}
            </h3>

            <ul className="space-y-2.5 text-xs">
              {[
                { path: '/policies/returns', label: isAr ? 'سياسة الاسترجاع' : 'Returns Policy' },
                { path: '/policies/shipping', label: isAr ? 'الشحن والتوصيل' : 'Shipping & Delivery' },
                { path: '/policies/exchange', label: isAr ? 'استبدال المقاس' : 'Size Exchange' },
              ].map((item) => (
                <li key={item.path}>
                  <a
                    href={item.path}
                    onClick={(event) => {
                      event.preventDefault();
                      onNavigate(item.path);
                    }}
                    className={`font-semibold underline-offset-4 hover:underline ${
                      isDark
                        ? 'text-neutral-200 hover:text-[var(--oz-accent)]'
                        : 'text-stone-800 hover:text-[var(--oz-accent)]'
                    }`}
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>

            <div
              className={`pt-3 mt-3 border-t space-y-1.5 text-[11px] leading-relaxed ${
                isDark
                  ? 'border-white/8 text-neutral-400'
                  : 'border-black/8 text-stone-600'
              }`}
            >
              <p>
                {isAr
                  ? content?.return_policy || settings?.return_policy || 'الإرجاع متاح خلال 3 أيام من الاستلام.'
                  : content?.return_policy_en || 'Returns available within 3 days of delivery.'}
              </p>
              <p>
                {isAr
                  ? content?.shipping_text || 'رسوم التوصيل حسب المحافظة وتظهر في صفحة الدفع.'
                  : content?.shipping_text_en || 'Delivery fee depends on your governorate.'}
              </p>
            </div>
          </div>
        </div>

        {/* Clean Copyright Row */}
        <div
          className={`mt-10 pt-6 border-t flex flex-col sm:flex-row items-center justify-between text-[11px] gap-3 sm:ps-14 ${
            isDark
              ? 'border-white/10 text-neutral-400'
              : 'border-black/8 text-stone-600'
          }`}
        >
          <p>
            © {new Date().getFullYear()} {brandName}. {t('footer.rights', 'جميع الحقوق محفوظة.')}
          </p>
          <p className="font-mono text-[10px] tracking-[0.2em] oz-accent-text font-semibold">
            EGYPTIAN STREETWEAR BRAND
          </p>
        </div>
      </div>
    </footer>
  );
};