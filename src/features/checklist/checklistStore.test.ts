import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CHECKLIST_STORAGE_KEY, readChecklist, useChecklistStore } from './checklistStore';

const s = () => useChecklistStore.getState();

// An in-memory Storage, so the test doesn't depend on the runtime's localStorage.
const mem = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, String(v)),
  removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(),
});

describe('checklistStore', () => {
  beforeEach(() => {
    localStorage.clear();
    s().reload();
  });

  it('adds trimmed items in order and ignores blanks', () => {
    s().add(' 返信する ');
    s().add('   ');
    s().add('押印');
    expect(s().items.map((i) => i.title)).toEqual(['返信する', '押印']);
  });

  it('checks, unchecks, renames and removes, persisting each change', () => {
    s().add('A');
    const id = s().items[0]!.id;
    s().toggle(id);
    expect(s().items[0]).toMatchObject({ done: true });
    expect(s().items[0]!.doneAt).not.toBeNull();
    s().toggle(id);
    expect(s().items[0]).toMatchObject({ done: false, doneAt: null });
    s().rename(id, 'B');
    expect(readChecklist()[0]!.title).toBe('B');
    s().rename(id, '  ');
    expect(readChecklist()[0]!.title).toBe('B');
    s().remove(id);
    expect(readChecklist()).toEqual([]);
  });

  it('clears only the done items', () => {
    s().add('A');
    s().add('B');
    s().toggle(s().items[0]!.id);
    s().clearDone();
    expect(s().items.map((i) => i.title)).toEqual(['B']);
  });

  it('survives broken storage', () => {
    localStorage.setItem(CHECKLIST_STORAGE_KEY, '{oops');
    expect(readChecklist()).toEqual([]);
    localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify([{ id: 1 }, null]));
    expect(readChecklist()).toEqual([]);
  });
});
