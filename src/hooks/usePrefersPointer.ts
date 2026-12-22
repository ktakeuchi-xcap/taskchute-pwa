import { useSyncExternalStore } from 'react';

const QUERY = '(hover: hover) and (pointer: fine)';

/** True when the main input is a mouse/trackpad (not touch), kept in sync. */
export function usePrefersPointer(): boolean {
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
