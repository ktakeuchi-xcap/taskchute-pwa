import { TaskSource, type Task } from '@/features/tasks/types';

/**
 * Event ids of the meeting calendar's 勤務場所 (working location) entries,
 * as the meeting sync last saw them (kept in localStorage, so known from the
 * first paint after a reload).
 *
 * The sync removes such rows from TaskDB, but another device still on an
 * older version may add them back before its next run. Hiding them by id
 * keeps them off the day and out of workload whether or not a row is there
 * at the moment, so they don't flicker in and out.
 */
const STORAGE_KEY = 'taskchute.workingLocationEventIds';
/** Forgotten this long after the entry ends (the sync looks back 15 days). */
const KEEP_MS = 60 * 24 * 60 * 60_000;

type Known = Record<string, number>; // event id → when the entry ends (ms)

function load(): Known {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? (parsed as Known) : {};
  } catch {
    return {};
  }
}

let known: Known = load();

/** Records the working-location entries a sync just saw; drops long-past ones. */
export function rememberWorkingLocations(
  entries: ReadonlyArray<{ id: string; end: Date }>,
  now: Date = new Date(),
): void {
  const next: Known = {};
  for (const [id, end] of Object.entries(known)) {
    if (end + KEEP_MS > now.getTime()) next[id] = end;
  }
  for (const e of entries) next[e.id] = e.end.getTime();
  known = next;
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(known));
  } catch {
    // storage full / unavailable: still hidden for this session
  }
}

/** The tasks without meeting rows that are working-location entries. */
export function withoutWorkingLocations(tasks: Task[]): Task[] {
  if (Object.keys(known).length === 0) return tasks;
  const out = tasks.filter(
    (t) => !(t.source === TaskSource.Meeting && t.calendarEventId && t.calendarEventId in known),
  );
  return out.length === tasks.length ? tasks : out;
}

/** For tests. */
export function resetWorkingLocations(): void {
  known = {};
  try {
    globalThis.localStorage?.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}
