import { usePendingDeleteStore } from '@/store/pendingDeleteStore';
import { NAV_HEIGHT_PX } from '@/components/navHeight';

/** "「…」を削除しました ／ 元に戻す" — shown while the latest delete can still be undone. */
export function UndoDeleteToast() {
  const latest = usePendingDeleteStore((s) => s.latest);
  const undo = usePendingDeleteStore((s) => s.undo);
  if (!latest) return null;
  return (
    <div
      role="status"
      className="fixed left-1/2 z-50 flex w-[calc(100%-24px)] max-w-[456px] -translate-x-1/2 items-center justify-between gap-2 rounded-lg border border-border bg-[#2f2f2f] py-1 pl-3.5 pr-1 shadow-xl shadow-black/50"
      style={{ bottom: `calc(env(safe-area-inset-bottom) + ${NAV_HEIGHT_PX + 12}px)` }}
    >
      <span className="min-w-0 truncate text-[12px] text-[#ececec]">
        {latest.batchIds ? `${latest.batchIds.length}件` : `「${latest.taskName}」`}を削除しました
      </span>
      <button
        type="button"
        onClick={() => undo(latest.taskId)}
        className="h-11 flex-shrink-0 px-3 text-[12px] font-semibold text-[#ececec] underline-offset-2 hover:underline"
      >
        元に戻す
      </button>
    </div>
  );
}
