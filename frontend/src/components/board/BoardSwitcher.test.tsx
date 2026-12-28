import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { BoardSwitcher } from './BoardSwitcher';
import type { BoardView } from './boardViews';

const team: BoardView = { id: 1, name: 'Alpha', projectIds: [10], favorite: false, columns: [] };
const release: BoardView = { ...team, id: 2, name: 'Release', favorite: true };

function setup(selected: BoardView | null = null) {
  const actions = { onSelect: vi.fn(), onCreate: vi.fn(), onEdit: vi.fn(), onFavorite: vi.fn() };
  render(<BoardSwitcher boards={[team, release]} selected={selected} {...actions} busy={false} />);
  return { user: userEvent.setup(), ...actions };
}

it('lists favorites first and lets users toggle a star without switching boards', async () => {
  const { user, onSelect, onFavorite, onCreate } = setup();
  expect(screen.queryByRole('button', { name: 'Edit board' })).toBeNull();
  await user.click(screen.getByRole('button', { name: 'New board' }));
  expect(onCreate).toHaveBeenCalledOnce();
  await user.click(screen.getByRole('button', { name: 'Switch board, All tasks' }));
  const menu = within(screen.getByRole('dialog', { name: 'Choose board' }));
  expect(menu.getAllByRole('listitem').map((row) => row.textContent)).toEqual(['All tasks', 'Release', 'Alpha']);
  await user.click(menu.getByRole('button', { name: 'Favorite Release', pressed: true }));
  expect(onFavorite).toHaveBeenCalledWith(release);
  expect(onSelect).not.toHaveBeenCalled();
  await user.click(menu.getByRole('button', { name: 'Alpha' }));
  expect(onSelect).toHaveBeenCalledWith(team.id);
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('searches by name, resets search on close and can return to All tasks', async () => {
  const { user, onSelect, onEdit } = setup(team);
  await user.click(screen.getByRole('button', { name: 'Edit board' }));
  expect(onEdit).toHaveBeenCalledOnce();
  const trigger = screen.getByRole('button', { name: 'Switch board, Alpha' });
  await user.click(trigger);
  const search = screen.getByRole('searchbox', { name: 'Search boards' });
  await user.type(search, 'missing');
  expect(screen.getByText('No matching boards')).toBeVisible();
  await user.clear(search);
  await user.type(search, 'REL{Enter}');
  expect(onSelect).toHaveBeenCalledWith(release.id);
  await user.click(trigger);
  expect(screen.getByRole('searchbox')).toHaveValue('');
  await user.click(screen.getByRole('button', { name: 'All tasks' }));
  expect(onSelect).toHaveBeenLastCalledWith(null);
});
