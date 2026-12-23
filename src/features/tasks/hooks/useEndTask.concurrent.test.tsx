import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { TaskStatus, type Task } from '@/features/tasks/types';
import { resetPendingEdits, withPendingTaskEdits } from '@/features/tasks/pendingEdits';
import { TASKS_QUERY_KEY } from './useTasks';

const writes: { resolve: () => void }[] = [];
const at = new Date('2026-12-23T10:00:00+09:00');
const running: Task = {
  taskId: 'a',
  taskName: 'a',
  category: null,
  estimateMinutes: 30,
  scheduledStartTime: at,
  scheduledEndTime: new Date(at.getTime() + 30 * 60_000),
  actualStartTime: at,
  actualEndTime: null,
  status: TaskStatus.InProgress,
  calendarEventId: 'e-a',
  source: null,
  recurringEventId: null,
  countsTowardWorkload: true,
};
const repo = {
  endTask: vi.fn(
    () =>
      new Promise<Task>((resolve) => {
        writes.push({
          resolve: () =>
            resolve({ ...running, status: TaskStatus.Done, actualEndTime: new Date() }),
        });
      }),
  ),
};
vi.mock('./useTaskRepository', () => ({ useTaskRepository: () => repo }));

const { useEndTask } = await import('./useTaskMutations');

afterEach(() => {
  resetPendingEdits();
  writes.length = 0;
});

describe('useEndTask', () => {
  it('stays ended when a sync lays down a list read before the end was written', async () => {
    const qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    qc.setQueryData(TASKS_QUERY_KEY, [running]);
    const invalidate = vi.spyOn(qc, 'invalidateQueries');
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useEndTask(), { wrapper });

    act(() => result.current.mutate('a'));
    await waitFor(() => expect(writes).toHaveLength(1));
    // What useSync's onSuccess does with its final read (taken before this write).
    act(() => qc.setQueryData(TASKS_QUERY_KEY, withPendingTaskEdits([running])));
    expect(qc.getQueryData<Task[]>(TASKS_QUERY_KEY)![0]!.status).toBe(TaskStatus.Done);

    await act(async () => writes[0]!.resolve());
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(qc.getQueryData<Task[]>(TASKS_QUERY_KEY)![0]!.status).toBe(TaskStatus.Done);
    // Re-read afterwards (no sync running now).
    expect(invalidate).toHaveBeenCalledWith({ queryKey: TASKS_QUERY_KEY });
  });
});
