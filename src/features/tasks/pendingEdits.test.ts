import { afterEach, describe, expect, it } from 'vitest';
import type { CalendarEvent } from '@/lib/google/calendar';
import {
  beginEventDelete,
  endEventDelete,
  pendingEventEditCount,
  resetPendingEdits,
  withPendingEventEdits,
} from './pendingEdits';

const ev = (id: string): CalendarEvent => ({
  id,
  summary: id,
  start: new Date('2026-12-23T10:00:00+09:00'),
  end: new Date('2026-12-23T11:00:00+09:00'),
  colorId: null,
  isAllDay: false,
  selfResponseStatus: null,
  recurringEventId: null,
});

afterEach(() => resetPendingEdits());

describe('event deletes in flight', () => {
  it('keep the event off a fresh read until the delete settles', () => {
    const ticket = beginEventDelete('cal', 'a');
    expect(pendingEventEditCount('cal')).toBe(1);
    expect(withPendingEventEdits('cal', [ev('a'), ev('b')]).map((e) => e.id)).toEqual(['b']);
    // Same event id in another calendar is not affected.
    expect(withPendingEventEdits('other', [ev('a')]).map((e) => e.id)).toEqual(['a']);
    endEventDelete('cal', 'a', ticket);
    expect(pendingEventEditCount('cal')).toBe(0);
    expect(withPendingEventEdits('cal', [ev('a')]).map((e) => e.id)).toEqual(['a']);
  });
});
