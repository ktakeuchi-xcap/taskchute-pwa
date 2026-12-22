import { useState, type FormEvent, type ReactNode } from 'react';
import { ArrowRight, CalendarDays, Clock, Scale, Tag, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatJst, jstDate, jstIsoDayOfWeek, jstMinutesOfDay, WEEKDAY_JA } from '@/lib/time/jst';
import { TaskInputSchema } from '@/features/tasks/validators';
import { useAddTask } from '@/features/tasks/hooks/useTaskMutations';
import { useCategories } from '@/features/tasks/hooks/useCategories';
import { EVENT_TONES } from '@/features/tasks/eventTone';
import type { AddPrefill } from '@/store/uiStore';

const MAX_MINUTES = 480;

function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}分`;
  return m === 0 ? `${h}時間` : `${h}時間${m}分`;
}

function hhmmToMinutes(value: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

function atJst(dateValue: string, minutes: number): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateValue);
  if (!m) return null;
  return jstDate(Number(m[1]), Number(m[2]), Number(m[3]), Math.floor(minutes / 60), minutes % 60);
}

interface NewTaskPanelProps {
  /** The slot picked on the grid; edits here move its placeholder there. */
  slot: AddPrefill;
  onChangeSlot: (slot: AddPrefill) => void;
  onClose: () => void;
}

/**
 * A new task's side panel, opened beside the slot clicked or dragged on
 * the time grid — the same layout as an event's details: kind / × on top,
 * the title to type, then one row per attribute (time and date, 案件, 工数,
 * calendar). Enter (or 作成) adds it with the same mutation as the add form.
 */
export function NewTaskPanel({ slot, onChangeSlot, onClose }: NewTaskPanelProps) {
  const [name, setName] = useState(slot.taskName ?? '');
  const [category, setCategory] = useState('');
  const [countsTowardWorkload, setCountsTowardWorkload] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const categoriesQuery = useCategories();
  const mutation = useAddTask();

  const startMin = jstMinutesOfDay(slot.startTime);
  const endMin = startMin + slot.estimateMinutes;
  const dateValue = formatJst(slot.startTime, 'yyyy-MM-dd');
  const dateLabel = `${formatJst(slot.startTime, 'M月d日')}（${WEEKDAY_JA[jstIsoDayOfWeek(slot.startTime) % 7]}）`;
  const tone = EVENT_TONES.notStarted;

  const setStart = (value: string) => {
    const m = hhmmToMinutes(value);
    const d = m == null ? null : atJst(dateValue, m);
    if (!d) return;
    // Moving the start keeps the length, as dragging the block does.
    onChangeSlot({
      ...slot,
      startTime: d,
      estimateMinutes: Math.min(slot.estimateMinutes, 1440 - m!),
    });
  };
  const setEnd = (value: string) => {
    const m = hhmmToMinutes(value);
    if (m == null) return;
    const minutes = Math.min(MAX_MINUTES, Math.max(1, m - startMin));
    onChangeSlot({ ...slot, estimateMinutes: minutes });
  };
  const setDate = (value: string) => {
    const d = atJst(value, startMin);
    if (d) onChangeSlot({ ...slot, startTime: d });
  };
  const setTitle = (value: string) => {
    setName(value);
    onChangeSlot({ ...slot, taskName: value });
  };

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    setError(null);
    const result = TaskInputSchema.safeParse({
      taskName: name,
      estimateMinutes: slot.estimateMinutes,
      category: category || undefined,
      startTime: slot.startTime,
      countsTowardWorkload,
    });
    if (!result.success) {
      setError(result.error.issues[0]?.message ?? '入力内容を確認してください');
      return;
    }
    try {
      await mutation.mutateAsync(result.data);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  // Notion-style: an editable field shows a rounded outline on hover / focus.
  const timeInput =
    'h-[26px] rounded-md border border-transparent bg-transparent px-1.5 tabular-nums text-[#d4d4d4] outline-none hover:border-[#3d3d3d] focus:border-[#505050] [color-scheme:dark] [&::-webkit-calendar-picker-indicator]:hidden';

  return (
    <form onSubmit={submit} className="flex min-h-0 flex-col">
      {/* ヘッダー：種別 / × */}
      <div className="flex h-9 flex-shrink-0 items-center justify-between pl-3 pr-1">
        <span className="text-[11.5px] font-medium text-[#a3a3a3]">新規タスク</span>
        <button
          type="button"
          aria-label="閉じる"
          onClick={onClose}
          className="flex h-7 w-7 items-center justify-center rounded-md text-[#7f7f7f] hover:bg-[#2f2f2f] hover:text-[#d4d4d4]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {/* タイトル */}
        <div className="px-2.5 pb-2">
          <input
            aria-label="タスク名"
            value={name}
            autoFocus
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.stopPropagation();
                onClose();
              }
            }}
            placeholder="タスク名を入力"
            className="h-8 w-full rounded-md border border-[#3a3a3a] bg-[#2a2a2a] px-2 text-[13.5px] font-semibold text-[#ececec] outline-none placeholder:font-normal placeholder:text-[#6f6f6f] focus:border-[#4a4a4a]"
          />
        </div>

        <Section>
          <Row icon={<Clock className="h-3.5 w-3.5" />}>
            <span className="flex items-center gap-1">
              <input
                type="time"
                step={900}
                aria-label="開始時刻"
                value={formatJst(slot.startTime, 'HH:mm')}
                onChange={(e) => setStart(e.target.value)}
                className={cn(timeInput, 'w-[56px]')}
              />
              <ArrowRight className="h-3 w-3 text-[#7f7f7f]" />
              <input
                type="time"
                step={900}
                aria-label="終了時刻"
                value={`${String(Math.floor(endMin / 60) % 24).padStart(2, '0')}:${String(endMin % 60).padStart(2, '0')}`}
                onChange={(e) => setEnd(e.target.value)}
                className={cn(timeInput, 'w-[56px]')}
              />
              <span className="ml-1 text-[#7f7f7f]">{formatDuration(slot.estimateMinutes)}</span>
            </span>
          </Row>
          <Row icon={null}>
            <label className="relative flex h-[26px] cursor-pointer items-center rounded-md border border-transparent px-1.5 hover:border-[#3d3d3d]">
              {dateLabel}
              <input
                type="date"
                aria-label="日付"
                value={dateValue}
                onChange={(e) => setDate(e.target.value)}
                onClick={(e) => (e.currentTarget as HTMLInputElement).showPicker?.()}
                className="absolute inset-0 cursor-pointer opacity-0 [color-scheme:dark]"
              />
            </label>
          </Row>
        </Section>

        <Section>
          <Row icon={<Tag className="h-3.5 w-3.5" />}>
            <select
              aria-label="案件"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className={cn(
                'h-[26px] max-w-full rounded-md border border-transparent bg-transparent px-1.5 outline-none hover:border-[#3d3d3d] focus:border-[#505050]',
                category ? 'text-[#d4d4d4]' : 'text-[#7f7f7f]',
              )}
            >
              <option value="">案件なし</option>
              {(categoriesQuery.data ?? []).map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </Row>
          <Row icon={<Scale className="h-3.5 w-3.5" />}>
            <label className="flex h-[26px] cursor-pointer items-center gap-2 rounded-md border border-transparent px-1.5 hover:border-[#3d3d3d]">
              <input
                type="checkbox"
                checked={countsTowardWorkload}
                onChange={(e) => setCountsTowardWorkload(e.target.checked)}
                className="h-3.5 w-3.5 accent-[#8c8c8c]"
              />
              工数に計上する
            </label>
          </Row>
        </Section>

        <Section>
          <Row icon={<CalendarDays className="h-3.5 w-3.5" />}>
            <span className="flex items-center gap-2 px-1.5">
              <span
                aria-hidden
                className="h-2.5 w-2.5 rounded-[3px]"
                style={{ background: tone.bar }}
              />
              TaskChute
            </span>
          </Row>
          <p className="pb-1 pl-[42px] pr-3 text-[10.5px] leading-relaxed text-[#7f7f7f]">
            Google カレンダーにも予定が作成されます
          </p>
        </Section>
      </div>

      <div className="flex flex-shrink-0 items-center justify-end gap-1.5 border-t border-[#303030] px-2.5 py-2">
        {error ? <p className="mr-auto text-[10.5px] text-[#df6057]">{error}</p> : null}
        <button
          type="button"
          onClick={onClose}
          className="h-6 rounded-md px-2.5 text-[11.5px] text-[#a3a3a3] hover:bg-[#2f2f2f]"
        >
          キャンセル
        </button>
        <button
          type="submit"
          disabled={mutation.isPending}
          className="h-6 rounded-md bg-[#e6e6e6] px-3 text-[11.5px] font-semibold text-[#191919] hover:bg-white disabled:opacity-60"
        >
          {mutation.isPending ? '作成中…' : '作成'}
        </button>
      </div>
    </form>
  );
}

function Section({ children }: { children: ReactNode }) {
  return <div className="border-t border-[#303030] py-1">{children}</div>;
}

function Row({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className="mx-1 flex min-h-[28px] items-center gap-2.5 px-2">
      <span className="flex w-3.5 flex-shrink-0 justify-center text-[#7f7f7f]">{icon}</span>
      <span className="flex min-w-0 flex-1 items-center text-[12px] text-[#d4d4d4]">
        {children}
      </span>
    </div>
  );
}
