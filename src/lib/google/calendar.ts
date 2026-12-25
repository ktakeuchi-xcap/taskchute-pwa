import { gfetch, gfetchJson } from './fetcher';
import type { AuthClient } from './client';
import { GoogleApiError } from './errors';

const BASE = 'https://www.googleapis.com/calendar/v3/calendars';

export const CalendarColor = {
  Gray: '8',
  Yellow: '5',
  Green: '2',
} as const;
export type CalendarColorId = (typeof CalendarColor)[keyof typeof CalendarColor];

export interface CalendarEvent {
  id: string;
  summary: string;
  start: Date;
  end: Date;
  colorId: string | null;
  /** All-day events use a date-only start/end with no time-of-day. */
  isAllDay: boolean;
  /** The signed-in user's own RSVP, or null if they're not listed as an attendee (e.g. a solo event). */
  selfResponseStatus: string | null;
  /** Points to the master event's id for one instance of a recurring series; null for a standalone event. */
  recurringEventId: string | null;
  /** Google's kind of event: 'default', 'workingLocation', 'outOfOffice', 'focusTime', … */
  eventType?: string;
  /** Set only for an item of the Notion Tasklist (see lib/notion/tasklist.ts). */
  notion?: NotionItemFields;
}

/** A Notion Tasklist item's own fields beyond title and time. */
export interface NotionItemFields {
  /** ステータス: 未着手 / 実行中 / 完了 / 中止 (null if unset). */
  status: string | null;
  /** いつかやる checkbox. */
  someday: boolean;
  /** The page in Notion. */
  url: string | null;
}

/** A 勤務場所 (working location) entry: not a meeting, never on the timeline or in workload. */
export function isWorkingLocation(ev: Pick<CalendarEvent, 'eventType'>): boolean {
  return ev.eventType === 'workingLocation';
}

export interface CalendarEventInput {
  summary: string;
  start: Date;
  end: Date;
  colorId?: string;
}

export interface CalendarEventPatch {
  summary?: string;
  start?: Date;
  end?: Date;
  colorId?: string;
}

/** One attendee of an event, as the event's detail view lists them. */
export interface EventAttendee {
  /** Display name, or the address when Google has none. */
  name: string;
  /** 'accepted' / 'declined' / 'tentative' / 'needsAction'. */
  responseStatus: string | null;
  organizer: boolean;
  self: boolean;
}

/** What an event's detail view shows beyond title and time (read-only). */
export interface CalendarEventDetails {
  /** As Google stores it: plain text, or HTML when written in Google Calendar on the web. */
  description: string | null;
  location: string | null;
  /** The meeting's video link (Google Meet, or another conference's video entry point). */
  videoUrl: string | null;
  attendees: EventAttendee[];
  /** The event in Google Calendar. */
  htmlLink: string | null;
}

export interface CalendarClient {
  list(calendarId: string, timeMin: Date, timeMax: Date): Promise<CalendarEvent[]>;
  insert(calendarId: string, input: CalendarEventInput): Promise<CalendarEvent>;
  patch(calendarId: string, eventId: string, patch: CalendarEventPatch): Promise<CalendarEvent>;
  delete(calendarId: string, eventId: string): Promise<void>;
}

interface ApiEvent {
  id: string;
  summary?: string;
  start: { dateTime?: string; date?: string };
  end: { dateTime?: string; date?: string };
  colorId?: string;
  attendees?: Array<{ self?: boolean; responseStatus?: string }>;
  recurringEventId?: string;
  eventType?: string;
}

function toEvent(raw: ApiEvent): CalendarEvent {
  const startStr = raw.start.dateTime ?? raw.start.date;
  const endStr = raw.end.dateTime ?? raw.end.date;
  if (!startStr || !endStr) throw new Error(`Calendar event ${raw.id} missing start/end`);
  return {
    id: raw.id,
    summary: raw.summary ?? '',
    start: new Date(startStr),
    end: new Date(endStr),
    colorId: raw.colorId ?? null,
    isAllDay: raw.start.dateTime === undefined,
    selfResponseStatus: raw.attendees?.find((a) => a.self)?.responseStatus ?? null,
    recurringEventId: raw.recurringEventId ?? null,
    eventType: raw.eventType ?? 'default',
  };
}

