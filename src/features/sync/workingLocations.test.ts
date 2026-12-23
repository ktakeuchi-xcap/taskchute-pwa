import { afterEach, describe, expect, it } from 'vitest';
import { TaskSource, TaskStatus, type Task } from '@/features/tasks/types';
import {
  rememberWorkingLocations,
  resetWorkingLocations,
  withoutWorkingLocations,
} from './workingLocations';

const at = new Date('2026-12-23T09:00:00+09:00');
const row = (id: string, source: Task['source']): Task => ({
  taskId: `t-${id}`,
  taskName: id,
  category: null,
  estimateMinutes: 540,
  scheduledStartTime: at,
  scheduledEndTime: new Date(at.getTime() + 9 * 3600_000),
  actualStartTime: null,
  actualEndTime: null,
  status: TaskStatus.NotStarted,
  calendarEventId: id,
  source,
  recurringEventId: null,
  countsTowardWorkload: true,
});

afterEach(() => resetWorkingLocations());

describe('working-location rows', () => {
  it('are hidden by event id, even while a row is still in TaskDB', () => {
    rememberWorkingLocations([{ id: 'wl', end: new Date(at.getTime() + 9 * 3600_000) }], at);
    const tasks = [row('wl', TaskSource.Meeting), row('mtg', TaskSource.Meeting), row('wl', null)];
    expect(withoutWorkingLocations(tasks).map((t) => [t.calendarEventId, t.source])).toEqual([
      ['mtg', TaskSource.Meeting],
      ['wl', null],
    ]);
  });

  it('are forgotten long after they end', () => {
    rememberWorkingLocations([{ id: 'old', end: at }], at);
    rememberWorkingLocations([], new Date(at.getTime() + 61 * 24 * 3600_000));
    expect(withoutWorkingLocations([row('old', TaskSource.Meeting)])).toHaveLength(1);
  });
});
