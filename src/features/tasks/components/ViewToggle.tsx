import { cn } from '@/lib/utils';

export type DayViewMode = 'timeline' | 'list';

interface ViewToggleProps {
  value: DayViewMode;
  onChange: (value: DayViewMode) => void;
  className?: string;
}

const OPTIONS: { value: DayViewMode; label: string }[] = [
  { value: 'timeline', label: 'タイムライン' },
  { value: 'list', label: 'リスト' },
];

/** Two-way segmented control: 27px visual height, 44px tap area via padding. */
export function ViewToggle({ value, onChange, className }: ViewToggleProps) {
  return (
    <div
      role="tablist"
      aria-label="表示の切り替え"
      className={cn(
        'flex h-[27px] flex-shrink-0 rounded-md border border-border bg-[#262626] p-[2px]',
        className,
      )}
    >
      {OPTIONS.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            'relative flex-1 whitespace-nowrap rounded-[4px] px-2.5 text-[12px] font-medium transition-colors',
            "before:absolute before:inset-x-0 before:-inset-y-2 before:content-['']",
            value === o.value
              ? 'bg-[#3a3a3a] text-[#e6e6e6]'
              : 'text-[#7f7f7f] hover:text-[#d4d4d4]',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
