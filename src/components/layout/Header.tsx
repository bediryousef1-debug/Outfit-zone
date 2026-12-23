import React, { useState } from 'react';
import {
  ShoppingBag,
  Menu,
  X,
  Search,
  Sun,
  Moon,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { useLanguage } from '../../context/LanguageContext';
import { useSale } from '../../context/SaleContext';
import { SaleStrip } from './SaleStrip';

interface HeaderProps {
  currentPath: string;
  onNavigate: (path: string) => void;
  itemCount: number;
  setIsCartOpen: (open: boolean) => void;
  announcementText?: string;
  standDown?: boolean;
}

/**
 * Site-wide floating rounded matte-dark top bar matching the homepage reference wireframe.
 */
export const Header: React.FC<HeaderProps> = ({
  currentPath,
  onNavigate,
  itemCount,
  setIsCartOpen,
  standDown = false,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [headerSearchQuery, setHeaderSearchQuery] = useState('');

  const { isDark, toggleTheme } = useTheme();
  const { language, toggleLanguage, isRtl, t } = useLanguage();
  const { live: saleLive, sale: liveSale } = useSale();
  const isAr = language === 'ar';

  const navLinks = [
    { label: isAr ? 'الرئيسية' : 'Home', mobileLabel: isAr ? 'الرئيسية' : 'Home', path: '/' },
    { label: isAr ? 'المتجر' : 'Shop', mobileLabel: isAr ? 'المتجر' : 'Shop', path: '/products' },
    { label: isAr ? 'قصتنا' : 'Our Story', mobileLabel: isAr ? 'قصتنا' : 'Our Story', path: '/about' },
    { label: isAr ? 'تتبع طلبك' : 'Track', mobileLabel: isAr ? 'تتبع' : 'Track', path: '/track', desktopOnly: true },
  ];

  const handleNav = (path: string) => {
    setMobileMenuOpen(false);
    setIsSearchOpen(false);
    onNavigate(path);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = headerSearchQuery.trim();
    if (!normalized) return;

    if (normalized.toLowerCase() === 'admin') {
      setHeaderSearchQuery('');
      setIsSearchOpen(false);
      setMobileMenuOpen(false);
      onNavigate('/admin');
      return;
    }

    setHeaderSearchQuery('');
    setIsSearchOpen(false);
    setMobileMenuOpen(false);
    onNavigate(`/products?search=${encodeURIComponent(normalized)}`);
  };

  const ChevronIcon = isRtl ? ChevronLeft : ChevronRight;

  return (
    <>
      {!standDown && saleLive && liveSale && <SaleStrip sale={liveSale} />}

      <header
        data-oz-layout-header
        data-stand-down={standDown ? 'true' : undefined}
        className={`sticky top-0 z-40 w-full transition-[transform,opacity,max-height] duration-300 ${
          standDown
            ? 'pointer-events-none -translate-y-full opacity-0 max-h-0 overflow-hidden'
            : 'max-h-[120px]'
        } px-0 lg:px-[18px] pt-0 lg:pt-3.5 pb-1.5 lg:pb-2`}
        style={{
          background:
            'linear-gradient(180deg, var(--bg-main) 68%, transparent 100%)',
        }}
      >
        <div className="max-w-[1444px] mx-auto relative">
          {/* Mobile: flush dark bar matching phone wireframe. Desktop: floating rounded pill bar */}
          <div
            dir="ltr"
            className="h-[54px] lg:h-[60px] rounded-b-[18px] lg:rounded-full bg-[#0d0d10] dark:bg-[#141418] border-b lg:border border-transparent dark:border-white/10 text-[#f6f4ef] px-3 lg:px-2.5 lg:ps-6 flex items-center justify-between gap-2 lg:gap-4 shadow-[0_12px_32px_-16px_rgba(0,0,0,0.45)]"
          >
            {/* Zone 1: Circular OZ mark on mobile, full wordmark on desktop */}
            <button
              type="button"
              onClick={() => handleNav('/')}
              className="text-white whitespace-nowrap shrink-0 cursor-pointer flex items-center leading-none"
              aria-label={isAr ? 'Outfit Zone — الرئيسية' : 'Outfit Zone Home'}
            >
              <img
                src="/brand/logo-white.png"
                alt=""
                width={404}
                height={348}
                draggable={false}
                className="h-[30px] w-auto block select-none lg:hidden"
              />
              <img
                src="/brand/mark-white.png"
                alt=""
                width={393}
                height={187}
                draggable={false}
                aria-hidden="true"
                className="hidden lg:block h-[24px] w-auto select-none"
              />
              <span
                className="hidden lg:inline tracking-[0.09em] text-[21px] ms-2.5"
                style={{ fontFamily: "'Instrument Serif', 'Amiri', Georgia, serif" }}
              >
                OUTFIT ZONE
              </span>
            </button>

            {/* Zone 2: 3 inline links on mobile (matches wireframe), 4 centered links on desktop */}
            <nav
              data-oz-header-nav
              dir={isRtl ? 'rtl' : 'ltr'}
              className="flex items-center gap-3 lg:gap-7 lg:absolute lg:left-1/2 lg:-translate-x-1/2"
              aria-label={t('nav.menu', 'التنقل الرئيسي')}
            >
              {navLinks.map((link) => {
                const isActive =
                  link.path === '/'
                    ? currentPath === '/'
                    : currentPath.startsWith(link.path);

                return (
                  <a
                    key={link.path}
                    href={link.path}
                    aria-current={isActive ? 'page' : undefined}
                    onClick={(event) => {
                      event.preventDefault();
                      handleNav(link.path);
                    }}
                    className={`relative py-1.5 text-[11.5px] lg:text-[13px] font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      link.desktopOnly ? 'hidden lg:inline' : ''
                    } ${
                      isActive
                        ? 'text-white'
                        : 'text-[#f6f4ef]/70 hover:text-white'
                    }`}
                  >
                    <span className="lg:hidden">{link.mobileLabel}</span>
                    <span className="hidden lg:inline">{link.label}</span>
                    {isActive && (
                      <span
                        className="absolute bottom-0 inset-x-0 h-[1.5px] rounded-full bg-white"
                        aria-hidden="true"
                      />
                    )}
                  </a>
                );
              })}
            </nav>

            {/* Zone 3: Actions + Signature White Pill CTA with Dark Circle */}
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setIsSearchOpen((prev) => !prev);
                  setMobileMenuOpen(false);
                }}
                className={`hidden lg:flex w-[34px] h-[34px] rounded-full border items-center justify-center transition-colors cursor-pointer ${
                  isSearchOpen
                    ? 'border-white bg-white text-[#0d0d10]'
                    : 'border-white/18 text-[#f6f4ef]/88 hover:bg-white/12 hover:text-white'
                }`}
                aria-label={t('nav.search', 'بحث')}
                aria-expanded={isSearchOpen}
              >
                {isSearchOpen ? <X className="w-4 h-4" /> : <Search className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={toggleLanguage}
                className="hidden lg:grid place-items-center w-[34px] h-[34px] rounded-full border border-white/18 text-[11px] font-bold text-[#f6f4ef]/88 hover:bg-white/12 hover:text-white transition-colors cursor-pointer"
                aria-label={isAr ? 'Switch to English' : 'التحويل إلى العربية'}
              >
                {isAr ? 'EN' : 'ع'}
              </button>

              <button
                type="button"
                onClick={toggleTheme}
                className="hidden lg:grid place-items-center w-[34px] h-[34px] rounded-full border border-white/18 text-[#f6f4ef]/88 hover:bg-white/12 hover:text-white transition-colors cursor-pointer"
                aria-label={isAr ? 'تبديل مظهر الموقع' : 'Toggle theme'}
              >
                {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen((prev) => !prev);
                  setIsSearchOpen(false);
                }}
                className="lg:hidden w-[32px] h-[32px] rounded-full border border-white/22 grid place-items-center text-white/92 hover:bg-white/12 transition-colors cursor-pointer"
                aria-label={t('nav.menu', 'القائمة الرئيسية')}
                aria-expanded={mobileMenuOpen}
                aria-controls="oz-navigation-menu"
              >
                {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
              </button>

              <div className="h-[34px] lg:h-[44px] rounded-full bg-[#f6f4ef] lg:bg-white text-[#0d0d10] inline-flex items-center lg:gap-2 ps-[3px] lg:ps-4 pe-[3px] lg:pe-1 shrink-0">
                <button
                  type="button"
                  onClick={() => handleNav('/products')}
                  className="hidden lg:inline text-[12.5px] font-bold text-[#0d0d10] whitespace-nowrap cursor-pointer"
                >
                  {isAr ? 'تسوق الآن' : 'Shop Now'}
                </button>
                <button
                  type="button"
                  onClick={() => setIsCartOpen(true)}
                  className="lg:hidden h-full inline-flex items-center gap-1.5 ps-2 pe-0 text-[11px] font-extrabold text-[#0d0d10] whitespace-nowrap cursor-pointer"
                  aria-label={`${t('nav.cart', 'عربة التسوق')} (${itemCount})`}
                >
                  <span>{isAr ? 'السلة' : 'Bag'}</span>
                  <span className="relative w-[28px] h-[28px] rounded-full bg-[#0d0d10] text-white grid place-items-center" aria-hidden="true">
                    <ShoppingBag className="w-3.5 h-3.5" />
                    {itemCount > 0 && (
                      <span className="absolute -top-1 -right-1 min-w-[15px] h-[15px] px-1 rounded-full bg-[#d8ae73] text-[#0d0d10] text-[8.5px] font-extrabold grid place-items-center tabular-nums leading-none">
                        {itemCount}
                      </span>
                    )}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsCartOpen(true)}
                  className="hidden lg:grid relative w-[36px] h-[36px] rounded-full bg-[#0d0d10] text-white place-items-center cursor-pointer transition-transform hover:scale-105"
                  aria-label={`${t('nav.cart', 'عربة التسوق')} (${itemCount})`}
                >
                  <ShoppingBag className="w-4 h-4" />
                  {itemCount > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[15px] h-[15px] px-1 rounded-full bg-[#d8ae73] text-[#0d0d10] text-[8.5px] font-extrabold grid place-items-center tabular-nums leading-none">
                      {itemCount}
                    </span>
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Overlay Search Panel (Desktop) */}
          {isSearchOpen && (
            <div className="oz-menu-panel absolute top-full inset-x-0 mt-2 z-50 rounded-[22px] bg-[#0d0d10] dark:bg-[#141418] border border-white/12 p-3 sm:p-4 shadow-2xl">
              <form onSubmit={handleSearchSubmit} className="max-w-xl mx-auto flex items-center gap-2">
                <div className="relative flex-1">
                  <input
                    type="search"
                    autoFocus
                    placeholder={
                      isAr
                        ? 'ابحث عن هودي، سويت شيرت، جاكيت، أو حذاء...'
                        : 'Search hoodies, sweatshirts, jackets, or shoes...'
                    }
                    value={headerSearchQuery}
                    onChange={(e) => setHeaderSearchQuery(e.target.value)}
                    className="w-full rounded-full py-2.5 ps-10 pe-4 text-sm bg-white/8 border border-white/14 text-white placeholder-neutral-400 focus:outline-none focus:border-white/40"
                  />
                  <Search className="w-4 h-4 absolute start-3.5 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none" />
                </div>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-full bg-white text-[#0d0d10] text-xs font-extrabold cursor-pointer shrink-0 hover:bg-neutral-200 transition-colors"
                >
                  {isAr ? 'بحث' : 'Search'}
                </button>
              </form>
            </div>
          )}

          {/* Mobile Drawer Menu (includes Search, Full Links, Language & Theme) */}
          {mobileMenuOpen && (
            <div
              id="oz-navigation-menu"
              className="oz-menu-panel lg:hidden absolute top-full inset-x-2.5 mt-2 z-50 rounded-[20px] bg-[#0d0d10] dark:bg-[#141418] border border-white/12 p-3.5 shadow-2xl space-y-2.5"
            >
              <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
                <div className="relative flex-1">
                  <input
                    type="search"
                    placeholder={isAr ? 'ابحث عن موديل...' : 'Search models...'}
                    value={headerSearchQuery}
                    onChange={(e) => setHeaderSearchQuery(e.target.value)}
                    className="w-full min-h-[40px] rounded-full py-2 ps-9 pe-3 text-xs bg-white/8 border border-white/14 text-white placeholder-neutral-400 focus:outline-none focus:border-white/40"
                  />
                  <Search className="w-3.5 h-3.5 absolute start-3 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none" />
                </div>
                <button
                  type="submit"
                  className="min-h-[40px] px-4 py-2 rounded-full bg-white text-[#0d0d10] text-xs font-extrabold cursor-pointer shrink-0"
                >
                  {isAr ? 'بحث' : 'Go'}
                </button>
              </form>

              <div className="space-y-1">
                {navLinks.map((link) => {
                  const isActive =
                    link.path === '/'
                      ? currentPath === '/'
                      : currentPath.startsWith(link.path);
                  return (
                    <a
                      key={link.path}
                      href={link.path}
                      aria-current={isActive ? 'page' : undefined}
                      onClick={(event) => {
                        event.preventDefault();
                        handleNav(link.path);
                      }}
                      className={`w-full min-h-[42px] text-start py-2.5 px-4 rounded-full text-xs font-semibold transition-colors flex items-center justify-between cursor-pointer ${
                        isActive
                          ? 'bg-white text-[#0d0d10]'
                          : 'text-neutral-200 hover:bg-white/10'
                      }`}
                    >
                      <span>{link.label}</span>
                      <ChevronIcon className="w-3.5 h-3.5 opacity-70" />
                    </a>
                  );
                })}

                <a
                  href="/account"
                  aria-current={currentPath.startsWith('/account') ? 'page' : undefined}
                  onClick={(event) => {
                    event.preventDefault();
                    handleNav('/account');
                  }}
                  className={`w-full min-h-[42px] text-start py-2.5 px-4 rounded-full text-xs font-semibold transition-colors flex items-center justify-between cursor-pointer ${
                    currentPath.startsWith('/account')
                      ? 'bg-white text-[#0d0d10]'
                      : 'text-neutral-200 hover:bg-white/10'
                  }`}
                >
                  <span>{t('nav.account', 'حسابي')}</span>
                  <ChevronIcon className="w-3.5 h-3.5 opacity-70" />
                </a>
              </div>

              <div className="pt-2 border-t border-white/12 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    toggleLanguage();
                    setMobileMenuOpen(false);
                  }}
                  className="flex-1 min-h-[40px] py-2 px-3 rounded-full text-[11px] font-bold border border-white/15 text-neutral-200 hover:bg-white/10 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span>{isAr ? 'English' : 'العربية'}</span>
                  <span className="opacity-70">{isAr ? 'EN' : 'AR'}</span>
                </button>

                <button
                  type="button"
                  onClick={toggleTheme}
                  className="flex-1 min-h-[40px] py-2 px-3 rounded-full text-[11px] font-bold border border-white/15 text-neutral-200 hover:bg-white/10 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                  <span>{isDark ? (isAr ? 'فاتح' : 'Light') : (isAr ? 'داكن' : 'Dark')}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </header>
    </>
  );
};
