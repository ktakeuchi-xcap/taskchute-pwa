import { useCallback } from 'react';
import type { Task } from '@/features/tasks/types';
import { useUpdateTask } from './useTaskMutations';

/**
 * Moves / resizes a task from the time grid. Goes through the same update
 * mutation as the edit form (Sheets row + Calendar event), keeping the
 * task's name, 案件 and workload flag as they are.
 */
export function useChangeTaskTime() {
  const updateMutation = useUpdateTask();
  return useCallback(
    (task: Task, startTime: Date, estimateMinutes: number) => {
      if (
        startTime.getTime() === task.scheduledStartTime.getTime() &&
        estimateMinutes === task.estimateMinutes
      ) {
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
    [updateMutation],
  );
}
