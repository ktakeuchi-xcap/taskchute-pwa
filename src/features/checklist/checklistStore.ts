import { create } from 'zustand';

/**
 * Quick checklist: small / instant to-dos below the 15-minute task floor.
 * Kept in this browser only (localStorage) — never written to the TaskDB,
 * calendars or Google ToDo, so no other integration sees it.
 */
export const CHECKLIST_STORAGE_KEY = 'taskchute.quickChecklist';

/** Width of the side panel on a wide screen (the page narrows by this much). */
export const CHECKLIST_PANEL_PX = 300;

export interface ChecklistItem {
  id: string;
  title: string;
  done: boolean;
  /** epoch ms */
  createdAt: number;
  /** epoch ms when checked; null while open. */
  doneAt: number | null;
}

function isItem(v: unknown): v is ChecklistItem {
  if (!v || typeof v !== 'object') return false;
  const o = v as Record<string, unknown>;
  return (
    typeof o.id === 'string' &&
    typeof o.title === 'string' &&
    typeof o.done === 'boolean' &&
    typeof o.createdAt === 'number' &&
    (o.doneAt === null || typeof o.doneAt === 'number')
  );
}

export function readChecklist(): ChecklistItem[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(CHECKLIST_STORAGE_KEY) ?? '[]');
    return Array.isArray(raw) ? raw.filter(isItem) : [];
  } catch {
    return [];
  }
}

function save(items: ChecklistItem[]) {
  try {
    localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // storage full / disabled: keep working in memory
  }
}

function newId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

interface ChecklistState {
  items: ChecklistItem[];
  /** The side panel (not persisted). */
  open: boolean;
  setOpen: (open: boolean) => void;
  toggleOpen: () => void;
  /** Adds to the end of the open items. Blank titles are ignored. */
  add: (title: string) => void;
  toggle: (id: string) => void;
  rename: (id: string, title: string) => void;
  remove: (id: string) => void;
  clearDone: () => void;
  /** Picks up changes made in another tab / window. */
  reload: () => void;
}

export const useChecklistStore = create<ChecklistState>((set, get) => {
  const commit = (items: ChecklistItem[]) => {
    save(items);
    set({ items });
  };
  return {
    items: readChecklist(),
    open: false,
    setOpen: (open) => set({ open }),
    toggleOpen: () => set((s) => ({ open: !s.open })),
    add: (title) => {
      const t = title.trim();
      if (!t) return;
      commit([
        ...get().items,
        { id: newId(), title: t, done: false, createdAt: Date.now(), doneAt: null },
      ]);
    },
    toggle: (id) =>
      commit(
        get().items.map((i) =>
          i.id === id ? { ...i, done: !i.done, doneAt: i.done ? null : Date.now() } : i,
        ),
      ),
    rename: (id, title) => {
      const t = title.trim();
      if (!t) return;
      commit(get().items.map((i) => (i.id === id ? { ...i, title: t } : i)));
    },
    remove: (id) => commit(get().items.filter((i) => i.id !== id)),
    clearDone: () => commit(get().items.filter((i) => !i.done)),
    reload: () => set({ items: readChecklist() }),
  };
});

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === CHECKLIST_STORAGE_KEY) useChecklistStore.getState().reload();
  });
}
