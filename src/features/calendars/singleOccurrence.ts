import type { Task } from '@/features/tasks/types';

/** An edit or delete that would reach a repeating event's other occurrences. */
export class SeriesEditRefusedError extends Error {
  constructor() {
    super('繰り返し予定のほかの回まで変わるため、変更しませんでした');
    this.name = 'SeriesEditRefusedError';
  }
}

/**
 * The app changes or deletes only the occurrence it was used on. Calendars
 * are read one occurrence at a time (singleEvents), so the event id is that
 * occurrence's own; an id equal to the series' id would be the whole series,
 * and is refused rather than sent.
 */
export function assertSingleOccurrence(task: Pick<Task, 'calendarEventId' | 'recurringEventId'>) {
  if (!task.calendarEventId) throw new SeriesEditRefusedError();
  if (task.recurringEventId && task.recurringEventId === task.calendarEventId) {
    throw new SeriesEditRefusedError();
  }
}
