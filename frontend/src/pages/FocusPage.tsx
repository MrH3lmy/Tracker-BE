import { TaskLink } from '../components/tasks/TaskLink';
import { useEffect, useState } from 'react';
import { isQueryError } from '../apiClient';
import { FocusAnalyticsPanel } from '../components/focus/FocusAnalyticsPanel';
import { PagedList } from '../components/sprints/PagedList';
import { Button, Card, CardHeader, Input, PageHeader } from '../components/ui';
import { useFocusActiveQuery, useFocusSessionMutations, useFocusSessionsQuery, useSearchQuery } from '../hooks/useApiQueries';
import { addDaysToDateOnlyKey, todayDateOnlyKey } from '../lib/dateOnly';
import { formatEnumLabel } from '../lib/enumLabels';

function StartFocus() {
  const [input, setInput] = useState('');
  const [search, setSearch] = useState('');
  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(input.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [input]);
  const { startSession } = useFocusSessionMutations();
  const matches = useSearchQuery({ q: search, type: 'task', size: 8 }, search !== '' && search === input.trim());
  const tasks = matches.data?.data?.items ?? [];
  return (
    <>
      <CardHeader title="Start a session" description="Choose a task to record time against it, or start a timer without a task." />
      <div className="flex flex-wrap gap-2">
        <Input className="min-w-0 flex-1 basis-52" type="search" aria-label="Find a focus task"
          value={input} onChange={(event) => setInput(event.target.value)} placeholder="Find a task…" />
        <Button disabled={startSession.isPending} onClick={() => startSession.mutate(null)}>Start without a task</Button>
      </div>
      {startSession.data && !startSession.data.ok && <p role="alert" className="mt-2 text-sm text-critical">
        Could not start the session. Check the active timer or choose another task.
      </p>}
      {input.trim() && search === input.trim() && (
        matches.isLoading ? <p role="status">Searching…</p> :
        isQueryError(matches.data) ? <Button onClick={() => void matches.refetch()}>Retry task search</Button> :
        tasks.length === 0 ? <p role="status" className="mt-3 text-sm text-fg-muted">No matching tasks</p> :
        <ul className="mt-2 divide-y divide-line">
          {tasks.map((task) => <li key={task.id} className="flex items-center justify-between gap-3 py-2 text-sm">
            <span className="min-w-0 wrap-anywhere">{task.title}</span>
            <Button size="sm" aria-label={'Start focus on ' + task.title} disabled={startSession.isPending}
              onClick={() => startSession.mutate(task.id)}>Start</Button>
          </li>)}
        </ul>
      )}
    </>
  );
}

export function FocusPage() {
  const active = useFocusActiveQuery();
  const session = active.data?.ok ? active.data.data : null;
  const today = todayDateOnlyKey();
  const history = useFocusSessionsQuery(addDaysToDateOnlyKey(today, -29), today);
  const rows = history.data?.data;
  const finished = Array.isArray(rows) ? rows.filter((row) => row.endedAt).sort((a, b) => b.startedAt.localeCompare(a.startedAt)) : [];
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Focus" description="Time your work and review the last 30 days." />
      <Card>
        {active.isLoading ? <p role="status">Checking timer…</p> : isQueryError(active.data) ? (
          <Button onClick={() => void active.refetch()}>Retry timer</Button>
        ) : session ? (
          <CardHeader title={session.taskTitle ?? 'Focus session'} description={formatEnumLabel(session.status) + ' · Use the floating timer to pause, resume or finish.'} />
        ) : <StartFocus />}
      </Card>
      <FocusAnalyticsPanel />
      <section aria-label="Recent sessions" className="flex flex-col gap-3">
        <h2 className="font-semibold">Recent sessions</h2>
        {history.isLoading ? <p role="status">Loading sessions…</p> : isQueryError(history.data) ? (
          <Button onClick={() => void history.refetch()}>Retry session history</Button>
        ) : finished.length > 0 ? (
          <PagedList rows={finished} label="Session history">
            {(row) => <li key={row.id} className="flex items-center justify-between gap-2 px-4 py-3 text-sm">
              <div className="min-w-0">
                {row.taskId ? <TaskLink className="font-medium wrap-anywhere text-brand hover:underline"
                  to={'/tasks/' + row.taskId}>{row.taskTitle ?? 'Task #' + row.taskId}</TaskLink> : 'Independent session'}
                <p className="mt-1 text-xs text-fg-muted">{new Date(row.startedAt).toLocaleString()} · {formatEnumLabel(row.status)}</p>
              </div>
              <span className="shrink-0 font-medium tabular-nums">{row.actualMinutes ?? row.elapsedMinutes} min</span>
            </li>}
          </PagedList>
        ) : <p className="text-sm text-fg-muted">Finished sessions will appear here.</p>}
      </section>
    </div>
  );
}
