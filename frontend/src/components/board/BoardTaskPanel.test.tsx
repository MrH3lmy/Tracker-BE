import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TaskRecord } from '../tasks/taskTypes';
import { BoardTaskPanel } from './BoardTaskPanel';

const task: TaskRecord = {
  id: 42, title: 'Review contract', description: 'Check the renewal date.', status: 'IN_PROGRESS',
  projectId: 8, boardColumnId: 3, position: 120, parentTaskId: 15,
  startDate: '2027-01-02', dueDate: '2027-01-14', important: false, priorityScore: 92,
  estimatedMinutes: 90, actualMinutes: 20, riskLevel: 'HIGH', riskReason: 'Fixed deadline',
  area: 'WORK', track: 'Commercial', phase: 'Review', effort: 'MEDIUM',
  blocked: true, ready: false, blockers: [{ id: 19, title: 'Get legal sign-off', status: 'WAITING' }],
  dependencyIds: [19, 21], blockingTaskIds: [53],
  recurrence: { frequency: 'WEEKLY', interval: 2, daysOfWeek: ['MONDAY'] },
};

function setup(first: Response = Response.json(task)) {
  const get = vi.fn<() => Response | Promise<Response>>(() => Response.json(task)).mockReturnValueOnce(first);
  const put = vi.fn((body: Partial<TaskRecord>) => Response.json({ ...task, ...body, dependencyIds: task.dependencyIds }));
  vi.stubGlobal('fetch', async (url: RequestInfo | URL, init?: RequestInit) => {
    if (!String(url).endsWith('/api/v1/tasks/42')) throw new Error(`Unexpected URL ${url}`);
    return init?.method === 'PUT' ? put(JSON.parse(String(init.body))) : get();
  });
  const onClose = vi.fn();
  const onSaved = vi.fn();
  const user = userEvent.setup();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  function PreviewRoute() {
    const { search } = useLocation();
    return new URLSearchParams(search).has('card') ? (
      <BoardTaskPanel task={{ id: task.id, title: 'Cached title', projectId: 8 }} projectName="Procurement"
        onClose={onClose} onSaved={onSaved} />
    ) : <p>Board view</p>;
  }
  const router = createMemoryRouter([{ path: '*', element: <PreviewRoute /> }], {
    initialEntries: ['/tasks/board?focus=work', '/tasks/board?focus=work&card=42', '/today'],
    initialIndex: 1,
  });
  const { unmount } = render(
    <QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider>,
  );
  const edit = async () => {
    const button = await screen.findByRole('button', { name: 'Edit task' });
    await waitFor(() => expect(button).toBeEnabled());
    await user.click(button);
    return screen.getByRole('textbox', { name: 'Title' });
  };
  return { edit, get, put, onClose, onSaved, user, unmount, router };
}

afterEach(() => vi.unstubAllGlobals());

