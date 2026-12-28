import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { DashboardPage } from './DashboardPage';
import { FocusPage } from './FocusPage';

afterEach(() => vi.unstubAllGlobals());

function show(page: 'dashboard' | 'focus') {
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter>{page === 'dashboard' ? <DashboardPage /> : <FocusPage />}</MemoryRouter>
  </QueryClientProvider>);
}

it('opens the canonical status and sprint views from the account summary', async () => {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url.endsWith('/dashboard')) return Response.json({
      activeTasks: 3, completedTasks: 1, totalTasks: 4, byStatus: { IN_PROGRESS: 3, DONE: 1 },
    });
    if (url.endsWith('/sprints')) return Response.json([{
      id: 11, name: 'Delivery', state: 'ACTIVE', startDate: '2026-11-10', endDate: '2026-11-30',
      taskIds: [4, 5], completedTaskIds: [4], carriedTaskIds: [], focusMinutes: 21,
    }]);
    throw Error(url);
  }));
  show('dashboard');
  expect(await screen.findByRole('link', { name: /In progress\s*3/ })).toHaveAttribute('href', '/tasks/board?status=IN_PROGRESS');
  expect(await screen.findByRole('link', { name: 'Open sprint board' })).toHaveAttribute('href', '/tasks/board?sprint=11');
  expect(screen.getByText('1 of 2 finished · 1 remaining')).toBeVisible();
});

it('starts a session for a search result without fetching the full task list', async () => {
  const user = userEvent.setup();
  const starts: unknown[] = [];
  let started = false;
  const request = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.includes('/search?')) return Response.json({ items: [{ type: 'TASK', id: 7, title: 'Ship beta' }] });
    const session = { id: 1, taskId: 7, taskTitle: 'Ship beta', status: 'RUNNING' };
    if (url.endsWith('/active')) return started ? Response.json(session) : new Response(null, { status: 204 });
    if (url.includes('/analytics?')) return Response.json({ sessionCount: 0 });
    if (url.includes('/focus-sessions?')) return Response.json([]);
    if (url.endsWith('/focus-sessions') && init?.method === 'POST') {
      starts.push(JSON.parse(String(init.body)));
      started = true;
      return Response.json(session, { status: 201 });
    }
    throw new Error(url);
  });
  vi.stubGlobal('fetch', request);
  show('focus');
  await user.type(await screen.findByLabelText('Find a focus task'), 'Ship');
  await user.click(await screen.findByRole('button', { name: 'Start focus on Ship beta' }));
  await waitFor(() => expect(starts).toEqual([{ taskId: 7 }]));
  expect(await screen.findByRole('heading', { name: 'Ship beta' })).toBeVisible();
  expect(request.mock.calls.every(([url]) => !url.includes('/tasks'))).toBe(true);
});
