import { useState, type ReactNode } from 'react';
import { Pencil, Play, Scale, Square, Tag, Trash2 } from 'lucide-react';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { AnchoredCard } from '@/components/ui/anchored-card';
import { usePrefersPointer } from '@/hooks/usePrefersPointer';
import { TaskDetailPanel } from './TaskDetailPanel';
import { CategoryChip } from './CategoryChip';
import { cn } from '@/lib/utils';
import { formatJst } from '@/lib/time/jst';
import { TaskSource, TaskStatus, type Task } from '@/features/tasks/types';
import { isAllDayMeeting } from '@/features/tasks/meetingStatus';
import { eventTone } from '@/features/tasks/eventTone';
import { useEndTask, useStartTask } from '@/features/tasks/hooks/useTaskMutations';
import { useDeleteWithUndo } from '@/features/tasks/hooks/useDeleteWithUndo';
import { EditTaskForm } from './EditTaskForm';
import { SetMeetingCategoryForm } from './SetMeetingCategoryForm';
import { SetMeetingWorkloadForm } from './SetMeetingWorkloadForm';

type Mode = 'menu' | 'edit' | 'category' | 'workload';

const STATUS_LABEL: Record<TaskStatus, string> = {
  [TaskStatus.NotStarted]: '未着手',
  [TaskStatus.InProgress]: '進行中',
  [TaskStatus.Done]: '完了',
};

interface TaskActionSheetProps {
  /** The task to act on; null keeps the sheet closed. */
  task: Task | null;
  onClose: () => void;
  /**
   * Where the task was clicked on screen. With a mouse the details open
   * beside it as a panel (desktop-calendar style); on touch, as a bottom sheet.
   */
  anchor?: DOMRect | null;
}

/**
 * Everything you can do to one task, in one place: opened by tapping a
 * block on the day view or a list row's「…」. Replaces the row of icon
 * buttons each list row used to carry. Every action calls the same
 * mutation the old buttons/forms did — only where it's reached from changed.
 */
export function TaskActionSheet({ task, onClose, anchor = null }: TaskActionSheetProps) {
  const [mode, setMode] = useState<Mode>('menu');
  const startMutation = useStartTask();
  const endMutation = useEndTask();
  const deleteWithUndo = useDeleteWithUndo();
  const finePointer = usePrefersPointer();

  // Back to the menu whenever a different task is opened (adjusting state
  // during render rather than in an effect, per React's guidance).
  const [shownTaskId, setShownTaskId] = useState(task?.taskId);
  if (shownTaskId !== task?.taskId) {
    setShownTaskId(task?.taskId);
    setMode('menu');
  }

  if (!task) return null;

  // With a mouse, details open as a panel beside the event (desktop-calendar
  // style, any window width); on touch, as a bottom sheet.
  if (anchor && finePointer) {
    return (
      <AnchoredCard anchor={anchor} onClose={onClose} label={task.taskName}>
        <TaskDetailPanel task={task} onClose={onClose} />
      </AnchoredCard>
    );
  }

  const isMeeting = task.source === TaskSource.Meeting;
  const isAllDay = isAllDayMeeting(task);
  const tone = eventTone(task);
  const when = isAllDay
    ? '終日'
    : `${formatJst(task.scheduledStartTime, 'M/d HH:mm')}–${formatJst(task.scheduledEndTime, 'HH:mm')}・${task.estimateMinutes}分`;

  const title = (
    <span className="flex items-start gap-2">
      <span
        aria-hidden
        className="mt-0.5 h-4 w-[3.5px] flex-shrink-0 rounded-sm"
        style={{ background: tone.bar }}
      />
      <span className="min-w-0">
        <span className="block break-words">
          {task.category ? (
            <CategoryChip name={task.category} size="md" className="mr-1.5 -translate-y-px" />
          ) : null}
          {task.taskName}
        </span>
        <span className="mt-0.5 block text-[11px] font-normal tabular-nums text-muted-foreground">
          {task.external
            ? task.external.calendarName
            : isMeeting
              ? '会議'
              : STATUS_LABEL[task.status]}
          ・{when}
          {!task.countsTowardWorkload && !task.external ? '・工数対象外' : ''}
        </span>
      </span>
    </span>
  );

  const body = (
    <>
      {mode === 'edit' ? (
        <EditTaskForm task={task} onCancel={() => setMode('menu')} onSaved={onClose} />
      ) : mode === 'category' ? (
        <SetMeetingCategoryForm task={task} onCancel={() => setMode('menu')} onSaved={onClose} />
      ) : mode === 'workload' ? (
        <SetMeetingWorkloadForm task={task} onCancel={() => setMode('menu')} onSaved={onClose} />
      ) : (
        <div className="flex flex-col">
          {!isMeeting && task.status === TaskStatus.NotStarted ? (
            <SheetAction
              icon={<Play className="h-4 w-4" />}
              label="開始"
              onClick={() => {
                startMutation.mutate(task.taskId);
                onClose();
              }}
            />
          ) : null}
          {!isMeeting && task.status === TaskStatus.InProgress ? (
            <SheetAction
              icon={<Square className="h-4 w-4" />}
              label="終了"
              onClick={() => {
                endMutation.mutate(task.taskId);
                onClose();
              }}
            />
          ) : null}
          {!isMeeting ? (
            <SheetAction
              icon={<Pencil className="h-4 w-4" />}
              label="編集（名前・見積・日時・案件）"
              onClick={() => setMode('edit')}
            />
          ) : null}
          {task.external ? (
            <p className="px-1 pt-1 text-[11px] text-muted-foreground">
              {task.external.calendarName} の予定です（工数には計上しません）。
              {task.external.writable
                ? '時刻はタイムラインで長押しして動かせます'
                : 'このカレンダーは編集できません'}
            </p>
          ) : null}
          {isMeeting && !task.external ? (
            <SheetAction
              icon={<Tag className="h-4 w-4" />}
              label="案件を設定"
              onClick={() => setMode('category')}
            />
          ) : null}
          {isMeeting && !isAllDay && !task.external ? (
            <SheetAction
              icon={<Scale className="h-4 w-4" />}
              label="工数に計上する・しない"
              onClick={() => setMode('workload')}
            />
          ) : null}
          {!isMeeting || task.external?.writable ? (
            <>
              <div className="my-1 border-t border-border" />
              <SheetAction
                icon={<Trash2 className="h-4 w-4" />}
                label="削除"
                destructive
                onClick={() => {
                  deleteWithUndo(task);
                  onClose();
                }}
              />
            </>
          ) : null}
          {isMeeting && !task.external ? (
            <p className="px-1 pt-2 text-[11px] text-muted-foreground">
              会議はカレンダーの予定どおりに自動で開始・終了します
            </p>
          ) : null}
        </div>
      )}
    </>
  );

  return (
    <BottomSheet open onClose={onClose} title={title}>
      {body}
    </BottomSheet>
  );
}

function SheetAction({
  icon,
  label,
  onClick,
  destructive = false,
}: {
  icon: ReactNode;
  label: string;
  onClick: () => void;
  destructive?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex h-11 items-center gap-3 rounded-md px-2 text-left text-[13px] hover:bg-accent',
        destructive ? 'text-[#df6057]' : 'text-[#ececec]',
      )}
    >
      <span className={destructive ? 'text-[#df6057]' : 'text-muted-foreground'}>{icon}</span>
      {label}
    </button>
  );
}
