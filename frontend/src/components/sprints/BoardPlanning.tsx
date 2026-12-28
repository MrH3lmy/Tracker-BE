import { useState } from 'react';
import { Link } from 'react-router-dom';
import { formatDateOnlyShort } from '../../lib/dateOnly';
import { formatEnumLabel } from '../../lib/enumLabels';
import type { TaskRecord } from '../tasks/taskTypes';
import { Button, Drawer } from '../ui';
import { CalendarDays, ChevronDown, Columns3, ListTodo } from '../ui/icons';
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
  const plannerLink = selected ? `/sprints?sprint=${selected.id}` : '/sprints';
  const sprintLabel = selected ? `${selected.name} · Ends ${formatDateOnlyShort(selected.endDate)}` : 'Kanban';

  return (
    <div role="group" aria-label="Sprint planning" className="flex min-w-0 items-center gap-1 max-md:flex-1">
      <label className="relative flex h-10 min-w-0 items-center gap-2 rounded-lg bg-inset px-3 text-[13px] font-medium text-fg focus-within:ring-2 focus-within:ring-brand max-md:flex-1 md:h-9 md:max-w-40 @min-[1120px]/toolbar:max-w-56">
        {selected
          ? <span className={selected.state === 'ACTIVE' ? 'size-2 shrink-0 rounded-full bg-positive' : 'size-2 shrink-0 rounded-full bg-fg-subtle'} aria-hidden />
          : <Columns3 aria-hidden className="size-4 shrink-0 text-fg-muted" />}
        <span aria-hidden className="min-w-0 truncate">{selected?.name ?? (sprintId === null ? 'Kanban' : 'Unavailable sprint')}</span>
        <ChevronDown className="ms-auto size-3.5 shrink-0 text-fg-muted" aria-hidden />
        <select
          aria-label="Board mode" title={sprintLabel}
          className="absolute inset-0 size-full cursor-pointer opacity-0"
          value={sprintId ?? ''}
          onChange={(event) => onSprintChange(event.target.value ? Number(event.target.value) : null)}
          disabled={sprints.isLoading}
        >
          <option value="">Kanban</option>
          {sprintId !== null && !selected && <option value={sprintId} disabled>{sprints.isLoading ? 'Loading…' : 'Unavailable sprint'}</option>}
          {available.map((sprint) => (
            <option key={sprint.id} value={sprint.id}>{formatEnumLabel(sprint.state)} · {sprint.name} · Ends {formatDateOnlyShort(sprint.endDate)}</option>
          ))}
        </select>
      </label>
      {sprints.isError ? (
        <Button onClick={() => void sprints.refetch()} disabled={sprints.isFetching}>Retry sprints</Button>
      ) : (
        <Button variant="ghost" aria-label="Backlog" title="Backlog" className="px-2! text-[13px]! max-md:h-10! max-[375px]:w-10!" onClick={() => setOpen(true)} disabled={!sprints.data}>
          <ListTodo className="size-4" aria-hidden /><span className="max-[375px]:hidden">Backlog</span>
        </Button>
      )}
      <Link to={plannerLink} aria-label="Sprint planner" title="Sprint planner" className="inline-flex min-h-9 items-center gap-1.5 rounded-md px-2 text-[13px] font-medium text-fg-muted hover:bg-inset max-md:size-10 max-md:justify-center">
        <CalendarDays className="size-4" aria-hidden /><span className="hidden @min-[1120px]/toolbar:inline">Plan</span>
      </Link>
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
