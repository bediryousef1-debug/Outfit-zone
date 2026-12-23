import React from 'react';
import { MessageCircle, Instagram, Facebook } from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { useTheme } from '../../context/ThemeContext';
import { useLanguage } from '../../context/LanguageContext';

const TikTokIcon = ({ className = 'w-4 h-4' }: { className?: string }) => (
  <svg
    viewBox="0 0 24 24"
    fill="currentColor"
    className={className}
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <path d="M19.589 6.686a4.793 4.793 0 0 1-3.77-4.245V2h-3.445v13.672a2.896 2.896 0 0 1-2.891 2.892 2.896 2.896 0 0 1-2.891-2.892 2.896 2.896 0 0 1 2.891-2.892c.38 0 .739.074 1.069.208V9.458a6.335 6.335 0 0 0-1.069-.092A6.342 6.342 0 0 0 3 15.708a6.342 6.342 0 0 0 6.342 6.342 6.342 6.342 0 0 0 6.342-6.342V8.406a8.219 8.219 0 0 0 3.905 1.554V6.686z" />
  </svg>
);

interface SocialBarProps {
  variant?: 'floating-mobile' | 'inline';
}

export const SocialBar: React.FC<SocialBarProps> = ({ variant = 'inline' }) => {
  const { contactSocial, getWhatsAppUrl } = useStore();
  const { isDark } = useTheme();
  const { language } = useLanguage();
  const isAr = language === 'ar';

  if (!contactSocial) return null;

  const links = [];

  if (contactSocial.whatsapp_number && variant === 'inline') {
    links.push({
      id: 'whatsapp',
      name: isAr ? 'واتساب' : 'WhatsApp',
      url: getWhatsAppUrl(
        isAr
          ? 'مرحباً Outfit Zone، لدي استفسار بخصوص المنتجات'
          : 'Hello Outfit Zone, I have an inquiry about your products.'
      ),
      icon: MessageCircle,
      hoverClass: 'hover:text-emerald-500 hover:border-emerald-500/40',
    });
  }

  if (contactSocial.instagram_enabled && contactSocial.instagram_url) {
    links.push({
      id: 'instagram',
      name: isAr ? 'انستجرام' : 'Instagram',
      url: contactSocial.instagram_url,
      icon: Instagram,
      hoverClass: 'hover:text-pink-500 hover:border-pink-500/40',
    });
  }

  if (contactSocial.facebook_enabled && contactSocial.facebook_url) {
    links.push({
      id: 'facebook',
      name: isAr ? 'فيسبوك' : 'Facebook',
      url: contactSocial.facebook_url,
      icon: Facebook,
      hoverClass: 'hover:text-blue-500 hover:border-blue-500/40',
    });
  }

  if (contactSocial.tiktok_enabled && contactSocial.tiktok_url) {
    links.push({
      id: 'tiktok',
      name: isAr ? 'تيك توك' : 'TikTok',
      url: contactSocial.tiktok_url,
      icon: TikTokIcon,
      hoverClass: 'hover:text-[var(--oz-accent)] hover:border-[var(--oz-accent-border)]',
    });
  }

  if (links.length === 0) return null;

  // Keep floating social rail out of the way of hero imagery, category arrows, and footer text.
  // Social links remain prominently accessible in the Footer and inline surfaces.
  if (variant === 'floating-mobile') {
    return null;
  }

  return (
    <div className="flex items-center gap-2.5">
      {links.map((link) => {
        const Icon = link.icon;
        return (
          <a
            key={link.id}
            href={link.url}
            target="_blank"
            rel="noopener noreferrer"
            className={`oz-btn-press group w-9 h-9 rounded-full border flex items-center justify-center transition-colors ${
              isDark
                ? 'bg-white/5 border-white/10 text-neutral-300'
                : 'bg-white border-black/10 text-stone-700'
            } ${link.hoverClass}`}
            title={link.name}
            aria-label={link.name}
          >
            <Icon className="w-4 h-4" />
          </a>
        );
      })}
    </div>
  );
};
