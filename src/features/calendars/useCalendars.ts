import { useMemo } from 'react';
import { editClock, withPendingEventEdits } from '@/features/tasks/pendingEdits';
import { usePendingDeleteStore } from '@/store/pendingDeleteStore';
import { externalDeleteKey } from './useDeleteExternalEvent';
import { useQueries, useQuery } from '@tanstack/react-query';
import { useAuth } from '@/features/auth/useAuth';
import { fetchCalendarList, type CalendarListEntry } from '@/lib/google/calendarList';
import { createCalendarClient, isWorkingLocation, type CalendarEvent } from '@/lib/google/calendar';
import { GoogleApiError } from '@/lib/google/errors';
import { env } from '@/lib/env';
import {
  isNotionCalendar,
  listTasklist,
  NOTION_STATUS_CANCELLED,
  NOTION_STATUS_DONE,
  notionTasklistCalendar,
} from '@/lib/notion/tasklist';
import { addDays, formatJst, jstDate, startOfJstWeek } from '@/lib/time/jst';
import { deriveMeetingTaskStatus } from '@/features/tasks/meetingStatus';
import { TaskSource, TaskStatus, type Task } from '@/features/tasks/types';
import {
  isCalendarVisible,
  MEETING_CALENDAR_KEY,
  TASKCHUTE_CALENDAR_KEY,
  useCalendarVisibility,
} from './calendarVisibilityStore';

export const CALENDAR_LIST_QUERY_KEY = ['calendarList'] as const;

/**
 * The account's Google calendars other than the two the app already reads
 * through TaskDB (the TaskChute calendar and the meeting calendar).
 * `needsConsent`: the current sign-in predates the calendar-list permission,
 * so signing in again is needed before the list can be read.
 */
export function useOtherCalendars() {
  const { client } = useAuth();
  const query = useQuery({
    queryKey: CALENDAR_LIST_QUERY_KEY,
    queryFn: () => fetchCalendarList(client!),
    enabled: !!client,
    staleTime: 10 * 60_000,
    retry: (count, err) => !(err instanceof GoogleApiError && err.status === 403) && count < 1,
  });
  const others = useMemo(() => {
    const google = (query.data ?? [])
      .filter((c) => c.id !== env.taskchuteCalendarId && c.id !== env.meetingCalendarId)
      .sort((a, b) => Number(b.primary) - Number(a.primary) || a.name.localeCompare(b.name));
    const notion = notionTasklistCalendar();
    return notion ? [...google, notion] : google;
  }, [query.data]);
  const needsConsent = query.error instanceof GoogleApiError && query.error.status === 403;
  return { calendars: others, isLoading: query.isLoading, error: query.error, needsConsent };
}

function jstMidnight(date: Date): Date {
  return jstDate(
    Number(formatJst(date, 'yyyy')),
    Number(formatJst(date, 'M')),
    Number(formatJst(date, 'd')),
  );
}

/** Weeks around the shown days, so moving a day or two doesn't refetch. */
function fetchWindow(dates: Date[]): { start: Date; end: Date } {
  const first = dates[0] ?? new Date();
  const last = dates[dates.length - 1] ?? first;
  return {
    start: addDays(jstMidnight(startOfJstWeek(first)), -7),
    end: addDays(jstMidnight(startOfJstWeek(last)), 14),
  };
}

/** A display-only Task for one event of another calendar (all-day ones: one per day). */
export function toDisplayTasks(ev: CalendarEvent, calendar: CalendarListEntry, now: Date): Task[] {
  const external = {
    calendarId: calendar.id,
    calendarName: calendar.name,
    color: calendar.color,
    writable: calendar.writable,
  };
  const base = {
    taskName: ev.summary || '（タイトルなし）',
    category: null,
    actualStartTime: null,
    actualEndTime: null,
    status: TaskStatus.NotStarted,
    calendarEventId: ev.id,
    source: TaskSource.Meeting,
    recurringEventId: ev.recurringEventId,
    countsTowardWorkload: false,
    external,
    ...(ev.notion ? { notion: ev.notion } : {}),
  } satisfies Omit<Task, 'taskId' | 'estimateMinutes' | 'scheduledStartTime' | 'scheduledEndTime'>;
  const tasks = toDisplayTasksByTime(ev, base, calendar, now);
  // Done at its source (a Notion item set to 完了): shown as done whatever the time.
  return ev.notion?.status === NOTION_STATUS_DONE
    ? tasks.map((t) => ({ ...t, status: TaskStatus.Done }))
    : tasks;
}

