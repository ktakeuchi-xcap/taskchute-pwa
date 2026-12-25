import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ArrowRight,
  CalendarDays,
  CircleDot,
  Clock,
  ExternalLink,
  MoreHorizontal,
  Scale,
  SquareCheck,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatJst, jstDate, jstIsoDayOfWeek, jstMinutesOfDay, WEEKDAY_JA } from '@/lib/time/jst';
import { MeetingCategoryScope, TaskSource, TaskStatus, type Task } from '@/features/tasks/types';
import { isAllDayMeeting } from '@/features/tasks/meetingStatus';
import { eventTone } from '@/features/tasks/eventTone';
import {
  useEndTask,
  useSetCountsTowardWorkload,
  useSetMeetingCategory,
  useStartTask,
  useUpdateTask,
} from '@/features/tasks/hooks/useTaskMutations';
import { useDeleteWithUndo } from '@/features/tasks/hooks/useDeleteWithUndo';
import { useCategories } from '@/features/tasks/hooks/useCategories';
import { useUpdateExternalEvent } from '@/features/calendars/useUpdateExternalEvent';
import { isNotionCalendar, NOTION_STATUS_GROUPS } from '@/lib/notion/tasklist';
import { PillSelect } from '@/components/ui/pill-select';
import { categoryPillGroups } from '@/features/tasks/categoryColors';
import { useEventDetails } from '@/features/calendars/useEventDetails';
import { EventDetailsSection } from './EventDetailsSection';

const STATUS_LABEL: Record<TaskStatus, string> = {
  [TaskStatus.NotStarted]: '未着手',
  [TaskStatus.InProgress]: '進行中',
  [TaskStatus.Done]: '完了',
};

const SCOPE_OPTIONS: Array<{ value: MeetingCategoryScope; label: string }> = [
  { value: MeetingCategoryScope.This, label: 'この予定' },
  { value: MeetingCategoryScope.FromThis, label: 'これ以降' },
  { value: MeetingCategoryScope.All, label: 'すべて' },
];

const MAX_MINUTES = 480;

