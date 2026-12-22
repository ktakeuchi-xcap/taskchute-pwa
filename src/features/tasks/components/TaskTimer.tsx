import { formatElapsed, useElapsedSeconds } from '@/features/tasks/elapsed';

interface TaskTimerProps {
  startedAt: Date;
  estimateMinutes: number;
  /** Bar color while within the estimate (turns red once over). */
  barColor: string;
  /** Font size of the elapsed time, px. */
  size?: number;
}

/** Elapsed time plus a 2px progress bar against the estimate. */
export function TaskTimer({ startedAt, estimateMinutes, barColor, size = 26 }: TaskTimerProps) {
  const elapsedSec = useElapsedSeconds(startedAt);
  const estimateSec = estimateMinutes * 60;
  const ratio = estimateSec > 0 ? elapsedSec / estimateSec : 0;
  const over = estimateSec > 0 && elapsedSec > estimateSec;
  return (
    <div>
      <div
        className="text-right font-medium leading-none tabular-nums text-[#ececec]"
        style={{ fontSize: `${size}px` }}
        aria-label="経過時間"
      >
        {formatElapsed(elapsedSec)}
      </div>
      <div className="mt-1.5 h-0.5 overflow-hidden rounded-[1px] bg-[#333333]">
        <div
          className="h-full transition-[width] duration-500"
          style={{
            width: `${Math.min(100, ratio * 100)}%`,
            background: over ? '#df6057' : barColor,
          }}
        />
      </div>
    </div>
  );
}
