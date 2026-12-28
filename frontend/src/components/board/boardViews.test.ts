import { describe, expect, it } from 'vitest';
import type { TaskRecord } from '../tasks/taskTypes';
import type { BoardColumnRecord } from './boardTypes';
import { boardColumns, displayGroups, insertionIndex, workflowDrop, workflowTargets } from './boardViews';

const canonical: BoardColumnRecord[] = [
  { id: 1, status: 'BACKLOG', name: 'Queue', position: 0 },
  { id: 2, status: 'IN_PROGRESS', name: 'Started', position: 1 },
  { id: 3, status: 'WAITING', name: 'Waiting', position: 2 },
  { id: 4, status: 'DONE', name: 'Done', position: 3 },
];
const layout = boardColumns(canonical, {
  id: 1, projectIds: [], name: 'Website', favorite: false,
  columns: [{ name: 'Work', status: 'IN_PROGRESS', additionalStatuses: ['WAITING'] }, { name: 'Queue', status: 'BACKLOG' }],
});
const targets = workflowTargets(layout);
const tasks: TaskRecord[] = [1, 2, 2, 3, 3, 4].map((boardColumnId, index) => ({
  title: 'Item ' + index, boardColumnId, id: index + 20, position: index,
}));
const all = displayGroups(tasks, layout, targets);

describe('custom layout drops', () => {
  it('uses the configured default even over a secondary card, including an empty default', () => {
    const visible = displayGroups([tasks[0], tasks[3]], layout, targets);
    expect(workflowDrop(20, 23, tasks, visible, targets)).toMatchObject({ targetColumnId: 2, targetIndex: 0 });
  });

  it('orders against only the correct status siblings, including hidden cards', () => {
    const visible = displayGroups(tasks.filter(task => task.id !== 21), layout, targets);
    const drop = workflowDrop(20, 22, tasks, visible, targets);
    if (!drop || 'needsStatus' in drop) throw Error('Missing destination');
    expect(drop.targetColumnId).toBe(2);
    expect(insertionIndex(20, drop.targetIndex, drop.siblings, all.get(2)!.slice(0, 2))).toBe(1);
    expect(workflowDrop(20, 23, tasks, all, targets)).toMatchObject({ targetColumnId: 2, targetIndex: 2 });
  });

  it('preserves the secondary status on a reorder or a cross-lane move within the group', () => {
    expect(workflowDrop(23, 24, tasks, all, targets)).toMatchObject({ targetColumnId: 3, targetIndex: 1 });
    expect(workflowDrop(24, 21, tasks, all, targets)).toMatchObject({ targetColumnId: 3, targetIndex: 0 });
    expect(workflowDrop(24, 'column-2', tasks, new Map(), targets)).toMatchObject({ targetColumnId: 3, targetIndex: 0 });
  });

  it('never guesses an unmapped destination and allows moving out again', () => {
    expect(workflowDrop(20, 'column-4', tasks, all, targets)).toMatchObject({ needsStatus: true });
    expect(workflowDrop(25, 'column-1', tasks, all, targets)).toMatchObject({ targetColumnId: 1 });
    expect([...all.values()].flat().map(t => t.id)).toEqual([21, 22, 23, 24, 20, 25]);
  });
});
