import { TaskLink } from '../tasks/TaskLink';
import { memo, type ReactNode } from 'react';
import { formatEnumLabel } from '../../lib/enumLabels';
import { statusColors } from './statusColors';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { TaskRecord } from '../tasks/taskTypes';
import { formatDateShort, formatMinutes, isOverdue } from '../tasks/taskUtils';
import { BlockerDisclosure } from '../tasks/BlockerDisclosure';
import { ReadinessBadge } from '../tasks/ReadinessBadge';
import { TaskMoveMenu } from '../tasks/TaskMoveMenu';
import type { BoardColumnRecord } from './boardTypes';
import { Badge, cn } from '../ui';
import { CalendarDays, CheckCircle2, Clock, Flag, Flame, GripVertical, ListChecks, Target } from '../ui/icons';

interface CardMetaProps {
  icon: ReactNode;
  children: ReactNode;
  /** Screen-reader name for the value, since the glyph alone does not name it. */
  label: string;
  /** `critical` pairs an overdue date with its Overdue badge; never the only channel. */
  tone?: 'subtle' | 'critical';
}

function CardMeta({ icon, children, label, tone = 'subtle' }: CardMetaProps) {
  return (
    <span
      className={cn(
        'inline-flex min-w-0 items-center gap-1 text-[11px] whitespace-nowrap',
        tone === 'critical' ? 'font-medium text-critical' : 'text-fg-subtle',
      )}
    >
      <span className={cn('shrink-0', tone === 'critical' ? 'text-critical' : 'text-fg-subtle')} aria-hidden>
        {icon}
      </span>
      <span className="sr-only">{label}: </span>
      <span className="min-w-0 truncate">{children}</span>
    </span>
  );
}

const projectColors = [
  'bg-violet-50 text-violet-700 dark:bg-violet-400/15 dark:text-violet-300',
  'bg-cyan-50 text-cyan-800 dark:bg-cyan-400/15 dark:text-cyan-200',
  'bg-indigo-50 text-indigo-700 dark:bg-indigo-400/15 dark:text-indigo-300',
  'bg-emerald-50 text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-300',
];

export interface BoardCardShellProps {
  task: TaskRecord;
  columns: BoardColumnRecord[];
  onMove: (columnId: number) => void;
  onPreview?: (id: number) => void;
  onLaneMove?: (task: TaskRecord) => void;
  projectName?: string;
  busy?: boolean;
  /** Drag activator, supplied by the sortable wrapper. Omitted in the drag overlay. */
  dragHandle?: ReactNode;
  /** The floating copy under the pointer: it genuinely floats, so it gets a shadow. */
  elevated?: boolean;
  /** The gap the lifted card left behind. */
  placeholder?: boolean;
}

/**
 * The card's presentation, with no drag wiring, so the same markup renders both
 * in the column and inside the `DragOverlay`.
 */
