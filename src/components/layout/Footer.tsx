import React from 'react';
import { ShieldCheck, Truck, RotateCcw } from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { useLanguage } from '../../context/LanguageContext';
import { SEO_CATEGORIES } from '../../data/seoCategories';
import { getLocalizedCategoryName } from '../../utils/constants';

interface FooterProps {
  onNavigate: (path: string) => void;
}

/**
 * Architectural rounded matte-obsidian footer matching the homepage hero & statement band.
 */
export const Footer: React.FC<FooterProps> = ({ onNavigate }) => {
  const { settings, content, socialLinks, categories } = useStore();
  const { t, language } = useLanguage();
  const isAr = language === 'ar';

  const showTrust = content ? content.show_trust : true;
  const brandName = (settings?.store_name || 'Outfit Zone').replace(/\bzone\b/, 'Zone');

  const linkClass =
    'text-[#f6f4ef]/65 hover:text-white transition-colors cursor-pointer';

  const englishSeoNav: Record<string, string> = {
    shoes: 'Shoes',
    't-shirts': 'T-Shirts',
    'sweatshirts-hoodies': 'Hoodies & Sweatshirts',
    jackets: 'Jackets',
    pants: 'Pants',
    accessories: 'Accessories',
    'tracksuits-sets': 'Tracksuits & Sets',
    'full-outfit': 'Full Outfit',
    bundles: 'Special Offers',
  };

  const quickLinks = [
    { path: '/', label: t('nav.home', 'الرئيسية') },
    { path: '/products', label: t('footer.all_products', 'جميع المنتجات') },
    // «طقم كامل» (bundles) left the quick nav at his request. New Arrivals takes
    // the slot: it is a real shelf (/products?filter=new) with stock behind it,
    // and the big sizes the store does better than most live there.
    { path: '/products?filter=new', label: isAr ? 'وصل حديثًا' : 'New Arrivals' },
    ...Object.values(SEO_CATEGORIES)
      .filter((category) => category.slug !== 'bundles')
      .map((category) => {
      const storeMatch = categories.find(
        (c) => (c.slug || '').trim().toLowerCase() === category.slug.toLowerCase()
      );
      const label = isAr
        ? category.nav
        : getLocalizedCategoryName(category.nav, language, category.slug) ||
          storeMatch?.name_en ||
          englishSeoNav[category.slug] ||
          category.nav;
      return {
        path: `/category/${category.slug}`,
        label,
      };
    }),
    { path: '/guides', label: isAr ? 'أدلة الشراء' : 'Buying Guides' },
    { path: '/size-calculator', label: isAr ? 'حاسبة المقاسات' : 'Size Calculator' },
    { path: '/about', label: t('footer.about_brand', 'قصة البراند') },
    { path: '/contact', label: t('nav.contact', 'تواصل معنا') },
    { path: '/track', label: t('nav.track', 'تتبع طلبك') },
    { path: '/account', label: t('nav.account', 'حسابي') },
  ];

  return (
    <div className="w-full max-w-[1480px] mx-auto px-2.5 sm:px-4 md:px-[18px] mt-6 sm:mt-10 pb-24 md:pb-6">
      <footer
        data-oz-motion-footer
        className="rounded-[26px] sm:rounded-[30px] bg-[#0d0d10] dark:bg-[#131318] dark:border dark:border-white/8 text-[#f6f4ef]/75 overflow-hidden"
      >
        {/* Trust Elements Hairline Strip */}
        {showTrust && (
          <div className="border-b border-white/10 px-5 sm:px-10 py-7 sm:py-8">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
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
                  icon: Truck,
                  title: t('footer.shipping_title', 'الشحن لكل المحافظات'),
                  text: isAr
                    ? `التوصيل بيوصل لكل محافظات مصر بـ ${Number(settings?.shipping_fee ?? 80)} جنيه، والدفع عند الاستلام.`
                    : `Delivery reaches every governorate in Egypt for ${Number(settings?.shipping_fee ?? 80)} EGP, paid cash on arrival.`,
                  show: true,
                },
              ]
                .filter((item) => item.show)
                .map((item) => {
                  const Icon = item.icon;
                  return (
                    <div key={item.title} className="flex items-start gap-3.5 text-start">
                      <div className="w-10 h-10 rounded-full border border-white/14 bg-white/6 flex items-center justify-center shrink-0 text-[#d8ae73]">
                        <Icon className="w-4 h-4" />
                      </div>
                      <div>
                        <h3 className="text-sm font-bold text-white mb-1">
                          {item.title}
                        </h3>
                        <p className="text-xs leading-relaxed text-[#f6f4ef]/60">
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
        <div className="px-5 sm:px-10 pt-10 pb-8">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-10 text-start">
            {/* Brand Info */}
            <div className="md:col-span-4 space-y-4">
              <button
                type="button"
                onClick={() => onNavigate('/')}
                aria-label={isAr ? 'Outfit Zone — الرئيسية' : 'Outfit Zone Home'}
                className="cursor-pointer block"
              >
                <img
                  src="/brand/logo-white.png"
                  alt="Outfit Zone"
                  width={404}
                  height={348}
                  draggable={false}
                  className="h-[40px] w-auto block select-none"
                />
              </button>

              <p className="text-xs max-w-sm leading-relaxed text-[#f6f4ef]/60">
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
                      className="px-3.5 py-1.5 rounded-full text-[11px] font-semibold border border-white/14 bg-white/5 text-[#f6f4ef]/85 hover:bg-white hover:text-[#0d0d10] transition-colors"
                    >
                      {social.label}
                    </a>
                  ))}
              </div>
            </div>

            {/* Quick Links */}
            <div className="md:col-span-5 space-y-4">
              <h3 className="text-xs font-bold tracking-wider text-white">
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
              <h3 className="text-xs font-bold tracking-wider text-white">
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
                      className="text-white font-semibold underline-offset-4 hover:underline"
                    >
                      {item.label}
                    </a>
                  </li>
                ))}
              </ul>

              <div className="pt-3 mt-3 border-t border-white/10 space-y-1.5 text-[11px] leading-relaxed text-[#f6f4ef]/55">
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
          <div className="mt-10 pt-5 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between text-[11px] gap-2 text-[#f6f4ef]/55">
            <p>
              © {new Date().getFullYear()} {brandName}. {t('footer.rights', 'جميع الحقوق محفوظة.')}
            </p>
            <p className="text-[11px] tracking-[0.14em] text-[#d8ae73] font-semibold">
              {isAr ? 'القاهرة · مصر' : 'CAIRO · EGYPT'}
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
};