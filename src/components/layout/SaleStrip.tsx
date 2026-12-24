import React, { useEffect, useState } from 'react';
import { Flame } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import type { SaleWindow } from '../../context/SaleContext';

interface SaleStripProps {
  sale: SaleWindow;
}

function pad(value: number): string {
  return String(Math.max(0, value)).padStart(2, '0');
}

/**
 * The countdown lives in its own component so the one-second tick re-renders
 * this strip only, never the header around it.
 */
const SaleCountdown: React.FC<{ endsAt: string }> = ({ endsAt }) => {
  const { language } = useLanguage();
  const [now, setNow] = useState(() => Date.now());
  const end = new Date(endsAt).getTime();

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const remaining = Number.isFinite(end) ? Math.max(0, end - now) : 0;
  const totalSeconds = Math.floor(remaining / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (remaining <= 0) return null;

  const clock = `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  const dayCount = days > 0
    ? (language === 'en' ? `${days}d` : `${days} يوم`)
    : '';

  return (
    <>
      {/* The day count keeps its own direction: inside one left-to-right run the
          Arabic unit is pushed away from its number, and the strip then reads
          "day 11:53:51 1" instead of "1 يوم 11:53:51". */}
      {dayCount && (
        <span
          dir={language === 'en' ? 'ltr' : 'rtl'}
          className="font-mono-numbers tabular-nums tracking-tight text-[11px] sm:text-xs font-black"
        >
          {dayCount}
        </span>
      )}
      <span
        dir="ltr"
        className="font-mono-numbers tabular-nums tracking-tight text-[11px] sm:text-xs font-black"
      >
        {clock}
      </span>
    </>
  );
};

export const SaleStrip: React.FC<SaleStripProps> = ({ sale }) => {
  const { language } = useLanguage();

  // The window closes at midnight, which is the start of the day after the last
  // day of the sale, so the label names the last day the prices are on.
  const endLabel = (() => {
    const end = new Date(sale.ends_at);
    if (!Number.isFinite(end.getTime())) return '';
    try {
      return new Date(end.getTime() - 1000).toLocaleDateString(language === 'en' ? 'en-GB' : 'ar-EG', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        timeZone: 'Africa/Cairo',
      });
    } catch {
      return '';
    }
  })();

  const title = language === 'en'
    ? sale.name_en || 'Year-end sale — everything at cost price'
    : sale.name_ar || 'عرض نهاية العام — الأسعار بسعر التكلفة';

  return (
    <div
      data-oz-sale-strip
      className="bg-red-600 text-white text-[10px] sm:text-xs py-1.5 px-3 border-b border-red-700/60 select-none"
    >
      <div className="max-w-7xl mx-auto flex items-center justify-center gap-x-2 sm:gap-x-3 gap-y-0.5 flex-wrap text-center min-w-0">
        <span className="inline-flex items-center gap-1 font-bold min-w-0">
          <Flame className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">{title}</span>
        </span>

        <span className="hidden sm:inline opacity-70" aria-hidden="true">•</span>

        <span className="inline-flex items-center gap-1.5 font-semibold">
          <span className="opacity-90">
            {language === 'en' ? 'ends' : 'ينتهي'} {endLabel}
          </span>
          <SaleCountdown endsAt={sale.ends_at} />
        </span>
      </div>
    </div>
  );
};

export default SaleStrip;