export const BoardCardShell = memo(function BoardCardShell({
  task,
  columns,
  onMove,
  onPreview,
  onLaneMove,
  projectName,
  busy = false,
  dragHandle,
  elevated = false,
  placeholder = false,
}: BoardCardShellProps) {
  const overdue = isOverdue(task);
  const streak = task.recurrence?.currentStreak ?? 0;
  const subtaskTotal = task.subtaskCount ?? task.subtaskIds?.length ?? 0;
  const grouped = columns.some(c => c.displayId != null && c.id === task.boardColumnId);
  const done = task.status === 'DONE';
  const estimate = formatMinutes(task.estimatedMinutes);
  const score = task.priorityScore;
  return (
    <article
      aria-label={task.title}
      className={cn(
        'group/card relative flex min-w-0 flex-col gap-2 rounded-xl border border-line bg-card px-3.5 pt-2.5 pb-3 shadow-[0_1px_3px_rgb(15_23_42/0.045)]',
        'transition-[border-color,box-shadow,opacity] hover:border-brand/35 hover:shadow-md focus-within:border-brand',
        elevated && 'border-brand shadow-lg',
        placeholder && 'opacity-40',
      )}
    >
      <div className="flex min-w-0 items-center gap-2">
        <span className="shrink-0 text-[11px] font-medium tabular-nums text-fg-subtle">#{task.id}</span>
        {projectName && (
          <span title={projectName} className={cn(
            'min-w-0 truncate rounded-md px-1.5 py-0.5 text-[11px] font-medium',
            projectColors[(task.projectId ?? 0) % projectColors.length],
          )}>{projectName}</span>
        )}
        <div className="-my-1.5 -me-1.5 ms-auto flex shrink-0 items-center text-fg-subtle">
          {dragHandle}
          <TaskMoveMenu
            taskTitle={task.title}
            columns={columns}
            currentColumnId={task.boardColumnId}
            onLaneMove={onLaneMove ? () => onLaneMove(task) : undefined}
            onMove={onMove}
            disabled={busy}
            className="relative max-md:size-10"
          />
        </div>
      </div>
      <TaskLink
        to={`/tasks/${task.id}`}
        aria-haspopup={onPreview ? 'dialog' : undefined}
        onClick={(event) => {
          if (!onPreview || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
          event.preventDefault();
          onPreview(task.id);
        }}
        className="flex min-w-0 items-start gap-1.5 rounded-xs text-sm leading-snug font-semibold tracking-[-0.012em] text-fg hover:text-brand"
      >
        {done && <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-positive" aria-hidden />}
        <span className="line-clamp-2 wrap-anywhere" title={task.title}>{task.title}</span>
      </TaskLink>
      {task.blocked && (
        <div className="flex flex-wrap items-center gap-1.5">
          <ReadinessBadge blocked={task.blocked} ready={task.ready} />
          {task.blockers && task.blockers.length > 0 && <BlockerDisclosure blockers={task.blockers} variant="inline" />}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-fg-muted">
        {grouped && task.status && (
          <span className="inline-flex items-center gap-1.5 rounded bg-inset px-1.5 py-0.5 font-medium text-fg-muted">
            <span className={cn('size-1.5 rounded-full', statusColors[task.status])} aria-hidden />
            {formatEnumLabel(task.status)}
          </span>
        )}
        {task.dueDate && (
          <CardMeta icon={<CalendarDays className="size-3.5" />} label={overdue ? 'Was due' : 'Due'} tone={overdue ? 'critical' : 'subtle'}>
            <time dateTime={task.dueDate}>{formatDateShort(task.dueDate)}</time>
          </CardMeta>
        )}
        {overdue && <Badge variant="critical">Overdue</Badge>}
        {estimate && !done && !overdue && (
          <CardMeta icon={<Clock className="size-3" />} label="Estimate">{estimate}</CardMeta>
        )}
        {subtaskTotal > 0 && (
          <CardMeta icon={<ListChecks className="size-3.5" />} label="Subtasks">
            {task.completedSubtaskCount ?? 0}/{subtaskTotal}
          </CardMeta>
        )}
        {streak > 0 && <CardMeta icon={<Flame className="size-3.5" />} label="Streak">{streak}d</CardMeta>}
        {(typeof score === 'number' || task.important) && !done && (
          <span className={cn('ms-auto inline-flex items-center gap-1 rounded font-medium',
            task.important && 'text-caution')} title={typeof score === 'number' ? 'Priority score ' + score : 'Important'}>
            {task.important ? <><Flag className="size-3 fill-current" aria-hidden /><span className="sr-only">Important</span></>
              : <Target className="size-3" aria-hidden />}
            {typeof score === 'number' && <><span className="sr-only">Priority score </span>{score}</>}
          </span>
        )}
      </div>
    </article>
  );
});

export interface BoardCardProps {
  task: TaskRecord;
  columns: BoardColumnRecord[];
  onMove: (columnId: number) => void;
  onPreview?: (id: number) => void;
  onLaneMove?: (task: TaskRecord) => void;
  projectName?: string;
  busy?: boolean;
}

export function BoardCard({ task, columns, onMove, onPreview, onLaneMove, projectName, busy = false }: BoardCardProps) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: task.id,
    disabled: busy,
  });

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      // `focus-not-obscured` (WCAG 2.2 AA): below `md` the column switcher is
      // sticky under the top bar, so a card scrolled to by the keyboard reserves
      // its height on top of the root's own scroll padding.
      className="scroll-mt-12 md:scroll-mt-0"
    >
      <BoardCardShell
        task={task}
        columns={columns}
        onMove={onMove}
        onPreview={onPreview}
        onLaneMove={onLaneMove}
        projectName={projectName}
        busy={busy}
        placeholder={isDragging}
        dragHandle={
          <button
            ref={setActivatorNodeRef}
            type="button"
            {...attributes}
            {...listeners}
            className={cn(
              'relative flex h-8 w-8 max-md:size-10 cursor-grab touch-none items-center justify-center rounded-md',
              'text-fg-subtle transition-colors duration-(--duration-fast)',
              'hover:bg-inset hover:text-fg active:cursor-grabbing active:bg-inset',
            )}
            aria-label={`Drag ${task.title} to reorder. Use the move button for a menu instead.`}
          >
            <GripVertical className="h-4 w-4" aria-hidden />
          </button>
        }
      />
    </div>
  );
}
