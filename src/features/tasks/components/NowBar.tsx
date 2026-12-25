import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatJst } from '@/lib/time/jst';
import { TaskSource, type Task } from '@/features/tasks/types';
import { useEndTask } from '@/features/tasks/hooks/useTaskMutations';
import { EVENT_TONES } from '@/features/tasks/eventTone';
import { formatElapsed, useElapsedSeconds } from '@/features/tasks/elapsed';
import { NowPanel } from './NowPanel';

interface NowBarProps {
  /** In-progress manual tasks (several can run in parallel). */
  currentTasks: Task[];
  currentMeeting: Task | null;
  /** First not-started, timed item of today (task or meeting). */
  next: Task | null;
  /** First not-started, timed manual task — what 終了して次へ starts. */
  nextManual: Task | null;
  allDone: boolean;
}

function Elapsed({ startedAt }: { startedAt: Date }) {
  const sec = useElapsedSeconds(startedAt);
  return (
    <span className="flex-shrink-0 tabular-nums text-[#ececec]" aria-label="経過時間">
      {formatElapsed(sec)}
    </span>
  );
}

/**
 * "What's happening now" as one line in the header's free space, so it
 * never covers the calendar or takes height from it. Pressing it opens the
 * full cards (終了して次へ / 開始する …) below it.
 */
export function NowBar({ currentTasks, currentMeeting, next, nextManual, allDone }: NowBarProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const endMutation = useEndTask();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const running = [...(currentMeeting ? [currentMeeting] : []), ...currentTasks];
  const primary = currentTasks[0] ?? currentMeeting;

  if (!primary && !next) {
    return allDone ? (
      <span className="flex min-w-0 items-center gap-[5px] text-[11px] text-[#7f7f7f]">
        <span
          aria-hidden
          className="h-[11px] w-[3.5px] flex-shrink-0 rounded-[1px]"
          style={{ background: EVENT_TONES.done.bar }}
        />
        <span className="truncate">本日のタスクはすべて完了</span>
      </span>
    ) : null;
  }

  const isMeeting = primary?.source === TaskSource.Meeting;
  const tone = primary
    ? isMeeting
      ? EVENT_TONES.meeting
      : EVENT_TONES.inProgress
    : next?.source === TaskSource.Meeting
      ? EVENT_TONES.meeting
      : EVENT_TONES.notStarted;
  const label = primary ? (isMeeting ? '会議中' : '進行中') : '次';

  return (
    <div ref={ref} className="relative flex min-w-0 items-center gap-1.5">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={primary ? `${label}：${primary.taskName}` : `次の予定：${next!.taskName}`}
        className="flex h-[27px] min-w-0 items-center gap-1.5 rounded-md border border-[#303030] bg-[#262626] pl-2 pr-1.5 text-[12px] text-[#d4d4d4] hover:bg-[#2c2c2c]"
      >
        <span
          aria-hidden
          className="h-[11px] w-[3.5px] flex-shrink-0 rounded-[1px]"
          style={{ background: tone.bar }}
        />
        <span className="hidden flex-shrink-0 text-[11px] text-[#a3a3a3] md:inline">{label}</span>
        <span className="min-w-0 truncate font-medium text-[#ececec]">
          {(primary ?? next)!.taskName}
        </span>
        {primary ? (
          <Elapsed startedAt={primary.actualStartTime ?? primary.scheduledStartTime} />
        ) : (
          <span className="flex-shrink-0 tabular-nums text-[11px] text-[#a3a3a3]">
            {formatJst(next!.scheduledStartTime, 'HH:mm')}〜
          </span>
        )}
        {running.length > 1 ? (
          <span className="flex-shrink-0 rounded bg-[#3a3a3a] px-1 text-[10px] tabular-nums text-[#d4d4d4]">
            +{running.length - 1}
          </span>
        ) : null}
        <ChevronDown
          className={cn(
            'hidden h-3 w-3 flex-shrink-0 text-[#7f7f7f] transition-transform md:block',
            open && 'rotate-180',
          )}
        />
      </button>
      {primary && !isMeeting ? (
        <button
          type="button"
          onClick={() => endMutation.mutate(primary.taskId)}
          disabled={endMutation.isPending}
          className="hidden h-[27px] flex-shrink-0 rounded-md bg-[#e6e6e6] px-2.5 text-[11.5px] font-semibold text-[#191919] hover:bg-white disabled:opacity-60 md:block"
        >
          終了
        </button>
      ) : null}
      {open ? (
        <div
          role="dialog"
          aria-label="いまのタスク"
          className="absolute left-0 top-[34px] z-30 w-[min(400px,calc(100vw-24px))]"
        >
          <NowPanel
            currentTasks={currentTasks}
            currentMeeting={currentMeeting}
            next={next}
            nextManual={nextManual}
            allDone={allDone}
          />
        </div>
      ) : null}
    </div>
  );
}
