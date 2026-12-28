import { resolveDrop } from './boardUtils';
import { formatEnumLabel } from '../../lib/enumLabels';
import type { BoardColumnRecord } from './boardTypes';
import type { TaskRecord } from '../tasks/taskTypes';
import { sortTasksForBoard } from '../tasks/taskUtils';
import type { TaskStatus } from '../../validation/taskStatus';

export interface BoardViewColumn {
  name: string;
  status: TaskStatus;
  additionalStatuses?: TaskStatus[];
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

// Keep canonical column IDs on tasks. A layout groups their presentation only.
export function boardColumns(columns: BoardColumnRecord[], board?: BoardView): BoardColumnRecord[] {
  if (!board) return columns;
  const byStatus = new Map(columns.map((column) => [column.status, column]));
  const displayed: BoardColumnRecord[] = [];
  const used = new Set<number>();
  for (const { name, status, additionalStatuses, wipLimit } of board.columns) {
    const members = [status, ...(additionalStatuses ?? [])].flatMap((value) => {
      const column = byStatus.get(value);
      if (!column || used.has(column.id)) return [];
      used.add(column.id);
      return [column];
    });
    if (!members.length) continue;
    displayed.push({ ...members[0], name, wipLimit, members: members.length > 1 ? members : undefined });
  }
  const rest = columns.filter((column) => !used.has(column.id));
  if (rest.length) {
    displayed.push({ ...rest[0], name: 'Unmapped', unmapped: true, members: rest });
  }
  return displayed;
}

export function containsStatus(column: BoardColumnRecord, status: string) {
  return column.status === status || Boolean(column.members?.some(member => member.status === status));
}

// The menu and filters offer explicit statuses. A drop onto a mapped group
// from outside uses the first (default) status chosen in board settings.
export function workflowTargets(display: BoardColumnRecord[]): BoardColumnRecord[] {
  return display.flatMap((column) => column.members?.map(member => ({
    ...member,
    name: column.name + ' · ' + formatEnumLabel(member.status ?? member.name),
    displayId: column.id,
    unmapped: column.unmapped,
    usage: column.usage,
    wipLimit: column.wipLimit,
  })) ?? [column]);
}

export function sameColumn(target: BoardColumnRecord, currentId: number | undefined, targets: BoardColumnRecord[]) {
  if (target.id === currentId) return true;
  return target.displayId != null && targets.some(c => c.id === currentId && c.displayId === target.displayId);
}

// Positions are defined per canonical status. Concatenating the ordered
// buckets keeps each status's order stable when the layout changes.
export function displayGroups(tasks: TaskRecord[], columns: BoardColumnRecord[], targets: BoardColumnRecord[]) {
  const groups = groupByColumn(tasks, targets);
  if (!columns.some(column => column.members)) return groups;
  return new Map(columns.map(column => [column.id, column.members
    ? column.members.flatMap(member => groups.get(member.id) ?? [])
    : groups.get(column.id) ?? []]));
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

// The service stores positions per status, even when several statuses share a
// display column. Never let a lane move or reorder silently change the status.
export function workflowDrop(
  id: string | number, overId: string | number, tasks: TaskRecord[],
  visible: Map<number, TaskRecord[]>, targets: BoardColumnRecord[],
) {
  const task = tasks.find(item => item.id === Number(id));
  const card = tasks.find(item => item.id === Number(overId));
  const targetId = card?.boardColumnId ?? Number(String(overId).replace(/^column-/, ''));
  const target = targets.find(item => item.id === targetId);
  if (!task || !target) return null;
  if (target.displayId == null) {
    const drop = resolveDrop(id, overId, tasks, visible);
    return drop && { ...drop, siblings: visible.get(targetId) ?? [] };
  }

  const within = sameColumn(target, task.boardColumnId, targets);
  if (!within && target.unmapped) return { task, needsStatus: true as const };
  const destination = within ? task.boardColumnId! : target.displayId;
  const group = visible.get(target.displayId) ?? [];
  const siblings = group.filter(item => item.boardColumnId === destination);

  // Dropping over a different range of statuses lands at the nearest
  // edge of the chosen status's range, never in another status's order.
  if (card && card.boardColumnId !== destination && siblings.length) {
    const before = group.indexOf(card) < group.indexOf(siblings[0]);
    const targetIndex = before ? 0 : siblings.filter(item => item.id !== task.id).length;
    if (siblings.indexOf(task) === targetIndex) return null;
    return { task, targetColumnId: destination, targetIndex, siblings };
  }
  const over = card?.boardColumnId === destination ? card.id : 'column-' + destination;
  const drop = resolveDrop(id, over, tasks, new Map([[destination, siblings]]));
  return drop && { ...drop, siblings };
}
