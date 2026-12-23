import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CHECKLIST_STORAGE_KEY,
  flattenTree,
  readChecklist,
  useChecklistStore,
} from './checklistStore';

const s = () => useChecklistStore.getState();

// An in-memory Storage, so the test doesn't depend on the runtime's localStorage.
const mem = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, String(v)),
  removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(),
});

const tree = () =>
  flattenTree(s().items).map(({ item, depth }) => `${'-'.repeat(depth)}${item.title}`);
const idOf = (title: string) => s().items.find((i) => i.title === title)!.id;
const statusOf = (title: string) => s().items.find((i) => i.title === title)!.status;

describe('checklistStore', () => {
  beforeEach(() => {
    localStorage.clear();
    s().reload();
  });

  it('adds trimmed items in order and ignores blanks', () => {
    s().add(' 返信する ');
    s().add('   ');
    s().add('押印');
    expect(tree()).toEqual(['返信する', '押印']);
  });

  it('checks, reopens, renames and removes, persisting each change', () => {
    s().add('A');
    const id = idOf('A');
    s().toggle(id);
    expect(statusOf('A')).toBe('done');
    expect(s().items[0]!.closedAt).not.toBeNull();
    s().toggle(id);
    expect(s().items[0]).toMatchObject({ status: 'open', closedAt: null });
    s().rename(id, 'B');
    expect(readChecklist()[0]!.title).toBe('B');
    s().rename(id, '  ');
    expect(readChecklist()[0]!.title).toBe('B');
    s().remove(id);
    expect(readChecklist()).toEqual([]);
  });

  it('cancels with a long press and reopens a cancelled item', () => {
    s().add('A');
    s().cancel(idOf('A'));
    expect(statusOf('A')).toBe('cancelled');
    s().cancel(idOf('A'));
    expect(statusOf('A')).toBe('open');
    s().cancel(idOf('A'));
    s().toggle(idOf('A')); // a click on a cancelled one reopens it too
    expect(statusOf('A')).toBe('open');
  });

  it('nests children under their parent, keeping tree order', () => {
    s().add('親');
    s().add('次');
    s().add('子1', idOf('親'));
    s().add('子2', idOf('親'));
    s().add('孫', idOf('子1'));
    expect(tree()).toEqual(['親', '-子1', '--孫', '-子2', '次']);
    // Depth limit: a child of the grandchild goes beside it instead.
    s().add('ひ孫', idOf('孫'));
    expect(tree()).toEqual(['親', '-子1', '--孫', '--ひ孫', '-子2', '次']);
  });

  it('closing a parent closes its open children; removing it removes them', () => {
    s().add('親');
    s().add('子', idOf('親'));
    s().add('済', idOf('親'));
    s().toggle(idOf('済'));
    s().cancel(idOf('親'));
    expect([statusOf('親'), statusOf('子'), statusOf('済')]).toEqual([
      'cancelled',
      'cancelled',
      'done',
    ]);
    s().remove(idOf('親'));
    expect(s().items).toEqual([]);
  });

  it('indents under the previous sibling and outdents after the parent', () => {
    s().add('A');
    s().add('B');
    s().add('C');
    s().indent(idOf('B'));
    s().indent(idOf('C'));
    expect(tree()).toEqual(['A', '-B', '-C']);
    s().indent(idOf('A')); // no previous sibling
    expect(tree()).toEqual(['A', '-B', '-C']);
    s().outdent(idOf('B'));
    expect(tree()).toEqual(['A', '-C', 'B']);
  });

  it('moves an item with its children to another place and level', () => {
    s().add('A');
    s().add('A-1', idOf('A'));
    s().add('B');
    s().add('C');
    // C under A, before A-1
    s().moveTo(idOf('C'), idOf('A'), idOf('A-1'));
    expect(tree()).toEqual(['A', '-C', '-A-1', 'B']);
    // A (with its children) to the end of the top level
    s().moveTo(idOf('A'), null, null);
    expect(tree()).toEqual(['B', 'A', '-C', '-A-1']);
    // never into itself
    s().moveTo(idOf('A'), idOf('C'), null);
    expect(tree()).toEqual(['B', 'A', '-C', '-A-1']);
    // A-1 up to the top level, before B
    s().moveTo(idOf('A-1'), null, idOf('B'));
    expect(tree()).toEqual(['A-1', 'B', 'A', '-C']);
  });

  it('refuses a move past the depth limit', () => {
    s().add('A');
    s().add('A-1', idOf('A'));
    s().add('A-1-1', idOf('A-1'));
    s().add('B');
    s().add('B-1', idOf('B'));
    s().moveTo(idOf('B'), idOf('A-1'), null); // B-1 would land 4 levels deep
    expect(tree()).toEqual(['A', '-A-1', '--A-1-1', 'B', '-B-1']);
    s().moveTo(idOf('B-1'), idOf('A-1'), null);
    expect(tree()).toEqual(['A', '-A-1', '--A-1-1', '--B-1', 'B']);
  });

  it('steps up and down among siblings', () => {
    s().add('A');
    s().add('B');
    s().add('C');
    s().moveBy(idOf('C'), -1);
    expect(tree()).toEqual(['A', 'C', 'B']);
    s().moveBy(idOf('A'), 1);
    expect(tree()).toEqual(['C', 'A', 'B']);
    s().moveBy(idOf('B'), 1);
    expect(tree()).toEqual(['C', 'A', 'B']);
    s().moveBy(idOf('C'), -1);
    expect(tree()).toEqual(['C', 'A', 'B']);
  });

  it('clears done / cancelled items with what is below them', () => {
    s().add('A');
    s().add('B');
    s().add('B-1', idOf('B'));
    s().add('C');
    s().toggle(idOf('A'));
    s().cancel(idOf('B'));
    s().clearDone();
    expect(tree()).toEqual(['C']);
  });

  it('reads the first version (done / doneAt) and survives broken storage', () => {
    localStorage.setItem(
      CHECKLIST_STORAGE_KEY,
      JSON.stringify([
        { id: 'x', title: 'old', done: true, createdAt: 1, doneAt: 2 },
        {
          id: 'y',
          title: 'orphan',
          status: 'open',
          parentId: 'gone',
          createdAt: 1,
          closedAt: null,
        },
      ]),
    );
    expect(readChecklist()).toEqual([
      { id: 'x', title: 'old', status: 'done', parentId: null, createdAt: 1, closedAt: 2 },
      { id: 'y', title: 'orphan', status: 'open', parentId: null, createdAt: 1, closedAt: null },
    ]);
    localStorage.setItem(CHECKLIST_STORAGE_KEY, '{oops');
    expect(readChecklist()).toEqual([]);
    localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify([{ id: 1 }, null]));
    expect(readChecklist()).toEqual([]);
  });
});
