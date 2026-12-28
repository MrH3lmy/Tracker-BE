import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { AnnouncementContext } from '../announcementContext';
import { UndoToastContext } from '../undoToastContext';
import { todayDateOnlyKey } from '../lib/dateOnly';
import { DashboardPage } from './DashboardPage';
import { TasksPage } from './TasksPage';

afterEach(() => vi.unstubAllGlobals());

function renderDashboard() {
  const request = vi.fn(async (url: string) => {
    if (url.endsWith('/dashboard')) return Response.json({
      activeTasks: 3, completedTasks: 1, totalTasks: 4, overdueTasks: 1, dueToday: 1,
      byStatus: { IN_PROGRESS: 2, BLOCKED: 1, DONE: 1 },
    });
    if (url.includes('/api/v1/tasks')) return Response.json([
      { id: 1, title: 'Missed deadline', overdue: true, status: 'IN_PROGRESS', dueDate: '2020-01-02' },
      { id: 2, title: 'Ship today', status: 'IN_PROGRESS', dueDate: todayDateOnlyKey() },
      { id: 3, title: 'Review proposal', status: 'BLOCKED' },
      { id: 4, title: 'Already done', status: 'DONE', overdue: true, dueDate: '2020-01-01' },
    ]);
    return Response.json([]);
  });
  vi.stubGlobal('fetch', request);
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AnnouncementContext.Provider value={{ message: '', announce: vi.fn() }}>
        <UndoToastContext.Provider value={{ showUndo: vi.fn() }}>
          <MemoryRouter initialEntries={['/dashboard']}>
            <Routes>
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/tasks" element={<TasksPage />} />
            </Routes>
          </MemoryRouter>
        </UndoToastContext.Provider>
      </AnnouncementContext.Provider>
    </QueryClientProvider>,
  );
  return request;
}

it.each([
  ['Overdue 1', 'Missed deadline', 'Ship today'],
  ['Due today 1', 'Ship today', 'Missed deadline'],
])('opens the filtered active list from %s without preloading task history', async (metric, expected, hidden) => {
  const user = userEvent.setup();
  const request = renderDashboard();
  const summary = within(await screen.findByRole('region', { name: 'Task summary' }));
  expect(summary.getByRole('link', { name: 'Blocked 1' })).toHaveAttribute('href', '/tasks/board?status=BLOCKED');
  expect(await screen.findByRole('link', { name: 'Plan a sprint' })).toHaveAttribute('href', '/sprints');
  expect(request.mock.calls.map(([url]) => url).sort()).toEqual(['/api/v1/dashboard', '/api/v1/sprints']);
  await user.click(summary.getByRole('link', { name: metric }));
  const tasks = within(await screen.findByRole('list', { name: 'Active task list' }));
  expect(tasks.getByRole('link', { name: expected })).toBeVisible();
  expect(tasks.queryByRole('link', { name: hidden })).toBeNull();
  expect(tasks.queryByRole('link', { name: 'Already done' })).toBeNull();
});
