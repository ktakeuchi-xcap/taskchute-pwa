import { cn } from '@/lib/utils';
import { formatJst } from '@/lib/time/jst';
import { TaskSource, type Task } from '@/features/tasks/types';
import { useEndTask, useStartTask } from '@/features/tasks/hooks/useTaskMutations';
import { EVENT_TONES } from '@/features/tasks/eventTone';
import { useElapsedSeconds, formatElapsed } from '@/features/tasks/elapsed';
import { CategoryChip } from './CategoryChip';
import { ProgressStrip } from './ProgressStrip';

function TitleChip({ task }: { task: Task }) {
  return task.category ? <CategoryChip name={task.category} size="md" className="mr-1.5" /> : null;
}

interface NowPanelProps {
  /** In-progress manual tasks (several can run in parallel). */
  currentTasks: Task[];
  currentMeeting: Task | null;
  /** First not-started, timed item of today (task or meeting). */
  next: Task | null;
  /** First not-started, timed manual task — what 終了して次へ starts. */
  nextManual: Task | null;
  allDone: boolean;
  className?: string;
}

const PANEL =
  'pointer-events-auto rounded-lg border border-[#303030] bg-[#252525] py-2.5 pl-3 pr-2.5 shadow-[0_8px_24px_rgba(0,0,0,0.55)]';

function Label({ color, children }: { color: string; children: React.ReactNode }) {
  return (
    <span className="flex min-w-0 items-center gap-[5px] text-[11px] text-[#a3a3a3]">
      <span
        aria-hidden
        className="h-[11px] w-[3.5px] flex-shrink-0 rounded-[1px]"
        style={{ background: color }}
      />
      <span className="truncate">{children}</span>
    </span>
  );
}

function RunningTask({ task, nextManual }: { task: Task; nextManual: Task | null }) {
  const endMutation = useEndTask();
  const startMutation = useStartTask();
  const startedAt = task.actualStartTime ?? task.scheduledStartTime;
  const elapsedSec = useElapsedSeconds(startedAt);
  const estimateSec = task.estimateMinutes * 60;
  const tone = EVENT_TONES.inProgress;
  const busy = endMutation.isPending || startMutation.isPending;
  const next = nextManual && nextManual.taskId !== task.taskId ? nextManual : null;

  const endAndNext = async () => {
    try {
      await endMutation.mutateAsync(task.taskId);
    } catch {
      return; // the mutation's own error handling has already rolled back
    }
    if (next) startMutation.mutate(next.taskId);
  };

  return (
    <section className={PANEL} aria-label="進行中のタスク">
      <div className="flex items-center justify-between gap-2">
        <Label color={tone.bar}>進行中</Label>
        <span className="flex-shrink-0 text-[10px] tabular-nums text-[#7f7f7f]">
          {formatJst(startedAt, 'HH:mm')}開始・見積{task.estimateMinutes}分
        </span>
      </div>
      <div className="mt-1 flex items-end justify-between gap-2">
        <h2 className="mb-[3px] flex min-w-0 items-center text-[14px] font-semibold text-[#ececec]">
          <TitleChip task={task} />
          <span className="truncate">{task.taskName}</span>
        </h2>
        <span
          className="text-[26px] font-medium leading-none tabular-nums text-[#ececec]"
          aria-label="経過時間"
        >
          {formatElapsed(elapsedSec)}
        </span>
      </div>
      <div className="mt-1.5">
        <ProgressStrip
          ratio={estimateSec > 0 ? elapsedSec / estimateSec : 0}
          color={tone.bar}
          seed={`${task.taskId}@${startedAt.toISOString()}`}
        />
      </div>
      <div className="mt-2.5 flex gap-1.5">
        {next ? (
          <>
            <button
              type="button"
              onClick={endAndNext}
              disabled={busy}
              className="flex h-11 min-w-0 flex-1 flex-col items-center justify-center rounded-md bg-[#e6e6e6] text-[#191919] disabled:opacity-60"
            >
              <span className="text-[12px] font-semibold">終了して次へ</span>
              <span className="max-w-full truncate px-2 text-[10px] text-[#555555]">
                次：{next.taskName}
              </span>
            </button>
            <button
              type="button"
              onClick={() => endMutation.mutate(task.taskId)}
              disabled={busy}
              className="h-11 w-20 flex-shrink-0 rounded-md border border-[#303030] bg-[#262626] text-[12px] text-[#d4d4d4] disabled:opacity-60"
            >
              終了のみ
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => endMutation.mutate(task.taskId)}
            disabled={busy}
            className="h-11 flex-1 rounded-md bg-[#e6e6e6] text-[12px] font-semibold text-[#191919] disabled:opacity-60"
          >
            終了する
          </button>
        )}
      </div>
    </section>
  );
}

