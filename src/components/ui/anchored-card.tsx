import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

interface AnchoredCardProps {
  /** On-screen rect of the thing the card belongs to (e.g. the selected block). */
  anchor: DOMRect;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
}

const CARD_WIDTH = 300;
const MARGIN = 8;

/**
 * A detail card that opens beside what was clicked (to its right, or left
 * when there's no room), as a desktop calendar shows an event's details.
 * No backdrop; closes on Escape or a press outside — except inside the time
 * grid, which decides itself what a click there means (deselect / create).
 */
export function AnchoredCard({ anchor, onClose, title, children }: AnchoredCardProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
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

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const fitsRight = anchor.right + MARGIN + CARD_WIDTH <= vw - MARGIN;
  const left = Math.max(
    MARGIN,
    fitsRight ? anchor.right + MARGIN : anchor.left - MARGIN - CARD_WIDTH,
  );
  const top = Math.min(Math.max(MARGIN, anchor.top), Math.max(MARGIN, vh - 420));

  return (
    <div
      ref={ref}
      role="dialog"
      aria-modal="false"
      className="fixed z-40 flex flex-col rounded-lg border border-[#303030] bg-[#252525] shadow-[0_12px_32px_rgba(0,0,0,0.6)]"
      style={{ left, top, width: CARD_WIDTH, maxHeight: vh - top - MARGIN }}
    >
      <div className="flex flex-shrink-0 items-start justify-between gap-2 pl-3.5 pr-1 pt-1">
        <div className="min-w-0 flex-1 pt-2.5 text-[14px] font-semibold text-[#ececec]">
          {title}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="閉じる"
          className="flex h-9 w-9 flex-shrink-0 items-center justify-center text-muted-foreground hover:text-foreground"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2 pt-1">{children}</div>
    </div>
  );
}
