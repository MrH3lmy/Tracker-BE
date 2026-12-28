import { TaskLink } from '../tasks/TaskLink';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../authContext';
import { useBacklogView } from './useBacklogView';
import { formatDateOnlyShort } from '../../lib/dateOnly';
import { formatEnumLabel } from '../../lib/enumLabels';
import { taskStatusVariant } from '../tasks/taskStyleUtils';
import type { TaskRecord } from '../tasks/taskTypes';
import { formatMinutes, isOverdue, taskMatchesSearch } from '../tasks/taskUtils';
import { Badge, Button, cn, EmptyState, Input, SegmentedControl, Select } from '../ui';
import { CalendarDays, ChevronDown, Clock, Flag, ListChecks, Search, Target } from '../ui/icons';
import { PagedList } from './PagedList';
import { useSprintChange, type Sprint } from './useSprints';

interface Props {
  tasks: TaskRecord[];
  sprints: Sprint[];
  sprint?: Sprint;
  onPreview?: (taskId: number) => void;
  showAssigned?: boolean;
}

const isOpen = (task: TaskRecord) => task.status !== 'DONE' && task.status !== 'CANCELLED';

// Native selects clip the selected text to a single line. Mirror the full
// selection in a wrapping label and retain the native keyboard and touch picker.
export function SprintPicker({ label, sprints, value, disabled, onChange, allowBacklog }: {
  label: string;
  sprints: Sprint[];
  value?: number;
  disabled: boolean;
  onChange: (value: string) => void;
  allowBacklog?: boolean;
}) {
  const selected = sprints.find((item) => item.id === value);
  const fallback = allowBacklog ? 'Backlog' : 'Select sprint';
  return (
    <div className={cn(
      'relative flex min-h-10 min-w-0 items-center gap-2 rounded-lg border border-line bg-card px-3 py-2 text-[13px] font-medium text-fg sm:min-h-9',
      'focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/30',
      disabled ? 'bg-inset text-fg-muted' : 'hover:border-brand/50',
    )}>
      <span aria-hidden className={cn('size-2 shrink-0 rounded-full', selected?.state === 'ACTIVE' ? 'bg-positive' : selected ? 'bg-brand' : 'bg-fg-subtle')} />
      <span aria-hidden className="min-w-0 flex-1 wrap-anywhere">{selected?.name ?? fallback}</span>
      {!disabled && <ChevronDown className="size-4 shrink-0 text-fg-muted" aria-hidden />}
      <select aria-label={label} className="absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-default"
        value={value ?? ''} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
        {(allowBacklog || !selected) && <option value="" disabled={!allowBacklog}>{fallback}</option>}
        {sprints.map((item) => <option key={item.id} value={item.id}>{item.name} · {formatEnumLabel(item.state)}</option>)}
      </select>
    </div>
  );
}

export function SprintTasks(props: Props) {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const board = params.get('board');
  const source = props.onPreview ? 'drawer' : props.showAssigned ? 'planner' : 'backlog';
  const boardId = props.onPreview && board && /^[1-9]\d{0,15}$/.test(board) ? board : null;
  const scope = JSON.stringify(['tracker.backlog.v1', user?.id ?? null, source, boardId, props.sprint?.id ?? null]);
  // Remount before reading or writing another account, board or sprint's settings.
  return <ScopedTasks key={scope} {...props} scope={scope} authenticated={user != null} />;
}

