import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPendingDeletes, UNDO_WINDOW_MS, usePendingDeleteStore } from './pendingDeleteStore';

describe('pendingDeleteStore', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    flushPendingDeletes();
    vi.useRealTimers();
  });

  it('hides the task at once and commits the delete after the undo window', () => {
    const commit = vi.fn();
    usePendingDeleteStore.getState().request({ taskId: 'a', taskName: 'A' }, commit);
    expect(usePendingDeleteStore.getState().pendingIds.has('a')).toBe(true);
    expect(commit).not.toHaveBeenCalled();
    vi.advanceTimersByTime(UNDO_WINDOW_MS);
    expect(commit).toHaveBeenCalledWith('a');
    expect(usePendingDeleteStore.getState().pendingIds.has('a')).toBe(false);
  });

  it('never deletes once undone', () => {
    const commit = vi.fn();
    usePendingDeleteStore.getState().request({ taskId: 'b', taskName: 'B' }, commit);
    usePendingDeleteStore.getState().undo('b');
    vi.advanceTimersByTime(UNDO_WINDOW_MS * 2);
    expect(commit).not.toHaveBeenCalled();
    expect(usePendingDeleteStore.getState().pendingIds.has('b')).toBe(false);
    expect(usePendingDeleteStore.getState().latest).toBeNull();
  });

  it('commits immediately when flushed (page hidden)', () => {
    const commit = vi.fn();
    usePendingDeleteStore.getState().request({ taskId: 'c', taskName: 'C' }, commit);
    flushPendingDeletes();
    expect(commit).toHaveBeenCalledWith('c');
  });
});
