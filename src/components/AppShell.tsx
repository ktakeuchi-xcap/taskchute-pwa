import { useMemo, useState } from 'react';
import { ListChecks, Plus, RefreshCw } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useUIStore, type Tab } from '@/store/uiStore';
import { formatJst } from '@/lib/time/jst';
import { useAutoSync } from '@/features/sync/useAutoSync';
import { describeError } from '@/lib/google/errors';
import { HeaderSlotContext } from '@/components/headerSlotContext';
import { AddSheet } from '@/components/AddSheet';
import { UndoDeleteToast } from '@/features/tasks/components/UndoDeleteToast';
import { useIsWide } from '@/hooks/useIsWide';
import { NAV_HEIGHT_PX } from '@/components/navHeight';
import { ChecklistPanel } from '@/features/checklist/ChecklistPanel';
import { CHECKLIST_PANEL_PX, useChecklistStore } from '@/features/checklist/checklistStore';

const TABS: ReadonlyArray<{ id: Tab; label: string }> = [
  { id: 'today', label: '今日' },
  { id: 'upcoming', label: '予定' },
  { id: 'waiting', label: '確認待ち' },
  { id: 'dashboard', label: '実績' },
  { id: 'settings', label: '設定' },
];

interface AppShellProps {
  children: React.ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const currentTab = useUIStore((s) => s.currentTab);
  const setTab = useUIStore((s) => s.setTab);
  const setAddSheetOpen = useUIStore((s) => s.setAddSheetOpen);
  const sync = useAutoSync();
  const checklistOpen = useChecklistStore((s) => s.open);
  const toggleChecklist = useChecklistStore((s) => s.toggleOpen);
  const checklistLeft = useChecklistStore((s) => s.items.filter((i) => i.status === 'open').length);
  // State setters double as ref callbacks so the slots re-render the tab's
  // portals once the header elements exist.
  const [titleEl, setTitleEl] = useState<HTMLElement | null>(null);
  const [actionsEl, setActionsEl] = useState<HTMLElement | null>(null);
  const [asideEl, setAsideEl] = useState<HTMLElement | null>(null);
  const [toolbarEl, setToolbarEl] = useState<HTMLElement | null>(null);
  const slots = useMemo(
    () => ({ title: titleEl, actions: actionsEl, aside: asideEl, toolbar: toolbarEl }),
    [titleEl, actionsEl, asideEl, toolbarEl],
  );
  // 今日: the title sits in the top row's free space left of the buttons, and
  // the second row holds the view switch / running task / 終了見込み — one row
  // fewer above the calendar.
  const compactHeader = currentTab === 'today';

  // A background failure would otherwise be silent, so the banner is derived
  // from the shared mutation's error state rather than a local try/catch.
  const errorMessage = sync.isError ? `同期失敗: ${describeError(sync.error)}` : null;
  // Persists until a later sync no longer trips the safety net — this should
  // be rare and always warrants a look (see MAX_SAFE_VANISHED_DELETE in
  // syncCalendarToSheet.ts/syncMeetingsToSheet.ts).
  const safetyWarning =
    sync.data && sync.data.deletionsSkippedForSafety > 0
      ? `削除件数が異常に多かったため、同期の削除処理をスキップしました（${sync.data.deletionsSkippedForSafety}件）。開発者に確認してください`
      : null;
  const problem = safetyWarning ?? errorMessage;

  const runSync = () => {
    sync.mutate();
  };

  // submittedAt = when the last (button or background) sync started.
  const lastSyncedAt = sync.isSuccess && sync.submittedAt ? new Date(sync.submittedAt) : null;
  const syncLabel = lastSyncedAt
    ? `同期する（最終同期 ${formatJst(lastSyncedAt, 'HH:mm')}）`
    : '同期する';
  const wide = useIsWide();
  const pageTitle = TABS.find((t) => t.id === currentTab)?.label ?? '';