interface ApiEventDetails {
  description?: string;
  location?: string;
  hangoutLink?: string;
  conferenceData?: { entryPoints?: Array<{ entryPointType?: string; uri?: string }> };
  attendees?: Array<{
    email?: string;
    displayName?: string;
    responseStatus?: string;
    organizer?: boolean;
    self?: boolean;
    resource?: boolean;
  }>;
  htmlLink?: string;
  status?: string;
}

function nonEmpty(value: string | undefined): string | null {
  const v = value?.trim();
  return v ? v : null;
}

/** Only an http(s) address is ever offered as a link. */
function httpUrl(value: string | undefined): string | null {
  const v = value?.trim();
  return v && /^https?:\/\//i.test(v) ? v : null;
}

export function toEventDetails(raw: ApiEventDetails): CalendarEventDetails {
  const video =
    httpUrl(raw.hangoutLink) ??
    httpUrl(raw.conferenceData?.entryPoints?.find((p) => p.entryPointType === 'video')?.uri);
  return {
    description: nonEmpty(raw.description),
    location: nonEmpty(raw.location),
    videoUrl: video,
    attendees: (raw.attendees ?? [])
      // Meeting rooms are listed as attendees too; the location already names them.
      .filter((a) => !a.resource && (a.displayName || a.email))
      .map((a) => ({
        name: a.displayName || a.email || '',
        responseStatus: a.responseStatus ?? null,
        organizer: !!a.organizer,
        self: !!a.self,
      })),
    htmlLink: httpUrl(raw.htmlLink),
  };
}

function toApiPayload(input: CalendarEventInput | CalendarEventPatch): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (input.summary !== undefined) out.summary = input.summary;
  if (input.colorId !== undefined) out.colorId = input.colorId;
  if (input.start) out.start = { dateTime: input.start.toISOString() };
  if (input.end) out.end = { dateTime: input.end.toISOString() };
  return out;
}

export function createCalendarClient(auth: AuthClient): CalendarClient {
  return {
    async list(calendarId, timeMin, timeMax) {
      const params = new URLSearchParams({
        timeMin: timeMin.toISOString(),
        timeMax: timeMax.toISOString(),
        singleEvents: 'true',
        orderBy: 'startTime',
        maxResults: '2500',
      });
      const url = `${BASE}/${encodeURIComponent(calendarId)}/events?${params}`;
      const data = await gfetchJson<{ items?: ApiEvent[] }>(auth, url);
      return (data.items ?? []).map(toEvent);
    },

    async insert(calendarId, input) {
      const url = `${BASE}/${encodeURIComponent(calendarId)}/events`;
      const data = await gfetchJson<ApiEvent>(auth, url, {
        method: 'POST',
        json: toApiPayload(input),
      });
      return toEvent(data);
    },

    async patch(calendarId, eventId, patch) {
      const url = `${BASE}/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`;
      const data = await gfetchJson<ApiEvent>(auth, url, {
        method: 'PATCH',
        json: toApiPayload(patch),
      });
      return toEvent(data);
    },

    async delete(calendarId, eventId) {
      const url = `${BASE}/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`;
      await gfetch(auth, url, { method: 'DELETE' });
    },
  };
}

/**
 * One event's detail fields (read-only; nothing is written). null if the
 * event no longer exists.
 */
export async function getEventDetails(
  auth: AuthClient,
  calendarId: string,
  eventId: string,
): Promise<CalendarEventDetails | null> {
  const params = new URLSearchParams({
    fields: 'status,description,location,hangoutLink,conferenceData/entryPoints,attendees,htmlLink',
  });
  const url = `${BASE}/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}?${params}`;
  try {
    const data = await gfetchJson<ApiEventDetails>(auth, url);
    return data.status === 'cancelled' ? null : toEventDetails(data);
  } catch (err) {
    if (err instanceof GoogleApiError && (err.status === 404 || err.status === 410)) return null;
    throw err;
  }
}
