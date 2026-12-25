import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/features/auth/useAuth';
import { createCalendarClient, type CalendarEvent } from '@/lib/google/calendar';
import type { Task } from '@/features/tasks/types';
import { isNotionCalendar, patchTasklistItem } from '@/lib/notion/tasklist';
import { beginEventEdit, endEventEdit, pendingEventEditCount } from '@/features/tasks/pendingEdits';
import { createKeyedSerialQueue } from '@/lib/serialQueue';
import { assertSingleOccurrence } from './singleOccurrence';

/**
 * One event's changes are sent one at a time, in order: moved twice in a row,
 * its first position can't land after the second (and make it jump back).
 */
const eventQueue = createKeyedSerialQueue();

export interface ExternalEventPatch {
  summary?: string;
  start?: Date;
  end?: Date;
  /** Notion Tasklist items only. */
  status?: string;
  /** Notion Tasklist items only (いつかやる). */
  someday?: boolean;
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
      const { calendarId } = task.external;
      if (!isNotionCalendar(calendarId)) assertSingleOccurrence(task);
      return eventQueue(`${calendarId}:${task.calendarEventId}`, () =>
        isNotionCalendar(calendarId)
          ? patchTasklistItem(client, task.calendarEventId, patch)
          : createCalendarClient(client).patch(calendarId, task.calendarEventId, patch),
      );
    },
    // Like useUpdateTask: pending while in flight (so a re-read doesn't undo
    // other events moved together), only this event restored on failure, and
    // the calendar re-read once its last pending edit has settled.
    onMutate: async ({ task, patch }) => {
      const calendarId = task.external?.calendarId ?? '';
      const key = ['externalEvents', calendarId];
      const before = qc
        .getQueriesData<CalendarEvent[]>({ queryKey: key })
        .flatMap(([, data]) => data ?? [])
        .find((ev) => ev.id === task.calendarEventId);
      const notionBase = before?.notion ?? task.notion;
      const fields: Partial<CalendarEvent> = {
        ...(patch.summary !== undefined ? { summary: patch.summary } : {}),
        ...(patch.start ? { start: patch.start } : {}),
        ...(patch.end ? { end: patch.end } : {}),
        ...(notionBase && (patch.status !== undefined || patch.someday !== undefined)
          ? {
              notion: {
                ...notionBase,
                ...(patch.status !== undefined ? { status: patch.status } : {}),
                ...(patch.someday !== undefined ? { someday: patch.someday } : {}),
              },
            }
          : {}),
      };
      const ticket = beginEventEdit(calendarId, task.calendarEventId, fields);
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
