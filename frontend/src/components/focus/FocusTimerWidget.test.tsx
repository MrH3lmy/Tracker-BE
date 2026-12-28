import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FocusTimerWidget } from './FocusTimerWidget';

function renderWidget() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <FocusTimerWidget />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('FocusTimerWidget', () => {
  it('renders nothing when there is no active focus session', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 204 })));
    renderWidget();

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.queryByRole('status', { name: /active focus session/i })).not.toBeInTheDocument();
  });

  it('shows the running session, elapsed time, and controls', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      id: 1,
      taskId: 5,
      taskTitle: 'Design homepage',
      startedAt: new Date().toISOString(),
      status: 'RUNNING',
      elapsedMinutes: 12,
    }), { status: 200, headers: { 'content-type': 'application/json' } })));

    renderWidget();

    expect(await screen.findByText('Design homepage')).toBeInTheDocument();
    expect(screen.getByText('12:00')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /stop/i })).toBeInTheDocument();
  });

  it('shows Resume for a paused session', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      id: 1,
      taskId: null,
      taskTitle: null,
      startedAt: new Date().toISOString(),
      status: 'PAUSED',
      elapsedMinutes: 5,
    }), { status: 200, headers: { 'content-type': 'application/json' } })));

    renderWidget();

    expect(await screen.findByText('Focus session')).toBeInTheDocument();
    expect(screen.getByText('Paused')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Resume' })).toBeInTheDocument();
  });

  it('keeps the note on a full Done column and lets the user save time without completing the task', async () => {
    const user = userEvent.setup();
    const message = 'WIP limit reached for "Done" on "Release" (1). Move a task out first.';
    const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), {
      status, headers: { 'content-type': 'application/json' },
    });
    const fetch = vi.fn()
      .mockResolvedValueOnce(json({ id: 44, taskId: 23, taskTitle: 'Collect feedback', status: 'RUNNING', elapsedMinutes: 9 }))
      .mockResolvedValueOnce(json({ message }, 400))
      .mockResolvedValueOnce(json({ id: 44, status: 'COMPLETED', note: 'Reviewed test results' }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetch);
    renderWidget();

    await user.click(await screen.findByRole('button', { name: 'Stop' }));
    const note = screen.getByRole('textbox', { name: 'Note (optional)' });
    await user.type(note, 'Reviewed test results');
    await user.click(screen.getByRole('checkbox', { name: 'Mark task complete' }));
    await user.click(screen.getByRole('button', { name: 'Stop session' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(note).toHaveValue('Reviewed test results');
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({ completeTask: true, note: 'Reviewed test results' });
    await user.click(screen.getByRole('button', { name: 'Stop without completing' }));
    await waitFor(() => expect(screen.queryByText('Collect feedback')).not.toBeInTheDocument());
    expect(fetch.mock.calls[2][0]).toMatch(/focus-sessions\/44\/stop$/);
    expect(JSON.parse(fetch.mock.calls[2][1].body)).toEqual({ completeTask: false, note: 'Reviewed test results' });
    expect(fetch.mock.calls[3][0]).toMatch(/focus-sessions\/active$/);
  });

  it('shows a safe retry message and preserves a standalone session note when offline', async () => {
    const user = userEvent.setup();
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 12, status: 'PAUSED', elapsedMinutes: 1 }),
        { headers: { 'content-type': 'application/json' } }))
      .mockRejectedValueOnce(new TypeError('Network unavailable'));
    vi.stubGlobal('fetch', fetch);
    renderWidget();
    await user.click(await screen.findByRole('button', { name: 'Stop' }));
    await user.type(screen.getByRole('textbox'), 'Test note');
    await user.click(screen.getByRole('button', { name: 'Stop session' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Check your connection');
    expect(screen.getByRole('textbox')).toHaveValue('Test note');
    expect(screen.queryByRole('button', { name: 'Stop without completing' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Stop session' })).toBeEnabled();
  });
});
