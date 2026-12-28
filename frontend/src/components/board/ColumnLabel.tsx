import { cn } from '../ui';
import { Capacity } from './Capacity';
import type { BoardColumnModel } from './boardTypes';
import { statusColors } from './statusColors';

/** Both layouts use the canonical status color, even for renamed columns. */
export function ColumnLabel({ model, compact = false }: { model: BoardColumnModel; compact?: boolean }) {
  const { column, counts } = model;
  const Label = compact ? 'span' : 'h2';
  return (
    <>
      <span className={cn('size-2 shrink-0 rounded-full', statusColors[column.status ?? 'BACKLOG'])} aria-hidden />
      <Label title={column.name} className="min-w-0 truncate font-semibold">{column.name}</Label>
      <span className="rounded-md bg-fg/[.06] px-1.5 py-0.5 text-[11px] font-semibold tabular-nums">{counts.total}</span>
      {counts.blocked > 0 && (
        <span className="shrink-0 text-[11px] font-medium text-caution">{counts.blocked} blocked</span>
      )}
      {column.wipLimit != null && <span className="ms-auto"><Capacity column={column} /></span>}
    </>
  );
}
