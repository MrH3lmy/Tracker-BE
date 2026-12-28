import { useId, useLayoutEffect, useRef, useState } from 'react';
import { formatEnumLabel } from '../../lib/enumLabels';
import { TASK_STATUS_VALUES, type TaskStatus } from '../../validation/taskStatus';
import { Button, Checkbox, Field, Input, Select, cn } from '../ui';
import { ChevronDown, ChevronUp, Plus, Trash2 } from '../ui/icons';
import type { BoardViewColumn } from './boardViews';
import { statusColors } from './statusColors';

interface Props {
  columns: BoardViewColumn[];
  onChange: (columns: BoardViewColumn[]) => void;
}

function mappedStatuses(column: BoardViewColumn) {
  return [column.status, ...(column.additionalStatuses ?? [])];
}

function StatusDot({ status }: { status: TaskStatus }) {
  return <span aria-hidden className={cn('size-2 shrink-0 rounded-full', statusColors[status])} />;
}

export function BoardColumnEditor({ columns, onChange }: Props) {
  const id = useId();
  const [expanded, setExpanded] = useState<TaskStatus | null>(null);
  const [choice, setChoice] = useState<TaskStatus | null>(null);
  const mapped = new Set(columns.flatMap(mappedStatuses));
  const free = TASK_STATUS_VALUES.filter(status => !mapped.has(status));
  const nextStatus = choice && free.includes(choice) ? choice : free[0];

  // Removing a row or changing its default replaces the focused control.
  const pendingFocus = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (!pendingFocus.current) return;
    const control = document.getElementById(pendingFocus.current);
    control?.focus();
    if (control instanceof HTMLInputElement) control.select();
    pendingFocus.current = null;
  }, [columns]);

  function addColumn() {
    if (!nextStatus) return;
    pendingFocus.current = `${id}-name-${nextStatus}`;
    setExpanded(null);
    setChoice(null);
    onChange([...columns, { status: nextStatus, name: formatEnumLabel(nextStatus) }]);
  }

  function removeColumn(index: number) {
    const next = columns.filter((_, i) => i !== index);
    if (!next.length) return;
    if (expanded === columns[index].status) setExpanded(null);
    const neighbor = next[Math.min(index, next.length - 1)];
    pendingFocus.current = `${id}-map-${neighbor.status}`;
    onChange(next);
  }

  function moveColumn(index: number, direction: -1 | 1) {
    const next = [...columns];
    const target = index + direction;
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
  }

  return (
    <fieldset className="min-w-0">
      <legend className="text-sm font-semibold text-fg">Columns</legend>
      <p className="mt-1 text-xs leading-5 text-fg-muted">
        To group statuses, remove a column and assign its status to another. Limits include cards hidden by filters.
      </p>
      <div aria-hidden className="mt-3 mb-1 hidden grid-cols-[10rem_minmax(0,1fr)_4.5rem_6.75rem] gap-2 text-xs font-medium text-fg-muted sm:grid">
        <span>Statuses</span><span>Column name</span><span>Limit</span>
      </div>
      <ol className="mt-2 space-y-2">
        {columns.map((column, index) => {
          const label = formatEnumLabel(column.status);
          const statuses = mappedStatuses(column);
          const extras = column.additionalStatuses ?? [];
          const open = expanded === column.status;
          const panelId = `${id}-panel-${column.status}`;
          const defaultId = `${id}-default-${column.status}`;
          const update = (patch: Partial<BoardViewColumn>) => onChange(columns.map((entry) =>
            entry === column ? { ...entry, ...patch } : entry,
          ));
          return (
            <li key={column.status} className="max-sm:rounded-lg max-sm:border max-sm:border-line max-sm:p-2">
              <div className="grid grid-cols-[minmax(0,1fr)_2rem_4.5rem] items-center gap-2 sm:grid-cols-[10rem_minmax(0,1fr)_4.5rem_6.75rem]">
                <Button
                  id={`${id}-map-${column.status}`}
                  variant="ghost"
                  className={cn(
                    'min-w-0 justify-start! px-2! text-[13px]! max-sm:col-start-1 max-sm:row-start-1',
                    'max-[360px]:gap-1! max-[360px]:px-1! max-[360px]:text-xs!',
                    open ? 'bg-brand-soft! text-brand!' : 'bg-inset! text-fg! hover:bg-brand-soft!',
                  )}
                  aria-label={`Map statuses for ${label}`}
                  title={statuses.map(formatEnumLabel).join(', ')}
                  aria-expanded={open}
                  aria-controls={open ? panelId : undefined}
                  onClick={() => setExpanded(open ? null : column.status)}
                >
                  <StatusDot status={column.status} />
                  <span className="truncate">{label}</span>
                  {extras.length > 0 && <span className="shrink-0 text-xs font-semibold whitespace-nowrap text-brand">+{extras.length}</span>}
                  <ChevronDown aria-hidden className={cn('ms-auto size-3.5 shrink-0', open && 'rotate-180')} />
                </Button>
                <Input
                  id={`${id}-name-${column.status}`}
                  aria-label={`${label} column name`}
                  required
                  maxLength={40}
                  className="min-w-0 max-sm:col-span-2 max-sm:row-start-2"
                  value={column.name}
                  onChange={(event) => update({ name: event.target.value })}
                />
                <Input
                  type="number"
                  aria-label={`${label} work limit`}
                  title="Maximum cards in this column. Leave blank for unlimited."
                  min={1}
                  max={9999}
                  step={1}
                  placeholder="Limit"
                  className="min-w-0 px-1.5 max-sm:row-start-2"
                  value={column.wipLimit ?? ''}
                  onChange={(event) => update({ wipLimit: event.target.value === '' ? null : Number(event.target.value) })}
                />
                <div className="flex items-center justify-end max-sm:col-span-2 max-sm:col-start-2 max-sm:row-start-1">
                  <Button variant="ghost" iconOnly aria-label={`Move ${label} up`} disabled={index === 0} onClick={() => moveColumn(index, -1)}>
                    <ChevronUp className="size-4" aria-hidden />
                  </Button>
                  <Button variant="ghost" iconOnly aria-label={`Move ${label} down`} disabled={index === columns.length - 1} onClick={() => moveColumn(index, 1)}>
                    <ChevronDown className="size-4" aria-hidden />
                  </Button>
                  <Button variant="ghost" iconOnly aria-label={`Remove ${label} column`} title="Remove column and keep its tasks"
                    disabled={columns.length === 1} onClick={() => removeColumn(index)} className="hover:text-critical">
                    <Trash2 className="size-4" aria-hidden />
                  </Button>
                </div>
              </div>
              {open && (
                <div id={panelId} className="mt-2 grid items-start gap-3 rounded-lg border border-line bg-canvas p-3 sm:grid-cols-[1fr_12rem] sm:gap-6">
                  <fieldset className="min-w-0">
                    <legend className="mb-1 text-[13px] font-medium text-fg">Other statuses in this column</legend>
                    {extras.length || free.length ? (
                      <div className="flex flex-wrap gap-x-4">
                        {TASK_STATUS_VALUES.filter(status => free.includes(status) || extras.includes(status)).map(status => (
                          <Checkbox key={status}
                            className="min-h-9"
                            aria-label={`Include ${formatEnumLabel(status)}`}
                            checked={extras.includes(status)}
                            onChange={(event) => update({
                              additionalStatuses: event.target.checked ? [...extras, status] : extras.filter(value => value !== status),
                            })}
                            label={formatEnumLabel(status)}
                          />
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs leading-5 text-fg-muted">All statuses are in use. Remove another column to make its status available here.</p>
                    )}
                  </fieldset>
                  <Field label="Default status" htmlFor={defaultId} hint="Moving a card into this column applies this status.">
                    <Select id={defaultId} aria-label={`Default status for ${label}`} value={column.status} disabled={statuses.length === 1}
                      onChange={(event) => {
                        const status = statuses.find(value => value === event.target.value);
                        if (!status) return;
                        setExpanded(status);
                        pendingFocus.current = `${id}-default-${status}`;
                        update({ status, additionalStatuses: statuses.filter(value => value !== status) });
                      }}>
                      {statuses.map(status => <option key={status} value={status}>{formatEnumLabel(status)}</option>)}
                    </Select>
                  </Field>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {free.length > 1 && (
          <Select aria-label="Status for new column" value={nextStatus} className="h-8! w-auto! text-[13px]!"
            onChange={(event) => setChoice(free.find(status => status === event.target.value) ?? null)}>
            {free.map(status => <option key={status} value={status}>{formatEnumLabel(status)}</option>)}
          </Select>
        )}
        <Button size="sm" disabled={!nextStatus} onClick={addColumn}>
          <Plus className="size-4" aria-hidden />Add column
        </Button>
        <span role="status" className="text-xs text-fg-muted">
          {free.length ? `Unmapped · ${free.map(formatEnumLabel).join(', ')}` : 'All statuses mapped'}
        </span>
      </div>
      {free.length > 0 && <p className="mt-2 text-xs text-fg-muted">Unmapped tasks stay visible on the board. Removing a column never changes a task.</p>}
    </fieldset>
  );
}
