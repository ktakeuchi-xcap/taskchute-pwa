import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
}

/**
 * A panel that slides up from the bottom of the app column (thumb-reachable
 * on a phone). Closes on the backdrop, the × button or Escape; focus moves
 * into the sheet when it opens.
 */
export function BottomSheet({ open, onClose, title, children }: BottomSheetProps) {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    panelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-40">
      <div className="absolute inset-0 bg-black/60" aria-hidden onClick={onClose} />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        className="absolute bottom-0 left-1/2 flex max-h-[88dvh] w-full max-w-[480px] -translate-x-1/2 flex-col rounded-t-xl border border-b-0 border-border bg-card shadow-2xl shadow-black/60 outline-none"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <div className="mx-auto mt-2 h-1 w-9 flex-shrink-0 rounded-full bg-[#3a3a3a]" aria-hidden />
        <div className="flex flex-shrink-0 items-start justify-between gap-2 px-4 pt-2">
          <div className="min-w-0 flex-1 pt-2.5 text-[15px] font-semibold text-[#ececec]">
            {title}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="-mr-2 flex h-11 w-11 flex-shrink-0 items-center justify-center text-muted-foreground hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-2">{children}</div>
      </div>
    </div>
  );
}
