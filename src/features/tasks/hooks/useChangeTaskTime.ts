import { useCallback } from 'react';
import type { Task } from '@/features/tasks/types';
import { useUpdateTask } from './useTaskMutations';
import { useUpdateExternalEvent } from '@/features/calendars/useUpdateExternalEvent';

/**
 * Moves / resizes a task from the time grid. Goes through the same update
 * mutation as the edit form (Sheets row + Calendar event), keeping the
 * task's name, 案件 and workload flag as they are. An event of another
 * Google calendar is moved in that calendar instead.
 */
export function useChangeTaskTime() {
  const updateMutation = useUpdateTask();
  const externalMutation = useUpdateExternalEvent();
  return useCallback(
    (task: Task, startTime: Date, estimateMinutes: number) => {
      if (
        startTime.getTime() === task.scheduledStartTime.getTime() &&
        estimateMinutes === task.estimateMinutes
      ) {
        return;
      }
      if (task.external) {
        externalMutation.mutate({
          task,
          patch: {
            start: startTime,
            end: new Date(startTime.getTime() + estimateMinutes * 60_000),
          },
        });
        return;
      }
      updateMutation.mutate({
        taskId: task.taskId,
        input: {
          taskName: task.taskName,
          estimateMinutes,
          category: task.category ?? undefined,
          startTime,
          countsTowardWorkload: task.countsTowardWorkload,
        },
      });
    },
    [updateMutation, externalMutation],
  );
}
