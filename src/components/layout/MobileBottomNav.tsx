import React from 'react';
import { Home, LayoutGrid, Heart, User } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { useLanguage } from '../../context/LanguageContext';

interface MobileBottomNavProps {
  currentPath: string;
  onNavigate: (path: string) => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  currentPath,
  onNavigate,
}) => {
  const { isDark } = useTheme();
  const { t, language } = useLanguage();
  const isAr = language === 'ar';

  const navItems = [
    {
      id: 'home',
      label: t('nav.home', 'الرئيسية'),
      icon: Home,
      path: '/',
      isActive: currentPath === '/',
    },
    {
      id: 'categories',
      label: t('nav.categories', 'الأقسام'),
      icon: LayoutGrid,
      path: '/products',
      isActive: currentPath.startsWith('/products') && !currentPath.includes('filter=favorites'),
    },
    {
      id: 'favorites',
      label: t('nav.favorites', 'المفضلة'),
      icon: Heart,
      path: '/products?filter=favorites',
      isActive: currentPath.includes('filter=favorites'),
    },
    {
      id: 'account',
      label: t('nav.account', 'حسابي'),
      icon: User,
      path: '/account',
      isActive: currentPath.startsWith('/account'),
    },
  ];

  return (
    <div
      data-oz-mobile-nav
      className="fixed bottom-0 inset-x-0 z-40 md:hidden px-3 pointer-events-none"
      style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 10px)' }}
    >
      <nav
        className={`pointer-events-auto rounded-full h-14 px-2 flex items-center justify-around shadow-2xl border transition-colors ${
          isDark
            ? 'bg-[#141418]/95 border-white/12 text-neutral-400 backdrop-blur-xl'
            : 'bg-[#0d0d10]/96 border-white/10 text-white/60 backdrop-blur-xl'
        }`}
        aria-label={isAr ? 'التنقل الرئيسي للهاتف' : 'Mobile navigation'}
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = item.isActive;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.path)}
              aria-current={active ? 'page' : undefined}
              aria-label={item.label}
              className={`flex items-center justify-center gap-1.5 h-10 px-3.5 rounded-full transition-all relative cursor-pointer ${
                active
                  ? 'bg-white text-[#0d0d10] font-bold shadow-sm'
                  : 'text-white/75 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className={`text-[11px] tracking-tight whitespace-nowrap ${active ? 'inline' : 'hidden sm:inline'}`}>
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
