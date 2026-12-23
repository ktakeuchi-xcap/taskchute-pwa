import { useEffect, useRef, useState } from 'react';
import { Check, Eye, EyeOff, Plus, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { NAV_HEIGHT_PX } from '@/components/navHeight';
import {
  flattenTree,
  MAX_CHECKLIST_DEPTH,
  useChecklistStore,
  type ChecklistItem,
} from './checklistStore';

/** Hold this long on a row's box or title to cancel it (× instead of ✓). */
const LONG_PRESS_MS = 500;
/** Indent per level. */
const INDENT_PX = 18;

const isTyping = (el: EventTarget | null) =>
  el instanceof HTMLElement &&
  (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));

/**
 * The quick checklist, sliding in from the right edge: instant to-dos too
 * small for a task (under the 15-minute floor). Full width on a phone, a
 * 300px side panel on a wide screen that leaves the page usable beside it.
 * L toggles it. Items nest (＋ on a row, or Tab / Shift+Tab while editing);
 * click the box to check, hold it (or the title) to cancel. Data stays in
 * this browser (checklistStore.ts).
 */
export function ChecklistPanel() {
  const open = useChecklistStore((s) => s.open);
  const setOpen = useChecklistStore((s) => s.setOpen);
  const toggleOpen = useChecklistStore((s) => s.toggleOpen);
  const items = useChecklistStore((s) => s.items);
  const add = useChecklistStore((s) => s.add);
  const clearDone = useChecklistStore((s) => s.clearDone);
  const [draft, setDraft] = useState('');
  const [hideClosed, setHideClosed] = useState(false);
  /** The row a child is being typed under. */
  const [addingUnder, setAddingUnder] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const openCount = items.filter((i) => i.status === 'open').length;
  const closedCount = items.length - openCount;

  // Hiding closed items hides what is below them too.
  const rows = flattenTree(items);
  const visible = hideClosed
    ? (() => {
        const hiddenUnder = new Set<string>();
        return rows.filter(({ item }) => {
          if (item.parentId && hiddenUnder.has(item.parentId)) {
            hiddenUnder.add(item.id);
            return false;
          }
          if (item.status !== 'open') {
            hiddenUnder.add(item.id);
            return false;
          }
          return true;
        });
      })()
    : rows;

  // L opens / closes the panel from anywhere (not while typing or in a dialog).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return;
      if (e.key !== 'l' && e.key !== 'L') return;
      if (document.querySelector('[role="dialog"]')) return;
      e.preventDefault();
      toggleOpen();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggleOpen]);

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      // Esc inside a field only leaves the field (handled there).
      if (isTyping(e.target)) return;
      setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setOpen]);

  return (
    <aside
      aria-label="チェックリスト"
      aria-hidden={!open}
      inert={!open}
      className={cn(
        'fixed right-0 top-0 z-40 flex w-full flex-col border-l border-[#2a2a2a] bg-[#202020] shadow-[-12px_0_32px_rgba(0,0,0,0.45)] transition-transform duration-200 ease-out md:w-[300px]',
        open ? 'translate-x-0' : 'pointer-events-none translate-x-full',
      )}
      style={{
        bottom: `calc(env(safe-area-inset-bottom) + ${NAV_HEIGHT_PX}px)`,
        paddingTop: 'env(safe-area-inset-top)',
      }}
    >
      <div className="flex h-10 flex-shrink-0 items-center justify-between pl-4 pr-1.5">
        <h2 className="text-[12px] font-semibold text-[#d4d4d4]">
          チェックリスト
          {openCount > 0 ? (
            <span className="ml-1.5 font-normal tabular-nums text-[#7f7f7f]">{openCount}</span>
          ) : null}
        </h2>
        <div className="flex items-center">
          <button
            type="button"
            onClick={() => setHideClosed((v) => !v)}
            aria-pressed={hideClosed}
            aria-label={hideClosed ? '完了・キャンセルを表示' : '完了・キャンセルを隠す'}
            title={hideClosed ? '完了・キャンセルを表示' : '完了・キャンセルを隠す'}
            className="flex h-9 w-9 items-center justify-center rounded-md text-[#9b9b9b] hover:bg-[#2c2c2c] hover:text-[#d4d4d4]"
          >
            {hideClosed ? (
              <EyeOff className="h-[14px] w-[14px]" />
            ) : (
              <Eye className="h-[14px] w-[14px]" />
            )}
          </button>
          <button
            type="button"
            aria-label="閉じる"
            title="閉じる（L）"
            onClick={() => setOpen(false)}
            className="flex h-9 w-9 items-center justify-center rounded-md text-[#9b9b9b] hover:bg-[#2c2c2c] hover:text-[#d4d4d4]"
          >
            <X className="h-[14px] w-[14px]" />
          </button>
        </div>
      </div>

      <form
        className="flex-shrink-0 px-3 pb-2"
        onSubmit={(e) => {
          e.preventDefault();
          add(draft);
          setDraft('');
        }}
      >
        <input
          ref={inputRef}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            // Enter that confirms an IME conversion must not add the item.
            if (e.key === 'Enter' && e.nativeEvent.isComposing) e.preventDefault();
            if (e.key === 'Escape') {
              e.preventDefault();
              if (draft) setDraft('');
              else setOpen(false);
            }
          }}
          enterKeyHint="done"
          placeholder="さっと済ませることを追加（Enter）"
          aria-label="チェックリストに追加"
          className="h-8 w-full rounded-md border border-[#333333] bg-[#191919] px-2.5 text-[12px] text-[#d4d4d4] placeholder:text-[#6b6b6b] focus:border-[#505050] focus:outline-none"
        />
      </form>

      <div className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-4">
        {items.length === 0 ? (
          <p className="px-3 py-6 text-center text-[11px] leading-5 text-[#6b6b6b]">
            15分未満の小さなことを
            <br />
            ここに書き出して、済んだらチェック
            <br />
            長押しでキャンセル
          </p>
        ) : null}
        <ul>
          {visible.map(({ item, depth }) => (
            <li key={item.id}>
              <Row
                item={item}
                depth={depth}
                onAddChild={
                  depth < MAX_CHECKLIST_DEPTH - 1 ? () => setAddingUnder(item.id) : undefined
                }
              />
              {addingUnder === item.id ? (
                <ChildInput
                  depth={depth + 1}
                  onAdd={(title) => add(title, item.id)}
                  onClose={() => setAddingUnder(null)}
                />
              ) : null}
            </li>
          ))}
        </ul>

        {closedCount > 0 ? (
          <div className="mt-2 flex justify-end pr-1.5">
            <button
              type="button"
              onClick={clearDone}
              className="h-7 rounded px-1.5 text-[10.5px] text-[#7f7f7f] hover:text-[#d4d4d4]"
            >
              完了・キャンセル済みを削除（{closedCount}）
            </button>
          </div>
        ) : null}
      </div>
    </aside>
  );
}

