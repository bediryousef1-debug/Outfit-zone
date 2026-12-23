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
 * - The revealed state is an attribute (`data-revealed`), never a class, so a
 *   React re-render that rewrites className (theme or language change) cannot
 *   take it away again.
 * - Late-rendered nodes (product grids after a fetch, a new page after in-app
 *   navigation) are watched for as long as the app is mounted, and only the
 *   nodes that actually got added are inspected — never the whole body again.
 * - If IntersectionObserver is missing or never reports, everything is shown.
 */
export function useScrollReveal(active = true) {
  useEffect(() => {
    if (!active || typeof document === 'undefined') return;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const seen = new WeakSet<Element>();
    const watched = new Set<Element>();
    let observerFired = false;
    let healthTimer = 0;

    const revealNow = (el: Element) => {
      watched.delete(el);
      el.setAttribute('data-revealed', '');
    };

    const revealAll = () => {
      document.querySelectorAll(REVEAL_SELECTOR).forEach(revealNow);
    };

    const observer =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              observerFired = true;
              entries.forEach((entry) => {
                if (!entry.isIntersecting) return;
                revealNow(entry.target);
                observer?.unobserve(entry.target);
              });
            },
            { rootMargin: '0px 0px -6% 0px', threshold: 0.08 }
          )
        : null;

    // Only hide reveal targets once the observer is actually running, so a JS
    // failure can never leave content invisible.
    if (observer) document.documentElement.classList.add('oz-reveal-ready');
    else revealAll();

    const register = (nodes: Element[]) => {
      nodes.forEach((el, index) => {
        if (seen.has(el)) return;
        seen.add(el);
        (el as HTMLElement).style.setProperty('--oz-reveal-i', String(Math.min(index, 10)));
        if (reduceMotion.matches || !observer || el.hasAttribute('data-revealed')) {
          revealNow(el);
          return;
        }
        // Anything already on screen at mount should not wait for a scroll event.
        const rect = el.getBoundingClientRect();
        if (rect.top < window.innerHeight * 0.92) {
          revealNow(el);
          return;
        }
        watched.add(el);
        observer.observe(el);
      });
    };

    const collect = (root: ParentNode): Element[] => {
      const found = Array.from(root.querySelectorAll(REVEAL_SELECTOR));
      if (root instanceof Element && root.matches(REVEAL_SELECTOR)) found.unshift(root);
      return found;
    };

    register(collect(document.body));

    // Watch for the life of the app. Only added subtrees are inspected, so a
    // long session does not re-scan the page on every mutation.
    const mutationObserver =
      typeof MutationObserver !== 'undefined'
        ? new MutationObserver((records) => {
            const added: Element[] = [];
            for (const record of records) {
              for (const node of Array.from(record.addedNodes)) {
                if (node.nodeType !== 1) continue;
                const el = node as Element;
                if (el.hasAttribute('data-revealed')) continue;
                added.push(...collect(el));
              }
            }
            if (added.length > 0) register(added);
          })
        : null;
    mutationObserver?.observe(document.body, { childList: true, subtree: true });

    // Safety net: if the observer never reports at all, show everything rather
    // than leaving the page blank.
    healthTimer = window.setTimeout(() => {
      if (!observerFired) revealAll();
    }, 1500);

    const handleMotionChange = () => {
      if (!reduceMotion.matches) return;
      revealAll();
    };
    reduceMotion.addEventListener('change', handleMotionChange);

    // Whatever is still waiting when the tab is hidden or unloaded is shown, so
    // a page never comes back blank.
    const handleHide = () => revealAll();
    window.addEventListener('pagehide', handleHide);
    document.addEventListener('visibilitychange', handleHide);

    return () => {
      window.clearTimeout(healthTimer);
      mutationObserver?.disconnect();
      observer?.disconnect();
      watched.clear();
      reduceMotion.removeEventListener('change', handleMotionChange);
      window.removeEventListener('pagehide', handleHide);
      document.removeEventListener('visibilitychange', handleHide);
    };
  }, [active]);
}
