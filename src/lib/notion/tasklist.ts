import type { AuthClient } from '@/lib/google/client';
import type { CalendarListEntry } from '@/lib/google/calendarList';
import type { CalendarEvent } from '@/lib/google/calendar';
import type { EventTone } from '@/features/tasks/eventTone';
import { GRAY_PILL, type PillGroup } from '@/components/ui/pillColors';
import { env } from '@/lib/env';
import { addDays, formatJst, jstDate } from '@/lib/time/jst';

/**
 * The Notion「Tasklist」database, read and changed through the Apps Script
 * relay in gas/notion-relay (Notion's API can't be called from a browser).
 * It shows up as one more calendar among the account's other calendars.
 */
export const NOTION_TASKLIST_CALENDAR_ID = 'notion:tasklist';

export function isNotionCalendar(calendarId: string | undefined): boolean {
  return calendarId === NOTION_TASKLIST_CALENDAR_ID;
}

/** Shown only when the relay's URL is configured. */
export function notionTasklistCalendar(): CalendarListEntry | null {
  if (!env.notionRelayUrl) return null;
  return {
    id: NOTION_TASKLIST_CALENDAR_ID,
    name: 'Tasklist（Notion）',
    color: NOTION_TASKLIST_TONE.bar,
    primary: false,
    selected: true,
    writable: true,
  };
}

/** Block colors, measured from how the calendar app this UI follows draws the Tasklist. */
export const NOTION_TASKLIST_TONE: EventTone = {
  fill: '#4c4021',
  bar: '#f1c55d',
  title: '#fefabb',
  sub: '#b3985a',
  selectedText: '#ffffff',
};

/** The Tasklist's ステータス options, in its own order. */
export const NOTION_STATUSES = ['未着手', '実行中', '完了', '中止'] as const;
export const NOTION_STATUS_DONE = '完了';

/** The ステータス choices as grouped pills, colors measured from the calendar app's menu. */
export const NOTION_STATUS_GROUPS: PillGroup[] = [
  { label: 'To-do', options: [{ value: '未着手', label: '未着手', colors: GRAY_PILL }] },
  {
    label: 'In progress',
    options: [
      {
        value: '実行中',
        label: '実行中',
        colors: { bg: '#8a6d3f', dot: '#cd993f', text: '#f0ece6' },
      },
    ],
  },
  {
    label: 'Complete',
    options: [
      { value: '完了', label: '完了', colors: { bg: '#3a5e47', dot: '#589b6e', text: '#e6eae7' } },
      { value: '中止', label: '中止', colors: { bg: '#713f3c', dot: '#c65b53', text: '#ede6e6' } },
    ],
  },
];
/** 中止 items stay off the timeline. */
export const NOTION_STATUS_CANCELLED = '中止';

/** A timed item with no end time is drawn this long. */
const DEFAULT_MINUTES = 30;

export interface RelayItem {
  id: string;
  title: string;
  /** 'yyyy-MM-dd' for a date-only item, an ISO date-time otherwise. */
  start: string;
  /** Inclusive end, same form as start; null for a single date / no end time. */
  end: string | null;
  isDatetime: boolean;
  status: string | null;
  someday?: boolean;
  url?: string | null;
}

export class NotionRelayError extends Error {
  readonly code: string;
  constructor(message: string, code: string) {
    super(message);
    this.name = 'NotionRelayError';
    this.code = code;
  }
}

function ymdToJst(ymd: string): Date {
  const [y, m, d] = ymd.slice(0, 10).split('-').map(Number);
  return jstDate(y!, m!, d!);
}

/** One Tasklist item as a calendar event; null if its date can't be read. */
export function toCalendarEvent(item: RelayItem): CalendarEvent | null {
  if (!item.start) return null;
  let start: Date;
  let end: Date;
  if (item.isDatetime) {
    start = new Date(item.start);
    end = item.end ? new Date(item.end) : start;
    if (end.getTime() <= start.getTime())
      end = new Date(start.getTime() + DEFAULT_MINUTES * 60_000);
  } else {
    start = ymdToJst(item.start);
    // Notion's date range end is inclusive; a calendar's all-day end is exclusive.
    end = addDays(item.end ? ymdToJst(item.end) : start, 1);
  }
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
  return {
    id: item.id,
    summary: item.title,
    start,
    end,
    colorId: null,
    isAllDay: !item.isDatetime,
    selfResponseStatus: null,
    recurringEventId: null,
    eventType: 'default',
    notion: { status: item.status, someday: !!item.someday, url: item.url ?? null },
  };
}

function isoJst(date: Date): string {
  return formatJst(date, "yyyy-MM-dd'T'HH:mm:ssXXX");
}

type RelayResponse<T> = { ok: true; result: T } | { ok: false; code: string; error: string };

async function call<T>(auth: AuthClient, body: Record<string, unknown>): Promise<T> {
  const url = env.notionRelayUrl;
  if (!url) throw new NotionRelayError('Notion 連携が設定されていません', 'config');
  const send = async (forceRefresh: boolean): Promise<RelayResponse<T>> => {
    const token = await auth.ensureToken({ forceRefresh });
    // text/plain: Apps Script can't answer a CORS preflight, which JSON would trigger.
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ ...body, token }),
    });
    if (!res.ok) throw new NotionRelayError(`Notion 中継サーバーの応答 ${res.status}`, 'http');
    return (await res.json()) as RelayResponse<T>;
  };
  let r = await send(false);
  if (!r.ok && r.code === 'unauthenticated') r = await send(true);
  if (!r.ok) throw new NotionRelayError(`Notion：${r.error}`, r.code);
  return r.result;
}

export async function listTasklist(
  auth: AuthClient,
  from: Date,
  to: Date,
): Promise<CalendarEvent[]> {
  const items = await call<RelayItem[]>(auth, {
    op: 'list',
    from: isoJst(from),
    to: isoJst(to),
  });
  return items
    .map(toCalendarEvent)
    .filter((ev): ev is CalendarEvent => ev !== null)
    .sort((a, b) => a.start.getTime() - b.start.getTime());
}

export interface TasklistPatch {
  summary?: string;
  start?: Date;
  end?: Date;
  status?: string;
  someday?: boolean;
}

/** Changes an item's title, start/end (a timed item; the result is a range), status or いつかやる. */
export async function patchTasklistItem(
  auth: AuthClient,
  id: string,
  patch: TasklistPatch,
): Promise<CalendarEvent> {
  const item = await call<RelayItem>(auth, {
    op: 'update',
    id,
    ...(patch.summary !== undefined ? { title: patch.summary } : {}),
    ...(patch.start ? { start: isoJst(patch.start) } : {}),
    ...(patch.start && patch.end ? { end: isoJst(patch.end) } : {}),
    ...(patch.status !== undefined ? { status: patch.status } : {}),
    ...(patch.someday !== undefined ? { someday: patch.someday } : {}),
  });
  const ev = toCalendarEvent(item);
  if (!ev) throw new NotionRelayError('Notion：更新後の項目を読めませんでした', 'notion_error');
  return ev;
}

/** Moves an item to Notion's trash (restorable there for 30 days). */
export async function trashTasklistItem(auth: AuthClient, id: string): Promise<void> {
  try {
    await call<null>(auth, { op: 'trash', id });
  } catch (err) {
    // Already gone (deleted in Notion meanwhile): what was asked holds.
    if (err instanceof NotionRelayError && err.code === 'not_found') return;
    throw err;
  }
}
