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
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-16 sm:py-24 text-center">
      <p className={`text-4xl font-extrabold tracking-widest mb-2 ${isDark ? 'text-white' : 'text-neutral-900'}`}>
        404
      </p>

      <h1 className={`text-xl sm:text-2xl font-extrabold mb-3 ${isDark ? 'text-white' : 'text-neutral-900'}`}>
        {isAr ? 'الصفحة اللي بتدور عليها مش موجودة' : 'This page does not exist'}
      </h1>

      <p className={`text-sm mb-8 ${isDark ? 'text-neutral-400' : 'text-neutral-600'}`}>
        {isAr
          ? 'يمكن اللينك قديم أو فيه غلطة في الحروف. تشكيلة الملابس كلها موجودة، تقدر تكمل من هنا.'
          : 'The link may be old or mistyped. The full collection is still here.'}
      </p>

      <div className="flex flex-wrap gap-3 justify-center">
        <button
          onClick={() => onNavigate('/')}
          className={`text-xs font-bold px-5 py-3 rounded-full min-h-[44px] ${isDark ? 'bg-white text-black hover:bg-neutral-200' : 'bg-neutral-900 text-white hover:bg-neutral-800'}`}
        >
          {isAr ? 'الرئيسية' : 'Home'}
        </button>

        <button
          onClick={() => onNavigate('/products')}
          className={`text-xs px-5 py-3 rounded-full border min-h-[44px] ${isDark ? 'border-neutral-800 text-neutral-300 hover:bg-neutral-900' : 'border-neutral-300 text-neutral-700 hover:bg-neutral-100'}`}
        >
          {isAr ? 'تشكيلة الملابس' : 'Shop the collection'}
        </button>

        <button
          onClick={() => onNavigate('/contact')}
          className={`text-xs px-5 py-3 rounded-full border min-h-[44px] ${isDark ? 'border-neutral-800 text-neutral-300 hover:bg-neutral-900' : 'border-neutral-300 text-neutral-700 hover:bg-neutral-100'}`}
        >
          {isAr ? 'تواصل معنا' : 'Contact us'}
        </button>
      </div>
    </div>
  );
};
