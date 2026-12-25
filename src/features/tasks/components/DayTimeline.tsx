import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { addDays } from 'date-fns';
import { cn } from '@/lib/utils';
import { formatJst, jstDate, jstIsoDayOfWeek, WEEKDAY_JA } from '@/lib/time/jst';
import { TaskSource, type Task } from '@/features/tasks/types';
import { drawnAtActual, isDrawnAtActual } from '@/features/tasks/timelineTimes';
import { isAllDayMeeting } from '@/features/tasks/meetingStatus';
import { layoutDayTimeline } from '@/features/tasks/dayTimelineLayout';
import {
  type EventTone,
  EVENT_TONES,
  isPastEvent,
  PAST_TEXT_OPACITY,
  eventTone,
} from '@/features/tasks/eventTone';
import { CategoryChip } from './CategoryChip';
import { NotionStatusIcon } from './NotionStatusIcon';
import { NAV_HEIGHT_PX } from '@/components/navHeight';

/** A not-yet-created task's slot, drawn as a placeholder while its form is open. */
export interface DraftSlot {
  startTime: Date;
  estimateMinutes: number;
  /** What has been typed so far in the slot's form, shown on the placeholder. */
  taskName?: string;
}

interface DayTimelineProps {
  /** The day columns shown, left to right. */
  dates: Date[];
  /** Tasks/meetings of any day — each column picks its own; all-day ones go to the 終日 row. */
  tasks: Task[];
  /** The selected block, drawn solid. */
  selectedTaskId?: string | null;
  /** A block was clicked (with its on-screen rect, to anchor a detail card), or the selection was cleared (null). */
  onSelectTask?: (task: Task | null, anchor: DOMRect | null) => void;
  /**
   * Enables moving (drag a block) and resizing (drag a selected block's
   * top/bottom edge) of non-meeting tasks. Called once, on release.
   */
  onChangeTime?: (task: Task, startTime: Date, estimateMinutes: number) => void;
  /**
   * Enables creating from empty grid: a click makes a 30-minute slot, a drag
   * sizes it in 15-minute steps. Called on release with the slot.
   */
  onCreate?: (slot: DraftSlot) => void;
  /** Placeholder for a slot whose add form is open. */
  draft?: DraftSlot | null;
  /** Enables horizontal swipe / trackpad scroll between days; called with the number of days to move. */
  onShiftDays?: (delta: number) => void;
  /** Shows the "JST ・ 火 [22]" row above the 終日 row (the 今日 tab; 予定 has its own week strip). */
  showDayHeader?: boolean;
  /** Enables Delete / Backspace (⌘ too; and the bar's 削除) for the selected task(s). */
  onDeleteTasks?: (tasks: Task[]) => void;
}

// Sizes measured from the calendar app this view follows (CSS px).
const HOUR_HEIGHT_PX = 43;
const DAY_MINUTES = 24 * 60;
const DAY_HEIGHT_PX = 24 * HOUR_HEIGHT_PX;
/** Width of the time-label column; the first day column's left rule sits on this line. */
const GUTTER_PX = 64;
/** Vertical breathing room between back-to-back blocks. */
const BLOCK_GAP_PX = 2.5;
/** A 10–15 minute block still shows as a 9px strip. */
const MIN_BLOCK_HEIGHT_PX = 9 + BLOCK_GAP_PX;
/** Below this a selected block keeps only a thin bottom resize band (the rest moves it). */
const SHORT_BLOCK_PX = 18;
/** Events this long or longer get a second line (start–end); shorter ones put the start time after the title. */
/** A two-line block's title: top padding, line height, and the time line under it (px). */
const TITLE_TOP_PX = 2.5;
const TITLE_LINE_PX = 13;
const TIME_LINE_PX = 12;
const TWO_LINE_MIN_MINUTES = 45;
const DEFAULT_SCROLL_HOUR = 7;
/** Indent per nesting level for an event drawn on top of an earlier one. */
const NEST_INDENT_PX = 20;
// Moves, resizes and new slots snap to the same 15-minute grid as new-task start times (REQ-07).
const SNAP_MINUTES = 15;
/** Same bounds as the estimate field (TaskInputSchema). */
const MIN_DURATION = SNAP_MINUTES;
const MAX_DURATION = 480;
/** A plain click on empty grid makes a slot of the add form's default length. */
const CLICK_CREATE_MINUTES = 30;
/** Touch needs a press-and-hold before a drag starts, so a swipe still scrolls. */
const TOUCH_HOLD_MS = 250;
/** A mouse drag starts once the pointer has moved this far. */
const MOUSE_DRAG_THRESHOLD_PX = 4;
/** How close to the grid's top/bottom edge a drag auto-scrolls. */
const AUTOSCROLL_EDGE_PX = 40;

const dayKeyOf = (d: Date) => formatJst(d, 'yyyy-MM-dd');
const minutesOfDay = (d: Date) => Number(formatJst(d, 'H')) * 60 + Number(formatJst(d, 'm'));
const snap = (minutes: number) => Math.round(minutes / SNAP_MINUTES) * SNAP_MINUTES;
const floorSnap = (minutes: number) => Math.floor(minutes / SNAP_MINUTES) * SNAP_MINUTES;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function dateAtMinutes(day: Date, minutes: number): Date {
  return jstDate(
    Number(formatJst(day, 'yyyy')),
    Number(formatJst(day, 'M')),
    Number(formatJst(day, 'd')),
    Math.floor(minutes / 60),
    minutes % 60,
  );
}

function formatMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60) % 24;
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

type ActiveKind = 'move' | 'resize-top' | 'resize-bottom' | 'create';

/** Shift + drag from a block becomes a marquee after this many pixels (less: a Shift+click). */
const MARQUEE_START_PX = 4;

interface Gesture {
  /** marquee-pending: Shift pressed on a block — a marquee once dragged, else a Shift+click. */
  kind: ActiveKind | 'pending' | 'create-pending' | 'marquee' | 'marquee-pending';
  /** null while creating. */
  task: Task | null;
  el: HTMLElement;
  pointerId: number;
  pointerType: string;
  x0: number;
  y0: number;
  holdTimer: number | null;
  origCol: number;
  origStart: number;
  origDuration: number;
}

interface Preview {
  /** null for a new slot being drawn. */
  taskId: string | null;
  col: number;
  start: number;
  duration: number;
  /** Moving one of several selected tasks: the others follow by the same days / minutes. */
  group?: { dCol: number; dMin: number };
}

