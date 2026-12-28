import { formatEnumLabel } from '../../lib/enumLabels';
import { cn } from '../ui';
import { Capacity } from './Capacity';
import type { BoardColumnModel } from './boardTypes';
import { statusColors } from './statusColors';

/** Both layouts use the canonical status color, even for renamed columns. */
export function ColumnLabel({ model, compact = false }: { model: BoardColumnModel; compact?: boolean }) {
  const { column, counts } = model;
  const Label = compact ? 'span' : 'h2';
  const details = column.unmapped
    ? 'These tasks have no mapped column. Assign their statuses in board settings.'
    : column.members && 'Drop to set ' + formatEnumLabel(column.status) + '. Includes ' +
      column.members.map(item => formatEnumLabel(item.status)).join(', ') + '.';
  return (
    <>
      <span className={cn('size-2 shrink-0 rounded-full', column.unmapped ? 'bg-caution' : statusColors[column.status ?? 'BACKLOG'])} aria-hidden />
      <Label title={details || column.name} className="min-w-0 font-semibold">
        <span className="block truncate">{column.name}</span>
        {column.members && !column.unmapped && (
          <span className="block truncate text-[11px] font-normal text-fg-muted">Drop to set {formatEnumLabel(column.status)}</span>
        )}
      </Label>
      <span className="rounded-md bg-fg/[.06] px-1.5 py-0.5 text-[11px] font-semibold tabular-nums">{counts.total}</span>
      {counts.blocked > 0 && (
        <span className="shrink-0 text-[11px] font-medium text-caution">{counts.blocked} blocked</span>
      )}
      {column.wipLimit != null && <span className="ms-auto"><Capacity column={column} /></span>}
    </>
  );
}
