import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { TASK_STATUS_VALUES } from '../../validation/taskStatus';
import { BoardSettingsDialog } from './BoardSettingsDialog';
import type { BoardView } from './boardViews';

const board: BoardView = {
  id: 3, name: 'Rollout', favorite: false, projectIds: [1],
  columns: TASK_STATUS_VALUES.map((status) => ({ status, name: status })),
};

function setup(edit: BoardView | null = null, initialProjectId?: number) {
  const actions = { onClose: vi.fn(), onSave: vi.fn(), onDelete: vi.fn() };
  render(
    <BoardSettingsDialog
      board={edit}
      projects={[{ id: 1, name: 'Android', status: 'ACTIVE' }, { id: 2, name: 'iOS', status: 'ACTIVE' }]}
      initialProjectId={initialProjectId}
      busy={false}
      {...actions}
    />,
  );
  return { user: userEvent.setup(), ...actions };
}

it('creates a cross-project board with seven ordered status mappings and trimmed names', async () => {
  const { user, onSave } = setup(null, 1);
  expect(screen.getByRole('checkbox', { name: 'Android' })).toBeChecked();
  await user.click(screen.getByRole('checkbox', { name: 'iOS' }));
  const name = screen.getByRole('textbox', { name: 'Board name' });
  expect(name).toHaveAttribute('maxlength', '80');
  await user.type(name, ' Release ');
  const label = screen.getByRole('textbox', { name: 'Backlog column name' });
  expect(label).toHaveAttribute('maxlength', '40');
  await user.clear(label);
  const create = screen.getByRole('button', { name: 'Create board' });
  expect(create).toBeDisabled();
  await user.type(label, ' Later ');
  await user.click(screen.getByRole('button', { name: 'Move Backlog down' }));
  await user.click(create);
  expect(onSave).toHaveBeenCalledWith({
    name: 'Release', projectIds: [1, 2],
    columns: [
      { status: 'NOT_STARTED', name: 'Not started' }, { status: 'BACKLOG', name: 'Later' },
      { status: 'IN_PROGRESS', name: 'In progress' }, { status: 'WAITING', name: 'Waiting' },
      { status: 'BLOCKED', name: 'Blocked' }, { status: 'DONE', name: 'Done' },
      { status: 'CANCELLED', name: 'Cancelled' },
    ],
  });
});

it('requires an explicit choice to include every project when the last selection is cleared', async () => {
  const { user, onSave } = setup(board);
  await user.click(screen.getByRole('checkbox', { name: 'Android' }));
  const save = screen.getByRole('button', { name: 'Save changes' });
  expect(save).toBeDisabled();
  await user.click(screen.getByRole('radio', { name: 'All projects' }));
  await user.click(save);
  expect(onSave).toHaveBeenCalledWith({ name: board.name, columns: board.columns, projectIds: [] });
});

it('keeps missing IDs visible and blocks saving until they are removed', async () => {
  const { user, onSave } = setup({ ...board, projectIds: [99] });
  const missing = screen.getByRole('checkbox', { name: 'Unavailable project #99' });
  expect(missing).toBeChecked();
  const save = screen.getByRole('button', { name: 'Save changes' });
  await user.click(screen.getByRole('checkbox', { name: 'iOS' }));
  expect(save).toBeDisabled();
  await user.click(missing);
  await user.click(save);
  expect(onSave).toHaveBeenCalledWith({ name: board.name, columns: board.columns, projectIds: [2] });
});

it('confirms deletion separately from saving and preserves edits on cancel', async () => {
  const { user, onDelete, onSave } = setup(board);
  await user.type(screen.getByRole('textbox', { name: 'Board name' }), ' plan');
  await user.click(screen.getByRole('button', { name: 'Delete board' }));
  expect(screen.getByText(/All tasks and projects will be preserved/)).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(onDelete).not.toHaveBeenCalled();
  expect(screen.getByRole('textbox', { name: 'Board name' })).toHaveValue('Rollout plan');
  await user.click(screen.getByRole('button', { name: 'Delete board' }));
  await user.click(screen.getByRole('button', { name: 'Confirm deletion' }));
  expect(onDelete).toHaveBeenCalledOnce();
  expect(onSave).not.toHaveBeenCalled();
});

it('preserves, updates and removes individual work limits', async () => {
  const { user, onSave } = setup({
    ...board, columns: board.columns.map((column) => ({ ...column, wipLimit: 5 })),
  });
  const limit = screen.getByLabelText('Backlog work limit');
  expect(limit).toHaveValue(5);
  await user.clear(limit);
  const other = screen.getByLabelText('In progress work limit');
  await user.clear(other);
  await user.type(other, '3');
  await user.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(onSave.mock.calls[0][0].columns.slice(0, 3).map((column: { wipLimit: number | null }) => column.wipLimit))
    .toEqual([null, 5, 3]);
});
