import React from 'react';
import { useLanguage } from '../context/LanguageContext';
import { ArrowLeft, ArrowRight, Sparkles, ShieldCheck, Check } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { resolveImageUrl } from '../utils/imageHelper';
import { ZoneMarquee } from '../motion/ZoneMarquee';
import { DepthVeil } from '../components/webgl/DepthVeil';

interface AboutPageProps {
  onNavigate: (path: string) => void;
}

export const AboutPage: React.FC<AboutPageProps> = ({ onNavigate }) => {
  const { t, isRtl } = useLanguage();
  const { isDark } = useTheme();
  const ForwardArrow = isRtl ? ArrowLeft : ArrowRight;

  return (
    <div data-oz-scene className="max-w-5xl mx-auto px-2.5 sm:px-6 py-3 sm:py-10 text-start space-y-6 sm:space-y-10 w-full max-w-full overflow-x-hidden">
      {/* Architectural Header */}
      <div data-reveal className="oz-page-hero px-5 py-7 sm:px-10 sm:py-14 space-y-2.5 sm:space-y-3">
        <DepthVeil intensity={0.2} className="oz-hero-veil" />
        <span className="inline-block text-[10px] sm:text-[11px] font-semibold text-[#d8ae73] uppercase tracking-[0.18em]">
          + {t('about.title', 'About the Brand')}
        </span>
        <h1 className="oz-display-tight text-[2rem] sm:text-[3.6rem] text-[#f5f2eb]">
          {t('about.story_title', 'Our Story at Outfit Zone')}
        </h1>
        <p className="text-xs sm:text-sm text-[#f5f2eb]/70 max-w-2xl leading-relaxed">
          {t('about.description', 'An Egyptian store for shoes, sneakers and men’s clothing: a hand-picked catalogue with real sizes and photos of the actual product.')}
        </p>
      </div>

      {/* Main Philosophy */}
      <div data-reveal className="grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
        <div className="oz-surface-stone p-6 sm:p-8 space-y-4 text-xs sm:text-sm leading-relaxed">
          <h2 className="oz-display-tight text-2xl sm:text-3xl">
            {t('about.why_title', 'Why Did We Start Outfit Zone?')}
          </h2>
          <p className={isDark ? 'text-neutral-300' : 'text-[#0d0d10]/85'}>
            {t('about.why_text', 'Outfit Zone was founded from a clear passion for streetwear culture and a desire to fill a real gap in the local market: offering men’s T-shirts and polos with genuinely loose, comfortable cuts, made from heavy cotton fabrics without exaggerated prices or overly loud designs.')}
          </p>
          <p className={isDark ? 'text-neutral-400' : 'text-[#5a5752]'}>
            {t('about.details', 'We focus on the details that matter to streetwear wearers: collar durability after washing, the natural flow of Drop Shoulders, and a carefully balanced fit that gives you a distinctive presence without excess fabric.')}
          </p>
        </div>

        <div className="aspect-[4/3] rounded-[26px] overflow-hidden bg-[#0d0d10] shadow-xl">
          <img
            src={resolveImageUrl('/images/hero_streetwear_editorial_1790342899745.jpg')}
            alt="Outfit Zone Streetwear Aesthetics"
            className="w-full h-full object-cover"
          />
        </div>
      </div>

      <div className="-mx-3.5 sm:-mx-6" aria-label={t('about.story_divider', 'Outfit Zone story divider')}>
        <ZoneMarquee />
      </div>

      {/* Core Principles */}
      <div className="space-y-5">
        <h3 className="oz-display-tight text-2xl sm:text-3xl">
          {t('about.standards', 'The standards we follow in every piece:')}
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div data-reveal className="oz-surface-stone p-6 space-y-3">
            <div className={`w-10 h-10 rounded-full flex items-center justify-center ${
              isDark ? 'bg-white/10 text-[#f5f2eb]' : 'bg-[#0d0d10] text-white'
            }`}>
              <Check className="w-4 h-4" />
            </div>
            <h4 className="text-sm font-bold">{t('about.cotton_title', '100% Heavy Cotton Fabrics')}</h4>
            <p className={`text-xs leading-relaxed ${isDark ? 'text-neutral-400' : 'text-[#5a5752]'}`}>
              {t('about.cotton_text', 'Most of the catalogue is sneakers and leather or suede shoes, alongside men’s clothing in heavy cotton. Every listing carries the sizes and colours we actually hold.')}
            </p>
          </div>

          <div data-reveal className="oz-surface-stone p-6 space-y-3">
            <div className={`w-10 h-10 rounded-full flex items-center justify-center ${
              isDark ? 'bg-white/10 text-[#f5f2eb]' : 'bg-[#0d0d10] text-white'
            }`}>
              <Sparkles className="w-4 h-4" />
            </div>
            <h4 className="text-sm font-bold">{t('about.fit_title', 'Sizes from 38')}</h4>
            <p className={`text-xs leading-relaxed ${isDark ? 'text-neutral-400' : 'text-[#5a5752]'}`}>
              {t('about.fit_text', 'Modern cuts designed to give you freedom of movement and a balanced, comfortable look throughout the day.')}
            </p>
          </div>

          <div data-reveal className="oz-surface-stone p-6 space-y-3">
            <div className={`w-10 h-10 rounded-full flex items-center justify-center ${
              isDark ? 'bg-white/10 text-[#f5f2eb]' : 'bg-[#0d0d10] text-white'
            }`}>
              <ShieldCheck className="w-4 h-4" />
            </div>
            <h4 className="text-sm font-bold">{t('about.trust_title', 'Try Before You Pay')}</h4>
            <p className={`text-xs leading-relaxed ${isDark ? 'text-neutral-400' : 'text-[#5a5752]'}`}>
              {t('about.trust_text', 'Cash on delivery with the option to open the package and check the size and fabric before making any payment.')}
            </p>
          </div>
        </div>
      </div>

      {/* CTA */}
      <div data-reveal className="pt-4 text-center">
        <button
          onClick={() => onNavigate('/products')}
          className="oz-pill-cta oz-pill-cta--dark"
        >
          <span>{t('about.explore', 'Explore Products Now')}</span>
          <span className="oz-pill-cta__circle">
            <ForwardArrow className="w-4 h-4" />
          </span>
        </button>
      </div>
    </div>
  );
};
