import { useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { isQueryError } from '../apiClient';
import { useAnnouncement } from '../announcementContext';
import { useBoards } from '../hooks/useBoards';
import { BoardScrollControls } from '../components/board/BoardScrollControls';
import { BoardControls } from '../components/board/BoardControls';
import { BoardFilters } from '../components/board/BoardFilters';
import { BoardTaskPanel } from '../components/board/BoardTaskPanel';
import {
  boardColumns, FILTERS, groupByColumn, insertionIndex, matchesBoardFilters, readFilters,
} from '../components/board/boardViews';
import { BoardColumn } from '../components/board/BoardColumn';
import { BoardCardShell } from '../components/board/BoardCard';
import { BoardSkeleton } from '../components/board/BoardSkeleton';
import {
  MAX_COLUMN_WIDTH_PX,
  MIN_COLUMN_WIDTH_PX,
  buildColumnModels,
  fitsAllColumns,
  fittedColumnWidth,
  resolveDrop,
  summariseBoard,
} from '../components/board/boardUtils';
import { useElementWidth } from '../components/board/useElementWidth';
import type { TaskRecord } from '../components/tasks/taskTypes';
import { matchesFocus, type Focus } from '../components/scheduler/schedulerStyleUtils';
import { useBoardColumnsQuery, useProjectsQuery, useTaskMutations, useTasksQuery } from '../hooks/useApiQueries';
import { Button, EmptyState, SegmentedControl, cn } from '../components/ui';
import { Columns3, RefreshCw } from '../components/ui/icons';
import { useUndoToast } from '../undoToastContext';
import { SectionTabs } from '../components/SectionTabs';
import { TASK_VIEW_TABS } from '../router/routes';
import { useMediaQuery } from '../components/shell/useMediaQuery';

const focusOptions = [
  { value: 'all' as Focus, label: 'All' },
  { value: 'work' as Focus, label: 'Work' },
  { value: 'training' as Focus, label: 'Training & Life' },
];

/** Phones use a switcher. Desktop sizes its columns to the actual board width. */
const MULTI_COLUMN_QUERY = '(min-width: 768px)';
const SCROLL_COLUMN_WIDTH_PX = 276;
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

const isFocus = (value: string | null): value is Focus =>
  value === 'all' || value === 'work' || value === 'training';

/**
 * The Kanban board.
 *
 * Design: `design-system/tracker-v2/pages/board.md` ("Ruled Board").
 * Research: `design-system/tracker-v2/research/board-kanban/`.
 *
 * The board is a ruled instrument rather than a page of cards: full-bleed and
 * viewport-height on desktop, with the column rail scrolling horizontally, each
 * column body scrolling vertically, column headers staying put, and the page not
 * scrolling at all (`Data-Dense Dashboard`: "overflow: auto", "sticky headers";
 * `horizontal-scroll`: the region scrolls, never the page).
 *
 * Backend truth is untouched: `task.blocked`, `task.ready` and `task.blockers[]`
 * are rendered and aggregated exactly as the API reports them. Neither axis is
 * ever derived from the other.
 */
export function BoardPage() {
  const boards = useBoards();
  const projectsQuery = useProjectsQuery();
  const navigate = useNavigate();
  const location = useLocation();
  const [notice, setNotice] = useState<{ text: string; taskId: number } | null>(null);
  const columnsQuery = useBoardColumnsQuery();
  const tasksQuery = useTasksQuery('active');
  const { moveTask } = useTaskMutations();
  const { showUndo } = useUndoToast();
  const { announce } = useAnnouncement();
  const showAllColumns = useMediaQuery(MULTI_COLUMN_QUERY);
  const prefersReducedMotion = useMediaQuery(REDUCED_MOTION_QUERY);
  const [availableWidth, measureBoard] = useElementWidth<HTMLDivElement>();
  const [activeTaskId, setActiveTaskId] = useState<number | null>(null);

  /*
    `deep-linking`: "URLs should reflect current state for sharing. Do: update
    URL on state/view changes. Don't: static URLs for dynamic content." The
    focus filter and the mobile column selection previously lived only in
    `useState`, so a filtered board could not be bookmarked or shared.

    The two pieces of state get *different* history treatment, because they are
    different kinds of change (`back-button`: "users expect back to work
    predictably"):

      - The focus filter REPLACES the current entry. It is a filter on one view,
        and toggling a three-way segmented control should not bury the page the
        user arrived from under three history entries.
      - The mobile column selection PUSHES a new entry. Below `md` it is the
        board's primary navigation -- picking a column is moving to a different
        view of the board -- so Back must return to the column you came from,
        which on Android is the system back gesture.
  */
  const [searchParams, setSearchParams] = useSearchParams();
  const focusParam = searchParams.get('focus');
  const focus: Focus = isFocus(focusParam) ? focusParam : 'all';

  const updateParams = (mutate: (params: URLSearchParams) => void, { replace }: { replace: boolean }) => {
    setSearchParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        mutate(next);
        return next;
      },
      { replace },
    );
  };

  const setFocus = (next: Focus) =>
    updateParams(
      (params) => {
        if (next === 'all') params.delete('focus');
        else params.set('focus', next);
        // A column selected under one filter may hold nothing under the next, so
        // the column falls back to the first rather than showing a phantom
        // empty board.
        params.delete('column');
      },
      { replace: true },
    );

  const setVisibleColumnId = (columnId: number, isFirst: boolean) =>
    updateParams(
      (params) => {
        if (isFirst) params.delete('column');
        else params.set('column', String(columnId));
      },
      { replace: false },
    );

  const boardId = searchParams.get('board');
  const selected = boards.list.data?.find((board) => String(board.id) === boardId);
  const missing = boardId !== null && !selected;
  const filters = useMemo(() => readFilters(searchParams), [searchParams]);
  const selectBoard = (id: number | null, replace = false) => {
    setNotice(null);
    setSearchParams(id === null ? {} : { board: String(id) }, { replace });
  };
  const clearFilters = () => {
    setNotice(null);
    updateParams((params) => {
      for (const name of FILTERS) params.delete(name);
      params.delete('focus');
      params.delete('column');
    }, { replace: true });
  };

  const scope = useMemo(() => new Set(selected?.projectIds), [selected]);
  const projects = useMemo(() => {
    const data = projectsQuery.data?.data;
    return Array.isArray(data) ? data : [];
  }, [projectsQuery.data]);
  const projectNames = useMemo(() => new Map(projects.map((project) => [project.id, project.name])), [projects]);
  const scopedProjects = useMemo(() => scope.size ? projects.filter((project) => scope.has(project.id)) : projects, [projects, scope]);
  const columns = useMemo(() => {
    const data = columnsQuery.data?.data;
    return boardColumns(Array.isArray(data) ? data : [], selected);
  }, [columnsQuery.data, selected]);
  const allTasks = useMemo(() => {
    const data = tasksQuery.data?.data;
    if (!Array.isArray(data)) return [];
    const ids = new Set(columns.map((column) => column.id));
    const byStatus = new Map(columns.map((column) => [column.status, column.id]));
    // Use a canonical status column for older tasks whose column link is missing.
    return data.map((task) => {
      if (task.boardColumnId != null && ids.has(task.boardColumnId)) return task;
      return { ...task, boardColumnId: task.status ? byStatus.get(task.status) : undefined };
    });
  }, [tasksQuery.data, columns]);
  const scopedTasks = useMemo(() => {
    // Never momentarily show the global workload while a deep link is loading or unavailable.
    if (missing) return [];
    return scope.size ? allTasks.filter((task) => task.projectId != null && scope.has(task.projectId)) : allTasks;
  }, [allTasks, scope, missing]);
  const tasks = useMemo(
    () => scopedTasks.filter((task) => matchesFocus(task.area, focus) && matchesBoardFilters(task, filters)),
    [scopedTasks, focus, filters],
  );
  const tasksByColumn = useMemo(() => groupByColumn(tasks, columns), [columns, tasks]);
  const unmatched = useMemo(() => tasks.filter((task) => task.boardColumnId == null), [tasks]);
  const card = searchParams.get('card');
  const preview = card ? scopedTasks.find((task) => String(task.id) === card) : undefined;
  const openPreview = (id: number) => {
    const params = new URLSearchParams(searchParams);
    params.set('card', String(id));
    setNotice(null);
    navigate({ search: params.toString() }, { state: { fromBoard: true }, preventScrollReset: true });
  };
  const closePreview = () => {
    if (location.state?.fromBoard) navigate(-1);
    else updateParams((params) => params.delete('card'), { replace: true });
  };

  const columnModels = useMemo(() => buildColumnModels(columns, tasksByColumn), [columns, tasksByColumn]);
  const summary = useMemo(() => summariseBoard(columnModels), [columnModels]);

  // Desktop keeps adjacent drop targets usable even with all seven statuses.
  // Only the board scrolls horizontally. Phones keep the column switcher.
  const scrollColumns = showAllColumns && availableWidth != null && !fitsAllColumns(availableWidth, columns.length);
  const viewport = useRef<HTMLDivElement>(null);
  const columnsPerPage = scrollColumns ? Math.max(1, Math.floor(availableWidth / SCROLL_COLUMN_WIDTH_PX)) : columns.length;
  const columnWidth = availableWidth === null ? MAX_COLUMN_WIDTH_PX :
    Math.max(MIN_COLUMN_WIDTH_PX, fittedColumnWidth(availableWidth, columnsPerPage));

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const isLoading = columnsQuery.isLoading || tasksQuery.isLoading || (missing && boards.list.isLoading);
  const hasError = isQueryError(columnsQuery.data) || isQueryError(tasksQuery.data);
  const hasData = columns.length > 0 && !missing;

  const columnIdParam = Number(searchParams.get('column'));
  const activeModel = columnModels.find((model) => model.column.id === columnIdParam)
    ?? columnModels.find((model) => model.column.status === filters.status)
    ?? columnModels[0];
  const activeTask = activeTaskId == null ? undefined : tasks.find((task) => task.id === activeTaskId);
  const visibleModels = showAllColumns ? columnModels : activeModel ? [activeModel] : [];

  /**
   * The one place a move is performed, whether it came from the move menu or
   * from a drag. Both paths get the same optimistic mutation, the same
   * announcement and the same undo, so the menu is a first-class mechanism
   * rather than a fallback (`dragging-alternative`, WCAG 2.2 AA).
   */
  const commitMove = (task: TaskRecord, targetColumnId: number, targetIndex: number) => {
    if (moveTask.isPending) return;
    const target = columns.find((column) => column.id === targetColumnId);
    const source = columns.find((column) => column.id === task.boardColumnId);
    if (!target || !source) return;
    const full = groupByColumn(allTasks, columns);
    const previousIndex = full.get(source.id)?.findIndex((item) => item.id === task.id) ?? -1;
    const position = insertionIndex(task.id, targetIndex, tasksByColumn.get(target.id) ?? [], full.get(target.id) ?? []);
    if (source.id === target.id && previousIndex === position) return;
    setNotice(null);
    const rejected = () => {
      const text = 'Move rejected. Check unfinished prerequisites and try again.';
      announce(text);
      setNotice({ text, taskId: task.id });
    };
    moveTask.mutate(
      { id: task.id, body: { boardColumnId: target.id, status: target.status, position } },
      {
        onSuccess: (result) => {
          if (!result.ok) return rejected();
          const text = `"${task.title}" moved to ${target.name}.`;
          announce(text);
          if (filters.status && filters.status !== target.status) {
            setNotice({ text: 'Moved to ' + target.name + ' and hidden by the status filter.', taskId: task.id });
          }
          showUndo(text, () => moveTask.mutate(
            { id: task.id, body: { boardColumnId: source.id, status: source.status, position: previousIndex } },
            { onSuccess: (response) => response.ok ? setNotice(null) : rejected(), onError: rejected },
          ));
        },
        onError: rejected,
      },
    );
  };

  /** Menu-driven move: appends to the end of the destination column. */
  const handleMenuMove = (taskId: number, targetColumnId: number) => {
    const task = tasks.find((candidate) => candidate.id === taskId);
    if (!task || task.boardColumnId === targetColumnId) return;
    const targetIndex = (tasksByColumn.get(targetColumnId) ?? []).length;
    commitMove(task, targetColumnId, targetIndex);
  };

  const handleDragStart = (event: DragStartEvent) => setActiveTaskId(Number(event.active.id));

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveTaskId(null);
    // Movement semantics live in `resolveDrop` so they are unit-testable
    // without a pointer; this handler only decides whether to commit.
    const drop = resolveDrop(event.active.id, event.over?.id, tasks, tasksByColumn);
    if (!drop) return;
    commitMove(drop.task, drop.targetColumnId, drop.targetIndex);
  };

  return (
    <div
      className={cn(
        'flex flex-col',
        // The board owns the viewport on desktop: it is the scroll host, the
        // page is not. Below `md` the page scrolls vertically as usual.
        'md:h-[calc(100dvh-var(--shell-topbar-h))] md:overflow-hidden',
      )}
    >
      <div className="flex shrink-0 flex-col gap-3 px-4 pt-4 pb-3 sm:px-6">
        <SectionTabs items={TASK_VIEW_TABS} ariaLabel="Task view" />

        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <BoardControls
            boards={boards}
            selected={selected}
            projects={projects}
            initialProjectId={scopedProjects.find((project) => String(project.id) === filters.project)?.id}
            onSelect={selectBoard}
            projectsUnavailable={isQueryError(projectsQuery.data)}
            onRetryProjects={() => void projectsQuery.refetch()}
          />
          {!missing && <BoardFilters
            tasks={scopedTasks}
            projects={scopedProjects}
            columns={columns}
            allProjects={!scope.size}
            filters={filters}
            onChange={(name, value) => {
              setNotice(null);
              updateParams((params) => {
                if (value) params.set(name, value);
                else params.delete(name);
                if (name === 'status') params.delete('column');
              }, { replace: true });
            }}
            onClear={clearFilters}
          />}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="min-w-0">
            <h1 className="sr-only">{selected?.name ?? 'Board'}</h1>
            {/*
              `contextual-live-badge-updates`: one atomic status message for the
              whole board, named so it is distinguishable from the shell's own
              announcements. This replaces the per-column `role="status"` regions
              the previous board rendered, which competed with each other.
            */}
            <p
              className="mt-0.5 text-sm text-fg-muted"
              role="status"
              aria-live="polite"
              aria-atomic="true"
              aria-label="Board contents"
            >
              {/*
                One region, one sentence, whatever the board is doing -- loading
                included, so a screen reader never has two board statuses talking
                over each other.
              */}
              {isLoading
                ? 'Loading the board.'
                : hasError
                  ? 'The board could not be loaded.'
                  : missing ? 'Saved board unavailable.' : hasData
                    ? summary.text
                    : 'Move work across columns.'}
            </p>
          </div>
          <div className="flex max-w-full flex-wrap items-center gap-2">
            <SegmentedControl className="[&>button]:flex-none" value={focus} onValueChange={setFocus} options={focusOptions} aria-label="Focus filter" />
            {hasData && !hasError && !isLoading && scrollColumns && (
              <BoardScrollControls
                key={boardId}
                viewport={viewport}
                count={columns.length}
                width={columnWidth}
                perPage={columnsPerPage}
                start={columns.findIndex((column) => column.status === filters.status)}
              />
            )}
          </div>
        </div>
      </div>

      {isLoading && (
        <div className="flex min-h-0 flex-1 flex-col px-1 sm:px-3" aria-busy="true">
          <BoardSkeleton />
        </div>
      )}

      {!isLoading && hasError && (
        <div className="px-4 pb-6 sm:px-6">
          <EmptyState
            icon={RefreshCw}
            title="The board could not be loaded"
            description="The task or column request failed. Retry, or reload the page if it keeps failing."
            action={
              <Button
                variant="secondary"
                onClick={() => {
                  void columnsQuery.refetch();
                  void tasksQuery.refetch();
                }}
              >
                <RefreshCw className="h-4 w-4" aria-hidden />
                Retry
              </Button>
            }
          />
        </div>
      )}

      {!isLoading && !hasError && missing && (
        <EmptyState
          icon={Columns3}
          title="Board unavailable"
          description="This board may have been removed or belong to another account."
          action={<Button onClick={() => selectBoard(null, true)}>Open all tasks</Button>}
        />
      )}
      {!isLoading && !hasError && !missing && !hasData && (
        <div className="px-4 pb-6 sm:px-6">
          <EmptyState
            icon={Columns3}
            title="No columns configured"
            description="This board has no columns yet, so there is nowhere to place work. Add board columns to start using it."
          />
        </div>
      )}

      {!isLoading && !hasError && hasData && (
        <>
          {scope.size > scopedProjects.length && projectsQuery.data?.ok && (
            <p className="mx-4 mb-2 text-sm text-caution">A project is unavailable. Edit this board to update its scope.</p>
          )}
          {tasks.length === 0 && (focus !== 'all' || FILTERS.some((name) => filters[name])) && (
            <div className="mx-4 mb-2 flex flex-wrap items-center gap-2 text-sm text-fg-muted">
              No tasks match these filters.
              <Button size="sm" onClick={clearFilters}>Show all tasks on this board</Button>
            </div>
          )}
          {unmatched.length > 0 && (
            <details className="mx-4 mb-2 max-h-28 shrink-0 overflow-auto text-sm">
              <summary>Unassigned column ({unmatched.length})</summary>
              {unmatched.map((task) => <Link className="block text-brand" key={task.id} to={`/tasks/${task.id}`}>{task.title}</Link>)}
            </details>
          )}
          {notice && (
            <div className="mx-4 mb-2 flex flex-wrap items-center gap-2 text-sm" role="alert">
              {notice.text}
              <Link className="font-medium text-brand underline" to={`/tasks/${notice.taskId}`}>Find task</Link>
              <Button size="sm" variant="ghost" onClick={() => setNotice(null)}>Dismiss</Button>
            </div>
          )}
          {card && !preview && (
            <div className="mx-4 mb-2 text-sm" role="alert">
              This task is unavailable on this board. <Button size="sm" onClick={closePreview}>Close preview</Button>
            </div>
          )}
          {preview && <BoardTaskPanel
            key={preview.id}
            task={preview}
            projectName={preview.projectId != null ? projectNames.get(preview.projectId) : undefined}
            onClose={closePreview}
            onSaved={(saved) => {
              setNotice(matchesBoardFilters(saved, filters) ? null : {
                taskId: saved.id, text: 'Saved. The task no longer matches your filters.',
              });
              announce('Task saved.');
              closePreview();
            }}
          />}
          {!showAllColumns && activeModel && (
            /*
              Phones use a column switcher with bookmarkable destinations.

              Sticky, so column context is never lost mid-scroll, and each entry
              carries its own blocked count so the user can see which column
              needs attention without visiting it.
            */
            <nav
              aria-label="Board column"
              className="sticky top-(--shell-topbar-h) z-(--z-sticky) shrink-0 border-b border-line bg-canvas px-4 pb-2 sm:px-6"
            >
              <ul className="flex gap-1.5 overflow-x-auto pb-1">
                {columnModels.map((model, index) => {
                  const isActive = model.column.id === activeModel.column.id;
                  return (
                    <li key={model.column.id}>
                      <button
                        type="button"
                        onClick={() => setVisibleColumnId(model.column.id, index === 0)}
                        aria-current={isActive ? 'true' : undefined}
                        className={cn(
                          'flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-md border px-3 text-sm whitespace-nowrap',
                          'transition-colors duration-(--duration-fast)',
                          isActive
                            ? 'border-brand bg-brand-soft font-semibold text-brand'
                            : 'border-line-control font-medium text-fg-muted hover:bg-inset hover:text-fg',
                        )}
                      >
                        {model.column.name}
                        <span className="text-xs tabular-nums" data-numeric>
                          {model.counts.total}
                        </span>
                        {/* `color-not-only`: the caution tint is always backed by the word. */}
                        {model.counts.blocked > 0 && (
                          <span className="rounded-full bg-caution-soft px-1.5 text-[11px] font-semibold text-caution">
                            <span data-numeric>{model.counts.blocked}</span> blocked
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </nav>
          )}

          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
            onDragCancel={() => setActiveTaskId(null)}
          >
            {/*
              The padding wrapper. The measured element sits inside it with no
              padding and no width cap of its own, so what it reports is the
              true available width and capping the grid cannot feed back into
              the measurement.
            */}
            <div className="min-h-0 flex-1 px-1 sm:px-3">
              <div ref={measureBoard} className="h-full min-h-0 min-w-0">
                <div ref={viewport} className="h-full md:snap-x md:overflow-x-auto">
                  <div
                    className={cn('grid h-full min-h-0', !showAllColumns && 'w-full')}
                    style={{
                      minWidth: scrollColumns ? visibleModels.length * columnWidth : undefined,
                      gridTemplateColumns: `repeat(${Math.max(visibleModels.length, 1)}, minmax(0, 1fr))`,
                      // Keeps a two- or three-column board from stretching into
                      // very wide lists on a large screen.
                      maxWidth: showAllColumns ? Math.max(visibleModels.length, 1) * MAX_COLUMN_WIDTH_PX : undefined,
                    }}
                  >
                    {visibleModels.map((model) => (
                      <BoardColumn
                        key={`${boardId}-${focus}-${model.column.id}`}
                        model={model}
                        columns={columns}
                        busy={moveTask.isPending}
                        dragActive={activeTaskId != null}
                        onMove={handleMenuMove}
                        onPreview={openPreview}
                        projectNames={projectNames}
                        fullWidth={!showAllColumns}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/*
              The lifted card genuinely floats above the board, so it is the one
              board surface that gets a shadow (MASTER.md section 6). Under
              `prefers-reduced-motion` the drop animation is dropped entirely --
              dnd-kit animates through the Web Animations API, which the global
              CSS reduced-motion collapse does not reach.
            */}
            <DragOverlay dropAnimation={prefersReducedMotion ? null : undefined}>
              {activeTask ? (
                <div className="cursor-grabbing" style={{ width: columnWidth }}>
                  <BoardCardShell task={activeTask} columns={columns} onMove={() => {}} elevated />
                </div>
              ) : null}
            </DragOverlay>
          </DndContext>
        </>
      )}
    </div>
  );
}
