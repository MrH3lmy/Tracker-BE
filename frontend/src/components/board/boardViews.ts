import type { BoardColumnRecord } from './boardTypes';
import type { TaskRecord } from '../tasks/taskTypes';
import { sortTasksForBoard } from '../tasks/taskUtils';
import type { TaskStatus } from '../../validation/taskStatus';

export interface BoardViewColumn {
  name: string;
  status: TaskStatus;
  wipLimit?: number | null;
}

export interface BoardInput {
  name: string;
  /** Empty means every project, including unassigned work. */
  projectIds: number[];
  columns: BoardViewColumn[];
}

export interface BoardView extends BoardInput {
  id: number;
  favorite: boolean;
}

export const FILTERS = ['project', 'priority', 'status', 'tag', 'q'] as const;
export type FilterName = (typeof FILTERS)[number];

export function readFilters(params: URLSearchParams) {
  return {
    project: params.get('project') ?? '',
    priority: params.get('priority') ?? '',
    status: params.get('status') ?? '',
    tag: params.get('tag') ?? '',
    q: params.get('q') ?? '',
  };
}

export type Filters = ReturnType<typeof readFilters>;

// Saved layouts only rename and order the real workflow columns. A new server
// status remains visible even if the layout predates it.
export function boardColumns(columns: BoardColumnRecord[], board?: BoardView) {
  if (!board) return columns;
  const byStatus = new Map(columns.map((column) => [column.status, column]));
  const mapped = board.columns.flatMap(({ name, status, wipLimit }) => {
    const column = byStatus.get(status);
    return column ? [{ ...column, name, wipLimit }] : [];
  });
  const ids = new Set(mapped.map((column) => column.id));
  return [...mapped, ...columns.filter((column) => !ids.has(column.id))];
}

// Tasks have no separate tag field. A hashtag in the title or description
// works everywhere a task can be edited, including the board preview.
export function taskTags(task: TaskRecord) {
  const text = task.title + ' ' + (task.description ?? '');
  return Array.from(text.matchAll(/(?:^|\s)#([\p{L}\p{N}_-]+)/gu), (match) => match[1].toLowerCase());
}

export function matchesBoardFilters(task: TaskRecord, filters: Filters) {
  if (filters.project && (filters.project === 'none' ? task.projectId != null : String(task.projectId) !== filters.project)) return false;
  if (filters.status && task.status !== filters.status) return false;
  if (filters.priority === 'important' && !task.important) return false;
  if (filters.priority === 'unflagged' && task.important) return false;
  if (filters.tag && !taskTags(task).includes(filters.tag)) return false;
  const q = filters.q.trim().toLowerCase();
  return !q || task.title.toLowerCase().includes(q) || String(task.id) === q.replace(/^#/, '');
}

export function groupByColumn(tasks: TaskRecord[], columns: BoardColumnRecord[]) {
  const groups = new Map(columns.map((column) => [column.id, [] as TaskRecord[]]));
  for (const task of tasks) {
    if (task.boardColumnId != null) groups.get(task.boardColumnId)?.push(task);
  }
  for (const [id, group] of groups) groups.set(id, sortTasksForBoard(group));
  return groups;
}

// The server expects a zero-based insertion index after removing the moving card.
// A filtered view can have hidden cards between any two visible neighbors.
export function insertionIndex(id: number, index: number, visible: TaskRecord[], full: TaskRecord[]) {
  const remaining = full.filter((task) => task.id !== id);
  const next = visible.filter((task) => task.id !== id)[index];
  if (!next) return remaining.length;
  const target = remaining.findIndex((task) => task.id === next.id);
  return target < 0 ? remaining.length : target;
}
