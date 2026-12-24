import { afterEach, describe, expect, it } from 'vitest';
import type { CalendarEvent } from '@/lib/google/calendar';
import type { Task } from './types';
import {
  beginEventDelete,
  beginEventEdit,
  beginTaskEdit,
  editClock,
  endEventDelete,
  endEventEdit,
  endTaskEdit,
  withPendingTaskEdits,
  pendingEventEditCount,
  resetPendingEdits,
  withPendingEventEdits,
} from './pendingEdits';

const ev = (id: string): CalendarEvent => ({
  id,
  summary: id,
  start: new Date('2026-12-23T10:00:00+09:00'),
  end: new Date('2026-12-23T11:00:00+09:00'),
  colorId: null,
  isAllDay: false,
  selfResponseStatus: null,
  recurringEventId: null,
});

afterEach(() => resetPendingEdits());

describe('event deletes in flight', () => {
  it('keep the event off a fresh read until the delete settles', () => {
    const ticket = beginEventDelete('cal', 'a');
    expect(pendingEventEditCount('cal')).toBe(1);
    expect(withPendingEventEdits('cal', [ev('a'), ev('b')]).map((e) => e.id)).toEqual(['b']);
    // Same event id in another calendar is not affected.
    expect(withPendingEventEdits('other', [ev('a')]).map((e) => e.id)).toEqual(['a']);
    endEventDelete('cal', 'a', ticket);
    expect(pendingEventEditCount('cal')).toBe(0);
    expect(withPendingEventEdits('cal', [ev('a')]).map((e) => e.id)).toEqual(['a']);
  });
});

const at = (h: number) => new Date(`2026-12-23T${String(h).padStart(2, '0')}:00:00+09:00`);
const task = (id: string, h: number) =>
  ({ taskId: id, scheduledStartTime: at(h), scheduledEndTime: at(h + 1) }) as Task;
const startOf = (tasks: Task[], id: string) =>
  tasks.find((t) => t.taskId === id)!.scheduledStartTime.getTime();

describe('edits saved while a read was under way', () => {
  it('stay on a read that started before they were saved, and drop once a later read has them', () => {
    const ticket = beginTaskEdit('a', { scheduledStartTime: at(15), scheduledEndTime: at(16) });
    const readStartedAt = editClock(); // the 30s refetch starts, reading the sheet…
    endTaskEdit('a', ticket, true); // …the move lands meanwhile…
    // …and the read returns the old row: the move must stay.
    const stale = [task('a', 10)];
    expect(
      new Date(withPendingTaskEdits(stale, readStartedAt)[0]!.scheduledStartTime).getTime(),
    ).toBe(at(15).getTime());
    // A read started after the save has the new row; the overlay is dropped.
    const laterRead = editClock();
    const fresh = [task('a', 15)];
    expect(withPendingTaskEdits(fresh, laterRead)).toBe(fresh);
    expect(withPendingTaskEdits(stale, readStartedAt)).toBe(stale);
  });

  it('are not kept when the save failed (the task goes back)', () => {
    const ticket = beginTaskEdit('a', { scheduledStartTime: at(15) });
    const readStartedAt = editClock();
    endTaskEdit('a', ticket, false);
    const stale = [task('a', 10)];
    expect(withPendingTaskEdits(stale, readStartedAt)).toBe(stale);
  });

  it('keep several tasks moved together where they were put, while others are still saving', () => {
    const tA = beginTaskEdit('a', { scheduledStartTime: at(15) });
    const tB = beginTaskEdit('b', { scheduledStartTime: at(16) });
    const readStartedAt = editClock();
    endTaskEdit('a', tA, true);
    const read = withPendingTaskEdits([task('a', 10), task('b', 11)], readStartedAt);
    expect(startOf(read, 'a')).toBe(at(15).getTime());
    expect(startOf(read, 'b')).toBe(at(16).getTime());
    endTaskEdit('b', tB, true);
  });

  it('a read without a start time applies only edits still in flight', () => {
    const ticket = beginTaskEdit('a', { scheduledStartTime: at(15) });
    endTaskEdit('a', ticket, true);
    const read = [task('a', 15)];
    expect(withPendingTaskEdits(read)).toBe(read);
  });

  it('cover calendar events and deletes the same way', () => {
    const tEdit = beginEventEdit('cal', 'a', { summary: '新' });
    const tDel = beginEventDelete('cal', 'b');
    const readStartedAt = editClock();
    endEventEdit('cal', 'a', tEdit, true);
    endEventDelete('cal', 'b', tDel, true);
    const out = withPendingEventEdits('cal', [ev('a'), ev('b')], readStartedAt);
    expect(out.map((e) => [e.id, e.summary])).toEqual([['a', '新']]);
  });
});
