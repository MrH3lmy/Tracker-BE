import { useState } from 'react';
import { Link } from 'react-router-dom';
import { formatDateOnly } from '../../lib/dateOnly';
import { formatEnumLabel } from '../../lib/enumLabels';
import { Badge, EmptyState, Select } from '../ui';
import { CalendarDays, TrendingUp } from '../ui/icons';
import { PagedList } from './PagedList';
import { sprintSummary } from './sprintSummary';
import type { Sprint } from './useSprints';

const colors = {
  finished: 'bg-positive',
  remaining: 'bg-brand',
  carried: 'bg-caution',
  cancelled: 'bg-fg-subtle',
} as const;
const outcomes = ['finished', 'remaining', 'carried', 'cancelled'] as const;

function ReportRow({ sprint }: { sprint: Sprint }) {
  const totals = sprintSummary(sprint);
  return (
    <li className="grid min-w-0 items-center gap-5 p-4 sm:p-5 @4xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          {sprint.state === 'CLOSED'
            ? <h3 className="text-base font-semibold wrap-anywhere">{sprint.name}</h3>
            : <Link to={`/sprints?sprint=${sprint.id}`} className="text-base font-semibold wrap-anywhere text-brand hover:underline">{sprint.name}</Link>}
          <Badge variant={sprint.state === 'ACTIVE' ? 'positive' : sprint.state === 'PLANNED' ? 'brand' : 'neutral'}>{formatEnumLabel(sprint.state)}</Badge>
        </div>
        <p className="mt-1.5 flex items-center gap-1.5 text-xs text-fg-muted">
          <CalendarDays className="size-3.5 shrink-0" aria-hidden />
          <span>{formatDateOnly(sprint.startDate)} – {formatDateOnly(sprint.endDate)}</span>
        </p>
        <div aria-hidden className="mt-3 flex h-2 overflow-hidden rounded-full bg-inset">
          {outcomes.map((key) => (
            <div key={key} className={colors[key]} style={{ width: `${totals.planned ? 100 * totals[key] / totals.planned : 0}%` }} />
          ))}
        </div>
      </div>
      <dl className="grid min-w-0 grid-cols-2 gap-x-1 gap-y-3 text-xs text-fg-muted @xs:grid-cols-3 @xl:grid-cols-6 @4xl:grid-cols-3 @5xl:grid-cols-6">
        <div><dt>Planned</dt><dd className="mt-1 text-base font-semibold text-fg tabular-nums">{totals.planned}</dd></div>
        {outcomes.map((key) => (
          <div key={key}>
            <dt className="flex items-center gap-1">
              <span className={`size-2 shrink-0 rounded-full ${colors[key]}`} aria-hidden />
              {key[0].toUpperCase() + key.slice(1)}
            </dt>
            <dd className="mt-1 text-base font-semibold text-fg tabular-nums">{totals[key]}</dd>
          </div>
        ))}
        <div><dt>Focus (min)</dt><dd className="mt-1 text-base font-semibold text-fg tabular-nums">{sprint.focusMinutes}</dd></div>
      </dl>
    </li>
  );
}

export function SprintReports({ sprints }: { sprints: Sprint[] }) {
  const [state, setState] = useState('');
  const results = sprints.filter((item) => !state || item.state === state);
  return (
    <div className="@container flex flex-col gap-4 [&>ul]:rounded-xl [&>ul]:shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm text-fg-muted">Each task counts once per sprint. Carried work includes unfinished tasks returned to the backlog.</p>
        <div className="w-full sm:w-48">
          <Select className="rounded-lg border-line" aria-label="Filter sprint reports" value={state} onChange={(event) => setState(event.target.value)}>
            <option value="">All sprints</option>
            <option value="ACTIVE">Active</option>
            <option value="PLANNED">Planned</option>
            <option value="CLOSED">Closed</option>
          </Select>
        </div>
      </div>
      {results.length ? (
        <PagedList key={state} label="Sprint comparisons" rows={results}>
          {(sprint) => <ReportRow key={sprint.id} sprint={sprint} />}
        </PagedList>
      ) : (
        <EmptyState icon={TrendingUp} title="No sprints to compare"
          action={<Link className="text-sm font-medium text-brand hover:underline" to="/sprints">Open sprint planner</Link>} />
      )}
    </div>
  );
}
