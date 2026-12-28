import { useMemo } from 'react';
import { BoardSearchButton } from './BoardSearchButton';
import type { ProjectRecord } from '../projects/projectTypes';
import type { TaskRecord } from '../tasks/taskTypes';
import { Button, Field, Input, Select, Popover, PopoverContent, PopoverTrigger } from '../ui';
import { Filter, Search, X } from '../ui/icons';
import { FILTERS, taskTags, type FilterName, type Filters } from './boardViews';
import type { BoardColumnRecord } from './boardTypes';

interface Props {
  tasks: TaskRecord[];
  projects: ProjectRecord[];
  columns: BoardColumnRecord[];
  filters: Filters;
  allProjects: boolean;
  compact: boolean;
  onChange: (name: FilterName, value: string) => void;
  onClear: () => void;
}

export function BoardFilters({ tasks, projects, columns, filters, allProjects, compact, onChange, onClear }: Props) {
  const count = FILTERS.filter((field) => field !== 'q' && filters[field]).length;
  const tags = useMemo(() => {
    const unique = new Set<string>();
    for (const task of tasks) for (const tag of taskTags(task)) unique.add(tag);
    return Array.from(unique).sort();
  }, [tasks]);
  const selectedProject = projects.find((project) => String(project.id) === filters.project);
  const selectedColumn = columns.find((column) => column.status === filters.status);

  const search = (
    <label className="relative min-w-0">
      <Search aria-hidden className="absolute top-2.5 left-2.5 size-4 text-fg-subtle" />
      <Input type="search" aria-label="Search board tasks" placeholder="Find task or #ID"
        className="rounded-lg! border-line-strong! pl-8! text-[13px]! md:w-40! @min-[1170px]/toolbar:w-48!"
        value={filters.q} onChange={(event) => onChange('q', event.target.value)} />
    </label>
  );
  const activeFilters = [
    filters.project === 'none' ? 'Unassigned' : selectedProject?.name,
    filters.priority && (filters.priority === 'important' ? 'Important' : 'Unflagged'),
    selectedColumn?.name, filters.tag && '#' + filters.tag, compact && filters.q,
  ].filter(Boolean).join(' · ');

  return (
    <div className="flex min-w-0 items-center gap-1.5 md:ms-auto">
      {!compact && search}
      <Popover>
        <PopoverTrigger asChild>
          <Button variant="ghost" aria-label="Filters" title={activeFilters || 'Filters'} className="rounded-lg! px-2! text-[13px]! max-md:h-10!">
            <Filter className="h-4 w-4" aria-hidden />
            <span className="hidden @min-[1170px]/toolbar:inline">Filters</span>
            {(count > 0 || (compact && filters.q)) && <span className="rounded bg-brand-soft px-1.5 text-brand">{count + Number(compact && Boolean(filters.q))}</span>}
          </Button>
        </PopoverTrigger>
        <PopoverContent aria-label="Board filters" className="flex max-h-[var(--radix-popover-content-available-height)] max-w-[calc(100vw-1rem)] flex-col gap-3 overflow-y-auto">
          {compact && search}
          {activeFilters && <p className="text-xs font-medium text-brand wrap-anywhere">{activeFilters}</p>}
          <Field label="Project" htmlFor="board-project">
            <Select id="board-project" value={filters.project} onChange={(event) => onChange('project', event.target.value)}>
              <option value="">All projects on this board</option>
              {allProjects && <option value="none">Unassigned</option>}
              {filters.project && filters.project !== 'none' && !selectedProject && <option value={filters.project}>Unavailable project</option>}
              {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
            </Select>
          </Field>
          <Field label="Priority" htmlFor="board-priority">
            <Select id="board-priority" value={filters.priority} onChange={(event) => onChange('priority', event.target.value)}>
              <option value="">All priorities</option>
              <option value="important">High priority · Important</option>
              <option value="unflagged">Unflagged</option>
            </Select>
          </Field>
          <Field label="Status" htmlFor="board-status">
            <Select id="board-status" value={filters.status} onChange={(event) => onChange('status', event.target.value)}>
              <option value="">All statuses</option>
              {columns.map((column) => column.status && <option key={column.id} value={column.status}>{column.name}</option>)}
            </Select>
          </Field>
          <Field label="Tag" htmlFor="board-tag" hint="Add #tags to a task title or description.">
            <Select id="board-tag" value={filters.tag} onChange={(event) => onChange('tag', event.target.value)}>
              <option value="">All tags</option>
              {filters.tag && !tags.includes(filters.tag) && <option value={filters.tag}>#{filters.tag}</option>}
              {tags.map((tag) => <option key={tag} value={tag}>#{tag}</option>)}
            </Select>
          </Field>
          <BoardSearchButton />
        </PopoverContent>
      </Popover>
      {(count > 0 || filters.q) && (
        <Button variant="ghost" size="sm" iconOnly onClick={onClear} aria-label="Clear board filters" title="Clear board filters">
          <X className="size-4" aria-hidden />
        </Button>
      )}
    </div>
  );
}
