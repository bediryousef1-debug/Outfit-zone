import { useEffect, useRef } from 'react';

const ITEMS = [
  'OUTFIT ZONE',
  'WEAR IN THE ZONE',
  'NEW DROP',
  'CASH ON DELIVERY',
  'FREE INSPECTION',
];

export function ZoneMarquee() {
  const bandRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const band = bandRef.current;
    if (!band) return;

    if (!('IntersectionObserver' in window)) {
      band.classList.add('oz-marquee-visible');
      return;
    }

    const observer = new IntersectionObserver(([entry]) => {
      band.classList.toggle('oz-marquee-visible', entry.isIntersecting);
    });
    observer.observe(band);
    return () => observer.disconnect();
  }, []);

  const renderGroup = (keyPrefix: string) => (
    <span key={keyPrefix} aria-hidden="true">
      {ITEMS.map((text, idx) => (
        <span key={`${keyPrefix}-${idx}`} className="inline-flex items-center gap-6">
          <span>{text}</span>
          <span className="h-1.5 w-1.5 rounded-full bg-[var(--oz-accent)] opacity-80" />
        </span>
      ))}
    </span>
  );

  return (
    <div className="oz-marquee-stack" ref={bandRef} aria-hidden="true" dir="ltr">
      <div className="oz-marquee-band">
        <div className="oz-marquee-track">
          {renderGroup('a')}
          {renderGroup('b')}
        </div>
      </div>
      {/* One band on a phone: two counter-scrolling strips cost a phone a
          screen's worth of noise for a detail only a wide screen can read. */}
      <div className="oz-marquee-band hidden sm:block">
        <div className="oz-marquee-track oz-marquee-track--reverse">
          {renderGroup('c')}
          {renderGroup('d')}
        </div>
      </div>
    </div>
  );
}
