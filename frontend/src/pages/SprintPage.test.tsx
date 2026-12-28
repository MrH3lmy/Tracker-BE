import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { AuthContext, useAuth } from '../authContext';
import { BoardPlanning } from '../components/sprints/BoardPlanning';
import { SprintTasks } from '../components/sprints/SprintTasks';
import { sprintSummary } from '../components/sprints/sprintSummary';
import type { Sprint } from '../components/sprints/useSprints';
import type { TaskRecord } from '../components/tasks/taskTypes';
import { SprintPage } from './SprintPage';

const planned: Sprint = {
  id: 2, name: 'Next release', state: 'PLANNED', startDate: '2027-03-01', endDate: '2027-03-14',
  taskIds: [6], completedTaskIds: [], cancelledTaskIds: [], carriedTaskIds: [], focusMinutes: 0,
};
const active: Sprint = { ...planned, id: 1, name: 'Checkout', state: 'ACTIVE', taskIds: [2, 3], completedTaskIds: [3], focusMinutes: 90 };
const closed: Sprint = {
  ...planned, id: 3, name: 'Launch', state: 'CLOSED', taskIds: [1, 3, 4, 5], completedTaskIds: [3, 5],
  cancelledTaskIds: [4], carriedTaskIds: [1], focusMinutes: 125,
};
const tasks: TaskRecord[] = [
  { id: 1, title: 'Back from launch', priorityScore: 91, status: 'WAITING' },
  { id: 2, title: 'Current work', status: 'IN_PROGRESS' },
  { id: 3, title: 'Finished work', status: 'DONE' },
  { id: 4, title: 'Cancelled work', status: 'CANCELLED' },
  { id: 5, title: 'Finished elsewhere', status: 'DONE' },
  { id: 6, title: 'Planned work', status: 'NOT_STARTED' },
  { id: 7, title: 'Handle escalations', status: 'BACKLOG', important: true, priorityScore: 20 },
];

function setup(content: ReactNode, data: Sprint[] = [planned, closed, active], records = tasks) {
  const list = vi.fn(() => Response.json(data));
  const readTasks = vi.fn(() => Response.json(records));
  const write = vi.fn<(method: string, url: string, body: unknown) => Response>(() => new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input).split('?')[0];
    if (init?.method !== 'GET') return write(init?.method ?? '', url, init?.body ? JSON.parse(String(init.body)) : undefined);
    if (url.endsWith('/api/v1/sprints')) return list();
    if (url.endsWith('/api/v1/tasks')) return readTasks();
    throw new Error('Unexpected URL ' + url);
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><MemoryRouter>{content}</MemoryRouter></QueryClientProvider>);
  return { user: userEvent.setup(), list, write, readTasks };
}

afterEach(() => vi.unstubAllGlobals());

it('keeps only open, unassigned tasks in priority order and ignores historical memberships', async () => {
  const { user } = setup(<SprintPage view="backlog" />);
  const backlog = within(await screen.findByRole('list', { name: 'Backlog tasks' }));
  expect(backlog.getAllByRole('link').map((item) => item.textContent)).toEqual(['Handle escalations', 'Back from launch']);
  await user.selectOptions(screen.getByLabelText('Filter planning tasks'), 'important');
  expect(screen.queryByText('Back from launch')).toBeNull();
  await user.selectOptions(screen.getByLabelText('Filter planning tasks'), '');
  await user.selectOptions(screen.getByLabelText('Sort planning tasks'), 'title');
  expect(within(screen.getByRole('list', { name: 'Backlog tasks' })).getAllByRole('link')[0]).toHaveTextContent('Back from launch');
});

it('shows the complete sprint name on each assignment and preserves native selection', async () => {
  const name = 'Sprint 04 · Private beta and onboarding improvements';
  setup(<SprintPage view="sprints" />, [{ ...active, name }, planned]);
  const list = within(await screen.findByRole('list', { name: 'Assigned tasks' }));
  expect(list.getAllByText(name)).toHaveLength(2);
  expect(list.getByRole('combobox', { name: 'Assign Current work' })).toHaveValue('1');
  expect(list.getByRole('combobox', { name: 'Assign Finished work' })).toBeDisabled();
  expect(screen.getByRole('progressbar', { name: 'Sprint completion' })).toHaveAttribute('aria-valuenow', '50');
});

