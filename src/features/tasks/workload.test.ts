import { describe, expect, it } from 'vitest';
import { jstDate } from '@/lib/time/jst';
import {
  estimateDayEndFromSchedule,
  DAILY_CAPACITY_MINUTES,
  estimateDayEnd,
  expectedProgressPercent,
  sumEstimateMinutes,
  WORKDAY_START_HOUR,
} from './workload';
import { TaskSource, TaskStatus, type Task } from './types';

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    taskId: 't1',
    taskName: 'task',
    category: null,
    estimateMinutes: 30,
    scheduledStartTime: new Date('2026-07-15T10:00:00+09:00'),
    scheduledEndTime: new Date('2026-07-15T10:30:00+09:00'),
    actualStartTime: null,
    actualEndTime: null,
    status: TaskStatus.NotStarted,
    calendarEventId: '',
    source: null,
    recurringEventId: null,
    countsTowardWorkload: true,
    ...overrides,
  };
}

describe('sumEstimateMinutes', () => {
  it('sums estimateMinutes across tasks', () => {
    expect(
      sumEstimateMinutes([makeTask({ estimateMinutes: 30 }), makeTask({ estimateMinutes: 45 })]),
    ).toBe(75);
  });

  it('excludes tasks with countsTowardWorkload false', () => {
    const tasks = [
      makeTask({ estimateMinutes: 30, countsTowardWorkload: true }),
      makeTask({ estimateMinutes: 45, countsTowardWorkload: false }),
      makeTask({ estimateMinutes: 20, source: TaskSource.Meeting, countsTowardWorkload: false }),
    ];
    expect(sumEstimateMinutes(tasks)).toBe(30);
  });

  it('returns 0 for undefined', () => {
    expect(sumEstimateMinutes(undefined)).toBe(0);
  });
});

describe('expectedProgressPercent', () => {
  it('is 0 before the workday starts', () => {
    const before = jstDate(2026, 7, 15, WORKDAY_START_HOUR - 1, 0);
    expect(expectedProgressPercent(before)).toBe(0);
  });

  it('is 50 halfway through the workday', () => {
    const halfwayMinutes = DAILY_CAPACITY_MINUTES / 2;
    const halfway = new Date(
      jstDate(2026, 7, 15, WORKDAY_START_HOUR, 0).getTime() + halfwayMinutes * 60_000,
    );
    expect(expectedProgressPercent(halfway)).toBeCloseTo(50, 5);
  });

  it('caps at 100 once the workday capacity has fully elapsed', () => {
    const after = new Date(
      jstDate(2026, 7, 15, WORKDAY_START_HOUR, 0).getTime() +
        (DAILY_CAPACITY_MINUTES + 60) * 60_000,
    );
    expect(expectedProgressPercent(after)).toBe(100);
  });
});

describe('estimateDayEnd', () => {
  const now = new Date('2026-07-15T14:32:00+09:00');

  it('lays every unfinished task end to end from now', () => {
    const result = estimateDayEnd(
      [makeTask({ estimateMinutes: 30 }), makeTask({ taskId: 't2', estimateMinutes: 60 })],
      now,
    );
    expect(result.remainingMinutes).toBe(90);
    expect(result.endsAt).toEqual(new Date('2026-07-15T16:02:00+09:00'));
  });

  it('counts only the unspent part of an in-progress task', () => {
    const result = estimateDayEnd(
      [
        makeTask({
          status: TaskStatus.InProgress,
          estimateMinutes: 30,
          actualStartTime: new Date('2026-07-15T14:08:00+09:00'),
        }),
      ],
      now,
    );
    expect(result.remainingMinutes).toBe(6);
  });

  it('never goes negative for an overrunning task', () => {
    const result = estimateDayEnd(
      [
        makeTask({
          status: TaskStatus.InProgress,
          estimateMinutes: 15,
          actualStartTime: new Date('2026-07-15T13:00:00+09:00'),
        }),
      ],
      now,
    );
    expect(result.remainingMinutes).toBe(0);
    expect(result.endsAt).toEqual(now);
  });

  it('skips done tasks and all-day meetings, but includes tasks not counted toward workload', () => {
    const result = estimateDayEnd(
      [
        makeTask({ status: TaskStatus.Done, estimateMinutes: 60 }),
        makeTask({ taskId: 'm', source: TaskSource.Meeting, estimateMinutes: 0 }),
        makeTask({ taskId: 'x', estimateMinutes: 20, countsTowardWorkload: false }),
      ],
      now,
    );
    expect(result.remainingMinutes).toBe(20);
  });
});

describe('estimateDayEndFromSchedule', () => {
  it('lays the unfinished tasks end to end from the first scheduled start', () => {
    const tasks = [
      makeTask({
        taskId: 'a',
        scheduledStartTime: jstDate(2026, 12, 23, 9, 30),
        estimateMinutes: 60,
      }),
      makeTask({
        taskId: 'b',
        scheduledStartTime: jstDate(2026, 12, 23, 13, 0),
        estimateMinutes: 30,
      }),
      makeTask({
        taskId: 'c',
        scheduledStartTime: jstDate(2026, 12, 23, 9, 0),
        estimateMinutes: 45,
        status: TaskStatus.Done,
      }),
    ];
    const est = estimateDayEndFromSchedule(tasks);
    expect(est?.remainingMinutes).toBe(90);
    expect(est?.endsAt).toEqual(jstDate(2026, 12, 23, 11, 0));
  });

  it('is null when nothing is left', () => {
    expect(estimateDayEndFromSchedule([makeTask({ status: TaskStatus.Done })])).toBeNull();
    expect(estimateDayEndFromSchedule([])).toBeNull();
  });
});
