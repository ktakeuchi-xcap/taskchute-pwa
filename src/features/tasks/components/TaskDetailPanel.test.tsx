// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MeetingCategoryScope, TaskSource, TaskStatus, type Task } from '@/features/tasks/types';

const workloadMutate = vi.fn();
const idle = () => ({ mutate: vi.fn(), isPending: false, error: null });
vi.mock('@/features/tasks/hooks/useTaskMutations', () => ({
  useStartTask: idle,
  useEndTask: idle,
  useUpdateTask: idle,
  useSetMeetingCategory: idle,
  useSetCountsTowardWorkload: () => ({ mutate: workloadMutate, isPending: false, error: null }),
}));
vi.mock('@/features/tasks/hooks/useDeleteWithUndo', () => ({ useDeleteWithUndo: () => vi.fn() }));
vi.mock('@/features/tasks/hooks/useCategories', () => ({
  useCategories: () => ({ data: [] }),
}));
vi.mock('@/features/calendars/useUpdateExternalEvent', () => ({ useUpdateExternalEvent: idle }));
vi.mock('@/features/calendars/useEventDetails', () => ({
  useEventDetails: () => ({ data: null }),
}));

const { TaskDetailPanel } = await import('./TaskDetailPanel');

const meeting: Task = {
  taskId: 't1',
  taskName: '定例',
  category: null,
  estimateMinutes: 30,
  scheduledStartTime: new Date('2026-12-25T01:00:00Z'),
  scheduledEndTime: new Date('2026-12-25T01:30:00Z'),
  actualStartTime: null,
  actualEndTime: null,
  status: TaskStatus.NotStarted,
  calendarEventId: 'abc_20261225T010000Z',
  source: TaskSource.Meeting,
  recurringEventId: 'abc',
  countsTowardWorkload: true,
};

afterEach(() => {
  cleanup();
  workloadMutate.mockClear();
});

describe('TaskDetailPanel — a repeating meeting', () => {
  it('reaches other occurrences only for the one change made right after choosing to', () => {
    render(<TaskDetailPanel task={meeting} onClose={() => {}} />);
    const checkbox = screen.getByRole('checkbox', { name: /工数に計上する/ });

    // Default: this occurrence only.
    fireEvent.click(checkbox);
    expect(workloadMutate).toHaveBeenLastCalledWith(
      expect.objectContaining({ scope: MeetingCategoryScope.This }),
    );

    // Chosen 「すべて」: the next change reaches the series…
    fireEvent.click(screen.getByRole('radio', { name: 'すべて' }));
    fireEvent.click(checkbox);
    expect(workloadMutate).toHaveBeenLastCalledWith(
      expect.objectContaining({ scope: MeetingCategoryScope.All }),
    );
    // …and the choice is back to this occurrence for the one after.
    expect(screen.getByRole('radio', { name: 'この予定' })).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(checkbox);
    expect(workloadMutate).toHaveBeenLastCalledWith(
      expect.objectContaining({ scope: MeetingCategoryScope.This }),
    );
  });
});
