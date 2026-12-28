import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BrowserRouter, MemoryRouter, parsePath, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { AnnouncementContext } from '../announcementContext';
import { QuickCaptureContext } from '../quickCaptureContext';
import { UndoToastContext } from '../undoToastContext';
import { CalendarPage } from './CalendarPage';
import { CalendarWeekPage } from './CalendarWeekPage';
import { SchedulerPage } from './SchedulerPage';
import { PlanningPage } from './PlanningPage';
import { TasksPage } from './TasksPage';
import { TaskDetailPage } from './TaskDetailPage';
import { SprintPage } from './SprintPage';

const task = { id: 5, title: 'Ship changes', status: 'IN_PROGRESS', area: 'WORK' };
const blocker = { id: 8, title: 'Review patch', status: 'NOT_STARTED' };
const date = '2028-02-29';

function Position() {
  const { pathname, search, hash } = useLocation();
  return <output data-testid="position">{pathname + search + hash}</output>;
}

function setup(entry: string, state?: unknown, browser = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith('/tasks/5/detail')) return Response.json({ task: { ...task, blocked: true, blockers: [blocker] } });
    if (url.endsWith('/tasks/8/detail')) return Response.json({ task: blocker });
    if (url.includes('/calendar/month/tasks?year=2028&month=2')) return Response.json({ [date]: [task] });
    if (url.includes('/scheduler/week?startDate=2028-02-27')) {
      return Response.json({ days: [{ date, scheduled: [{ kind: 'TASK', id: 42, task, startTime: '10:00' }] }] });
    }
    if (url.includes('/scheduler/day?date=')) {
      return Response.json({ scheduled: [], unscheduledTasks: [task], unscheduledHabits: [] });
    }
    if (url.endsWith('/planning/weekly')) return Response.json([{ date, tasks: [task] }]);
    if (url.endsWith('/planning/today')) return Response.json({ dueToday: [task] });
    // The client requests the list in pages even when the result fits in one.
    if (url.split('?')[0].endsWith('/api/v1/tasks')) return Response.json([task, { ...blocker, status: 'DONE' }]);
    return Response.json([]);
  });

  const routes = (
    <>
      <Position />
      <Routes>
        <Route path="/calendar" element={<CalendarPage />} />
        <Route path="/calendar/week" element={<CalendarWeekPage />} />
        <Route path="/calendar/day" element={<SchedulerPage />} />
        <Route path="/calendar/auto-plan" element={<PlanningPage />} />
        <Route path="/tasks" element={<TasksPage />} />
        <Route path="/backlog" element={<SprintPage view="backlog" />} />
        <Route path="/tasks/:id" element={<TaskDetailPage />} />
      </Routes>
    </>
  );
  if (browser) window.history.replaceState(null, '', entry);
  render(
    <QueryClientProvider client={client}>
      <AnnouncementContext.Provider value={{ message: '', announce: vi.fn() }}>
        <UndoToastContext.Provider value={{ showUndo: vi.fn() }}>
          <QuickCaptureContext.Provider value={{ openQuickCapture: vi.fn() }}>
            {browser ? <BrowserRouter>{routes}</BrowserRouter>
              : <MemoryRouter initialEntries={[{ ...parsePath(entry), state }]}>
                {routes}
              </MemoryRouter>}
          </QuickCaptureContext.Provider>
        </UndoToastContext.Provider>
      </AnnouncementContext.Provider>
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

it('opens a task in a different month and returns to that month with the original parameters', async () => {
  const user = setup('/calendar?date=2028-01-31&keep=yes');
  await user.click(screen.getByRole('button', { name: 'Next month' }));
  await user.click(await screen.findByRole('button', { name: /Ship changes/ }));
  expect(screen.getByTestId('position')).toHaveTextContent('/tasks/5');
  await user.click(screen.getByRole('link', { name: 'Back to Calendar' }));
  expect(screen.getByTestId('position')).toHaveTextContent('/calendar?date=2028-02-01&keep=yes');
  expect(await screen.findByRole('button', { name: /Ship changes/ })).toBeInTheDocument();
});

it('retains the week anchor and carries it to Day, where Cancel keeps the focus and next date', async () => {
  const user = setup('/calendar/week/?date=2028-02-22');
  await user.click(screen.getByRole('button', { name: 'Next' }));
  await user.click(await screen.findByRole('button', { name: /Ship changes/ }));
  await user.click(screen.getByRole('link', { name: 'Back to Week' }));
  expect(screen.getByTestId('position')).toHaveTextContent('/calendar/week/?date=' + date);
  await user.click(screen.getByRole('link', { name: 'Day' }));
  await user.click(screen.getByRole('button', { name: 'Next day' }));
  await user.click(screen.getByRole('tab', { name: 'Work' }));
  await user.click(await screen.findByRole('link', { name: task.title }));
  await user.click(await screen.findByRole('button', { name: 'Cancel' }));
  expect(screen.getByTestId('position')).toHaveTextContent('/calendar/day?date=2028-03-01&focus=work');
  expect(screen.getByRole('tab', { name: 'Work' })).toHaveAttribute('aria-selected', 'true');
});

it('returns through a dependency to the weekly plan using the original browser history entry', async () => {
  const user = setup('/calendar/auto-plan?date=' + date, undefined, true);
  await user.click(screen.getByRole('tab', { name: 'Weekly' }));
  await user.click(await screen.findByRole('link', { name: task.title }));
  await user.click(await screen.findByRole('link', { name: /Review patch/ }));
  expect(await screen.findByRole('heading', { name: blocker.title })).toBeInTheDocument();
  await user.click(screen.getByRole('link', { name: 'Back to Auto-plan' }));
  expect(await screen.findByRole('tab', { name: 'Weekly' })).toHaveAttribute('aria-selected', 'true');
  expect(window.location.search).toBe('?date=' + date + '&tab=weekly');
  expect(window.history.state.idx).toBe(0);
});

it('restores the task list scope, sorting and text search', async () => {
  const user = setup('/tasks?q=Review&sort=title');
  await user.click(screen.getByRole('tab', { name: /^Done/ }));
  await user.click(await screen.findByRole('link', { name: blocker.title }));
  await user.click(screen.getByRole('link', { name: 'Back to Tasks' }));
  expect(screen.getByTestId('position')).toHaveTextContent('/tasks?q=Review&sort=title&scope=done');
  expect(screen.getByRole('tab', { name: /^Done/ })).toHaveAttribute('aria-selected', 'true');
  expect(await screen.findByRole('link', { name: blocker.title })).toBeVisible();
});

it('reopens the standalone backlog with its own query and sort after a detail visit', async () => {
  const user = setup('/backlog');
  await user.type(await screen.findByLabelText('Search planning tasks'), '#5');
  await user.selectOptions(screen.getByLabelText('Sort planning tasks'), 'title');
  await user.click(screen.getByRole('link', { name: task.title }));
  await user.click(screen.getByRole('link', { name: 'Back to Backlog' }));
  expect(await screen.findByLabelText('Search planning tasks')).toHaveValue('#5');
  expect(screen.getByLabelText('Sort planning tasks')).toHaveValue('title');
});

it.each([
  null,
  { taskOrigin: { owner: null, depth: 1, path: '//other.example/tasks' } },
  { taskOrigin: { owner: 123, depth: 1, path: '/tasks?q=private' } },
])('uses the task list for direct or unrelated detail entries (%j)', async state => {
  setup('/tasks/5', state);
  expect(screen.getByRole('link', { name: 'All tasks' })).toHaveAttribute('href', '/tasks');
});

it('ignores an impossible date and unknown filter values when changing calendar views', () => {
  setup('/calendar/day?date=2028-02-31&focus=unknown&tab=unknown');
  expect(screen.getByRole('tab', { name: 'All' })).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByRole('link', { name: 'Week' })).toHaveAttribute('href', '/calendar/week');
});
