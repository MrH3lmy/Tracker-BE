import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useFavorites, type Favorite } from '../../hooks/useFavorites';
import { NavGroups } from '../shell/NavList';
import { buildNavGroups } from '../shell/navigation';
import { BoardSearchButton } from './BoardSearchButton';

const api = '/api/v1/favorites';
const filters = {
  board: '2', sprint: '1', group: 'PROJECT', focus: 'work', project: '4',
  priority: 'important', status: 'IN_PROGRESS', tag: 'launch', q: 'Ship & check #1',
};
const key = new URLSearchParams(filters).toString();
const name = 'Launch checks';
const saved: Favorite = { kind: 'BOARD_SEARCH', label: name, id: 7, filters };

function Workspace() {
  const favorites = useFavorites();
  const { pathname, search } = useLocation();
  return (
    <>
      <NavGroups groups={buildNavGroups(false, favorites.data)} density="full" />
      <Link to="/tasks/board?board=2&tag=other">Change filters</Link>
      <output data-testid="location">{pathname + search}</output>
      <BoardSearchButton />
    </>
  );
}

function setup(entry: string, initial: Favorite[] = [], failure = false) {
  let items = initial;
  const requests: unknown[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url === api && init.method === 'GET') return Response.json(items);
    if (url === api + '/board-searches' && init.method === 'POST') {
      const body = JSON.parse(String(init.body));
      requests.push(body);
      if (failure) return Response.json({}, { status: 404 });
      items = [...items, { ...body, kind: 'BOARD_SEARCH', id: 7 }];
      return Response.json(items.at(-1), { status: 201 });
    }
    if (url === api + '/board-searches/7' && init.method === 'DELETE') {
      requests.push(url);
      items = items.filter(item => item.kind !== 'BOARD_SEARCH');
      return new Response(null, { status: 204 });
    }
    throw new Error('Unexpected request ' + url);
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[entry]}><Workspace /></MemoryRouter>
    </QueryClientProvider>,
  );
  return { user: userEvent.setup(), requests };
}

afterEach(() => vi.unstubAllGlobals());

describe('Board search favorites', () => {
  it('saves criteria without transient parameters, restores from the sidebar, and removes just the search', async () => {
    const { user, requests } = setup('/tasks/board?column=3&card=7&ignored=x&' + key,
      [{ kind: 'BOARD', label: 'Release board', id: 2 }, { kind: 'SEARCH', label: 'General', query: 'General', id: 7 }]);
    const nav = within(await screen.findByRole('navigation', { name: 'Favorites' }));
    await user.type(screen.getByLabelText('Save search to Favorites'), '  ' + name + '  {Enter}');
    const pin = await nav.findByRole('link', { name, current: 'page' });
    expect(pin).toHaveAttribute('href', '/tasks/board?' + key);
    expect(requests).toEqual([{ label: name, filters }]);
    await user.click(screen.getByRole('link', { name: 'Change filters' }));
    expect(nav.getByRole('link', { current: 'page' })).toHaveTextContent('Release board');
    await user.click(pin);
    expect(screen.getByTestId('location')).toHaveTextContent('/tasks/board?' + key);
    await user.click(screen.getByRole('button', { name: 'Remove Launch checks from Favorites' }));
    await waitFor(() => expect(nav.queryByRole('link', { name })).toBeNull());
    expect(requests.at(-1)).toBe(api + '/board-searches/7');
    expect(nav.getByRole('link', { name: 'General' })).toBeVisible();
    expect(screen.getByTestId('location')).toHaveTextContent('/tasks/board?' + key);
  });

  it('requires an exact match even for a global board search and rejects duplicate names', async () => {
    const { user, requests } = setup('/tasks/board?tag=launch&board=2', [{ ...saved, filters: { tag: 'launch' } }]);
    const favorite = await screen.findByRole('link', { name });
    expect(favorite).not.toHaveAttribute('aria-current');
    await user.type(screen.getByLabelText('Save search to Favorites'), name.toUpperCase());
    expect(screen.getByRole('button', { name: 'Save board search' })).toBeDisabled();
    expect(screen.getByText('Choose a different name for this search.')).toBeVisible();
    expect(requests).toHaveLength(0);
    await user.click(favorite);
    expect(favorite).toHaveAttribute('aria-current', 'page');
  });

  it('keeps the name while refining criteria and saves the latest filters', async () => {
    const { user, requests } = setup('/tasks/board?board=2&tag=launch');
    await user.type(screen.getByLabelText('Save search to Favorites'), name);
    await user.click(screen.getByRole('link', { name: 'Change filters' }));
    expect(screen.getByLabelText('Save search to Favorites')).toHaveValue(name);
    await user.click(screen.getByRole('button', { name: 'Save board search' }));
    expect(await screen.findByRole('link', { name })).toBeVisible();
    expect(requests).toEqual([{ label: name, filters: { board: '2', tag: 'other' } }]);
  });

  it('keeps a failed save editable and never presents it as a favorite', async () => {
    const { user } = setup('/tasks/board?board=42&priority=important', [], true);
    await user.type(screen.getByLabelText('Save search to Favorites'), name);
    await user.click(screen.getByRole('button', { name: 'Save board search' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('still available');
    expect(screen.getByLabelText('Save search to Favorites')).toHaveValue(name);
    expect(screen.queryByRole('link', { name })).toBeNull();
  });

  it('keeps an unfiltered board separate from saved searches', () => {
    setup('/tasks/board?board=2&focus=all&card=1');
    expect(screen.queryByRole('button', { name: 'Save board search' })).toBeNull();
  });
});
