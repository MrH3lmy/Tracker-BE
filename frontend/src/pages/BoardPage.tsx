import { TaskLink } from '../components/tasks/TaskLink';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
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
  boardColumns, containsStatus, displayGroups, FILTERS, matchesBoardFilters, readFilters, workflowTargets,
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
  summariseBoard,
} from '../components/board/boardUtils';
import { useElementWidth } from '../components/board/useElementWidth';
import { matchesFocus, type Focus } from '../components/scheduler/schedulerStyleUtils';
import { useBoardColumnsQuery, useProjectsQuery, useTasksQuery } from '../hooks/useApiQueries';
import { Button, EmptyState, SegmentedControl, cn } from '../components/ui';
import { ChevronDown, Columns3, FolderKanban, Grid2x2, List, RefreshCw, Rows3, SlidersHorizontal } from '../components/ui/icons';
import { BoardPlanning } from '../components/sprints/BoardPlanning';
import { useSprints } from '../components/sprints/useSprints';
import { useBoardMoves, boardCollision } from '../components/board/useBoardMoves';
import { LaneMoveDialog } from '../components/board/LaneMoveDialog';
import { ColumnLabel } from '../components/board/ColumnLabel';
import { SwimlaneGrid } from '../components/board/SwimlaneGrid';
import { LANE_LABELS, parseGrouping, withUsage } from '../components/board/swimlanes';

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

const viewIcons: Record<string, typeof List> = {
  Board: Columns3, List, Matrix: Grid2x2, Projects: FolderKanban,
};

