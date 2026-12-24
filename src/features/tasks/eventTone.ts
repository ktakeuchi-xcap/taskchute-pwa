import { TaskSource, TaskStatus, type Task } from './types';
import { isNotionCalendar, NOTION_TASKLIST_TONE } from '@/lib/notion/tasklist';

/**
 * Colors for a task/meeting block on the dark day view, by status: not
 * started is a neutral gray (most of the day's blocks, so it stays quiet),
 * in progress yellow, done green, and meetings the meeting calendar's
 * brown. Display only — the colors written to Google Calendar are unchanged.
 *
 * Values are measured from the calendar app this UI follows: a dark fill,
 * a brighter 3.5px strip on the left edge, a near-white title and a
 * tinted secondary line.
 */
export interface EventTone {
  fill: string;
  bar: string;
  title: string;
  sub: string;
  /** Text on a selected block, which is drawn solid in `bar`. */
  selectedText: string;
}

export const EVENT_TONES = {
  notStarted: {
    fill: '#373737',
    bar: '#8c8c8c',
    title: '#ebebeb',
    sub: '#9b9b9b',
    selectedText: '#191919',
  },
  inProgress: {
    fill: '#594a1f',
    bar: '#e8b931',
    title: '#fdf3d6',
    sub: '#cdb878',
    selectedText: '#2a2108',
  },
  done: {
    fill: '#334837',
    bar: '#6fae7b',
    title: '#defee5',
    sub: '#8da892',
    selectedText: '#0f2414',
  },
  meeting: {
    fill: '#5a3624',
    bar: '#ee814b',
    title: '#fbebce',
    sub: '#c68a6d',
    selectedText: '#2b1408',
  },
} as const satisfies Record<string, EventTone>;

export type EventToneKey = keyof typeof EVENT_TONES;

export function eventToneKey(task: Task): EventToneKey {
  if (task.source === TaskSource.Meeting) return 'meeting';
  if (task.status === TaskStatus.InProgress) return 'inProgress';
  if (task.status === TaskStatus.Done) return 'done';
  return 'notStarted';
}

/** Blocks whose time has fully passed are drawn with dimmed text, as in the calendar. */
export function isPastEvent(task: Task, now: Date): boolean {
  return task.status !== TaskStatus.InProgress && task.scheduledEndTime.getTime() <= now.getTime();
}

/** Text opacity for a past block (title and time line), matched to the calendar's dimming. */
export const PAST_TEXT_OPACITY = 0.45;

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mix(a: string, b: string, t: number): string {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  const c = ca.map((v, i) => Math.round(v + (cb[i]! - v) * t));
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

const toneCache = new Map<string, EventTone>();

/**
 * A tone built from a Google calendar's own color (for events shown from
 * the user's other calendars), in the same shape as the fixed tones: a dark
 * fill tinted by the color, the color itself as the strip, near-white title.
 */
export function toneFromCalendarColor(color: string): EventTone {
  const cached = toneCache.get(color);
  if (cached) return cached;
  const [r, g, b] = hexToRgb(color);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const tone: EventTone = {
    fill: mix('#191919', color, 0.38),
    bar: color,
    title: mix(color, '#ffffff', 0.85),
    sub: mix(color, '#cfcfcf', 0.45),
    selectedText: luminance > 0.55 ? '#191919' : '#ffffff',
  };
  toneCache.set(color, tone);
  return tone;
}

/** The colors a block / row / panel uses for this task. */
export function eventTone(task: Task): EventTone {
  if (isNotionCalendar(task.external?.calendarId)) return NOTION_TASKLIST_TONE;
  return task.external
    ? toneFromCalendarColor(task.external.color)
    : EVENT_TONES[eventToneKey(task)];
}
