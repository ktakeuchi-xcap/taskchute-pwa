import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { MeetingCategoryScope, Task, TaskInput } from '@/features/tasks/types';
import { TaskStatus } from '@/features/tasks/types';
import { useTaskRepository } from './useTaskRepository';
import { TASKS_QUERY_KEY, useIsSyncing } from './useTasks';
import {
  beginTaskEdit,
  endTaskEdit,
  hasNewerTaskEdit,
  pendingTaskEditCount,
} from '@/features/tasks/pendingEdits';

interface OptimisticContext {
  previous: Task[] | undefined;
}

// While a sync is running, its own authoritative post-write read replaces
// the cache in one shot once everything settles (see useSync.ts's onSuccess).
// Invalidating here too would force an extra refetch that can land mid-sync
// write and briefly show missing/duplicated meetings (ISS-20) — skip it and
// let the sync's own apply cover this mutation's effect. The optimistic
// patch above already reflects the user's own action immediately regardless.

export function useAddTask() {
  const repo = useTaskRepository();
  const qc = useQueryClient();
  const isSyncing = useIsSyncing();
  return useMutation({
    mutationFn: async (input: TaskInput) => {
      if (!repo) throw new Error('repository unavailable');
      return repo.addTask(input);
    },
    onSuccess: (task) => {
      // Splice into the cache so the UI updates without waiting for the next poll.
      qc.setQueryData<Task[]>(TASKS_QUERY_KEY, (old) => {
        const next = [...(old ?? []), task];
        return next.sort((a, b) => a.scheduledStartTime.getTime() - b.scheduledStartTime.getTime());
      });
    },
    onSettled: () => {
      if (!isSyncing) qc.invalidateQueries({ queryKey: TASKS_QUERY_KEY });
    },
  });
}

export function useStartTask() {
  const repo = useTaskRepository();
  const qc = useQueryClient();
  const isSyncing = useIsSyncing();
  return useMutation<Task, Error, string, OptimisticContext>({
    mutationFn: async (taskId) => {
      if (!repo) throw new Error('repository unavailable');
      return repo.startTask(taskId);
    },
    onMutate: async (taskId) => {
      await qc.cancelQueries({ queryKey: TASKS_QUERY_KEY });
      const previous = qc.getQueryData<Task[]>(TASKS_QUERY_KEY);
      const startedAt = new Date();
      qc.setQueryData<Task[]>(TASKS_QUERY_KEY, (old) =>
        (old ?? []).map((t) =>
          t.taskId === taskId
            ? { ...t, status: TaskStatus.InProgress, actualStartTime: startedAt }
            : t,
        ),
      );
      return { previous };
    },
    onError: (_err, _taskId, ctx) => {
      if (ctx?.previous) qc.setQueryData(TASKS_QUERY_KEY, ctx.previous);
    },
    onSettled: () => {
      if (!isSyncing) qc.invalidateQueries({ queryKey: TASKS_QUERY_KEY });
    },
  });
}

interface UpdateContext {
  /** This task as it was before the edit (only it is restored on failure). */
  before: Task | undefined;
  ticket: number;
}

/**
 * Several of these can run at once (moving several selected tasks): each
 * registers its edit as pending (pendingEdits.ts) so a read landing before
 * the others are written doesn't move those back, a failure restores only
 * its own task, and the re-read waits until the last one has settled.
 */
export function useUpdateTask() {
  const repo = useTaskRepository();
  const qc = useQueryClient();
  const isSyncing = useIsSyncing();
  return useMutation<Task, Error, { taskId: string; input: TaskInput }, UpdateContext>({
    mutationFn: async ({ taskId, input }) => {
      if (!repo) throw new Error('repository unavailable');
      return repo.updateTask(taskId, input);
    },
    onMutate: async ({ taskId, input }) => {
      const before = qc.getQueryData<Task[]>(TASKS_QUERY_KEY)?.find((t) => t.taskId === taskId);
      const start = input.startTime ?? before?.scheduledStartTime;
      const patch: Partial<Task> = {
        taskName: input.taskName,
        category: input.category ?? null,
        estimateMinutes: input.estimateMinutes,
        ...(start
          ? {
              scheduledStartTime: start,
              scheduledEndTime: new Date(start.getTime() + input.estimateMinutes * 60_000),
            }
          : {}),
        ...(input.countsTowardWorkload !== undefined
          ? { countsTowardWorkload: input.countsTowardWorkload }
          : {}),
      };
      // Registered before any await so a read finishing meanwhile already keeps it.
      const ticket = beginTaskEdit(taskId, patch);
      await qc.cancelQueries({ queryKey: TASKS_QUERY_KEY });
      qc.setQueryData<Task[]>(TASKS_QUERY_KEY, (old) =>
        (old ?? []).map((t) => (t.taskId === taskId ? { ...t, ...patch } : t)),
      );
      return { before, ticket };
    },
    onError: (_err, { taskId }, ctx) => {
      const before = ctx?.before;
      if (!before || hasNewerTaskEdit(taskId, ctx.ticket)) return;
      qc.setQueryData<Task[]>(TASKS_QUERY_KEY, (old) =>
        (old ?? []).map((t) => (t.taskId === taskId ? before : t)),
      );
    },
    onSettled: (_data, _err, { taskId }, ctx) => {
      if (ctx) endTaskEdit(taskId, ctx.ticket);
      if (!isSyncing && pendingTaskEditCount() === 0) {
        qc.invalidateQueries({ queryKey: TASKS_QUERY_KEY });
      }
    },
  });
}

