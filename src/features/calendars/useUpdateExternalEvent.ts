import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/features/auth/useAuth';
import { createCalendarClient, type CalendarEvent } from '@/lib/google/calendar';
import type { Task } from '@/features/tasks/types';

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
    { snapshot: [readonly unknown[], CalendarEvent[] | undefined][] }
  >({
    mutationFn: async ({ task, patch }) => {
      if (!client || !task.external) throw new Error('calendar unavailable');
      return createCalendarClient(client).patch(
        task.external.calendarId,
        task.calendarEventId,
        patch,
      );
    },
    onMutate: async ({ task, patch }) => {
      const key = ['externalEvents', task.external?.calendarId];
      await qc.cancelQueries({ queryKey: key });
      const snapshot = qc.getQueriesData<CalendarEvent[]>({ queryKey: key });
      qc.setQueriesData<CalendarEvent[]>({ queryKey: key }, (old) =>
        old?.map((ev) =>
          ev.id === task.calendarEventId
            ? {
                ...ev,
                summary: patch.summary ?? ev.summary,
                start: patch.start ?? ev.start,
                end: patch.end ?? ev.end,
              }
            : ev,
        ),
      );
      return { snapshot };
    },
    onError: (_err, _vars, ctx) => {
      for (const [key, data] of ctx?.snapshot ?? []) qc.setQueryData(key, data);
    },
    onSettled: (_data, _err, { task }) =>
      qc.invalidateQueries({ queryKey: ['externalEvents', task.external?.calendarId] }),
  });
}
