import { formatJst, jstDate } from '@/lib/time/jst';
import { TaskStatus, type Task } from './types';

/** A day's capacity for the workload bar/summary — 480 minutes (8 hours) = 100%. */
export const DAILY_CAPACITY_MINUTES = 480;

/** Assumed workday start (JST) the capacity is measured from — see the workload gauge's progress line. */
export const WORKDAY_START_HOUR = 9;

export function sumEstimateMinutes(tasks: Task[] | undefined): number {
  return (tasks ?? [])
    .filter((t) => t.countsTowardWorkload)
    .reduce((sum, t) => sum + t.estimateMinutes, 0);
}

/**
 * What % of today's capacity should be done by now, assuming a flat
 * WORKDAY_START_HOUR-to-(+DAILY_CAPACITY_MINUTES) workday. Clamped to
 * 0-100 outside that window (before start, or once the day's capacity has
 * fully elapsed).
 */
export function expectedProgressPercent(now: Date): number {
  const start = jstDate(
    Number(formatJst(now, 'yyyy')),
    Number(formatJst(now, 'MM')),
    Number(formatJst(now, 'dd')),
    WORKDAY_START_HOUR,
    0,
  );
  const elapsedMinutes = (now.getTime() - start.getTime()) / 60_000;
  return Math.max(0, Math.min(100, (elapsedMinutes / DAILY_CAPACITY_MINUTES) * 100));
}

export interface DayEndEstimate {
  /** Minutes of planned work still left today (in-progress tasks count only their unspent estimate). */
  remainingMinutes: number;
  /** now + remainingMinutes — when today's plan finishes if worked straight through. */
  endsAt: Date;
}

/**
 * TaskChute-style "when will today end" estimate: everything not yet done
 * today, laid end to end from now. An in-progress task contributes only
 * what's left of its estimate (never negative once it overruns); all-day
 * meetings have no duration and are skipped. Counted regardless of
 * countsTowardWorkload — this is about the clock, not billable effort.
 */
export function estimateDayEnd(todaysTasks: Task[], now: Date): DayEndEstimate {
  let remaining = 0;
  for (const t of todaysTasks) {
    if (t.status === TaskStatus.Done || t.estimateMinutes <= 0) continue;
    if (t.status === TaskStatus.InProgress) {
      const startedAt = t.actualStartTime ?? t.scheduledStartTime;
      const elapsed = (now.getTime() - startedAt.getTime()) / 60_000;
      remaining += Math.max(0, t.estimateMinutes - elapsed);
    } else {
      remaining += t.estimateMinutes;
    }
  }
  const remainingMinutes = Math.ceil(remaining);
  return { remainingMinutes, endsAt: new Date(now.getTime() + remainingMinutes * 60_000) };
}

/**
 * The same estimate for a day other than today: the day's unfinished tasks
 * laid end to end from the first one's scheduled start (there is no "now"
 * to start from). null when nothing is left on that day.
 */
export function estimateDayEndFromSchedule(daysTasks: Task[]): DayEndEstimate | null {
  const left = daysTasks.filter((t) => t.status !== TaskStatus.Done && t.estimateMinutes > 0);
  if (left.length === 0) return null;
  const firstStart = Math.min(...left.map((t) => t.scheduledStartTime.getTime()));
  const remainingMinutes = left.reduce((sum, t) => sum + t.estimateMinutes, 0);
  return { remainingMinutes, endsAt: new Date(firstStart + remainingMinutes * 60_000) };
}
