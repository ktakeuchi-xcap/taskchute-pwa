import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { PillColors, PillGroup } from './pillColors';

const MENU_WIDTH = 232;
const MARGIN = 8;

function Pill({ label, colors }: { label: string; colors?: PillColors }) {
  if (!colors) return <span className="px-1 text-[11.4px] text-[#9b9b9b]">{label}</span>;
  return (
    <span
      // 95% of the measured pill (22px tall, 12px text), which read slightly large here.
      className="inline-flex h-[21px] max-w-full items-center gap-[5.5px] rounded-full px-[7.5px] text-[11.4px] leading-none"
      style={{ background: colors.bg, color: colors.text }}
    >
      <span
        aria-hidden
        className="h-[6.5px] w-[6.5px] flex-shrink-0 rounded-full"
        style={{ background: colors.dot }}
      />
      <span className="truncate">{label}</span>
    </span>
  );
}

interface PillSelectProps {
  ariaLabel: string;
  value: string | null;
  groups: PillGroup[];
  onChange: (value: string) => void;
  /** Shown on the trigger when nothing (or an unknown value) is selected. */
  placeholder: string;
  className?: string;
}

/**
 * A select drawn as colored pills: the chosen option as a pill on the
 * trigger, and a menu of pills (optionally grouped under labels) with a
 * check on the chosen one. The menu floats above everything (portal), so a
 * scrolling panel can't clip it.
 */
export function PillSelect({
  ariaLabel,
  value,
  groups,
  onChange,
  placeholder,
  className,
}: PillSelectProps) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number; maxHeight: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const selected = groups.flatMap((g) => g.options).find((o) => o.value === value) ?? null;

  const close = (refocus: boolean) => {
    setOpen(false);
    setPos(null);
    if (refocus) triggerRef.current?.focus();
  };

  // Below the trigger, right edges aligned; above it when there's no room below.
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const t = triggerRef.current?.getBoundingClientRect();
      const menuH = menuRef.current?.scrollHeight ?? 0;
      if (!t) return;
      const left = Math.min(
        Math.max(MARGIN, t.right - MENU_WIDTH),
        window.innerWidth - MARGIN - MENU_WIDTH,
      );
      const below = window.innerHeight - t.bottom - MARGIN;
      const above = t.top - MARGIN;
      const fitsBelow = menuH + 4 <= below || below >= above;
      const maxHeight = Math.max(120, (fitsBelow ? below : above) - 4);
      const top = fitsBelow
        ? t.bottom + 4
        : Math.max(MARGIN, t.top - 4 - Math.min(menuH, maxHeight));
      setPos({ left, top, maxHeight });
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open]);

  // Focus the chosen option (else the first) once the menu is placed.
  useEffect(() => {
    if (!open || !pos) return;
    const items = menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]');
    const current = menuRef.current?.querySelector<HTMLButtonElement>('[aria-selected="true"]');
    (current ?? items?.[0])?.focus();
  }, [open, pos]);

  // Closes on a press outside, or when the page behind scrolls (the menu would drift).
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (menuRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      close(false);
    };
    const onScroll = (e: Event) => {
      if (menuRef.current?.contains(e.target as Node)) return;
      close(false);
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [open]);

  const onMenuKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    // Keys stay in the menu: no app shortcut (delete, L, Esc-to-close-panel) fires behind it.
    e.stopPropagation();
    if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault();
      close(true);
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    const items = [
      ...(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]') ?? []),
    ];
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    const next =
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? items.length - 1
          : e.key === 'ArrowDown'
            ? Math.min(items.length - 1, i + 1)
            : Math.max(0, i - 1);
    items[next]?.focus();
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => (open ? close(false) : setOpen(true))}
        className={cn(
          'flex h-[28px] max-w-full items-center rounded-md border border-transparent px-1 outline-none hover:bg-[#2a2a2a] focus-visible:border-[#505050]',
          open && 'bg-[#2a2a2a]',
          className,
        )}
      >
        {selected?.colors ? (
          <Pill label={selected.label} colors={selected.colors} />
        ) : (
          <span className="px-1 text-[12px] text-[#7f7f7f]">{placeholder}</span>
        )}
      </button>
      {open
        ? createPortal(
            <div
              ref={menuRef}
              data-floating-menu
              role="dialog"
              aria-modal="true"
              aria-label={ariaLabel}
              onKeyDown={onMenuKeyDown}
              className="fixed z-[200] overflow-y-auto rounded-xl border border-[#333] bg-[#252525] py-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.5)]"
              style={{
                width: MENU_WIDTH,
                left: pos?.left ?? -9999,
                top: pos?.top ?? -9999,
                maxHeight: pos?.maxHeight,
                visibility: pos ? 'visible' : 'hidden',
              }}
            >
              <div role="listbox" aria-label={ariaLabel}>
                {groups.map((g, gi) => (
                  <div key={g.label ?? gi} role="group" aria-label={g.label}>
                    {gi > 0 ? <div className="mx-3 my-1.5 h-px bg-[#313131]" /> : null}
                    {g.label ? (
                      <div className="px-3 pb-1 pt-1 text-[12px] text-[#868686]">{g.label}</div>
                    ) : null}
                    {g.options.map((o) => {
                      const isSel = o.value === value;
                      return (
                        <button
                          key={o.value}
                          type="button"
                          role="option"
                          aria-selected={isSel}
                          onClick={() => {
                            close(true);
                            if (!isSel) onChange(o.value);
                          }}
                          className={cn(
                            'mx-1.5 flex h-9 w-[calc(100%-12px)] items-center justify-between gap-2 rounded-lg px-1.5 outline-none hover:bg-[#2c2c2c] focus-visible:bg-[#2c2c2c]',
                            isSel && 'bg-[#303030] hover:bg-[#333] focus-visible:bg-[#333]',
                          )}
                        >
                          <Pill label={o.label} colors={o.colors} />
                          {isSel ? (
                            <Check className="h-4 w-4 flex-shrink-0 text-[#e6e6e6]" />
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
