import { describe, expect, it } from 'vitest';
import { eventToneKey, isPastEvent } from './eventTone';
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

describe('eventToneKey', () => {
  it('follows task status, and meetings always use the meeting tone', () => {
    expect(eventToneKey(makeTask())).toBe('notStarted');
    expect(eventToneKey(makeTask({ status: TaskStatus.InProgress }))).toBe('inProgress');
    expect(eventToneKey(makeTask({ status: TaskStatus.Done }))).toBe('done');
    expect(
      eventToneKey(makeTask({ source: TaskSource.Meeting, status: TaskStatus.InProgress })),
    ).toBe('meeting');
  });
});

describe('isPastEvent', () => {
  it('is past once the scheduled end has passed, unless still running', () => {
    const after = new Date('2026-07-15T11:00:00+09:00');
    const before = new Date('2026-07-15T10:15:00+09:00');
    expect(isPastEvent(makeTask(), after)).toBe(true);
    expect(isPastEvent(makeTask(), before)).toBe(false);
    expect(isPastEvent(makeTask({ status: TaskStatus.InProgress }), after)).toBe(false);
  });
});
