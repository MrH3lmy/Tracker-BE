import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useDroppable } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { Button, cn } from '../ui';
import { Inbox } from '../ui/icons';
import type { TaskRecord } from '../tasks/taskTypes';
import { ColumnLabel } from './ColumnLabel';
import { BoardCard } from './BoardCard';
import type { BoardColumnRecord, BoardColumnModel } from './boardTypes';

const CARD_BATCH_SIZE = 50;
const INITIAL_BOARD_CARDS = 150;

export interface BoardColumnProps {
  model: BoardColumnModel;
  columns: BoardColumnRecord[];
  onMove: (taskId: number, columnId: number) => void;
  onPreview?: (id: number) => void;
  onLaneMove?: (task: TaskRecord) => void;
  lane?: { index: number; label: string; batch: number };
  projectNames?: Map<number, string>;
  busy?: boolean;
  /** True while any card is being dragged, so drop affordances only exist during a drag. */
  dragActive?: boolean;
  /** True when the board is showing one column at a time, so it fills the width. */
  fullWidth?: boolean;
}

export function BoardColumn({
  model,
  columns,
  onMove,
  onPreview,
  onLaneMove,
  lane,
  projectNames,
  busy = false,
  dragActive = false,
  fullWidth = false,
}: BoardColumnProps) {
  const { column, tasks, counts } = model;
  const { setNodeRef, isOver } = useDroppable({
    id: lane ? `cell-${lane.index}-${column.id}` : `column-${column.id}`,
    data: { columnId: column.id, laneIndex: lane?.index },
  });
  const sectionRef = useRef<HTMLElement>(null);
  const [batch] = useState(lane?.batch ?? CARD_BATCH_SIZE);
  // Share the initial render across desktop columns. Phones show a single
  // column and swimlanes already split their own budget across rows.
  const initialLimit = lane || fullWidth ? batch :
    Math.max(1, Math.min(batch, Math.floor(INITIAL_BOARD_CARDS / Math.max(1, columns.length))));
  const [expandedLimit, setExpandedLimit] = useState<number | null>(null);
  const limit = expandedLimit ?? initialLimit;
  // Only mounted cards participate in dnd-kit. Counts and drop positions still use the full column.
  const visibleTasks = useMemo(() => tasks.slice(0, limit), [tasks, limit]);
  const visibleIds = useMemo(() => visibleTasks.map((task) => task.id), [visibleTasks]);

  useLayoutEffect(() => {
    // Continue keyboard navigation at the first revealed task, even when the button disappears.
    if (expandedLimit === null) return;
    const firstNewCard = sectionRef.current?.getElementsByTagName('article')[expandedLimit - batch];
    firstNewCard?.querySelector('a')?.focus();
  }, [batch, expandedLimit]);

  return (
    <section
      ref={sectionRef}
      aria-label={`${lane ? lane.label + ", " : ''}${column.name} column, ${counts.total} ${counts.total === 1 ? 'task' : 'tasks'}`}
      className="relative flex min-h-0 min-w-0 snap-start flex-col px-1.5"
    >
      {fullWidth || lane ? (
        <h2 className="sr-only">{column.name}</h2>
      ) : (
        <header className="flex min-h-11 shrink-0 items-center gap-2 px-1 text-[13px]">
          <ColumnLabel model={model} />
        </header>
      )}
      <div
        ref={setNodeRef}
        className={cn(
          'flex flex-col gap-2.5 rounded-xl px-1 pt-1.5 pb-4 transition-colors',
          lane ? 'min-h-24 flex-1' : 'md:min-h-0 md:flex-1 md:overflow-y-auto md:overscroll-contain',
          dragActive && isOver && 'bg-brand-soft outline-2 -outline-offset-2 outline-dashed outline-brand',
        )}
      >
        <SortableContext items={visibleIds} strategy={verticalListSortingStrategy}>
          {visibleTasks.length > 0 ? (
            visibleTasks.map((task) => (
              <BoardCard
                key={task.id}
                task={task}
                columns={columns}
                busy={busy}
                onPreview={onPreview}
                onLaneMove={onLaneMove}
                projectName={task.projectId != null ? projectNames?.get(task.projectId) : undefined}
                onMove={(columnId) => onMove(task.id, columnId)}
              />
            ))
          ) : lane ? (
            <p className="rounded-md border border-dashed border-line px-2 py-5 text-center text-xs text-fg-subtle">Drop here</p>
          ) : (
            /*
              A designed empty column, not a dashed grey box -- and deliberately
              *not* a live region. `contextual-live-badge-updates`: "don't make
              every badge a competing live region". The previous board gave every
              empty column its own `role="status"`, so a board with three empty
              columns announced three competing statuses. The board now has exactly
              one, in its toolbar.
            */
            <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-line-strong bg-card/40 px-3 py-8 text-center">
              <Inbox className="h-5 w-5 text-fg-subtle" aria-hidden />
              <p className="text-[13px] font-medium text-fg-muted">Nothing in {column.name}</p>
              <p className="max-w-[15rem] text-[11px] text-fg-subtle">
                Drag a card here, or use a task&rsquo;s move menu.
              </p>
            </div>
          )}
        </SortableContext>
        {visibleTasks.length < tasks.length && (
          <Button
            disabled={dragActive}
            onClick={() => setExpandedLimit(limit + batch)}
            aria-label={`Show more tasks in ${column.name}, ${visibleTasks.length} of ${counts.total} shown`}
          >
            Show more ({visibleTasks.length} of {counts.total})
          </Button>
        )}
      </div>
    </section>
  );
}
