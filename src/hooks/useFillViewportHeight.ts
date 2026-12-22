import { useEffect, type DependencyList, type RefObject } from 'react';

/**
 * Pins an element's height so it ends exactly at the bottom nav, letting only
 * that element scroll. AppShell's outer frame only has `min-h-dvh` (no real
 * height), so `h-full`/`flex-1` alone don't reach the viewport bottom and the
 * whole `main` would scroll instead. `main` is reset to scrollTop 0 first so
 * the measured top isn't skewed by a leftover scroll position.
 */
export function useFillViewportHeight(ref: RefObject<HTMLElement | null>, deps: DependencyList) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const recompute = () => {
      const mainEl = el.closest('main');
      if (mainEl) mainEl.scrollTop = 0;
      const rect = el.getBoundingClientRect();
      const navEl = document.querySelector('nav');
      const navHeight = navEl ? navEl.getBoundingClientRect().height : 0;
      const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
      el.style.height = `${Math.max(200, viewportHeight - rect.top - navHeight)}px`;
    };

    recompute();
    window.addEventListener('resize', recompute);
    window.visualViewport?.addEventListener('resize', recompute);
    return () => {
      window.removeEventListener('resize', recompute);
      window.visualViewport?.removeEventListener('resize', recompute);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
