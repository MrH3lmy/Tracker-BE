import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { isQueryError } from '../apiClient';
import { SectionTabs } from '../components/SectionTabs';
import { SprintDialog, type SprintEditor } from '../components/sprints/SprintDialog';
import { SprintReports } from '../components/sprints/SprintReports';
import { SprintPicker, SprintTasks } from '../components/sprints/SprintTasks';
import { sprintSummary } from '../components/sprints/sprintSummary';
import { useSprintChange, useSprints, type Sprint } from '../components/sprints/useSprints';
import type { TaskRecord } from '../components/tasks/taskTypes';
import { Badge, Button, Card, EmptyState } from '../components/ui';
import { CalendarDays, Clock, Columns3, Plus } from '../components/ui/icons';
import { useTasksQuery } from '../hooks/useApiQueries';
import { formatDateOnly } from '../lib/dateOnly';
import { formatEnumLabel } from '../lib/enumLabels';

const tabs = [
  { path: '/backlog', label: 'Backlog' },
  { path: '/sprints', label: 'Sprints' },
  { path: '/reports', label: 'Reports' },
];
const titles = { backlog: 'Backlog', sprints: 'Sprints', reports: 'Sprint reports' };
type View = keyof typeof titles;

function SprintPlanner({ tasks, sprints }: { tasks: TaskRecord[]; sprints: Sprint[] }) {
  const [params, setParams] = useSearchParams();
  const [editor, setEditor] = useState<SprintEditor | null>(null);
  const change = useSprintChange();
  const active = sprints.find((sprint) => sprint.state === 'ACTIVE');
  const open = sprints.filter((sprint) => sprint.state !== 'CLOSED');
  const requested = params.get('sprint');
  const selected = requested ? open.find((item) => String(item.id) === requested) : open[0];
  const summary = selected && sprintSummary(selected);
  const percent = summary?.planned ? Math.round(100 * summary.finished / summary.planned) : 0;
  const select = (id?: number) => {
    setEditor(null);
    change.reset();
    setParams(id ? { sprint: String(id) } : {});
  };

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {open.length > 0 && (
          <div className="min-w-0 flex-1 sm:max-w-xs">
            <SprintPicker value={selected?.id} sprints={open} label="Select sprint" onChange={(value) => select(Number(value))} disabled={change.isPending} />
          </div>
        )}
        <Button className="rounded-lg shadow-xs" variant="primary" onClick={() => { change.reset(); setEditor({ action: 'create' }); }} disabled={change.isPending}>
          <Plus aria-hidden className="size-4" />New sprint
        </Button>
      </div>
      {selected && summary ? (
        <>
          <Card className="rounded-xl p-4 shadow-xs sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-xl font-bold tracking-tight wrap-anywhere">{selected.name}</h3>
                  <Badge variant={selected.state === 'ACTIVE' ? 'positive' : 'brand'}>{formatEnumLabel(selected.state)}</Badge>
                </div>
                <p className="mt-2 flex items-center gap-1.5 text-[13px] text-fg-muted">
                  <CalendarDays className="size-4 shrink-0" aria-hidden />
                  <span>{formatDateOnly(selected.startDate)} – {formatDateOnly(selected.endDate)}</span>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Link to={`/tasks/board?sprint=${selected.id}`} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-brand-soft px-3 text-sm font-semibold text-brand hover:underline">
                  <Columns3 className="size-4" aria-hidden />Open board
                </Link>
                {selected.state === 'PLANNED' ? (
                  <>
                    <Button disabled={change.isPending} onClick={() => setEditor({ action: 'edit', sprint: selected })}>Edit sprint</Button>
                    <Button variant="primary" disabled={Boolean(active) || change.isPending}
                      onClick={() => change.mutate({ action: 'start', id: selected.id })}>Start sprint</Button>
                  </>
                ) : (
                  <Button onClick={() => setEditor({ action: 'close', sprint: selected })}>Close sprint</Button>
                )}
              </div>
            </div>
            {selected.state === 'PLANNED' && active && (
              <p className="mt-3 text-sm text-fg-muted">Close <button className="wrap-anywhere text-brand hover:underline" onClick={() => select(active.id)}>{active.name}</button> before starting this sprint.</p>
            )}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4 text-[13px] text-fg-muted tabular-nums">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="text-xl font-bold tracking-tight text-brand">{percent}%</span>
                <span className="font-medium text-fg">{summary.finished} of {summary.planned} finished</span>
                <span>{summary.remaining} remaining{summary.cancelled > 0 && ` · ${summary.cancelled} cancelled`}</span>
              </div>
              <span className="inline-flex items-center gap-1.5"><Clock className="size-3.5" aria-hidden />{selected.focusMinutes} min focused</span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-inset" role="progressbar" aria-label="Sprint completion" aria-valuenow={percent}>
              <div className="h-full rounded-full bg-brand" style={{ width: `${percent}%` }} />
            </div>
            {change.error && <p role="alert" className="mt-2 text-sm text-critical">{change.error.message}</p>}
          </Card>
          <SprintTasks key={selected.id} tasks={tasks} sprints={sprints} sprint={selected} showAssigned />
        </>
      ) : (
        <EmptyState icon={CalendarDays} title={requested ? 'This sprint is unavailable' : 'No open sprints'}
          description="Create a sprint to plan work from the backlog. Closed sprints are available in Reports."
          action={<Link to="/reports" className="text-sm font-medium text-brand hover:underline">View reports</Link>} />
      )}
      {editor && <SprintDialog editor={editor} plans={open.filter((item) => item.state === 'PLANNED')} onCancel={() => setEditor(null)} onSaved={select} />}
    </div>
  );
}

function PlanningWorkspace({ view, sprints }: { view: 'backlog' | 'sprints'; sprints: Sprint[] }) {
  const tasks = useTasksQuery('active');
  if (tasks.isLoading) return <p role="status">Loading tasks…</p>;
  if (tasks.isError || isQueryError(tasks.data) || !Array.isArray(tasks.data?.data)) {
    return <p role="alert">Could not load tasks. <Button onClick={() => void tasks.refetch()}>Retry tasks</Button></p>;
  }
  return view === 'sprints'
    ? <SprintPlanner tasks={tasks.data.data} sprints={sprints} />
    : <SprintTasks tasks={tasks.data.data} sprints={sprints} />;
}

export function SprintPage({ view }: { view: View }) {
  const sprints = useSprints();
  return (
    <div className="w-full min-w-0 pb-5">
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-fg">{titles[view]}</h1>
          {view === 'backlog' && <p className="mt-1 text-sm text-fg-muted">Open tasks waiting for a sprint.</p>}
        </div>
        <SectionTabs items={tabs} ariaLabel="Sprint views" />
      </header>
      {sprints.isLoading ? (
        <p role="status">Loading sprints…</p>
      ) : sprints.isError || !sprints.data ? (
        <p role="alert">Could not load sprints. <Button onClick={() => void sprints.refetch()}>Retry sprints</Button></p>
      ) : view === 'reports' ? (
        <SprintReports sprints={sprints.data} />
      ) : (
        <PlanningWorkspace view={view} sprints={sprints.data} />
      )}
    </div>
  );
}