function RunningMeeting({ task }: { task: Task }) {
  const elapsedSec = useElapsedSeconds(task.actualStartTime ?? task.scheduledStartTime);
  return (
    <section className={PANEL} aria-label="進行中の会議">
      <div className="flex items-center justify-between gap-2">
        <Label color={EVENT_TONES.meeting.bar}>会議中</Label>
        <span className="flex-shrink-0 text-[10px] tabular-nums text-[#7f7f7f]">
          {formatJst(task.scheduledStartTime, 'HH:mm')}–{formatJst(task.scheduledEndTime, 'HH:mm')}
        </span>
      </div>
      <div className="mt-1 flex items-end justify-between gap-2">
        <h2 className="mb-[3px] flex min-w-0 items-center text-[14px] font-semibold text-[#ececec]">
          <TitleChip task={task} />
          <span className="truncate">{task.taskName}</span>
        </h2>
        <span className="text-[20px] font-medium leading-none tabular-nums text-[#ececec]">
          {formatElapsed(elapsedSec)}
        </span>
      </div>
    </section>
  );
}

function UpNext({ task }: { task: Task }) {
  const startMutation = useStartTask();
  const isMeeting = task.source === TaskSource.Meeting;
  const tone = isMeeting ? EVENT_TONES.meeting : EVENT_TONES.notStarted;
  return (
    <section className={PANEL} aria-label="次の予定">
      <div className="flex items-center justify-between gap-2">
        <Label color={tone.bar}>{isMeeting ? '次の会議' : '次のタスク'}</Label>
        <span className="flex-shrink-0 text-[10px] tabular-nums text-[#7f7f7f]">
          {formatJst(task.scheduledStartTime, 'HH:mm')}〜・{isMeeting ? '' : '見積'}
          {task.estimateMinutes}分
        </span>
      </div>
      <h2 className="mt-1 flex min-w-0 items-center text-[14px] font-semibold text-[#ececec]">
        <TitleChip task={task} />
        <span className="truncate">{task.taskName}</span>
      </h2>
      {isMeeting ? (
        <p className="mt-1 text-[10px] text-[#7f7f7f]">
          会議はカレンダーの予定どおりに自動で開始します
        </p>
      ) : (
        <button
          type="button"
          onClick={() => startMutation.mutate(task.taskId)}
          disabled={startMutation.isPending}
          className="mt-2.5 h-11 w-full rounded-md bg-[#e6e6e6] text-[12px] font-semibold text-[#191919] disabled:opacity-60"
        >
          開始する
        </button>
      )}
    </section>
  );
}

/**
 * "What's happening now" on the 今日 tab: the running task(s) with their
 * timers, a running meeting (read-only — meetings follow the calendar), or
 * else what's up next. Floats over the top of the day view.
 */
export function NowPanel({
  currentTasks,
  currentMeeting,
  next,
  nextManual,
  allDone,
  className,
}: NowPanelProps) {
  const hasRunning = currentTasks.length > 0 || !!currentMeeting;
  if (!hasRunning && !next && !allDone) return null;
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      {currentMeeting ? <RunningMeeting task={currentMeeting} /> : null}
      {currentTasks.map((t) => (
        <RunningTask key={t.taskId} task={t} nextManual={nextManual} />
      ))}
      {!hasRunning && next ? <UpNext task={next} /> : null}
      {!hasRunning && !next && allDone ? (
        <section className={PANEL}>
          <Label color={EVENT_TONES.done.bar}>本日のタスクはすべて完了しました</Label>
        </section>
      ) : null}
    </div>
  );
}
