import type { Task } from '@/features/tasks/types';
import type { CalendarEvent } from '@/lib/google/calendar';

/**
 * Edits sent but not yet confirmed (optimistic updates still in flight).
 *
 * Moving several tasks at once sends one write per task, one after another.
 * A read that lands before the later writes are done (the re-read after the
 * first one, the 30s poll, a sync) would otherwise put those tasks back where
 * they were for a while — they "rolled back". Every fresh read is laid under
 * these pending edits, so what the user did stays on screen until its own
 * write settles.
 */
interface Pending<T> {
  seq: number;
  patch: Partial<T>;
}

let seq = 0;
const taskEdits = new Map<string, Pending<Task>>();
const eventEdits = new Map<string, Pending<CalendarEvent>>();
/** Events whose delete is in flight: kept off a fresh read until it settles. */
const eventDeletes = new Map<string, number>();

/**
 * Edits / deletes saved a moment ago, with the clock value when they landed.
 * A read that started before then may not contain them yet (it read the
 * sheet / calendar first and returned after), so such a read gets them
 * applied too; a read that started after them drops them.
 */
const settledTasks = new Map<string, Pending<Task>>();
const settledEvents = new Map<string, Pending<CalendarEvent>>();
const settledEventDeletes = new Map<string, number>();

/** Take before a read starts; pass to withPending*Edits with its result. */
export function editClock(): number {
  return seq;
}

const eventKey = (calendarId: string, eventId: string) => `${calendarId}\u0000${eventId}`;

/** Registers an edit of a task; returns its ticket for endTaskEdit. */
export function beginTaskEdit(taskId: string, patch: Partial<Task>): number {
  seq += 1;
  taskEdits.set(taskId, { seq, patch });
  return seq;
}

/**
 * Drops the edit (unless a newer edit of the same task replaced it). `saved`:
 * it was written, so a read already under way keeps it too (see settledTasks).
 */
export function endTaskEdit(taskId: string, ticket: number, saved = false): void {
  const p = taskEdits.get(taskId);
  if (p?.seq !== ticket) return;
  taskEdits.delete(taskId);
  if (saved) {
    seq += 1;
    settledTasks.set(taskId, { seq, patch: p.patch });
  }
}

/** Whether a newer edit of the task was made after this ticket. */
export function hasNewerTaskEdit(taskId: string, ticket: number): boolean {
  const p = taskEdits.get(taskId);
  return !!p && p.seq > ticket;
}

export function pendingTaskEditCount(): number {
  return taskEdits.size;
}

/** Settled entries a read started at `readStartedAt` may lack; prunes the ones it has. */
function settledSince<T>(
  settled: Map<string, T>,
  endedAt: (v: T) => number,
  readStartedAt?: number,
) {
  if (readStartedAt === undefined) return null;
  for (const [k, v] of settled) if (endedAt(v) <= readStartedAt) settled.delete(k);
  return settled.size > 0 ? settled : null;
}

/**
 * A fresh task list with the still-pending edits applied on top — and, given
 * when the read started (editClock), the edits saved while it was under way.
 */
export function withPendingTaskEdits(tasks: Task[], readStartedAt?: number): Task[] {
  const settled = settledSince(settledTasks, (v) => v.seq, readStartedAt);
  if (taskEdits.size === 0 && !settled) return tasks;
  let changed = false;
  const out = tasks.map((t) => {
    const p = taskEdits.get(t.taskId) ?? settled?.get(t.taskId);
    if (!p) return t;
    changed = true;
    return { ...t, ...p.patch };
  });
  if (!changed) return tasks;
  return out.sort((a, b) => a.scheduledStartTime.getTime() - b.scheduledStartTime.getTime());
}

export function beginEventEdit(
  calendarId: string,
  eventId: string,
  patch: Partial<CalendarEvent>,
): number {
  seq += 1;
  eventEdits.set(eventKey(calendarId, eventId), { seq, patch });
  return seq;
}

export function endEventEdit(
  calendarId: string,
  eventId: string,
  ticket: number,
  saved = false,
): void {
  const k = eventKey(calendarId, eventId);
  const p = eventEdits.get(k);
  if (p?.seq !== ticket) return;
  eventEdits.delete(k);
  if (saved) {
    seq += 1;
    settledEvents.set(k, { seq, patch: p.patch });
  }
}

/** Registers a delete of an event; returns its ticket for endEventDelete. */
export function beginEventDelete(calendarId: string, eventId: string): number {
  seq += 1;
  eventDeletes.set(eventKey(calendarId, eventId), seq);
  return seq;
}

export function endEventDelete(
  calendarId: string,
  eventId: string,
  ticket: number,
  saved = false,
): void {
  const k = eventKey(calendarId, eventId);
  if (eventDeletes.get(k) !== ticket) return;
  eventDeletes.delete(k);
  if (saved) {
    seq += 1;
    settledEventDeletes.set(k, seq);
  }
}

/** Edits and deletes of the calendar's events still in flight. */
export function pendingEventEditCount(calendarId: string): number {
  const prefix = `${calendarId}\u0000`;
  let n = 0;
  for (const k of eventEdits.keys()) if (k.startsWith(prefix)) n += 1;
  for (const k of eventDeletes.keys()) if (k.startsWith(prefix)) n += 1;
  return n;
}

/**
 * A fresh event list of one calendar with the still-pending edits applied on
 * top — and, given when the read started (editClock), those saved meanwhile.
 */
export function withPendingEventEdits(
  calendarId: string,
  events: CalendarEvent[],
  readStartedAt?: number,
): CalendarEvent[] {
  const settled = settledSince(settledEvents, (v) => v.seq, readStartedAt);
  const settledDeletes = settledSince(settledEventDeletes, (v) => v, readStartedAt);
  if (eventEdits.size === 0 && eventDeletes.size === 0 && !settled && !settledDeletes) {
    return events;
  }
  return events
    .filter((ev) => {
      const k = eventKey(calendarId, ev.id);
      return !eventDeletes.has(k) && !settledDeletes?.has(k);
    })
    .map((ev) => {
      const k = eventKey(calendarId, ev.id);
      const p = eventEdits.get(k) ?? settled?.get(k);
      return p ? { ...ev, ...p.patch } : ev;
    });
}

/** For tests. */
export function resetPendingEdits(): void {
  taskEdits.clear();
  eventEdits.clear();
  eventDeletes.clear();
  settledTasks.clear();
  settledEvents.clear();
  settledEventDeletes.clear();
}
