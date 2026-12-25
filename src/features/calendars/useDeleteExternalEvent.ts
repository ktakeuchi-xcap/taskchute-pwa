import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/features/auth/useAuth';
import { assertSingleOccurrence } from './singleOccurrence';
import { createCalendarClient, type CalendarEvent } from '@/lib/google/calendar';
import { GoogleApiError } from '@/lib/google/errors';
import type { Task } from '@/features/tasks/types';
import { isNotionCalendar, trashTasklistItem } from '@/lib/notion/tasklist';
import {
  beginEventDelete,
  endEventDelete,
  pendingEventEditCount,
} from '@/features/tasks/pendingEdits';

/** The key a pending delete of an event of another calendar is held under (all its days at once). */
export function externalDeleteKey(calendarId: string, eventId: string): string {
  return `ext:${calendarId}:${eventId}`;
}

/**
 * Deletes an event of another of the user's Google calendars from that
 * calendar (one occurrence, for a repeating one). Gone at once (optimistic),
 * then re-read; on failure it comes back. Touches nothing in TaskDB.
 */
export function useDeleteExternalEvent() {
  const { client } = useAuth();
  const qc = useQueryClient();
  return useMutation<void, Error, Task, { before: CalendarEvent | undefined; ticket: number }>({
    mutationFn: async (task) => {
      if (!client || !task.external) throw new Error('calendar unavailable');
      if (isNotionCalendar(task.external.calendarId)) {
        await trashTasklistItem(client, task.calendarEventId);
        return;
      }
      assertSingleOccurrence(task);
      try {
        await createCalendarClient(client).delete(task.external.calendarId, task.calendarEventId);
      } catch (err) {
        // Already deleted (e.g. in Google Calendar meanwhile): what was asked holds.
        if (err instanceof GoogleApiError && (err.status === 404 || err.status === 410)) return;
        throw err;
      }
    },
    onMutate: async (task) => {
      const calendarId = task.external?.calendarId ?? '';
      const key = ['externalEvents', calendarId];
      const ticket = beginEventDelete(calendarId, task.calendarEventId);
      const before = qc
        .getQueriesData<CalendarEvent[]>({ queryKey: key })
        .flatMap(([, data]) => data ?? [])
        .find((ev) => ev.id === task.calendarEventId);
      await qc.cancelQueries({ queryKey: key });
      qc.setQueriesData<CalendarEvent[]>({ queryKey: key }, (old) =>
        old?.filter((ev) => ev.id !== task.calendarEventId),
      );
      return { before, ticket };
    },
    // Only this event comes back (others deleted or moved meanwhile stay as they are).
    onError: (_err, task, ctx) => {
      const before = ctx?.before;
      if (!before) return;
      qc.setQueriesData<CalendarEvent[]>(
        { queryKey: ['externalEvents', task.external?.calendarId ?? ''] },
        (old) =>
          !old || old.some((ev) => ev.id === before.id)
            ? old
            : [...old, before].sort((a, b) => a.start.getTime() - b.start.getTime()),
      );
    },
    onSettled: (_data, err, task, ctx) => {
      const calendarId = task.external?.calendarId ?? '';
      if (ctx) endEventDelete(calendarId, task.calendarEventId, ctx.ticket, !err);
      if (pendingEventEditCount(calendarId) === 0) {
        qc.invalidateQueries({ queryKey: ['externalEvents', calendarId] });
      }
    },
  });
}
