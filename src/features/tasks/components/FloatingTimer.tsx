import { useState } from 'react';
import { ExternalLink, Minus, Timer } from 'lucide-react';
import { useUIStore } from '@/store/uiStore';
import { useIsWide } from '@/hooks/useIsWide';
import { useTasks } from '@/features/tasks/hooks/useTasks';
import { useEndTask } from '@/features/tasks/hooks/useTaskMutations';
import { TaskSource, TaskStatus, type Task } from '@/features/tasks/types';
import { EVENT_TONES } from '@/features/tasks/eventTone';
import { TaskTimer } from './TaskTimer';
import { NAV_HEIGHT_PX } from '@/components/navHeight';

/**
 * Persistent floating widget (Meet-style "picture in picture") shown while a
 * task is running and the user has navigated away from the 今日 tab, which
 * already shows the full-size timer. Stacks one card per in-progress item —
 * multiple manual tasks can run at once (parallel execution), and a meeting
 * can also be running alongside them.
 */
export function FloatingTimer() {
  const currentTab = useUIStore((s) => s.currentTab);
  const setTab = useUIStore((s) => s.setTab);
  const tasksQuery = useTasks();
  const endMutation = useEndTask();
  const [minimized, setMinimized] = useState(false);
  const wide = useIsWide();

  const currentItems = (tasksQuery.data ?? []).filter((t) => t.status === TaskStatus.InProgress);

  if (currentItems.length === 0 || currentTab === 'today') return null;

  if (minimized) {
    return (
      <button
        type="button"
        onClick={() => setMinimized(false)}
        aria-label="タイマーを開く"
        className="fixed z-30 flex h-12 w-12 items-center justify-center rounded-[10px] border border-[#303030] bg-[#252525] shadow-[0_6px_18px_rgba(0,0,0,0.5)]"
        style={{
          bottom: `calc(env(safe-area-inset-bottom) + ${NAV_HEIGHT_PX + 72}px)`,
          right: wide
            ? 'calc(16px + var(--panel-right, 0px))'
            : 'max(12px, calc((100vw - 480px) / 2 + 12px))',
        }}
      >
        <Timer className="h-[18px] w-[18px] text-[#e8b931]" />
        {currentItems.length > 1 ? (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded bg-[#df6057] px-0.5 text-[10px] font-semibold text-white">
            {currentItems.length}
          </span>
        ) : null}
      </button>
    );
  }

  return (
    <div
      className="fixed z-30 flex w-60 flex-col gap-1.5"
      style={{
        bottom: `calc(env(safe-area-inset-bottom) + ${NAV_HEIGHT_PX + 72}px)`,
        right: wide
          ? 'calc(16px + var(--panel-right, 0px))'
          : 'max(12px, calc((100vw - 480px) / 2 + 12px))',
      }}
    >
      {currentItems.map((item, i) => (
        <FloatingTimerCard
          key={item.taskId}
          task={item}
          showControls={i === 0}
          onMinimize={() => setMinimized(true)}
          onGoToToday={() => setTab('today')}
          onEnd={() => endMutation.mutate(item.taskId)}
          isEnding={endMutation.isPending}
        />
      ))}
    </div>
  );
}

interface FloatingTimerCardProps {
  task: Task;
  /** Minimize/go-to-today are stack-wide actions — shown once, on the top card. */
  showControls: boolean;
  onMinimize: () => void;
  onGoToToday: () => void;
  onEnd: () => void;
  isEnding: boolean;
}

function FloatingTimerCard({
  task,
  showControls,
  onMinimize,
  onGoToToday,
  onEnd,
  isEnding,
}: FloatingTimerCardProps) {
  const isMeeting = task.source === TaskSource.Meeting;
  const startedAt = task.actualStartTime ?? task.scheduledStartTime;
  const tone = isMeeting ? EVENT_TONES.meeting : EVENT_TONES.inProgress;

  return (
    <div className="rounded-lg border border-[#303030] bg-[#252525] py-2 pl-3 pr-2 shadow-[0_8px_24px_rgba(0,0,0,0.55)]">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-[5px] text-[11px] text-[#a3a3a3]">
          <span
            aria-hidden
            className="h-[11px] w-[3.5px] rounded-[1px]"
            style={{ background: tone.bar }}
          />
          {isMeeting ? '会議中' : '進行中'}
        </span>
        {showControls ? (
          <div className="-my-2 -mr-1 flex items-center">
            <button
              type="button"
              aria-label="最小化"
              onClick={onMinimize}
              className="flex h-11 w-9 items-center justify-center text-[#7f7f7f]"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label="今日の画面へ"
              onClick={onGoToToday}
              className="flex h-11 w-9 items-center justify-center text-[#7f7f7f]"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : null}
      </div>
      <div className="mt-1 flex items-end justify-between gap-2">
        <p className="min-w-0 truncate text-[12px] font-semibold text-[#ececec]">{task.taskName}</p>
      </div>
      <div className="mt-1">
        <TaskTimer
          startedAt={startedAt}
          estimateMinutes={task.estimateMinutes}
          barColor={tone.bar}
          seed={`${task.taskId}@${startedAt.toISOString()}`}
          size={20}
        />
      </div>
      {isMeeting ? null : (
        <button
          type="button"
          onClick={onEnd}
          disabled={isEnding}
          className="mt-2 h-11 w-full rounded-md border border-[#303030] bg-[#262626] text-[12px] text-[#d4d4d4] disabled:opacity-60"
        >
          終了する
        </button>
      )}
    </div>
  );
}
