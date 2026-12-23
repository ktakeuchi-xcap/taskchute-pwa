import { create } from 'zustand';

/**
 * Quick checklist: small / instant to-dos below the 15-minute task floor.
 * Kept in this browser only (localStorage) — never written to the TaskDB,
 * calendars or Google ToDo, so no other integration sees it.
 *
 * Items form a tree (parentId) up to MAX_CHECKLIST_DEPTH levels; siblings
 * keep the order they have in `items`.
 */
export const CHECKLIST_STORAGE_KEY = 'taskchute.quickChecklist';

/** Width of the side panel on a wide screen (the page narrows by this much). */
export const CHECKLIST_PANEL_PX = 300;

/** Levels of nesting: top level + 2 below it. */
export const MAX_CHECKLIST_DEPTH = 3;

/** open → checked (done) or long-pressed away (cancelled, shown with ×). */
export type ChecklistStatus = 'open' | 'done' | 'cancelled';

export interface ChecklistItem {
  id: string;
  title: string;
  status: ChecklistStatus;
  /** null = top level. */
  parentId: string | null;
  /** epoch ms */
  createdAt: number;
  /** epoch ms when done / cancelled; null while open. */
  closedAt: number | null;
}

const STATUSES: readonly string[] = ['open', 'done', 'cancelled'];

/** Accepts the stored shape, including the first version's `done` / `doneAt` items. */
function toItem(v: unknown): ChecklistItem | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  if (typeof o.id !== 'string' || typeof o.title !== 'string' || typeof o.createdAt !== 'number') {
    return null;
  }
  const status: ChecklistStatus | null =
    typeof o.status === 'string' && STATUSES.includes(o.status)
      ? (o.status as ChecklistStatus)
      : typeof o.done === 'boolean'
        ? o.done
          ? 'done'
          : 'open'
        : null;
  if (!status) return null;
  const closed = o.closedAt ?? o.doneAt;
  return {
    id: o.id,
    title: o.title,
    status,
    parentId: typeof o.parentId === 'string' ? o.parentId : null,
    createdAt: o.createdAt,
    closedAt: status !== 'open' && typeof closed === 'number' ? closed : null,
  };
}

export function readChecklist(): ChecklistItem[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(CHECKLIST_STORAGE_KEY) ?? '[]');
    if (!Array.isArray(raw)) return [];
    const items = raw.map(toItem).filter((i): i is ChecklistItem => i !== null);
    // A parent that is gone (or broken data) puts the child back on top.
    const ids = new Set(items.map((i) => i.id));
    return items.map((i) =>
      i.parentId && (!ids.has(i.parentId) || i.parentId === i.id) ? { ...i, parentId: null } : i,
    );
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

/** The item's id plus every id below it. */
export function subtreeIds(items: ChecklistItem[], id: string): Set<string> {
  const out = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const i of items) {
      if (i.parentId && out.has(i.parentId) && !out.has(i.id)) {
        out.add(i.id);
        grew = true;
      }
    }
  }
  return out;
}

/** 0 for top level. */
export function depthOf(items: ChecklistItem[], id: string): number {
  const byId = new Map(items.map((i) => [i.id, i]));
  let d = 0;
  let p = byId.get(id)?.parentId ?? null;
  while (p && d < 50) {
    d += 1;
    p = byId.get(p)?.parentId ?? null;
  }
  return d;
}

/** Levels below the item (0 = no children). */
export function heightOf(items: ChecklistItem[], id: string): number {
  const kids = items.filter((i) => i.parentId === id);
  return kids.length === 0 ? 0 : 1 + Math.max(...kids.map((k) => heightOf(items, k.id)));
}

/** Items in display order (depth-first, siblings in array order) with their depth. */
export function flattenTree(items: ChecklistItem[]): { item: ChecklistItem; depth: number }[] {
  const out: { item: ChecklistItem; depth: number }[] = [];
  const walk = (parentId: string | null, depth: number) => {
    for (const i of items) {
      if (i.parentId === parentId) {
        out.push({ item: i, depth });
        walk(i.id, depth + 1);
      }
    }
  };
  walk(null, 0);
  return out;
}

