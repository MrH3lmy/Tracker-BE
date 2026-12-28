import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiJson } from '../../apiClient';

export interface Sprint {
  id: number;
  name: string;
  startDate: string;
  endDate: string;
  state: 'PLANNED' | 'ACTIVE' | 'CLOSED';
  taskIds: number[];
  completedTaskIds: number[];
  cancelledTaskIds?: number[];
  carriedTaskIds: number[];
  focusMinutes: number;
}

export type SprintInput = Pick<Sprint, 'name' | 'startDate' | 'endDate'>;
type SprintAction =
  | { action: 'create'; input: SprintInput }
  | { action: 'edit'; id: number; input: SprintInput }
  | { action: 'start'; id: number }
  | { action: 'close'; id: number; carryToSprintId: number | null }
  | { action: 'assign'; taskId: number; sprintId: number | null };

const path = '/api/v1/sprints';
const queryKey = ['sprints'];
const order = { ACTIVE: 0, PLANNED: 1, CLOSED: 2 };

export function useSprints() {
  return useQuery({
    queryKey,
    retry: false,
    staleTime: 10_000,
    queryFn: async ({ signal }) => {
      const { ok, data } = await apiJson<Sprint[]>('GET', path, undefined, { signal, timeoutMs: 15_000 });
      if (!ok || !Array.isArray(data) || data.some((sprint) =>
        !Array.isArray(sprint?.taskIds) || !Array.isArray(sprint.completedTaskIds) ||
        !Array.isArray(sprint.carriedTaskIds) || !Object.hasOwn(order, sprint.state))) {
        throw new Error('Could not load sprints.');
      }
      return [...data].sort((a, b) => order[a.state] - order[b.state]
        || (a.state === 'CLOSED' ? b.endDate.localeCompare(a.endDate) : a.startDate.localeCompare(b.startDate))
        || a.id - b.id);
    },
  });
}

async function writeSprint(request: SprintAction) {
  switch (request.action) {
    case 'create': return apiJson<Sprint>('POST', path, request.input);
    case 'edit': return apiJson('PUT', path + '/' + request.id, request.input);
    case 'start': return apiJson('POST', path + '/' + request.id + '/start');
    case 'close': return apiJson('POST', path + '/' + request.id + '/close', { carryToSprintId: request.carryToSprintId });
    case 'assign': return apiJson('PUT', path + '/tasks/' + request.taskId, { sprintId: request.sprintId });
  }
}

export function useSprintChange() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (request: SprintAction) => {
      const result = await writeSprint(request);
      if (!result.ok) {
        if ([400, 404, 409].includes(result.status)) {
          throw new Error('This change is no longer available. Check the sprint and task, then try again.');
        }
        throw new Error('Could not confirm the change. Check the latest sprint before retrying.');
      }
      return request.action === 'create' ? (result.data as Sprint | null)?.id : undefined;
    },
    // A failed connection can still mean the server accepted a move or closed a sprint.
    onSettled: () => client.invalidateQueries({ queryKey }),
  });
}
