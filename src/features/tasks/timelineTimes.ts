import { TaskStatus, type Task } from '@/features/tasks/types';

/** A done task with its actual start / end recorded. */
export function isDrawnAtActual(t: Task): boolean {
  return (
    t.status === TaskStatus.Done &&
    !!t.actualStartTime &&
    !!t.actualEndTime &&
    t.actualEndTime.getTime() > t.actualStartTime.getTime()
  );
}

/** Done tasks sit on the grid at their actual start–end instead of the plan. */
export function drawnAtActual(t: Task): Task {
  if (!isDrawnAtActual(t)) return t;
  return { ...t, scheduledStartTime: t.actualStartTime!, scheduledEndTime: t.actualEndTime! };
}
