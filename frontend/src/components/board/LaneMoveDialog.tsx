import { useId, useState } from 'react';
import type { TaskRecord } from '../tasks/taskTypes';
import { Button, Dialog, Field, Input, Select } from '../ui';
import type { BoardColumnRecord } from './boardTypes';
import { sameColumn } from './boardViews';
import { atCapacity, laneValue, LANE_LABELS, type LaneChange, type LaneField, type LaneMetadata } from './swimlanes';

export interface LaneMove {
  task: TaskRecord;
  columnId: number;
  change: LaneChange;
  position?: number;
}

export function LaneMoveDialog({ initial, columns, projects, allowUnassigned, metadata, onSubmit, onClose }: {
  initial: LaneMove;
  columns: BoardColumnRecord[];
  projects: Map<number, string>;
  allowUnassigned: boolean;
  metadata: LaneMetadata;
  onSubmit: (move: LaneMove) => void;
  onClose: () => void;
}) {
  const id = useId();
  const { task } = initial;
  const [columnId, setColumnId] = useState(initial.columnId);
  const [field, setField] = useState(initial.change.lane);
  const [input, setInput] = useState(initial.change.value ?? '');
  const value = input.trim() || null;
  const laneChanged = laneValue(field, task, metadata) !== value;
  const projectChange = field === 'PROJECT' && laneChanged;
  const target = columns.find((column) => column.id === columnId);
  const limitReached = Boolean(target && atCapacity(target) && !sameColumn(target, task.boardColumnId, columns));
  const hasDestination = field !== 'PROJECT' || (value == null ? allowUnassigned : projects.has(Number(value)));
  const valid = target && hasDestination && !limitReached && (laneChanged || task.boardColumnId !== columnId);
  const options = field === 'EPIC' || field === 'CATEGORY'
    ? Array.from(new Set([...metadata.values()].map((entry) => field === 'EPIC' ? entry.epic : entry.category).filter(Boolean)))
    : [];
  const submit = () => {
    if (!valid) return;
    const sameTarget = columnId === initial.columnId && field === initial.change.lane && value === initial.change.value;
    onSubmit({ task, columnId, change: { lane: field, value }, position: sameTarget ? initial.position : undefined });
  };
  return (
    <Dialog open title="Move card" onOpenChange={(open) => { if (!open) onClose(); }}
      description={task.title}
      footer={<div className="flex w-full justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="primary" onClick={submit} disabled={!valid}>
          {projectChange ? 'Confirm reassignment' : 'Move card'}
        </Button>
      </div>}>
      <div className="flex flex-col gap-4">
        <Field label="Destination column" htmlFor={id + '-column'}>
          <Select id={id + '-column'} value={columnId} onChange={(event) => setColumnId(Number(event.target.value))}>
            {columns.map((column) => {
              const full = atCapacity(column) && !sameColumn(column, task.boardColumnId, columns);
              return <option key={column.id} value={column.id} disabled={full}>{column.name}{full ? ' · Full' : ''}</option>;
            })}
          </Select>
        </Field>
        <Field label="Group by" htmlFor={id + '-field'}>
          <Select id={id + '-field'} value={field} onChange={(event) => {
            const next = event.target.value as LaneField;
            setField(next);
            setInput(laneValue(next, task, metadata) ?? '');
          }}>
            {Object.entries(LANE_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </Select>
        </Field>
        <Field label={LANE_LABELS[field]} htmlFor={id + '-destination'}
          hint={options.length || field === 'EPIC' || field === 'CATEGORY' ? 'Choose an existing name or type a new one. Clear to unassign.' : undefined}>
          {field === 'PROJECT' || field === 'PRIORITY' ? (
            <Select id={id + '-destination'} value={input} onChange={(event) => setInput(event.target.value)}>
              {field === 'PRIORITY' ? <>
                <option value="important">Important</option>
                <option value="unflagged">Unflagged</option>
              </> : <>
                {allowUnassigned && <option value="">Unassigned</option>}
                {[...projects].map(([key, name]) => <option key={key} value={key}>{name}</option>)}
              </>}
            </Select>
          ) : <>
            <Input id={id + '-destination'} list={id + '-names'} maxLength={80} value={input}
              placeholder="Unassigned" onChange={(event) => setInput(event.target.value)} />
            <datalist id={id + '-names'}>{options.map((name) => name && <option key={name} value={name} />)}</datalist>
          </>}
        </Field>
        {projectChange && <p className="text-sm text-caution">
          This changes the task’s project on every board. It may leave boards that exclude its new project.
        </p>}
        {limitReached && <p role="alert" className="text-sm text-critical">This column is full. Move another card out first.</p>}
      </div>
    </Dialog>
  );
}
