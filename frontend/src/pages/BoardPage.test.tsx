import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BoardPage } from './BoardPage';
import { AnnouncementContext } from '../announcementContext';
import type { TaskRecord } from '../components/tasks/taskTypes';
import { UndoToastContext } from '../undoToastContext';

const COLUMNS = [
  { id: 1, name: 'To do', status: 'NOT_STARTED', position: 0 },
  { id: 2, name: 'In progress', status: 'IN_PROGRESS', position: 1 },
  { id: 3, name: 'Done', status: 'DONE', position: 2 },
];

const TASKS: TaskRecord[] = [
  {
    id: 10,
    title: 'Renew the production TLS certificate before the October audit',
    boardColumnId: 1,
    position: 0,
    status: 'NOT_STARTED',
    priorityScore: 88,
    area: 'WORK',
    // Backend truth: blocked and ready are independent axes.
    blocked: true,
    ready: false,
    blockers: [{ id: 11, title: 'Get finance approval', status: 'IN_PROGRESS' }],
  },
  {
    id: 12,
    title: 'Write the migration runbook',
    boardColumnId: 2,
    position: 0,
    status: 'IN_PROGRESS',
    area: 'WORK',
    blocked: false,
    ready: true,
  },
  {
    id: 13,
    title: 'Morning mobility routine',
    boardColumnId: 1,
    position: 1,
    status: 'NOT_STARTED',
    area: 'HEALTH',
    blocked: false,
    ready: true,
  },
];

const moveCalls: { url: string; body: unknown }[] = [];

function mockFetch(tasks = TASKS, columns = COLUMNS) {
  moveCalls.length = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const json = (data: unknown) =>
        Promise.resolve(new Response(JSON.stringify(data), { status: 200, headers: { 'Content-Type': 'application/json' } }));

      if (url.endsWith('/favorites')) return json([]);
      if (url.endsWith('/sprints')) return json([
        { id: 6, name: 'Launch', state: 'PLANNED', startDate: '2027-01-02', endDate: '2027-01-15',
          taskIds: [10, 13], completedTaskIds: [], carriedTaskIds: [], focusMinutes: 0 },
      ]);
      if (url.endsWith('/board-lanes')) return json([{ taskId: 10, epic: 'Shipping', category: null }]);
      if (init?.method === 'POST' && url.includes('/board-lanes/')) {
        moveCalls.push({ url, body: JSON.parse(String(init.body)) });
        return json(tasks[0]);
      }
      if (url.includes('/board-columns')) return json(columns);
      if (url.endsWith('/boards')) return json([
        { id: 8, name: 'Release', projectIds: [7, 9], favorite: true,
          columns: [{ status: 'IN_PROGRESS', name: 'Building' }, { status: 'NOT_STARTED', name: 'Queue' }, { status: 'DONE', name: 'Done' }] },
        { id: 12, name: 'Pipeline', projectIds: [7, 9], favorite: true,
          columns: [{ status: 'IN_PROGRESS', name: 'Delivery', additionalStatuses: ['NOT_STARTED'], wipLimit: 2 }] },
        { id: 11, name: 'At capacity', projectIds: [7, 9], favorite: false,
          columns: [{ status: 'IN_PROGRESS', name: 'Building', wipLimit: 1 }] },
        { id: 9, name: 'Retired project', projectIds: [50], favorite: false, columns: [] },
      ]);
      if (url.includes('/projects')) return json([{ id: 7, name: 'Widgets' }, { id: 9, name: 'Shop' }]);
      if (init?.method === 'GET' && /\/tasks\/\d+$/.test(url)) {
        return json(tasks.find((task) => url.endsWith('/' + task.id)));
      }
      if (init?.method === 'PATCH' && /\/tasks\/\d+\/move/.test(url)) {
        moveCalls.push({ url, body: init.body ? JSON.parse(String(init.body)) : null });
        return json({});
      }
      if (url.includes('/tasks')) return json(tasks);
      return Promise.reject(new Error(`unmocked: ${url}`));
    }),
  );
}

/** Desktop by default; pass false to exercise the single-column mobile board. */
function setViewport(multiColumn: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: query.includes('768') ? multiColumn : false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  );
}

