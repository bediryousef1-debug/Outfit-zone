import { useEffect, useRef } from 'react';
import './cinematic-home.css';

const MARQUEE_TEXT = 'NEW DROP × WEAR IN THE ZONE × OUTFIT ZONE ×';

export function ZoneMarquee() {
  const bandRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const band = bandRef.current;
    if (!band) return;

    if (!('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(([entry]) => {
      band.classList.toggle('oz-marquee-visible', entry.isIntersecting);
    });
    observer.observe(band);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="oz-marquee-band" ref={bandRef} aria-hidden="true">
      <div className="oz-marquee-ribbon oz-marquee-ribbon-primary">
        <div className="oz-marquee-track">
          <span>{MARQUEE_TEXT}</span>
          <span>{MARQUEE_TEXT}</span>
        </div>
      </div>
      <div className="oz-marquee-ribbon oz-marquee-ribbon-secondary">
        <div className="oz-marquee-track">
          <span>{MARQUEE_TEXT}</span>
          <span>{MARQUEE_TEXT}</span>
        </div>
      </div>
    </div>
  );
}
