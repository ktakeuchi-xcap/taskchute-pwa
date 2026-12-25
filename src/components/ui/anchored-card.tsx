import { useLayoutEffect, useRef, type ReactNode } from 'react';

interface AnchoredCardProps {
  /**
   * On-screen rect of the thing the panel belongs to (e.g. the selected
   * block), or a function that measures it after render (e.g. a draft slot's
   * placeholder that is drawn in the same render as the panel).
   */
  anchor: DOMRect | (() => DOMRect | null);
  /** Re-places the panel when this changes (e.g. the draft slot moved). */
  layoutKey?: unknown;
  onClose: () => void;
  /** Accessible name of the panel. */
  label: string;
  children: ReactNode;
}

/**
 * Sized so the panel matches the desktop calendar's own at 90% browser zoom
 * when this app is at 100% (its 300px panel × 0.9).
 */
const PANEL_WIDTH = 270;
const MARGIN = 8;

/**
 * A floating panel that opens beside what was clicked, as a desktop
 * calendar shows an event's details: to its right, else to its left, else
 * (a full-width block in a narrow window) against the right edge of the
 * page — left of the quick checklist when that is docked open.
 * No backdrop — the calendar stays visible. Closes on Escape or a press
 * outside, except inside the time grid, which decides itself what a click
 * there means (select another / deselect / create).
 */
export function AnchoredCard({
  anchor: anchorProp,
  layoutKey,
  onClose,
  label,
  children,
}: AnchoredCardProps) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const place = () => {
      const el = ref.current;
      if (!el) return;
      const anchor = typeof anchorProp === 'function' ? anchorProp() : anchorProp;
      if (!anchor) {
        el.style.visibility = 'hidden';
        return;
      }
      el.style.visibility = '';
      // The page ends where a side panel docked on the right (the quick
      // checklist, via --panel-right) begins: the card stays left of it.
      const panelRight = parseFloat(getComputedStyle(el).getPropertyValue('--panel-right')) || 0;
      const vw = window.innerWidth - panelRight;
      const vh = window.innerHeight;
      const width = Math.min(PANEL_WIDTH, vw - MARGIN * 2);
      let left: number;
      if (anchor.right + MARGIN + width <= vw - MARGIN) left = anchor.right + MARGIN;
      else if (anchor.left - MARGIN - width >= MARGIN) left = anchor.left - MARGIN - width;
      else left = Math.max(MARGIN, vw - MARGIN - width);
      el.style.width = `${width}px`;
      el.style.left = `${left}px`;
      el.style.maxHeight = `${vh - MARGIN * 2}px`;
      // Vertically: start a little above the block, kept inside the window.
      const height = el.offsetHeight;
      const top = Math.min(Math.max(MARGIN, anchor.top - 48), vh - MARGIN - height);
      el.style.top = `${Math.max(MARGIN, top)}px`;
    };
    place();
    // The checklist opened / closed while this is shown: the page has just
    // narrowed / widened (AppShell's padding transition), so place it again.
    const onTransitionEnd = (e: TransitionEvent) => {
      if (e.propertyName.startsWith('padding')) place();
    };
    window.addEventListener('transitionend', onTransitionEnd);
    // Its content grew or shrank after opening (details read in later, a list
    // expanded), or the window was resized: place it again so it stays whole
    // on screen, top and bottom.
    window.addEventListener('resize', place);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place);
    const el = ref.current;
    if (observer && el) {
      observer.observe(el);
      for (const child of Array.from(el.children)) observer.observe(child);
    }
    return () => {
      window.removeEventListener('transitionend', onTransitionEnd);
      window.removeEventListener('resize', place);
      observer?.disconnect();
    };
  }, [anchorProp, layoutKey]);

  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement;
      if (ref.current?.contains(target)) return;
      if (target.closest('[data-timeline]')) return;
      // A menu the card opened floats outside it (portal); pressing in it is not "outside".
      if (target.closest('[data-floating-menu]')) return;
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
