import { cn } from '../ui';
import type { BoardColumnRecord } from './boardTypes';
import { atCapacity } from './swimlanes';

export function Capacity({ column }: { column: BoardColumnRecord }) {
  if (column.wipLimit == null) return null;
  const full = atCapacity(column);
  return (
    <span
      className={cn('inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium tabular-nums',
        full ? 'bg-caution-soft text-caution' : 'bg-inset text-fg-muted')}
      title="Counts the whole board, including hidden cards"
      aria-label={`${column.name} work limit, ${column.usage} of ${column.wipLimit} across the board`}
    >
      {full ? 'Full' : 'WIP'} {column.usage}/{column.wipLimit}
    </span>
  );
}
