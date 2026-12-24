import { useId } from 'react';
import { cn } from '@/lib/utils';

/**
 * The small status mark drawn before a Notion Tasklist item's title on the
 * timeline: 未着手 a dashed ring, 実行中 a clock, 完了 a solid disc with
 * the check cut out. Drawn in currentColor (the block's title color).
 */
export function NotionStatusIcon({
  status,
  className,
}: {
  status: string | null;
  className?: string;
}) {
  const maskId = useId();
  const cls = cn('h-[11px] w-[11px] flex-shrink-0', className);
  if (status === '完了') {
    return (
      <svg viewBox="0 0 16 16" aria-label="完了" role="img" className={cls}>
        <mask id={maskId}>
          <rect width="16" height="16" fill="white" />
          <path
            d="M4.9 8.3l2.1 2.1 4.1-4.4"
            fill="none"
            stroke="black"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </mask>
        <circle cx="8" cy="8" r="7.2" fill="currentColor" mask={`url(#${maskId})`} />
      </svg>
    );
  }
  if (status === '実行中') {
    return (
      <svg viewBox="0 0 16 16" aria-label="実行中" role="img" className={cls}>
        <circle cx="8" cy="8" r="6.4" fill="none" stroke="currentColor" strokeWidth="1.6" />
        <path
          d="M8 4.4V8H4.9"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (status === '未着手' || status === null) {
    return (
      <svg viewBox="0 0 16 16" aria-label="未着手" role="img" className={cls}>
        <circle
          cx="8"
          cy="8"
          r="6.4"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeDasharray="2.3 1.72"
        />
      </svg>
    );
  }
  return null;
}
