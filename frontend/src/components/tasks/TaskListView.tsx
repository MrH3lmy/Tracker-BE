import { useId, useMemo, useRef, useState } from 'react';
import { Button } from '../ui';
import { TaskRow, type TaskRowActions } from './TaskRow';
import type { TaskTreeNode } from './taskTypes';

export const TASK_PAGE_SIZE = 50;

export interface TaskListViewProps extends TaskRowActions {
  tasks: TaskTreeNode[];
  totalCount: number;
  /** projectId -> project name, resolved once from the already-cached projects query (no N+1). */
  projectNames: Map<number, string>;
  label: string;
}

interface PageNode {
  task: TaskTreeNode;
  children: PageNode[];
  continued: boolean;
}

// Count every row in display order, including subtasks. Keep ancestors from the
// preceding page as labels, and leave the original task intact for progress and actions.
function taskPage(tasks: TaskTreeNode[], start: number): PageNode[] {
  let index = 0;
  const end = start + TASK_PAGE_SIZE;
  function visit(branch: TaskTreeNode[]): PageNode[] {
    const rows: PageNode[] = [];
    for (const task of branch) {
      if (index === end) break;
      const continued = index++ < start;
      const children = task.subtasks.length ? visit(task.subtasks) : [];
      if (!continued || children.length) rows.push({ task, children, continued });
    }
    return rows;
  }
  return visit(tasks);
}

interface TaskBranchProps {
  tasks: PageNode[];
  depth: number;
  projectNames: Map<number, string>;
  actions: TaskRowActions;
}

function TaskBranch({ tasks, depth, projectNames, actions }: TaskBranchProps) {
  return tasks.map(({ task, children, continued }) => {
    const subtasks = children.length > 0 && (
      <ul className="divide-y divide-line border-t border-line" aria-label={`Subtasks of ${task.title}`}>
        <TaskBranch tasks={children} depth={depth + 1} projectNames={projectNames} actions={actions} />
      </ul>
    );
    if (continued) {
      return (
        <li key={task.id}>
          <p className="px-3 py-2 text-sm text-fg-muted">{task.title} (continued)</p>
          {subtasks}
        </li>
      );
    }
    return (
      <TaskRow
        key={task.id}
        task={task}
        depth={depth}
        projectName={task.projectId === undefined ? undefined : projectNames.get(task.projectId)}
        {...actions}
      >
        {subtasks}
      </TaskRow>
    );
  });
}

/**
 * A real `<ul>`/`<li>` list, not a `role="table"` grid of `div`s: the page's own design-system
 * override (`pages/tasks-workspace.md`, "Avoid: Div soup with no semantics") rules that out, and
 * the fixed 7-column grid it replaced is what forced horizontal scrolling on phones. Subtasks stay
 * nested inside their parent's `<li>`, so the hierarchy survives as structure and not just indent.
 */
export function TaskListView({ tasks, totalCount, projectNames, label, ...actions }: TaskListViewProps) {
  const [page, setPage] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);
  const rangeId = useId();
  const lastPage = Math.max(0, Math.ceil(totalCount / TASK_PAGE_SIZE) - 1);
  const currentPage = Math.min(page, lastPage);
  const start = currentPage * TASK_PAGE_SIZE;
  const rows = useMemo(() => taskPage(tasks, start), [tasks, start]);
  const changePage = (next: number) => {
    setPage(next);
    window.requestAnimationFrame(() => {
      listRef.current?.focus({ preventScroll: true });
      listRef.current?.scrollIntoView?.({ block: 'start' });
    });
  };

  return (
    <>
      <ul
        ref={listRef}
        tabIndex={-1}
        className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-card"
        aria-label={label}
        aria-describedby={lastPage > 0 ? rangeId : undefined}
      >
        <TaskBranch tasks={rows} depth={0} projectNames={projectNames} actions={actions} />
      </ul>
      {lastPage > 0 && (
        <nav aria-label="Task pages" className="flex flex-wrap items-center justify-between gap-2">
          <Button disabled={currentPage === 0} onClick={() => changePage(currentPage - 1)}>Previous</Button>
          <span id={rangeId} className="text-sm text-fg-muted tabular-nums">
            {start + 1}–{Math.min(start + TASK_PAGE_SIZE, totalCount)} of {totalCount}
          </span>
          <Button disabled={currentPage === lastPage} onClick={() => changePage(currentPage + 1)}>Next</Button>
        </nav>
      )}
    </>
  );
}
