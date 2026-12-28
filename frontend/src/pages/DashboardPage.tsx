import { Link } from 'react-router-dom';
import { statusColors } from '../components/board/statusColors';
import { useDashboardQuery } from '../hooks/useApiQueries';
import { useSprints } from '../components/sprints/useSprints';
import { sprintSummary } from '../components/sprints/sprintSummary';
import { Button, cn } from '../components/ui';
import {
  AlertTriangle, ArrowRight, CalendarDays, ChevronRight, Clock, Columns3,
  FolderKanban, Inbox, ListChecks, Timer,
} from '../components/ui/icons';
import { formatEnumLabel } from '../lib/enumLabels';
import { formatDateOnly, formatDateOnlyShort, todayDateOnlyKey } from '../lib/dateOnly';
import { TASK_STATUS_VALUES, type TaskStatus } from '../validation/taskStatus';

interface Summary {
  activeTasks: number;
  totalTasks: number;
  completedTasks: number;
  overdueTasks: number;
  dueToday: number;
  byStatus: Partial<Record<TaskStatus, number>>;
}

const panel = 'min-w-0 rounded-xl border border-line bg-card p-4 shadow-sm sm:p-5';

function WorkSummary({ stats }: { stats: Summary }) {
  const today = todayDateOnlyKey();
  const metrics = [
    { label: 'Open tasks', value: stats.activeTasks, path: '/tasks', icon: ListChecks, tone: 'bg-brand-soft text-brand' },
    { label: 'Due today', value: stats.dueToday, path: '/tasks?dueFrom=' + today + '&dueTo=' + today, icon: CalendarDays, tone: 'bg-brand-soft text-brand' },
    { label: 'Overdue', value: stats.overdueTasks, path: '/tasks?overdue=true', icon: Clock, tone: 'bg-critical-soft text-critical' },
    { label: 'Blocked', value: stats.byStatus.BLOCKED ?? 0, path: '/tasks/board?status=BLOCKED', icon: AlertTriangle, tone: 'bg-caution-soft text-caution' },
  ];

  return (
    <section aria-label="Task summary" className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
      {metrics.map(({ label, value, path, icon: Icon, tone }) => (
        <Link key={label} to={path} aria-label={label + ' ' + (value ?? 'unavailable')} className={cn(panel, 'group flex flex-col gap-2 hover:border-brand')}>
          <span className="flex items-center justify-between gap-1 text-sm font-medium text-fg-muted">
            {label}
            <span className={cn('grid size-7 shrink-0 place-items-center rounded-lg', value ? tone : 'bg-inset text-fg-subtle')}>
              <Icon className="size-4" aria-hidden />
            </span>
          </span>
          <span className="flex items-center justify-between text-3xl font-semibold tracking-tight text-fg tabular-nums">
            {value ?? '—'}
            <ChevronRight className="size-4 text-fg-subtle group-hover:text-brand" aria-hidden />
          </span>
        </Link>
      ))}
    </section>
  );
}

