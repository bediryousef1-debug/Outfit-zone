import { useEffect } from 'react';

const DEPTH_SELECTOR = '[data-oz-depth]';

/**
 * Scroll-linked depth for any element marked `data-oz-depth`.
 *
 * The attribute value is the travel in pixels across the element's pass through
 * the viewport (`data-oz-depth="18"` moves 18px). It is written as a CSS custom
 * property, so the transform itself lives in the stylesheet and this hook only
 * ever touches one value per frame.
 *
 * - Only elements on screen are measured; anything off screen costs nothing.
 * - One shared rAF loop, and it stops as soon as the page stops scrolling.
 * - Transform only: no layout, no paint of anything but the layer itself.
 * - `prefers-reduced-motion: reduce` leaves every element at rest.
 * - Elements are also left at rest when the browser reports a coarse pointer and
 *   a narrow viewport with the `data-oz-depth-calm` attribute, for the phone.
 */
export function useScrollDepth(active = true) {
  useEffect(() => {
    if (!active || typeof document === 'undefined') return;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (reduceMotion.matches) return;

    // The phone moves too, just less: a layer marked calm travels at 42% of its
    // desktop travel on a coarse-pointer, narrow screen. He asked for motion on
    // phones, and a phone that stands still while the desktop drifts reads as
    // the animation being broken. Same transform, same single frame, smaller
    // amplitude - and reduced motion above still wins over all of it.
    const phone = window.matchMedia('(pointer: coarse) and (max-width: 767px)');
    const travelScale = (el: Element) =>
      el.hasAttribute('data-oz-depth-calm') && phone.matches ? 0.42 : 1;

    const tracked = new Set<HTMLElement>();
    let frame = 0;

    const write = () => {
      frame = 0;
      const viewport = window.innerHeight || 1;
      tracked.forEach((el) => {
        const travel = (Number(el.dataset.ozDepth) || 12) * travelScale(el);
        const rect = el.getBoundingClientRect();
        // -1 when the element sits below the fold, 1 when it has passed above.
        const progress = (rect.top + rect.height / 2 - viewport / 2) / viewport;
        const clamped = Math.max(-1, Math.min(1, progress));
        el.style.setProperty('--oz-depth-y', `${(clamped * travel).toFixed(2)}px`);
      });
    };

    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(write);
    };

    const observer =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              entries.forEach((entry) => {
                const el = entry.target as HTMLElement;
                if (entry.isIntersecting) {
                  tracked.add(el);
                } else {
                  tracked.delete(el);
                  el.style.setProperty('--oz-depth-y', '0px');
                }
              });
              schedule();
            },
            { rootMargin: '20% 0px 20% 0px', threshold: 0 }
          )
        : null;

    const seen = new WeakSet<Element>();

    const register = () => {
      document.querySelectorAll(DEPTH_SELECTOR).forEach((el) => {
        if (seen.has(el)) return;
        seen.add(el);
        if (observer) {
          observer.observe(el);
        } else {
          tracked.add(el as HTMLElement);
        }
      });
      schedule();
    };

    register();

    let mutationTimer = 0;
    const mutationObserver =
      typeof MutationObserver !== 'undefined'
        ? new MutationObserver(() => {
            window.clearTimeout(mutationTimer);
            mutationTimer = window.setTimeout(register, 150);
          })
        : null;
    mutationObserver?.observe(document.body, { childList: true, subtree: true });

    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });

    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      window.clearTimeout(mutationTimer);
      mutationObserver?.disconnect();
      observer?.disconnect();
      if (frame) window.cancelAnimationFrame(frame);
      tracked.forEach((el) => el.style.setProperty('--oz-depth-y', '0px'));
    };
  }, [active]);
}
