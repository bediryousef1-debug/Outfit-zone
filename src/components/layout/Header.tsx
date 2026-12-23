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
    { label: t('nav.home', 'الرئيسية'), path: '/' },
    { label: t('nav.products', 'الموديلات'), path: '/products' },
    { label: t('nav.about', 'عن البراند'), path: '/about' },
    { label: t('nav.track', 'تتبع طلبك'), path: '/track' },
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
        } px-2.5 sm:px-4 md:px-[18px] pt-2.5 sm:pt-3.5 pb-2`}
        style={{
          background:
            'linear-gradient(180deg, var(--bg-main) 68%, transparent 100%)',
        }}
      >
        <div className="max-w-[1444px] mx-auto relative">
          {/* Signature Floating Rounded Obsidian Bar */}
          <div
            dir="ltr"
            className="h-[54px] sm:h-[60px] rounded-full bg-[#0d0d10] dark:bg-[#141418] dark:border dark:border-white/10 text-[#f6f4ef] px-2 sm:px-2.5 ps-4 sm:ps-6 flex items-center justify-between gap-2 sm:gap-4 shadow-[0_12px_32px_-16px_rgba(0,0,0,0.45)]"
          >
            {/* Zone 1: Brand Wordmark */}
            <button
              type="button"
              onClick={() => handleNav('/')}
              className="text-white whitespace-nowrap shrink-0 cursor-pointer tracking-[0.09em] text-[18px] sm:text-[21px] leading-none"
              style={{ fontFamily: "'Instrument Serif', 'Amiri', Georgia, serif" }}
              aria-label="Outfit Zone Home"
            >
              OUTFIT ZONE
            </button>

            {/* Zone 2: Centered Single-Line Nav Links */}
            <nav
              data-oz-header-nav
              className="hidden lg:flex items-center gap-7 absolute left-1/2 -translate-x-1/2"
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
                    onClick={(event) => {
                      event.preventDefault();
                      handleNav(link.path);
                    }}
                    className={`relative py-1.5 text-[13px] font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      isActive
                        ? 'text-white'
                        : 'text-[#f6f4ef]/65 hover:text-white'
                    }`}
                  >
                    {link.label}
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
                className={`w-[34px] h-[34px] rounded-full border flex items-center justify-center transition-colors cursor-pointer ${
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
                className="hidden sm:grid place-items-center w-[34px] h-[34px] rounded-full border border-white/18 text-[11px] font-bold text-[#f6f4ef]/88 hover:bg-white/12 hover:text-white transition-colors cursor-pointer"
                aria-label={isAr ? 'Switch to English' : 'التحويل إلى العربية'}
              >
                {isAr ? 'EN' : 'ع'}
              </button>

              <button
                type="button"
                onClick={toggleTheme}
                className="w-[34px] h-[34px] rounded-full border border-white/18 grid place-items-center text-[#f6f4ef]/88 hover:bg-white/12 hover:text-white transition-colors cursor-pointer"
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
                className="lg:hidden w-[34px] h-[34px] rounded-full border border-white/18 grid place-items-center text-white hover:bg-white/12 transition-colors cursor-pointer"
                aria-label={t('nav.menu', 'القائمة الرئيسية')}
                aria-expanded={mobileMenuOpen}
                aria-controls="oz-navigation-menu"
              >
                {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
              </button>

              <div className="h-[40px] sm:h-[44px] rounded-full bg-white text-[#0d0d10] inline-flex items-center gap-2 ps-1 sm:ps-4 pe-1 shrink-0">
                <button
                  type="button"
                  onClick={() => handleNav('/products')}
                  className="hidden sm:inline text-[12.5px] font-bold text-[#0d0d10] whitespace-nowrap cursor-pointer"
                >
                  {isAr ? 'تسوق الآن' : 'Shop Now'}
                </button>
                <button
                  type="button"
                  onClick={() => setIsCartOpen(true)}
                  className="relative w-[32px] h-[32px] sm:w-[36px] sm:h-[36px] rounded-full bg-[#0d0d10] text-white grid place-items-center cursor-pointer transition-transform hover:scale-105"
                  aria-label={`${t('nav.cart', 'عربة التسوق')} (${itemCount})`}
                >
                  <ShoppingBag className="w-4 h-4" />
                  {itemCount > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-[#d8ae73] text-[#0d0d10] text-[9px] font-extrabold grid place-items-center tabular-nums leading-none">
                      {itemCount}
                    </span>
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Overlay Search Panel */}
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

          {/* Mobile Drawer Menu */}
          {mobileMenuOpen && (
            <div
              id="oz-navigation-menu"
              className="oz-menu-panel lg:hidden absolute top-full inset-x-0 mt-2 z-50 rounded-[22px] bg-[#0d0d10] dark:bg-[#141418] border border-white/12 p-3.5 shadow-2xl space-y-1.5"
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
                    onClick={(event) => {
                      event.preventDefault();
                      handleNav(link.path);
                    }}
                    className={`w-full text-start py-3 px-4 rounded-full text-sm font-semibold transition-colors flex items-center justify-between cursor-pointer ${
                      isActive
                        ? 'bg-white text-[#0d0d10]'
                        : 'text-neutral-200 hover:bg-white/10'
                    }`}
                  >
                    <span>{link.label}</span>
                    <ChevronIcon className="w-4 h-4 opacity-70" />
                  </a>
                );
              })}

              <a
                href="/account"
                onClick={(event) => {
                  event.preventDefault();
                  handleNav('/account');
                }}
                className="w-full text-start py-3 px-4 rounded-full text-sm font-semibold text-neutral-200 hover:bg-white/10 transition-colors flex items-center justify-between cursor-pointer"
              >
                <span>{t('nav.account', 'حسابي')}</span>
                <ChevronIcon className="w-4 h-4 opacity-70" />
              </a>

              <button
                type="button"
                onClick={() => {
                  toggleLanguage();
                  setMobileMenuOpen(false);
                }}
                className="w-full mt-2 py-2.5 px-4 rounded-full text-xs font-bold border border-white/15 text-neutral-200 hover:bg-white/10 flex items-center justify-between cursor-pointer"
              >
                <span>{isAr ? 'Switch to English' : 'التحويل إلى العربية'}</span>
                <span className="font-mono">{isAr ? 'EN' : 'AR'}</span>
              </button>
            </div>
          )}
        </div>
      </header>
    </>
  );
};
