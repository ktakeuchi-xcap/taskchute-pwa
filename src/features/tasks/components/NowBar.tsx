import { formatJst } from '@/lib/time/jst';
import { TaskSource, type Task } from '@/features/tasks/types';
import { useEndTask, useStartTask } from '@/features/tasks/hooks/useTaskMutations';
import { EVENT_TONES } from '@/features/tasks/eventTone';
import { useElapsedSeconds } from '@/features/tasks/elapsed';

/**
 * Minutes:seconds, minutes not rolled into hours — elapsed and its estimate
 * read in the same unit (13:38 / 60:00, 95:12 / 120:00).
 */
function formatMinSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

interface NowBarProps {
  /** In-progress manual tasks (several can run in parallel). */
  currentTasks: Task[];
  currentMeeting: Task | null;
  /** First not-started, timed item of today (task or meeting). */
  next: Task | null;
  /** First not-started, timed manual task — what 次へ starts. */
  nextManual: Task | null;
  allDone: boolean;
}

const CHIP =
  'relative flex h-[27px] flex-shrink-0 items-center gap-1 overflow-hidden md:gap-1.5 rounded-md border border-[#303030] bg-[#262626] pl-2 pr-[3px] text-[12px] text-[#d4d4d4]';
/** Every action button is the same width, so 終了 and 終了し次へ line up as a pair. */
const BTN_SIZE =
  'h-[21px] w-[58px] flex-shrink-0 whitespace-nowrap rounded-[4px] text-center text-[10.5px] md:w-[66px] md:text-[11px]';
const PRIMARY_BTN = `${BTN_SIZE} bg-[#e6e6e6] font-semibold text-[#191919] hover:bg-white disabled:opacity-60`;
const SECONDARY_BTN = `${BTN_SIZE} border border-[#3d3d3d] text-[#d4d4d4] hover:bg-[#333333] disabled:opacity-60`;

function Mark({ color }: { color: string }) {
  return (
    <span
      aria-hidden
      className="h-[11px] w-[3.5px] flex-shrink-0 rounded-[1px]"
      style={{ background: color }}
    />
  );
}

function Title({ children }: { children: string }) {
  return (
    <span className="min-w-[2.5em] truncate font-medium text-[#ececec]" title={children}>
      {children}
    </span>
  );
}

/** Elapsed against the estimate, as a thin line along the chip's bottom edge (red once over). */
function Progress({ ratio, color }: { ratio: number; color: string }) {
  return (
    <span aria-hidden className="absolute inset-x-0 bottom-0 h-[2px] bg-[#333333]">
      <span
        className="block h-full"
        style={{
          width: `${Math.min(1, Math.max(0, ratio)) * 100}%`,
          background: ratio > 1 ? '#df6057' : color,
        }}
      />
    </span>
  );
}

/** With more than one chip, each leaves room for the next to peek in (so it's clear the row scrolls). */
function chipWidth(several: boolean): string {
  return several ? 'max-w-[calc(100%-36px)]' : 'max-w-full';
}

function RunningTask({
  task,
  nextManual,
  several,
}: {
  task: Task;
  nextManual: Task | null;
  several: boolean;
}) {
  const endMutation = useEndTask();
  const startMutation = useStartTask();
  const startedAt = task.actualStartTime ?? task.scheduledStartTime;
  const sec = useElapsedSeconds(startedAt);
  const ratio = task.estimateMinutes > 0 ? sec / (task.estimateMinutes * 60) : 0;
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
    <section className={`${CHIP} ${chipWidth(several)}`} aria-label={`進行中：${task.taskName}`}>
      <Mark color={EVENT_TONES.inProgress.bar} />
      <span className="hidden flex-shrink-0 text-[11px] text-[#a3a3a3] md:inline">進行中</span>
      <Title>{task.taskName}</Title>
      <span
        className="flex-shrink-0 text-[11px] tabular-nums text-[#ececec] md:text-[12px]"
        aria-label={`経過 ${formatMinSec(sec)}／見積 ${task.estimateMinutes}分`}
        title={`${formatJst(startedAt, 'HH:mm')}開始・見積${task.estimateMinutes}分`}
      >
        {formatMinSec(sec)}
        <span className={ratio > 1 ? 'text-[#df6057]' : 'text-[#7f7f7f]'}>
          <span className="mx-[2px] md:mx-1">/</span>
          {formatMinSec(task.estimateMinutes * 60)}
        </span>
      </span>
      <span className="flex flex-shrink-0 items-center gap-[3px]">
        <button
          type="button"
          onClick={() => endMutation.mutate(task.taskId)}
          disabled={busy}
          className={next ? SECONDARY_BTN : PRIMARY_BTN}
        >
          終了
        </button>
        {next ? (
          <button
            type="button"
            onClick={endAndNext}
            disabled={busy}
            title={`終了して次を開始：${next.taskName}`}
            aria-label={`終了して次を開始：${next.taskName}`}
            className={PRIMARY_BTN}
          >
            終了し次へ
          </button>
        ) : null}
      </span>
      <Progress ratio={ratio} color={EVENT_TONES.inProgress.bar} />
    </section>
  );
}

