import { CollapsibleSection } from '@/components/ui/collapsible-section';
import { CategoryManager } from '@/features/tasks/components/CategoryManager';
import { RoutineManager } from '@/features/routines/components/RoutineManager';
import { AccountSection } from '@/features/auth/components/AccountSection';
import { ReportSettingsManager } from '@/features/reports/components/ReportSettingsManager';

export function SettingsRoute() {
  return (
    <div className="space-y-3 p-4 md:mx-auto md:max-w-[720px]">
      <CollapsibleSection title="案件マスタ">
        <CategoryManager />
      </CollapsibleSection>
      <CollapsibleSection title="ルーチンタスク">
        <RoutineManager />
      </CollapsibleSection>
      <CollapsibleSection title="作業報告書の宛先・保存先">
        <ReportSettingsManager />
      </CollapsibleSection>
      <AccountSection />
    </div>
  );
}
