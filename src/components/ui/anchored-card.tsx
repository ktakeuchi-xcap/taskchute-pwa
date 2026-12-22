import { useLayoutEffect, useRef, type ReactNode } from 'react';

interface AnchoredCardProps {
  /** On-screen rect of the thing the panel belongs to (e.g. the selected block). */
  anchor: DOMRect;
  onClose: () => void;
  /** Accessible name of the panel. */
  label: string;
  children: ReactNode;
}

const PANEL_WIDTH = 300;
const MARGIN = 8;

/**
 * A floating panel that opens beside what was clicked, as a desktop
 * calendar shows an event's details: to its right, else to its left, else
 * (a full-width block in a narrow window) against the window's right edge.
 * No backdrop — the calendar stays visible. Closes on Escape or a press
 * outside, except inside the time grid, which decides itself what a click
 * there means (select another / deselect / create).
 */
export function AnchoredCard({ anchor, onClose, label, children }: AnchoredCardProps) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(PANEL_WIDTH, vw - MARGIN * 2);
    let left: number;
    if (anchor.right + MARGIN + width <= vw - MARGIN) left = anchor.right + MARGIN;
    else if (anchor.left - MARGIN - width >= MARGIN) left = anchor.left - MARGIN - width;
    else left = vw - MARGIN - width;
    el.style.width = `${width}px`;
    el.style.left = `${left}px`;
    el.style.maxHeight = `${vh - MARGIN * 2}px`;
    // Vertically: start a little above the block, kept inside the window.
    const height = el.offsetHeight;
    const top = Math.min(Math.max(MARGIN, anchor.top - 48), vh - MARGIN - height);
    el.style.top = `${Math.max(MARGIN, top)}px`;
  }, [anchor]);

  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement;
      if (ref.current?.contains(target)) return;
      if (target.closest('[data-timeline]')) return;
      onClose();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onDown);
    };
  }, [onClose]);

  return (
    <div
      ref={ref}
      role="dialog"
      aria-modal="false"
      aria-label={label}
      className="fixed z-40 flex flex-col overflow-hidden rounded-lg border border-[#303030] bg-[#252525] shadow-[0_12px_32px_rgba(0,0,0,0.6)]"
    >
      {children}
    </div>
  );
}