function ScopedTasks({ tasks, sprints, sprint, onPreview, showAssigned, scope, authenticated }: Props & {
  scope: string;
  authenticated: boolean;
}) {
  const { view, update, changed, reset } = useBacklogView(scope, authenticated, Boolean(showAssigned));
  const { tab, search, filter, sort } = view;
  const [notice, setNotice] = useState('');
  const change = useSprintChange();
  const openSprints = useMemo(() => sprints.filter((item) => item.state !== 'CLOSED'), [sprints]);
  const { assignments, backlog, assigned } = useMemo(() => {
    const assignments = new Map<number, number>();
    for (const item of openSprints) for (const id of item.taskIds) assignments.set(id, item.id);
    const backlog: TaskRecord[] = [];
    const assigned: TaskRecord[] = [];
    for (const task of tasks) {
      const id = assignments.get(task.id);
      if (id !== undefined) {
        if (!sprint || id === sprint.id) assigned.push(task);
      } else if (isOpen(task)) {
        backlog.push(task);
      }
    }
    return { assignments, backlog, assigned };
  }, [openSprints, tasks, sprint]);

  const source = tab === 'backlog' ? backlog : assigned;
  const rows = useMemo(() => {
    const q = search.trim();
    return source.filter((task) => {
      if (filter === 'important' && !task.important) return false;
      if (filter === 'blocked' && !task.blocked && task.status !== 'BLOCKED') return false;
      if (filter === 'ready' && !task.ready) return false;
      return taskMatchesSearch(task, q) || q.replace(/^#/, '') === String(task.id);
    }).sort((a, b) => {
      if (sort === 'title') return a.title.localeCompare(b.title) || a.id - b.id;
      if (sort === 'due') return (a.dueDate || '9999').localeCompare(b.dueDate || '9999') || a.id - b.id;
      return Number(Boolean(b.important)) - Number(Boolean(a.important))
        || (b.priorityScore ?? -Infinity) - (a.priorityScore ?? -Infinity)
        || (a.position ?? Infinity) - (b.position ?? Infinity) || a.id - b.id;
    });
  }, [source, search, filter, sort]);

  const assign = (task: TaskRecord, value: string) => {
    setNotice('');
    const target = openSprints.find((item) => String(item.id) === value);
    if (value && !target) return;
    change.mutate({ action: 'assign', taskId: task.id, sprintId: target?.id ?? null }, {
      onSuccess: () => setNotice(`Moved “${task.title}” to ${target?.name ?? 'the backlog'}.`),
    });
  };
  const titleClass = 'text-start text-[15px] leading-snug font-semibold text-fg wrap-anywhere hover:text-brand hover:underline';
  const label = tab === 'backlog' ? 'Backlog tasks' : 'Assigned tasks';

  return (
    <section aria-label="Task assignments" className="@container flex min-w-0 flex-col gap-3 [&>ul]:rounded-xl [&>ul]:shadow-xs">
      <SegmentedControl<typeof tab>
        aria-label="Planning list"
        value={tab}
        onValueChange={tab => update({ tab })}
        className="w-full self-start border border-line bg-inset sm:max-w-sm [&>button]:px-1.5 [&>button]:text-[13px] [&>button[aria-selected=true]]:text-brand"
        options={[
          { value: 'backlog', label: `Backlog (${backlog.length})` },
          { value: 'assigned', label: `${sprint ? 'Sprint tasks' : 'Assigned'} (${assigned.length})` },
        ]}
      />
      <div className="grid grid-cols-2 gap-2 @xl:grid-cols-[minmax(0,1fr)_9rem_9rem] [&_input]:rounded-lg [&_input]:border-line [&_select]:rounded-lg [&_select]:border-line">
        <div className="relative col-span-2 @xl:col-span-1">
          <Search aria-hidden className="absolute top-2.5 left-3 h-4 w-4 text-fg-subtle" />
          <Input type="search" aria-label="Search planning tasks" className="pl-9" placeholder="Search tasks or #ID" value={search} onChange={(e) => update({ search: e.target.value })} />
        </div>
        <Select aria-label="Filter planning tasks" value={filter} onChange={(e) => update({ filter: e.target.value })}>
          <option value="">All tasks</option>
          <option value="important">Important</option>
          <option value="blocked">Blocked</option>
          <option value="ready">Ready</option>
        </Select>
        <Select aria-label="Sort planning tasks" value={sort} onChange={(e) => update({ sort: e.target.value })}>
          <option value="priority">Priority</option>
          <option value="due">Due date</option>
          <option value="title">Title</option>
        </Select>
      </div>
      {changed && (
        <Button size="sm" variant="ghost" className="self-start text-brand" onClick={reset}>Reset planning view</Button>
      )}
      {!openSprints.length && (
        <p className="text-sm text-fg-muted"><Link className="font-medium text-brand hover:underline" to="/sprints">Create a sprint</Link> to assign tasks.</p>
      )}
      {change.error && <p role="alert" className="text-sm text-critical">{change.error.message}</p>}
      {notice && <p role="status" className="text-sm wrap-anywhere text-positive">{notice}</p>}
      {rows.length === 0 ? (
        <EmptyState icon={ListChecks} title={filter || search ? 'No matching tasks' : tab === 'backlog' ? 'No tasks in the backlog' : 'No tasks assigned'}
          description={filter || search ? 'Try a different search or filter.' : tab === 'assigned' ? 'Switch to Backlog to add work.' : 'Unassigned open tasks appear here.'} />
      ) : (
        <PagedList label={label} rows={rows} page={view.page} onPageChange={page => update({ page })}>
          {(task) => (
            <li key={task.id} className="flex min-w-0 flex-col gap-3 px-4 py-3.5 transition-colors first:rounded-t-xl last:rounded-b-xl hover:bg-brand-soft/35 @xl:flex-row @xl:items-center @3xl:px-5">
              <div className="min-w-0 flex-1">
                {onPreview ? (
                  <button type="button" className={titleClass} onClick={() => onPreview(task.id)}>{task.title}</button>
                ) : (
                  <TaskLink className={titleClass} to={`/tasks/${task.id}`}>{task.title}</TaskLink>
                )}
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-fg-muted">
                  <span className="font-medium text-fg-subtle tabular-nums">#{task.id}</span>
                  {task.status && <Badge variant={taskStatusVariant(task.status)}>{formatEnumLabel(task.status)}</Badge>}
                  {task.important && <Badge variant="caution"><Flag className="h-3 w-3" aria-hidden />Important</Badge>}
                  {task.dueDate && <span className={cn('inline-flex items-center gap-1', isOverdue(task) && 'font-medium text-critical')}>
                    <CalendarDays className="size-3.5" aria-hidden />{isOverdue(task) ? 'Overdue' : 'Due'} {formatDateOnlyShort(task.dueDate)}
                  </span>}
                  {task.estimatedMinutes != null && <span className="inline-flex items-center gap-1">
                    <Clock className="size-3.5" aria-hidden /><span className="sr-only">Estimate </span>{formatMinutes(task.estimatedMinutes)}
                  </span>}
                  {task.priorityScore != null && isOpen(task) && <span className="inline-flex items-center gap-1 tabular-nums">
                    <Target className="size-3.5" aria-hidden />Score {task.priorityScore}
                  </span>}
                </div>
              </div>
              {openSprints.length > 0 && (
                <div className="min-w-0 @xl:w-52 @3xl:w-64">
                  <SprintPicker allowBacklog label={`Assign ${task.title}`} sprints={openSprints} value={assignments.get(task.id)}
                    disabled={!isOpen(task) || change.isPending} onChange={(value) => assign(task, value)} />
                </div>
              )}
            </li>
          )}
        </PagedList>
      )}
    </section>
  );
}