function RunningMeeting({ task, several }: { task: Task; several: boolean }) {
  const sec = useElapsedSeconds(task.actualStartTime ?? task.scheduledStartTime);
  const total = (task.scheduledEndTime.getTime() - task.scheduledStartTime.getTime()) / 1000;
  return (
    <section
      className={`${CHIP} ${chipWidth(several)} pr-2`}
      aria-label={`会議中：${task.taskName}`}
    >
      <Mark color={EVENT_TONES.meeting.bar} />
      <span className="hidden flex-shrink-0 text-[11px] text-[#a3a3a3] md:inline">会議中</span>
      <Title>{task.taskName}</Title>
      <span
        className="flex-shrink-0 text-[11px] tabular-nums text-[#ececec] md:text-[12px]"
        aria-label={`経過 ${formatMinSec(sec)}／予定 ${Math.round(total / 60)}分`}
        title={`${formatJst(task.scheduledStartTime, 'HH:mm')}–${formatJst(task.scheduledEndTime, 'HH:mm')}`}
      >
        {formatMinSec(sec)}
        <span className="text-[#7f7f7f]">
          <span className="mx-[2px] md:mx-1">/</span>
          {formatMinSec(Math.round(total / 60) * 60)}
        </span>
      </span>
      <Progress ratio={total > 0 ? sec / total : 0} color={EVENT_TONES.meeting.bar} />
    </section>
  );
}

function UpNext({ task }: { task: Task }) {
  const startMutation = useStartTask();
  const isMeeting = task.source === TaskSource.Meeting;
  return (
    <section
      className={`${CHIP} max-w-full ${isMeeting ? 'pr-2' : ''}`}
      aria-label={`${isMeeting ? '次の会議' : '次のタスク'}：${task.taskName}`}
    >
      <Mark color={isMeeting ? EVENT_TONES.meeting.bar : EVENT_TONES.notStarted.bar} />
      <span className="flex-shrink-0 text-[11px] text-[#a3a3a3]">次</span>
      <Title>{task.taskName}</Title>
      <span className="flex-shrink-0 tabular-nums text-[11px] text-[#a3a3a3]">
        {formatJst(task.scheduledStartTime, 'HH:mm')}〜
      </span>
      {isMeeting ? null : (
        <button
          type="button"
          onClick={() => startMutation.mutate(task.taskId)}
          disabled={startMutation.isPending}
          className={PRIMARY_BTN}
        >
          開始
        </button>
      )}
    </section>
  );
}

/**
 * "What's happening now" on the 今日 tab, in the free space beside the
 * timeline/list switch: one line, never over the calendar, no extra height.
 * Every action (終了 / 次へ / 開始) is on the line itself — one press.
 * Several running items sit side by side (scrolling sideways if they don't fit).
 */
export function NowBar({ currentTasks, currentMeeting, next, nextManual, allDone }: NowBarProps) {
  const hasRunning = currentTasks.length > 0 || !!currentMeeting;
  const several = currentTasks.length + (currentMeeting ? 1 : 0) > 1;
  if (!hasRunning && !next && !allDone) return null;
  return (
    <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {currentTasks.map((t) => (
        <RunningTask key={t.taskId} task={t} nextManual={nextManual} several={several} />
      ))}
      {currentMeeting ? <RunningMeeting task={currentMeeting} several={several} /> : null}
      {!hasRunning && next ? <UpNext task={next} /> : null}
      {!hasRunning && !next && allDone ? (
        <span className="flex min-w-0 items-center gap-[5px] text-[11px] text-[#7f7f7f]">
          <Mark color={EVENT_TONES.done.bar} />
          <span className="truncate">本日のタスクはすべて完了</span>
        </span>
      ) : null}
    </div>
  );
}
