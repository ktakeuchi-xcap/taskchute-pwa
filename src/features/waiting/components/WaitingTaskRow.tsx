import { Pencil, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { formatJst } from '@/lib/time/jst';
import type { WaitingTask } from '@/features/waiting/types';

interface WaitingTaskRowProps {
  task: WaitingTask;
  onToggleComplete: (completed: boolean) => void;
  onEdit: () => void;
  onRemove: () => void;
  isPending: boolean;
}

function followUpChip(date: Date | null): { text: string; overdue: boolean } | null {
  if (!date) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const overdue = date.getTime() < today.getTime();
  return {
    overdue,
    text: overdue ? `期限切れ ${formatJst(date, 'M/d')}` : `${formatJst(date, 'M/d')} 確認`,
  };
}

export function WaitingTaskRow({
  task,
  onToggleComplete,
  onEdit,
  onRemove,
  isPending,
}: WaitingTaskRowProps) {
  const chip = followUpChip(task.followUpDate);
  return (
    <Card className={cn('px-3 py-2', task.completed && 'opacity-60')}>
      <div className="flex items-start gap-3">
        <input
          type="checkbox"
          checked={task.completed}
          onChange={(e) => onToggleComplete(e.target.checked)}
          disabled={isPending}
          className="mt-0.5 h-4 w-4 cursor-pointer accent-primary"
          aria-label={task.completed ? '未完了に戻す' : '完了にする'}
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {task.completed ? (
              <Badge variant="done">完了</Badge>
            ) : (
              <Badge variant="wait">WAITING</Badge>
            )}
          </div>
          <div
            className={cn(
              'mt-1 truncate text-[12px] font-medium',
              task.completed && 'line-through',
            )}
          >
            {task.taskName}
          </div>
          <div className="mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5 text-[10.5px] text-muted-foreground">
            {task.waitingFor ? <span>依頼先: {task.waitingFor}</span> : null}
            <span>依頼日: {formatJst(task.delegatedDate, 'M/d')}</span>
          </div>
        </div>
        <div className="flex flex-col items-end gap-1">
          {chip && !task.completed ? (
            <span
              className={cn(
                'rounded-[4px] px-1.5 py-px text-[10px] font-medium',
                chip.overdue ? 'bg-[#5a2a26] text-[#f6c4bf]' : 'bg-[#594a1f] text-[#fdf3d6]',
              )}
            >
              {chip.text}
            </span>
          ) : null}
          <div className="flex items-center">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-muted-foreground hover:text-foreground"
              onClick={onEdit}
              aria-label="編集"
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            <button
              type="button"
              onClick={onRemove}
              disabled={isPending}
              className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label="削除"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </Card>
  );
}
