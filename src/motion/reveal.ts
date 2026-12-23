import { useEffect } from 'react';

const REVEAL_SELECTOR = '[data-reveal]';

/**
 * Progressive scroll-reveal for any element carrying `data-reveal`.
 *
 * Elements start slightly translated and dimmed, then settle as they enter the
 * viewport. Order within a batch is staggered through `--oz-reveal-i`, which is
 * assigned here so markup only needs the attribute.
 *
 * - Elements above the fold are revealed immediately (no waiting on a scroll).
 * - `prefers-reduced-motion: reduce` reveals everything instantly.
 * - Late-rendered nodes (product grids after a fetch) are picked up by a short
 *   MutationObserver window, so nothing can stay invisible.
 */
export function useScrollReveal(active = true) {
  useEffect(() => {
    if (!active || typeof document === 'undefined') return;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const seen = new WeakSet<Element>();

    // Only hide reveal targets once the observer is actually running, so a JS
    // failure can never leave content invisible.
    document.documentElement.classList.add('oz-reveal-ready');

    const revealNow = (el: Element) => {
      el.classList.add('is-revealed');
    };

    const observer =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              entries.forEach((entry) => {
                if (!entry.isIntersecting) return;
                revealNow(entry.target);
                observer?.unobserve(entry.target);
              });
            },
            { rootMargin: '0px 0px -6% 0px', threshold: 0.08 }
          )
        : null;

    const register = (root: ParentNode) => {
      const nodes = Array.from(root.querySelectorAll(REVEAL_SELECTOR));
      if (root instanceof Element && root.matches(REVEAL_SELECTOR)) nodes.unshift(root);
      nodes.forEach((el, index) => {
        if (seen.has(el)) return;
        seen.add(el);
        (el as HTMLElement).style.setProperty('--oz-reveal-i', String(Math.min(index, 10)));
        if (reduceMotion.matches || !observer) {
          revealNow(el);
          return;
        }
        // Anything already on screen at mount should not wait for a scroll event.
        const rect = el.getBoundingClientRect();
        if (rect.top < window.innerHeight * 0.92) {
          revealNow(el);
          return;
        }
        observer.observe(el);
      });
    };

    register(document.body);

    // Catch content that mounts after the first paint (product grids, reviews).
    let mutationTimer = 0;
    const mutationObserver =
      typeof MutationObserver !== 'undefined'
        ? new MutationObserver(() => {
            window.clearTimeout(mutationTimer);
            mutationTimer = window.setTimeout(() => register(document.body), 120);
          })
        : null;
    mutationObserver?.observe(document.body, { childList: true, subtree: true });

    const stopWatching = window.setTimeout(() => mutationObserver?.disconnect(), 8000);
    const handleMotionChange = () => {
      if (!reduceMotion.matches) return;
      document.querySelectorAll(REVEAL_SELECTOR).forEach(revealNow);
    };
    reduceMotion.addEventListener('change', handleMotionChange);

    return () => {
      window.clearTimeout(mutationTimer);
      window.clearTimeout(stopWatching);
      mutationObserver?.disconnect();
      observer?.disconnect();
      reduceMotion.removeEventListener('change', handleMotionChange);
    };
  }, [active]);
}
