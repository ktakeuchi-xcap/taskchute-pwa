import { useEffect, useMemo, useRef, useState } from 'react';
import { addDays } from 'date-fns';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { CollapsibleSection } from '@/components/ui/collapsible-section';
import { HeaderActions, HeaderAside, HeaderTitle } from '@/components/HeaderSlot';
import { useFillViewportHeight } from '@/hooks/useFillViewportHeight';
import { useTasks } from '@/features/tasks/hooks/useTasks';
import { useWithoutPendingDeletes } from '@/features/tasks/hooks/useDeleteWithUndo';
import { useWaitingTasks } from '@/features/waiting/hooks/useWaitingTasks';
import { WaitingTaskListItems } from '@/features/waiting/components/WaitingTaskListItems';
import { DayTimeline } from '@/features/tasks/components/DayTimeline';
import { NowPanel } from '@/features/tasks/components/NowPanel';
import { TaskActionSheet } from '@/features/tasks/components/TaskActionSheet';
import { TaskList } from '@/features/tasks/components/TaskList';
import { ViewToggle } from '@/features/tasks/components/ViewToggle';
import { estimateDayEnd } from '@/features/tasks/workload';
import { isAllDayMeeting } from '@/features/tasks/meetingStatus';
import { TaskSource, TaskStatus, type Task } from '@/features/tasks/types';
import { formatJst } from '@/lib/time/jst';
import { useUIStore } from '@/store/uiStore';

function partition(tasks: Task[], dayKey: string) {
  const todays = tasks.filter((t) => formatJst(t.scheduledStartTime, 'yyyy-MM-dd') === dayKey);
  const activeTasks = todays.filter((t) => t.status !== TaskStatus.Done);
  const doneTasks = todays.filter((t) => t.status === TaskStatus.Done);
  // Meetings run on the calendar's own clock (see meetingStatus.ts), so they
  // never join the manual "in progress" set. Several manual tasks can run at
  // once (parallel execution), so this is every in-progress one.
  const currentTasks = tasks.filter(
    (t) => t.source !== TaskSource.Meeting && t.status === TaskStatus.InProgress,
  );
  const currentMeeting =
    tasks.find((t) => t.source === TaskSource.Meeting && t.status === TaskStatus.InProgress) ??
    null;
  // "All done" only once the day had tasks and every one is finished — an
  // empty day is a different state.
  const allDone = todays.length > 0 && activeTasks.length === 0;
  // All-day meetings have no start moment, so they're never "next".
  const upcoming = todays.filter((t) => t.status === TaskStatus.NotStarted && !isAllDayMeeting(t));
  const next = upcoming[0] ?? null;
  const nextManual = upcoming.find((t) => t.source !== TaskSource.Meeting) ?? null;
  return {
    todays,
    activeTasks,
    doneTasks,
    currentTasks,
    currentMeeting,
    allDone,
    next,
    nextManual,
  };
}

function HeaderButton({
  label,
  onClick,
  children,
  wide = false,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={
        wide
          ? 'flex h-11 items-center px-1'
          : 'flex h-11 w-9 items-center justify-center text-[#7f7f7f]'
      }
    >
      {children}
    </button>
  );
}

