/** Colors of one pill: a tinted fill, a brighter dot, light text. */
export interface PillColors {
  bg: string;
  dot: string;
  text: string;
}

export interface PillOption {
  value: string;
  label: string;
  /** Absent: drawn as plain muted text (e.g. 「案件なし」), and the trigger shows the placeholder. */
  colors?: PillColors;
}

export interface PillGroup {
  label?: string;
  options: PillOption[];
}

const MENU_BG = '#252525';

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mix(a: string, b: string, t: number): string {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  return `#${ca
    .map((v, i) =>
      Math.round(v + (cb[i]! - v) * t)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

/**
 * Pill colors from one base color, in the proportions measured from the
 * calendar app's status pills (fill ≈ 47% of the way from the menu
 * background to the dot color; text almost white).
 */
export function pillFromColor(base: string): PillColors {
  return { bg: mix(MENU_BG, base, 0.47), dot: base, text: mix(base, '#ffffff', 0.85) };
}

/** A neutral gray pill (no color / not started). */
export const GRAY_PILL: PillColors = { bg: '#4b4b4b', dot: '#dddddd', text: '#dddddd' };
