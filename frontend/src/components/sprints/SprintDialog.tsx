import { useId, useState, type FormEvent } from 'react';
import { addDaysToDateOnlyKey, todayDateOnlyKey } from '../../lib/dateOnly';
import { Button, Dialog, Field, Input, Select } from '../ui';
import { sprintSummary } from './sprintSummary';
import { useSprintChange, type Sprint } from './useSprints';

export type SprintEditor = { action: 'create' } | { action: 'edit' | 'close'; sprint: Sprint };

interface Props {
  editor: SprintEditor;
  plans: Sprint[];
  onCancel: () => void;
  onSaved: (id?: number) => void;
}

export function SprintDialog({ editor, plans, onCancel, onSaved }: Props) {
  const id = useId();
  const sprint = editor.action === 'create' ? undefined : editor.sprint;
  const closing = editor.action === 'close';
  const remaining = closing ? sprintSummary(editor.sprint).remaining : 0;
  const [name, setName] = useState(sprint?.name ?? '');
  const [startDate, setStartDate] = useState(sprint?.startDate ?? todayDateOnlyKey());
  const [endDate, setEndDate] = useState(sprint?.endDate ?? addDaysToDateOnlyKey(startDate, 13));
  const [destination, setDestination] = useState('');
  const change = useSprintChange();
  const target = plans.find((item) => String(item.id) === destination);
  const valid = closing
    ? destination === 'backlog' || Boolean(target)
    : Boolean(name.trim() && startDate && endDate && endDate >= startDate);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (change.isPending || !valid) return;
    if (editor.action === 'close') {
      change.mutate({ action: 'close', id: editor.sprint.id, carryToSprintId: target?.id ?? null }, {
        onSuccess: () => onSaved(target?.id),
      });
      return;
    }
    const input = { name: name.trim(), startDate, endDate };
    if (editor.action === 'create') change.mutate({ action: 'create', input }, { onSuccess: onSaved });
    else change.mutate({ action: 'edit', id: editor.sprint.id, input }, { onSuccess: () => onSaved(editor.sprint.id) });
  };

  return (
    <Dialog open title={closing ? 'Close sprint' : sprint ? 'Edit sprint' : 'New sprint'}
      onOpenChange={(open) => { if (!open && !change.isPending) onCancel(); }}
      footer={
        <>
          <Button disabled={change.isPending} onClick={onCancel}>Cancel</Button>
          <Button form={id} type="submit" variant="primary" disabled={!valid || change.isPending}>
            {closing ? 'Confirm close' : sprint ? 'Save changes' : 'Create sprint'}
          </Button>
        </>
      }>
      <form id={id} onSubmit={submit}>
        <fieldset disabled={change.isPending} className="flex min-w-0 flex-col gap-4">
          {closing && sprint ? (
            <>
              <p className="text-sm wrap-anywhere text-fg">
                Closing “{sprint.name}” will lock its report. {remaining} unfinished task{remaining === 1 ? '' : 's'} will move to the destination you choose.
              </p>
              <Field label="Move unfinished tasks to" htmlFor={id + '-target'}>
                <Select required id={id + '-target'} value={destination} onChange={(e) => setDestination(e.target.value)}>
                  <option value="" disabled>Choose a destination</option>
                  <option value="backlog">Backlog</option>
                  {plans.map((plan) => <option key={plan.id} value={plan.id}>{plan.name}</option>)}
                </Select>
              </Field>
            </>
          ) : (
            <>
              <Field label="Sprint name" htmlFor={id + '-name'}>
                <Input id={id + '-name'} required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="Checkout improvements" />
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Start date" htmlFor={id + '-start'} className="min-w-0">
                  <Input id={id + '-start'} type="date" required value={startDate} onChange={(e) => setStartDate(e.target.value)} />
                </Field>
                <Field label="End date" htmlFor={id + '-end'} className="min-w-0"
                  error={startDate && endDate && endDate < startDate ? 'Choose a date on or after the start.' : undefined}>
                  <Input id={id + '-end'} type="date" required min={startDate} value={endDate} onChange={(e) => setEndDate(e.target.value)} />
                </Field>
              </div>
              <p className="text-xs text-fg-muted">You start the sprint manually when the work is ready.</p>
            </>
          )}
          {change.error && <p className="text-sm text-critical" role="alert">{change.error.message}</p>}
        </fieldset>
      </form>
    </Dialog>
  );
}