export function TodayRoute() {
  const tasksQuery = useTasks();
  const waitingQuery = useWaitingTasks();
  const todayView = useUIStore((s) => s.todayView);
  const setTodayView = useUIStore((s) => s.setTodayView);
  const [dayOffset, setDayOffset] = useState(0);
  const [sheetTaskId, setSheetTaskId] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());
  const contentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const date = useMemo(() => addDays(now, dayOffset), [now, dayOffset]);
  const dayKey = formatJst(date, 'yyyy-MM-dd');
  const isToday = dayOffset === 0;

  const tasks = useWithoutPendingDeletes(tasksQuery.data);
  const p = useMemo(() => partition(tasks, dayKey), [tasks, dayKey]);
  const dayEnd = useMemo(() => estimateDayEnd(p.todays, now), [p.todays, now]);

  const allDayTasks = p.activeTasks.filter((t) => isAllDayMeeting(t));
  const timedActiveTasks = p.activeTasks.filter((t) => !isAllDayMeeting(t));

  // 確認待ち due today or overdue (not yet completed).
  const dueWaitingTasks = useMemo(() => {
    const todayKey = formatJst(new Date(), 'yyyy-MM-dd');
    return (waitingQuery.data ?? []).filter(
      (t) => !t.completed && t.followUpDate && formatJst(t.followUpDate, 'yyyy-MM-dd') <= todayKey,
    );
  }, [waitingQuery.data]);

  useFillViewportHeight(contentRef, [todayView, tasksQuery.isLoading, tasksQuery.isError]);

  const nowPanel = isToday ? (
    <NowPanel
      currentTasks={p.currentTasks}
      currentMeeting={p.currentMeeting}
      next={p.next}
      nextManual={p.nextManual}
      allDone={p.allDone}
    />
  ) : null;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <HeaderTitle>{formatJst(date, 'yyyy M月')}</HeaderTitle>
      <HeaderActions>
        <HeaderButton label="今日に戻る" onClick={() => setDayOffset(0)} wide>
          <span className="flex h-[27px] w-[45px] items-center justify-center rounded-md border border-[#303030] bg-[#262626] text-[12px] text-[#d4d4d4]">
            今日
          </span>
        </HeaderButton>
        <HeaderButton label="前の日" onClick={() => setDayOffset((d) => d - 1)}>
          <ChevronLeft className="h-3.5 w-3.5" />
        </HeaderButton>
        <HeaderButton label="次の日" onClick={() => setDayOffset((d) => d + 1)}>
          <ChevronRight className="h-3.5 w-3.5" />
        </HeaderButton>
      </HeaderActions>
      {isToday && dayEnd.remainingMinutes > 0 ? (
        <HeaderAside>
          終了見込み <span className="text-[#d4d4d4]">{formatJst(dayEnd.endsAt, 'HH:mm')}</span>
          ・残り
          {dayEnd.remainingMinutes}分
        </HeaderAside>
      ) : null}

      <div className="flex-shrink-0 px-3 pb-2">
        <ViewToggle value={todayView} onChange={setTodayView} />
      </div>

      {tasksQuery.isLoading ? (
        <div className="mx-3 rounded-md border border-dashed border-border p-6 text-center text-[12px] text-muted-foreground">
          読み込み中…
        </div>
      ) : tasksQuery.isError ? (
        <div className="mx-3 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-[12px] text-destructive">
          タスクの読み込みに失敗しました：
          {tasksQuery.error instanceof Error ? tasksQuery.error.message : '不明なエラー'}
        </div>
      ) : todayView === 'timeline' ? (
        <div ref={contentRef} className="min-h-0 flex-none">
          <DayTimeline
            date={date}
            tasks={p.todays}
            showDayHeader
            onSelectTask={(t) => setSheetTaskId(t.taskId)}
            overlay={
              nowPanel ? (
                <div className="pointer-events-none absolute left-[68px] right-2 top-1.5 z-10">
                  {nowPanel}
                </div>
              ) : null
            }
          />
        </div>
      ) : (
        <div ref={contentRef} className="min-h-0 flex-none space-y-4 overflow-y-auto px-3 pb-4">
          {nowPanel}

          {allDayTasks.length > 0 ? (
            <section>
              <h2 className="mb-1.5 text-[11px] font-medium text-muted-foreground">終日</h2>
              <TaskList tasks={allDayTasks} nextTaskId={null} />
            </section>
          ) : null}

          <section>
            <h2 className="mb-1.5 text-[11px] font-medium text-muted-foreground">予定</h2>
            <TaskList
              tasks={timedActiveTasks}
              nextTaskId={p.next?.taskId ?? null}
              emptyMessage={
                p.doneTasks.length > 0
                  ? 'この日のタスクはすべて完了しました'
                  : 'この日のタスクはまだありません'
              }
            />
          </section>

          {p.doneTasks.length > 0 ? (
            <CollapsibleSection title={`完了済み（${p.doneTasks.length}件）`}>
              <TaskList tasks={p.doneTasks} nextTaskId={null} />
            </CollapsibleSection>
          ) : null}

          {isToday && dueWaitingTasks.length > 0 ? (
            <section>
              <h2 className="mb-1.5 text-[11px] font-medium text-muted-foreground">
                本日の確認待ち
              </h2>
              <WaitingTaskListItems tasks={dueWaitingTasks} />
            </section>
          ) : null}
        </div>
      )}

      <TaskActionSheet
        task={tasks.find((t) => t.taskId === sheetTaskId) ?? null}
        onClose={() => setSheetTaskId(null)}
      />
    </div>
  );
}
