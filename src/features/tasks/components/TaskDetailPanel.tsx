import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ArrowRight,
  CalendarDays,
  CircleDot,
  Clock,
  MoreHorizontal,
  Pencil,
  Scale,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatJst, jstIsoDayOfWeek, WEEKDAY_JA } from '@/lib/time/jst';
import { TaskSource, TaskStatus, type Task } from '@/features/tasks/types';
import { isAllDayMeeting } from '@/features/tasks/meetingStatus';
import { eventTone } from '@/features/tasks/eventTone';
import { useEndTask, useStartTask, useUpdateTask } from '@/features/tasks/hooks/useTaskMutations';
import { useDeleteWithUndo } from '@/features/tasks/hooks/useDeleteWithUndo';
import { CategoryChip } from './CategoryChip';
import { EditTaskForm } from './EditTaskForm';
import { SetMeetingCategoryForm } from './SetMeetingCategoryForm';
import { SetMeetingWorkloadForm } from './SetMeetingWorkloadForm';

type Mode = 'view' | 'edit' | 'category' | 'workload';

const STATUS_LABEL: Record<TaskStatus, string> = {
  [TaskStatus.NotStarted]: '未着手',
  [TaskStatus.InProgress]: '進行中',
  [TaskStatus.Done]: '完了',
};

