import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { TASK_STATUS_VALUES } from '../../validation/taskStatus';
import { BoardSettingsDialog } from './BoardSettingsDialog';
import type { BoardInput, BoardView } from './boardViews';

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

it('frees a status, groups it with another and changes its default without losing the name or limit', async () => {
  const { user, onSave } = setup(board);
  const add = screen.getByRole('button', { name: 'Add column' });
  expect(add).toBeDisabled();
  await user.click(screen.getByRole('button', { name: 'Remove Waiting column' }));
  expect(screen.getByRole('status')).toHaveTextContent('Unmapped · Waiting');
  expect(screen.getByText(/Unmapped tasks stay visible/)).toBeVisible();
  expect(add).toBeEnabled();
  const name = screen.getByLabelText('In progress column name');
  await user.clear(name);
  await user.type(name, ' Active ');
  await user.type(screen.getByLabelText('In progress work limit'), '3');
  await user.click(screen.getByRole('button', { name: 'Map statuses for In progress' }));
  const primary = screen.getByLabelText('Default status for In progress');
  expect(primary).toBeDisabled();
  expect(screen.queryByLabelText('Include Done')).toBeNull();
  await user.click(screen.getByRole('checkbox', { name: 'Include Waiting' }));
  expect(primary).toBeEnabled();
  expect(add).toBeDisabled();
  await user.selectOptions(primary, 'WAITING');
  expect(screen.getByLabelText('Default status for Waiting')).toHaveFocus();
  expect(screen.getByLabelText('Include In progress')).toBeChecked();
  await user.click(screen.getByRole('button', { name: 'Move Waiting up' }));
  await user.click(screen.getByRole('button', { name: 'Save changes' }));
  const saved = onSave.mock.calls[0][0] as BoardInput;
  expect(saved.columns).toHaveLength(6);
  expect(saved.columns[1]).toEqual({ name: 'Active', status: 'WAITING', additionalStatuses: ['IN_PROGRESS'], wipLimit: 3 });
  expect(saved.projectIds).toEqual([1]);
});

it('splits a saved mapping into independent columns and prevents removal of the last column', async () => {
  const { user, onSave } = setup({
    ...board, columns: [{ status: 'DONE', name: 'Shipped', wipLimit: 8, additionalStatuses: ['BACKLOG', 'WAITING'] }],
  });
  expect(screen.getByRole('button', { name: 'Remove Done column' })).toBeDisabled();
  await user.click(screen.getByRole('button', { name: 'Map statuses for Done' }));
  await user.click(screen.getByLabelText('Include Backlog'));
  const picker = screen.getByRole('combobox', { name: 'Status for new column' });
  expect(picker).toHaveValue('BACKLOG');
  await user.selectOptions(picker, 'NOT_STARTED');
  await user.click(screen.getByRole('button', { name: 'Add column' }));
  const added = screen.getByLabelText('Not started column name');
  expect(added).toHaveFocus();
  await user.clear(added);
  await user.type(added, 'Someday');
  await user.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(onSave.mock.calls[0][0].columns).toEqual([
    { status: 'DONE', name: 'Shipped', wipLimit: 8, additionalStatuses: ['WAITING'] },
    { status: 'NOT_STARTED', name: 'Someday' },
  ]);
});
