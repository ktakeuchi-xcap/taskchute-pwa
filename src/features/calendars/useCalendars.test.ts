import { describe, expect, it } from 'vitest';
import { jstDate } from '@/lib/time/jst';
import { TaskSource, TaskStatus } from '@/features/tasks/types';
import { toDisplayTasks } from './useCalendars';

const cal = {
  id: 'cal-1',
  name: '個人',
  color: '#4285f4',
  primary: false,
  selected: true,
  writable: true,
};
const ev = {
  id: 'ev-1',
  summary: '打ち合わせ',
  colorId: null,
  selfResponseStatus: null,
  recurringEventId: null,
};

describe('toDisplayTasks', () => {
  it('shows an item done at its source (Notion 完了) as done, even before its time', () => {
    const start = jstDate(2026, 12, 22, 10, 0);
    const end = jstDate(2026, 12, 22, 11, 0);
    const [t] = toDisplayTasks(
      {
        ...ev,
        start,
        end,
        isAllDay: false,
        notion: { status: '完了', someday: false, url: null },
      },
      cal,
      jstDate(2026, 12, 22, 9),
    );
    expect(t!.status).toBe(TaskStatus.Done);
  });

  it('maps a timed event to a read-only, non-counting task with its calendar', () => {
    const start = jstDate(2026, 12, 22, 10, 0);
    const end = jstDate(2026, 12, 22, 11, 30);
    const [t] = toDisplayTasks(
      { ...ev, start, end, isAllDay: false },
      cal,
      jstDate(2026, 12, 22, 9),
    );
    expect(t).toMatchObject({
      taskId: 'ext:cal-1:ev-1',
      taskName: '打ち合わせ',
      estimateMinutes: 90,
      source: TaskSource.Meeting,
      status: TaskStatus.NotStarted,
      countsTowardWorkload: false,
      external: { calendarId: 'cal-1', calendarName: '個人', color: '#4285f4', writable: true },
    });
  });

  it('derives status from the clock like a meeting', () => {
    const start = jstDate(2026, 12, 22, 10, 0);
    const end = jstDate(2026, 12, 22, 11, 0);
    const [t] = toDisplayTasks(
      { ...ev, start, end, isAllDay: false },
      cal,
      jstDate(2026, 12, 22, 10, 30),
    );
    expect(t!.status).toBe(TaskStatus.InProgress);
  });

  it('splits a multi-day all-day event into one 終日 item per day', () => {
    // Google's all-day dates parse to UTC midnight; the end date is exclusive.
    const start = new Date('2026-12-22');
    const end = new Date('2026-12-25');
    const out = toDisplayTasks({ ...ev, start, end, isAllDay: true }, cal, new Date());
    expect(out.map((t) => t.taskId)).toEqual([
      'ext:cal-1:ev-1:20261222',
      'ext:cal-1:ev-1:20261223',
      'ext:cal-1:ev-1:20261224',
    ]);
    expect(out.every((t) => t.estimateMinutes === 0)).toBe(true);
  });

  it('gives an untitled event a placeholder name', () => {
    const start = jstDate(2026, 12, 22, 10, 0);
    const [t] = toDisplayTasks(
      { ...ev, summary: '', start, end: jstDate(2026, 12, 22, 10, 30), isAllDay: false },
      cal,
      new Date(),
    );
    expect(t!.taskName).toBe('（タイトルなし）');
  });
});
