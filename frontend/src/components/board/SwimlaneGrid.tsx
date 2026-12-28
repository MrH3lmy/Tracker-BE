import { useState, type CSSProperties } from 'react';
import { Button } from '../ui';
import { ChevronDown, ChevronRight } from '../ui/icons';
import { BoardColumn, type BoardColumnProps } from './BoardColumn';
import type { BoardColumnModel } from './boardTypes';
import { columnCounts } from './boardUtils';
import { Capacity } from './Capacity';
import type { Swimlane } from './swimlanes';

const ROW_BATCH = 8;

interface GridProps extends Omit<BoardColumnProps, 'model' | 'lane'> {
  lanes: Swimlane[];
  models: BoardColumnModel[];
  style: CSSProperties;
}

export function SwimlaneGrid({ lanes, models, style, ...props }: GridProps) {
  const [limit, setLimit] = useState(ROW_BATCH);
  const [collapsed, setCollapsed] = useState(new Set<string | null>());
  // Distribute a 24-card initial budget per column across visible lanes.
  // Loading more rows is explicit and never shrinks a cell the user has expanded.
  const batch = Math.min(8, Math.floor(24 / Math.max(1, Math.min(ROW_BATCH, lanes.length))));
  const grid = { gridTemplateColumns: style.gridTemplateColumns };
  return (
    <div style={style}>
      {!props.fullWidth && (
        <div className="sticky top-0 z-10 grid border-b border-line bg-canvas" style={grid}>
          {models.map(({ column, counts }) => (
            <div key={column.id} className="flex min-w-0 snap-start items-center gap-2 px-3 py-2 text-sm">
              <span className="truncate font-semibold" title={column.name}>{column.name}</span>
              <span className="text-fg-muted tabular-nums">{counts.total}</span>
              <Capacity column={column} />
            </div>
          ))}
        </div>
      )}
      {lanes.slice(0, limit).map((lane, index) => {
        const open = !collapsed.has(lane.value);
        const Icon = open ? ChevronDown : ChevronRight;
        return (
          <div key={JSON.stringify(lane.value)} className="border-b border-line">
            <div className="bg-inset">
              <button type="button" aria-expanded={open} aria-label={`${lane.label}, ${lane.count} ${lane.count === 1 ? 'task' : 'tasks'}`}
                className="sticky left-0 flex min-h-10 max-w-[min(80vw,32rem)] cursor-pointer items-center gap-2 px-3 text-sm hover:text-brand"
                onClick={() => {
                  const next = new Set(collapsed);
                  if (open) next.add(lane.value);
                  else next.delete(lane.value);
                  setCollapsed(next);
                }}>
                <Icon className="size-4 shrink-0" aria-hidden />
                <span className="truncate font-medium" title={lane.label}>{lane.label}</span>
                <span className="text-xs text-fg-muted tabular-nums">{lane.count}</span>
              </button>
            </div>
            {open && <div className="grid" style={grid}>
              {models.map(({ column }) => {
                const tasks = lane.cells.get(column.id) ?? [];
                return <BoardColumn {...props} key={column.id} lane={{ index, label: lane.label, batch }}
                  model={{ column, tasks, counts: columnCounts(tasks) }} />;
              })}
            </div>}
          </div>
        );
      })}
      {limit < lanes.length && <Button className="sticky left-0 m-3" disabled={props.dragActive}
        onClick={() => setLimit((n) => n + ROW_BATCH)}>
        Show more lanes ({limit} of {lanes.length})
      </Button>}
    </div>
  );
}