it('moves tasks to and from open sprints, re-reading canonical assignments after every write', async () => {
  const { user, list, write } = setup(<SprintPage view="backlog" />);
  const select = await screen.findByLabelText('Assign Back from launch');
  expect(within(select).queryByRole('option', { name: /Launch/ })).toBeNull();
  list.mockReturnValueOnce(Response.json([{ ...active, taskIds: [1, 2, 3] }, planned, closed]));
  await user.selectOptions(select, '1');
  await waitFor(() => expect(screen.queryByLabelText('Assign Back from launch')).toBeNull());
  expect(write).toHaveBeenCalledWith('PUT', '/api/v1/sprints/tasks/1', { sprintId: 1 });
  await user.click(screen.getByRole('tab', { name: /Assigned/ }));
  const assigned = screen.getByLabelText('Assign Back from launch');
  expect(assigned).toHaveValue('1');
  await user.selectOptions(assigned, '');
  await waitFor(() => expect(screen.queryByLabelText('Assign Back from launch')).toBeNull());
  expect(write).toHaveBeenLastCalledWith('PUT', '/api/v1/sprints/tasks/1', { sprintId: null });
  expect(list).toHaveBeenCalledTimes(3);
});

it('does not hide a task when its assignment fails', async () => {
  const { user, write } = setup(<SprintPage view="backlog" />);
  write.mockReturnValueOnce(new Response(null, { status: 400 }));
  await user.selectOptions(await screen.findByLabelText('Assign Back from launch'), '2');
  expect(await screen.findByRole('alert')).toHaveTextContent('no longer available');
  expect(screen.getByLabelText('Assign Back from launch')).toHaveValue('');
});

it('pages the task list and searches beyond the visible batch', async () => {
  const { user } = setup(<SprintPage view="backlog" />, [], Array.from({ length: 61 }, (_, index) => ({ id: index + 1, title: 'Task ' + (index + 1) })));
  const list = await screen.findByRole('list', { name: 'Backlog tasks' });
  expect(within(list).getAllByRole('link')).toHaveLength(20);
  await user.click(screen.getByRole('button', { name: 'Next' }));
  expect(within(list).getByText('Task 21')).toBeInTheDocument();
  await user.type(screen.getByRole('searchbox'), '#61');
  expect(screen.getByText('Task 61')).toBeInTheDocument();
  expect(screen.queryByText('Task 21')).toBeNull();
});

it('creates, edits and manually starts a sprint, validating the date range', async () => {
  const { user, write, list } = setup(<SprintPage view="sprints" />, []);
  await user.click(await screen.findByRole('button', { name: 'New sprint' }));
  await user.type(screen.getByLabelText('Sprint name'), ' Next release ');
  fireEvent.change(screen.getByLabelText('Start date'), { target: { value: planned.startDate } });
  fireEvent.change(screen.getByLabelText('End date'), { target: { value: '2027-02-28' } });
  const submit = screen.getByRole('button', { name: 'Create sprint' });
  expect(submit).toBeDisabled();
  fireEvent.change(screen.getByLabelText('End date'), { target: { value: planned.endDate } });
  write.mockReturnValueOnce(Response.json(planned, { status: 201 }));
  list.mockReturnValueOnce(Response.json([planned]));
  await user.click(submit);
  expect(write).toHaveBeenCalledWith('POST', '/api/v1/sprints', { name: planned.name, startDate: planned.startDate, endDate: planned.endDate });
  await user.click(await screen.findByRole('button', { name: 'Edit sprint' }));
  await user.type(screen.getByLabelText('Sprint name'), ' 2');
  const renamed = { ...planned, name: 'Next release 2' };
  list.mockReturnValueOnce(Response.json([renamed]));
  await user.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(write).toHaveBeenLastCalledWith('PUT', '/api/v1/sprints/2', { name: renamed.name, startDate: planned.startDate, endDate: planned.endDate });
  list.mockReturnValueOnce(Response.json([{ ...renamed, state: 'ACTIVE' }]));
  await user.click(await screen.findByRole('button', { name: 'Start sprint' }));
  expect(write).toHaveBeenLastCalledWith('POST', '/api/v1/sprints/2/start', undefined);
  expect(await screen.findByRole('button', { name: 'Close sprint' })).toBeEnabled();
});