/** Press-and-hold detection; `consume()` tells the following click to do nothing. */
function useLongPress(onLongPress: () => void) {
  const timer = useRef<number | null>(null);
  const fired = useRef(false);
  const stop = () => {
    if (timer.current != null) window.clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => stop, []);
  return {
    handlers: {
      onPointerDown: (e: React.PointerEvent) => {
        if (e.button !== 0) return;
        fired.current = false;
        stop();
        timer.current = window.setTimeout(() => {
          fired.current = true;
          timer.current = null;
          navigator.vibrate?.(10);
          onLongPress();
        }, LONG_PRESS_MS);
      },
      onPointerUp: stop,
      onPointerLeave: stop,
      onPointerCancel: stop,
      // Phones open a context menu / text selection on a long press.
      onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    },
    consume: () => {
      const was = fired.current;
      fired.current = false;
      return was;
    },
  };
}

function Row({
  item,
  depth,
  onAddChild,
}: {
  item: ChecklistItem;
  depth: number;
  onAddChild?: () => void;
}) {
  const toggle = useChecklistStore((s) => s.toggle);
  const cancel = useChecklistStore((s) => s.cancel);
  const rename = useChecklistStore((s) => s.rename);
  const remove = useChecklistStore((s) => s.remove);
  const indent = useChecklistStore((s) => s.indent);
  const outdent = useChecklistStore((s) => s.outdent);
  const [editing, setEditing] = useState<string | null>(null);
  const press = useLongPress(() => cancel(item.id));
  const done = item.status === 'done';
  const cancelled = item.status === 'cancelled';

  const finish = () => {
    if (editing !== null) rename(item.id, editing);
    setEditing(null);
  };

  return (
    <div
      className="group flex min-h-[30px] select-none items-start gap-2 rounded-md py-[5px] pr-1.5 hover:bg-[#262626] [-webkit-touch-callout:none]"
      style={{ paddingLeft: `${6 + depth * INDENT_PX}px` }}
    >
      <button
        type="button"
        role="checkbox"
        aria-checked={done ? true : cancelled ? 'mixed' : false}
        aria-label={`${item.title}${cancelled ? '（キャンセル）' : ''}`}
        title="クリックで完了・長押しでキャンセル"
        {...press.handlers}
        onClick={() => {
          if (press.consume()) return;
          toggle(item.id);
        }}
        className={cn(
          'mt-[1px] flex h-[15px] w-[15px] flex-shrink-0 items-center justify-center rounded-[4px] border transition-colors',
          done && 'border-[#5f8f6a] bg-[#5f8f6a] text-[#191919]',
          cancelled && 'border-[#6b6b6b] bg-[#3a3a3a] text-[#b0b0b0]',
          !done && !cancelled && 'border-[#5a5a5a] hover:border-[#8c8c8c]',
        )}
      >
        {done ? <Check className="h-[11px] w-[11px]" strokeWidth={3} /> : null}
        {cancelled ? <X className="h-[11px] w-[11px]" strokeWidth={3} /> : null}
      </button>
      {editing !== null ? (
        <input
          autoFocus
          value={editing}
          onChange={(e) => setEditing(e.target.value)}
          onBlur={finish}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'Enter') {
              e.preventDefault();
              finish();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              setEditing(null);
            } else if (e.key === 'Tab') {
              // Tab / Shift+Tab: one level in / out (the typed name is kept).
              e.preventDefault();
              if (editing.trim()) rename(item.id, editing);
              if (e.shiftKey) outdent(item.id);
              else indent(item.id);
            }
          }}
          aria-label="項目名（Tabで下の階層へ、Shift+Tabで上の階層へ）"
          className="min-w-0 flex-1 select-text rounded border border-[#505050] bg-[#191919] px-1 text-[12px] leading-[17px] text-[#d4d4d4] focus:outline-none"
        />
      ) : (
        <button
          type="button"
          {...press.handlers}
          onClick={() => {
            if (press.consume()) return;
            setEditing(item.title);
          }}
          className={cn(
            'min-w-0 flex-1 whitespace-pre-wrap break-words text-left text-[12px] leading-[17px]',
            done || cancelled ? 'text-[#6b6b6b] line-through' : 'text-[#d4d4d4]',
          )}
        >
          {item.title}
        </button>
      )}
      {onAddChild ? (
        <button
          type="button"
          aria-label={`「${item.title}」の下に追加`}
          title="下の階層に追加"
          onClick={onAddChild}
          className="flex h-[17px] w-[17px] flex-shrink-0 items-center justify-center rounded text-[#7f7f7f] hover:bg-[#333333] hover:text-[#d4d4d4] fine:opacity-0 fine:focus-visible:opacity-100 fine:group-hover:opacity-100"
        >
          <Plus className="h-3 w-3" />
        </button>
      ) : null}
      <button
        type="button"
        aria-label={`「${item.title}」を削除`}
        title="削除（下の階層ごと）"
        onClick={() => remove(item.id)}
        className="flex h-[17px] w-[17px] flex-shrink-0 items-center justify-center rounded text-[#7f7f7f] hover:bg-[#333333] hover:text-[#d4d4d4] fine:opacity-0 fine:focus-visible:opacity-100 fine:group-hover:opacity-100"
      >
        <X className="h-3 w-3" />
      </button>
    </div>
  );
}

/** Typing children under a row: Enter adds one and stays for the next; Esc / empty blur closes. */
function ChildInput({
  depth,
  onAdd,
  onClose,
}: {
  depth: number;
  onAdd: (title: string) => void;
  onClose: () => void;
}) {
  const [value, setValue] = useState('');
  return (
    <div className="py-[3px] pr-1.5" style={{ paddingLeft: `${6 + depth * INDENT_PX + 23}px` }}>
      <input
        autoFocus
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onBlur={() => {
          if (value.trim()) onAdd(value);
          onClose();
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === 'Enter') {
            e.preventDefault();
            if (value.trim()) {
              onAdd(value);
              setValue('');
            } else {
              onClose();
            }
          } else if (e.key === 'Escape') {
            e.preventDefault();
            onClose();
          }
        }}
        enterKeyHint="done"
        placeholder="下の階層に追加（Enter）"
        aria-label="下の階層に追加"
        className="h-7 w-full rounded border border-[#333333] bg-[#191919] px-2 text-[12px] text-[#d4d4d4] placeholder:text-[#6b6b6b] focus:border-[#505050] focus:outline-none"
      />
    </div>
  );
}
