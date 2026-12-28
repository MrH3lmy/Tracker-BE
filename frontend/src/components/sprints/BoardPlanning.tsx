import { useState } from 'react';
import { Link } from 'react-router-dom';
import { formatDateOnlyShort } from '../../lib/dateOnly';
import { formatEnumLabel } from '../../lib/enumLabels';
import type { TaskRecord } from '../tasks/taskTypes';
import { Button, Drawer, Select } from '../ui';
import { CalendarDays, ListTodo } from '../ui/icons';
import { SprintTasks } from './SprintTasks';
import { useSprints } from './useSprints';

interface Props {
  tasks: TaskRecord[];
  sprintId: number | null;
  onSprintChange: (id: number | null) => void;
  onPreview: (taskId: number) => void;
}

export function BoardPlanning({ tasks, sprintId, onSprintChange, onPreview }: Props) {
  const [open, setOpen] = useState(false);
  const sprints = useSprints();
  const available = sprints.data?.filter((sprint) => sprint.state !== 'CLOSED') ?? [];
  const selected = available.find((sprint) => sprint.id === sprintId);
  const active = available.find((sprint) => sprint.state === 'ACTIVE');
  const plannerLink = selected ? `/sprints?sprint=${selected.id}` : '/sprints';

  return (
    <div role="group" aria-label="Sprint planning" className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto sm:max-w-full">
      <div className="min-w-0 flex-1 sm:w-52 sm:flex-initial">
        <Select
          aria-label="Board mode"
          value={sprintId ?? ''}
          onChange={(event) => onSprintChange(event.target.value ? Number(event.target.value) : null)}
          disabled={sprints.isLoading}
        >
          <option value="">Kanban</option>
          {sprintId !== null && !selected && <option value={sprintId} disabled>{sprints.isLoading ? 'Loading…' : 'Unavailable sprint'}</option>}
          {available.map((sprint) => (
            <option key={sprint.id} value={sprint.id}>{formatEnumLabel(sprint.state)} · {sprint.name}</option>
          ))}
        </Select>
      </div>
      {sprints.isError ? (
        <Button onClick={() => void sprints.refetch()} disabled={sprints.isFetching}>Retry sprints</Button>
      ) : (
        <Button onClick={() => setOpen(true)} disabled={!sprints.data}>
          <ListTodo className="hidden size-4 sm:block" aria-hidden />Backlog
        </Button>
      )}
      <Link to={plannerLink} aria-label="Sprint planner" title="Sprint planner" className="inline-flex min-h-9 items-center gap-1.5 rounded-md px-2 text-sm font-medium text-brand hover:bg-brand-soft">
        <CalendarDays className="size-4" aria-hidden /><span className="hidden sm:inline">Plan</span>
      </Link>
      {active && !sprints.isError && (
        <span className="min-w-0 truncate text-xs text-fg-muted max-sm:basis-full">
          <span className="font-medium text-positive">Active</span> · {active.name} · Ends {formatDateOnlyShort(active.endDate)}
        </span>
      )}
      {open && (
        <Drawer open wide title="Backlog" onOpenChange={setOpen}
          description="Tasks match the current board filters. Assignments apply across all boards."
          footer={<Link className="text-sm font-medium text-brand hover:underline" to={plannerLink}>Open sprint planner</Link>}>
          {sprints.isError ? (
            <Button onClick={() => void sprints.refetch()}>Retry sprints</Button>
          ) : sprints.data && (
            <SprintTasks tasks={tasks} sprints={sprints.data} sprint={selected}
              onPreview={(id) => { setOpen(false); onPreview(id); }} />
          )}
        </Drawer>
      )}
    </div>
  );
}