it.each([['backlog', null], ['2', 2]])('requires explicit carry-over destination %s before closing', async (choice, carryToSprintId) => {
  const { user, write } = setup(<SprintPage view="sprints" />);
  const select = await screen.findByLabelText('Select sprint');
  await user.selectOptions(select, '2');
  expect(screen.getByRole('button', { name: 'Start sprint' })).toBeDisabled();
  await user.selectOptions(select, '1');
  await user.click(screen.getByRole('button', { name: 'Close sprint' }));
  const close = screen.getByRole('button', { name: 'Confirm close' });
  expect(close).toBeDisabled();
  const destinations = screen.getByLabelText('Move unfinished tasks to');
  expect(within(destinations).getAllByRole('option')).toHaveLength(3);
  await user.selectOptions(destinations, String(choice));
  await user.click(close);
  expect(write).toHaveBeenCalledWith('POST', '/api/v1/sprints/1/close', { carryToSprintId });
});

it('compares distinct outcomes from sprint snapshots without loading live tasks', async () => {
  const { user, readTasks } = setup(<SprintPage view="reports" />);
  const list = await screen.findByRole('list', { name: 'Sprint comparisons' });
  expect(within(list).getAllByRole('listitem')).toHaveLength(3);
  await user.selectOptions(screen.getByLabelText('Filter sprint reports'), 'CLOSED');
  const report = within(screen.getByRole('list', { name: 'Sprint comparisons' }));
  expect(report.getAllByRole('definition').map((item) => item.textContent)).toEqual(['4', '2', '0', '1', '1', '125']);
  expect(readTasks).not.toHaveBeenCalled();
  expect(sprintSummary({ ...closed, taskIds: [1, 1, 2, 3, 4], completedTaskIds: [2, 2, 4], carriedTaskIds: [1, 4, 22] }))
    .toEqual({ planned: 4, finished: 2, cancelled: 0, carried: 1, remaining: 1 });
});

it('switches board modes and closes the filtered backlog before previewing a task', async () => {
  const onPreview = vi.fn();
  const onSprintChange = vi.fn();
  const { user, readTasks } = setup(
    <BoardPlanning tasks={[tasks[0], tasks[1]]} sprintId={null} onPreview={onPreview} onSprintChange={onSprintChange} />,
  );
  const mode = screen.getByLabelText('Board mode');
  await waitFor(() => expect(mode).toBeEnabled());
  expect(within(mode).getAllByRole('option')).toHaveLength(3);
  await user.selectOptions(mode, '1');
  expect(onSprintChange).toHaveBeenCalledWith(1);
  await user.click(screen.getByRole('button', { name: 'Backlog' }));
  const drawer = within(screen.getByRole('dialog'));
  expect(drawer.queryByText('Handle escalations')).toBeNull();
  await user.click(drawer.getByRole('button', { name: 'Back from launch' }));
  expect(onPreview).toHaveBeenCalledWith(1);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(readTasks).not.toHaveBeenCalled();
});

it('restores the drawer controls after opening a card and keeps the board filters independent', async () => {
  const onPreview = vi.fn();
  const records = tasks.map(task => ({ ...task, important: task.id === 2 }));
  const { user } = setup(
    <BoardPlanning tasks={records} sprintId={1} onPreview={onPreview} onSprintChange={vi.fn()} />,
  );
  const trigger = screen.getByRole('button', { name: 'Backlog' });
  await waitFor(() => expect(trigger).toBeEnabled());
  await user.click(trigger);
  await user.click(screen.getByRole('tab', { name: /Sprint tasks/ }));
  await user.type(screen.getByLabelText('Search planning tasks'), '#2');
  await user.selectOptions(screen.getByLabelText('Filter planning tasks'), 'important');
  await user.selectOptions(screen.getByLabelText('Sort planning tasks'), 'due');
  await user.click(screen.getByRole('button', { name: 'Current work' }));
  expect(onPreview).toHaveBeenCalledWith(2);
  await user.click(trigger);
  expect(screen.getByRole('tab', { name: /Sprint tasks/ })).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByLabelText('Search planning tasks')).toHaveValue('#2');
  expect(screen.getByLabelText('Filter planning tasks')).toHaveValue('important');
  expect(screen.getByLabelText('Sort planning tasks')).toHaveValue('due');
  expect(screen.queryByText('Finished work')).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Reset planning view' }));
  expect(screen.getByRole('tab', { name: /Backlog/ })).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByLabelText('Search planning tasks')).toHaveValue('');
  expect(screen.getByLabelText('Filter planning tasks')).toHaveValue('');
  expect(screen.getByLabelText('Sort planning tasks')).toHaveValue('priority');
});