function StatusBreakdown({ stats }: { stats: Summary }) {
  const statuses = TASK_STATUS_VALUES.map(status => {
    const count = stats.byStatus[status] ?? 0;
    return { status, count, share: stats.totalTasks ? 100 * count / stats.totalTasks : 0 };
  });
  return (
    <section className={panel} aria-labelledby="work-by-status">
      <h2 id="work-by-status" className="font-semibold">Work by status</h2>
      <p className="mt-1 text-sm text-fg-muted">{stats.completedTasks} of {stats.totalTasks} tasks completed across all projects</p>
      <div aria-hidden className="mt-5 mb-3 flex h-3 overflow-hidden rounded-full bg-inset">
        {statuses.map(({ status, share }) => (
          <span key={status} className={statusColors[status]} style={{ width: share + '%' }} />
        ))}
      </div>
      <ul className="divide-y divide-line">
        {statuses.map(({ status, count, share }) => (
          <li key={status}>
            <Link to={'/tasks/board?status=' + status}
              className="group -mx-2 flex min-h-12 items-center gap-2 rounded-lg px-2 text-sm hover:bg-canvas hover:text-brand sm:gap-3">
              <span aria-hidden className={cn('size-2.5 shrink-0 rounded-full', statusColors[status])} />
              <span className="flex-1">{formatEnumLabel(status)}</span>
              <span className="font-semibold tabular-nums">{count}</span>
              <span className="w-12 text-right text-xs text-fg-muted tabular-nums">{Math.round(share)}%</span>
              <ChevronRight className="size-4 text-fg-subtle group-hover:text-brand" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function CurrentSprint() {
  const sprints = useSprints();
  const active = sprints.data?.find((sprint) => sprint.state === 'ACTIVE');
  if (sprints.isLoading) return <p role="status" className={panel}>Loading sprint…</p>;
  if (sprints.isError) return <Button onClick={() => void sprints.refetch()}>Retry sprint</Button>;
  if (!active) return (
    <section className={cn(panel, 'flex flex-col gap-2')}>
      <h2 className="font-semibold">No active sprint</h2>
      <p className="text-sm text-fg-muted">Use the Kanban board or plan the next sprint from your backlog.</p>
      <Link className="w-fit text-sm font-medium text-brand hover:underline" to="/sprints">Plan a sprint</Link>
    </section>
  );
  const { finished, planned, remaining, cancelled } = sprintSummary(active);
  const progress = planned ? Math.round(100 * finished / planned) : 0;
  return (
    <section className={cn(panel, 'flex flex-col gap-3')} aria-labelledby="active-sprint">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-positive-soft px-2.5 py-1 text-xs font-medium text-positive">
          <span className="size-1.5 rounded-full bg-current" aria-hidden />Active sprint
        </span>
        <span className="text-xs text-fg-muted">Ends {formatDateOnlyShort(active.endDate)}</span>
      </div>
      <h2 id="active-sprint" className="text-lg font-semibold tracking-tight wrap-anywhere">{active.name}</h2>
      <div className="flex items-center gap-3">
        <div role="progressbar" aria-label="Sprint completion" aria-valuenow={progress} className="h-2 flex-1 overflow-hidden rounded-full bg-inset">
          <div className="h-full rounded-full bg-brand" style={{ width: progress + '%' }} />
        </div>
        <span className="text-sm font-semibold text-brand tabular-nums">{progress}%</span>
      </div>
      <p className="text-sm tabular-nums">{finished} of {planned} finished · {remaining} remaining{cancelled > 0 && ' · ' + cancelled + ' cancelled'}</p>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-sm">
        <span className="inline-flex items-center gap-1.5 text-fg-muted"><Timer className="size-4" aria-hidden />{active.focusMinutes} min focused</span>
        <Link className="inline-flex min-h-9 items-center gap-1 font-medium text-brand hover:underline" to={'/tasks/board?sprint=' + active.id}>
          Open sprint board <ArrowRight className="size-4" aria-hidden />
        </Link>
      </div>
    </section>
  );
}

const shortcuts = [
  { label: 'Review backlog', path: '/backlog', icon: Inbox },
  { label: 'Group tasks by project', path: '/tasks/board?group=PROJECT', icon: FolderKanban },
  { label: 'Schedule open tasks', path: '/calendar/auto-plan', icon: CalendarDays },
];

export function DashboardPage() {
  const query = useDashboardQuery(true);
  const stats = query.data?.ok ? query.data.data as Summary | null : null;
  return (
    <div className="flex min-w-0 flex-col gap-5 text-fg">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
          <p className="mt-1 text-sm text-fg-muted">{formatDateOnly(todayDateOnlyKey())}</p>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <Link className="inline-flex min-h-10 items-center text-sm font-medium text-brand hover:underline" to="/today">Open Today</Link>
          <Link className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-brand px-4 text-sm font-medium text-brand-fg hover:bg-brand-hover" to="/tasks/board">
            <Columns3 className="size-4" aria-hidden />Open board
          </Link>
        </div>
      </header>
      {query.isLoading ? <p className={panel} role="status">Loading tasks…</p> : !stats?.byStatus ? (
        <div className={cn(panel, 'flex flex-wrap items-center justify-between gap-2 text-sm')}>
          <p role="alert">Task totals are unavailable.</p>
          <Button onClick={() => void query.refetch()}>Retry dashboard</Button>
        </div>
      ) : <WorkSummary stats={stats} />}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        {stats?.byStatus && <StatusBreakdown stats={stats} />}
        <div className="flex min-w-0 flex-col gap-4">
          <CurrentSprint />
          <nav aria-label="Plan work" className={panel}>
            <h2 className="mb-2 font-semibold">Plan work</h2>
            {shortcuts.map(({ label, path, icon: Icon }) => (
              <Link key={path} to={path} className="-mx-2 flex min-h-11 items-center gap-3 rounded-lg px-2 text-sm font-medium hover:bg-canvas hover:text-brand">
                <Icon className="size-4 text-fg-muted" aria-hidden />{label}
                <ChevronRight className="ml-auto size-4 text-fg-subtle" aria-hidden />
              </Link>
            ))}
          </nav>
        </div>
      </div>
    </div>
  );
}
