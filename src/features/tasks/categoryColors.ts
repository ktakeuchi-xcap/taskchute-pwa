import { pillFromColor, type PillGroup, type PillOption } from '@/components/ui/pillColors';
/**
 * Fixed palette for category tag colors. Class strings are written out in
 * full (not composed dynamically) so Tailwind's build-time scanner picks
 * them up — a dynamically interpolated class name would be purged.
 */
export const CATEGORY_COLORS = [
  {
    key: 'red',
    label: '赤',
    className: 'border border-red-200 bg-red-50 text-red-700',
    dotClassName: 'bg-red-400',
  },
  {
    key: 'orange',
    label: 'オレンジ',
    className: 'border border-orange-200 bg-orange-50 text-orange-700',
    dotClassName: 'bg-orange-400',
  },
  {
    key: 'amber',
    label: '黄',
    className: 'border border-amber-200 bg-amber-50 text-amber-700',
    dotClassName: 'bg-amber-400',
  },
  {
    key: 'green',
    label: '緑',
    className: 'border border-emerald-200 bg-emerald-50 text-emerald-700',
    dotClassName: 'bg-emerald-400',
  },
  {
    key: 'teal',
    label: '青緑',
    className: 'border border-teal-200 bg-teal-50 text-teal-700',
    dotClassName: 'bg-teal-400',
  },
  {
    key: 'blue',
    label: '青',
    className: 'border border-blue-200 bg-blue-50 text-blue-700',
    dotClassName: 'bg-blue-400',
  },
  {
    key: 'indigo',
    label: '藍',
    className: 'border border-indigo-200 bg-indigo-50 text-indigo-700',
    dotClassName: 'bg-indigo-400',
  },
  {
    key: 'purple',
    label: '紫',
    className: 'border border-purple-200 bg-purple-50 text-purple-700',
    dotClassName: 'bg-purple-400',
  },
  {
    key: 'pink',
    label: 'ピンク',
    className: 'border border-pink-200 bg-pink-50 text-pink-700',
    dotClassName: 'bg-pink-400',
  },
  {
    key: 'gray',
    label: 'グレー',
    className: 'border border-gray-200 bg-gray-100 text-gray-700',
    dotClassName: 'bg-gray-400',
  },
] as const;

export type CategoryColorKey = (typeof CATEGORY_COLORS)[number]['key'];

export const DEFAULT_CATEGORY_COLOR: CategoryColorKey = 'gray';

const COLOR_CLASS_MAP = new Map<string, string>(CATEGORY_COLORS.map((c) => [c.key, c.className]));
const DOT_CLASS_MAP = new Map<string, string>(CATEGORY_COLORS.map((c) => [c.key, c.dotClassName]));

export function categoryColorClassName(key: string | null | undefined): string {
  return (key && COLOR_CLASS_MAP.get(key)) || COLOR_CLASS_MAP.get(DEFAULT_CATEGORY_COLOR)!;
}

export function categoryDotClassName(key: string | null | undefined): string {
  return (key && DOT_CLASS_MAP.get(key)) || DOT_CLASS_MAP.get(DEFAULT_CATEGORY_COLOR)!;
}

/**
 * Hex styles for the category tag drawn at the front of a task title on the
 * dark UI (time grid blocks, list rows, the now panel). Keyed like
 * CATEGORY_COLORS; `base` is the hue, `text` a light tint of it.
 */
const CATEGORY_TAG_HEX: Record<CategoryColorKey, { base: string; text: string }> = {
  red: { base: '#ef6b63', text: '#ffd3cf' },
  orange: { base: '#f0904a', text: '#ffdcc2' },
  amber: { base: '#e8b931', text: '#fbe9b0' },
  green: { base: '#5fbf7a', text: '#c9f1d4' },
  teal: { base: '#3fbfb0', text: '#c2f0ea' },
  blue: { base: '#5b9cf0', text: '#d0e2ff' },
  indigo: { base: '#7c83f0', text: '#d9dbff' },
  purple: { base: '#b07cf0', text: '#e8d7ff' },
  pink: { base: '#ec74b0', text: '#ffd4ea' },
  gray: { base: '#9a9a9a', text: '#e2e2e2' },
};

export function categoryTagHex(key: string | null | undefined): { base: string; text: string } {
  return (
    (key && CATEGORY_TAG_HEX[key as CategoryColorKey]) || CATEGORY_TAG_HEX[DEFAULT_CATEGORY_COLOR]
  );
}

/** 案件 choices for a pill select: 「案件なし」, then each 案件 in its color (an unknown current one too). */
export function categoryPillGroups(
  categories: { name: string; color: string | null }[],
  current: string | null,
): PillGroup[] {
  const options: PillOption[] = [{ value: '', label: '案件なし' }];
  if (current && !categories.some((c) => c.name === current)) {
    options.push({
      value: current,
      label: current,
      colors: pillFromColor(categoryTagHex(null).base),
    });
  }
  for (const c of categories) {
    options.push({
      value: c.name,
      label: c.name,
      colors: pillFromColor(categoryTagHex(c.color).base),
    });
  }
  return [{ options }];
}
