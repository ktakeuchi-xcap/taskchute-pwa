import { describe, expect, it } from 'vitest';
import { assertSingleOccurrence, SeriesEditRefusedError } from './singleOccurrence';

describe('assertSingleOccurrence', () => {
  it('allows one occurrence of a repeating event, and a standalone event', () => {
    expect(() =>
      assertSingleOccurrence({ calendarEventId: 'abc_20261225T113000Z', recurringEventId: 'abc' }),
    ).not.toThrow();
    expect(() =>
      assertSingleOccurrence({ calendarEventId: 'one', recurringEventId: null }),
    ).not.toThrow();
  });

  it('refuses the whole series, or no event at all', () => {
    expect(() =>
      assertSingleOccurrence({ calendarEventId: 'abc', recurringEventId: 'abc' }),
    ).toThrow(SeriesEditRefusedError);
    expect(() => assertSingleOccurrence({ calendarEventId: '', recurringEventId: null })).toThrow(
      SeriesEditRefusedError,
    );
  });
});
