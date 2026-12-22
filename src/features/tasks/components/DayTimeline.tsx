import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { formatJst, jstIsoDayOfWeek, WEEKDAY_JA } from '@/lib/time/jst';
import { TaskSource, type Task } from '@/features/tasks/types';
import { isAllDayMeeting } from '@/features/tasks/meetingStatus';
import { layoutDayTimeline } from '@/features/tasks/dayTimelineLayout';
import {
  EVENT_TONES,
  eventToneKey,
  isPastEvent,
  PAST_TEXT_OPACITY,
} from '@/features/tasks/eventTone';

interface DayTimelineProps {
  /** The day being shown — only used to detect "today" for the now-line and the initial scroll target. */
  date: Date;
  /** That day's tasks/meetings (all-day ones are split out into their own strip automatically). */
  tasks: Task[];
  /** Called after a task block is dragged to a new time (same day, duration unchanged). Meetings are never draggable. */
  onReschedule?: (task: Task, minutesOfDay: number) => void;
  /** Called when a block (or an all-day chip) is tapped. */
  onSelectTask?: (task: Task) => void;
  /** Rendered over the top of the scrolling grid (e.g. the 今日 tab's floating current-task panel). */
  overlay?: ReactNode;
  /** Shows the "JST ・ 火 [22]" row above the 終日 row (the 今日 tab; 予定 has its own week strip). */
  showDayHeader?: boolean;
}

// Sizes measured from the calendar app this view follows (CSS px).
const HOUR_HEIGHT_PX = 43;
const DAY_HEIGHT_PX = 24 * HOUR_HEIGHT_PX;
/** Width of the time-label column; the day column's left rule sits on this line. */
const GUTTER_PX = 64;
/** Vertical breathing room between back-to-back blocks. */
const BLOCK_GAP_PX = 2.5;
/** A 10–15 minute block still shows as a 9px strip. */
const MIN_BLOCK_HEIGHT_PX = 9 + BLOCK_GAP_PX;
/** Blocks at least this tall get a second line (time range); shorter ones put the start time after the title. */
const TWO_LINE_MIN_HEIGHT_PX = 30;
const DEFAULT_SCROLL_HOUR = 7;
// Dragged blocks snap to the same 15-minute grid as new-task start times (REQ-07).
const SNAP_MINUTES = 15;

function minutesFromTopPx(topPx: number): number {
  const raw = (topPx / HOUR_HEIGHT_PX) * 60;
  return Math.max(0, Math.round(raw / SNAP_MINUTES) * SNAP_MINUTES);
}

