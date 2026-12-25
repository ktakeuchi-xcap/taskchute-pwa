import { describe, expect, it } from 'vitest';
import { canMoveOnTimeline, drawnAtActual } from './timelineTimes';
import type { Task } from '@/features/tasks/types';

const at = (hh: number, mm = 0) => new Date(Date.UTC(2026, 11, 22, hh - 9, mm));
const base: Task = {
  taskId: 't1',
  taskName: '資料の修正',
  category: null,
  estimateMinutes: 60,
  scheduledStartTime: at(10),
  scheduledEndTime: at(11),
  actualStartTime: null,
  actualEndTime: null,
  status: 'Not Started',
  calendarEventId: 'e1',
  source: null,
  recurringEventId: null,
  countsTowardWorkload: true,
};

describe('drawnAtActual', () => {
  it('draws a done task at its actual start and end', () => {
    const done = {
      ...base,
      status: 'Done',
      actualStartTime: at(10, 20),
      actualEndTime: at(11, 5),
    } as Task;
    const shown = drawnAtActual(done);
    expect(shown.scheduledStartTime).toEqual(at(10, 20));
    expect(shown.scheduledEndTime).toEqual(at(11, 5));
  });

  it('keeps the plan for tasks not done or without a recorded end', () => {
    expect(drawnAtActual(base)).toBe(base);
    const running = { ...base, status: 'In Progress', actualStartTime: at(10, 20) } as Task;
    expect(drawnAtActual(running)).toBe(running);
    const noEnd = { ...base, status: 'Done', actualStartTime: at(10, 20) } as Task;
    expect(drawnAtActual(noEnd)).toBe(noEnd);
  });
});

describe('canMoveOnTimeline', () => {
  const ext = (writable: boolean) => ({
    calendarId: 'cal',
    calendarName: '予定',
    color: '#888888',
    writable,
  });
  // A past event of another calendar: shown as done, actual = its own time.
  const pastExternal: Task = {
    ...base,
    source: 'Meeting',
    status: 'Done',
    actualStartTime: at(10),
    actualEndTime: at(11),
    external: ext(true),
  };

  it('moves a past event of another calendar or Notion, when the account may edit it', () => {
    expect(canMoveOnTimeline(pastExternal)).toBe(true);
    expect(canMoveOnTimeline({ ...pastExternal, external: ext(false) })).toBe(false);
    // All-day: no time of day to move.
    expect(canMoveOnTimeline({ ...pastExternal, estimateMinutes: 0 })).toBe(false);
  });

  it('keeps own done tasks (drawn at their actual times) and synced meetings in place', () => {
    expect(canMoveOnTimeline(base)).toBe(true);
    expect(
      canMoveOnTimeline({
        ...base,
        status: 'Done',
        actualStartTime: at(10),
        actualEndTime: at(11),
      }),
    ).toBe(false);
    expect(canMoveOnTimeline({ ...base, source: 'Meeting' })).toBe(false);
  });
});
