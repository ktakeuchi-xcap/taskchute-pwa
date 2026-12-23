import { useEffect, useRef, useState } from 'react';
import { Check, ChevronRight, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { NAV_HEIGHT_PX } from '@/components/navHeight';
import { useChecklistStore, type ChecklistItem } from './checklistStore';

/**
 * The quick checklist, sliding in from the right edge: instant to-dos too
 * small for a task (under the 15-minute floor). Full width on a phone, a
 * 300px side panel on a wide screen that leaves the page usable beside it.
 * Data stays in this browser (checklistStore.ts).
 */
export function ChecklistPanel() {
  const open = useChecklistStore((s) => s.open);
  const setOpen = useChecklistStore((s) => s.setOpen);
  const items = useChecklistStore((s) => s.items);
  const add = useChecklistStore((s) => s.add);
  const clearDone = useChecklistStore((s) => s.clearDone);
  const [draft, setDraft] = useState('');
  const [showDone, setShowDone] = useState(true);
  const inputRef = useRef<HTMLInputElement>(null);

  const openItems = items.filter((i) => !i.done);
  // Most recently checked first.
  const doneItems = items.filter((i) => i.done).sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0));

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const t = e.target as HTMLElement | null;
      // Esc inside a field only leaves the field (handled there).
      if (t && ['INPUT', 'TEXTAREA'].includes(t.tagName)) return;
      setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setOpen]);

  const submit = () => {
    add(draft);
    setDraft('');
  };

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
          {openItems.length > 0 ? (
            <span className="ml-1.5 font-normal tabular-nums text-[#7f7f7f]">
              {openItems.length}
            </span>
          ) : null}
        </h2>
        <button
          type="button"
          aria-label="閉じる"
          onClick={() => setOpen(false)}
          className="flex h-9 w-9 items-center justify-center rounded-md text-[#9b9b9b] hover:bg-[#2c2c2c] hover:text-[#d4d4d4]"
        >
          <X className="h-[14px] w-[14px]" />
        </button>
      </div>

      <form
        className="flex-shrink-0 px-3 pb-2"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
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
        {openItems.length === 0 && doneItems.length === 0 ? (
          <p className="px-3 py-6 text-center text-[11px] leading-5 text-[#6b6b6b]">
            15分未満の小さなことを
            <br />
            ここに書き出して、済んだらチェック
          </p>
        ) : null}
        <ul>
          {openItems.map((item) => (
            <Row key={item.id} item={item} />
          ))}
        </ul>

        {doneItems.length > 0 ? (
          <div className="mt-2">
            <div className="flex items-center justify-between pr-1.5">
              <button
                type="button"
                onClick={() => setShowDone((v) => !v)}
                aria-expanded={showDone}
                className="flex h-7 items-center gap-1 rounded px-1.5 text-[10.5px] text-[#7f7f7f] hover:text-[#d4d4d4]"
              >
                <ChevronRight
                  className={cn('h-3 w-3 transition-transform', showDone && 'rotate-90')}
                />
                完了 <span className="tabular-nums">{doneItems.length}</span>
              </button>
              <button
                type="button"
                onClick={clearDone}
                className="h-7 rounded px-1.5 text-[10.5px] text-[#7f7f7f] hover:text-[#d4d4d4]"
              >
                完了済みを削除
              </button>
            </div>
            {showDone ? (
              <ul>
                {doneItems.map((item) => (
                  <Row key={item.id} item={item} />
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </div>
    </aside>
  );
}

function Row({ item }: { item: ChecklistItem }) {
  const toggle = useChecklistStore((s) => s.toggle);
  const rename = useChecklistStore((s) => s.rename);
  const remove = useChecklistStore((s) => s.remove);
  const [editing, setEditing] = useState<string | null>(null);

  const finish = () => {
    if (editing !== null) rename(item.id, editing);
    setEditing(null);
  };

  return (
    <li className="group flex min-h-[30px] items-start gap-2 rounded-md px-1.5 py-[5px] hover:bg-[#262626]">
      <button
        type="button"
        role="checkbox"
        aria-checked={item.done}
        aria-label={item.title}
        onClick={() => toggle(item.id)}
        className={cn(
          'mt-[1px] flex h-[15px] w-[15px] flex-shrink-0 items-center justify-center rounded-[4px] border transition-colors',
          item.done
            ? 'border-[#5f8f6a] bg-[#5f8f6a] text-[#191919]'
            : 'border-[#5a5a5a] hover:border-[#8c8c8c]',
        )}
      >
        {item.done ? <Check className="h-[11px] w-[11px]" strokeWidth={3} /> : null}
      </button>
      {editing !== null ? (
        <input
          autoFocus
          value={editing}
          onChange={(e) => setEditing(e.target.value)}
          onBlur={finish}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault();
              finish();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              setEditing(null);
            }
          }}
          aria-label="項目名"
          className="min-w-0 flex-1 rounded border border-[#505050] bg-[#191919] px-1 text-[12px] leading-[17px] text-[#d4d4d4] focus:outline-none"
        />
      ) : (
        <button
          type="button"
          onClick={() => setEditing(item.title)}
          className={cn(
            'min-w-0 flex-1 whitespace-pre-wrap break-words text-left text-[12px] leading-[17px]',
            item.done ? 'text-[#6b6b6b] line-through' : 'text-[#d4d4d4]',
          )}
        >
          {item.title}
        </button>
      )}
      <button
        type="button"
        aria-label={`「${item.title}」を削除`}
        onClick={() => remove(item.id)}
        className="flex h-[17px] w-[17px] flex-shrink-0 items-center justify-center rounded text-[#7f7f7f] opacity-100 hover:bg-[#333333] hover:text-[#d4d4d4] fine:opacity-0 fine:group-hover:opacity-100 fine:focus-visible:opacity-100"
      >
        <X className="h-3 w-3" />
      </button>
    </li>
  );
}
