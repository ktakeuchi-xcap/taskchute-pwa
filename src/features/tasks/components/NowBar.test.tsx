// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { TaskStatus, type Task } from '@/features/tasks/types';

const endMutate = vi.fn();
const endMutateAsync = vi.fn(() => Promise.resolve());
const startMutate = vi.fn();
vi.mock('@/features/tasks/hooks/useTaskMutations', () => ({
  useEndTask: () => ({ mutate: endMutate, mutateAsync: endMutateAsync, isPending: false }),
  useStartTask: () => ({ mutate: startMutate, isPending: false }),
}));

const { NowBar } = await import('./NowBar');

const task = (id: string, name: string, status: TaskStatus): Task => ({
  taskId: id,
  taskName: name,
  category: null,
  estimateMinutes: 30,
  scheduledStartTime: new Date(),
  scheduledEndTime: new Date(),
  actualStartTime: status === TaskStatus.InProgress ? new Date() : null,
  actualEndTime: null,
  status,
  calendarEventId: '',
  source: null,
  recurringEventId: null,
  countsTowardWorkload: true,
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('NowBar', () => {
  it('ends the running task and starts the next with one press, nothing to open first', async () => {
    const running = task('a', '資料作成', TaskStatus.InProgress);
    const next = task('b', 'レビュー', TaskStatus.NotStarted);
    render(
      <NowBar
        currentTasks={[running]}
        currentMeeting={null}
        next={next}
        nextManual={next}
        allDone={false}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '終了して次を開始：レビュー' }));
    await waitFor(() => expect(startMutate).toHaveBeenCalledWith('b'));
    expect(endMutateAsync).toHaveBeenCalledWith('a');

    fireEvent.click(screen.getByRole('button', { name: '終了' }));
    expect(endMutate).toHaveBeenCalledWith('a');
  });

  it('starts the next task with one press when nothing is running', () => {
    const next = task('b', 'レビュー', TaskStatus.NotStarted);
    render(
      <NowBar
        currentTasks={[]}
        currentMeeting={null}
        next={next}
        nextManual={next}
        allDone={false}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '開始' }));
    expect(startMutate).toHaveBeenCalledWith('b');
  });
});

describe('NowBar — elapsed against the estimate', () => {
  it('shows both in the same mm:ss form', () => {
    const running = { ...task('a', '資料作成', TaskStatus.InProgress), estimateMinutes: 60 };
    running.actualStartTime = new Date(Date.now() - (13 * 60 + 38) * 1000);
    render(
      <NowBar
        currentTasks={[running]}
        currentMeeting={null}
        next={null}
        nextManual={null}
        allDone={false}
      />,
    );
    expect(screen.getByLabelText(/^経過/).textContent).toBe('13:38/60:00');
  });
});
