import { CalendarClock, List } from 'lucide-react';
import { cn } from '@/lib/utils';

export type DayViewMode = 'timeline' | 'list';

interface ViewToggleProps {
  value: DayViewMode;
  onChange: (value: DayViewMode) => void;
  className?: string;
  /** Narrow screens show icons instead of the labels (to leave room beside it). */
  iconsOnNarrow?: boolean;
}

const OPTIONS: { value: DayViewMode; label: string; Icon: typeof List }[] = [
  { value: 'timeline', label: 'タイムライン', Icon: CalendarClock },
  { value: 'list', label: 'リスト', Icon: List },
];

/** Two-way segmented control: 27px visual height, 44px tap area via padding. */
export function ViewToggle({ value, onChange, className, iconsOnNarrow }: ViewToggleProps) {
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
          aria-label={iconsOnNarrow ? o.label : undefined}
          title={iconsOnNarrow ? o.label : undefined}
          className={cn(
            'relative flex-1 whitespace-nowrap rounded-[4px] px-2.5 text-[12px] font-medium transition-colors',
            "before:absolute before:inset-x-0 before:-inset-y-2 before:content-['']",
            value === o.value
              ? 'bg-[#3a3a3a] text-[#e6e6e6]'
              : 'text-[#7f7f7f] hover:text-[#d4d4d4]',
          )}
        >
          {iconsOnNarrow ? (
            <>
              <o.Icon aria-hidden className="mx-auto h-3.5 w-3.5 md:hidden" />
              <span className="hidden md:inline">{o.label}</span>
            </>
          ) : (
            o.label
          )}
        </button>
      ))}
    </div>
  );
}