it('keeps each sprint’s choice of planning list and its own search', async () => {
  const { user } = setup(<SprintPage view="sprints" />);
  const select = await screen.findByLabelText('Select sprint');
  await user.selectOptions(select, '1');
  await user.click(screen.getByRole('tab', { name: /Backlog/ }));
  await user.type(screen.getByLabelText('Search planning tasks'), 'launch');
  await user.selectOptions(select, '2');
  expect(screen.getByRole('tab', { name: /Sprint tasks/ })).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByLabelText('Search planning tasks')).toHaveValue('');
  await user.selectOptions(select, '1');
  expect(screen.getByLabelText('Search planning tasks')).toHaveValue('launch');
  expect(screen.getByRole('link', { name: 'Back from launch' })).toBeVisible();
});

function StoredBacklog({ owner }: { owner: number }) {
  const auth = useAuth();
  const { search } = useLocation();
  return (
    <AuthContext.Provider value={{ ...auth, isAuthenticated: true, isLoading: false,
      user: { id: owner, tier: 'FREE', role: 'USER', email: 'demo@example.com' } }}>
      <Link to="/tasks/board?board=1&q=web">First board</Link>
      <Link to="/tasks/board?board=2&q=api">Second board</Link>
      <output data-testid="board-query">{search}</output>
      <SprintTasks tasks={tasks} sprints={[active]} onPreview={vi.fn()} />
    </AuthContext.Provider>
  );
}

it('restores only this account and board after a reload, leaving the board search untouched', async () => {
  const mount = (owner: number) => render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/tasks/board?board=1&q=web']}><StoredBacklog owner={owner} /></MemoryRouter>
    </QueryClientProvider>,
  );
  const user = userEvent.setup();
  const search = () => screen.getByLabelText('Search planning tasks');
  sessionStorage.clear();
  try {
    const first = mount(7);
    await user.type(search(), 'launch');
    expect(screen.getByTestId('board-query')).toHaveTextContent('?board=1&q=web');
    await user.click(screen.getByText('Second board'));
    expect(search()).toHaveValue('');
    await user.click(screen.getByText('First board'));
    expect(search()).toHaveValue('launch');
    first.unmount();
    const other = mount(8);
    expect(search()).toHaveValue('');
    other.unmount();
    const reopened = mount(7);
    expect(search()).toHaveValue('launch');
    reopened.unmount();
    for (const key of Object.keys(sessionStorage)) sessionStorage.setItem(key, '{broken');
    mount(7);
    expect(search()).toHaveValue('');
  } finally {
    sessionStorage.clear();
  }
});

it('returns to the same page after preview, then starts a new search on the first page', async () => {
  const records = Array.from({ length: 23 }, (_, index) => ({ id: 501 + index, title: 'Review ' + (index + 1) }));
  const { user } = setup(
    <BoardPlanning tasks={records} sprintId={null} onPreview={vi.fn()} onSprintChange={vi.fn()} />,
  );
  const button = screen.getByRole('button', { name: 'Backlog' });
  await waitFor(() => expect(button).toBeEnabled());
  await user.click(button);
  await user.click(screen.getByRole('button', { name: 'Next' }));
  await user.click(screen.getByRole('button', { name: 'Review 21' }));
  await user.click(button);
  expect(screen.getByRole('button', { name: 'Review 21' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Review 1' })).toBeNull();
  await user.type(screen.getByLabelText('Search planning tasks'), 'Review');
  expect(screen.getByRole('button', { name: 'Review 1' })).toBeInTheDocument();
});

it('retains controls in this workspace when session storage is blocked', async () => {
  const client = new QueryClient();
  const user = userEvent.setup();
  const blocked = () => { throw new Error('Storage unavailable'); };
  const read = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
  const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
  try {
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/tasks/board?board=1']}><StoredBacklog owner={7} /></MemoryRouter>
      </QueryClientProvider>,
    );
    await user.type(screen.getByLabelText('Search planning tasks'), 'launch');
    await user.click(screen.getByText('Second board'));
    expect(screen.getByLabelText('Search planning tasks')).toHaveValue('');
    await user.click(screen.getByText('First board'));
    expect(screen.getByLabelText('Search planning tasks')).toHaveValue('launch');
  } finally {
    read.mockRestore();
    write.mockRestore();
  }
});
