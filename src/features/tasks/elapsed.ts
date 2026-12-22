import { useEffect, useState } from 'react';

function pad2(n: number): string {
  return n.toString().padStart(2, '0');
}

function secondsSince(startedAt: Date): number {
  return Math.max(0, Math.floor((Date.now() - startedAt.getTime()) / 1000));
}

/** Elapsed whole seconds since `startedAt`, ticking every second. */
export function useElapsedSeconds(startedAt: Date): number {
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setTick((n) => n + 1), 1000);
    return () => window.clearInterval(id);
  }, []);
  return secondsSince(startedAt);
}

/** mm:ss, or hh:mm:ss past an hour. */
export function formatElapsed(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return h > 0 ? `${pad2(h)}:${pad2(m)}:${pad2(s)}` : `${pad2(m)}:${pad2(s)}`;
}
