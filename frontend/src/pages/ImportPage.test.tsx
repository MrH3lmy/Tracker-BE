import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { ImportPage } from './ImportPage';

afterEach(() => vi.unstubAllGlobals());

it('keeps rejected data, explains a full board, and reports only the active format’s count', async () => {
  const user = userEvent.setup();
  const message = 'WIP limit reached for "Inbox" on "Dispatch" (2). Move a task out first.';
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ message }, { status: 400 }))
    .mockResolvedValueOnce(Response.json({ importedCount: 1, skippedCount: 0, validationErrors: [] }))
    .mockResolvedValueOnce(Response.json(2));
  vi.stubGlobal('fetch', fetch);
  render(<QueryClientProvider client={new QueryClient()}><ImportPage /></QueryClientProvider>);
  const csv = screen.getByLabelText('CSV payload');
  await user.clear(csv);
  await user.type(csv, 'title{Enter}One{Enter}Two');
  await user.click(screen.getAllByRole('button', { name: 'Import CSV' })[0]);
  expect(await screen.findByText(message)).toBeVisible();
  expect(csv).toHaveValue('title\nOne\nTwo');
  await user.click(screen.getByRole('tab', { name: 'JSON tasks' }));
  expect(screen.queryByText(message)).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Import tasks JSON' }));
  expect(await screen.findByText('Imported 1 task.')).toBeVisible();
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({ tasks: [{ title: 'Imported Task' }] });
  await user.click(screen.getByRole('tab', { name: 'CSV' }));
  expect(screen.queryByText('Imported 1 task.')).toBeNull();
  await user.click(screen.getAllByRole('button', { name: 'Import CSV' })[0]);
  expect(await screen.findByText('Imported 2 tasks.')).toBeVisible();
});
