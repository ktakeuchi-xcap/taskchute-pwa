import { useState } from 'react';
import { TaskRow } from './TaskRow';
import { DraggableTaskRow } from './DraggableTaskRow';
import { TaskActionSheet } from './TaskActionSheet';
import { isAllDayMeeting } from '@/features/tasks/meetingStatus';
import { useStartTask } from '@/features/tasks/hooks/useTaskMutations';
import { TaskSource, type Task } from '@/features/tasks/types';

interface TaskListProps {
  tasks: Task[];
  nextTaskId: string | null;
  emptyMessage?: string;
  /** When true, each row can be dragged (e.g. onto a date in 予定's day strip). */
  draggable?: boolean;
}

/** All-day meetings float to the top; everything else keeps its given order. */
function sortForDisplay(tasks: Task[]): Task[] {
  return [...tasks].sort((a, b) => Number(isAllDayMeeting(b)) - Number(isAllDayMeeting(a)));
}

export function TaskList({
  tasks,
  nextTaskId,
  emptyMessage = '本日のタスクはまだありません',
  draggable = false,
}: TaskListProps) {
  const [menu, setMenu] = useState<{ taskId: string; anchor: DOMRect } | null>(null);
  const startMutation = useStartTask();
  const menuTask = tasks.find((t) => t.taskId === menu?.taskId) ?? null;

  if (tasks.length === 0) {
    return (
      <div className="rounded-md border border-dashed border-border px-4 py-6 text-center text-[12px] text-muted-foreground">
        {emptyMessage}
      </div>
    );
  }
  return (
    <>
      <div className="space-y-[2.5px]">
        {sortForDisplay(tasks).map((task) => {
          const rowProps = {
            task,
            isNext: task.taskId === nextTaskId,
            onStart: () => startMutation.mutate(task.taskId),
            isStarting: startMutation.isPending,
            onOpenMenu: (anchor: DOMRect) => setMenu({ taskId: task.taskId, anchor }),
          };
          return draggable && task.source !== TaskSource.Meeting ? (
            <DraggableTaskRow key={task.taskId} {...rowProps} />
          ) : (
            <TaskRow key={task.taskId} {...rowProps} />
          );
        })}
      </div>
      <TaskActionSheet
        task={menuTask}
        anchor={menu?.anchor ?? null}
        onClose={() => setMenu(null)}
      />
    </>
  );
}
