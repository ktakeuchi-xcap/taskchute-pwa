import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { TaskStatus, type Task, type TaskInput } from '@/features/tasks/types';
import { resetPendingEdits, withPendingTaskEdits } from '@/features/tasks/pendingEdits';
import { TASKS_QUERY_KEY } from './useTasks';

// A repository whose writes finish only when the test says so.
const pending: { taskId: string; resolve: () => void; reject: (e: Error) => void }[] = [];
const repo = {
  updateTask: vi.fn(
    (taskId: string, _input: TaskInput) =>
      new Promise<Task>((resolve, reject) => {
        pending.push({ taskId, resolve: () => resolve({} as Task), reject });
      }),
  ),
};
vi.mock('./useTaskRepository', () => ({ useTaskRepository: () => repo }));

const { useUpdateTask } = await import('./useTaskMutations');

const at = (h: number) => new Date(`2026-12-23T${String(h).padStart(2, '0')}:00:00+09:00`);
const task = (taskId: string, h: number): Task => ({
  taskId,
  taskName: taskId,
  category: null,
  estimateMinutes: 30,
  scheduledStartTime: at(h),
  scheduledEndTime: new Date(at(h).getTime() + 30 * 60_000),
  actualStartTime: null,
  actualEndTime: null,
  status: TaskStatus.NotStarted,
  calendarEventId: `e-${taskId}`,
  source: null,
  recurringEventId: null,
  countsTowardWorkload: true,
});
const move = (t: Task, h: number) => ({
  taskId: t.taskId,
  input: { taskName: t.taskName, estimateMinutes: 30, startTime: at(h) },
});
const startHour = (qc: QueryClient, id: string) =>
  qc
    .getQueryData<Task[]>(TASKS_QUERY_KEY)!
    .find((t) => t.taskId === id)!
    .scheduledStartTime.getTime();

function setup() {
  const qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const a = task('a', 10);
  const b = task('b', 11);
  qc.setQueryData(TASKS_QUERY_KEY, [a, b]);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(() => useUpdateTask(), { wrapper });
  return { qc, a, b, result };
}

afterEach(() => {
  pending.length = 0;
  resetPendingEdits();
});

describe('useUpdateTask with several moves in flight', () => {
  it('keeps every moved task in place when a read lands before all writes are done', async () => {
    const { qc, a, b, result } = setup();
    act(() => {
      result.current.mutate(move(a, 14));
      result.current.mutate(move(b, 15));
    });
    await waitFor(() => expect(pending).toHaveLength(2));
    // A read from before the writes (the server still has the old times).
    act(() => qc.setQueryData(TASKS_QUERY_KEY, withPendingTaskEdits([a, b])));
    expect(startHour(qc, 'a')).toBe(at(14).getTime());
    expect(startHour(qc, 'b')).toBe(at(15).getTime());
    // The first write finishes; the second is still pending — b must not jump back.
    await act(async () => pending[0]!.resolve());
    act(() =>
      qc.setQueryData(
        TASKS_QUERY_KEY,
        withPendingTaskEdits([{ ...a, scheduledStartTime: at(14) }, b]),
      ),
    );
    expect(startHour(qc, 'b')).toBe(at(15).getTime());
  });

  it('on a failed write restores only that task, not the others moved with it', async () => {
    const { qc, a, b, result } = setup();
    act(() => {
      result.current.mutate(move(a, 14));
      result.current.mutate(move(b, 15));
    });
    await waitFor(() => expect(pending).toHaveLength(2));
    await act(async () => pending[0]!.reject(new Error('boom')));
    await waitFor(() => expect(startHour(qc, 'a')).toBe(at(10).getTime()));
    expect(startHour(qc, 'b')).toBe(at(15).getTime());
  });
});
