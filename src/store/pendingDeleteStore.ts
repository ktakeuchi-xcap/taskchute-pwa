import { create } from 'zustand';

/** How long a deleted task can still be brought back before the delete is actually sent. */
export const UNDO_WINDOW_MS = 5000;

interface PendingDelete {
  taskId: string;
  taskName: string;
}

interface PendingDeleteState {
  /** Tasks hidden from the UI but not yet deleted from Sheets/Calendar. */
  pendingIds: ReadonlySet<string>;
  /** The most recent pending delete — the one the undo toast offers to restore. */
  latest: PendingDelete | null;
  request: (item: PendingDelete, commit: (taskId: string) => void) => void;
  undo: (taskId: string) => void;
}

const timers = new Map<string, { timer: number; commit: () => void }>();

function settle(taskId: string) {
  const entry = timers.get(taskId);
  if (!entry) return;
  window.clearTimeout(entry.timer);
  timers.delete(taskId);
}

/**
 * Delete-with-undo: a delete is first only hidden (pendingIds) and the
 * real delete — the same repository call as before — runs after
 * UNDO_WINDOW_MS unless undone. Leaving the page (tab hidden/closed)
 * commits every pending delete immediately, so one is never silently lost.
 */
export const usePendingDeleteStore = create<PendingDeleteState>((set, get) => ({
  pendingIds: new Set(),
  latest: null,
  request: ({ taskId, taskName }, commit) => {
    settle(taskId);
    const run = () => {
      timers.delete(taskId);
      commit(taskId);
      set((s) => {
        const next = new Set(s.pendingIds);
        next.delete(taskId);
        return { pendingIds: next, latest: s.latest?.taskId === taskId ? null : s.latest };
      });
    };
    timers.set(taskId, { timer: window.setTimeout(run, UNDO_WINDOW_MS), commit: run });
    set((s) => ({ pendingIds: new Set(s.pendingIds).add(taskId), latest: { taskId, taskName } }));
  },
  undo: (taskId) => {
    settle(taskId);
    const next = new Set(get().pendingIds);
    next.delete(taskId);
    set((s) => ({ pendingIds: next, latest: s.latest?.taskId === taskId ? null : s.latest }));
  },
}));

export function flushPendingDeletes(): void {
  for (const { commit } of [...timers.values()]) commit();
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushPendingDeletes();
  });
}
