import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/features/auth/useAuth';
import { createCalendarClient, type CalendarEvent } from '@/lib/google/calendar';
import type { Task } from '@/features/tasks/types';
import { beginEventEdit, endEventEdit, pendingEventEditCount } from '@/features/tasks/pendingEdits';
import { createKeyedSerialQueue } from '@/lib/serialQueue';

/**
 * One event's changes are sent one at a time, in order: moved twice in a row,
 * its first position can't land after the second (and make it jump back).
 */
const eventQueue = createKeyedSerialQueue();

export interface ExternalEventPatch {
  summary?: string;
  start?: Date;
  end?: Date;
}

/**
 * Changes an event of another of the user's Google calendars (title, or a
 * timed event's start/end) directly in that calendar. Shown at once
 * (optimistic), then re-read. Touches nothing in TaskDB.
 */
export function useUpdateExternalEvent() {
  const { client } = useAuth();
  const qc = useQueryClient();
  return useMutation<
    CalendarEvent,
    Error,
    { task: Task; patch: ExternalEventPatch },
    { before: CalendarEvent | undefined; ticket: number }
  >({
    mutationFn: async ({ task, patch }) => {
      if (!client || !task.external) throw new Error('calendar unavailable');
      const { calendarId } = task.external;
      return eventQueue(`${calendarId}:${task.calendarEventId}`, () =>
        createCalendarClient(client).patch(calendarId, task.calendarEventId, patch),
      );
    },
    // Like useUpdateTask: pending while in flight (so a re-read doesn't undo
    // other events moved together), only this event restored on failure, and
    // the calendar re-read once its last pending edit has settled.
    onMutate: async ({ task, patch }) => {
      const calendarId = task.external?.calendarId ?? '';
      const key = ['externalEvents', calendarId];
      const fields: Partial<CalendarEvent> = {
        ...(patch.summary !== undefined ? { summary: patch.summary } : {}),
        ...(patch.start ? { start: patch.start } : {}),
        ...(patch.end ? { end: patch.end } : {}),
      };
      const ticket = beginEventEdit(calendarId, task.calendarEventId, fields);
      const before = qc
        .getQueriesData<CalendarEvent[]>({ queryKey: key })
        .flatMap(([, data]) => data ?? [])
        .find((ev) => ev.id === task.calendarEventId);
      await qc.cancelQueries({ queryKey: key });
      qc.setQueriesData<CalendarEvent[]>({ queryKey: key }, (old) =>
        old?.map((ev) => (ev.id === task.calendarEventId ? { ...ev, ...fields } : ev)),
      );
      return { before, ticket };
    },
    onError: (_err, { task }, ctx) => {
      const before = ctx?.before;
      if (!before) return;
      qc.setQueriesData<CalendarEvent[]>(
        { queryKey: ['externalEvents', task.external?.calendarId ?? ''] },
        (old) => old?.map((ev) => (ev.id === before.id ? before : ev)),
      );
    },
    onSettled: (_data, err, { task }, ctx) => {
      const calendarId = task.external?.calendarId ?? '';
      if (ctx) endEventEdit(calendarId, task.calendarEventId, ctx.ticket, !err);
      if (pendingEventEditCount(calendarId) === 0) {
        qc.invalidateQueries({ queryKey: ['externalEvents', calendarId] });
      }
    },
  });
}