interface ChecklistState {
  items: ChecklistItem[];
  /** The side panel (not persisted). */
  open: boolean;
  setOpen: (open: boolean) => void;
  toggleOpen: () => void;
  /**
   * Adds a blank-trimmed item (blank titles are ignored) at the end of the
   * top level, or as the last child of `parentId`. Returns its id.
   */
  add: (title: string, parentId?: string | null) => string | null;
  /** Click: open → done; done / cancelled → open. Closing a parent closes its open children too. */
  toggle: (id: string) => void;
  /** Long press: → cancelled (with its open children); a cancelled one goes back to open. */
  cancel: (id: string) => void;
  rename: (id: string, title: string) => void;
  /** Under the previous sibling (Tab). No-op at the depth limit or without one. */
  indent: (id: string) => void;
  /** Up one level, right after the old parent (Shift+Tab). */
  outdent: (id: string) => void;
  /**
   * Moves the item (with everything below it) under `parentId` (null = top
   * level), just before sibling `beforeId` or after the last one when null.
   * No-op if that would put it inside itself or past the depth limit.
   */
  moveTo: (id: string, parentId: string | null, beforeId: string | null) => void;
  /** One place up (-1) or down (+1) among its siblings (Alt+↑ / Alt+↓). */
  moveBy: (id: string, step: -1 | 1) => void;
  /** Removes the item and everything below it. */
  remove: (id: string) => void;
  /** Removes done / cancelled items (with what is below them). */
  clearDone: () => void;
  /** Picks up changes made in another tab / window. */
  reload: () => void;
}