function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}分`;
  return m === 0 ? `${h}時間` : `${h}時間${m}分`;
}

function hhmm(minutes: number): string {
  const m = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

function parseHhmm(value: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

function atJst(dateValue: string, minutes: number): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateValue);
  if (!m) return null;
  return jstDate(Number(m[1]), Number(m[2]), Number(m[3]), Math.floor(minutes / 60), minutes % 60);
}

interface TaskDetailPanelProps {
  task: Task;
  onClose: () => void;
}

/**
 * An event's details as a desktop calendar shows them in its side panel,
 * edited right there: the title, start → end, date, 案件 and 工数 change in
 * place (each saved as soon as it's changed), with status and its
 * start/end action alongside. Only delete sits behind ⋯. Every change
 * uses the same mutations as the edit forms.
 */
export function TaskDetailPanel({ task, onClose }: TaskDetailPanelProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const startMutation = useStartTask();
  const endMutation = useEndTask();
  const updateMutation = useUpdateTask();
  const meetingCategoryMutation = useSetMeetingCategory();
  const meetingWorkloadMutation = useSetCountsTowardWorkload();
  const externalMutation = useUpdateExternalEvent();
  const deleteWithUndo = useDeleteWithUndo();
  const categoriesQuery = useCategories();
  const detailsQuery = useEventDetails(task);

  const isMeeting = task.source === TaskSource.Meeting;
  const isAllDay = isAllDayMeeting(task);
  /** An event from another Google calendar (title/time editable there if the account may). */
  const external = task.external ?? null;
  /** A Notion Tasklist item's status / いつかやる / link. */
  const notion = task.notion ?? null;
  const editableTask = !isMeeting;
  const editableTitle = editableTask || !!external?.writable;
  const editableTime = editableTask || (!!external?.writable && !isAllDay);
  const editableMeeting = isMeeting && !external;
  /** One occurrence of a repeating meeting: 案件/工数 can apply to more than this one. */
  const recurring =
    editableMeeting && !!task.recurringEventId && task.recurringEventId !== task.calendarEventId;
  const tone = eventTone(task);

  const startMin = jstMinutesOfDay(task.scheduledStartTime);
  const dateValue = formatJst(task.scheduledStartTime, 'yyyy-MM-dd');

  // Local drafts, re-read whenever the task itself changes (another task
  // opened, or the block was dragged) — adjusting state during render.
  const syncKey = `${task.taskId}|${task.taskName}|${task.scheduledStartTime.getTime()}|${task.estimateMinutes}`;
  const [shownKey, setShownKey] = useState(syncKey);
  const [title, setTitle] = useState(task.taskName);
  const [startText, setStartText] = useState(hhmm(startMin));
  const [endText, setEndText] = useState(hhmm(startMin + task.estimateMinutes));
  const [scope, setScope] = useState<MeetingCategoryScope>(MeetingCategoryScope.This);
  if (shownKey !== syncKey) {
    const sameTask = shownKey.split('|')[0] === task.taskId;
    setShownKey(syncKey);
    setTitle(task.taskName);
    setStartText(hhmm(startMin));
    setEndText(hhmm(startMin + task.estimateMinutes));
    if (!sameTask) {
      setMenuOpen(false);
      setScope(MeetingCategoryScope.This);
    }
  }

  const error =
    updateMutation.error ??
    meetingCategoryMutation.error ??
    meetingWorkloadMutation.error ??
    externalMutation.error;

  /** Saves a task with some fields changed (the rest as they are). */
  const saveTask = (patch: {
    taskName?: string;
    estimateMinutes?: number;
    category?: string | null;
    startTime?: Date;
    countsTowardWorkload?: boolean;
  }) => {
    if (external) {
      // Straight to that Google calendar event: its title, or its start/end.
      const start = patch.startTime ?? task.scheduledStartTime;
      const minutes = patch.estimateMinutes ?? task.estimateMinutes;
      externalMutation.mutate({
        task,
        patch:
          patch.taskName !== undefined
            ? { summary: patch.taskName }
            : { start, end: new Date(start.getTime() + minutes * 60_000) },
      });
      return;
    }
    const category = patch.category === undefined ? task.category : patch.category;
    updateMutation.mutate({
      taskId: task.taskId,
      input: {
        taskName: patch.taskName ?? task.taskName,
        estimateMinutes: patch.estimateMinutes ?? task.estimateMinutes,
        category: category ?? undefined,
        startTime: patch.startTime ?? task.scheduledStartTime,
        countsTowardWorkload: patch.countsTowardWorkload ?? task.countsTowardWorkload,
      },
    });
  };

  const saveTitle = () => {
    const name = title.trim();
    if (!name || name === task.taskName) {
      setTitle(task.taskName);
      return;
    }
    saveTask({ taskName: name });
  };

  // Start moves the task (its length kept, as dragging does); end changes its length.
  const commitStart = () => {
    const m = parseHhmm(startText);
    const d = m == null ? null : atJst(dateValue, m);
    if (!d || m === startMin) {
      setStartText(hhmm(startMin));
      return;
    }
    saveTask({ startTime: d });
  };
  const commitEnd = () => {
    const m = parseHhmm(endText);
    const minutes = m == null ? null : m - startMin;
    if (minutes == null || minutes < 1 || (!external && minutes > MAX_MINUTES)) {
      setEndText(hhmm(startMin + task.estimateMinutes));
      return;
    }
    if (minutes !== task.estimateMinutes) saveTask({ estimateMinutes: minutes });
  };
  const commitDate = (value: string) => {
    const d = atJst(value, startMin);
    if (d && value !== dateValue) saveTask({ startTime: d });
  };

  const setCategory = (value: string) => {
    if (editableTask) saveTask({ category: value || null });
    else {
      meetingCategoryMutation.mutate({ taskId: task.taskId, category: value || null, scope });
      // A choice to reach other occurrences counts for this one change only.
      setScope(MeetingCategoryScope.This);
    }
  };
  const setCounts = (counts: boolean) => {
    if (editableTask) saveTask({ countsTowardWorkload: counts });
    else {
      meetingWorkloadMutation.mutate({ taskId: task.taskId, counts, scope });
      setScope(MeetingCategoryScope.This);
    }
  };

  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [menuOpen]);

  const dateLabel = `${formatJst(task.scheduledStartTime, 'M月d日')}（${WEEKDAY_JA[jstIsoDayOfWeek(task.scheduledStartTime) % 7]}）`;
  const blurOnEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
  };
  // Notion-style: an editable field shows a rounded outline on hover / focus.
  const field =
    'h-[26px] rounded-md border border-transparent bg-transparent px-1.5 text-[#d4d4d4] outline-none hover:border-[#3d3d3d] focus:border-[#505050] [color-scheme:dark]';
  const timeField = cn(
    field,
    'w-[56px] tabular-nums [&::-webkit-calendar-picker-indicator]:hidden',
  );

  return (
    <div className="flex min-h-0 flex-col">
      {/* ヘッダー：種別 / ⋯ / × */}
      <div className="flex h-9 flex-shrink-0 items-center justify-between pl-3 pr-1">
        <span className="text-[11.5px] font-medium text-[#a3a3a3]">
          {external ? '予定' : isMeeting ? '会議' : 'タスク'}
        </span>
        <div className="relative flex items-center" ref={menuRef}>
          {editableTask || external?.writable ? (
            <button
              type="button"
              aria-label="その他の操作"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((v) => !v)}
              className="flex h-7 w-7 items-center justify-center rounded-md text-[#7f7f7f] hover:bg-[#2f2f2f] hover:text-[#d4d4d4]"
            >
              <MoreHorizontal className="h-3.5 w-3.5" />
            </button>
          ) : null}
          <button
            type="button"
            aria-label="閉じる"
            onClick={onClose}
            className="flex h-7 w-7 items-center justify-center rounded-md text-[#7f7f7f] hover:bg-[#2f2f2f] hover:text-[#d4d4d4]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
          {menuOpen ? (
            <div
              role="menu"
              className="absolute right-7 top-8 z-10 w-max min-w-[120px] rounded-md border border-[#303030] bg-[#2a2a2a] p-1 shadow-[0_8px_24px_rgba(0,0,0,0.5)]"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  deleteWithUndo(task);
                  onClose();
                }}
                className="flex h-7 w-full items-center gap-2 whitespace-nowrap rounded px-2 text-left text-[11.5px] text-[#df6057] hover:bg-[#353535]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                削除
              </button>
            </div>
          ) : null}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto pb-1">
        {/* タイトル */}
        <div className="px-3 pb-2 pt-0.5">
          {editableTitle ? (
            <textarea
              aria-label="タスク名"
              value={title}
              rows={1}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={saveTitle}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  (e.target as HTMLTextAreaElement).blur();
                } else if (e.key === 'Escape') {
                  e.stopPropagation();
                  setTitle(task.taskName);
                  (e.target as HTMLTextAreaElement).blur();
                }
              }}
              className="-mx-1.5 w-[calc(100%+12px)] resize-none rounded-md border border-transparent bg-transparent px-1.5 py-0.5 text-[14.5px] font-semibold leading-snug text-[#ececec] outline-none [field-sizing:content] hover:border-[#3d3d3d] focus:border-[#505050]"
            />
          ) : (
            <h2 className="break-words text-[14.5px] font-semibold leading-snug text-[#ececec]">
              {task.taskName}
            </h2>
          )}
        </div>

        {/* 日時 */}
        <Section>
          <Row icon={<Clock className="h-3.5 w-3.5" />}>
            {isAllDay ? (
              <span className="px-1.5">終日</span>
            ) : editableTime ? (
              <span className="flex items-center gap-1">
                <input
                  type="time"
                  step={900}
                  aria-label="開始時刻"
                  value={startText}
                  onChange={(e) => setStartText(e.target.value)}
                  onBlur={commitStart}
                  onKeyDown={blurOnEnter}
                  className={timeField}
                />
                <ArrowRight className="h-3 w-3 text-[#7f7f7f]" />
                <input
                  type="time"
                  step={900}
                  aria-label="終了時刻"
                  value={endText}
                  onChange={(e) => setEndText(e.target.value)}
                  onBlur={commitEnd}
                  onKeyDown={blurOnEnter}
                  className={timeField}
                />
                <span className="ml-1 text-[#7f7f7f]">{formatDuration(task.estimateMinutes)}</span>
              </span>
            ) : (
              <span className="flex items-center gap-2 px-1.5 tabular-nums">
                {formatJst(task.scheduledStartTime, 'HH:mm')}
                <ArrowRight className="h-3 w-3 text-[#7f7f7f]" />
                {formatJst(task.scheduledEndTime, 'HH:mm')}
                <span className="text-[#7f7f7f]">{formatDuration(task.estimateMinutes)}</span>
              </span>
            )}
          </Row>
          <Row icon={null}>
            {editableTime ? (
              <label className="relative flex h-[26px] cursor-pointer items-center rounded-md border border-transparent px-1.5 hover:border-[#3d3d3d]">
                {dateLabel}
                <input
                  type="date"
                  aria-label="日付"
                  value={dateValue}
                  onChange={(e) => commitDate(e.target.value)}
                  onClick={(e) => (e.currentTarget as HTMLInputElement).showPicker?.()}
                  className="absolute inset-0 cursor-pointer opacity-0 [color-scheme:dark]"
                />
              </label>
            ) : (
              <span className="px-1.5">{dateLabel}</span>
            )}
          </Row>
        </Section>

        {/* 参加者 / ビデオ通話 / 場所 / 説明（Google カレンダーから読むだけ） */}
        {detailsQuery.data ? <EventDetailsSection details={detailsQuery.data} /> : null}

        {external ? null : (
          <Section>
            {/* 状態 */}
            <Row icon={<CircleDot className="h-3.5 w-3.5" />}>
              <span className="flex min-w-0 flex-1 items-center justify-between gap-2 px-1.5">
                <span className="flex items-center gap-1.5">
                  <span
                    aria-hidden
                    className="h-[7px] w-[7px] rounded-full"
                    style={{ background: tone.bar }}
                  />
                  {isMeeting && task.status === TaskStatus.InProgress
                    ? '会議中'
                    : STATUS_LABEL[task.status]}
                  {task.status === TaskStatus.InProgress && task.actualStartTime ? (
                    <span className="tabular-nums text-[#7f7f7f]">
                      {formatJst(task.actualStartTime, 'HH:mm')}開始
                    </span>
                  ) : null}
                </span>
                {editableTask && task.status === TaskStatus.NotStarted ? (
                  <PanelButton
                    onClick={() => startMutation.mutate(task.taskId)}
                    disabled={startMutation.isPending}
                  >
                    開始
                  </PanelButton>
                ) : null}
                {editableTask && task.status === TaskStatus.InProgress ? (
                  <PanelButton
                    onClick={() => endMutation.mutate(task.taskId)}
                    disabled={endMutation.isPending}
                  >
                    終了
                  </PanelButton>
                ) : null}
              </span>
            </Row>

            {/* 案件 */}
            <Row icon={<Tag className="h-3.5 w-3.5" />}>
              <PillSelect
                ariaLabel="案件"
                value={task.category ?? ''}
                groups={categoryPillGroups(categoriesQuery.data ?? [], task.category)}
                onChange={setCategory}
                placeholder="案件なし"
              />
            </Row>

            {/* 工数 */}
            <Row icon={<Scale className="h-3.5 w-3.5" />}>
              {isAllDay ? (
                <span className="px-1.5 text-[#7f7f7f]">工数に計上しない（終日）</span>
              ) : (
                <label className="flex h-[26px] cursor-pointer items-center gap-2 rounded-md border border-transparent px-1.5 hover:border-[#3d3d3d]">
                  <input
                    type="checkbox"
                    checked={task.countsTowardWorkload}
                    onChange={(e) => setCounts(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[#8c8c8c]"
                  />
                  工数に計上する
                </label>
              )}
            </Row>

            {/* 繰り返しの会議：案件・工数をどこまで反映するか */}
            {recurring ? (
              <div className="flex items-center gap-2 pb-1 pl-[42px] pr-3">
                <span className="text-[10.5px] text-[#7f7f7f]">反映範囲</span>
                <div
                  role="radiogroup"
                  aria-label="案件・工数の反映範囲"
                  className="flex h-[22px] rounded-md border border-[#303030] bg-[#1f1f1f] p-px"
                >
                  {SCOPE_OPTIONS.map((o) => (
                    <button
                      key={o.value}
                      type="button"
                      role="radio"
                      aria-checked={scope === o.value}
                      onClick={() => setScope(o.value)}
                      className={cn(
                        'rounded-[5px] px-1.5 text-[10.5px]',
                        scope === o.value
                          ? 'bg-[#3a3a3a] text-[#e6e6e6]'
                          : 'text-[#7f7f7f] hover:text-[#d4d4d4]',
                      )}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </Section>
        )}

        {/* Notion の Tasklist：ステータス・いつかやる・Notion で開く */}
        {notion && external?.writable ? (
          <Section>
            <Row icon={<CircleDot className="h-3.5 w-3.5" />}>
              <PillSelect
                ariaLabel="ステータス"
                value={notion.status}
                groups={NOTION_STATUS_GROUPS}
                onChange={(status) => externalMutation.mutate({ task, patch: { status } })}
                placeholder="ステータスなし"
              />
            </Row>
            <Row icon={<SquareCheck className="h-3.5 w-3.5" />}>
              <label className="flex h-[26px] cursor-pointer items-center gap-2 rounded-md border border-transparent px-1.5 hover:border-[#3d3d3d]">
                <input
                  type="checkbox"
                  checked={notion.someday}
                  onChange={(e) =>
                    externalMutation.mutate({ task, patch: { someday: e.target.checked } })
                  }
                  className="h-3.5 w-3.5 accent-[#f1c55d]"
                />
                いつかやる
              </label>
            </Row>
            {notion.url ? (
              <div className="px-3 pb-1.5 pt-1">
                <a
                  href={notion.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex h-8 w-full items-center justify-center gap-1.5 rounded-md border border-[#3d3d3d] text-[12px] font-medium text-[#e6e6e6] hover:bg-[#2a2a2a]"
                >
                  Notionで開く
                  <ExternalLink className="h-3.5 w-3.5 text-[#9b9b9b]" />
                </a>
              </div>
            ) : null}
          </Section>
        ) : null}

        <Section>
          <Row icon={<CalendarDays className="h-3.5 w-3.5" />}>
            <span className="flex items-center gap-2 px-1.5">
              <span
                aria-hidden
                className="h-2.5 w-2.5 rounded-[3px]"
                style={{ background: tone.bar }}
              />
              {external ? external.calendarName : isMeeting ? '会議カレンダー' : 'TaskChute'}
            </span>
            {detailsQuery.data?.htmlLink ? (
              <a
                href={detailsQuery.data.htmlLink}
                target="_blank"
                rel="noopener noreferrer"
                className="ml-auto inline-flex h-6 flex-shrink-0 items-center gap-1 rounded-md px-1.5 text-[11px] text-[#9b9b9b] hover:bg-[#2a2a2a] hover:text-[#d4d4d4]"
              >
                Google カレンダーで開く
                <ExternalLink className="h-3 w-3" />
              </a>
            ) : null}
          </Row>
          {external ? (
            <Note>
              {isNotionCalendar(external.calendarId)
                ? 'Notion の Tasklist を直接変更します（削除は Notion のゴミ箱へ）。工数には計上しません'
                : external.writable
                  ? task.recurringEventId
                    ? 'Google カレンダーの予定を直接変更します（繰り返し予定は、この回だけ）。工数には計上しません'
                    : 'Google カレンダーの予定を直接変更します。工数には計上しません'
                  : '表示のみ（このカレンダーは編集できません）。工数には計上しません'}
            </Note>
          ) : isMeeting ? (
            <Note>会議はカレンダーの予定どおりに自動で開始・終了します</Note>
          ) : null}
        </Section>

        {error ? (
          <p className="px-3 pb-1 text-[10.5px] text-[#df6057]">
            保存できませんでした：{error.message}
          </p>
        ) : null}
      </div>
    </div>
  );
}

function Section({ children }: { children: ReactNode }) {
  return <div className="border-t border-[#303030] py-1">{children}</div>;
}

function Note({ children }: { children: ReactNode }) {
  return (
    <p className="pb-1 pl-[42px] pr-3 text-[10.5px] leading-relaxed text-[#7f7f7f]">{children}</p>
  );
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

function PanelButton({
  children,
  onClick,
  disabled,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="h-6 rounded-md bg-[#e6e6e6] px-2.5 text-[11px] font-semibold text-[#191919] hover:bg-white disabled:opacity-60"
    >
      {children}
    </button>
  );
}
