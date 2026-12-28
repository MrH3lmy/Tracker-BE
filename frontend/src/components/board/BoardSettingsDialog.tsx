import { useId, useState } from 'react';
import { formatEnumLabel } from '../../lib/enumLabels';
import { TASK_STATUS_VALUES } from '../../validation/taskStatus';
import type { ProjectRecord } from '../projects/projectTypes';
import { Button, Checkbox, Dialog, Field, Input } from '../ui';
import { ChevronDown, ChevronUp, Trash2 } from '../ui/icons';
import type { BoardInput, BoardView, BoardViewColumn } from './boardViews';

interface BoardSettingsDialogProps {
  board: BoardView | null;
  projects: ProjectRecord[];
  initialProjectId?: number;
  onClose: () => void;
  onSave: (input: BoardInput) => void;
  onDelete: () => void;
  busy: boolean;
  error?: string;
}

export function BoardSettingsDialog({
  board, projects, initialProjectId, onClose, onSave, onDelete, busy, error,
}: BoardSettingsDialogProps) {
  const formId = useId();
  const [name, setName] = useState(board?.name ?? '');
  const [columns, setColumns] = useState<BoardViewColumn[]>(() =>
    board?.columns ?? TASK_STATUS_VALUES.map((status) => ({ status, name: formatEnumLabel(status) })),
  );
  // Clearing the last selection must never silently widen a board to all work.
  const [allProjects, setAllProjects] = useState(board?.projectIds.length === 0);
  const [projectIds, setProjectIds] = useState(board?.projectIds ?? (initialProjectId === undefined ? [] : [initialProjectId]));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const selectedIds = new Set(projectIds);
  const availableIds = new Set(projects.map((project) => project.id));
  const missingIds = projectIds.filter((id) => !availableIds.has(id));
  const validScope = allProjects || (projectIds.length > 0 && missingIds.length === 0);
  const canSave = !busy && validScope && name.trim().length > 0 && columns.every((column) => column.name.trim());

  const toggleProject = (id: number) => {
    setProjectIds((ids) => ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id]);
  };

  const moveColumn = (index: number, direction: -1 | 1) => {
    const next = [...columns];
    const target = index + direction;
    [next[index], next[target]] = [next[target], next[index]];
    setColumns(next);
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => { if (!open && !busy) onClose(); }}
      title={confirmDelete ? 'Delete board?' : board ? 'Edit board' : 'New board'}
      size={confirmDelete ? 'md' : 'lg'}
      footer={
        <div className="flex w-full flex-wrap items-center justify-end gap-2">
          {error && <p role="alert" className="w-full text-sm text-critical">{error}</p>}
          {board && !confirmDelete && (
            <Button
              variant="ghost"
              className="me-auto max-sm:px-2"
              aria-label="Delete board"
              disabled={busy}
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 className="h-4 w-4 text-critical" aria-hidden />
              <span className="hidden sm:inline">Delete board</span>
            </Button>
          )}
          <Button variant="ghost" className="max-sm:px-2" disabled={busy} onClick={() => confirmDelete ? setConfirmDelete(false) : onClose()}>
            Cancel
          </Button>
          {confirmDelete ? (
            <Button variant="danger" disabled={busy} onClick={onDelete}>Confirm deletion</Button>
          ) : (
            <Button type="submit" form={formId} variant="primary" className="max-sm:px-2" disabled={!canSave}>
              {board ? 'Save changes' : 'Create board'}
            </Button>
          )}
        </div>
      }
    >
      {confirmDelete ? (
        <p className="text-sm wrap-anywhere text-fg">Delete “{board?.name}”? All tasks and projects will be preserved.</p>
      ) : (
        <form
          id={formId}
          onSubmit={(event) => {
            event.preventDefault();
            if (!canSave) return;
            onSave({
              name: name.trim(),
              projectIds: allProjects ? [] : projectIds,
              columns: columns.map((column) => ({ ...column, name: column.name.trim() })),
            });
          }}
        >
          <fieldset disabled={busy} className="flex min-w-0 flex-col gap-5">
            <Field label="Board name" htmlFor={`${formId}-name`}>
              <Input
                id={`${formId}-name`}
                required
                maxLength={80}
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Product launch"
              />
            </Field>
            <fieldset className="min-w-0">
              <legend className="mb-2 text-sm font-semibold text-fg">Projects</legend>
              <div className="flex flex-wrap gap-x-5 gap-y-2">
                <label className="flex items-center gap-2 text-sm text-fg">
                  <input type="radio" className="accent-(--app-brand)" name="scope" checked={allProjects} onChange={() => setAllProjects(true)} />
                  All projects
                </label>
                <label className="flex items-center gap-2 text-sm text-fg">
                  <input type="radio" className="accent-(--app-brand)" name="scope" checked={!allProjects} onChange={() => setAllProjects(false)} />
                  Selected projects
                </label>
              </div>
              {allProjects ? (
                <p className="mt-2 text-xs text-fg-muted">Includes tasks without a project.</p>
              ) : (
                <>
                  {(missingIds.length > 0 || projects.length > 0) && (
                    <div className="mt-2 grid max-h-36 gap-x-4 overflow-y-auto rounded-lg border border-line bg-card px-3 py-1 sm:grid-cols-2">
                      {missingIds.map((id) => (
                        <Checkbox key={id} checked className="min-h-9" label={`Unavailable project #${id}`} onChange={() => toggleProject(id)} />
                      ))}
                      {projects.map((project) => (
                        <Checkbox
                          key={project.id}
                          className="min-h-9 min-w-0"
                          label={<span className="truncate" title={project.name}>{project.name}</span>}
                          checked={selectedIds.has(project.id)}
                          onChange={() => toggleProject(project.id)}
                        />
                      ))}
                    </div>
                  )}
                  {missingIds.length > 0 && <p role="alert" className="mt-2 text-xs text-critical">Uncheck unavailable projects before saving.</p>}
                  {projectIds.length === 0 && <p className="mt-2 text-xs text-fg-muted">Choose at least one project or select All projects.</p>}
                </>
              )}
            </fieldset>
            <fieldset className="min-w-0">
              <legend className="text-sm font-semibold text-fg">Columns</legend>
              <p className="mt-1 mb-3 text-xs text-fg-muted">Moving a card sets its status. Optional work limits count all tasks on this board, even when filtered. Leave blank for unlimited.</p>
              <ol className="space-y-2">
                {columns.map((column, index) => {
                  const status = formatEnumLabel(column.status);
                  return (
                    <li key={column.status} className="grid grid-cols-[minmax(0,1fr)_4.5rem_auto] items-center gap-x-1 gap-y-1 sm:grid-cols-[6rem_minmax(0,1fr)_5rem_auto] sm:gap-x-2">
                      <label className="col-span-3 text-[13px] font-medium text-fg-muted sm:col-span-1" htmlFor={`${formId}-${column.status}`}>
                        {status} <span className="sr-only">column name</span>
                      </label>
                      <Input
                        id={`${formId}-${column.status}`}
                        required
                        maxLength={40}
                        value={column.name}
                        onChange={(event) => setColumns(columns.map((item) => item === column ? { ...item, name: event.target.value } : item))}
                      />
                      <Input
                        type="number"
                        aria-label={`${status} work limit`}
                        title="Maximum cards in this column"
                        min={1}
                        max={9999}
                        step={1}
                        placeholder="Limit"
                        className="px-1.5"
                        value={column.wipLimit ?? ''}
                        onChange={(event) => {
                          const limit = event.target.value === '' ? null : Number(event.target.value);
                          setColumns(columns.map((item) => item === column ? { ...item, wipLimit: limit } : item));
                        }}
                      />
                      <div className="flex items-center">
                        <Button variant="ghost" iconOnly aria-label={`Move ${status} up`} disabled={index === 0} onClick={() => moveColumn(index, -1)}>
                          <ChevronUp className="h-4 w-4" aria-hidden />
                        </Button>
                        <Button variant="ghost" iconOnly aria-label={`Move ${status} down`} disabled={index === columns.length - 1} onClick={() => moveColumn(index, 1)}>
                          <ChevronDown className="h-4 w-4" aria-hidden />
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </fieldset>
          </fieldset>
        </form>
      )}
    </Dialog>
  );
}
