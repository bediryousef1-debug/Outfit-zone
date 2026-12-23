import React from 'react';
import { useTheme } from '../context/ThemeContext';
import { useLanguage } from '../context/LanguageContext';

interface NotFoundPageProps {
  onNavigate: (path: string) => void;
}

/**
 * Rendered when the URL matches no storefront route.
 * The server answers the same URL with a 404 status, so a crawler never treats
 * a junk path as a real page; this keeps the in-app experience consistent.
 */
export const NotFoundPage: React.FC<NotFoundPageProps> = ({ onNavigate }) => {
  const { isDark } = useTheme();
  const { language } = useLanguage();
  const isAr = language === 'ar';

  return (
    <div className="max-w-4xl mx-auto px-2.5 sm:px-6 py-6 sm:py-16 text-center">
      <div className="oz-page-hero px-5 py-10 sm:px-12 sm:py-20">
        <p className="oz-display-tight text-5xl sm:text-8xl text-[#d8ae73] mb-3 tabular-nums">
          404
        </p>

        <h1 className="oz-display-tight text-2xl sm:text-4xl text-[#f5f2eb] mb-3">
          {isAr ? 'الصفحة اللي بتدور عليها مش موجودة' : 'This page does not exist'}
        </h1>

        <p className="text-xs sm:text-sm text-[#f5f2eb]/70 max-w-md mx-auto mb-8">
          {isAr
            ? 'يمكن اللينك قديم أو فيه غلطة في الحروف. تشكيلة الملابس كلها موجودة، تقدر تكمل من هنا.'
            : 'The link may be old or mistyped. The full collection is still here.'}
        </p>

        <div className="flex flex-wrap gap-3 justify-center items-center">
          <button
            onClick={() => onNavigate('/')}
            className="oz-pill-cta oz-pill-cta--light"
          >
            <span>{isAr ? 'الرئيسية' : 'Home'}</span>
            <span className="oz-pill-cta__circle text-xs">{isAr ? '←' : '→'}</span>
          </button>

          <button
            onClick={() => onNavigate('/products')}
            className="text-xs font-semibold px-5 h-[44px] rounded-full border border-white/20 bg-white/5 text-[#f5f2eb] hover:bg-white/15 transition-colors cursor-pointer"
          >
            {isAr ? 'تشكيلة الملابس' : 'Shop the collection'}
          </button>

          <button
            onClick={() => onNavigate('/contact')}
            className="text-xs font-semibold px-5 h-[44px] rounded-full border border-white/20 bg-white/5 text-[#f5f2eb] hover:bg-white/15 transition-colors cursor-pointer"
          >
            {isAr ? 'تواصل معنا' : 'Contact us'}
          </button>
        </div>
      </div>
    </div>
  );
};