function formatMinutesOfDay(minutes: number): string {
  const h = Math.floor(minutes / 60) % 24;
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

interface DragState {
  taskId: string;
  startClientY: number;
  startTop: number;
  liveTop: number;
  height: number;
}

/**
 * A calendar-style day view on the dark canvas: an hour-ruled time axis
 * with each task/meeting positioned and sized by its scheduled start/end
 * (via layoutDayTimeline). Block anatomy, sizes and colors follow the
 * calendar app the UI is modeled on — see eventTone.ts for the colors.
 * All-day meetings sit in a separate 終日 row above the ruled area.
 *
 * Fills whatever height its parent gives it (h-full); only the ruled grid
 * scrolls internally.
 *
 * Non-meeting tasks can be dragged vertically to reschedule their start
 * time within the same day (duration stays fixed) when onReschedule is
 * given — a short press-and-hold (not an instant grab) activates the drag,
 * so a quick tap/swipe still scrolls natively or selects the block.
 */
export function DayTimeline({
  date,
  tasks,
  onReschedule,
  onSelectTask,
  overlay,
  showDayHeader = false,
}: DayTimelineProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const activateTimerRef = useRef<number | null>(null);
  // A drag ends with a pointerup that the browser follows with a click —
  // swallow that one click so finishing a drag doesn't also open the block.
  const suppressClickRef = useRef(false);
  const [drag, setDrag] = useState<DragState | null>(null);

  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const dateKey = formatJst(date, 'yyyy-MM-dd');
  const isToday = dateKey === formatJst(now, 'yyyy-MM-dd');

  const allDayTasks = useMemo(() => tasks.filter(isAllDayMeeting), [tasks]);
  const timedTasks = useMemo(() => tasks.filter((t) => !isAllDayMeeting(t)), [tasks]);
  const positioned = useMemo(
    () => layoutDayTimeline(timedTasks, HOUR_HEIGHT_PX, MIN_BLOCK_HEIGHT_PX),
    [timedTasks],
  );

  const earliestStartHour = useMemo(() => {
    if (timedTasks.length === 0) return null;
    const minutes = Math.min(
      ...timedTasks.map(
        (t) =>
          Number(formatJst(t.scheduledStartTime, 'H')) * 60 +
          Number(formatJst(t.scheduledStartTime, 'm')),
      ),
    );
    return minutes / 60;
  }, [timedTasks]);

  const nowMinutes = Number(formatJst(now, 'H')) * 60 + Number(formatJst(now, 'm'));
  const nowTop = (nowMinutes / 60) * HOUR_HEIGHT_PX;

  // Auto-scroll to a sensible start each time the selected day changes:
  // today scrolls to 4 hours before now (so the current moment sits well
  // below the top edge instead of right at it), other days scroll to an
  // hour before their earliest task, and an empty day falls back to 7:00.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const targetHour = isToday
      ? nowMinutes / 60 - 4
      : (earliestStartHour ?? DEFAULT_SCROLL_HOUR) - 1;
    el.scrollTop = Math.max(0, targetHour * HOUR_HEIGHT_PX);
    // Only re-run when the day itself changes — re-scrolling on every
    // now/task-list tick would fight the user's own scroll position.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateKey]);

  const clearActivateTimer = () => {
    if (activateTimerRef.current != null) {
      window.clearTimeout(activateTimerRef.current);
      activateTimerRef.current = null;
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      {showDayHeader ? (
        <div className="flex h-[22px] flex-shrink-0 items-center border-b border-[#222222]">
          <span
            className="flex-shrink-0 pr-1.5 text-right text-[9px] text-muted-foreground"
            style={{ width: `${GUTTER_PX}px` }}
          >
            JST
          </span>
          <div className="flex flex-1 items-center justify-center gap-1">
            <span className="text-[12px] text-foreground">
              {WEEKDAY_JA[jstIsoDayOfWeek(date) % 7]}
            </span>
            <span
              className={cn(
                'flex h-[17.5px] min-w-[19.5px] items-center justify-center rounded px-[3px] text-[12px] tabular-nums',
                isToday ? 'bg-[#df6057] text-white' : 'text-foreground',
              )}
            >
              {formatJst(date, 'd')}
            </span>
          </div>
        </div>
      ) : null}
      <div className="flex min-h-[22px] flex-shrink-0 border-b border-[#222222]">
        <span
          className="flex-shrink-0 pr-1.5 pt-1 text-right text-[9.5px] text-muted-foreground"
          style={{ width: `${GUTTER_PX}px` }}
        >
          終日
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-[2.5px] py-[2.5px] pr-1.5">
          {allDayTasks.map((t) => {
            const tone = EVENT_TONES.meeting;
            return (
              <button
                key={t.taskId}
                type="button"
                onClick={() => onSelectTask?.(t)}
                className="relative flex h-[18px] items-center overflow-hidden rounded pl-2 pr-1.5 text-left"
                style={{ background: tone.fill }}
              >
                <span
                  aria-hidden
                  className="absolute inset-y-0 left-0 w-[3.5px]"
                  style={{ background: tone.bar }}
                />
                <span className="truncate text-[10.5px] font-medium" style={{ color: tone.title }}>
                  {t.taskName}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="relative min-h-0 flex-1">
        <div ref={scrollRef} className="absolute inset-0 overflow-y-auto">
          <div className="relative" style={{ height: `${DAY_HEIGHT_PX}px` }}>
            {/* 時間軸の目盛り */}
            {Array.from({ length: 24 }, (_, h) => (
              <div key={h} aria-hidden>
                <div
                  className="absolute right-0 border-t border-[#222222]"
                  style={{ top: `${h * HOUR_HEIGHT_PX}px`, left: `${GUTTER_PX}px` }}
                />
                {h > 0 ? (
                  <span
                    className="absolute left-0 pr-1.5 text-right text-[9px] leading-3 tabular-nums text-muted-foreground"
                    style={{ top: `${h * HOUR_HEIGHT_PX - 6}px`, width: `${GUTTER_PX - 4}px` }}
                  >
                    {String(h).padStart(2, '0')}:00
                  </span>
                ) : null}
              </div>
            ))}
            <div
              aria-hidden
              className="absolute inset-y-0 border-l border-[#222222]"
              style={{ left: `${GUTTER_PX}px` }}
            />

            {/* タスク・会議ブロック */}
            <div className="absolute inset-y-0 right-1.5" style={{ left: `${GUTTER_PX + 0.5}px` }}>
              {positioned.map(({ task, top, height, column, totalColumns }) => {
                const isMeeting = task.source === TaskSource.Meeting;
                const isDraggable = !isMeeting && !!onReschedule;
                const isDraggingThis = drag?.taskId === task.taskId;
                const displayTop = isDraggingThis ? drag!.liveTop : top;
                const tone = EVENT_TONES[eventToneKey(task)];
                const blockHeight = height - BLOCK_GAP_PX;
                const twoLine = blockHeight >= TWO_LINE_MIN_HEIGHT_PX;
                const textOpacity =
                  isPastEvent(task, now) && !isDraggingThis ? PAST_TEXT_OPACITY : 1;
                const start = formatJst(task.scheduledStartTime, 'HH:mm');
                const range = `${start}–${formatJst(task.scheduledEndTime, 'HH:mm')}`;

                const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
                  if (!isDraggable) return;
                  const startClientY = e.clientY;
                  const pointerId = e.pointerId;
                  const el = e.currentTarget;
                  clearActivateTimer();
                  activateTimerRef.current = window.setTimeout(() => {
                    el.setPointerCapture(pointerId);
                    setDrag({
                      taskId: task.taskId,
                      startClientY,
                      startTop: top,
                      liveTop: top,
                      height,
                    });
                  }, 200);
                };
                const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
                  if (!isDraggingThis) return; // not activated yet — let native scroll/tap through
                  e.preventDefault();
                  const dy = e.clientY - drag!.startClientY;
                  const rawTop = drag!.startTop + dy;
                  const clamped = Math.max(0, Math.min(DAY_HEIGHT_PX - drag!.height, rawTop));
                  setDrag((d) => (d && d.taskId === task.taskId ? { ...d, liveTop: clamped } : d));
                };
                const handlePointerUp = () => {
                  clearActivateTimer();
                  if (isDraggingThis) {
                    suppressClickRef.current = true;
                    onReschedule?.(task, minutesFromTopPx(drag!.liveTop));
                  }
                  setDrag((d) => (d && d.taskId === task.taskId ? null : d));
                };
                const handlePointerCancel = () => {
                  clearActivateTimer();
                  setDrag((d) => (d && d.taskId === task.taskId ? null : d));
                };
                const handleClick = () => {
                  if (suppressClickRef.current) {
                    suppressClickRef.current = false;
                    return;
                  }
                  onSelectTask?.(task);
                };

                return (
                  <button
                    key={task.taskId}
                    type="button"
                    onClick={handleClick}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerCancel}
                    aria-label={`${task.taskName} ${range}`}
                    className={cn(
                      'absolute overflow-hidden rounded text-left',
                      isDraggable && 'touch-manipulation',
                      isDraggingThis && 'z-20 cursor-grabbing shadow-lg shadow-black/50',
                    )}
                    style={{
                      top: `${displayTop + 0.5}px`,
                      height: `${blockHeight}px`,
                      left: `${(column / totalColumns) * 100}%`,
                      width: `calc(${100 / totalColumns}% - ${totalColumns > 1 ? 2 : 0}px)`,
                      background: tone.fill,
                      transition: isDraggingThis ? 'none' : 'top 0.15s',
                    }}
                  >
                    <span
                      aria-hidden
                      className="absolute inset-y-0 left-0 w-[3.5px]"
                      style={{ background: tone.bar }}
                    />
                    {isDraggingThis ? (
                      <span className="pointer-events-none absolute right-1 top-0.5 rounded bg-[#df6057] px-1 text-[9.5px] tabular-nums text-white">
                        {formatMinutesOfDay(minutesFromTopPx(drag!.liveTop))}〜
                        {formatMinutesOfDay(minutesFromTopPx(drag!.liveTop) + task.estimateMinutes)}
                      </span>
                    ) : null}
                    {twoLine ? (
                      <span
                        className="block pl-2 pr-1.5 pt-[2.5px]"
                        style={{ opacity: textOpacity }}
                      >
                        <span
                          className="block truncate text-[10.5px] font-medium leading-[13px]"
                          style={{ color: tone.title }}
                        >
                          {task.taskName}
                        </span>
                        <span
                          className="block truncate text-[9.5px] leading-3 tabular-nums"
                          style={{ color: tone.sub }}
                        >
                          {range}
                          {task.category ? `・${task.category}` : ''}
                        </span>
                      </span>
                    ) : (
                      <span
                        className="block truncate pl-2 pr-1.5 text-[10.5px] font-medium"
                        style={{
                          opacity: textOpacity,
                          color: tone.title,
                          lineHeight: `${blockHeight}px`,
                        }}
                      >
                        {task.taskName}{' '}
                        <span
                          className="text-[9.5px] font-normal tabular-nums"
                          style={{ color: tone.sub }}
                        >
                          {start}
                        </span>
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* 現在時刻（当日のみ） */}
            {isToday ? (
              <div
                aria-hidden
                className="pointer-events-none absolute inset-x-0 z-10"
                style={{ top: `${nowTop}px` }}
              >
                <div
                  className="absolute right-0 border-t border-[#c8564e]"
                  style={{ left: `${GUTTER_PX}px` }}
                />
                <span
                  className="absolute h-[9px] w-0.5 -translate-y-1/2 rounded-sm bg-[#df6057]"
                  style={{ left: `${GUTTER_PX - 1}px` }}
                />
                <span
                  className="absolute flex h-[14.5px] w-[32.5px] -translate-y-1/2 items-center justify-center rounded bg-[#df6057] text-[9.5px] tabular-nums text-white"
                  style={{ left: `${GUTTER_PX - 34}px` }}
                >
                  {formatJst(now, 'HH:mm')}
                </span>
              </div>
            ) : null}
          </div>
        </div>
        {overlay}
      </div>
    </div>
  );
}
