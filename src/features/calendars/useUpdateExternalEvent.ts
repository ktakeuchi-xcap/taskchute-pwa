import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/features/auth/useAuth';
import { createCalendarClient, type CalendarEvent } from '@/lib/google/calendar';
import type { Task } from '@/features/tasks/types';
import { isNotionCalendar, patchTasklistItem } from '@/lib/notion/tasklist';
import { beginEventEdit, endEventEdit, pendingEventEditCount } from '@/features/tasks/pendingEdits';

export interface ExternalEventPatch {
  summary?: string;
  start?: Date;
  end?: Date;
}

/**
 * Changes an event of another of the user's Google calendars, or a Notion
 * Tasklist item (title, or a timed one's start/end), directly at its source. Shown at once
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
      if (isNotionCalendar(task.external.calendarId)) {
        return patchTasklistItem(client, task.calendarEventId, patch);
      }
      return createCalendarClient(client).patch(
        task.external.calendarId,
        task.calendarEventId,
        patch,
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
    onSettled: (_data, _err, { task }, ctx) => {
      const calendarId = task.external?.calendarId ?? '';
      if (ctx) endEventEdit(calendarId, task.calendarEventId, ctx.ticket);
      if (pendingEventEditCount(calendarId) === 0) {
        qc.invalidateQueries({ queryKey: ['externalEvents', calendarId] });
      }
    },
  });
}
