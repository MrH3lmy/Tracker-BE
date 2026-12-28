import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { apiJson } from '../../apiClient';
import { useTaskMutations } from '../../hooks/useApiQueries';
import { formatDateOnly } from '../../lib/dateOnly';
import { formatEnumLabel } from '../../lib/enumLabels';
import { isTaskStatus } from '../../validation/taskStatus';
import { BlockerDisclosure } from '../tasks/BlockerDisclosure';
import { ReadinessBadge } from '../tasks/ReadinessBadge';
import { buildTaskUpdateBody } from '../tasks/buildTaskUpdateBody';
import { taskStatusVariant } from '../tasks/taskStyleUtils';
import type { TaskRecord } from '../tasks/taskTypes';
import { formatMinutes, isOverdue } from '../tasks/taskUtils';
import { Badge, Button, Checkbox, Dialog, Drawer, Field, Input, Textarea } from '../ui';
import { CalendarDays, Clock, CornerUpRight, Flag, FolderKanban, Pencil, Target } from '../ui/icons';

export interface BoardTaskPanelProps {
  task: TaskRecord;
  projectName?: string;
  onClose: () => void;
  onSaved: (task: TaskRecord) => void;
}

// GET /{id} provides the full TaskResponse used by /detail without loading notes and screenshots.
async function readTask(id: number, signal: AbortSignal): Promise<TaskRecord> {
  const result = await apiJson<TaskRecord>('GET', `/api/v1/tasks/${id}`, undefined, { signal, timeoutMs: 15_000 });
  const record = result.data;
  if (!result.ok || record?.id !== id || typeof record.title !== 'string' || !isTaskStatus(record.status ?? '')
    || typeof record.important !== 'boolean' || typeof record.position !== 'number' || !('boardColumnId' in record)) {
    throw new Error('Could not load the current task.');
  }
  return record;
}

const editableFields = (task: TaskRecord) => ({
  title: task.title,
  description: task.description ?? '',
  dueDate: task.dueDate?.slice(0, 10) ?? '',
  important: Boolean(task.important),
});
type Fields = ReturnType<typeof editableFields>;
type Draft = { original: Fields; values: Fields };
const fieldNames: (keyof Fields)[] = ['title', 'description', 'dueDate', 'important'];

function TaskLinks({ ids }: { ids?: number[] }) {
  if (!ids?.length) return <span className="text-fg-subtle">None</span>;
  return ids.map((id) => (
    <Link key={id} to={`/tasks/${id}`} className="inline-flex min-h-7 items-center rounded-md bg-inset px-2 text-brand hover:underline">
      #{id}
    </Link>
  ));
}

function TaskPreview({ task }: { task: TaskRecord }) {
  const overdue = isOverdue(task);
  return (
    <>
      <div className="flex flex-col gap-2">
        <h3 className="text-xl leading-snug font-semibold wrap-anywhere text-fg">{task.title}</h3>
        {task.description && <p className="text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere text-fg-muted">{task.description}</p>}
      </div>
      <dl className="grid grid-cols-[auto_1fr] items-center gap-x-5 gap-y-3 border-y border-line py-4 text-sm text-fg">
        <dt className="flex items-center gap-2 text-fg-muted"><CalendarDays className="size-4" aria-hidden />Due date</dt>
        <dd className="flex flex-wrap items-center gap-1.5">
          {task.dueDate ? <time dateTime={task.dueDate}>{formatDateOnly(task.dueDate)}</time> : 'No due date'}
          {overdue && <Badge variant="critical">Overdue</Badge>}
        </dd>
        <dt className="flex items-center gap-2 text-fg-muted"><Target className="size-4" aria-hidden />Priority</dt>
        <dd className="flex flex-wrap items-center gap-2">
          {typeof task.priorityScore === 'number' ? <span className="tabular-nums">Score {task.priorityScore}</span> : 'Unscored'}
          {task.important && <Badge variant="caution"><Flag className="size-3" aria-hidden />Important</Badge>}
        </dd>
        {task.estimatedMinutes != null && (
          <>
            <dt className="flex items-center gap-2 text-fg-muted"><Clock className="size-4" aria-hidden />Estimate</dt>
            <dd>{formatMinutes(task.estimatedMinutes)}</dd>
          </>
        )}
      </dl>
      <section aria-label="Dependencies" className="flex flex-col gap-3">
        <h3 className="text-sm font-semibold text-fg">Dependencies</h3>
        {task.blockedReason && <p className="text-sm wrap-anywhere text-caution">{task.blockedReason}</p>}
        {task.waitingOn && <p className="text-sm wrap-anywhere text-fg-muted">Waiting on {task.waitingOn}</p>}
        {task.followUpDate && <p className="text-sm text-fg-muted">Follow up on {formatDateOnly(task.followUpDate)}</p>}
        {task.blocked && <BlockerDisclosure blockers={task.blockers} defaultOpen />}
        <dl className="grid grid-cols-2 gap-4 text-sm">
          <div>
            <dt className="text-fg-muted">Depends on</dt>
            <dd className="mt-1 flex flex-wrap gap-1"><TaskLinks ids={task.dependencyIds} /></dd>
          </div>
          <div>
            <dt className="text-fg-muted">Blocks</dt>
            <dd className="mt-1 flex flex-wrap gap-1"><TaskLinks ids={task.blockingTaskIds} /></dd>
          </div>
        </dl>
      </section>
    </>
  );
}

