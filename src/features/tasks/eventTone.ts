import { TaskSource, TaskStatus, type Task } from './types';

/**
 * Colors for a task/meeting block on the dark day view. Each tone mirrors
 * the color the same event carries in the user's Google Calendar (the
 * Taskchute calendar colors events by status — not started purple, in
 * progress yellow, done green — and meetings show in the meeting
 * calendar's brown), so a block reads the same here as it does there.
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
    fill: '#463b60',
    bar: '#9a6cf0',
    title: '#fdf6fe',
    sub: '#a393cb',
    selectedText: '#ffffff',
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
