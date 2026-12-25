import { useEffect, useMemo, useRef, useState } from 'react';
import { addDays } from 'date-fns';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { CollapsibleSection } from '@/components/ui/collapsible-section';
import { HeaderActions, HeaderAside, HeaderTitle, HeaderToolbar } from '@/components/HeaderSlot';
import { useFillViewportHeight } from '@/hooks/useFillViewportHeight';
import { useTasks } from '@/features/tasks/hooks/useTasks';
import {
  useDeleteManyWithUndo,
  useWithoutPendingDeletes,
} from '@/features/tasks/hooks/useDeleteWithUndo';
import { useWaitingTasks } from '@/features/waiting/hooks/useWaitingTasks';
import { WaitingTaskListItems } from '@/features/waiting/components/WaitingTaskListItems';
import { DayTimeline } from '@/features/tasks/components/DayTimeline';
import { NowBar } from '@/features/tasks/components/NowBar';
import { TaskActionSheet } from '@/features/tasks/components/TaskActionSheet';
import { TaskList } from '@/features/tasks/components/TaskList';
import { ViewToggle } from '@/features/tasks/components/ViewToggle';
import { estimateDayEnd, estimateDayEndFromSchedule } from '@/features/tasks/workload';
import { isAllDayMeeting } from '@/features/tasks/meetingStatus';
import { TaskSource, TaskStatus, type Task } from '@/features/tasks/types';
import { formatJst, jstIsoDayOfWeek, WEEKDAY_JA } from '@/lib/time/jst';
import { MAX_TODAY_DAYS, useUIStore } from '@/store/uiStore';
import { useChangeTaskTime } from '@/features/tasks/hooks/useChangeTaskTime';
import { useIsWide } from '@/hooks/useIsWide';
import { cn } from '@/lib/utils';
import { useDisplayTasks } from '@/features/calendars/useCalendars';
import { CalendarVisibilityMenu } from '@/features/calendars/CalendarVisibilityMenu';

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

const isTypingTarget = (el: EventTarget | null) =>
  el instanceof HTMLElement &&
  (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));

/**
 * One day of the list view: 終日, 完了済み (folded) and 予定. With several
 * days shown, each day gets its own heading and set of sections.
 */
function DayListSections({
  dayKey,
  heading,
  isToday,
  displayTasks,
  ownTasks,
  compact,
}: {
  compact: boolean;
  dayKey: string;
  heading: string | null;
  isToday: boolean;
  displayTasks: Task[];
  ownTasks: Task[];
}) {
  const p = useMemo(() => partition(displayTasks, dayKey), [displayTasks, dayKey]);
  const ownP = useMemo(() => partition(ownTasks, dayKey), [ownTasks, dayKey]);
  const allDayTasks = p.activeTasks.filter((t) => isAllDayMeeting(t));
  const timedActiveTasks = p.activeTasks.filter((t) => !isAllDayMeeting(t));
  return (
    <div className="space-y-3">
      {heading ? (
        <h2 className="flex items-center gap-1.5 border-b border-[#262626] pb-1 text-[12px] font-semibold text-[#d4d4d4]">
          {heading}
          {isToday ? (
            <span className="rounded-[4px] bg-[#df6057] px-1 text-[10px] font-semibold text-white">
              今日
            </span>
          ) : null}
        </h2>
      ) : null}

      {allDayTasks.length > 0 ? (
        <section>
          <h3 className="mb-1.5 text-[11px] font-medium text-muted-foreground">終日</h3>
          <TaskList tasks={allDayTasks} nextTaskId={null} compact={compact} />
        </section>
      ) : null}

      {p.doneTasks.length > 0 ? (
        <CollapsibleSection title={`完了済み（${p.doneTasks.length}件）`}>
          <TaskList tasks={p.doneTasks} nextTaskId={null} compact={compact} />
        </CollapsibleSection>
      ) : null}

      <section>
        <h3 className="mb-1.5 text-[11px] font-medium text-muted-foreground">予定</h3>
        <TaskList
          compact={compact}
          tasks={timedActiveTasks}
          nextTaskId={isToday ? (ownP.next?.taskId ?? null) : null}
          emptyMessage={
            compact
              ? p.doneTasks.length > 0
                ? 'すべて完了'
                : 'なし'
              : p.doneTasks.length > 0
                ? 'この日のタスクはすべて完了しました'
                : 'この日のタスクはまだありません'
          }
        />
      </section>
    </div>
  );
}

