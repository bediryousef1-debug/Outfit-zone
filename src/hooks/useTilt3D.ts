import { useEffect } from 'react';

type SurfaceOptions = {
  max: number;
  scale: number;
};

const DEFAULTS: SurfaceOptions = { max: 7, scale: 1.015 };

/**
 * Document-level 3D tilt for every element marked `data-tilt-surface`.
 *
 * Delegating instead of using a hook per component keeps the markup change to a
 * single attribute, works for lists that re-render (product grids, reviews) and
 * costs one shared listener set.
 *
 * - Fine pointers: the surface follows the cursor while hovering.
 * - Touch: it responds only while a finger is down on the surface, so vertical
 *   scrolling is never hijacked (surfaces keep `touch-action: pan-y` in CSS).
 * - `prefers-reduced-motion`: nothing is attached, elements stay flat.
 *
 * Per-surface tuning comes from `data-tilt-max` and `data-tilt-scale`.
 */
export function useTiltSurfaces(enabled = true) {
  useEffect(() => {
    if (!enabled || typeof document === 'undefined') return;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (reduceMotion.matches) return;

    const bound = new WeakSet<Element>();
    const cleanups: Array<() => void> = [];

    const bind = (el: HTMLElement) => {
      if (bound.has(el)) return;
      bound.add(el);

      const max = Number(el.dataset.tiltMax) || DEFAULTS.max;
      const scale = Number(el.dataset.tiltScale) || DEFAULTS.scale;

      let targetX = 0;
      let targetY = 0;
      let currentX = 0;
      let currentY = 0;
      let sheenX = 50;
      let sheenY = 50;
      let frame = 0;
      let engaged = false;

      const write = () => {
        el.style.setProperty('--oz-tilt-x', `${currentX.toFixed(3)}deg`);
        el.style.setProperty('--oz-tilt-y', `${currentY.toFixed(3)}deg`);
        el.style.setProperty('--oz-sheen-x', `${sheenX.toFixed(2)}%`);
        el.style.setProperty('--oz-sheen-y', `${sheenY.toFixed(2)}%`);
      };

      const tick = () => {
        frame = 0;
        currentX += (targetX - currentX) * 0.14;
        currentY += (targetY - currentY) * 0.14;
        write();
        if (Math.abs(targetX - currentX) > 0.02 || Math.abs(targetY - currentY) > 0.02) {
          frame = window.requestAnimationFrame(tick);
        }
      };

      const schedule = () => {
        if (!frame) frame = window.requestAnimationFrame(tick);
      };

      const engage = () => {
        if (engaged) return;
        engaged = true;
        el.setAttribute('data-tilt', 'on');
        el.style.setProperty('--oz-tilt-scale', String(scale));
      };

      const release = () => {
        if (!engaged) return;
        engaged = false;
        el.removeAttribute('data-tilt');
        el.style.removeProperty('--oz-tilt-scale');
        targetX = 0;
        targetY = 0;
        sheenX = 50;
        sheenY = 50;
        schedule();
      };

      const fromPoint = (clientX: number, clientY: number) => {
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        const px = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
        const py = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
        targetY = (px - 0.5) * 2 * max;
        targetX = (0.5 - py) * 2 * max;
        sheenX = px * 100;
        sheenY = py * 100;
        schedule();
      };

      const onMove = (event: PointerEvent) => {
        if (event.pointerType === 'mouse') {
          engage();
          fromPoint(event.clientX, event.clientY);
          return;
        }
        if (!engaged) return;
        fromPoint(event.clientX, event.clientY);
      };
      const onDown = (event: PointerEvent) => {
        if (event.pointerType === 'mouse') return;
        engage();
        fromPoint(event.clientX, event.clientY);
      };
      const onUp = (event: PointerEvent) => {
        if (event.pointerType === 'mouse') return;
        release();
      };
      const onLeave = () => release();

      el.addEventListener('pointermove', onMove, { passive: true });
      el.addEventListener('pointerdown', onDown, { passive: true });
      el.addEventListener('pointerup', onUp, { passive: true });
      el.addEventListener('pointercancel', onUp, { passive: true });
      el.addEventListener('pointerleave', onLeave, { passive: true });

      cleanups.push(() => {
        if (frame) window.cancelAnimationFrame(frame);
        el.removeEventListener('pointermove', onMove);
        el.removeEventListener('pointerdown', onDown);
        el.removeEventListener('pointerup', onUp);
        el.removeEventListener('pointercancel', onUp);
        el.removeEventListener('pointerleave', onLeave);
        el.removeAttribute('data-tilt');
        el.style.removeProperty('--oz-tilt-x');
        el.style.removeProperty('--oz-tilt-y');
        el.style.removeProperty('--oz-tilt-scale');
      });
    };

    const scan = () => {
      document.querySelectorAll<HTMLElement>('[data-tilt-surface]').forEach(bind);
    };

    scan();

    let mutationTimer = 0;
    const observer =
      typeof MutationObserver !== 'undefined'
        ? new MutationObserver(() => {
            window.clearTimeout(mutationTimer);
            mutationTimer = window.setTimeout(scan, 140);
          })
        : null;
    observer?.observe(document.body, { childList: true, subtree: true });
    const stopWatching = window.setTimeout(() => observer?.disconnect(), 10000);

    const onMotionChange = () => {
      if (reduceMotion.matches) cleanups.splice(0).forEach((fn) => fn());
    };
    reduceMotion.addEventListener('change', onMotionChange);

    return () => {
      window.clearTimeout(mutationTimer);
      window.clearTimeout(stopWatching);
      observer?.disconnect();
      reduceMotion.removeEventListener('change', onMotionChange);
      cleanups.splice(0).forEach((fn) => fn());
    };
  }, [enabled]);
}