/** Shift + drag on empty grid: the selection rectangle, in viewport coordinates. */
interface Marquee {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

interface Swipe {
  pointerId: number;
  x0: number;
  y0: number;
  axis: 'x' | 'y' | null;
}

/**
 * A calendar-style time grid on the dark canvas: an hour-ruled axis with
 * one column per day and each task/meeting positioned and sized by its
 * scheduled start/end (via layoutDayTimeline). Block anatomy, sizes and
 * colors follow the calendar app the UI is modeled on (eventTone.ts).
 *
 * Interaction, also after that app:
 * - click a block to select it (solid fill) — the parent shows its details;
 * - drag a block to move it, across days too (mouse: immediately; touch:
 *   after a short hold so a swipe still scrolls);
 * - drag a selected block's top/bottom edge to change its length;
 * - click or drag on empty grid to create a task there;
 * - swipe / trackpad-scroll sideways to move between days.
 * - Shift + drag on empty grid draws a rectangle that selects every block it
 *   touches (holding Shift shows a hint at the bottom); Shift + click adds
 *   or removes one. Several selected move together when one is dragged,
 *   and Delete / Backspace removes the own tasks and editable calendar events among them (with undo).
 * Meetings follow their calendar and are never moved or resized here.
 * Done tasks with a recorded start / end are drawn at those actual times
 * (and so are not dragged — that would change the plan, not what ran).
 *
 * Fills whatever height its parent gives it (h-full); the ruled grid
 * scrolls vertically inside.
 */
export function DayTimeline({
  dates,
  tasks: givenTasks,
  selectedTaskId = null,
  onSelectTask: onSelectGiven,
  onChangeTime,
  onCreate,
  draft = null,
  onShiftDays,
  showDayHeader = false,
  onDeleteTasks,
}: DayTimelineProps) {
  // Done tasks are drawn where they actually ran; selecting one still hands
  // the parent the task as stored (scheduled times untouched).
  const tasks = useMemo(() => givenTasks.map(drawnAtActual), [givenTasks]);
  const onSelectTask: DayTimelineProps['onSelectTask'] =
    onSelectGiven &&
    ((task, rect) =>
      onSelectGiven(
        task ? (givenTasks.find((t) => t.taskId === task.taskId) ?? task) : null,
        rect,
      ));
  const scrollRef = useRef<HTMLDivElement>(null);
  const clipRef = useRef<HTMLDivElement>(null);
  const gestureRef = useRef<Gesture | null>(null);
  // A drag ends with a pointerup that the browser follows with a click —
  // swallow that one click so finishing a drag doesn't also select.
  const suppressClickRef = useRef(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  // Several selected blocks (Shift + click / Shift + drag). One plain
  // selection stays with the parent (selectedTaskId) and its detail panel.
  const [multiIds, setMultiIds] = useState<ReadonlySet<string>>(() => new Set());
  const multiRef = useRef(multiIds);
  const setMulti = (ids: ReadonlySet<string>) => {
    multiRef.current = ids;
    setMultiIds(ids);
  };
  const [marquee, setMarquee] = useState<Marquee | null>(null);
  const [shiftHeld, setShiftHeld] = useState(false);
  // A short line where the selection bar sits (e.g. why Delete did nothing).
  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const flashNotice = (text: string) => {
    setNotice(text);
    if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setNotice(null), 2500);
  };
  const previewRef = useRef<Preview | null>(null);
  const showPreview = (p: Preview | null) => {
    previewRef.current = p;
    setPreview(p);
  };

  // Horizontal day scrolling: live offset in px (follows the finger /
  // trackpad), then a short animated snap to whole days.
  const swipeRef = useRef<Swipe | null>(null);
  const [offsetPx, setOffsetPx] = useState(0);
  const offsetRef = useRef(0);
  const [snapping, setSnapping] = useState(false);
  const wheelIdleRef = useRef<number | null>(null);

  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const isTyping = (el: EventTarget | null) =>
      el instanceof HTMLElement &&
      (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));
    const onDown = (e: KeyboardEvent) => {
      if (e.key === 'Shift' && !isTyping(e.target)) setShiftHeld(true);
      if (isTyping(e.target)) return;
      const ids = multiRef.current;
      const isDelete = e.key === 'Delete' || e.key === 'Backspace'; // ⌘ + Backspace too
      if (ids.size >= 2) {
        if (e.key === 'Escape') {
          setMulti(new Set());
        } else if (isDelete && onDeleteTasks) {
          e.preventDefault();
          const own = deletableOf(tasks, ids);
          if (own.length > 0) onDeleteTasks(own);
          else flashNotice('選択した予定は削除できません（閲覧のみ・会議カレンダー）');
          setMulti(new Set());
        }
        return;
      }
      // One selected (its detail card open): Delete / Backspace removes it too,
      // unless a modal (new task sheet etc.) is over the timeline.
      if (!isDelete || !onDeleteTasks || !selectedTaskId) return;
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      e.preventDefault();
      const own = deletableOf(tasks, new Set([selectedTaskId]));
      if (own.length === 0) {
        flashNotice('この予定は削除できません（閲覧のみ・会議カレンダー）');
        return;
      }
      onDeleteTasks(own);
      onSelectGiven?.(null, null);
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.key === 'Shift') setShiftHeld(false);
    };
    const reset = () => setShiftHeld(false);
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', reset);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', reset);
    };
  }, [tasks, onDeleteTasks, selectedTaskId, onSelectGiven]);

  const n = dates.length;
  const peek = onShiftDays ? 1 : 0;
  // One hidden day on each side, so a swipe reveals real content.
  const renderDates = useMemo(
    () => (peek ? [addDays(dates[0]!, -1), ...dates, addDays(dates[n - 1]!, 1)] : dates),
    [dates, n, peek],
  );
  const todayKey = dayKeyOf(now);
  const visibleKeys = dates.map(dayKeyOf);
  const todayVisible = visibleKeys.includes(todayKey);

  const tasksByDay = useMemo(() => {
    const map = new Map<string, Task[]>();
    for (const t of tasks) {
      const key = dayKeyOf(t.scheduledStartTime);
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(t);
    }
    return map;
  }, [tasks]);

  const columns = useMemo(
    () =>
      renderDates.map((date) => {
        const dayTasks = tasksByDay.get(dayKeyOf(date)) ?? [];
        const timed = dayTasks.filter((t) => !isAllDayMeeting(t));
        return {
          date,
          key: dayKeyOf(date),
          allDay: dayTasks.filter(isAllDayMeeting),
          timed,
          positioned: layoutDayTimeline(timed, HOUR_HEIGHT_PX, MIN_BLOCK_HEIGHT_PX),
        };
      }),
    [renderDates, tasksByDay],
  );

  const nowMinutes = minutesOfDay(now);
  const nowTop = (nowMinutes / 60) * HOUR_HEIGHT_PX;

  // Initial vertical position: today → 4 hours before now; otherwise an hour
  // before the earliest visible task; an empty range → 7:00. With day
  // scrolling on, it only happens once — moving between days keeps the
  // user's scroll position, as in the calendar app.
  const firstKey = visibleKeys[0];
  useEffect(
    () => {
      const el = scrollRef.current;
      if (!el) return;
      let targetHour: number;
      if (todayVisible) {
        targetHour = nowMinutes / 60 - 4;
      } else {
        const starts = columns
          .filter((c) => visibleKeys.includes(c.key))
          .flatMap((c) => c.timed.map((t) => minutesOfDay(t.scheduledStartTime)));
        targetHour = (starts.length ? Math.min(...starts) / 60 : DEFAULT_SCROLL_HOUR) - 1;
      }
      el.scrollTop = Math.max(0, targetHour * HOUR_HEIGHT_PX);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    onShiftDays ? [] : [firstKey],
  );

  const columnWidth = () => (clipRef.current ? clipRef.current.clientWidth / n : 1);

  // ---- horizontal day scrolling -------------------------------------------

  const setOffset = (px: number) => {
    offsetRef.current = px;
    setOffsetPx(px);
  };

  /** Animate to the nearest whole day, then move the dates and reset the offset. */
  const settle = (px: number) => {
    if (!onShiftDays) return;
    const w = columnWidth();
    let steps = clamp(Math.round(px / w), -1, 1);
    if (steps === 0 && Math.abs(px) > w * 0.2) steps = Math.sign(px);
    setSnapping(true);
    setOffset(steps * w);
    window.setTimeout(() => {
      setSnapping(false);
      setOffset(0);
      if (steps !== 0) onShiftDays(-steps);
    }, 180);
  };

  const handleWheel = (e: WheelEvent) => {
    if (!onShiftDays) return;
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
    // A sideways two-finger swipe moves the days here; without this the
    // browser takes it as back / forward (the grid itself doesn't scroll sideways).
    e.preventDefault();
    if (gestureRef.current) return;
    const w = columnWidth();
    let next = offsetRef.current - e.deltaX;
    // Continuous: every full column scrolled past moves one day.
    while (next <= -w) {
      onShiftDays(1);
      next += w;
    }
    while (next >= w) {
      onShiftDays(-1);
      next -= w;
    }
    setOffset(next);
    if (wheelIdleRef.current != null) window.clearTimeout(wheelIdleRef.current);
    wheelIdleRef.current = window.setTimeout(() => settle(offsetRef.current), 140);
  };

  // Native, non-passive listener: React's onWheel can't preventDefault.
  const wheelHandlerRef = useRef(handleWheel);
  useEffect(() => {
    wheelHandlerRef.current = handleWheel;
  });
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => wheelHandlerRef.current(e);
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const handleScrollerPointerDown = (e: React.PointerEvent) => {
    if (!onShiftDays || e.pointerType === 'mouse') return;
    swipeRef.current = { pointerId: e.pointerId, x0: e.clientX, y0: e.clientY, axis: null };
  };
  const handleScrollerPointerMove = (e: React.PointerEvent) => {
    const s = swipeRef.current;
    if (!s || s.pointerId !== e.pointerId) return;
    const g = gestureRef.current;
    if (g && g.kind !== 'pending' && g.kind !== 'create-pending') {
      swipeRef.current = null; // a block drag / new slot owns this pointer
      return;
    }
    const dx = e.clientX - s.x0;
    const dy = e.clientY - s.y0;
    if (s.axis == null) {
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        s.axis = 'x';
        cancelPending();
      } else if (Math.abs(dy) > 10) {
        s.axis = 'y';
      }
    }
    if (s.axis === 'x') setOffset(dx);
  };
  const handleScrollerPointerEnd = (e: React.PointerEvent) => {
    const s = swipeRef.current;
    if (!s || s.pointerId !== e.pointerId) return;
    swipeRef.current = null;
    if (s.axis === 'x') settle(offsetRef.current);
  };

  // ---- move / resize / create --------------------------------------------

  const cancelPending = () => {
    const g = gestureRef.current;
    if (g && (g.kind === 'pending' || g.kind === 'create-pending')) {
      if (g.holdTimer != null) window.clearTimeout(g.holdTimer);
      gestureRef.current = null;
    }
  };

  const activate = (kind: ActiveKind) => {
    const g = gestureRef.current;
    if (!g) return;
    if (g.holdTimer != null) window.clearTimeout(g.holdTimer);
    g.holdTimer = null;
    g.kind = kind;
    try {
      g.el.setPointerCapture(g.pointerId);
    } catch {
      // pointer already gone
    }
    showPreview({
      taskId: g.task?.taskId ?? null,
      col: g.origCol,
      start: g.origStart,
      duration: g.origDuration,
    });
  };

  // Own tasks, and timed events of another calendar the account can edit.
  // Meeting-calendar meetings follow their calendar (synced), so they stay put.
  const isEditable = (task: Task, renderCol: number) =>
    !!onChangeTime &&
    !isDrawnAtActual(task) &&
    (task.external
      ? task.external.writable && !isAllDayMeeting(task)
      : task.source !== TaskSource.Meeting) &&
    renderCol - peek >= 0 &&
    renderCol - peek < n;

  const beginGesture = (
    e: React.PointerEvent<HTMLElement>,
    g: Omit<Gesture, 'el' | 'pointerId' | 'pointerType' | 'x0' | 'y0' | 'holdTimer'>,
  ) => {
    gestureRef.current = {
      ...g,
      el: e.currentTarget,
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      x0: e.clientX,
      y0: e.clientY,
      holdTimer: null,
    };
  };

  const handleBlockPointerDown = (
    e: React.PointerEvent<HTMLElement>,
    task: Task,
    renderCol: number,
  ) => {
    if (e.button === 0) releaseTextFocus();
    if (e.button !== 0 || e.shiftKey || !isEditable(task, renderCol)) return;
    // Mouse: no text selection / native drag while dragging a block.
    if (e.pointerType === 'mouse') e.preventDefault();
    const edge = (e.target as HTMLElement).dataset.edge as 'top' | 'bottom' | undefined;
    beginGesture(e, {
      kind: 'pending',
      task,
      origCol: renderCol - peek,
      origStart: minutesOfDay(task.scheduledStartTime),
      origDuration: task.estimateMinutes,
    });
    if (edge) {
      activate(edge === 'top' ? 'resize-top' : 'resize-bottom');
      return;
    }
    if (e.pointerType === 'mouse') {
      // Keep the pointer from the start: a short block (15 min ≈ 9px) is left
      // within the first few pixels of a drag, and without capture those moves
      // went to the grid behind it, so the drag never started.
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // pointer already gone
      }
    } else {
      gestureRef.current!.holdTimer = window.setTimeout(() => activate('move'), TOUCH_HOLD_MS);
    }
  };

  const handleColumnPointerDown = (e: React.PointerEvent<HTMLElement>, renderCol: number) => {
    if (e.button !== 0) return;
    const marqueeKey = e.shiftKey && e.pointerType === 'mouse';
    const onBlock = !!(e.target as HTMLElement).closest('[data-block]');
    // A block handles its own press — except Shift, which may start a marquee from it.
    if (onBlock && !marqueeKey) return;
    releaseTextFocus();
    const col = renderCol - peek;
    if (col < 0 || col >= n) return;
    if (marqueeKey && onBlock) {
      // Not yet a marquee: let go without dragging and it's a Shift+click on
      // the block (its onClick adds / removes it). No pointer capture until
      // then, so that click still reaches the block.
      e.preventDefault();
      beginGesture(e, {
        kind: 'marquee-pending',
        task: null,
        origCol: col,
        origStart: 0,
        origDuration: 0,
      });
      return;
    }
    if (marqueeKey) {
      // Shift + drag: draw a rectangle; every block it touches gets selected.
      e.preventDefault();
      beginGesture(e, { kind: 'marquee', task: null, origCol: col, origStart: 0, origDuration: 0 });
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // pointer already gone
      }
      setMarquee({ x0: e.clientX, y0: e.clientY, x1: e.clientX, y1: e.clientY });
      return;
    }
    if (!onCreate) return;
    if (e.pointerType === 'mouse') e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const start = clamp(
      floorSnap(((e.clientY - rect.top) / HOUR_HEIGHT_PX) * 60),
      0,
      DAY_MINUTES - SNAP_MINUTES,
    );
    beginGesture(e, {
      kind: 'create-pending',
      task: null,
      origCol: col,
      origStart: start,
      origDuration: SNAP_MINUTES,
    });
    if (e.pointerType !== 'mouse') {
      gestureRef.current!.holdTimer = window.setTimeout(() => activate('create'), TOUCH_HOLD_MS);
    }
  };

  // Block events bubble to their column too — only the element that started
  // the gesture handles it.
  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const g = gestureRef.current;
    if (!g || g.pointerId !== e.pointerId || g.el !== e.currentTarget) return;
    const dx = e.clientX - g.x0;
    const dy = e.clientY - g.y0;
    if (g.kind === 'marquee-pending') {
      if (Math.hypot(dx, dy) < MARQUEE_START_PX) return;
      g.kind = 'marquee';
      try {
        g.el.setPointerCapture(g.pointerId);
      } catch {
        // pointer already gone
      }
    }
    if (g.kind === 'marquee') {
      const m = { x0: g.x0, y0: g.y0, x1: e.clientX, y1: e.clientY };
      setMarquee(m);
      setMulti(blocksIn(m));
      const scroller = scrollRef.current;
      if (scroller) {
        const r = scroller.getBoundingClientRect();
        if (e.clientY < r.top + AUTOSCROLL_EDGE_PX) scroller.scrollTop -= 8;
        else if (e.clientY > r.bottom - AUTOSCROLL_EDGE_PX) scroller.scrollTop += 8;
      }
      return;
    }
    if (g.kind === 'pending' || g.kind === 'create-pending') {
      if (g.pointerType !== 'mouse') {
        if (Math.hypot(dx, dy) > 8) cancelPending(); // it's a scroll or swipe
        return;
      }
      if (Math.hypot(dx, dy) < MOUSE_DRAG_THRESHOLD_PX) return;
      activate(g.kind === 'pending' ? 'move' : 'create');
    }
    e.preventDefault();

    // Keep the grid scrolling while dragging near its top/bottom edge.
    const scroller = scrollRef.current;
    if (scroller) {
      const r = scroller.getBoundingClientRect();
      if (e.clientY < r.top + AUTOSCROLL_EDGE_PX) scroller.scrollTop -= 8;
      else if (e.clientY > r.bottom - AUTOSCROLL_EDGE_PX) scroller.scrollTop += 8;
    }

    const deltaMin = snap((dy / HOUR_HEIGHT_PX) * 60);
    const end = g.origStart + g.origDuration;
    let { origCol: col, origStart: start, origDuration: duration } = g;
    if (g.kind === 'move') {
      col = clamp(g.origCol + Math.round(dx / columnWidth()), 0, n - 1);
      start = clamp(g.origStart + deltaMin, 0, DAY_MINUTES - duration);
    } else if (g.kind === 'resize-top') {
      // A calendar event already longer than a task's 8h cap keeps its own length as the cap.
      const maxDuration = Math.max(MAX_DURATION, g.origDuration);
      start = clamp(g.origStart + deltaMin, Math.max(0, end - maxDuration), end - MIN_DURATION);
      duration = end - start;
    } else if (g.kind === 'resize-bottom') {
      duration = clamp(
        g.origDuration + deltaMin,
        MIN_DURATION,
        Math.min(Math.max(MAX_DURATION, g.origDuration), DAY_MINUTES - start),
      );
    } else {
      // create: from the pressed 15-minute cell to the one under the pointer, either direction
      const anchor = g.origStart;
      const colTop = g.el.getBoundingClientRect().top;
      const current = clamp(
        floorSnap(((e.clientY - colTop) / HOUR_HEIGHT_PX) * 60),
        0,
        DAY_MINUTES - SNAP_MINUTES,
      );
      start = Math.min(anchor, current);
      duration = clamp(
        Math.max(anchor, current) + SNAP_MINUTES - start,
        MIN_DURATION,
        MAX_DURATION,
      );
    }
    const group =
      g.kind === 'move' &&
      g.task &&
      multiRef.current.size > 1 &&
      multiRef.current.has(g.task.taskId)
        ? { dCol: col - g.origCol, dMin: start - g.origStart }
        : undefined;
    showPreview({ taskId: g.task?.taskId ?? null, col, start, duration, group });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLElement>) => {
    const g = gestureRef.current;
    if (!g || g.pointerId !== e.pointerId || g.el !== e.currentTarget) return;
    if (g.holdTimer != null) window.clearTimeout(g.holdTimer);
    gestureRef.current = null;
    // A plain click / Shift+click on a block — handled by its onClick.
    if (g.kind === 'pending' || g.kind === 'marquee-pending') return;
    if (g.kind === 'marquee') {
      setMarquee(null);
      const ids = multiRef.current;
      if (ids.size === 1) {
        // Just one: an ordinary selection, with its detail panel.
        const id = [...ids][0]!;
        const task = tasks.find((t) => t.taskId === id);
        const el = blockElement(id);
        setMulti(new Set());
        if (task) onSelectTask?.(task, el?.getBoundingClientRect() ?? null);
      } else if (ids.size > 1) {
        onSelectTask?.(null, null);
      }
      return;
    }
    if (g.kind === 'create-pending') {
      // A plain click on empty grid: clear a selection first, otherwise create.
      if (multiRef.current.size > 0) {
        setMulti(new Set());
      } else if (selectedTaskId) {
        onSelectTask?.(null, null);
      } else {
        const start = Math.min(g.origStart, DAY_MINUTES - CLICK_CREATE_MINUTES);
        onCreate?.({
          startTime: dateAtMinutes(dates[g.origCol]!, start),
          estimateMinutes: CLICK_CREATE_MINUTES,
        });
      }
      return;
    }
    suppressClickRef.current = true;
    const p = previewRef.current;
    showPreview(null);
    if (!p) return;
    if (g.kind === 'create') {
      onCreate?.({ startTime: dateAtMinutes(dates[p.col]!, p.start), estimateMinutes: p.duration });
      return;
    }
    const changed = p.col !== g.origCol || p.start !== g.origStart || p.duration !== g.origDuration;
    if (changed && g.task && p.group) {
      // Several selected: every movable one shifts by the same days / minutes.
      for (const t of groupMembers(multiRef.current)) {
        const start = clamp(
          minutesOfDay(t.scheduledStartTime) + p.group.dMin,
          0,
          DAY_MINUTES - t.estimateMinutes,
        );
        onChangeTime?.(
          t,
          dateAtMinutes(addDays(t.scheduledStartTime, p.group.dCol), start),
          t.estimateMinutes,
        );
      }
      return;
    }
    if (changed && g.task) {
      onChangeTime?.(g.task, dateAtMinutes(dates[p.col]!, p.start), p.duration);
    }
  };

  // ---- multi-selection ---------------------------------------------------

  const blockElement = (taskId: string) =>
    clipRef.current?.querySelector<HTMLElement>(`[data-task-id="${CSS.escape(taskId)}"]`) ?? null;

  /** Blocks whose on-screen box touches the rectangle. */
  const blocksIn = (m: Marquee): Set<string> => {
    const left = Math.min(m.x0, m.x1);
    const right = Math.max(m.x0, m.x1);
    const top = Math.min(m.y0, m.y1);
    const bottom = Math.max(m.y0, m.y1);
    const hits = new Set<string>();
    clipRef.current?.querySelectorAll<HTMLElement>('[data-task-id]').forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.right >= left && r.left <= right && r.bottom >= top && r.top <= bottom) {
        hits.add(el.dataset.taskId!);
      }
    });
    return hits;
  };

  /** Selected tasks that can be moved (own tasks, editable calendar events). */
  const groupMembers = (ids: ReadonlySet<string>) =>
    tasks.filter(
      (t) =>
        ids.has(t.taskId) &&
        !isAllDayMeeting(t) &&
        !isDrawnAtActual(t) &&
        (t.external ? t.external.writable : t.source !== TaskSource.Meeting),
    );

  const deleteSelected = () => {
    const own = deletableOf(tasks, multiRef.current);
    if (own.length > 0) onDeleteTasks?.(own);
    setMulti(new Set());
  };

  const handlePointerCancel = () => {
    const g = gestureRef.current;
    if (g?.holdTimer != null) window.clearTimeout(g.holdTimer);
    gestureRef.current = null;
    showPreview(null);
  };

  const handleBlockClick = (e: React.MouseEvent<HTMLElement>, task: Task) => {
    e.stopPropagation();
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    if (e.shiftKey) {
      // Shift + click adds / removes a block (the plain selection joins in).
      const next = new Set(multiRef.current);
      if (next.size === 0 && selectedTaskId) next.add(selectedTaskId);
      if (next.has(task.taskId)) next.delete(task.taskId);
      else next.add(task.taskId);
      if (next.size >= 2) {
        setMulti(next);
        onSelectTask?.(null, null);
      } else {
        setMulti(new Set());
        const only = tasks.find((t) => next.has(t.taskId)) ?? null;
        onSelectTask?.(
          only,
          only ? (blockElement(only.taskId)?.getBoundingClientRect() ?? null) : null,
        );
      }
      return;
    }
    if (multiRef.current.size > 0) setMulti(new Set());
    onSelectTask?.(task, e.currentTarget.getBoundingClientRect());
  };

  // ---- rendering ---------------------------------------------------------

  const renderLen = renderDates.length;
  const trackStyle: React.CSSProperties = {
    width: `${(renderLen / n) * 100}%`,
    transform: `translateX(calc(${(-peek * 100) / renderLen}% + ${offsetPx}px))`,
    transition: snapping ? 'transform 180ms ease-out' : 'none',
  };

  const gutter = (label: ReactNode, extra?: string) => (
    <span
      className={cn('flex-shrink-0 pr-1.5 text-right text-muted-foreground', extra)}
      style={{ width: `${GUTTER_PX}px` }}
    >
      {label}
    </span>
  );

  const previewTask = preview?.taskId ? tasks.find((t) => t.taskId === preview.taskId) : null;

  /** While several selected tasks move: where the others (not the one under the pointer) land in a column. */
  const groupGhosts = (col: number) => {
    const g = preview?.group;
    if (!g || col < 0 || col >= dates.length) return [];
    const key = dayKeyOf(dates[col]!);
    return groupMembers(multiIds)
      .filter((t) => t.taskId !== preview.taskId)
      .filter((t) => dayKeyOf(addDays(t.scheduledStartTime, g.dCol)) === key)
      .map((t) => ({
        task: t,
        start: clamp(
          minutesOfDay(t.scheduledStartTime) + g.dMin,
          0,
          DAY_MINUTES - t.estimateMinutes,
        ),
      }));
  };
  const selectedCount = multiIds.size;
  const draftKey = draft ? dayKeyOf(draft.startTime) : null;

  return (
    <div className="flex h-full min-h-0 select-none flex-col">
      {showDayHeader ? (
        <div className="flex h-[22px] flex-shrink-0 items-center border-b border-[#222222]">
          {gutter('JST', 'text-[9px]')}
          <div className="min-w-0 flex-1 overflow-hidden">
            <div className="flex" style={trackStyle}>
              {columns.map((c) => (
                <div key={c.key} className="flex flex-1 items-center justify-center gap-1">
                  <span className="text-[12px] text-foreground">
                    {WEEKDAY_JA[jstIsoDayOfWeek(c.date) % 7]}
                  </span>
                  <span
                    className={cn(
                      'flex h-[17.5px] min-w-[19.5px] items-center justify-center rounded px-[3px] text-[12px] tabular-nums',
                      c.key === todayKey ? 'bg-[#df6057] text-white' : 'text-foreground',
                    )}
                  >
                    {formatJst(c.date, 'd')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      <div className="flex min-h-[22px] flex-shrink-0 border-b border-[#222222]">
        {gutter('終日', 'pt-1 text-[9.5px]')}
        <div className="min-w-0 flex-1 overflow-hidden">
          <div className="flex h-full" style={trackStyle}>
            {columns.map((c) => (
              <div
                key={c.key}
                className="flex min-w-0 flex-1 flex-col gap-[2.5px] border-l border-[#222222] px-[2px] py-[2.5px]"
              >
                {c.allDay.map((t) => {
                  const tone = eventTone(t);
                  const selected = t.taskId === selectedTaskId;
                  return (
                    <button
                      key={t.taskId}
                      type="button"
                      onClick={(e) => handleBlockClick(e, t)}
                      className="relative flex h-[18px] items-center overflow-hidden rounded pl-2 pr-1.5 text-left"
                      style={{ background: selected ? tone.bar : tone.fill }}
                    >
                      <span
                        aria-hidden
                        className="absolute inset-y-0 left-0 w-[3.5px]"
                        style={{ background: tone.bar }}
                      />
                      <span
                        className="flex min-w-0 items-center text-[10.5px] font-medium"
                        style={{ color: selected ? tone.selectedText : tone.title }}
                      >
                        {t.notion ? (
                          <NotionStatusIcon status={t.notion.status} className="mr-1" />
                        ) : null}
                        <span className="truncate">{t.taskName}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="relative min-h-0 flex-1">
        <div
          ref={scrollRef}
          className="absolute inset-0 overflow-y-auto overscroll-x-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          style={{ touchAction: 'pan-y' }}
          onPointerDown={handleScrollerPointerDown}
          onPointerMove={handleScrollerPointerMove}
          onPointerUp={handleScrollerPointerEnd}
          onPointerCancel={handleScrollerPointerEnd}
        >
          <div className="relative flex" style={{ height: `${DAY_HEIGHT_PX}px` }}>
            {/* 時刻ラベル */}
            <div className="relative flex-shrink-0" style={{ width: `${GUTTER_PX}px` }} aria-hidden>
              {Array.from({ length: 23 }, (_, i) => i + 1).map((h) => (
                <span
                  key={h}
                  className="absolute left-0 pr-1.5 text-right text-[9px] leading-3 tabular-nums text-muted-foreground"
                  style={{ top: `${h * HOUR_HEIGHT_PX - 6}px`, width: `${GUTTER_PX - 4}px` }}
                >
                  {String(h).padStart(2, '0')}:00
                </span>
              ))}
              {todayVisible ? (
                <span
                  className="absolute z-10 flex h-[14.5px] w-[32.5px] -translate-y-1/2 items-center justify-center rounded bg-[#df6057] text-[9.5px] tabular-nums text-white"
                  style={{ top: `${nowTop}px`, left: `${GUTTER_PX - 34}px` }}
                >
                  {formatJst(now, 'HH:mm')}
                </span>
              ) : null}
            </div>

            <div ref={clipRef} className="relative min-w-0 flex-1 overflow-hidden">
              {/* 時間の罫線 */}
              {Array.from({ length: 24 }, (_, h) => (
                <div
                  key={h}
                  aria-hidden
                  className="pointer-events-none absolute inset-x-0 border-t border-[#222222]"
                  style={{ top: `${h * HOUR_HEIGHT_PX}px` }}
                />
              ))}

              <div className="absolute inset-y-0 left-0 flex" style={trackStyle}>
                {columns.map((c, renderCol) => {
                  const col = renderCol - peek;
                  return (
                    <div
                      key={c.key}
                      className={cn(
                        'relative min-w-0 flex-1 border-l border-[#222222]',
                        onCreate && 'cursor-cell',
                      )}
                      onPointerDown={(e) => handleColumnPointerDown(e, renderCol)}
                      onPointerMove={handlePointerMove}
                      onPointerUp={handlePointerUp}
                      onPointerCancel={handlePointerCancel}
                    >
                      <div className="absolute inset-y-0 left-[0.5px] right-1">
                        {c.positioned.map(
                          ({ task, top, height, leftFrac, widthFrac, nestLevel, stackOrder }) => (
                            <Block
                              key={task.taskId}
                              task={task}
                              top={top}
                              height={height}
                              leftFrac={leftFrac}
                              widthFrac={widthFrac}
                              nestLevel={nestLevel}
                              stackOrder={stackOrder}
                              now={now}
                              selected={task.taskId === selectedTaskId || multiIds.has(task.taskId)}
                              editable={isEditable(task, renderCol)}
                              dimmedForDrag={
                                !!preview &&
                                (preview.taskId === task.taskId ||
                                  (!!preview.group && multiIds.has(task.taskId)))
                              }
                              onPointerDown={(e) => handleBlockPointerDown(e, task, renderCol)}
                              onPointerMove={handlePointerMove}
                              onPointerUp={handlePointerUp}
                              onPointerCancel={handlePointerCancel}
                              onClick={(e) => handleBlockClick(e, task)}
                            />
                          ),
                        )}
                        {preview && preview.col === col ? (
                          <Ghost
                            tone={previewTask ? eventTone(previewTask) : NEW_TONE}
                            title={previewTask?.taskName ?? '新規タスク'}
                            start={preview.start}
                            duration={preview.duration}
                          />
                        ) : null}
                        {preview?.group
                          ? groupGhosts(col).map((gh) => (
                              <Ghost
                                key={gh.task.taskId}
                                tone={eventTone(gh.task)}
                                title={gh.task.taskName}
                                start={gh.start}
                                duration={gh.task.estimateMinutes}
                              />
                            ))
                          : null}
                        {!preview && draft && draftKey === c.key ? (
                          <Ghost
                            tone={NEW_TONE}
                            title={draft.taskName?.trim() || '新規タスク'}
                            start={minutesOfDay(draft.startTime)}
                            duration={draft.estimateMinutes}
                            draft
                          />
                        ) : null}
                      </div>

                      {c.key === todayKey ? (
                        <div
                          aria-hidden
                          className="pointer-events-none absolute inset-x-0 z-10"
                          style={{ top: `${nowTop}px` }}
                        >
                          <div className="absolute inset-x-0 border-t border-[#c8564e]" />
                          <span className="absolute -left-px h-[9px] w-0.5 -translate-y-1/2 rounded-sm bg-[#df6057]" />
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
      {marquee ? (
        <div
          aria-hidden
          className="pointer-events-none fixed z-40 rounded-[3px] border border-[#2783de] bg-[#2783de]/15"
          style={{
            left: Math.min(marquee.x0, marquee.x1),
            top: Math.min(marquee.y0, marquee.y1),
            width: Math.abs(marquee.x1 - marquee.x0),
            height: Math.abs(marquee.y1 - marquee.y0),
          }}
        />
      ) : null}
      {selectedCount >= 2 ? (
        <div
          role="toolbar"
          aria-label="複数選択"
          className="fixed left-1/2 z-40 flex -translate-x-1/2 items-center gap-1 rounded-md border border-[#333333] bg-[#252525] py-1 pl-3 pr-1 text-[11px] text-[#d4d4d4] shadow-[0_6px_18px_rgba(0,0,0,0.5)]"
          style={{ bottom: `calc(env(safe-area-inset-bottom) + ${NAV_HEIGHT_PX + 12}px)` }}
        >
          <span className="mr-1 tabular-nums">{selectedCount}件を選択中</span>
          {onDeleteTasks ? (
            <button
              type="button"
              className="rounded px-2 py-0.5 text-[#e5736b] hover:bg-[#2f2f2f]"
              onClick={() => deleteSelected()}
            >
              削除
            </button>
          ) : null}
          <button
            type="button"
            className="rounded px-2 py-0.5 hover:bg-[#2f2f2f]"
            onClick={() => setMulti(new Set())}
          >
            解除
          </button>
        </div>
      ) : notice ? (
        <div
          role="status"
          className="pointer-events-none fixed left-1/2 z-40 -translate-x-1/2 rounded-md border border-[#333333] bg-[#252525] px-3 py-1 text-[11px] text-[#d4d4d4] shadow-[0_6px_18px_rgba(0,0,0,0.5)]"
          style={{ bottom: `calc(env(safe-area-inset-bottom) + ${NAV_HEIGHT_PX + 12}px)` }}
        >
          {notice}
        </div>
      ) : shiftHeld ? (
        <div
          role="status"
          className="pointer-events-none fixed left-1/2 z-40 -translate-x-1/2 rounded-md border border-[#333333] bg-[#252525] px-3 py-1 text-[11px] text-[#d4d4d4] shadow-[0_6px_18px_rgba(0,0,0,0.5)]"
          style={{ bottom: `calc(env(safe-area-inset-bottom) + ${NAV_HEIGHT_PX + 12}px)` }}
        >
          ドラッグして複数のイベントを選択できます
        </div>
      ) : null}
    </div>
  );
}

/**
 * A press on the timeline leaves a text field elsewhere (the checklist's
 * input, the detail panel's title). Its preventDefault would otherwise keep
 * the caret there, and Delete / Backspace on a selection would only edit
 * that field.
 */
function releaseTextFocus(): void {
  const el = document.activeElement;
  if (
    el instanceof HTMLElement &&
    (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))
  ) {
    el.blur();
  }
}

/**
 * Of several selected, the ones Delete removes: own tasks, and events of
 * other Google calendars the account may edit (not the meeting calendar's,
 * which TaskDB keeps in step with the meeting calendar).
 */
function deletableOf(tasks: Task[], ids: ReadonlySet<string>): Task[] {
  return tasks.filter(
    (t) =>
      ids.has(t.taskId) && (t.external ? t.external.writable : t.source !== TaskSource.Meeting),
  );
}

/** A slot being drawn / waiting for its form: same gray as a not-started task. */
const NEW_TONE = EVENT_TONES.notStarted;

interface BlockProps {
  task: Task;
  top: number;
  height: number;
  leftFrac: number;
  widthFrac: number;
  nestLevel: number;
  stackOrder: number;
  now: Date;
  selected: boolean;
  editable: boolean;
  dimmedForDrag: boolean;
  onPointerDown: (e: React.PointerEvent<HTMLElement>) => void;
  onPointerMove: (e: React.PointerEvent<HTMLElement>) => void;
  onPointerUp: (e: React.PointerEvent<HTMLElement>) => void;
  onPointerCancel: () => void;
  onClick: (e: React.MouseEvent<HTMLElement>) => void;
}

function Block({
  task,
  top,
  height,
  leftFrac,
  widthFrac,
  nestLevel,
  stackOrder,
  now,
  selected,
  editable,
  dimmedForDrag,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
  onClick,
}: BlockProps) {
  const tone = eventTone(task);
  const blockHeight = height - BLOCK_GAP_PX;
  // Too short for two 5px resize bands plus a place to grab for moving.
  const short = blockHeight < SHORT_BLOCK_PX;
  const twoLine =
    task.scheduledEndTime.getTime() - task.scheduledStartTime.getTime() >=
    TWO_LINE_MIN_MINUTES * 60_000;
  const textOpacity = isPastEvent(task, now) && !selected ? PAST_TEXT_OPACITY : 1;
  const start = formatJst(task.scheduledStartTime, 'HH:mm');
  const range = `${start}–${formatJst(task.scheduledEndTime, 'HH:mm')}`;
  const titleColor = selected ? tone.selectedText : tone.title;
  const subColor = selected ? tone.selectedText : tone.sub;
  // A tall enough block shows as much of the title as fits (wrapped), with the time below it.
  const titleLines = Math.max(
    1,
    Math.floor((blockHeight - TITLE_TOP_PX - TIME_LINE_PX) / TITLE_LINE_PX),
  );
  const chip = (
    <>
      {task.notion ? (
        <NotionStatusIcon
          status={task.notion.status}
          className="mr-1 inline-block align-[-1.5px]"
        />
      ) : null}
      {task.category ? <CategoryChip name={task.category} className="mr-1" /> : null}
    </>
  );

  return (
    <div
      data-block
      data-task-id={task.taskId}
      role="button"
      tabIndex={0}
      aria-label={`${task.taskName} ${range}`}
      aria-pressed={selected}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick(e as unknown as React.MouseEvent<HTMLElement>);
        }
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      className={cn(
        'absolute select-none overflow-hidden rounded text-left outline-none focus-visible:ring-1 focus-visible:ring-white/60',
        editable ? 'cursor-pointer touch-manipulation' : 'cursor-default',
      )}
      style={{
        top: `${top + 0.5}px`,
        height: `${blockHeight}px`,
        // Nested events are indented per level; within that, side-by-side
        // events overlap (see layoutDayTimeline).
        left: `calc(${nestLevel * NEST_INDENT_PX}px + (100% - ${nestLevel * NEST_INDENT_PX}px) * ${leftFrac})`,
        width: `calc((100% - ${nestLevel * NEST_INDENT_PX}px) * ${widthFrac})`,
        zIndex: selected ? 50 : stackOrder,
        // Anything drawn over another event gets a hairline of background
        // around it, so the two read as separate blocks.
        boxShadow: selected
          ? '0 2px 10px rgba(0,0,0,0.5)'
          : stackOrder > 0
            ? '0 0 0 1px #191919'
            : undefined,
        background: selected ? tone.bar : tone.fill,
        opacity: dimmedForDrag ? 0.35 : 1,
      }}
    >
      <span
        aria-hidden
        className="absolute inset-y-0 left-0 w-[3.5px]"
        style={{ background: tone.bar }}
      />
      {twoLine ? (
        <span className="block pl-2 pr-1.5 pt-[2.5px]" style={{ opacity: textOpacity }}>
          <span
            className="overflow-hidden text-[10.5px] font-medium leading-[13px] [overflow-wrap:anywhere]"
            style={{
              color: titleColor,
              display: '-webkit-box',
              WebkitBoxOrient: 'vertical',
              WebkitLineClamp: titleLines,
            }}
          >
            {chip}
            {task.taskName}
          </span>
          <span
            className="block truncate text-[9.5px] leading-3 tabular-nums"
            style={{ color: subColor }}
          >
            {range}
          </span>
        </span>
      ) : (
        <span
          className="flex min-w-0 items-center pl-2 pr-1.5 text-[10.5px] font-medium"
          style={{ opacity: textOpacity, color: titleColor, height: `${blockHeight}px` }}
        >
          {chip}
          <span className="truncate">
            {task.taskName}{' '}
            <span className="text-[9.5px] font-normal tabular-nums" style={{ color: subColor }}>
              {start}
            </span>
          </span>
        </span>
      )}
      {selected && editable ? (
        <>
          {/* 上下端：マウスは端にカーソルを合わせて長さ変更、タッチは丸いつまみ。
              短い予定（15分など）は上下の帯だけで全体が埋まり、どこを掴んでも
              長さ変更になって動かせなかったため、下端の細い帯だけにして中央を移動用に残す */}
          {short ? null : (
            <span data-edge="top" className="absolute inset-x-0 top-0 h-[5px] cursor-ns-resize" />
          )}
          <span
            data-edge="bottom"
            className={cn(
              'absolute inset-x-0 bottom-0 cursor-ns-resize',
              short ? 'h-[3px]' : 'h-[5px]',
            )}
          />
          <span
            data-edge="top"
            className="absolute right-3 top-0 hidden h-3 w-3 -translate-y-1/2 rounded-full border-2 border-white [@media(pointer:coarse)]:block"
            style={{ background: tone.bar }}
          />
          <span
            data-edge="bottom"
            className="absolute bottom-0 left-3 hidden h-3 w-3 translate-y-1/2 rounded-full border-2 border-white [@media(pointer:coarse)]:block"
            style={{ background: tone.bar }}
          />
        </>
      ) : null}
    </div>
  );
}

function Ghost({
  tone,
  title,
  start,
  duration,
  draft = false,
}: {
  tone: EventTone;
  title: string;
  start: number;
  duration: number;
  /** Marks the open draft's placeholder, which its side panel opens beside. */
  draft?: boolean;
}) {
  const top = (start / 60) * HOUR_HEIGHT_PX;
  const height = Math.max(MIN_BLOCK_HEIGHT_PX, (duration / 60) * HOUR_HEIGHT_PX);
  return (
    <div
      aria-hidden
      data-draft-ghost={draft ? '' : undefined}
      className="pointer-events-none absolute inset-x-0 z-20 overflow-hidden rounded shadow-[0_6px_18px_rgba(0,0,0,0.55)]"
      style={{ top: `${top + 0.5}px`, height: `${height - BLOCK_GAP_PX}px`, background: tone.bar }}
    >
      <span
        className="block truncate pl-2 pr-1.5 pt-[2px] text-[10.5px] font-medium leading-[13px]"
        style={{ color: tone.selectedText }}
      >
        {title}
      </span>
      <span
        className="block pl-2 text-[9.5px] leading-3 tabular-nums"
        style={{ color: tone.selectedText }}
      >
        {formatMinutes(start)}–{formatMinutes(start + duration)}・{duration}分
      </span>
    </div>
  );
}