export function TodayRoute() {
  const tasksQuery = useTasks();
  const waitingQuery = useWaitingTasks();
  const todayView = useUIStore((s) => s.todayView);
  const setTodayView = useUIStore((s) => s.setTodayView);
  const days = useUIStore((s) => s.todayDays);
  const setDays = useUIStore((s) => s.setTodayDays);
  const addSheetOpen = useUIStore((s) => s.addSheetOpen);
  const addPrefill = useUIStore((s) => s.addPrefill);
  const setAddSheetOpen = useUIStore((s) => s.setAddSheetOpen);
  const openAddSheetWith = useUIStore((s) => s.openAddSheetWith);
  const changeTaskTime = useChangeTaskTime();
  const wide = useIsWide();
  /** Several days in the list on a wide screen: side by side, like the time grid's columns. */
  const dayColumns = wide && days > 1;
  const [dayOffset, setDayOffset] = useState(0);
  const [selection, setSelection] = useState<{ taskId: string; anchor: DOMRect | null } | null>(
    null,
  );
  const [now, setNow] = useState(() => new Date());
  const contentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const date = useMemo(() => addDays(now, dayOffset), [now, dayOffset]);
  const dates = useMemo(
    () => Array.from({ length: days }, (_, i) => addDays(date, i)),
    [date, days],
  );
  const dayKey = formatJst(date, 'yyyy-MM-dd');
  // Today is somewhere among the shown columns.
  const todayShown = dayOffset <= 0 && dayOffset + days > 0;

  const tasks = useWithoutPendingDeletes(tasksQuery.data);
  const deleteMany = useDeleteManyWithUndo();
  // What the grid/list show: hidden calendars removed, other Google calendars added (display only).
  const displayTasks = useDisplayTasks(tasks, dates, now);
  const ownP = useMemo(() => partition(tasks, dayKey), [tasks, dayKey]);
  const todayP = useMemo(() => partition(tasks, formatJst(now, 'yyyy-MM-dd')), [tasks, now]);
  const dayEnd = useMemo(() => estimateDayEnd(todayP.todays, now), [todayP.todays, now]);
  // Another day shown (today not among the columns): that day's own estimate, from its schedule.
  const otherDayEnd = useMemo(
    () => (todayShown ? null : estimateDayEndFromSchedule(ownP.todays)),
    [todayShown, ownP.todays],
  );

  // 確認待ち due today or overdue (not yet completed).
  const dueWaitingTasks = useMemo(() => {
    const todayKey = formatJst(new Date(), 'yyyy-MM-dd');
    return (waitingQuery.data ?? []).filter(
      (t) => !t.completed && t.followUpDate && formatJst(t.followUpDate, 'yyyy-MM-dd') <= todayKey,
    );
  }, [waitingQuery.data]);

  useFillViewportHeight(contentRef, [todayView, tasksQuery.isLoading, tasksQuery.isError]);

  // Calendar-style keys (mainly for PC): 1–9 = number of days shown,
  // T = today, ←/→ = previous/next range. Ignored while typing or while a
  // sheet/card is open.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target)) return;
      if (document.querySelector('[role="dialog"]')) return;
      if (/^[1-9]$/.test(e.key)) {
        setDays(Number(e.key));
      } else if (e.key === 't' || e.key === 'T') {
        setDayOffset(0);
      } else if (e.key === 'ArrowLeft') {
        setDayOffset((d) => d - days);
      } else if (e.key === 'ArrowRight') {
        setDayOffset((d) => d + days);
      } else {
        return;
      }
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [days, setDays, setTodayView]);

  const selectedTask = selection
    ? (displayTasks.find((t) => t.taskId === selection.taskId) ?? null)
    : null;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <HeaderTitle>
        {/* Narrow: the month alone, beside the buttons. */}
        <span className="md:hidden">{formatJst(date, 'M月')}</span>
        <span className="hidden md:inline">{formatJst(date, 'yyyy M月')}</span>
      </HeaderTitle>
      <HeaderActions>
        <CalendarVisibilityMenu />
        <label
          className="flex h-11 items-center px-1"
          title="表示する日数（数字キー 1〜9 でも切り替え）"
        >
          <span className="sr-only">表示する日数</span>
          <select
            value={days}
            onChange={(e) => {
              setDays(Number(e.target.value));
            }}
            className="h-[27px] appearance-none rounded-md border border-[#303030] bg-[#262626] px-2 text-center text-[12px] text-[#d4d4d4] outline-none"
          >
            {Array.from({ length: MAX_TODAY_DAYS }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n}日
              </option>
            ))}
          </select>
        </label>
        <HeaderButton label="今日に戻る" onClick={() => setDayOffset(0)} wide>
          <span className="flex h-[27px] w-[45px] items-center justify-center rounded-md border border-[#303030] bg-[#262626] text-[12px] text-[#d4d4d4]">
            今日
          </span>
        </HeaderButton>
        <HeaderButton label="前へ" onClick={() => setDayOffset((d) => d - days)}>
          <ChevronLeft className="h-3.5 w-3.5" />
        </HeaderButton>
        <HeaderButton label="次へ" onClick={() => setDayOffset((d) => d + days)}>
          <ChevronRight className="h-3.5 w-3.5" />
        </HeaderButton>
      </HeaderActions>
      {todayShown && dayEnd.remainingMinutes > 0 ? (
        <HeaderAside>
          {/* Narrow: just the time, to leave room for the running task beside it. */}
          <span className="hidden md:inline">終了見込み </span>
          <span className="text-[#d4d4d4]">{formatJst(dayEnd.endsAt, 'HH:mm')}</span>
          <span className="md:hidden">終了</span>
          <span className="hidden md:inline">・残り{dayEnd.remainingMinutes}分</span>
        </HeaderAside>
      ) : otherDayEnd ? (
        <HeaderAside>
          <span className="hidden md:inline">{formatJst(date, 'M/d')} の終了見込み </span>
          <span className="text-[#d4d4d4]">
            {formatJst(otherDayEnd.endsAt, 'HH:mm')}
            {formatJst(otherDayEnd.endsAt, 'yyyy-MM-dd') !== dayKey ? '（翌日）' : ''}
          </span>
          <span className="md:hidden">終了</span>
          <span className="hidden md:inline">・計{otherDayEnd.remainingMinutes}分</span>
        </HeaderAside>
      ) : null}

      {/* 表示の切り替え＋いま進行中のもの：ヘッダー2行目（カレンダーに重ねず、行も増やさない） */}
      <HeaderToolbar>
        <ViewToggle
          value={todayView}
          onChange={setTodayView}
          iconsOnNarrow
          className="md:w-[240px]"
        />
        <NowBar
          currentTasks={todayP.currentTasks}
          currentMeeting={todayP.currentMeeting}
          next={todayP.next}
          nextManual={todayP.nextManual}
          allDone={todayP.allDone}
        />
      </HeaderToolbar>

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
        <div ref={contentRef} className="min-h-0 flex-none" data-timeline>
          <DayTimeline
            dates={dates}
            tasks={displayTasks}
            showDayHeader
            onDeleteTasks={deleteMany}
            selectedTaskId={selection?.taskId ?? null}
            onSelectTask={(t, anchor) => {
              // Picking a block discards an unsaved new-task slot, as in the calendar.
              if (t && addSheetOpen) setAddSheetOpen(false);
              setSelection(t ? { taskId: t.taskId, anchor } : null);
            }}
            onChangeTime={changeTaskTime}
            onCreate={(slot) => {
              setSelection(null);
              openAddSheetWith(slot);
            }}
            draft={addSheetOpen ? addPrefill : null}
            onShiftDays={(delta) => setDayOffset((d) => d + delta)}
          />
        </div>
      ) : (
        <div
          ref={contentRef}
          className={cn(
            'min-h-0 flex-none space-y-4 overflow-y-auto px-3 pb-4',
            // Several days on a wide screen use the full width (one column per day).
            !dayColumns && 'md:mx-auto md:w-full md:max-w-[720px]',
          )}
        >
          <div
            className={dayColumns ? 'grid items-start gap-3' : 'space-y-5'}
            style={
              dayColumns ? { gridTemplateColumns: `repeat(${days}, minmax(0, 1fr))` } : undefined
            }
          >
            {dates.map((d) => {
              const key = formatJst(d, 'yyyy-MM-dd');
              return (
                <DayListSections
                  key={key}
                  dayKey={key}
                  heading={
                    days > 1
                      ? `${formatJst(d, 'M月d日')}（${WEEKDAY_JA[jstIsoDayOfWeek(d) % 7]}）`
                      : null
                  }
                  isToday={key === formatJst(now, 'yyyy-MM-dd')}
                  displayTasks={displayTasks}
                  ownTasks={tasks}
                  compact={dayColumns}
                />
              );
            })}
          </div>

          {todayShown && dueWaitingTasks.length > 0 ? (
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
        task={selectedTask}
        anchor={selection?.anchor ?? null}
        onClose={() => setSelection(null)}
      />
    </div>
  );
}
