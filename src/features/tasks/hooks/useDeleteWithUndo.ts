import { useCallback, useMemo } from 'react';
import { usePendingDeleteStore } from '@/store/pendingDeleteStore';
import type { Task } from '@/features/tasks/types';
import { useDeleteTask } from './useTaskMutations';

/** Delete a task with a few seconds to undo (see pendingDeleteStore). The delete itself is the existing useDeleteTask. */
export function useDeleteWithUndo(): (task: Task) => void {
  const deleteMutation = useDeleteTask();
  const request = usePendingDeleteStore((s) => s.request);
  const { mutate } = deleteMutation;
  return useCallback(
    (task: Task) => request({ taskId: task.taskId, taskName: task.taskName }, (id) => mutate(id)),
    [request, mutate],
  );
}

/** Delete several at once (timeline multi-select); one undo restores them all. */
export function useDeleteManyWithUndo(): (tasks: Task[]) => void {
  const { mutate } = useDeleteTask();
  const requestMany = usePendingDeleteStore((s) => s.requestMany);
  return useCallback(
    (tasks: Task[]) =>
      requestMany(
        tasks.map((t) => ({ taskId: t.taskId, taskName: t.taskName })),
        (id) => mutate(id),
      ),
    [requestMany, mutate],
  );
}

/** Hide tasks whose delete is pending undo. */
export function useWithoutPendingDeletes(tasks: Task[] | undefined): Task[] {
  const pendingIds = usePendingDeleteStore((s) => s.pendingIds);
  return useMemo(() => (tasks ?? []).filter((t) => !pendingIds.has(t.taskId)), [tasks, pendingIds]);
}
