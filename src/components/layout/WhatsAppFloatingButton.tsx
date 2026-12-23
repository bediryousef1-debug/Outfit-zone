import React, { useEffect, useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { useTheme } from '../../context/ThemeContext';
import { useLanguage } from '../../context/LanguageContext';

interface WhatsAppFloatingButtonProps {
  customMessage?: string;
  // On a phone the button lands on the product title and the price at the
  // first view. The product page carries its own WhatsApp help link under the
  // add-to-cart, so the floating one steps aside there and stays on every
  // other page and on desktop.
  hideOnMobile?: boolean;
  // While this element is on screen the button stands down on a phone, so it
  // cannot sit on top of a hero headline. Anywhere else it behaves as before.
  standDownWhileSelector?: string;
}

export const WhatsAppFloatingButton: React.FC<WhatsAppFloatingButtonProps> = ({
  customMessage,
  hideOnMobile = false,
  standDownWhileSelector,
}) => {
  const { getWhatsAppUrl } = useStore();
  const { isDark } = useTheme();
  const { t } = useLanguage();

  const whatsappUrl = getWhatsAppUrl(customMessage);
  const [isScrollVisible, setIsScrollVisible] = useState(true);
  const [standDown, setStandDown] = useState(false);

  useEffect(() => {
    if (!standDownWhileSelector || typeof IntersectionObserver === 'undefined') return;

    // The page below this button can mount after it, so the target is looked
    // for a moment instead of once.
    let observer: IntersectionObserver | null = null;
    let attempts = 0;
    let timer = 0;

    const attach = () => {
      const target = document.querySelector(standDownWhileSelector);
      if (!target) {
        if (attempts++ < 30) timer = window.setTimeout(attach, 100);
        return;
      }
      observer = new IntersectionObserver(
        ([entry]) => setStandDown(entry.isIntersecting),
        { threshold: 0.15 }
      );
      observer.observe(target);
    };

    attach();

    return () => {
      window.clearTimeout(timer);
      observer?.disconnect();
    };
  }, [standDownWhileSelector]);

  useEffect(() => {
    let lastScrollY = window.scrollY;
    const handleScroll = () => {
      const currentScrollY = window.scrollY;
      if (currentScrollY <= 80) {
        setIsScrollVisible(true);
        lastScrollY = currentScrollY;
        return;
      }
      if (Math.abs(currentScrollY - lastScrollY) >= 12) {
        setIsScrollVisible(currentScrollY < lastScrollY);
        lastScrollY = currentScrollY;
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  return (
    <aside
      aria-label={t('footer.whatsapp_chat', 'Chat on WhatsApp')}
      data-oz-whatsapp-fab
      data-stand-down={standDown ? 'true' : undefined}
      className={`fixed start-3 sm:start-5 z-40 print:hidden transition-[transform,opacity] duration-300 ${
        hideOnMobile ? 'hidden sm:block' : ''
      } ${
        // One decision, not two competing sets of utilities: the scroll state
        // and the stand-down both write opacity, and whichever class comes
        // later in the stylesheet wins, so they are resolved here instead.
        standDown
          ? 'pointer-events-none translate-y-4 opacity-0'
          : isScrollVisible
          ? 'translate-y-0 opacity-100'
          : 'translate-y-4 opacity-0 pointer-events-none md:translate-y-0 md:opacity-100 md:pointer-events-auto'
      }`}
      style={{
        bottom: 'var(--whatsapp-btn-bottom, 20px)',
      }}
    >
      <a
        href={whatsappUrl}
        target="_blank"
        rel="noreferrer noopener"
        title={t('footer.whatsapp_chat', 'Chat on WhatsApp')}
        className={`group oz-btn-press flex h-12 w-12 items-center justify-center rounded-full border shadow-xl backdrop-blur-md transition-all duration-200 hover:scale-105 ${
          isDark
            ? 'border-emerald-500/30 bg-[#111115]/92 text-white shadow-black/50 hover:border-emerald-400/60'
            : 'border-emerald-600/20 bg-white/94 text-neutral-900 shadow-black/15 hover:border-emerald-500/50'
        }`}
        aria-label={t('footer.whatsapp_chat', 'Chat on WhatsApp')}
      >
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#25D366] text-white shadow-sm">
          <MessageCircle className="h-[19px] w-[19px] fill-current" />
        </span>
      </a>
    </aside>
  );
};