function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}分`;
  return m === 0 ? `${h}時間` : `${h}時間${m}分`;
}

interface TaskDetailPanelProps {
  task: Task;
  onClose: () => void;
}

/**
 * An event's details as a desktop calendar shows them in its side panel:
 * kind / ⋯ / × on top, the title (editable in place for tasks), then one
 * row per attribute with a muted icon — time and date, status (with the
 * start/end action), 案件, 工数, calendar. Rare actions (edit all fields,
 * delete) sit behind ⋯. Every action uses the same mutations as before.
 */
export function TaskDetailPanel({ task, onClose }: TaskDetailPanelProps) {
  const [mode, setMode] = useState<Mode>('view');
  const [menuOpen, setMenuOpen] = useState(false);
  const startMutation = useStartTask();
  const endMutation = useEndTask();
  const updateMutation = useUpdateTask();
  const deleteWithUndo = useDeleteWithUndo();

  const isMeeting = task.source === TaskSource.Meeting;
  const isAllDay = isAllDayMeeting(task);
  /** An event from another Google calendar: shown read-only, nothing to change here. */
  const external = task.external ?? null;
  const tone = eventTone(task);

  // Inline title editing (tasks only — a meeting's title belongs to its calendar).
  const [title, setTitle] = useState(task.taskName);
  const [shownTaskId, setShownTaskId] = useState(task.taskId);
  if (shownTaskId !== task.taskId) {
    setShownTaskId(task.taskId);
    setTitle(task.taskName);
    setMode('view');
    setMenuOpen(false);
  }
  const saveTitle = () => {
    const name = title.trim();
    if (!name || name === task.taskName) {
      setTitle(task.taskName);
      return;
    }
    updateMutation.mutate({
      taskId: task.taskId,
      input: {
        taskName: name,
        estimateMinutes: task.estimateMinutes,
        category: task.category ?? undefined,
        startTime: task.scheduledStartTime,
        countsTowardWorkload: task.countsTowardWorkload,
      },
    });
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

  const menuItems: { label: string; icon: ReactNode; onClick: () => void; danger?: boolean }[] =
    isMeeting
      ? [
          {
            label: '案件を設定',
            icon: <Tag className="h-3.5 w-3.5" />,
            onClick: () => setMode('category'),
          },
          ...(!isAllDay
            ? [
                {
                  label: '工数に計上する・しない',
                  icon: <Scale className="h-3.5 w-3.5" />,
                  onClick: () => setMode('workload'),
                },
              ]
            : []),
        ]
      : [
          {
            label: '編集（名前・見積・日時・案件）',
            icon: <Pencil className="h-3.5 w-3.5" />,
            onClick: () => setMode('edit'),
          },
          {
            label: '削除',
            icon: <Trash2 className="h-3.5 w-3.5" />,
            danger: true,
            onClick: () => {
              deleteWithUndo(task);
              onClose();
            },
          },
        ];

  return (
    <div className="flex min-h-0 flex-col">
      {/* ヘッダー：種別 / ⋯ / × */}
      <div className="flex h-9 flex-shrink-0 items-center justify-between pl-3 pr-1">
        <span className="text-[11.5px] font-medium text-[#a3a3a3]">
          {external ? '予定' : isMeeting ? '会議' : 'タスク'}
        </span>
        <div className="relative flex items-center" ref={menuRef}>
          {external ? null : (
            <button
              type="button"
              aria-label="その他の操作"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((v) => !v)}
              className="flex h-7 w-7 items-center justify-center rounded-md text-[#7f7f7f] hover:bg-[#2f2f2f] hover:text-[#d4d4d4]"
            >
              <MoreHorizontal className="h-3.5 w-3.5" />
            </button>
          )}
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
              className="absolute right-7 top-8 z-10 w-max min-w-[165px] rounded-md border border-[#303030] bg-[#2a2a2a] p-1 shadow-[0_8px_24px_rgba(0,0,0,0.5)]"
            >
              {menuItems.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    item.onClick();
                  }}
                  className={cn(
                    'flex h-7 w-full items-center gap-2 whitespace-nowrap rounded px-2 text-left text-[11.5px] hover:bg-[#353535]',
                    item.danger ? 'text-[#df6057]' : 'text-[#d4d4d4]',
                  )}
                >
                  {item.icon}
                  {item.label}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto pb-2">
        {/* タイトル */}
        <div className="px-3 pb-2 pt-0.5">
          {isMeeting ? (
            <h2 className="break-words text-[14.5px] font-semibold leading-snug text-[#ececec]">
              {task.taskName}
            </h2>
          ) : (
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
              className="w-full resize-none rounded bg-transparent text-[14.5px] font-semibold leading-snug text-[#ececec] outline-none [field-sizing:content] hover:bg-[#2a2a2a] focus:bg-[#2a2a2a]"
            />
          )}
        </div>

        {mode === 'edit' ? (
          <div className="border-t border-[#303030] px-3 pt-3 [zoom:0.9]">
            <EditTaskForm
              task={task}
              onCancel={() => setMode('view')}
              onSaved={() => setMode('view')}
            />
          </div>
        ) : mode === 'category' ? (
          <div className="border-t border-[#303030] px-3 pt-3 [zoom:0.9]">
            <SetMeetingCategoryForm
              task={task}
              onCancel={() => setMode('view')}
              onSaved={() => setMode('view')}
            />
          </div>
        ) : mode === 'workload' ? (
          <div className="border-t border-[#303030] px-3 pt-3 [zoom:0.9]">
            <SetMeetingWorkloadForm
              task={task}
              onCancel={() => setMode('view')}
              onSaved={() => setMode('view')}
            />
          </div>
        ) : (
          <>
            <Section>
              <Row
                icon={<Clock className="h-3.5 w-3.5" />}
                onClick={isMeeting ? undefined : () => setMode('edit')}
              >
                {isAllDay ? (
                  <span>終日</span>
                ) : (
                  <span className="flex items-center gap-2 tabular-nums">
                    {formatJst(task.scheduledStartTime, 'HH:mm')}
                    <ArrowRight className="h-3 w-3 text-[#7f7f7f]" />
                    {formatJst(task.scheduledEndTime, 'HH:mm')}
                    <span className="text-[#7f7f7f]">{formatDuration(task.estimateMinutes)}</span>
                  </span>
                )}
              </Row>
              <Row icon={null} onClick={isMeeting ? undefined : () => setMode('edit')}>
                {dateLabel}
              </Row>
            </Section>

            {external ? null : (
              <Section>
                <Row icon={<CircleDot className="h-3.5 w-3.5" />}>
                  <span className="flex min-w-0 flex-1 items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5">
                      <span
                        aria-hidden
                        className="h-[7px] w-[7px] rounded-full"
                        style={{ background: tone.bar }}
                      />
                      {isMeeting
                        ? task.status === TaskStatus.InProgress
                          ? '会議中'
                          : STATUS_LABEL[task.status]
                        : STATUS_LABEL[task.status]}
                      {task.status === TaskStatus.InProgress && task.actualStartTime ? (
                        <span className="text-[#7f7f7f] tabular-nums">
                          {formatJst(task.actualStartTime, 'HH:mm')}開始
                        </span>
                      ) : null}
                    </span>
                    {!isMeeting && task.status === TaskStatus.NotStarted ? (
                      <PanelButton
                        onClick={() => startMutation.mutate(task.taskId)}
                        disabled={startMutation.isPending}
                      >
                        開始
                      </PanelButton>
                    ) : null}
                    {!isMeeting && task.status === TaskStatus.InProgress ? (
                      <PanelButton
                        onClick={() => endMutation.mutate(task.taskId)}
                        disabled={endMutation.isPending}
                      >
                        終了
                      </PanelButton>
                    ) : null}
                  </span>
                </Row>
                <Row
                  icon={<Tag className="h-3.5 w-3.5" />}
                  onClick={() => setMode(isMeeting ? 'category' : 'edit')}
                >
                  {task.category ? (
                    <CategoryChip name={task.category} size="md" className="max-w-full" />
                  ) : (
                    <span className="text-[#7f7f7f]">案件なし</span>
                  )}
                </Row>
                <Row
                  icon={<Scale className="h-3.5 w-3.5" />}
                  onClick={
                    isMeeting && !isAllDay
                      ? () => setMode('workload')
                      : isMeeting
                        ? undefined
                        : () => setMode('edit')
                  }
                >
                  {task.countsTowardWorkload ? (
                    '工数に計上する'
                  ) : (
                    <span className="text-[#7f7f7f]">工数に計上しない</span>
                  )}
                </Row>
              </Section>
            )}

            <Section last>
              <Row icon={<CalendarDays className="h-3.5 w-3.5" />}>
                <span className="flex items-center gap-2">
                  <span
                    aria-hidden
                    className="h-2.5 w-2.5 rounded-[3px]"
                    style={{ background: tone.bar }}
                  />
                  {external ? external.calendarName : isMeeting ? '会議カレンダー' : 'TaskChute'}
                </span>
              </Row>
              {external ? (
                <p className="pb-1 pl-[38px] pr-3 text-[10.5px] leading-relaxed text-[#7f7f7f]">
                  表示のみ（工数には計上しません）。変更は Google カレンダーで行います
                </p>
              ) : isMeeting ? (
                <p className="pb-1 pl-[38px] pr-3 text-[10.5px] leading-relaxed text-[#7f7f7f]">
                  会議はカレンダーの予定どおりに自動で開始・終了します
                </p>
              ) : null}
            </Section>
          </>
        )}
      </div>
    </div>
  );
}

function Section({ children }: { children: ReactNode; last?: boolean }) {
  return <div className="border-t border-[#303030] py-1">{children}</div>;
}

function Row({
  icon,
  children,
  onClick,
}: {
  icon: ReactNode;
  children: ReactNode;
  onClick?: () => void;
}) {
  const content = (
    <>
      <span className="flex w-3.5 flex-shrink-0 justify-center text-[#7f7f7f]">{icon}</span>
      <span className="flex min-w-0 flex-1 items-center text-[12px] text-[#d4d4d4]">
        {children}
      </span>
    </>
  );
  const cls = 'mx-1 flex min-h-[28px] items-center gap-2.5 rounded-md px-2 text-left';
  return onClick ? (
    <button
      type="button"
      onClick={onClick}
      className={cn(cls, 'w-[calc(100%-8px)] hover:bg-[#2f2f2f]')}
    >
      {content}
    </button>
  ) : (
    <div className={cls}>{content}</div>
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
