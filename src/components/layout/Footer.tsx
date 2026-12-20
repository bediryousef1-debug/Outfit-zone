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

  return (
    <footer
      data-oz-motion-footer
      className={`border-t mt-16 transition-colors ${
        isDark
          ? 'bg-black border-neutral-900 text-neutral-400'
          : 'bg-neutral-100 border-neutral-200 text-neutral-600'
      }`}
    >
      {/* Trust Elements Section */}
      {showTrust && (
        <div
          className={`border-b py-10 px-4 sm:px-6 ${
            isDark ? 'border-neutral-900' : 'border-neutral-200'
          }`}
        >
          <div className="max-w-7xl mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {/* Cash on Delivery */}
            <div
              className={`flex items-start gap-3 p-4 rounded-lg border ${
                isDark
                  ? 'bg-neutral-950/40 border-neutral-900'
                  : 'bg-white border-neutral-200'
              }`}
            >
              <Truck
                className={`w-5 h-5 mt-0.5 shrink-0 ${
                  isDark ? 'text-neutral-200' : 'text-neutral-700'
                }`}
              />

              <div>
                <h3
                  className={`text-sm font-semibold mb-1 ${
                    isDark ? 'text-white' : 'text-neutral-900'
                  }`}
                >
                  {t('footer.cod_title', 'الدفع عند الاستلام')}
                </h3>

                <p
                  className={`text-xs leading-relaxed ${
                    isDark ? 'text-neutral-400' : 'text-neutral-600'
                  }`}
                >
                  {isAr
                    ? (
                        content?.cod_text ||
                        'ادفع كاش فقط عندما تستلم طلبك عند باب بيتك في أي محافظة داخل مصر.'
                      )
                    : (
                        content?.cod_text_en ||
                        'Pay cash on delivery when you receive your order at your doorstep across Egypt.'
                      )}
                </p>
              </div>
            </div>

            {/* Free Inspection */}
            {settings?.inspection_available && (
              <div
                className={`flex items-start gap-3 p-4 rounded-lg border ${
                  isDark
                    ? 'bg-neutral-950/40 border-neutral-900'
                    : 'bg-white border-neutral-200'
                }`}
              >
                <ShieldCheck
                  className={`w-5 h-5 mt-0.5 shrink-0 ${
                    isDark ? 'text-neutral-200' : 'text-neutral-700'
                  }`}
                />

                <div>
                  <h3
                    className={`text-sm font-semibold mb-1 ${
                      isDark ? 'text-white' : 'text-neutral-900'
                    }`}
                  >
                    {t('footer.inspection_title', 'معاينة مجانية عند الاستلام')}
                  </h3>

                  <p
                    className={`text-xs leading-relaxed ${
                      isDark ? 'text-neutral-400' : 'text-neutral-600'
                    }`}
                  >
                    {isAr
                      ? (
                          content?.inspection_text ||
                          'يمكنك فتح الشحنة ومعاينة الخامة والمقاس بحضور مندوب الشحن قبل سداد المبلغ.'
                        )
                      : (
                          content?.inspection_text_en ||
                          'Open and inspect your order with the courier before paying.'
                        )}
                  </p>
                </div>
              </div>
            )}

            {/* Size Exchange */}
            <div
              className={`flex items-start gap-3 p-4 rounded-lg border ${
                isDark
                  ? 'bg-neutral-950/40 border-neutral-900'
                  : 'bg-white border-neutral-200'
              }`}
            >
              <RotateCcw
                className={`w-5 h-5 mt-0.5 shrink-0 ${
                  isDark ? 'text-neutral-200' : 'text-neutral-700'
                }`}
              />

              <div>
                <h3
                  className={`text-sm font-semibold mb-1 ${
                    isDark ? 'text-white' : 'text-neutral-900'
                  }`}
                >
                  {t('footer.exchange_title', 'استبدال المقاس')}
                </h3>

                <p
                  className={`text-xs leading-relaxed ${
                    isDark ? 'text-neutral-400' : 'text-neutral-600'
                  }`}
                >
                  {isAr
                    ? (
                        content?.exchange_policy ||
                        settings?.exchange_policy ||
                        'استبدال المقاس متاح خلال 14 يوم من الاستلام بكل سهولة.'
                      )
                    : (
                        content?.exchange_policy_en ||
                        'Easy size replacement within 14 days of delivery.'
                      )}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main Footer Links */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
          {/* Brand Info with Official Logo */}
          <div className="md:col-span-2 space-y-3">
            <OutfitZoneLogo variant="lockup" className="h-[72px]" />

            <p
              className={`text-xs max-w-md leading-relaxed mt-2 ${
                isDark ? 'text-neutral-400' : 'text-neutral-600'
              }`}
            >
              {isAr
                ? (
                    content?.footer_text ||
                    'متجر مصري للأحذية والسنيكرز والملابس الرجالي، بمقاسات حقيقية وصور للمنتج نفسه والدفع عند الاستلام داخل كل المحافظات.'
                  )
                : (
                    content?.footer_text_en ||
                    t(
                      'footer.brand_desc',
                      'An Egyptian store for shoes, sneakers and men’s clothing, with real sizes, photos of the actual product and cash on delivery.'
                    )
                  )}
            </p>

            {/* Social Links (only display if enabled) */}
            <div className="flex items-center gap-4 pt-2 text-xs">
              {socialLinks.instagram && (
                <a
                  href={socialLinks.instagram}
                  target="_blank"
                  rel="noreferrer noopener"
                  className={`transition-colors ${
                    isDark
                      ? 'text-neutral-400 hover:text-white'
                      : 'text-neutral-600 hover:text-neutral-900'
                  }`}
                >
                  Instagram
                </a>
              )}

              {socialLinks.facebook && (
                <>
                  {socialLinks.instagram && (
                    <span
                      className={
                        isDark ? 'text-neutral-700' : 'text-neutral-300'
                      }
                    >
                      ·
                    </span>
                  )}

                  <a
                    href={socialLinks.facebook}
                    target="_blank"
                    rel="noreferrer noopener"
                    className={`transition-colors ${
                      isDark
                        ? 'text-neutral-400 hover:text-white'
                        : 'text-neutral-600 hover:text-neutral-900'
                    }`}
                  >
                    Facebook
                  </a>
                </>
              )}

              {socialLinks.tiktok && (
                <>
                  {(socialLinks.instagram || socialLinks.facebook) && (
                    <span
                      className={
                        isDark ? 'text-neutral-700' : 'text-neutral-300'
                      }
                    >
                      ·
                    </span>
                  )}

                  <a
                    href={socialLinks.tiktok}
                    target="_blank"
                    rel="noreferrer noopener"
                    className={`transition-colors ${
                      isDark
                        ? 'text-neutral-400 hover:text-white'
                        : 'text-neutral-600 hover:text-neutral-900'
                    }`}
                  >
                    TikTok
                  </a>
                </>
              )}

              {socialLinks.messenger && (
                <>
                  {(socialLinks.instagram ||
                    socialLinks.facebook ||
                    socialLinks.tiktok) && (
                    <span
                      className={
                        isDark ? 'text-neutral-700' : 'text-neutral-300'
                      }
                    >
                      ·
                    </span>
                  )}

                  <a
                    href={socialLinks.messenger}
                    target="_blank"
                    rel="noreferrer noopener"
                    className={`transition-colors ${
                      isDark
                        ? 'text-neutral-400 hover:text-white'
                        : 'text-neutral-600 hover:text-neutral-900'
                    }`}
                  >
                    Messenger
                  </a>
                </>
              )}
            </div>
          </div>

          {/* Quick Links */}
          <div className="space-y-3">
            <h3
              className={`text-xs font-bold uppercase tracking-wider ${
                isDark ? 'text-neutral-300' : 'text-neutral-800'
              }`}
            >
              {t('footer.quick_nav', 'التنقل السريع')}
            </h3>

            <ul className="space-y-2 text-xs">
              <li>
                <a
                  href="/"
                  onClick={(event) => { event.preventDefault(); onNavigate('/'); }}
                  className="hover:text-white transition-colors text-right cursor-pointer"
                  >
                  {t('nav.home', 'الصفحة الرئيسية')}
                </a>
              </li>

              <li>
                <a
                  href="/products"
                  onClick={(event) => { event.preventDefault(); onNavigate('/products'); }}
                  className="hover:text-white transition-colors text-right cursor-pointer"
                  >
                  {t('footer.all_products', 'جميع المنتجات')}
                </a>
              </li>

              {Object.values(SEO_CATEGORIES).map((category) => (
                <li key={category.slug}>
                  <a
                    href={`/category/${category.slug}`}
                    onClick={(event) => { event.preventDefault(); onNavigate(`/category/${category.slug}`); }}
                    className="hover:text-white transition-colors text-right cursor-pointer"
                  >
                    {category.nav}
                  </a>
                </li>
              ))}

              <li>
                <a
                  href="/guides"
                  onClick={(event) => { event.preventDefault(); onNavigate('/guides'); }}
                  className="hover:text-white transition-colors text-right cursor-pointer"
                >
                  أدلة الشراء
                </a>
              </li>

              <li>
                <a
                  href="/size-calculator"
                  onClick={(event) => { event.preventDefault(); onNavigate('/size-calculator'); }}
                  className="hover:text-white transition-colors text-right cursor-pointer"
                >
                  حاسبة المقاسات
                </a>
              </li>

              <li>
                <a
                  href="/about"
                  onClick={(event) => { event.preventDefault(); onNavigate('/about'); }}
                  className="hover:text-white transition-colors text-right cursor-pointer"
                  >
                  {t('footer.about_brand', 'قصة البراند')}
                </a>
              </li>

              <li>
                <a
                  href="/contact"
                  onClick={(event) => { event.preventDefault(); onNavigate('/contact'); }}
                  className="hover:text-white transition-colors text-right cursor-pointer"
                  >
                  {t('nav.contact', 'تواصل معنا')}
                </a>
              </li>

              <li>
                <a
                  href="/track"
                  onClick={(event) => { event.preventDefault(); onNavigate('/track'); }}
                  className="hover:text-white transition-colors text-right cursor-pointer"
                  >
                  {t('nav.track', 'تتبع حالة طلبك')}
                </a>
              </li>

              <li>
                <a
                  href="/account"
                  onClick={(event) => { event.preventDefault(); onNavigate('/account'); }}
                  className="hover:text-white transition-colors text-right cursor-pointer"
                  >
                  {t('nav.account', 'حسابي')}
                </a>
              </li>
            </ul>

          </div>

          {/* Policies */}
          <div className="space-y-3">
            <h3
              className={`text-xs font-bold uppercase tracking-wider ${
                isDark ? 'text-neutral-300' : 'text-neutral-800'
              }`}
            >
              {t('footer.policies', 'السياسات والشحن')}
            </h3>

            <ul className="space-y-2 text-xs">
              {/* Policy pages */}
              {[
                { path: '/policies/returns', label: 'سياسة الاسترجاع' },
                { path: '/policies/shipping', label: 'الشحن والتوصيل' },
                { path: '/policies/exchange', label: 'استبدال المقاس' },
              ].map((item) => (
                <li key={item.path}>
                  <a
                    href={item.path}
                    onClick={(event) => {
                      event.preventDefault();
                      onNavigate(item.path);
                    }}
                    className={`underline-offset-4 hover:underline ${isDark ? 'text-neutral-300 hover:text-white' : 'text-neutral-700 hover:text-black'}`}
                  >
                    {item.label}
                  </a>
                </li>
              ))}

              {/* Return Policy */}
              <li className={isDark ? 'text-neutral-400' : 'text-neutral-600'}>
                {isAr
                  ? (
                      content?.return_policy ||
                      settings?.return_policy ||
                      'الإرجاع متاح خلال 3 أيام من الاستلام.'
                    )
                  : (
                      content?.return_policy_en ||
                      'Returns available within 3 days of delivery.'
                    )}
              </li>

              {/* Shipping */}
              <li className={isDark ? 'text-neutral-400' : 'text-neutral-600'}>
                {isAr
                  ? (
                      content?.shipping_text ||
                      'رسوم التوصيل: حسب المحافظة — يظهر السعر النهائي في صفحة الدفع'
                    )
                  : (
                      content?.shipping_text_en ||
                      'Delivery fee depends on your governorate — the final fee is shown at checkout.'
                    )}
              </li>

              {/* Exchange Policy */}
              <li className={isDark ? 'text-neutral-400' : 'text-neutral-600'}>
                {isAr
                  ? (
                      content?.exchange_policy ||
                      settings?.exchange_policy ||
                      'استبدال المقاس متاح خلال 14 يوم من الاستلام.'
                    )
                  : (
                      content?.exchange_policy_en ||
                      'Size exchange available within 14 days of delivery.'
                    )}
              </li>

              {/* Inspection */}
              <li className={isDark ? 'text-neutral-400' : 'text-neutral-600'}>
                {isAr
                  ? (
                      content?.inspection_text ||
                      'معاينة مجانية للمنتج قبل الدفع والاستلام.'
                    )
                  : (
                      content?.inspection_text_en ||
                      'Free inspection before paying and receiving.'
                    )}
              </li>
            </ul>
          </div>
        </div>

        {/* Quiet copyright */}
        <div
          className={`mt-12 pt-6 border-t flex flex-col sm:flex-row items-center justify-between text-[11px] gap-3 ${
            isDark
              ? 'border-neutral-900 text-neutral-500'
              : 'border-neutral-200 text-neutral-600'
          }`}
        >
          <p>
            © {new Date().getFullYear()}{' '}
            {settings?.store_name || 'Outfit Zone'}.{' '}
            {t('footer.rights', 'جميع الحقوق محفوظة.')}
          </p>

          <p className="font-mono text-[10px]">
            EGYPTIAN STREETWEAR BRAND
          </p>
        </div>
      </div>
    </footer>
  );
};