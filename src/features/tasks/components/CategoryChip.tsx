import { cn } from '@/lib/utils';
import { categoryTagHex } from '@/features/tasks/categoryColors';
import { useCategoryColorMap } from '@/features/tasks/hooks/useCategoryColorMap';

interface CategoryChipProps {
  name: string;
  /** sm: inside time-grid blocks (13px tall). md: list rows and panels (16px). */
  size?: 'sm' | 'md';
  className?: string;
}

/**
 * The 案件 tag placed at the front of a task title — the calendar convention
 * of leading a title with its tag, drawn as a small tinted chip (dot, hairline
 * border, soft gradient) in the color set for that 案件 in 設定.
 */
export function CategoryChip({ name, size = 'sm', className }: CategoryChipProps) {
  const colorMap = useCategoryColorMap();
  const { base, text } = categoryTagHex(colorMap.get(name));
  return (
    <span
      className={cn(
        'inline-flex max-w-[45%] flex-shrink-0 items-center rounded-[3px] border align-middle font-semibold leading-none',
        size === 'sm'
          ? 'h-[13px] gap-[3px] px-[4px] text-[8.5px]'
          : 'h-4 gap-1 px-[5px] text-[10px]',
        className,
      )}
      style={{
        color: text,
        borderColor: `${base}8c`,
        background: `linear-gradient(180deg, ${base}40, ${base}26)`,
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.08)',
      }}
    >
      <span
        aria-hidden
        className={cn(
          'flex-shrink-0 rounded-full',
          size === 'sm' ? 'h-[4px] w-[4px]' : 'h-[5px] w-[5px]',
        )}
        style={{ background: base, boxShadow: `0 0 4px ${base}` }}
      />
      <span className="truncate">{name}</span>
    </span>
  );
}
