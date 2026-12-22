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

  it('undoes a batch delete together and keeps the others from committing', () => {
    const commit = vi.fn();
    usePendingDeleteStore.getState().requestMany(
      [
        { taskId: 'm1', taskName: 'M1' },
        { taskId: 'm2', taskName: 'M2' },
      ],
      commit,
    );
    const { pendingIds, latest } = usePendingDeleteStore.getState();
    expect([...pendingIds]).toEqual(expect.arrayContaining(['m1', 'm2']));
    expect(latest?.batchIds).toEqual(['m1', 'm2']);
    usePendingDeleteStore.getState().undo(latest!.taskId);
    vi.advanceTimersByTime(UNDO_WINDOW_MS * 2);
    expect(commit).not.toHaveBeenCalled();
    expect(usePendingDeleteStore.getState().pendingIds.size).toBe(0);
    expect(usePendingDeleteStore.getState().latest).toBeNull();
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