describe('BoardTaskPanel', () => {
  it('previews the full task, shows workflow status separately from active blockers, and closes with Escape', async () => {
    const { user, onClose } = setup();
    const panel = within(await screen.findByRole('dialog', { name: 'Task #42' }));
    expect(await panel.findByRole('heading', { name: task.title })).toBeInTheDocument();
    expect(panel.getByText('Procurement')).toBeInTheDocument();
    expect(panel.getByText('In progress')).toBeInTheDocument();
    expect(panel.getByText('Blocked')).toBeInTheDocument();
    expect(panel.getByText('Score 92')).toBeInTheDocument();
    expect(panel.getByText(/Jan 14, 2027/)).toBeInTheDocument();
    expect(panel.getByText('1h 30m')).toBeInTheDocument();
    expect(panel.getByText('20m')).toBeInTheDocument();
    expect(panel.getByRole('link', { name: /Get legal sign-off/ })).toHaveAttribute('href', '/tasks/19');
    expect(panel.getByRole('link', { name: '#21' })).toHaveAttribute('href', '/tasks/21');
    expect(panel.getByRole('link', { name: '#53' })).toHaveAttribute('href', '/tasks/53');
    expect(panel.getByRole('link', { name: 'Open full task' })).toHaveAttribute('href', '/tasks/42');
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('does not interrupt navigation before changes or after reverting the draft', async () => {
    const { router, edit } = setup();
    const title = await edit();
    const unload = () => window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
    expect(unload()).toBe(true);
    fireEvent.change(title, { target: { value: 'Temporary title' } });
    expect(unload()).toBe(false);
    fireEvent.change(title, { target: { value: task.title } });
    expect(unload()).toBe(true);
    await act(() => router.navigate(-1));
    expect(await screen.findByText('Board view')).toBeInTheDocument();
  });

  it('keeps the draft on Back, prompts on refresh, and replays the original Back after discard', async () => {
    const { router, edit, user, put } = setup();
    const title = await edit();
    fireEvent.change(title, { target: { value: 'Negotiated contract' } });
    const unload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(true);
    await act(() => router.navigate(-1));
    expect(await screen.findByRole('dialog', { name: 'Discard changes?' })).toBeInTheDocument();
    expect(router.state.location.search).toBe('?focus=work&card=42');
    await user.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(title).toHaveValue('Negotiated contract');
    await act(() => router.navigate(-1));
    await user.click(await screen.findByRole('button', { name: 'Discard' }));
    expect(await screen.findByText('Board view')).toBeInTheDocument();
    expect(router.state.location.search).toBe('?focus=work');
    expect(put).not.toHaveBeenCalled();
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true);
    await act(() => router.navigate(1));
    expect(await screen.findByRole('heading', { name: task.title })).toBeInTheDocument();
  });

  it('cancels Forward on Escape and lets a successful save return to the board without another prompt', async () => {
    const { router, edit, user, onSaved } = setup();
    onSaved.mockImplementation(() => { void router.navigate(-1); });
    const title = await edit();
    fireEvent.change(title, { target: { value: 'Updated contract' } });
    await act(() => router.navigate(1));
    await screen.findByRole('dialog', { name: 'Discard changes?' });
    await user.keyboard('{Escape}');
    expect(title).toHaveValue('Updated contract');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Board view')).toBeInTheDocument();
    expect(router.state.location.search).toBe('?focus=work');
    expect(onSaved).toHaveBeenCalledOnce();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('allows immediate Back when all edits have been reverted', async () => {
    const { router, edit } = setup();
    const title = await edit();
    fireEvent.change(title, { target: { value: 'Another title' } });
    fireEvent.change(title, { target: { value: task.title } });
    await act(() => router.navigate(-1));
    expect(await screen.findByText('Board view')).toBeInTheDocument();
  });

  it('merges edits into fresh details, preserving remote moves and unrelated fields without replacing dependency links', async () => {
    const { get, edit, put, user, onSaved } = setup();
    const title = await edit();
    expect(title).toHaveValue(task.title);
    get.mockReturnValueOnce(Response.json({ ...task, boardColumnId: 5, position: 240, actualMinutes: 35, status: 'NOT_STARTED' }));
    fireEvent.change(title, { target: { value: 'Review final contract' } });
    await user.clear(screen.getByLabelText('Description'));
    fireEvent.change(screen.getByLabelText('Due date'), { target: { value: '2027-01-12' } });
    await user.click(screen.getByLabelText('Important'));
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    expect(get).toHaveBeenCalledTimes(2);
    expect(put).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      title: 'Review final contract', description: null, dueDate: '2027-01-12', important: true,
      status: 'NOT_STARTED', boardColumnId: 5, position: 240, actualMinutes: 35, estimatedMinutes: 90,
      riskLevel: 'HIGH', riskReason: task.riskReason, parentTaskId: 15, track: task.track, phase: task.phase,
      recurrence: task.recurrence, dependencyIds: null,
    }));
    expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ id: 42, title: 'Review final contract', projectId: 8 }));
  });

  it('rejects conflicting field edits and preserves the draft until cancelled', async () => {
    const { get, edit, put, user, onSaved } = setup();
    const title = await edit();
    get.mockReturnValue(Response.json({ ...task, title: 'Edited on another device' }));
    fireEvent.change(title, { target: { value: 'My draft' } });
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('changed elsewhere');
    expect(title).toHaveValue('My draft');
    expect(put).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByText('Edited on another device')).toBeInTheDocument();
  });

  it('does not submit twice or write cached values when navigation interrupts the pre-save read', async () => {
    const { edit, get, put, onSaved, unmount } = setup();
    const title = await edit();
    fireEvent.change(title, { target: { value: 'Draft before navigation' } });
    let finish!: (response: Response) => void;
    get.mockReturnValueOnce(new Promise<Response>((resolve) => { finish = resolve; }));
    const form = title.closest('form')!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();
    expect(get).toHaveBeenCalledTimes(2);
    unmount();
    await act(async () => { finish(Response.json(task)); });
    expect(put).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('keeps the card readable and blocks editing until a failed detail request is retried', async () => {
    const { user, put } = setup(new Response(null, { status: 503 }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Editing is unavailable');
    expect(screen.getByText('Cached title')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit task' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText(task.title)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit task' })).toBeEnabled();
    expect(put).not.toHaveBeenCalled();
  });

  it('does not write a partial task or report an unsuccessful save as successful', async () => {
    const { get, put, edit, user, onSaved, onClose } = setup();
    const title = await edit();
    fireEvent.change(title, { target: { value: 'New contract' } });
    get.mockReturnValueOnce(Response.json({ id: task.id, title: task.title }));
    const save = screen.getByRole('button', { name: 'Save changes' });
    await user.click(save);
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not check');
    expect(put).not.toHaveBeenCalled();
    put.mockReturnValueOnce(new Response(null, { status: 500 }));
    await user.click(save);
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Could not confirm'));
    expect(title).toHaveValue('New contract');
    expect(onSaved).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('validates titles and date order and asks before discarding edits on Escape', async () => {
    const { edit, user, onClose, put } = setup();
    const title = await edit();
    fireEvent.change(title, { target: { value: '   ' } });
    const save = screen.getByRole('button', { name: 'Save changes' });
    await user.click(save);
    expect(await screen.findByRole('alert')).toHaveTextContent('Enter a title');
    fireEvent.change(title, { target: { value: 'A revised title' } });
    fireEvent.change(screen.getByLabelText('Due date'), { target: { value: '2027-01-01' } });
    await user.click(save);
    expect(await screen.findByRole('alert')).toHaveTextContent('on or after');
    expect(put).not.toHaveBeenCalled();
    await user.keyboard('{Escape}');
    expect(await screen.findByRole('dialog', { name: 'Discard changes?' })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(title).toHaveValue('A revised title');
    await user.click(screen.getByRole('button', { name: 'Close drawer' }));
    await user.click(screen.getByRole('button', { name: 'Discard' }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