/**
 * Surfaces the live URL, and offers a real history Back, so both halves of the
 * deep-linking contract can be asserted: what the URL says, and whether Back
 * actually restores the previous board state.
 */
function LocationProbe() {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <span data-testid="location">{`${location.pathname}${location.search}`}</span>
      <button type="button" onClick={() => navigate(-1)}>
        history back
      </button>
    </>
  );
}

function renderBoard(
  options: { multiColumn?: boolean; entry?: string; entries?: string[]; tasks?: TaskRecord[]; columns?: typeof COLUMNS } = {},
) {
  const { multiColumn = true, entry = '/tasks/board', entries = [entry] } = options;
  mockFetch(options.tasks, options.columns);
  setViewport(multiColumn);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <AnnouncementContext.Provider value={{ message: '', announce: () => {} }}>
        <UndoToastContext.Provider value={{ showUndo: () => {} }}>
          <MemoryRouter initialEntries={entries} initialIndex={entries.length - 1}>
            <LocationProbe />
            <Routes>
              <Route path="/tasks/board" element={<BoardPage />} />
              <Route path="/tasks/:id" element={<p>Task detail page</p>} />
            </Routes>
          </MemoryRouter>
        </UndoToastContext.Provider>
      </AnnouncementContext.Provider>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('BoardPage - named project boards', () => {
  const tasks = [
    { ...TASKS[0], title: 'Ship widget #release', projectId: 7, important: true },
    { ...TASKS[1], title: 'Update listing', projectId: 9 },
    { ...TASKS[2], title: 'Other project', projectId: 18 },
    { ...TASKS[0], id: 14, title: 'Personal reminder' },
  ];

  it('groups two statuses once and makes work from a removed column recoverable', async () => {
    const user = userEvent.setup();
    const done = { ...tasks[0], id: 32, boardColumnId: 3, status: 'DONE' as const, title: 'Finished' };
    renderBoard({ entry: '/tasks/board?board=12', tasks: [...tasks, done] });
    const group = await screen.findByRole('region', { name: 'Delivery column, 2 tasks' });
    expect(within(group).getByText('Not started')).toBeInTheDocument();
    expect(within(group).getByText('In progress')).toBeInTheDocument();
    expect(within(group).getByText('Drop to set In progress')).toBeInTheDocument();
    expect(within(group).getByText('Full 2/2')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Unmapped column, 1 task' })).toHaveTextContent('Finished');
    expect(screen.getAllByRole('article')).toHaveLength(3);
    await user.click(screen.getByRole('button', { name: /Move "Finished"/ }));
    expect(await screen.findByRole('menuitem', { name: /Delivery · Not started/ })).toHaveAttribute('aria-disabled', 'true');
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: /Move "Ship widget/ }));
    await user.click(await screen.findByRole('menuitem', { name: /Delivery · In progress/ }));
    await waitFor(() => expect(moveCalls).toHaveLength(1));
    expect(moveCalls[0].body).toEqual({ status: 'IN_PROGRESS', boardColumnId: 2, position: 1 });
  });

  it('opens unmapped tasks directly on mobile without losing the board selection', async () => {
    const user = userEvent.setup();
    const done = { ...tasks[0], id: 32, boardColumnId: 3, status: 'DONE' as const, title: 'Finished' };
    renderBoard({ entry: '/tasks/board?board=12', tasks: [...tasks, done], multiColumn: false });
    await user.click(await screen.findByRole('button', { name: 'Show unmapped tasks' }));
    expect(await screen.findByRole('region', { name: 'Unmapped column, 1 task' })).toHaveTextContent('Finished');
    expect(screen.getByTestId('location')).toHaveTextContent('board=12&column=3');
    expect(screen.queryByRole('button', { name: 'Show unmapped tasks' })).toBeNull();
  });

  it('restores a filtered secondary status in the right mobile swimlane and counts hidden work', async () => {
    renderBoard({ entry: '/tasks/board?board=12&group=PROJECT&status=NOT_STARTED', tasks, multiColumn: false });
    const tab = await screen.findByRole('button', { name: /Delivery.*Drop to set/ });
    expect(tab).toHaveAttribute('aria-current', 'true');
    expect(tab).toHaveTextContent('Full 2/2');
    expect(screen.getByRole('region', { name: 'Widgets, Delivery column, 1 task' })).toHaveTextContent('Ship widget');
    expect(screen.queryByText('Update listing')).toBeNull();
    expect(screen.queryByRole('button', { name: /Unmapped/ })).toBeNull();
  });

  it('intersects sprint membership and project scope and retains grouping through preview', async () => {
    const user = userEvent.setup();
    const entry = '/tasks/board?board=8&sprint=6&group=EPIC';
    renderBoard({ tasks, entry });
    const cell = await screen.findByRole('region', { name: 'Shipping, Queue column, 1 task' });
    expect(screen.queryByText('Update listing')).toBeNull();
    expect(screen.queryByText('Other project')).toBeNull();
    await user.click(within(cell).getByRole('link', { name: tasks[0].title }));
    expect(await screen.findByRole('dialog')).toHaveTextContent('Ship widget');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe(entry));
    await user.click(screen.getByRole('button', { name: 'Shipping, 1 task' }));
    expect(screen.queryByRole('link', { name: tasks[0].title })).toBeNull();
    await user.selectOptions(screen.getByLabelText('Board mode'), '');
    expect(await screen.findByText('Update listing')).toBeVisible();
  });

  it('keeps a missing sprint empty until the user returns to Kanban', async () => {
    const user = userEvent.setup();
    renderBoard({ tasks, entry: '/tasks/board?board=8&sprint=404' });
    const back = await screen.findByRole('button', { name: 'Return to Kanban' });
    expect(screen.queryByText('Update listing')).toBeNull();
    await user.click(back);
    expect(await screen.findByText('Update listing')).toBeVisible();
    expect(screen.queryByText('Other project')).toBeNull();
  });

  it('counts filtered-out and out-of-sprint work against the limit and disables full targets', async () => {
    const user = userEvent.setup();
    renderBoard({ tasks, entry: '/tasks/board?board=11&project=7&sprint=6&group=PROJECT' });
    expect(await screen.findByLabelText('Building work limit, 1 of 1 across the board')).toHaveTextContent('Full 1/1');
    expect(screen.queryByText('Update listing')).toBeNull();
    await user.click(screen.getByRole('button', { name: /Move "Ship widget/ }));
    expect(await screen.findByRole('menuitem', { name: /Building/ })).toHaveAttribute('aria-disabled', 'true');
    expect(moveCalls).toHaveLength(0);
  });

  it('requires explicit confirmation before a combined column and project move', async () => {
    const user = userEvent.setup();
    renderBoard({ tasks, entry: '/tasks/board?board=8&group=PROJECT' });
    await user.click(await screen.findByRole('button', { name: /Move "Ship widget/ }));
    await user.click(await screen.findByRole('menuitem', { name: /Move across lanes/ }));
    const modal = within(await screen.findByRole('dialog'));
    await user.selectOptions(modal.getByLabelText('Destination column'), '2');
    await user.selectOptions(modal.getByLabelText('Project'), '9');
    expect(moveCalls).toHaveLength(0);
    expect(modal.queryByRole('option', { name: 'Unassigned' })).toBeNull();
    await user.click(modal.getByRole('button', { name: 'Confirm reassignment' }));
    await waitFor(() => expect(moveCalls).toEqual([{
      url: expect.stringMatching(/board-lanes\/10\/move$/),
      body: { boardId: 8, boardColumnId: 2, lane: 'PROJECT', value: '9', position: 1 },
    }]));
  });

  it('bounds mounted rows and cards per cell on high-cardinality boards', async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 30 }, (_, index) => ({
      ...tasks[1], id: index + 50, title: 'Item ' + index, projectId: index < 15 ? 7 : index, position: index,
    }));
    renderBoard({ tasks: many, entry: '/tasks/board?group=PROJECT' });
    const more = await screen.findByRole('button', { name: 'Show more lanes (8 of 18)' });
    expect(screen.getAllByRole('region')).toHaveLength(8 * COLUMNS.length);
    await user.click(more);
    const cell = await screen.findByRole('region', { name: 'Widgets, In progress column, 15 tasks' });
    expect(within(cell).getAllByRole('article')).toHaveLength(3);
    await user.click(within(cell).getByRole('button', { name: /Show more tasks/ }));
    expect(within(cell).getAllByRole('article')).toHaveLength(6);
  });

  it('restores scope, custom column order, filters and the same card after closing a preview', async () => {
    const user = userEvent.setup();
    const entry = '/tasks/board?board=8&project=7&tag=release&priority=important&status=NOT_STARTED';
    renderBoard({ tasks, entry });
    const card = await screen.findByRole('link', { name: tasks[0].title });
    expect(screen.getAllByRole('region')[0]).toHaveAccessibleName('Building column, 0 tasks');
    expect(screen.getByRole('region', { name: 'Queue column, 1 task' })).toContainElement(card);
    expect(screen.getByRole('region', { name: 'Done column, 0 tasks' })).toBeVisible();
    expect(screen.queryByText('Other project')).toBeNull();
    await user.click(card);
    expect(await screen.findByRole('dialog')).toHaveTextContent('Ship widget');
    expect(screen.getByTestId('location')).toHaveTextContent(entry + '&card=10');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByTestId('location').textContent).toBe(entry);
    await user.click(screen.getByRole('button', { name: 'Clear board filters' }));
    expect(screen.getByTestId('location').textContent).toBe('/tasks/board?board=8');
    expect(screen.getByText('Update listing')).toBeVisible();
    expect(screen.queryByText('Other project')).toBeNull();
    expect(screen.queryByText('Personal reminder')).toBeNull();
  });

  it('never substitutes all tasks when a saved board is missing or inaccessible', async () => {
    renderBoard({ tasks, entry: '/tasks/board?board=12345' });
    expect(await screen.findByText('Board unavailable')).toBeVisible();
    expect(screen.queryByText('Personal reminder')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Open all tasks' }));
    expect(await screen.findByText('Personal reminder')).toBeVisible();
  });

  it('keeps a deleted project scope empty and explains how to recover it', async () => {
    renderBoard({ tasks, entry: '/tasks/board?board=9' });
    await screen.findByText(/A project is unavailable/);
    expect(screen.getByRole('status', { name: 'Board contents' })).toHaveTextContent('0 tasks');
    expect(screen.queryByText('Other project')).toBeNull();
  });

  it('appends after out-of-scope cards and uses the canonical destination ID for a renamed column', async () => {
    const user = userEvent.setup();
    const external = { ...TASKS[1], id: 71, title: 'Hidden card', projectId: 18 };
    renderBoard({ tasks: [...tasks, external], entry: '/tasks/board?board=8' });
    await user.click(await screen.findByRole('button', { name: /Move "Ship widget/ }));
    await user.click(await screen.findByRole('menuitem', { name: /Building/ }));
    await waitFor(() => expect(moveCalls).toHaveLength(1));
    expect(moveCalls[0].body).toEqual({ status: 'IN_PROGRESS', boardColumnId: 2, position: 2 });
  });
});

describe('BoardPage - large columns', () => {
  const work = Array.from({ length: 103 }, (_, position) => ({
    id: position + 100,
    title: `Work item ${position + 1}`,
    area: 'WORK',
    boardColumnId: 1,
    position,
    blocked: position === 102,
  }));

  const sevenColumns = COLUMNS.concat(['BACKLOG', 'WAITING', 'BLOCKED', 'CANCELLED'].map((status, i) => ({
    id: i + 4, name: status, status, position: i + 3,
  })));

  it('shares the first render across seven columns and focuses the first newly revealed card', async () => {
    renderBoard({ columns: sevenColumns, tasks: work });
    const todo = await screen.findByRole('region', { name: 'To do column, 103 tasks' });
    expect(todo.querySelectorAll('article')).toHaveLength(21);
    fireEvent.click(within(todo).getByText('Show more (21 of 103)'));
    expect(todo.querySelectorAll('article')).toHaveLength(71);
    expect(within(todo).getByTitle('Work item 22').closest('a')).toHaveFocus();
  });

  it('keeps the full first batch on phones with only one mounted column', async () => {
    renderBoard({ columns: sevenColumns, tasks: work, multiColumn: false });
    const todo = await screen.findByRole('region', { name: 'To do column, 103 tasks' });
    expect(todo.querySelectorAll('article')).toHaveLength(50);
  });

  it('reveals sorted batches of 50 independently, counts hidden blockers and resets after a focus change', async () => {
    const other = work.slice(0, 51).map((task) => ({
      ...task, id: task.id + 200, boardColumnId: 2, title: `Training ${task.id}`, area: 'HEALTH',
    }));
    renderBoard({ tasks: [...work].reverse().concat(other) });
    const todo = await screen.findByRole('region', { name: 'To do column, 103 tasks' });
    const inProgress = screen.getByRole('region', { name: 'In progress column, 51 tasks' });
    expect(screen.getByRole('status', { name: 'Board contents' })).toHaveTextContent('154 tasks, 1 blocked');
    expect(within(todo).getByText('1 blocked')).toBeInTheDocument();
    expect(todo.querySelectorAll('article')).toHaveLength(50);
    expect(within(todo).getByTitle('Work item 50')).toBeInTheDocument();
    expect(within(todo).queryByTitle('Work item 51')).toBeNull();

    const more = within(todo).getByText('Show more (50 of 103)');
    expect(more).toHaveAccessibleName('Show more tasks in To do, 50 of 103 shown');
    fireEvent.click(more);
    expect(todo.querySelectorAll('article')).toHaveLength(100);
    expect(within(todo).getByTitle('Work item 51').closest('a')).toHaveFocus();
    expect(inProgress.querySelectorAll('article')).toHaveLength(50);
    fireEvent.click(more);
    expect(todo.querySelectorAll('article')).toHaveLength(103);
    expect(within(todo).getByTitle('Work item 101').closest('a')).toHaveFocus();
    expect(more).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Work' }));
    expect(screen.getByRole('region', { name: 'To do column, 103 tasks' }).querySelectorAll('article')).toHaveLength(50);
    expect(screen.getByRole('status', { name: 'Board contents' })).toHaveTextContent('103 tasks, 1 blocked');
  });

  it('appends moves after the full destination even when only its first batch is mounted', async () => {
    const user = userEvent.setup();
    renderBoard({ tasks: [...work, TASKS[1]] });
    const source = await screen.findByRole('region', { name: 'In progress column, 1 task' });
    await user.click(within(source).getByRole('button', { name: /Move "Write the migration runbook"/ }));
    await user.click(await screen.findByRole('menuitem', { name: /To do/ }));
    await waitFor(() => expect(moveCalls).toHaveLength(1));
    expect(moveCalls[0].body).toEqual({ boardColumnId: 1, status: 'NOT_STARTED', position: 103 });
  });
});

describe('BoardPage - movement without dragging (WCAG 2.2 AA, dragging-alternative)', () => {
  it('offers every task a pointer- and keyboard-operable move control', async () => {
    renderBoard();

    const moveButton = await screen.findByRole('button', { name: /Move "Renew the production TLS certificate/ });
    expect(moveButton).toBeInTheDocument();
  });

  it('moves a task to a chosen column through the menu, with no drag involved', async () => {
    const user = userEvent.setup();
    renderBoard();

    await user.click(await screen.findByRole('button', { name: /Move "Renew the production TLS certificate/ }));
    await user.click(await screen.findByRole('menuitem', { name: /In progress/ }));

    await waitFor(() => expect(moveCalls).toHaveLength(1));
    expect(moveCalls[0].url).toContain('/tasks/10/move');
    // Appended to the end of the destination column, which already holds one task.
    expect(moveCalls[0].body).toEqual({ boardColumnId: 2, status: 'IN_PROGRESS', position: 1 });
  });

  it("names the task's current column in the menu and does not offer it as a destination", async () => {
    const user = userEvent.setup();
    renderBoard();

    await user.click(await screen.findByRole('button', { name: /Move "Renew the production TLS certificate/ }));

    const current = await screen.findByRole('menuitem', { name: /To do/ });
    expect(current).toHaveAttribute('aria-current', 'true');
    expect(current).toHaveAttribute('aria-disabled', 'true');
  });

  it('keeps the drag handle as a separate control from the card, not the whole card', async () => {
    renderBoard();

    // The handle names itself and points at the menu alternative.
    const handle = await screen.findByRole('button', { name: /Drag Renew the production TLS certificate/ });
    expect(handle).toBeInTheDocument();
    // The title stays an ordinary link, not swallowed by drag listeners.
    expect(screen.getByRole('link', { name: /Renew the production TLS certificate/ })).toHaveAttribute(
      'href',
      '/tasks/10',
    );
  });
});

describe('BoardPage - backend-authoritative readiness', () => {
  it('shows blocked and ready from the backend flags, never inferred from each other', async () => {
    renderBoard();

    const blockedCard = within(await screen.findByRole('article', { name: /Renew the production TLS certificate/ }));
    expect(blockedCard.getByText('Blocked')).toBeInTheDocument();
    // A blocked task never shows a Ready chip.
    expect(blockedCard.queryByText('Ready')).toBeNull();
    // Nor does an unblocked, ready one: `ready` is never rendered as the negation
    // of `blocked` in a list context.
    const readyCard = within(await screen.findByRole('article', { name: /Write the migration runbook/ }));
    expect(readyCard.queryByText('Ready')).toBeNull();

    // The blocked chip's explanation is one interaction away. The board shows a
    // compact "1 blocker", but the control still names itself in full.
    expect(blockedCard.getByRole('button', { name: /Waiting for 1 task/ })).toBeInTheDocument();
    expect(blockedCard.getByText('1 blocker')).toBeInTheDocument();
  });

  it('aggregates the column and board blocked counts straight from task.blocked', async () => {
    renderBoard();

    // One blocked task out of three across the whole board, in one atomic sentence.
    const summary = await screen.findByRole('status', { name: 'Board contents' });
    await waitFor(() => expect(summary).toHaveTextContent('3 tasks, 1 blocked'));
    // ...and the column that holds it says so in words, not only through the load bar.
    const todoLane = within(await screen.findByRole('region', { name: /To do column/ }));
    expect(todoLane.getByText('1 blocked')).toBeInTheDocument();
  });
});

describe('BoardPage - one atomic live region (contextual-live-badge-updates)', () => {
  it('carries the loading state in the same region rather than a second one', async () => {
    renderBoard();

    // Before the queries resolve there is still exactly one board status region,
    // and it explains what is happening.
    const summary = screen.getByRole('status', { name: 'Board contents' });
    expect(summary).toHaveTextContent('Loading the board.');
    await waitFor(() => expect(summary).toHaveTextContent('3 tasks, 1 blocked'));
  });

  it('does not give each empty column its own competing status region', async () => {
    renderBoard();

    const doneLane = await screen.findByRole('region', { name: /Done column/ });
    // The empty column still explains itself...
    expect(within(doneLane).getByText('Nothing in Done')).toBeInTheDocument();
    // ...but as static content, not as a status region competing with its peers.
    expect(within(doneLane).queryByRole('status')).toBeNull();
    // The board's own atomic summary is the only status region the page owns.
    // (dnd-kit renders one more of its own, outside the board's markup.)
    expect(screen.getByRole('status', { name: 'Board contents' })).toBeInTheDocument();
  });
});

describe('BoardPage - titles stay legible', () => {
  it('renders the full task title rather than clipping it to a single line', async () => {
    renderBoard();

    const title = await screen.findByTitle('Renew the production TLS certificate before the October audit');
    expect(title).toHaveTextContent('Renew the production TLS certificate before the October audit');
  });
});

describe('BoardPage - board state lives in the URL (deep-linking)', () => {
  it('restores the focus filter from the query string on load', async () => {
    renderBoard({ entry: '/tasks/board?focus=training' });

    // Only the Training & Life task survives the filter.
    expect(await screen.findByRole('article', { name: /Morning mobility routine/ })).toBeInTheDocument();
    expect(screen.queryByRole('article', { name: /Write the migration runbook/ })).toBeNull();
  });

  it('writes the focus filter to the query string when it changes', async () => {
    const user = userEvent.setup();
    renderBoard();

    await screen.findByRole('article', { name: /Write the migration runbook/ });
    await user.click(screen.getByRole('tab', { name: 'Work' }));

    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/tasks/board?focus=work'));
    expect(screen.queryByRole('article', { name: /Morning mobility routine/ })).toBeNull();
  });

  it('keeps the default filter out of the URL', async () => {
    const user = userEvent.setup();
    renderBoard({ entry: '/tasks/board?focus=work' });

    await screen.findByRole('article', { name: /Write the migration runbook/ });
    await user.click(screen.getByRole('tab', { name: 'All' }));

    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(/^\/tasks\/board$/));
  });
});

describe('BoardPage - mobile shows one column at a time', () => {
  it('replaces the column rail with a switcher that carries each column\'s blocked count', async () => {
    const user = userEvent.setup();
    renderBoard({ multiColumn: false });

    const switcher = await screen.findByRole('navigation', { name: 'Board column' });
    const todoButton = within(switcher).getByRole('button', { name: /To do/ });
    expect(todoButton).toHaveAttribute('aria-current', 'true');
    // The switcher answers "which column needs attention" without visiting the column.
    expect(todoButton).toHaveTextContent('1 blocked');

    // Only the selected column's region is present.
    expect(screen.getByRole('region', { name: /To do column/ })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /In progress column/ })).toBeNull();

    await user.click(within(switcher).getByRole('button', { name: /In progress/ }));

    expect(await screen.findByRole('region', { name: /In progress column/ })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /To do column/ })).toBeNull();
  });

  it('switches to the first column from a status link, keeps other filters and restores the link on Back', async () => {
    const user = userEvent.setup();
    renderBoard({ multiColumn: false, entry: '/tasks/board?status=DONE&focus=work' });
    const tabs = within(await screen.findByRole('navigation', { name: 'Board column' }));
    expect(tabs.getByRole('button', { name: /Done/ })).toHaveAttribute('aria-current', 'true');
    await user.click(tabs.getByRole('button', { name: /To do/ }));
    expect(await screen.findByRole('region', { name: 'To do column, 1 task' })).toBeVisible();
    expect(screen.getByTestId('location')).toHaveTextContent('/tasks/board?focus=work&column=1');
    await user.click(screen.getByRole('button', { name: 'history back' }));
    expect(await screen.findByRole('region', { name: /Done column/ })).toBeVisible();
    expect(screen.getByTestId('location')).toHaveTextContent('/tasks/board?status=DONE&focus=work');
  });

  it('reveals a mobile search result in another column and still lets the user select an empty tab', async () => {
    const user = userEvent.setup();
    renderBoard({ multiColumn: false, entry: '/tasks/board?column=1' });
    const tabs = within(await screen.findByRole('navigation', { name: 'Board column' }));
    await user.click(screen.getByRole('button', { name: 'Filters' }));
    await user.type(screen.getByRole('searchbox', { name: 'Search board tasks' }), 'runbook');
    await user.keyboard('{Escape}');
    expect(await screen.findByRole('article', { name: /Write the migration runbook/ })).toBeVisible();
    expect(tabs.getByRole('button', { name: /In progress/ })).toHaveAttribute('aria-current', 'true');
    await user.click(tabs.getByRole('button', { name: /To do/ }));
    expect(await screen.findByRole('region', { name: 'To do column, 0 tasks' })).toBeVisible();
    expect(screen.getByTestId('location')).toHaveTextContent('?q=runbook&column=1');
  });

  it('puts the selected column in the URL so back and share both work', async () => {
    const user = userEvent.setup();
    renderBoard({ multiColumn: false });

    const switcher = await screen.findByRole('navigation', { name: 'Board column' });
    await user.click(within(switcher).getByRole('button', { name: /In progress/ }));

    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/tasks/board?column=2'));
  });

  it('opens directly on a column named by the URL', async () => {
    renderBoard({ multiColumn: false, entry: '/tasks/board?column=3' });

    expect(await screen.findByRole('region', { name: /Done column/ })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /To do column/ })).toBeNull();
  });

  it('falls back to the first column when the URL names a column that does not exist', async () => {
    renderBoard({ multiColumn: false, entry: '/tasks/board?column=999' });

    expect(await screen.findByRole('region', { name: /To do column/ })).toBeInTheDocument();
  });
});

describe('BoardPage - history semantics (back-button)', () => {
  it('pushes a history entry per column, so Back returns to the column you came from', async () => {
    const user = userEvent.setup();
    renderBoard({ multiColumn: false });

    const switcher = await screen.findByRole('navigation', { name: 'Board column' });
    await user.click(within(switcher).getByRole('button', { name: /In progress/ }));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/tasks/board?column=2'));

    await user.click(within(switcher).getByRole('button', { name: /Done/ }));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/tasks/board?column=3'));
    expect(await screen.findByRole('region', { name: /Done column/ })).toBeInTheDocument();

    // Back steps to the previous column rather than off the board entirely.
    await user.click(screen.getByRole('button', { name: 'history back' }));

    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/tasks/board?column=2'));
    expect(await screen.findByRole('region', { name: /In progress column/ })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /Done column/ })).toBeNull();
  });

  it('replaces the entry for the focus filter, so Back is not buried under filter toggles', async () => {
    const user = userEvent.setup();
    // Arrive at the board from somewhere, so there is a previous entry that a
    // single Back should reach.
    renderBoard({ entries: ['/tasks/board?column=3', '/tasks/board?column=2'] });

    await screen.findByRole('article', { name: /Write the migration runbook/ });
    await user.click(screen.getByRole('tab', { name: 'Work' }));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/tasks/board?focus=work'));

    await user.click(screen.getByRole('tab', { name: 'Training & Life' }));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/tasks/board?focus=training'));

    // Two filter changes stacked no entries, so a single Back skips straight
    // past both of them to the entry the user actually arrived from.
    await user.click(screen.getByRole('button', { name: 'history back' }));

    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/tasks/board?column=3'));
  });
});

describe('BoardPage - drag lifecycle', () => {
  /** Lifts a card by its handle, past the 6px activation distance. */
  async function startDrag(name: RegExp) {
    const handle = await screen.findByRole('button', { name });
    // dnd-kit's PointerSensor ignores non-primary pointers and non-left buttons.
    fireEvent.pointerDown(handle, { pointerId: 1, isPrimary: true, button: 0, clientX: 0, clientY: 0 });
    // Past the 6px activation distance, so the drag actually starts.
    fireEvent.pointerMove(document, { pointerId: 1, isPrimary: true, clientX: 0, clientY: 40 });
    return handle;
  }

  it('keeps the floating card out of keyboard navigation and the accessibility tree', async () => {
    renderBoard();
    await screen.findByRole('article', { name: /Write the migration runbook/ });

    expect(screen.getAllByRole('article', { name: /Write the migration runbook/ })).toHaveLength(1);

    await startDrag(/Drag Write the migration runbook/);

    const copies = await screen.findAllByText('Write the migration runbook');
    expect(copies).toHaveLength(2);
    expect(copies.filter(copy => copy.closest('[inert][aria-hidden="true"]'))).toHaveLength(1);
    expect(screen.getAllByRole('article', { name: /Write the migration runbook/ })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: /Move "Write the migration runbook"/ })).toHaveLength(1);
  });

  it('tears the overlay down again when the drag is cancelled with Escape', async () => {
    renderBoard();
    await screen.findByRole('article', { name: /Write the migration runbook/ });

    await startDrag(/Drag Write the migration runbook/);
    await waitFor(() =>
      expect(screen.getAllByText('Write the migration runbook')).toHaveLength(2),
    );

    fireEvent.keyDown(document, { key: 'Escape', code: 'Escape' });

    await waitFor(() =>
      expect(screen.getAllByText('Write the migration runbook')).toHaveLength(1),
    );
    // A cancelled drag is not a move.
    expect(moveCalls).toHaveLength(0);
  });
});
