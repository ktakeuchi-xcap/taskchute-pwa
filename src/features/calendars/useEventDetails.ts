import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/features/auth/useAuth';
import { getEventDetails, type CalendarEventDetails } from '@/lib/google/calendar';
import { env } from '@/lib/env';
import { isNotionCalendar } from '@/lib/notion/tasklist';
import { TaskSource, type Task } from '@/features/tasks/types';

/** The Google calendar a task's own event lives in, or null if it has none to read. */
export function detailsCalendarId(task: Task): string | null {
  if (!task.calendarEventId) return null;
  if (task.external)
    return isNotionCalendar(task.external.calendarId) ? null : task.external.calendarId;
  if (task.source === TaskSource.Meeting) return env.meetingCalendarId;
  return env.taskchuteCalendarId;
}

/**
 * The event's description / location / attendees / video link, read from
 * Google Calendar when its detail panel opens. Read-only.
 */
export function useEventDetails(task: Task) {
  const { client } = useAuth();
  const calendarId = detailsCalendarId(task);
  return useQuery<CalendarEventDetails | null>({
    queryKey: ['eventDetails', calendarId, task.calendarEventId],
    queryFn: () => getEventDetails(client!, calendarId!, task.calendarEventId),
    enabled: !!client && !!calendarId,
    staleTime: 60_000,
  });
}