function toDisplayTasksByTime(
  ev: CalendarEvent,
  base: Omit<Task, 'taskId' | 'estimateMinutes' | 'scheduledStartTime' | 'scheduledEndTime'>,
  calendar: CalendarListEntry,
  now: Date,
): Task[] {
  if (ev.isAllDay) {
    const out: Task[] = [];
    for (let d = ev.start; d < ev.end && out.length < 31; d = addDays(d, 1)) {
      out.push({
        ...base,
        taskId: `ext:${calendar.id}:${ev.id}:${formatJst(d, 'yyyyMMdd')}`,
        estimateMinutes: 0,
        scheduledStartTime: d,
        scheduledEndTime: d,
      });
    }
    return out;
  }
  const minutes = Math.max(1, Math.round((ev.end.getTime() - ev.start.getTime()) / 60_000));
  return [
    deriveMeetingTaskStatus(
      {
        ...base,
        taskId: `ext:${calendar.id}:${ev.id}`,
        estimateMinutes: minutes,
        scheduledStartTime: ev.start,
        scheduledEndTime: ev.end,
      },
      now,
    ),
  ];
}

/**
 * What the day views show: the app's own tasks/meetings minus any hidden
 * calendar, plus read-only events of the other calendars switched on.
 * Display only — workload, sync and TaskDB never see the added events.
 */
export function useDisplayTasks(ownTasks: Task[], dates: Date[], now: Date): Task[] {
  const { client } = useAuth();
  const visibility = useCalendarVisibility((s) => s.visibility);
  const pendingIds = usePendingDeleteStore((s) => s.pendingIds);
  const { calendars } = useOtherCalendars();
  const shown = useMemo(
    () => calendars.filter((c) => isCalendarVisible(visibility, c.id, c.selected)),
    [calendars, visibility],
  );
  const { start, end } = fetchWindow(dates);
  const startKey = start.toISOString();
  const endKey = end.toISOString();

  const results = useQueries({
    queries: shown.map((c) => ({
      queryKey: ['externalEvents', c.id, startKey, endKey],
      queryFn: async () => {
        const readStartedAt = editClock();
        const events = isNotionCalendar(c.id)
          ? await listTasklist(client!, start, end)
          : await createCalendarClient(client!).list(c.id, start, end);
        return withPendingEventEdits(c.id, events, readStartedAt);
      },
      enabled: !!client,
      staleTime: 60_000,
      refetchInterval: 5 * 60_000,
      placeholderData: (prev: CalendarEvent[] | undefined) => prev,
    })),
  });
  const eventsKey = results.map((r) => r.dataUpdatedAt).join(',');

  const showOwn = isCalendarVisible(visibility, TASKCHUTE_CALENDAR_KEY, true);
  const showMeetings = isCalendarVisible(visibility, MEETING_CALENDAR_KEY, true);
  const minuteKey = Math.floor(now.getTime() / 60_000);

  return useMemo(() => {
    const own = ownTasks.filter((t) => (t.source === TaskSource.Meeting ? showMeetings : showOwn));
    const external = shown.flatMap((c, i) =>
      (results[i]?.data ?? [])
        // Declined invitations stay off the day, as for the meeting calendar.
        .filter((ev) => ev.selfResponseStatus !== 'declined' && !isWorkingLocation(ev))
        // A Notion item set to 中止 is off the day (as in Notion's own calendar views).
        .filter((ev) => ev.notion?.status !== NOTION_STATUS_CANCELLED)
        // Deleted, still undoable: off the day until the undo window ends.
        .filter((ev) => !pendingIds.has(externalDeleteKey(c.id, ev.id)))
        .flatMap((ev) => toDisplayTasks(ev, c, now)),
    );
    if (external.length === 0) return own;
    return [...own, ...external].sort(
      (a, b) => a.scheduledStartTime.getTime() - b.scheduledStartTime.getTime(),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- results/now are tracked via eventsKey/minuteKey
  }, [ownTasks, showOwn, showMeetings, shown, eventsKey, minuteKey, pendingIds]);
}
