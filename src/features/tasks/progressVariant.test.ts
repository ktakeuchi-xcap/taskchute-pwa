import { describe, expect, it } from 'vitest';
import { FUN_ONE_IN, FUN_VARIANTS, pickProgressVariant } from './progressVariant';

describe('pickProgressVariant', () => {
  it('is stable for the same seed', () => {
    expect(pickProgressVariant('t1@2026-12-22T05:00:00.000Z')).toBe(
      pickProgressVariant('t1@2026-12-22T05:00:00.000Z'),
    );
  });

  it('keeps most sessions plain and uses every playful variant sometimes', () => {
    const counts = new Map<string, number>();
    const n = 4000;
    for (let i = 0; i < n; i++) {
      const v = pickProgressVariant(`task-${i}`);
      counts.set(v, (counts.get(v) ?? 0) + 1);
    }
    const plainShare = (counts.get('plain') ?? 0) / n;
    expect(plainShare).toBeGreaterThan(1 - 1 / FUN_ONE_IN - 0.05);
    expect(plainShare).toBeLessThan(1 - 1 / FUN_ONE_IN + 0.05);
    expect(FUN_VARIANTS).toHaveLength(10);
    for (const v of FUN_VARIANTS) {
      expect(counts.get(v) ?? 0).toBeGreaterThan(0);
    }
  });
});
