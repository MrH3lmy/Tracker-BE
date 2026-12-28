import { Link } from 'react-router-dom';
import { useDashboardQuery } from '../hooks/useApiQueries';
import { useSprints } from '../components/sprints/useSprints';
import { sprintSummary } from '../components/sprints/sprintSummary';
import { Button, Card, CardHeader, PageHeader } from '../components/ui';
import { ChevronRight } from '../components/ui/icons';
import { formatEnumLabel } from '../lib/enumLabels';
import { formatDateOnlyShort } from '../lib/dateOnly';
import { TASK_STATUS_VALUES, type TaskStatus } from '../validation/taskStatus';

interface Summary {
  activeTasks: number;
  totalTasks: number;
  completedTasks: number;
  byStatus: Partial<Record<TaskStatus, number>>;
}

function CurrentSprint() {
  const sprints = useSprints();
  const active = sprints.data?.find((sprint) => sprint.state === 'ACTIVE');
  if (sprints.isLoading) return <p role="status">Loading sprint…</p>;
  if (sprints.isError) return <Button onClick={() => void sprints.refetch()}>Retry sprint</Button>;
  if (!active) return (
    <div className="flex flex-col gap-2">
      <h2 className="font-semibold">No active sprint</h2>
      <p className="text-sm text-fg-muted">Use the Kanban board or plan the next sprint from your backlog.</p>
      <Link className="w-fit text-sm font-medium text-brand hover:underline" to="/sprints">Plan a sprint</Link>
    </div>
  );
  const { finished, planned, remaining, cancelled } = sprintSummary(active);
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm font-medium text-brand">Active sprint · Ends {formatDateOnlyShort(active.endDate)}</p>
      <h2 className="text-xl font-semibold wrap-anywhere">{active.name}</h2>
      <div className="h-2 overflow-hidden rounded-full bg-inset" aria-hidden>
        <div className="h-full bg-positive" style={{ width: (planned ? 100 * finished / planned : 0) + '%' }} />
      </div>
      <p className="text-sm tabular-nums">{finished} of {planned} finished · {remaining} remaining{cancelled > 0 && ' · ' + cancelled + ' cancelled'}</p>
      <p className="text-sm text-fg-muted">{active.focusMinutes} minutes focused</p>
      <Link className="w-fit text-sm font-medium text-brand hover:underline" to={'/tasks/board?sprint=' + active.id}>Open sprint board</Link>
    </div>
  );
}

export function DashboardPage() {
  const query = useDashboardQuery(true);
  const stats = query.data?.ok ? query.data.data as Summary | null : null;
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Dashboard" description="Work across all projects, counted once per task."
        actions={<Link className="text-sm font-medium text-brand hover:underline" to="/today">Open Today</Link>} />
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card>
          <CardHeader title="Work by status" description="Choose a status to open its cards on the board." />
          {query.isLoading ? <p role="status">Loading tasks…</p> : !stats?.byStatus ? (
            <Button onClick={() => void query.refetch()}>Retry dashboard</Button>
          ) : (
            <>
              <dl className="mb-4 grid grid-cols-3 gap-3 border-b border-line pb-4">
                {([['Total', stats.totalTasks], ['Open', stats.activeTasks], ['Done', stats.completedTasks]] as const)
                  .map(([label, value]) => <div key={label}>
                    <dt className="text-xs text-fg-muted">{label}</dt>
                    <dd className="mt-1 text-2xl font-semibold tabular-nums">{value}</dd>
                  </div>)}
              </dl>
              <ul>
                {TASK_STATUS_VALUES.map((status) => {
                  const count = stats.byStatus[status] ?? 0;
                  return <li key={status}>
                    <Link to={'/tasks/board?status=' + status}
                      className="flex min-h-11 items-center gap-3 rounded-md px-2 text-sm hover:bg-inset hover:text-brand">
                      <span className="w-24 shrink-0">{formatEnumLabel(status)}</span>
                      <span aria-hidden className="h-1.5 flex-1 overflow-hidden rounded-full bg-inset">
                        <span className="block h-full bg-brand" style={{ width: 100 * count / Math.max(1, stats.totalTasks) + '%' }} />
                      </span>
                      <span className="min-w-8 text-right font-medium tabular-nums">{count}</span>
                      <ChevronRight className="size-4 text-fg-muted" aria-hidden />
                    </Link>
                  </li>;
                })}
              </ul>
            </>
          )}
        </Card>
        <div className="flex min-w-0 flex-col gap-4">
          <Card><CurrentSprint /></Card>
          <Card>
            <CardHeader title="Plan work" />
            <div className="flex flex-col text-sm font-medium">
              <Link className="py-2 text-brand hover:underline" to="/backlog">Review backlog</Link>
              <Link className="py-2 text-brand hover:underline" to="/tasks/board?group=PROJECT">Group tasks by project</Link>
              <Link className="py-2 text-brand hover:underline" to="/calendar/auto-plan">Schedule open tasks</Link>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
