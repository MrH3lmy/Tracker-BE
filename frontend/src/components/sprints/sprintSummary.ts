import type { Sprint } from './useSprints';

// A task carried into another sprint may finish there later. Use each sprint's
// own result snapshot and count each member once, independently of live tasks.
export function sprintSummary(sprint: Sprint) {
  const remaining = new Set(sprint.taskIds);
  const planned = remaining.size;
  const take = (ids: number[]) => {
    const before = remaining.size;
    for (const id of ids) remaining.delete(id);
    return before - remaining.size;
  };
  const finished = take(sprint.completedTaskIds);
  const cancelled = take(sprint.cancelledTaskIds ?? []);
  const carried = take(sprint.carriedTaskIds);
  return { planned, finished, remaining: remaining.size, carried, cancelled };
}
