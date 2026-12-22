import { jstMinutesOfDay } from '@/lib/time/jst';
import type { Task } from './types';

export interface PositionedTask {
  task: Task;
  /** Distance from the top of the day (0:00), in px. */
  top: number;
  /** Block height, in px. */
  height: number;
  /** 0-based column within its side-by-side group. */
  column: number;
  /** Number of columns its side-by-side group uses. */
  totalColumns: number;
  /** How many levels it is nested on top of earlier-starting events (0 = none). */
  nestLevel: number;
  /** Left edge / width as fractions of the space right of the nest indent. */
  leftFrac: number;
  widthFrac: number;
  /** Paint order: later columns and deeper nests are drawn on top. */
  stackOrder: number;
}

// A very short task would render as a sliver too thin to read — enforce a
// minimum visible height so a very short task still shows up as a block.
const MIN_BLOCK_HEIGHT_PX = 18;

/**
 * An event that starts at least this long after every event it overlaps is
 * drawn on top of them (nested, slightly indented, full width) instead of
 * squeezing in beside them — the earlier event's title stays readable above
 * it. Events starting closer together than this sit side by side.
 */
export const NEST_MIN_START_GAP_MINUTES = 30;

/** Side-by-side events overlap each other: each is this many columns wide (but never past the right edge). */
const SIDE_BY_SIDE_WIDTH_COLUMNS = 1.5;

/**
 * Lay out a day's tasks on a calendar-style time axis, the way the
 * calendar app the UI follows does it: vertical position/height come
 * straight from the scheduled start/end (JST minutes since midnight), and
 * overlapping events are arranged by how far apart they start —
 * - starting close together (< NEST_MIN_START_GAP_MINUTES): side by side,
 *   each 1.5 columns wide so they overlap (2 events: 0–75% and 50–100%);
 * - starting later than that: nested on top of the earlier one(s) at full
 *   width with an indent per level.
 * Back-to-back, non-overlapping events keep the full width.
 */
export function layoutDayTimeline(
  tasks: Task[],
  hourHeightPx: number,
  minBlockHeightPx: number = MIN_BLOCK_HEIGHT_PX,
): PositionedTask[] {
  const items = tasks
    .map((task) => {
      const start = jstMinutesOfDay(task.scheduledStartTime);
      const rawEnd = jstMinutesOfDay(task.scheduledEndTime);
      // Guard against zero/negative-duration rows (shouldn't normally occur
      // for non-all-day tasks, but a corrupt/edge-case row shouldn't collapse
      // to an invisible or negative-height block).
      const end = rawEnd > start ? rawEnd : start + Math.max(15, task.estimateMinutes || 15);
      return { task, start, end };
    })
    // Earlier first; for equal starts the longer one first (it sits left / underneath).
    .sort((a, b) => a.start - b.start || b.end - a.end);

  interface Group {
    level: number;
    /** End time of the latest event in each column. */
    columnEnds: number[];
  }
  interface Placed {
    item: (typeof items)[number];
    group: Group;
    column: number;
  }
  const placed: Placed[] = [];

  for (const item of items) {
    const active = placed.filter((p) => p.item.end > item.start);
    let group: Group;
    let column = 0;
    if (active.length === 0) {
      group = { level: 0, columnEnds: [] };
    } else {
      const close = active.filter((p) => item.start - p.item.start < NEST_MIN_START_GAP_MINUTES);
      if (close.length > 0) {
        // Join the side-by-side group of the most recent close starter.
        group = close[close.length - 1]!.group;
        column = group.columnEnds.findIndex((end) => end <= item.start);
        if (column === -1) column = group.columnEnds.length;
      } else {
        group = { level: Math.max(...active.map((p) => p.group.level)) + 1, columnEnds: [] };
      }
    }
    group.columnEnds[column] = item.end;
    placed.push({ item, group, column });
  }

  return placed.map(({ item, group, column }) => {
    const k = group.columnEnds.length;
    const leftFrac = column / k;
    const widthFrac = Math.min(1 - leftFrac, SIDE_BY_SIDE_WIDTH_COLUMNS / k);
    return {
      task: item.task,
      top: (item.start / 60) * hourHeightPx,
      height: Math.max(minBlockHeightPx, ((item.end - item.start) / 60) * hourHeightPx),
      column,
      totalColumns: k,
      nestLevel: group.level,
      leftFrac: k === 1 ? 0 : leftFrac,
      widthFrac: k === 1 ? 1 : widthFrac,
      stackOrder: group.level * 10 + column,
    };
  });
}
