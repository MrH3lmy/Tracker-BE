import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { AnnouncementContext } from '../../announcementContext';
import { TasksPage } from '../../pages/TasksPage';
import { UndoToastContext } from '../../undoToastContext';
import type { TaskRecord } from './taskTypes';

function renderTasks(tasks: TaskRecord[]) {
  const archive = vi.fn(() => [{ id: 80, title: 'Archived work', status: 'CANCELLED' }]);
  vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes('/tasks/archive')) return Response.json(archive());
    return Response.json(url.includes('/api/v1/tasks') ? tasks : []);
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AnnouncementContext.Provider value={{ message: '', announce: vi.fn() }}>
        <UndoToastContext.Provider value={{ showUndo: vi.fn() }}>
          <MemoryRouter initialEntries={['/tasks']}>
            <TasksPage />
          </MemoryRouter>
        </UndoToastContext.Provider>
      </AnnouncementContext.Provider>
    </QueryClientProvider>,
  );
  return archive;
}

afterEach(() => vi.unstubAllGlobals());

it('limits nested rows, preserves parent context and searches beyond the current page', async () => {
  const children = Array.from({ length: 51 }, (_, index) => ({
    id: index + 2, title: `Step ${index + 1}`, parentTaskId: 1,
  }));
  renderTasks([{ id: 1, title: 'Project' }, ...children, { id: 53, title: 'Afterwards' }]);
  const list = await screen.findByRole('list', { name: 'Active task list' });
  const pages = within(screen.getByRole('navigation', { name: 'Task pages' }));
  expect(list.querySelectorAll('li')).toHaveLength(50);
  expect(list).toHaveAccessibleDescription('1–50 of 53');
  expect(within(list).getByText('0/51')).toBeInTheDocument();
  expect(within(list).queryByText('Step 50')).toBeNull();
  expect(pages.getByText('Previous')).toBeDisabled();

  fireEvent.click(pages.getByText('Next'));
  await waitFor(() => expect(list).toHaveFocus());
  expect(list).toHaveAccessibleDescription('51–53 of 53');
  const branch = within(list).getByRole('list', { name: 'Subtasks of Project' });
  expect(within(branch).getAllByRole('link').map((link) => link.textContent)).toEqual(['Step 50', 'Step 51']);
  expect(within(list).getByText('Afterwards')).toBeInTheDocument();
  expect(within(list).queryByText('Step 49')).toBeNull();
  expect(pages.getByText('Next')).toBeDisabled();

  fireEvent.click(pages.getByText('Previous'));
  expect(within(list).getByText('Step 49')).toBeInTheDocument();
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Afterwards' } });
  expect(screen.getByText('Afterwards')).toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent('1 of 53 active tasks shown');
  expect(screen.queryByRole('navigation', { name: 'Task pages' })).toBeNull();
});

it('requests archived tasks and displays their count only when the archive has been opened', async () => {
  const archive = renderTasks([{ id: 1, title: 'Open work' }]);
  await screen.findByText('Open work');
  const tab = screen.getByRole('tab', { name: 'Archived' });
  expect(archive).not.toHaveBeenCalled();

  fireEvent.click(tab);
  expect(await screen.findByText('Archived work')).toBeInTheDocument();
  expect(archive).toHaveBeenCalledTimes(1);
  expect(tab).toHaveAccessibleName('Archived 1');
});
