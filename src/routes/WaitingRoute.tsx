import { WaitingTaskList } from '@/features/waiting/components/WaitingTaskList';

export function WaitingRoute() {
  return (
    <div className="space-y-3 p-4">
      <p className="text-[11px] text-muted-foreground">Google ToDo と双方向同期しています</p>
      <WaitingTaskList />
    </div>
  );
}