export function BoardTaskPanel({ task, projectName, onClose, onSaved }: BoardTaskPanelProps) {
  const formId = useId();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState('');
  const [confirmClose, setConfirmClose] = useState(false);
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  useEffect(() => () => { submitting.current = false; }, []);
  const { updateTask } = useTaskMutations();
  const detail = useQuery({
    queryKey: ['tasks', task.id, 'board-card'],
    queryFn: ({ signal }) => readTask(task.id, signal),
    enabled: !draft,
    retry: false,
    gcTime: 0,
  });
  const current = detail.data ?? task;
  const project = current.projectId === task.projectId && projectName
    ? projectName : current.projectId != null ? `Project #${current.projectId}` : 'No project';
  const changed = draft ? fieldNames.filter((key) => draft.values[key] !== draft.original[key]) : [];

  const change = (patch: Partial<Fields>) => {
    setDraft((value) => value && { ...value, values: { ...value.values, ...patch } });
    setError('');
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!draft || submitting.current || !changed.length) return;
    const { values, original } = draft;
    if (!values.title.trim()) {
      setError('Enter a title before saving.');
      return;
    }
    if (!event.currentTarget.checkValidity()) {
      setError(current.startDate ? `Enter a valid due date on or after ${formatDateOnly(current.startDate)}.` : 'Enter a valid due date.');
      return;
    }
    submitting.current = true;
    setSaving(true);
    setError('');
    try {
      // The API takes a replacement body. Merge only edited fields into a fresh record
      // and refuse conflicting changes until the user has reviewed the latest version.
      const refreshed = await detail.refetch();
      // Navigation can cancel a refetch and restore the last cached result.
      if (!submitting.current) return;
      const latest = refreshed.data;
      if (!refreshed.isSuccess || !latest) {
        setError('Could not check the latest task. Your changes are still here. Try saving again.');
        return;
      }
      const remote = editableFields(latest);
      if (changed.some((key) => remote[key] !== original[key] && remote[key] !== values[key])) {
        setError('A field you edited changed elsewhere. Cancel to review the latest task before editing again.');
        return;
      }
      const updates: Partial<TaskRecord> = {};
      if (changed.includes('title')) updates.title = values.title.trim();
      if (changed.includes('description')) updates.description = values.description || undefined;
      if (changed.includes('dueDate')) updates.dueDate = values.dueDate || undefined;
      if (changed.includes('important')) updates.important = values.important;
      const body = buildTaskUpdateBody(latest, updates);
      if (body.startDate && body.dueDate && body.dueDate < body.startDate) {
        setError(`The due date must be on or after ${formatDateOnly(body.startDate)}.`);
        return;
      }
      // Supplying IDs would replace every dependency with a BLOCKS edge, including RELATED links.
      const result = await updateTask.mutateAsync({ id: task.id, body: { ...body, dependencyIds: null } });
      if (!submitting.current) return;
      const saved = result.data as TaskRecord | null;
      if (!result.ok || saved?.id !== task.id || typeof saved.title !== 'string') {
        setError(result.status === 400
          ? 'The task failed validation. Review its dates and required fields in the full task.'
          : 'Could not confirm the save. Your changes are still here. Try again.');
        return;
      }
      onSaved(saved);
    } catch {
      setError('Could not save this task. Your changes are still here. Try again.');
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  };

  return (
    <>
      <Drawer
        open
        title={`Task #${task.id}`}
        description={<span className="flex items-center gap-1.5"><FolderKanban className="size-4 shrink-0" aria-hidden /><span className="truncate" title={project}>{project}</span></span>}
        onOpenChange={(open) => {
          if (open || saving) return;
          if (changed.length) setConfirmClose(true);
          else onClose();
        }}
        footer={draft ? (
          <>
            <Button disabled={saving} onClick={() => { setDraft(null); setError(''); }}>Cancel</Button>
            <Button type="submit" form={formId} variant="primary" disabled={saving || !changed.length}>
              {saving ? 'Saving…' : 'Save changes'}
            </Button>
          </>
        ) : (
          <>
            <Link to={`/tasks/${task.id}`} className="mr-auto inline-flex min-h-9 items-center gap-1 rounded-md text-sm font-medium text-brand hover:underline">
              Open full task <CornerUpRight className="size-4" aria-hidden />
            </Link>
            <Button
              variant="primary"
              disabled={!detail.isSuccess || detail.isFetching}
              onClick={() => {
                const original = editableFields(current);
                setDraft({ original, values: original });
              }}
            >
              <Pencil className="size-4" aria-hidden />Edit task
            </Button>
          </>
        )}
      >
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={taskStatusVariant(current.status)}>{formatEnumLabel(current.status) || 'No status'}</Badge>
            {!(current.status === 'BLOCKED' && current.blocked) && (
              <ReadinessBadge blocked={current.blocked} ready={current.ready} showReady />
            )}
          </div>
          {draft ? (
            <form id={formId} onSubmit={save} noValidate aria-busy={saving} className="flex flex-col gap-4">
              <Field htmlFor={`${formId}-title`} label="Title">
                <Input id={`${formId}-title`} autoFocus required maxLength={255} value={draft.values.title}
                  onChange={(event) => change({ title: event.target.value })} disabled={saving} />
              </Field>
              <Field htmlFor={`${formId}-description`} label="Description">
                <Textarea id={`${formId}-description`} rows={5} value={draft.values.description}
                  onChange={(event) => change({ description: event.target.value })} disabled={saving} />
              </Field>
              <Field htmlFor={`${formId}-date`} label="Due date">
                <Input id={`${formId}-date`} type="date" min={current.startDate || undefined} value={draft.values.dueDate}
                  onChange={(event) => change({ dueDate: event.target.value })} disabled={saving} />
              </Field>
              <Checkbox label="Important" checked={draft.values.important} onChange={(event) => change({ important: event.target.checked })} disabled={saving} />
              {error && <p role="alert" className="text-sm text-critical">{error}</p>}
            </form>
          ) : (
            <>
              {detail.isError && (
                <div role="alert" className="flex items-center gap-2 text-sm text-critical">
                  Could not refresh this card. Editing is unavailable.
                  <Button size="sm" onClick={() => void detail.refetch()}>Retry</Button>
                </div>
              )}
              <TaskPreview task={current} />
            </>
          )}
        </div>
      </Drawer>
      {confirmClose && (
        <Dialog open onOpenChange={setConfirmClose} title="Discard changes?" description="This task has unsaved edits."
          footer={<><Button onClick={() => setConfirmClose(false)}>Keep editing</Button><Button variant="danger" onClick={onClose}>Discard</Button></>}>
          <p className="text-sm wrap-anywhere text-fg">{draft?.values.title}</p>
        </Dialog>
      )}
    </>
  );
}
