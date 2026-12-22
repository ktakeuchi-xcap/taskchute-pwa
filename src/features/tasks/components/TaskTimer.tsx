import { formatElapsed, useElapsedSeconds } from '@/features/tasks/elapsed';
import { ProgressStrip } from './ProgressStrip';

interface TaskTimerProps {
  startedAt: Date;
  estimateMinutes: number;
  /** Bar color while within the estimate (turns red once over). */
  barColor: string;
  /** Same task session → same progress-bar look as the 今日 panel. */
  seed: string;
  /** Font size of the elapsed time, px. */
  size?: number;
}

/** Elapsed time plus a 2px progress bar against the estimate. */
export function TaskTimer({
  startedAt,
  estimateMinutes,
  barColor,
  seed,
  size = 26,
}: TaskTimerProps) {
  const elapsedSec = useElapsedSeconds(startedAt);
  const estimateSec = estimateMinutes * 60;
  const ratio = estimateSec > 0 ? elapsedSec / estimateSec : 0;
  return (
    <div>
      <div
        className="text-right font-medium leading-none tabular-nums text-[#ececec]"
        style={{ fontSize: `${size}px` }}
        aria-label="経過時間"
      >
        {formatElapsed(elapsedSec)}
      </div>
      <div className="mt-1.5">
        <ProgressStrip ratio={ratio} color={barColor} seed={seed} />
      </div>
    </div>
  );
}
