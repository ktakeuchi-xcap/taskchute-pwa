import { TaskSource, TaskStatus, type Task } from '@/features/tasks/types';
import { isAllDayMeeting } from '@/features/tasks/meetingStatus';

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

/**
 * Whether a block may be moved / resized on the grid. Own tasks: not once
 * done (they're drawn at their actual times), and never a meeting-calendar
 * meeting (it follows its calendar). An event of another calendar (or a
 * Notion item): whenever the account may edit it and it has a time of day —
 * past ones too (they only look "done" because their time has gone by).
 */
export function canMoveOnTimeline(t: Task): boolean {
  if (t.external) return t.external.writable && !isAllDayMeeting(t);
  return t.source !== TaskSource.Meeting && !isDrawnAtActual(t);
}
