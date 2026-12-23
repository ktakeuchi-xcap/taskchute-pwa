import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { TaskSource, TaskStatus, type Task } from '@/features/tasks/types';
import { flushPendingDeletes, usePendingDeleteStore } from '@/store/pendingDeleteStore';

const deleteTask = vi.fn();
const deleteEvent = vi.fn();
vi.mock('./useTaskMutations', () => ({ useDeleteTask: () => ({ mutate: deleteTask }) }));
vi.mock('@/features/calendars/useDeleteExternalEvent', async (orig) => ({
  ...(await orig<typeof import('@/features/calendars/useDeleteExternalEvent')>()),
  useDeleteExternalEvent: () => ({ mutate: deleteEvent }),
}));

const { useDeleteManyWithUndo } = await import('./useDeleteWithUndo');

const at = new Date('2026-12-23T10:00:00+09:00');
const own: Task = {
  taskId: 't1',
  taskName: '自分のタスク',
  category: null,
  estimateMinutes: 30,
  scheduledStartTime: at,
  scheduledEndTime: new Date(at.getTime() + 30 * 60_000),
  actualStartTime: null,
  actualEndTime: null,
  status: TaskStatus.NotStarted,
  calendarEventId: 'e1',
  source: null,
  recurringEventId: null,
  countsTowardWorkload: true,
};
const event = (day: string): Task => ({
  ...own,
  taskId: `ext:cal-a:ev9:${day}`,
  taskName: '予定',
  calendarEventId: 'ev9',
  source: TaskSource.Meeting,
  countsTowardWorkload: false,
  external: { calendarId: 'cal-a', calendarName: 'A', color: '#888888', writable: true },
});

afterEach(() => {
  flushPendingDeletes();
  deleteTask.mockClear();
  deleteEvent.mockClear();
});

describe('useDeleteManyWithUndo', () => {
  it('deletes own tasks from TaskDB and calendar events from their calendar, once each', () => {
    const { result } = renderHook(() => useDeleteManyWithUndo());
    const day1 = event('20261223');
    // An all-day event shown on two days is one event: deleted once.
    act(() => result.current([own, day1, event('20261224')]));
    expect(usePendingDeleteStore.getState().latest?.taskName).toBe('2件');
    expect(deleteTask).not.toHaveBeenCalled();
    act(() => flushPendingDeletes());
    expect(deleteTask).toHaveBeenCalledWith('t1');
    expect(deleteEvent).toHaveBeenCalledTimes(1);
    expect(deleteEvent).toHaveBeenCalledWith(day1);
  });

  it('sends nothing when undone', () => {
    const { result } = renderHook(() => useDeleteManyWithUndo());
    act(() => result.current([own, event('20261223')]));
    act(() => usePendingDeleteStore.getState().undo('t1'));
    act(() => flushPendingDeletes());
    expect(deleteTask).not.toHaveBeenCalled();
    expect(deleteEvent).not.toHaveBeenCalled();
  });
});
