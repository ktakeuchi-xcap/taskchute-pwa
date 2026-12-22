import { gfetchJson } from './fetcher';
import type { AuthClient } from './client';

/** One calendar in the signed-in account's Google Calendar list. */
export interface CalendarListEntry {
  id: string;
  /** The user's own name for it if they renamed it, else the calendar's name. */
  name: string;
  /** #rrggbb, as Google Calendar shows it. */
  color: string;
  primary: boolean;
  /** Whether it is checked (shown) in Google Calendar itself. */
  selected: boolean;
  /** The account may change its events (accessRole owner / writer). */
  writable: boolean;
}

interface ApiCalendarListEntry {
  id: string;
  summary?: string;
  summaryOverride?: string;
  backgroundColor?: string;
  primary?: boolean;
  selected?: boolean;
  accessRole?: string;
}

const ENDPOINT = 'https://www.googleapis.com/calendar/v3/users/me/calendarList';
const FALLBACK_COLOR = '#8c8c8c';

/** Read-only: needs the calendar.calendarlist.readonly scope. */
export async function fetchCalendarList(auth: AuthClient): Promise<CalendarListEntry[]> {
  const out: CalendarListEntry[] = [];
  let pageToken: string | undefined;
  do {
    const params = new URLSearchParams({ maxResults: '250' });
    if (pageToken) params.set('pageToken', pageToken);
    const data = await gfetchJson<{ items?: ApiCalendarListEntry[]; nextPageToken?: string }>(
      auth,
      `${ENDPOINT}?${params}`,
    );
    for (const c of data.items ?? []) {
      out.push({
        id: c.id,
        name: c.summaryOverride || c.summary || c.id,
        color: /^#[0-9a-f]{6}$/i.test(c.backgroundColor ?? '')
          ? c.backgroundColor!
          : FALLBACK_COLOR,
        primary: !!c.primary,
        selected: !!c.selected,
        writable: c.accessRole === 'owner' || c.accessRole === 'writer',
      });
    }
    pageToken = data.nextPageToken;
  } while (pageToken);
  return out;
}
