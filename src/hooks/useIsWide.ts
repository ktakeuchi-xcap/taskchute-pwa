import { useSyncExternalStore } from 'react';

const QUERY = '(min-width: 768px)';

/** True on a PC-width window (Tailwind's `md`), kept in sync on resize. */
export function useIsWide(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mq = window.matchMedia(QUERY);
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    },
    () => window.matchMedia(QUERY).matches,
    () => false,
  );
}
