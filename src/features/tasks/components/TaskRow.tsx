import { useEffect, useState } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatJst } from '@/lib/time/jst';
import { TaskSource, TaskStatus, type Task } from '@/features/tasks/types';
import { isAllDayMeeting } from '@/features/tasks/meetingStatus';
import { isPastEvent, PAST_TEXT_OPACITY, eventTone } from '@/features/tasks/eventTone';
import { CategoryChip } from './CategoryChip';

interface TaskRowProps {
  task: Task;
  isNext?: boolean;
  /** Shown as a ▶ button for a not-started, non-meeting task. */
  onStart?: () => void;
  isStarting?: boolean;
  /** Opens the task's action sheet (edit / delete / 案件 / 工数). */
  onOpenMenu?: (anchor: DOMRect) => void;
  /**
   * Narrow column (several days side by side): no leading time or buttons,
   * so the title gets the width; the whole row opens the details instead.
   */
  compact?: boolean;
}

/**
 * One task in list form, drawn with the same block anatomy as the day view
 * (status-colored fill, 3.5px strip on the left edge, dimmed once its time
 * has passed) so the list and the time grid read as one system.
 */
export function TaskRow({
  task,
  isNext = false,
  onStart,
  isStarting = false,
  onOpenMenu,
  compact = false,
}: TaskRowProps) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const isMeeting = task.source === TaskSource.Meeting;
  const isAllDay = isAllDayMeeting(task);
  const tone = eventTone(task);
  const canStart = !compact && !!onStart && !isMeeting && task.status === TaskStatus.NotStarted;
  const textOpacity = isPastEvent(task, now) ? PAST_TEXT_OPACITY : 1;
  const time = isAllDay ? '終日' : formatJst(task.scheduledStartTime, 'HH:mm');
  const meta = [
    isAllDay
      ? null
      : `${formatJst(task.scheduledStartTime, 'HH:mm')}–${formatJst(task.scheduledEndTime, 'HH:mm')}`,
    isAllDay ? null : `${task.estimateMinutes}分`,
    task.external ? task.external.calendarName : isMeeting ? '会議' : null,
    task.countsTowardWorkload || task.external ? null : '工数対象外',
  ]
    .filter(Boolean)
    .join('・');

  return (
    <div
      className={cn(
        'relative flex items-center overflow-hidden rounded',
        compact ? 'min-h-[34px]' : 'min-h-[44px]',
        compact && onOpenMenu && 'cursor-pointer',
        isNext && 'outline outline-1 outline-white/25',
      )}
      style={{ background: tone.fill }}
      onClick={
        compact && onOpenMenu
          ? (e) => onOpenMenu(e.currentTarget.getBoundingClientRect())
          : undefined
      }
      role={compact && onOpenMenu ? 'button' : undefined}
      tabIndex={compact && onOpenMenu ? 0 : undefined}
      onKeyDown={
        compact && onOpenMenu
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onOpenMenu(e.currentTarget.getBoundingClientRect());
              }
            }
          : undefined
      }
    >
      <span
        aria-hidden
        className="absolute inset-y-0 left-0 w-[3.5px]"
        style={{ background: tone.bar }}
      />
      <div
        className={cn(
          'flex min-w-0 flex-1 items-center gap-2.5 py-1.5 pl-2.5',
          compact ? 'pr-2' : 'pr-1',
        )}
        style={{ opacity: textOpacity }}
      >
        {compact ? null : (
          <span
            className="w-9 flex-shrink-0 text-[10.5px] font-medium tabular-nums"
            style={{ color: tone.sub }}
          >
            {time}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div
            className="flex min-w-0 items-center text-[10.5px] font-medium"
            style={{ color: tone.title }}
          >
            {task.category ? <CategoryChip name={task.category} className="mr-1" /> : null}
            <span className={cn('truncate', task.status === TaskStatus.Done && 'line-through')}>
              {task.taskName}
            </span>
          </div>
          <div className="truncate text-[9.5px] tabular-nums" style={{ color: tone.sub }}>
            {meta}
          </div>
        </div>
      </div>
      {canStart ? (
        <button
          type="button"
          aria-label={`「${task.taskName}」を開始`}
          onClick={onStart}
          disabled={isStarting}
          className="flex h-11 w-11 flex-shrink-0 items-center justify-center disabled:opacity-50"
          style={{ color: tone.bar }}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden>
            <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="1.6" />
            <path d="M10 8v8l6-4z" fill="currentColor" />
          </svg>
        </button>
      ) : null}
      {onOpenMenu && !compact ? (
        <button
          type="button"
          aria-label={`「${task.taskName}」の操作`}
          onClick={(e) => onOpenMenu(e.currentTarget.getBoundingClientRect())}
          className="flex h-11 w-9 flex-shrink-0 items-center justify-center"
          style={{ color: tone.sub }}
        >
          <MoreHorizontal className="h-4 w-4" />
        </button>
      ) : null}
    </div>
  );
}