function TaskViews() {
  return (
    <nav aria-label="Task view" className="flex items-center gap-1 rounded-lg bg-inset p-1">
      {TASK_VIEW_TABS.map(item => {
        const Icon = viewIcons[item.label] ?? List;
        return (
          <NavLink key={item.path} to={item.path} end={item.end} title={item.label} aria-label={item.label}
            className={({ isActive }) => cn(
              'flex min-h-8 items-center justify-center gap-1.5 rounded-md px-2 text-[13px] font-medium max-md:min-h-10 max-md:flex-1 lg:px-3',
              isActive ? 'bg-card text-brand shadow-xs' : 'text-fg-muted hover:text-fg',
            )}>
            <Icon className="size-4 max-md:hidden" aria-hidden />
            <span className="max-md:text-xs md:max-lg:hidden">{item.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );
}

export function BoardPage() {
  const boards = useBoards();
  const projectsQuery = useProjectsQuery();
  const navigate = useNavigate();
  const location = useLocation();
  const [notice, setNotice] = useState<{ text: string; taskId: number } | null>(null);
  const columnsQuery = useBoardColumnsQuery();
  const tasksQuery = useTasksQuery('active');
  const sprints = useSprints();
  const { announce } = useAnnouncement();
  const showAllColumns = useMediaQuery(MULTI_COLUMN_QUERY);
  const [viewOpen, setViewOpen] = useState(false);
  const tabList = useRef<HTMLUListElement>(null);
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
        // Show the first matching column under the new filter.
        params.delete('column');
      },
      { replace: true },
    );

  const boardId = searchParams.get('board');
  const selected = boards.list.data?.find((board) => String(board.id) === boardId);
  const missing = boardId !== null && !selected;
  const filters = useMemo(() => readFilters(searchParams), [searchParams]);
  const selectBoard = (id: number | null, replace = false) => {
    setNotice(null);
    if (replace && id != null && selected?.id === id) return;
    const params = new URLSearchParams();
    if (id !== null) params.set('board', String(id));
    for (const key of ['group', 'sprint']) {
      if (searchParams.has(key)) params.set(key, searchParams.get(key)!);
    }
    setSearchParams(params, { replace });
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
  const scopedNames = useMemo(() => new Map(scopedProjects.map((p) => [p.id, p.name])), [scopedProjects]);
  const canonical = useMemo(() => {
    const data = columnsQuery.data?.data;
    return Array.isArray(data) ? data : [];
  }, [columnsQuery.data]);
  const allTasks = useMemo(() => {
    const data = tasksQuery.data?.data;
    if (!Array.isArray(data)) return [];
    const ids = new Set(canonical.map((column) => column.id));
    const byStatus = new Map(canonical.map((column) => [column.status, column.id]));
    // Use a canonical status column for older tasks whose column link is missing.
    return data.map((task) => {
      if (task.boardColumnId != null && ids.has(task.boardColumnId)) return task;
      return { ...task, boardColumnId: task.status ? byStatus.get(task.status) : undefined };
    });
  }, [tasksQuery.data, canonical]);
  const scopedTasks = useMemo(() => {
    // Never momentarily show the global workload while a deep link is loading or unavailable.
    if (missing) return [];
    return scope.size ? allTasks.filter((task) => task.projectId != null && scope.has(task.projectId)) : allTasks;
  }, [allTasks, scope, missing]);
  const layout = useMemo(() => withUsage(boardColumns(canonical, selected), scopedTasks), [canonical, selected, scopedTasks]);
  const targets = useMemo(() => workflowTargets(layout), [layout]);
  const columns = useMemo(() => {
    // Only occupied fallback columns need space. Count across the entire
    // board scope so changing a filter never strands an unmapped task.
    const fallback = layout.find(column => column.unmapped);
    if (!fallback || layout.length === 1) return layout;
    const ids = new Set(fallback.members?.map(member => member.id));
    if (scopedTasks.some(task => task.boardColumnId != null && ids.has(task.boardColumnId))) return layout;
    return layout.filter(column => !column.unmapped);
  }, [layout, scopedTasks]);
  const filteredTasks = useMemo(
    () => scopedTasks.filter((task) => matchesFocus(task.area, focus) && matchesBoardFilters(task, filters)),
    [scopedTasks, focus, filters],
  );
  const grouping = parseGrouping(searchParams.get('group'));
  const sprintParam = searchParams.get('sprint');
  const sprintId = sprintParam === null ? null : Number(sprintParam) || -1;
  const sprint = sprints.data?.find((item) => item.id === sprintId && item.state !== 'CLOSED');
  const setSprint = (id: number | null) => {
    setNotice(null);
    updateParams((params) => {
      if (id == null) params.delete('sprint');
      else params.set('sprint', String(id));
      params.delete('column');
    }, { replace: false });
  };
  const tasks = useMemo(() => {
    if (sprintId === null) return filteredTasks;
    const assigned = new Set(sprint?.taskIds);
    return filteredTasks.filter((task) => assigned.has(task.id));
  }, [filteredTasks, sprintId, sprint]);
  const tasksByColumn = useMemo(() => displayGroups(tasks, columns, targets), [columns, targets, tasks]);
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
  const unmapped = columnModels.find(model => model.column.unmapped && model.counts.total > 0);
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

  const isLoading = (sprintId !== null && sprints.isLoading) || columnsQuery.isLoading || tasksQuery.isLoading || (missing && boards.list.isLoading);
  const hasError = isQueryError(columnsQuery.data) || isQueryError(tasksQuery.data);
  const hasData = columns.length > 0 && !missing;

  const columnIdParam = Number(searchParams.get('column'));
  // On a phone only one column is visible. Find a matching card after a
  // filter change, but respect an explicit tab selection even if it is empty.
  const filtered = focus !== 'all' || sprintId !== null || FILTERS.some(name => filters[name]);
  const activeModel = columnModels.find(model => containsStatus(model.column, filters.status))
    ?? columnModels.find(model => model.column.id === columnIdParam ||
      model.column.members?.some(member => member.id === columnIdParam))
    ?? (filtered ? columnModels.find((model) => model.counts.total > 0) : undefined)
    ?? columnModels[0];
  const currentColumn = activeModel?.column.id;
  useLayoutEffect(() => {
    // Scroll only the tab rail. scrollIntoView would also move the page.
    const rail = tabList.current;
    const tab = rail?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!rail || !tab) return;
    const bounds = rail.getBoundingClientRect();
    const item = tab.getBoundingClientRect();
    if (item.left < bounds.left || item.right > bounds.right) {
      rail.scrollLeft += item.left - bounds.left - (bounds.width - item.width) / 2;
    }
  }, [currentColumn, showAllColumns, columns, isLoading]);

  const changeColumn = (id: number) => {
    if (id === currentColumn) return;
    const column = columns.find(c => c.id === id);
    const resetStatus = Boolean(filters.status && column && !containsStatus(column, filters.status));
    // A different column cannot match the previous status. Preserve the other
    // filters and let Back restore the exact filtered view.
    updateParams(params => {
      if (resetStatus) params.delete('status');
      params.set('column', String(id));
    }, { replace: false });
    if (resetStatus) announce('Status filter cleared to show ' + column?.name + '.');
  };
  const activeTask = activeTaskId == null ? undefined : tasks.find((task) => task.id === activeTaskId);
  const visibleModels = showAllColumns ? columnModels : activeModel ? [activeModel] : [];

  const moves = useBoardMoves({
    boardId: selected?.id, grouping, projects: scopedNames, allowUnassigned: !scope.size,
    columns: targets, allTasks, tasks, tasksByColumn, filters, setNotice,
  });
  const handleDragStart = (event: DragStartEvent) => setActiveTaskId(Number(event.active.id));
  const columnProps = {
    columns: targets, busy: moves.busy, dragActive: activeTaskId != null,
    onMove: moves.onMove, onLaneMove: moves.onLaneMove, onPreview: openPreview,
    projectNames, fullWidth: !showAllColumns,
  };
  const gridStyle = {
    minWidth: scrollColumns ? visibleModels.length * columnWidth : undefined,
    gridTemplateColumns: `repeat(${Math.max(visibleModels.length, 1)}, minmax(0, 1fr))`,
    maxWidth: showAllColumns ? Math.max(visibleModels.length, 1) * MAX_COLUMN_WIDTH_PX : undefined,
  };

  const completed = useMemo(() => tasks.reduce((total, task) => total + Number(task.status === 'DONE'), 0), [tasks]);
  const summaryText = isLoading ? 'Loading the board.' : hasError ? 'The board could not be loaded.'
    : missing ? 'Saved board unavailable.' : hasData ? summary.text : 'Move work across columns.';
  // Size the toolbar to the board itself so collapsing the sidebar makes room
  // for the expanded controls, even on the same screen.
  const compactViews = !showAllColumns || (availableWidth != null && availableWidth < 1000);
  const showViews = compactViews && viewOpen;
  const groupPicker = (
    <label className="relative inline-flex min-h-9 shrink-0 items-center gap-2 rounded-lg px-2 text-[13px] font-medium text-fg-muted hover:bg-inset focus-within:ring-2 focus-within:ring-brand">
      <Rows3 className="size-4" aria-hidden />
      <span aria-hidden>{grouping ? 'By ' + LANE_LABELS[grouping].toLowerCase() : 'Group by'}</span>
      <ChevronDown className="size-3.5" aria-hidden />
      <select aria-label="Swimlanes" className="absolute inset-0 size-full cursor-pointer opacity-0"
        value={grouping ?? ''} onChange={(event) => {
          const value = event.target.value;
          updateParams((params) => {
            if (value) params.set('group', value);
            else params.delete('group');
          }, { replace: true });
        }}>
        <option value="">No swimlanes</option>
        {Object.entries(LANE_LABELS).map(([key, label]) =>
          <option key={key} value={key}>By {label.toLowerCase()}</option>)}
      </select>
    </label>
  );
  const focusSwitch = (
    <SegmentedControl className="shrink-0 [&>button]:flex-none [&>button]:px-2.5 [&>button]:text-xs"
      value={focus} onValueChange={setFocus} options={focusOptions} aria-label="Focus filter" />
  );

  return (
    <div className="relative flex min-w-0 max-w-full flex-col md:h-[calc(100dvh-var(--shell-topbar-h))] md:overflow-hidden">
      <div className="shrink-0 border-b border-line bg-card px-3 py-2.5 md:px-5 md:py-4">
        <h1 className="sr-only">{selected?.name ?? 'Board'}</h1>
        <p className="sr-only" role="status" aria-live="polite" aria-atomic="true" aria-label="Board contents">{summaryText}</p>
        <BoardControls
          boards={boards}
          selected={selected}
          projects={projects}
          initialProjectId={scopedProjects.find((project) => String(project.id) === filters.project)?.id}
          onSelect={selectBoard}
          projectsUnavailable={isQueryError(projectsQuery.data)}
          onRetryProjects={() => void projectsQuery.refetch()}
        >
          <div className="me-auto flex min-w-0 items-center gap-2 md:ms-1">
            {summary.total > 0 && !isLoading && !hasError && (
              <span className="hidden size-4 shrink-0 place-items-center rounded-full lg:grid"
                title={completed + ' of ' + summary.total + ' tasks done'}
                style={{ background: `conic-gradient(var(--app-positive) ${100 * completed / summary.total}%, var(--app-line) 0)` }}>
                <span className="size-2.5 rounded-full bg-card" />
              </span>
            )}
            <span className="hidden truncate text-xs text-fg-muted lg:inline" aria-hidden>{summaryText}</span>
          </div>
          {showAllColumns && <TaskViews />}
          {compactViews && (
            <Button variant="ghost" iconOnly aria-expanded={viewOpen} aria-label="Board view options"
              aria-controls="board-view-options" className={cn('size-10!', (grouping || focus !== 'all' || viewOpen) && 'bg-brand-soft! text-brand!')}
              onClick={() => setViewOpen(value => !value)}>
              <SlidersHorizontal className="size-[18px]" aria-hidden />
            </Button>
          )}
        </BoardControls>

        {showViews && (
          <div id="board-view-options" className="mt-2 flex flex-col gap-2 rounded-xl border border-line p-2 md:items-end">
            {!showAllColumns && <TaskViews />}
            <div className="flex flex-wrap items-center justify-between gap-1 md:gap-4">{groupPicker}{focusSwitch}</div>
          </div>
        )}
        {!missing && (
          <div className="@container/toolbar mt-2 flex min-w-0 items-center gap-1 md:mt-3.5 md:flex-wrap md:gap-x-2 md:gap-y-2">
            <BoardPlanning tasks={filteredTasks} sprintId={sprintId} onSprintChange={setSprint} onPreview={openPreview} />
            {!compactViews && <><span className="h-5 w-px bg-line" aria-hidden />{groupPicker}{focusSwitch}</>}
            <BoardFilters
              tasks={scopedTasks} projects={scopedProjects} columns={targets} allProjects={!scope.size}
              filters={filters} compact={!showAllColumns || (availableWidth != null && availableWidth < 800)}
              onChange={(name, value) => {
                setNotice(null);
                updateParams((params) => {
                  if (value) params.set(name, value);
                  else params.delete(name);
                  if (!showAllColumns || name === 'status') params.delete('column');
                }, { replace: true });
              }}
              onClear={clearFilters}
            />
            {hasData && !hasError && !isLoading && scrollColumns && (
              <BoardScrollControls key={boardId} viewport={viewport} count={columns.length} width={columnWidth}
                perPage={columnsPerPage} start={columns.findIndex(column => containsStatus(column, filters.status))} />
            )}
          </div>
        )}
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
          {sprintId !== null && !sprint && <div className="mx-4 mb-2 flex items-center gap-2 text-sm" role="alert">
            Sprint unavailable or closed.
            <Button size="sm" onClick={() => setSprint(null)}>Return to Kanban</Button>
          </div>}
          {moves.fields.isError && <div className="mx-4 mb-2 flex items-center gap-2 text-sm" role="alert">
            Epic and category details are unavailable.
            <Button size="sm" onClick={() => void moves.fields.refetch()}>Retry lanes</Button>
          </div>}
          {moves.needsFields && moves.fields.isLoading && <p className="mx-4 text-sm">Loading lanes…</p>}
          {moves.dialog && <LaneMoveDialog initial={moves.dialog} columns={targets} projects={scopedNames}
            metadata={moves.metadata} allowUnassigned={!scope.size} onSubmit={moves.onSubmit} onClose={moves.onClose} />}
          {tasks.length === 0 && (sprintId === null || sprint) && (focus !== 'all' || FILTERS.some((name) => filters[name])) && (
            <div className="mx-4 mb-2 flex flex-wrap items-center gap-2 text-sm text-fg-muted">
              No tasks match these filters.
              <Button size="sm" onClick={clearFilters}>Show all tasks on this board</Button>
            </div>
          )}
          {unmapped && (scrollColumns || (!showAllColumns && unmapped.column.id !== currentColumn)) && (
            <div className="mx-4 mb-2 flex shrink-0 flex-wrap items-center gap-2 text-sm text-fg-muted">
              {unmapped.counts.total === 1 ? '1 task has' : unmapped.counts.total + ' tasks have'} no mapped column.
              <Button size="sm" variant="ghost" onClick={() => {
                if (showAllColumns) viewport.current?.scrollTo({ left: viewport.current.scrollWidth });
                else changeColumn(unmapped.column.id);
              }}>Show unmapped tasks</Button>
            </div>
          )}
          {unmatched.length > 0 && (
            <details className="mx-4 mb-2 max-h-28 shrink-0 overflow-auto text-sm">
              <summary>Unassigned column ({unmatched.length})</summary>
              {unmatched.map((task) => <TaskLink className="block text-brand" key={task.id} to={`/tasks/${task.id}`}>{task.title}</TaskLink>)}
            </details>
          )}
          {notice && (
            <div className="mx-4 mb-2 flex flex-wrap items-center gap-2 text-sm" role="alert">
              {notice.text}
              <TaskLink className="font-medium text-brand underline" to={`/tasks/${notice.taskId}`}>Find task</TaskLink>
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
            <nav aria-label="Board column" className="sticky top-(--shell-topbar-h) z-(--z-sticky) shrink-0 bg-canvas">
              <ul ref={tabList} className="flex gap-1 overflow-x-auto px-2.5 py-2 [scrollbar-width:none]">
                {columnModels.map(model => {
                  const active = model.column.id === currentColumn;
                  return (
                    <li key={model.column.id}>
                      <button type="button" onClick={() => changeColumn(model.column.id)}
                        aria-current={active ? 'true' : undefined}
                        className={cn(
                          'flex min-h-11 max-w-[80vw] shrink-0 cursor-pointer items-center gap-2 rounded-lg border px-3 text-[13px] whitespace-nowrap',
                          active ? 'border-line bg-card text-brand shadow-xs' : 'border-transparent text-fg-muted hover:bg-inset',
                        )}>
                        <ColumnLabel model={model} compact />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </nav>
          )}

          <DndContext
            sensors={sensors}
            collisionDetection={boardCollision}
            onDragStart={handleDragStart}
            onDragEnd={(event) => { setActiveTaskId(null); moves.onDrop(event); }}
            onDragCancel={() => setActiveTaskId(null)}
          >
            {/*
              The padding wrapper. The measured element sits inside it with no
              padding and no width cap of its own, so what it reports is the
              true available width and capping the grid cannot feed back into
              the measurement.
            */}
            <div className="min-h-0 min-w-0 flex-1 px-1 md:px-3 md:pt-1.5">
              <div ref={measureBoard} className="h-full min-h-0 min-w-0">
                <div ref={viewport} className={cn('relative h-full min-w-0 md:snap-x md:overflow-x-auto md:overscroll-x-contain md:[contain:layout_paint]', grouping && 'md:overflow-y-auto')}>
                  {grouping ? (
                    <SwimlaneGrid key={`${boardId}-${grouping}-${sprintId}`} {...columnProps}
                      style={gridStyle} models={visibleModels} lanes={moves.lanes} />
                  ) : (
                    <div className={cn('grid h-full min-h-0', !showAllColumns && 'w-full')} style={gridStyle}>
                      {visibleModels.map((model) => (
                        <BoardColumn key={`${boardId}-${focus}-${sprintId}-${model.column.id}`} model={model} {...columnProps} />
                      ))}
                    </div>
                  )}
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
                <div aria-hidden="true" inert className="cursor-grabbing" style={{ width: columnWidth }}>
                  <BoardCardShell task={activeTask} columns={targets} projectName={activeTask.projectId != null ? projectNames.get(activeTask.projectId) : undefined} onMove={() => {}} elevated />
                </div>
              ) : null}
            </DragOverlay>
          </DndContext>
        </>
      )}
    </div>
  );
}
