import { useCallback, useMemo } from 'react';
import { usePendingDeleteStore } from '@/store/pendingDeleteStore';
import type { Task } from '@/features/tasks/types';
import {
  externalDeleteKey,
  useDeleteExternalEvent,
} from '@/features/calendars/useDeleteExternalEvent';
import { useDeleteTask } from './useTaskMutations';

/**
 * Turns tasks into undoable delete requests: own tasks through the existing
 * useDeleteTask, events of other Google calendars deleted in that calendar
 * (an all-day one shown on several days only once).
 */
function useDeleteRequests() {
  const { mutate: deleteTask } = useDeleteTask();
  const { mutate: deleteEvent } = useDeleteExternalEvent();
  return useCallback(
    (tasks: Task[]) => {
      const items = new Map<string, { taskName: string; run: () => void }>();
      for (const t of tasks) {
        const key = t.external
          ? externalDeleteKey(t.external.calendarId, t.calendarEventId)
          : t.taskId;
        if (items.has(key)) continue;
        items.set(key, {
          taskName: t.taskName,
          run: t.external ? () => deleteEvent(t) : () => deleteTask(t.taskId),
        });
      }
      return {
        list: [...items].map(([taskId, { taskName }]) => ({ taskId, taskName })),
        commit: (id: string) => items.get(id)?.run(),
      };
    },
    [deleteTask, deleteEvent],
  );
}

/** Delete a task (or a calendar event) with a few seconds to undo (see pendingDeleteStore). */
export function useDeleteWithUndo(): (task: Task) => void {
  const toRequests = useDeleteRequests();
  const request = usePendingDeleteStore((s) => s.request);
  return useCallback(
    (task: Task) => {
      const { list, commit } = toRequests([task]);
      if (list[0]) request(list[0], commit);
    },
    [request, toRequests],
  );
}

/** Delete several at once (timeline multi-select); one undo restores them all. */
export function useDeleteManyWithUndo(): (tasks: Task[]) => void {
  const toRequests = useDeleteRequests();
  const requestMany = usePendingDeleteStore((s) => s.requestMany);
  return useCallback(
    (tasks: Task[]) => {
      const { list, commit } = toRequests(tasks);
      requestMany(list, commit);
    },
    [requestMany, toRequests],
  );
}

/** Hide tasks whose delete is pending undo. */
export function useWithoutPendingDeletes(tasks: Task[] | undefined): Task[] {
  const pendingIds = usePendingDeleteStore((s) => s.pendingIds);
  return useMemo(() => (tasks ?? []).filter((t) => !pendingIds.has(t.taskId)), [tasks, pendingIds]);
}