export const useChecklistStore = create<ChecklistState>((set, get) => {
  const commit = (items: ChecklistItem[]) => {
    save(items);
    set({ items });
  };
  /** Sets `status` on the item and on its still-open descendants. */
  const close = (id: string, status: 'done' | 'cancelled') => {
    const items = get().items;
    const ids = subtreeIds(items, id);
    const now = Date.now();
    commit(
      items.map((i) =>
        i.id === id || (ids.has(i.id) && i.status === 'open') ? { ...i, status, closedAt: now } : i,
      ),
    );
  };
  const reopen = (id: string) =>
    commit(get().items.map((i) => (i.id === id ? { ...i, status: 'open', closedAt: null } : i)));

  return {
    items: readChecklist(),
    open: false,
    setOpen: (open) => set({ open }),
    toggleOpen: () => set((s) => ({ open: !s.open })),
    add: (title, parentId = null) => {
      const t = title.trim();
      if (!t) return null;
      const items = get().items;
      const parent = parentId ? items.find((i) => i.id === parentId) : undefined;
      // At the depth limit the new item goes beside the parent instead.
      const pid = !parent
        ? null
        : depthOf(items, parent.id) < MAX_CHECKLIST_DEPTH - 1
          ? parent.id
          : parent.parentId;
      const item: ChecklistItem = {
        id: newId(),
        title: t,
        status: 'open',
        parentId: pid,
        createdAt: Date.now(),
        closedAt: null,
      };
      if (!pid) {
        commit([...items, item]);
      } else {
        // Right after the parent's last descendant, so array order stays tree order.
        const below = subtreeIds(items, pid);
        let at = 0;
        items.forEach((i, idx) => {
          if (below.has(i.id)) at = idx + 1;
        });
        commit([...items.slice(0, at), item, ...items.slice(at)]);
      }
      return item.id;
    },
    toggle: (id) => {
      const item = get().items.find((i) => i.id === id);
      if (!item) return;
      if (item.status === 'open') close(id, 'done');
      else reopen(id);
    },
    cancel: (id) => {
      const item = get().items.find((i) => i.id === id);
      if (!item) return;
      if (item.status === 'cancelled') reopen(id);
      else close(id, 'cancelled');
    },
    rename: (id, title) => {
      const t = title.trim();
      if (!t) return;
      commit(get().items.map((i) => (i.id === id ? { ...i, title: t } : i)));
    },
    indent: (id) => {
      const items = get().items;
      const item = items.find((i) => i.id === id);
      if (!item) return;
      const siblings = items.filter((i) => i.parentId === item.parentId);
      const prev = siblings[siblings.indexOf(item) - 1];
      if (!prev) return;
      if (depthOf(items, prev.id) + 1 + heightOf(items, id) > MAX_CHECKLIST_DEPTH - 1) return;
      commit(items.map((i) => (i.id === id ? { ...i, parentId: prev.id } : i)));
    },
    outdent: (id) => {
      const items = get().items;
      const item = items.find((i) => i.id === id);
      const parent = item?.parentId ? items.find((i) => i.id === item.parentId) : undefined;
      if (!item || !parent) return;
      // Move the item (and what is below it) to just after the parent's subtree.
      const moving = subtreeIds(items, id);
      const rest = items.filter((i) => !moving.has(i.id));
      const block = items
        .filter((i) => moving.has(i.id))
        .map((i) => (i.id === id ? { ...i, parentId: parent.parentId } : i));
      const parentBlock = subtreeIds(rest, parent.id);
      let at = 0;
      rest.forEach((i, idx) => {
        if (parentBlock.has(i.id)) at = idx + 1;
      });
      commit([...rest.slice(0, at), ...block, ...rest.slice(at)]);
    },
    moveTo: (id, parentId, beforeId) => {
      const items = get().items;
      const moving = subtreeIds(items, id);
      if (!items.some((i) => i.id === id)) return;
      if (parentId && (moving.has(parentId) || !items.some((i) => i.id === parentId))) return;
      if (beforeId && moving.has(beforeId)) return;
      const newDepth = parentId ? depthOf(items, parentId) + 1 : 0;
      if (newDepth + heightOf(items, id) > MAX_CHECKLIST_DEPTH - 1) return;
      const rest = items.filter((i) => !moving.has(i.id));
      const block = items
        .filter((i) => moving.has(i.id))
        .map((i) => (i.id === id ? { ...i, parentId } : i));
      const before = beforeId ? rest.find((i) => i.id === beforeId) : undefined;
      let at: number;
      if (before && before.parentId === parentId) {
        at = rest.indexOf(before);
      } else if (parentId) {
        // After the parent's last descendant.
        const under = subtreeIds(rest, parentId);
        at = 0;
        rest.forEach((i, idx) => {
          if (under.has(i.id)) at = idx + 1;
        });
      } else {
        at = rest.length;
      }
      commit([...rest.slice(0, at), ...block, ...rest.slice(at)]);
    },
    moveBy: (id, step) => {
      const items = get().items;
      const item = items.find((i) => i.id === id);
      if (!item) return;
      const siblings = items.filter((i) => i.parentId === item.parentId);
      const k = siblings.indexOf(item);
      if (step < 0) {
        const prev = siblings[k - 1];
        if (prev) get().moveTo(id, item.parentId, prev.id);
      } else if (k < siblings.length - 1) {
        get().moveTo(id, item.parentId, siblings[k + 2]?.id ?? null);
      }
    },
    remove: (id) => {
      const gone = subtreeIds(get().items, id);
      commit(get().items.filter((i) => !gone.has(i.id)));
    },
    clearDone: () => {
      const items = get().items;
      const gone = new Set<string>();
      for (const i of items) {
        if (i.status !== 'open') for (const g of subtreeIds(items, i.id)) gone.add(g);
      }
      commit(items.filter((i) => !gone.has(i.id)));
    },
    reload: () => set({ items: readChecklist() }),
  };
});

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === CHECKLIST_STORAGE_KEY) useChecklistStore.getState().reload();
  });
}
