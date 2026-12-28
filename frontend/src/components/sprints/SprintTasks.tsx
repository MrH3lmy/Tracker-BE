import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatDateOnlyShort } from '../../lib/dateOnly';
import { formatEnumLabel } from '../../lib/enumLabels';
import { taskStatusVariant } from '../tasks/taskStyleUtils';
import type { TaskRecord } from '../tasks/taskTypes';
import { taskMatchesSearch } from '../tasks/taskUtils';
import { Badge, EmptyState, Input, SegmentedControl, Select } from '../ui';
import { Flag, ListChecks, Search } from '../ui/icons';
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

export function SprintTasks({ tasks, sprints, sprint, onPreview, showAssigned }: Props) {
  const [tab, setTab] = useState<'backlog' | 'assigned'>(showAssigned ? 'assigned' : 'backlog');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('');
  const [sort, setSort] = useState('priority');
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
  const titleClass = 'text-start text-sm font-medium text-fg wrap-anywhere hover:text-brand hover:underline';
  const label = tab === 'backlog' ? 'Backlog tasks' : 'Assigned tasks';

  return (
    <section aria-label="Task assignments" className="flex min-w-0 flex-col gap-3">
      <SegmentedControl
        aria-label="Planning list"
        value={tab}
        onValueChange={setTab}
        className="w-full sm:max-w-sm"
        options={[
          { value: 'backlog', label: `Backlog (${backlog.length})` },
          { value: 'assigned', label: `${sprint ? 'Sprint tasks' : 'Assigned'} (${assigned.length})` },
        ]}
      />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-[minmax(0,1fr)_9rem_9rem]">
        <div className="relative col-span-2 sm:col-span-1">
          <Search aria-hidden className="absolute top-2.5 left-3 h-4 w-4 text-fg-subtle" />
          <Input type="search" aria-label="Search planning tasks" className="pl-9" placeholder="Search tasks or #ID" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Select aria-label="Filter planning tasks" value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="">All tasks</option>
          <option value="important">Important</option>
          <option value="blocked">Blocked</option>
          <option value="ready">Ready</option>
        </Select>
        <Select aria-label="Sort planning tasks" value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="priority">Priority</option>
          <option value="due">Due date</option>
          <option value="title">Title</option>
        </Select>
      </div>
      {!openSprints.length && (
        <p className="text-sm text-fg-muted"><Link className="font-medium text-brand hover:underline" to="/sprints">Create a sprint</Link> to assign tasks.</p>
      )}
      {change.error && <p role="alert" className="text-sm text-critical">{change.error.message}</p>}
      {notice && <p role="status" className="text-sm wrap-anywhere text-positive">{notice}</p>}
      {rows.length === 0 ? (
        <EmptyState icon={ListChecks} title={filter || search ? 'No matching tasks' : tab === 'backlog' ? 'No tasks in the backlog' : 'No tasks assigned'}
          description={filter || search ? 'Try a different search or filter.' : tab === 'assigned' ? 'Switch to Backlog to add work.' : 'Unassigned open tasks appear here.'} />
      ) : (
        <PagedList key={JSON.stringify([tab, search, filter, sort])} label={label} rows={rows}>
          {(task) => (
            <li key={task.id} className="flex min-w-0 flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                {onPreview ? (
                  <button type="button" className={titleClass} onClick={() => onPreview(task.id)}>{task.title}</button>
                ) : (
                  <Link className={titleClass} to={`/tasks/${task.id}`}>{task.title}</Link>
                )}
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-fg-muted">
                  <span className="font-mono">#{task.id}</span>
                  {task.status && <Badge variant={taskStatusVariant(task.status)}>{formatEnumLabel(task.status)}</Badge>}
                  {task.important && <Badge variant="caution"><Flag className="h-3 w-3" aria-hidden />Important</Badge>}
                  {task.priorityScore != null && <span>Score {task.priorityScore}</span>}
                  {task.dueDate && <span>Due {formatDateOnlyShort(task.dueDate)}</span>}
                </div>
              </div>
              {openSprints.length > 0 && (
                <div className="min-w-0 sm:w-44">
                  <Select aria-label={`Assign ${task.title}`} value={assignments.get(task.id) ?? ''}
                    disabled={!isOpen(task) || change.isPending} onChange={(e) => assign(task, e.target.value)}>
                    <option value="">Backlog</option>
                    {openSprints.map((item) => <option key={item.id} value={item.id}>{item.name} · {formatEnumLabel(item.state)}</option>)}
                  </Select>
                </div>
              )}
            </li>
          )}
        </PagedList>
      )}
    </section>
  );
}
