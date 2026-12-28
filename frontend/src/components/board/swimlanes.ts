import type { TaskRecord } from '../tasks/taskTypes';
import type { BoardColumnRecord } from './boardTypes';

export const LANE_LABELS = {
  PROJECT: 'Project',
  PRIORITY: 'Priority',
  EPIC: 'Epic',
  CATEGORY: 'Category',
} as const;
export type LaneField = keyof typeof LANE_LABELS;
export type LaneValue = string | null;
export interface CardFields { taskId: number; epic: LaneValue; category: LaneValue }
export type LaneMetadata = Map<number, CardFields>;
export interface LaneChange { lane: LaneField; value: LaneValue }
export interface Swimlane {
  value: LaneValue;
  label: string;
  count: number;
  cells: Map<number, TaskRecord[]>;
}

export function parseGrouping(input: string | null): LaneField | null {
  return input && Object.hasOwn(LANE_LABELS, input) ? input as LaneField : null;
}

export function laneValue(field: LaneField, task: TaskRecord, metadata: LaneMetadata): LaneValue {
  switch (field) {
    case 'PROJECT': return task.projectId == null ? null : String(task.projectId);
    case 'PRIORITY': return task.important ? 'important' : 'unflagged';
    case 'EPIC': return metadata.get(task.id)?.epic ?? null;
    case 'CATEGORY': return metadata.get(task.id)?.category ?? null;
  }
}

export function laneLabel(field: LaneField, value: LaneValue, projects: Map<number, string>) {
  if (value === null) return 'Unassigned';
  if (field === 'PROJECT') return projects.get(Number(value)) ?? 'Project #' + value;
  if (field === 'PRIORITY') return value === 'important' ? 'Important' : 'Unflagged';
  return value;
}

// Partition the already-sorted columns in one pass. A lane is a view of the
// task, so moving a card changes its field without creating another task.
export function buildSwimlanes(
  field: LaneField, grouped: Map<number, TaskRecord[]>, metadata: LaneMetadata,
  projects: Map<number, string>, includeUnassigned: boolean,
) {
  const lanes = new Map<LaneValue, Swimlane>();
  const ensure = (value: LaneValue) => {
    let lane = lanes.get(value);
    if (!lane) {
      lane = { value, label: laneLabel(field, value, projects), count: 0, cells: new Map() };
      lanes.set(value, lane);
    }
    return lane;
  };
  if (field === 'PRIORITY') {
    ensure('important');
    ensure('unflagged');
  } else {
    if (field === 'PROJECT') for (const id of projects.keys()) ensure(String(id));
    if (field !== 'PROJECT' || includeUnassigned) ensure(null);
  }
  for (const [columnId, tasks] of grouped) {
    for (const task of tasks) {
      const lane = ensure(laneValue(field, task, metadata));
      let bucket = lane.cells.get(columnId);
      if (!bucket) {
        bucket = [];
        lane.cells.set(columnId, bucket);
      }
      bucket.push(task);
      lane.count++;
    }
  }
  // Occupied rows come first. Keep empty project and unassigned destinations reachable.
  return [...lanes.values()].sort((a, b) =>
    Number(b.count > 0) - Number(a.count > 0) || Number(a.value == null) - Number(b.value == null)
    || a.label.localeCompare(b.label));
}

export function atCapacity(column: BoardColumnRecord) {
  return column.wipLimit != null && (column.usage ?? 0) >= column.wipLimit;
}

export function withUsage(columns: BoardColumnRecord[], tasks: TaskRecord[]) {
  if (!columns.some((column) => column.wipLimit != null)) return columns;
  const usage = new Map<number, number>();
  for (const { boardColumnId: id } of tasks) {
    if (id != null) usage.set(id, (usage.get(id) ?? 0) + 1);
  }
  return columns.map(column => ({
    ...column,
    usage: (column.members ?? [column]).reduce((total, member) => total + (usage.get(member.id) ?? 0), 0),
  }));
}
