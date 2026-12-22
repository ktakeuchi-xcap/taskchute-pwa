export type ProgressVariant =
  | 'plain'
  | 'rainbow'
  | 'candy'
  | 'comet'
  | 'eater'
  | 'inchworm'
  | 'neon'
  | 'ember'
  | 'shimmer'
  | 'sparkle'
  | 'heartbeat';

export const FUN_VARIANTS: ProgressVariant[] = [
  'rainbow',
  'candy',
  'comet',
  'eater',
  'inchworm',
  'neon',
  'ember',
  'shimmer',
  'sparkle',
  'heartbeat',
];

/** Roughly one running-task session in four gets a playful progress bar. */
export const FUN_ONE_IN = 4;

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Deterministic per seed, so the bar doesn't change look while the task runs. */
export function pickProgressVariant(seed: string): ProgressVariant {
  const h = hash(seed);
  if (h % FUN_ONE_IN !== 0) return 'plain';
  return FUN_VARIANTS[Math.floor(h / FUN_ONE_IN) % FUN_VARIANTS.length]!;
}
