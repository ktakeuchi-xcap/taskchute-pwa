import { useState } from 'react';
import { cn } from '@/lib/utils';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { AnchoredCard } from '@/components/ui/anchored-card';
import { usePrefersPointer } from '@/hooks/usePrefersPointer';
import { NewTaskPanel } from '@/features/tasks/components/NewTaskPanel';
import { useUIStore } from '@/store/uiStore';
import { AddTaskForm } from '@/features/tasks/components/AddTaskForm';
import { AddWaitingForm } from '@/features/waiting/components/AddWaitingForm';
import { GenerateRoutinesSection } from '@/features/routines/components/GenerateRoutinesSection';

type AddKind = 'task' | 'waiting' | 'routine';

const KINDS: { id: AddKind; label: string; note: string }[] = [
  { id: 'task', label: 'タスク', note: 'Google カレンダーにも予定が作成されます' },
  { id: 'waiting', label: '確認待ち', note: 'Google ToDo にも登録されます' },
  {
    id: 'routine',
    label: 'ルーチン生成',
    note: '「RoutineTasks」シートの設定に基づき、指定した週のタスクをまとめて追加します',
  },
];

/** The ＋ button's sheet: what used to be the 追加 tab, one form at a time. */
export function AddSheet() {
  const open = useUIStore((s) => s.addSheetOpen);
  const setOpen = useUIStore((s) => s.setAddSheetOpen);
  const prefill = useUIStore((s) => s.addPrefill);
  const setPrefill = useUIStore((s) => s.setAddPrefill);
  const prefillSeq = useUIStore((s) => s.addPrefillSeq);
  const finePointer = usePrefersPointer();
  const [kind, setKind] = useState<AddKind>('task');
  const close = () => setOpen(false);

  // A slot picked on the grid with a mouse: a side panel beside its
  // placeholder, as a desktop calendar opens a new event. Touch keeps the sheet.
  if (open && prefill && finePointer) {
    return (
      <AnchoredCard
        anchor={() => document.querySelector('[data-draft-ghost]')?.getBoundingClientRect() ?? null}
        layoutKey={`${prefill.startTime.getTime()}-${prefill.estimateMinutes}`}
        onClose={close}
        label="新規タスク"
      >
        <NewTaskPanel key={prefillSeq} slot={prefill} onChangeSlot={setPrefill} onClose={close} />
      </AnchoredCard>
    );
  }
  // A slot picked on the time grid is always a task.
  const shownKind: AddKind = prefill ? 'task' : kind;
  const current = KINDS.find((k) => k.id === shownKind)!;

  return (
    <BottomSheet open={open} onClose={close} title="追加">
      <div className="space-y-3">
        <div
          role="tablist"
          aria-label="追加する種類"
          className="flex h-[27px] rounded-md border border-border bg-[#262626] p-[2px]"
        >
          {KINDS.map((k) => (
            <button
              key={k.id}
              type="button"
              role="tab"
              aria-selected={shownKind === k.id}
              onClick={() => setKind(k.id)}
              className={cn(
                'relative flex-1 rounded-[4px] text-[12px] font-medium transition-colors',
                "before:absolute before:inset-x-0 before:-inset-y-2 before:content-['']",
                shownKind === k.id
                  ? 'bg-[#3a3a3a] text-[#e6e6e6]'
                  : 'text-[#7f7f7f] hover:text-[#d4d4d4]',
              )}
            >
              {k.label}
            </button>
          ))}
        </div>
        <p className="text-[11px] text-muted-foreground">{current.note}</p>
        {shownKind === 'task' ? (
          <AddTaskForm
            key={prefill ? `${prefill.startTime.getTime()}-${prefill.estimateMinutes}` : 'blank'}
            onAdded={close}
            initialStartTime={prefill?.startTime}
            initialMinutes={prefill?.estimateMinutes}
          />
        ) : null}
        {shownKind === 'waiting' ? <AddWaitingForm /> : null}
        {shownKind === 'routine' ? <GenerateRoutinesSection /> : null}
      </div>
    </BottomSheet>
  );
}