export function useDeleteTask() {
  const repo = useTaskRepository();
  const qc = useQueryClient();
  const isSyncing = useIsSyncing();
  return useMutation<void, Error, string, OptimisticContext>({
    mutationFn: async (taskId) => {
      if (!repo) throw new Error('repository unavailable');
      return repo.deleteTask(taskId);
    },
    onMutate: async (taskId) => {
      await qc.cancelQueries({ queryKey: TASKS_QUERY_KEY });
      const previous = qc.getQueryData<Task[]>(TASKS_QUERY_KEY);
      qc.setQueryData<Task[]>(TASKS_QUERY_KEY, (old) =>
        (old ?? []).filter((t) => t.taskId !== taskId),
      );
      return { previous };
    },
    onError: (_err, _taskId, ctx) => {
      if (ctx?.previous) qc.setQueryData(TASKS_QUERY_KEY, ctx.previous);
    },
    onSettled: () => {
      if (!isSyncing) qc.invalidateQueries({ queryKey: TASKS_QUERY_KEY });
    },
  });
}

interface SetMeetingCategoryInput {
  taskId: string;
  category: string | null;
  scope: MeetingCategoryScope;
}

export function useSetMeetingCategory() {
  const repo = useTaskRepository();
  const qc = useQueryClient();
  const isSyncing = useIsSyncing();
  return useMutation<Task, Error, SetMeetingCategoryInput>({
    mutationFn: async ({ taskId, category, scope }) => {
      if (!repo) throw new Error('repository unavailable');
      return repo.setMeetingCategory(taskId, category, scope);
    },
    // A scope of "from-this"/"all" can touch other rows in the same series
    // too, so there's no simple optimistic patch — just refetch (unless a
    // sync is already about to do that for us).
    onSuccess: () => {
      if (!isSyncing) qc.invalidateQueries({ queryKey: TASKS_QUERY_KEY });
    },
  });
}

interface SetCountsTowardWorkloadInput {
  taskId: string;
  counts: boolean;
  scope: MeetingCategoryScope;
}

export function useSetCountsTowardWorkload() {
  const repo = useTaskRepository();
  const qc = useQueryClient();
  const isSyncing = useIsSyncing();
  return useMutation<Task, Error, SetCountsTowardWorkloadInput>({
    mutationFn: async ({ taskId, counts, scope }) => {
      if (!repo) throw new Error('repository unavailable');
      return repo.setCountsTowardWorkload(taskId, counts, scope);
    },
    // A scope of "from-this"/"all" can touch other rows in the same series
    // too, so there's no simple optimistic patch — just refetch (unless a
    // sync is already about to do that for us).
    onSuccess: () => {
      if (!isSyncing) qc.invalidateQueries({ queryKey: TASKS_QUERY_KEY });
    },
  });
}

export function useEndTask() {
  const repo = useTaskRepository();
  const qc = useQueryClient();
  const isSyncing = useIsSyncing();
  return useMutation<Task, Error, string, OptimisticContext>({
    mutationFn: async (taskId) => {
      if (!repo) throw new Error('repository unavailable');
      return repo.endTask(taskId);
    },
    onMutate: async (taskId) => {
      await qc.cancelQueries({ queryKey: TASKS_QUERY_KEY });
      const previous = qc.getQueryData<Task[]>(TASKS_QUERY_KEY);
      const endedAt = new Date();
      qc.setQueryData<Task[]>(TASKS_QUERY_KEY, (old) =>
        (old ?? []).map((t) =>
          t.taskId === taskId ? { ...t, status: TaskStatus.Done, actualEndTime: endedAt } : t,
        ),
      );
      return { previous };
    },
    onError: (_err, _taskId, ctx) => {
      if (ctx?.previous) qc.setQueryData(TASKS_QUERY_KEY, ctx.previous);
    },
    onSettled: () => {
      if (!isSyncing) qc.invalidateQueries({ queryKey: TASKS_QUERY_KEY });
    },
  });
}
