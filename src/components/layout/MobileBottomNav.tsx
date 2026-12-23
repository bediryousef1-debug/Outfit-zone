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
  const { t } = useLanguage();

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
    <nav
      data-oz-mobile-nav
      className={`fixed bottom-0 inset-x-0 z-40 md:hidden border-t backdrop-blur-xl transition-colors ${
        isDark
          ? 'bg-[#09090b]/92 border-white/10 text-neutral-400'
          : 'bg-[#f7f6f2]/95 border-black/10 text-stone-600 shadow-lg'
      }`}
      aria-label="التنقل الرئيسي للهاتف"
      style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 8px)' }}
    >
      <div className="flex items-center justify-around h-14 px-2">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = item.isActive;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.path)}
              className={`flex flex-col items-center justify-center flex-1 py-1 transition-colors relative cursor-pointer ${
                active
                  ? isDark
                    ? 'text-white font-extrabold'
                    : 'text-[#111114] font-extrabold'
                  : isDark
                  ? 'text-neutral-400 hover:text-neutral-200'
                  : 'text-stone-500 hover:text-[#111114]'
              }`}
            >
              <Icon
                className={`w-5 h-5 transition-transform ${
                  active ? 'scale-110 text-[var(--oz-accent)]' : ''
                }`}
              />
              <span className="text-[10px] mt-1 tracking-tight">{item.label}</span>
              {active && (
                <span
                  className="w-5 h-[2px] rounded-full mt-0.5 bg-[var(--oz-accent)]"
                  aria-hidden="true"
                />
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
};