  return (
    <div
      className="min-h-dvh w-full bg-background transition-[padding] duration-200 ease-out"
      // On a wide screen the open checklist takes the right edge and the page
      // narrows beside it (fixed buttons follow via --panel-right).
      style={
        {
          '--panel-right': wide && checklistOpen ? `${CHECKLIST_PANEL_PX}px` : '0px',
          paddingRight: 'var(--panel-right)',
        } as React.CSSProperties
      }
    >
      <div className="mx-auto flex min-h-dvh w-full max-w-[480px] flex-col bg-background md:max-w-none">
        <header
          className="sticky top-0 z-20 bg-background"
          style={{ paddingTop: 'env(safe-area-inset-top)' }}
        >
          <div className="flex h-10 items-center justify-end pr-1.5">
            {compactHeader ? (
              <div className="flex min-w-0 flex-1 flex-col pl-[19px] md:flex-row md:items-baseline md:gap-2.5">
                <h1 className="flex-shrink-0 text-[17px] font-bold leading-[1.2] tabular-nums tracking-[-0.01em] text-[#d4d4d4] md:text-[20px] md:leading-normal">
                  <span ref={setTitleEl} />
                </h1>
                <p
                  ref={setAsideEl}
                  className="min-w-0 truncate text-[10px] leading-[1.3] tabular-nums text-[#7f7f7f] md:leading-normal"
                />
              </div>
            ) : null}
            <div ref={setActionsEl} className="flex flex-shrink-0 items-center" />
            <button
              type="button"
              onClick={toggleChecklist}
              aria-label={`チェックリスト（未完了${checklistLeft}件）`}
              aria-expanded={checklistOpen}
              title="チェックリスト（L）"
              className="flex h-11 w-10 flex-shrink-0 items-center justify-center"
            >
              <span
                className={cn(
                  'relative flex h-[27px] w-7 items-center justify-center rounded-md border border-[#303030] text-[#a3a3a3]',
                  checklistOpen ? 'bg-[#3a3a3a] text-[#d4d4d4]' : 'bg-[#262626]',
                )}
              >
                <ListChecks className="h-[14px] w-[14px]" />
                {checklistLeft > 0 ? (
                  <span className="absolute -right-1.5 -top-1.5 flex h-[14px] min-w-[14px] items-center justify-center rounded-full bg-[#4a4a4a] px-[3px] text-[8.5px] font-semibold tabular-nums leading-none text-[#ececec]">
                    {checklistLeft}
                  </span>
                ) : null}
              </span>
            </button>
            <button
              type="button"
              onClick={runSync}
              disabled={sync.isPending}
              aria-label={syncLabel}
              title={syncLabel}
              className="flex h-11 w-10 flex-shrink-0 items-center justify-center"
            >
              <span className="flex h-[27px] w-7 items-center justify-center rounded-md border border-[#303030] bg-[#262626] text-[#a3a3a3]">
                <RefreshCw className={cn('h-[13px] w-[13px]', sync.isPending && 'animate-spin')} />
              </span>
            </button>
          </div>
          {compactHeader ? (
            <div ref={setToolbarEl} className="flex items-center gap-2 pb-2 pl-3 pr-3" />
          ) : (
            <div className="flex items-baseline justify-between gap-2 pb-2 pl-[19px] pr-3">
              <h1 className="text-[20px] font-bold tabular-nums tracking-[-0.01em] text-[#d4d4d4]">
                {pageTitle}
              </h1>
            </div>
          )}
          {problem ? (
            <div
              role="alert"
              className="border-y border-destructive/40 bg-destructive/10 px-4 py-1.5 text-[11px] font-medium text-destructive"
            >
              {problem}
            </div>
          ) : null}
        </header>

        <main
          className="flex-1 overflow-y-auto"
          style={{ paddingBottom: `calc(env(safe-area-inset-bottom) + ${NAV_HEIGHT_PX}px)` }}
        >
          <HeaderSlotContext.Provider value={slots}>{children}</HeaderSlotContext.Provider>
        </main>

        <button
          type="button"
          aria-label="追加"
          onClick={() => setAddSheetOpen(true)}
          className="fixed z-30 flex h-12 w-12 items-center justify-center rounded-[10px] border border-[#303030] bg-[#262626] text-[#d4d4d4] shadow-[0_6px_18px_rgba(0,0,0,0.5)]"
          style={{
            bottom: `calc(env(safe-area-inset-bottom) + ${NAV_HEIGHT_PX + 16}px)`,
            right: wide
              ? 'calc(16px + var(--panel-right, 0px))'
              : 'max(12px, calc((100vw - 480px) / 2 + 12px))',
          }}
        >
          <Plus className="h-[18px] w-[18px]" />
        </button>

        <nav
          className="fixed bottom-0 left-1/2 z-20 w-full max-w-[480px] -translate-x-1/2 border-t border-[#222222] bg-background md:max-w-none"
          style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        >
          <div className="mx-auto flex max-w-[640px]" style={{ height: `${NAV_HEIGHT_PX}px` }}>
            {TABS.map(({ id, label }) => {
              const active = currentTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id)}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex flex-1 items-center justify-center text-[11px] transition-colors',
                    active ? 'font-semibold text-[#d4d4d4]' : 'text-[#7f7f7f] hover:text-[#d4d4d4]',
                  )}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </nav>

        <AddSheet />
        <ChecklistPanel />
        <UndoDeleteToast />
      </div>
    </div>
  );
}
