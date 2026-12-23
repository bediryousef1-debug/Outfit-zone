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
  Globe,
} from 'lucide-react';
import { OutfitZoneLogo } from '../common/OutfitZoneLogo';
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
  // On the home page the hero card carries its own thin strip, so the app bar
  // stands down while the hero is on screen and comes back on scroll. Search,
  // cart and account stay one scroll away.
  standDown?: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  currentPath,
  onNavigate,
  itemCount,
  setIsCartOpen,
  announcementText,
  standDown = false,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [headerSearchQuery, setHeaderSearchQuery] = useState('');

  const { isDark, toggleTheme } = useTheme();
  const { language, toggleLanguage, isRtl, t } = useLanguage();
  const { live: saleLive, sale: liveSale } = useSale();

  const navLinks = [
    { label: t('nav.home', 'الرئيسية'), path: '/' },
    { label: t('nav.products', 'الموديلات'), path: '/products' },
    { label: t('nav.track', 'تتبع طلبك'), path: '/track' },
    { label: t('nav.about', 'عن البراند'), path: '/about' },
    { label: t('nav.account', 'حسابي'), path: '/account' },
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

  const localizedAnnouncement =
    language === 'en'
      ? 'Cash on delivery across Egypt · Free inspection before you pay'
      : announcementText ||
        'الدفع عند الاستلام داخل جميع محافظات مصر · معاينة مجانية للطلب قبل الدفع';

  const ChevronIcon = isRtl ? ChevronLeft : ChevronRight;

  return (
    <>
      {/* While a sale runs the strip above the header announces it and counts
          down to the end; otherwise our own announcement bar shows. */}
      <div className={standDown ? 'hidden' : ''}>
      {saleLive && liveSale ? (
        <SaleStrip sale={liveSale} />
      ) : (
        <div
          className={`text-[10px] sm:text-xs py-2 px-3 text-center font-semibold border-b select-none transition-colors ${
            isDark
              ? 'bg-[#050507] text-[#e7e5e4] border-white/10'
              : 'bg-[#111114] text-[#f5f5f4] border-black/10'
          }`}
        >
          <div className="max-w-7xl mx-auto flex items-center justify-center gap-2.5 px-2 min-w-0">
            <span
              className="hidden sm:inline-block h-1.5 w-1.5 rounded-full bg-[#d8ae73] shrink-0"
              aria-hidden="true"
            />
            {/* On a phone the full sentence cannot fit on one line, and a
                clipped announcement reads as a defect. Short version only. */}
            <span className="sm:hidden leading-relaxed tracking-tight truncate">
              {language === 'en'
                ? 'Cash on delivery across Egypt'
                : 'الدفع عند الاستلام داخل جميع المحافظات'}
            </span>
            <span className="hidden sm:inline leading-relaxed tracking-tight truncate">
              {localizedAnnouncement}
            </span>
            <span
              className="hidden sm:inline-block h-1.5 w-1.5 rounded-full bg-[#d8ae73] shrink-0"
              aria-hidden="true"
            />
          </div>
        </div>
      )}
      </div>

      {/* Main Sticky Header */}
      <header
        data-oz-layout-header
        data-stand-down={standDown ? 'true' : undefined}
        className={`sticky top-0 z-40 w-full border-b backdrop-blur-xl transition-[transform,opacity,max-height,background-color] duration-300 ${
          // Collapse the box as well as hiding it: a translated sticky element
          // still holds its space, and the hero would start 100px down the page.
          standDown
            ? 'pointer-events-none -translate-y-full opacity-0 max-h-0 overflow-hidden border-b-0'
            : 'max-h-[120px]'
        } ${
          isDark
            ? 'bg-[#09090b]/88 border-white/10 text-[#f4f3ef]'
            : 'bg-[#f7f6f2]/92 border-black/8 text-[#111114]'
        }`}
      >
        <div className="max-w-7xl mx-auto w-full px-3 sm:px-6 h-16 sm:h-[68px] min-w-0 flex items-center justify-between gap-2">
          {/* Start: Mobile Menu Toggle + Desktop Inline Nav */}
          <div className="flex items-center min-w-0 flex-1 gap-2 lg:gap-6">
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen((prev) => !prev);
                setIsSearchOpen(false);
              }}
              className={`lg:hidden p-2 rounded-lg transition-colors cursor-pointer ${
                isDark
                  ? 'hover:bg-white/10 text-white'
                  : 'hover:bg-black/6 text-[#111114]'
              }`}
              aria-label={t('nav.menu', 'القائمة الرئيسية')}
              aria-expanded={mobileMenuOpen}
              aria-controls="oz-navigation-menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>

            <nav
              data-oz-header-nav
              className="hidden lg:flex items-center gap-6 text-xs font-bold tracking-wide"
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
                    className={`transition-colors py-1.5 cursor-pointer relative whitespace-nowrap ${
                      isActive
                        ? isDark
                          ? 'text-white'
                          : 'text-[#111114]'
                        : isDark
                        ? 'text-neutral-400 hover:text-white'
                        : 'text-stone-600 hover:text-[#111114]'
                    }`}
                  >
                    {link.label}
                    {isActive && (
                      <span
                        className="absolute bottom-0 inset-x-0 h-[2px] rounded-full bg-[var(--oz-accent)]"
                        aria-hidden="true"
                      />
                    )}
                  </a>
                );
              })}
            </nav>
          </div>

          {/* Center Logo */}
          <div className="flex items-center justify-center flex-none min-w-0">
            <button
              type="button"
              onClick={() => handleNav('/')}
              className="text-center cursor-pointer py-1 flex items-center justify-center"
              aria-label="Outfit Zone Home"
            >
              <OutfitZoneLogo
                variant="lockup"
                appearance={isDark ? 'on-dark' : 'on-light'}
                className="h-[46px] sm:h-[52px] max-w-[110px] sm:max-w-none"
              />
            </button>
          </div>

          {/* End: Search, Language, Theme, Cart */}
          <div className="flex items-center justify-end min-w-0 flex-1 gap-1 sm:gap-2">
            {/* Search toggle */}
            <button
              type="button"
              onClick={() => {
                setIsSearchOpen((prev) => !prev);
                setMobileMenuOpen(false);
              }}
              className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                isSearchOpen
                  ? 'bg-[var(--oz-accent-soft)] text-[var(--oz-accent)]'
                  : isDark
                  ? 'hover:bg-white/10 text-neutral-200'
                  : 'hover:bg-black/6 text-[#111114]'
              }`}
              aria-label={t('nav.search', 'بحث')}
              aria-expanded={isSearchOpen}
            >
              {isSearchOpen ? <X className="w-[18px] h-[18px]" /> : <Search className="w-[18px] h-[18px]" />}
            </button>

            {/* Compact Language Switcher (AR / EN) */}
            <button
              type="button"
              onClick={toggleLanguage}
              className={`hidden sm:inline-flex items-center gap-1.5 h-9 px-2.5 rounded-full border text-[11px] font-bold font-mono tracking-wider transition-colors cursor-pointer ${
                isDark
                  ? 'border-white/12 bg-white/5 text-neutral-200 hover:border-[var(--oz-accent-border)] hover:text-[var(--oz-accent)]'
                  : 'border-black/12 bg-white/70 text-[#111114] hover:border-[var(--oz-accent-border)] hover:text-[var(--oz-accent)]'
              }`}
              aria-label={language === 'ar' ? 'Switch to English' : 'التحويل إلى العربية'}
              title={language === 'ar' ? 'English' : 'العربية'}
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{language === 'ar' ? 'EN' : 'AR'}</span>
            </button>

            {/* Theme Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              className={`w-9 h-9 rounded-full border flex items-center justify-center transition-colors cursor-pointer ${
                isDark
                  ? 'border-white/12 bg-white/5 text-[var(--oz-accent)] hover:bg-white/10'
                  : 'border-black/12 bg-white/70 text-[#111114] hover:bg-black/6'
              }`}
              title={
                language === 'ar'
                  ? isDark
                    ? 'التحويل إلى الوضع الفاتح'
                    : 'التحويل إلى الوضع الداكن'
                  : isDark
                  ? 'Switch to light mode'
                  : 'Switch to dark mode'
              }
              aria-label={language === 'ar' ? 'تبديل مظهر الموقع' : 'Toggle theme'}
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {/* Cart Button */}
            <button
              type="button"
              onClick={() => setIsCartOpen(true)}
              className={`relative h-9 w-9 sm:w-auto sm:px-3 rounded-full flex items-center justify-center gap-1.5 border transition-colors cursor-pointer ${
                isDark
                  ? 'border-white/12 bg-white/5 text-white hover:bg-white/10'
                  : 'border-black/12 bg-white/70 text-[#111114] hover:bg-black/6'
              }`}
              aria-label={`${t('nav.cart', 'عربة التسوق')} (${itemCount})`}
            >
              <ShoppingBag className="w-[18px] h-[18px] stroke-[1.9]" />
              <span
                className={`min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold flex items-center justify-center font-mono-numbers absolute -top-1 -end-1 sm:static ${
                  itemCount > 0
                    ? 'oz-accent-bg'
                    : isDark
                    ? 'bg-white/15 text-neutral-200'
                    : 'bg-black/10 text-[#111114]'
                }`}
              >
                {itemCount}
              </span>
            </button>
          </div>
        </div>

        {/* Overlay Search Bar (does not shift hero below it) */}
        {isSearchOpen && (
          <div
            className={`oz-menu-panel absolute top-full inset-x-0 z-50 border-b px-4 py-3.5 shadow-2xl backdrop-blur-xl ${
              isDark
                ? 'bg-[#0c0c10]/96 border-white/10'
                : 'bg-white/96 border-black/10'
            }`}
          >
            <form onSubmit={handleSearchSubmit} className="max-w-xl mx-auto relative flex items-center gap-2">
              <div className="relative flex-1">
                <input
                  type="search"
                  autoFocus
                  placeholder={
                    language === 'ar'
                      ? 'ابحث عن هودي، سويت شيرت، جاكيت، أو حذاء...'
                      : 'Search hoodies, sweatshirts, jackets, or shoes...'
                  }
                  value={headerSearchQuery}
                  onChange={(e) => setHeaderSearchQuery(e.target.value)}
                  className={`w-full rounded-full py-2.5 ps-10 pe-4 text-sm focus:outline-none transition-colors border ${
                    isDark
                      ? 'bg-white/6 border-white/14 text-white placeholder-neutral-400 focus:border-[var(--oz-accent)]'
                      : 'bg-stone-100 border-black/12 text-[#111114] placeholder-stone-500 focus:border-[var(--oz-accent)]'
                  }`}
                />
                <Search
                  className={`w-4 h-4 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none ${
                    isDark ? 'text-neutral-400' : 'text-stone-500'
                  }`}
                />
              </div>
              <button
                type="submit"
                className="oz-btn-press oz-accent-bg px-5 py-2.5 rounded-full text-xs font-extrabold cursor-pointer shrink-0"
              >
                {language === 'ar' ? 'بحث' : 'Search'}
              </button>
            </form>
          </div>
        )}

        {/* Mobile Drawer Menu */}
        {mobileMenuOpen && (
          <div
            id="oz-navigation-menu"
            className={`oz-menu-panel lg:hidden absolute top-full inset-x-0 z-50 border-b px-4 py-5 shadow-2xl backdrop-blur-xl ${
              isDark
                ? 'bg-[#09090b]/98 border-white/10 text-white'
                : 'bg-[#f7f6f2]/98 border-black/10 text-[#111114]'
            }`}
          >
            <div className="space-y-1.5">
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
                    className={`w-full text-start py-3 px-4 rounded-xl text-sm font-bold transition-colors flex items-center justify-between cursor-pointer ${
                      isActive
                        ? 'oz-accent-pill'
                        : isDark
                        ? 'text-neutral-200 hover:bg-white/6'
                        : 'text-stone-800 hover:bg-black/5'
                    }`}
                  >
                    <span>{link.label}</span>
                    <ChevronIcon className="w-4 h-4 opacity-60" />
                  </a>
                );
              })}

              {/* Language switcher inside mobile menu */}
              <button
                type="button"
                onClick={() => {
                  toggleLanguage();
                  setMobileMenuOpen(false);
                }}
                className={`w-full mt-2 py-3 px-4 rounded-xl text-sm font-bold flex items-center justify-between border cursor-pointer ${
                  isDark
                    ? 'border-white/10 text-neutral-200 hover:bg-white/6'
                    : 'border-black/10 text-stone-800 hover:bg-black/5'
                }`}
              >
                <span className="flex items-center gap-2">
                  <Globe className="w-4 h-4 text-[var(--oz-accent)]" />
                  {language === 'ar' ? 'English' : 'العربية'}
                </span>
                <span className="font-mono text-xs opacity-70">
                  {language === 'ar' ? 'EN' : 'AR'}
                </span>
              </button>
            </div>
          </div>
        )}
      </header>
    </>
  );
};
