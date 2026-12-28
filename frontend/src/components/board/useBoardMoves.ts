import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { closestCenter, pointerWithin, type CollisionDetection, type DragEndEvent } from '@dnd-kit/core';
import { apiJson, type ApiCallResult } from '../../apiClient';
import { useAnnouncement } from '../../announcementContext';
import { invalidateTaskFamily, useTaskMutations } from '../../hooks/useApiQueries';
import { useUndoToast } from '../../undoToastContext';
import type { TaskRecord } from '../tasks/taskTypes';
import type { BoardColumnRecord } from './boardTypes';
import { groupByColumn, insertionIndex, matchesBoardFilters, sameColumn, workflowDrop, type Filters } from './boardViews';
import type { LaneMove } from './LaneMoveDialog';
import {
  atCapacity, buildSwimlanes, laneLabel, laneValue, type CardFields, type LaneChange, type LaneField,
} from './swimlanes';

const key = ['board-lanes'];
export const boardCollision: CollisionDetection = (args) => {
  if (!args.pointerCoordinates) return closestCenter(args);
  // A grab near the edge of a card can leave its center in the previous column.
  // Follow the pointer and prefer a card over its enclosing column or lane.
  const hits = pointerWithin(args);
  const card = hits.find((hit) => typeof hit.id === 'number');
  return card ? [card] : hits;
};

function rejection(result?: ApiCallResult<unknown>) {
  const message = (result?.data as { message?: unknown } | null)?.message;
  return result?.status === 400 && typeof message === 'string' && message
    ? message : 'Move rejected. Check unfinished prerequisites and try again.';
}

interface Options {
  boardId?: number;
  grouping: LaneField | null;
  projects: Map<number, string>;
  allowUnassigned: boolean;
  columns: BoardColumnRecord[];
  allTasks: TaskRecord[];
  tasks: TaskRecord[];
  tasksByColumn: Map<number, TaskRecord[]>;
  filters: Filters;
  setNotice: (notice: { text: string; taskId: number } | null) => void;
}

export function useBoardMoves({
  boardId, grouping, projects, allowUnassigned, columns, tasks, allTasks, tasksByColumn, filters, setNotice,
}: Options) {
  const client = useQueryClient();
  const { moveTask } = useTaskMutations();
  const { showUndo } = useUndoToast();
  const { announce } = useAnnouncement();
  const [dialog, setDialog] = useState<LaneMove | null>(null);
  const fields = useQuery({
    queryKey: key,
    queryFn: async ({ signal }) => {
      const result = await apiJson<CardFields[]>('GET', '/api/v1/board-lanes', undefined, { signal });
      if (!result.ok || !Array.isArray(result.data)) throw new Error('Could not load lane details.');
      return result.data;
    },
    retry: false,
  });
  const metadata = useMemo(() => new Map(fields.data?.map((entry) => [entry.taskId, entry])), [fields.data]);
  const needsFields = grouping === 'CATEGORY' || grouping === 'EPIC';
  const lanes = useMemo(() => grouping && (!needsFields || fields.data)
    ? buildSwimlanes(grouping, tasksByColumn, metadata, projects, allowUnassigned)
    : [], [grouping, needsFields, fields.data, tasksByColumn, metadata, projects, allowUnassigned]);
  const moveAcross = useMutation({
    mutationFn: ({ id, boardColumnId, position, change }: {
      id: number; boardColumnId: number; position: number; change: LaneChange;
    }) => apiJson<TaskRecord>('POST', '/api/v1/board-lanes/' + id + '/move',
      { boardId, boardColumnId, position, ...change }),
    onSettled: async () => {
      invalidateTaskFamily(client);
      await client.invalidateQueries({ queryKey: key });
    },
  });
  const busy = moveTask.isPending || moveAcross.isPending;

  function commitMove(task: TaskRecord, columnId: number, position: number | undefined, change?: LaneChange) {
    if (busy) return;
    const target = columns.find((column) => column.id === columnId);
    const source = columns.find((column) => column.id === task.boardColumnId);
    if (!target || !source) return;
    const tell = (text: string) => {
      announce(text);
      setNotice({ text, taskId: task.id });
    };
    if (atCapacity(target) && !sameColumn(target, source.id, columns)) {
      tell(target.name + ' is full. Move a card out first. Hidden cards count toward the limit.');
      return;
    }
    const full = groupByColumn(allTasks, columns);
    const previousIndex = full.get(source.id)?.findIndex((item) => item.id === task.id) ?? -1;
    if (previousIndex < 0) return;
    const nextIndex = position ?? (source.id === target.id ? previousIndex : full.get(target.id)?.length ?? 0);
    const original = change && { lane: change.lane, value: laneValue(change.lane, task, metadata) };
    const changedLane = original?.value !== change?.value;
    if (source.id === target.id && previousIndex === nextIndex && !changedLane) return;
    setNotice(null);

    const send = (undo: boolean) => {
      const dest = undo ? source : target;
      const index = undo ? previousIndex : nextIndex;
      const delta = undo ? original : change;
      const callbacks = {
        onSuccess: (result: ApiCallResult<unknown>) => {
          if (!result.ok) return tell(rejection(result));
          if (undo) return setNotice(null);
          const label = changedLane && change ? ' · ' + laneLabel(change.lane, change.value, projects) : '';
          const text = '"' + task.title + '" moved to ' + dest.name + label + '.';
          announce(text);
          if (filters.status && filters.status !== dest.status) {
            setNotice({ text: 'Moved to ' + dest.name + ' and hidden by the status filter.', taskId: task.id });
          } else if (changedLane && result.data && !matchesBoardFilters(result.data as TaskRecord, filters)) {
            setNotice({ text: 'Moved. The task no longer matches your filters.', taskId: task.id });
          }
          showUndo(text, () => send(true));
        },
        onError: () => tell(rejection()),
      };
      if (changedLane && delta) {
        moveAcross.mutate({ id: task.id, boardColumnId: dest.id, position: index, change: delta }, callbacks);
      } else {
        moveTask.mutate({ id: task.id, body: { boardColumnId: dest.id, status: dest.status, position: index } }, callbacks);
      }
    };
    send(false);
  }

  const onMove = (id: number, columnId: number) => {
    const task = tasks.find((item) => item.id === id);
    if (task && task.boardColumnId !== columnId) commitMove(task, columnId, undefined);
  };
  const onLaneMove = (task: TaskRecord) => {
    const lane = grouping ?? 'EPIC';
    if (task.boardColumnId != null) setDialog({
      task, columnId: task.boardColumnId, change: { lane, value: laneValue(lane, task, metadata) },
    });
  };

  const onDrop = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id || busy) return;
    const cell = over.data.current;
    const card = tasks.find((item) => item.id === over.id);
    const row = grouping && (card
      ? lanes.find((item) => item.value === laneValue(grouping, card, metadata))
      : lanes[cell?.laneIndex]);
    if (grouping && !row) return;
    const visible = row ? row.cells : tasksByColumn;
    const drop = workflowDrop(active.id, row && !card ? 'column-' + cell?.columnId : over.id, tasks, visible, columns);
    if (!drop) return;
    if ('needsStatus' in drop) {
      const text = 'Unmapped has no default status. Choose a status from the card’s move menu.';
      announce(text);
      setNotice({ text, taskId: drop.task.id });
      return;
    }
    const { task, targetColumnId: columnId, targetIndex } = drop;
    const full = groupByColumn(allTasks, columns);
    const position = insertionIndex(task.id, targetIndex, drop.siblings, full.get(columnId) ?? []);
    const change = grouping && row && laneValue(grouping, task, metadata) !== row.value
      ? { lane: grouping, value: row.value } : undefined;
    if (change?.lane === 'PROJECT') {
      setDialog({ task, columnId, change, position });
    } else {
      commitMove(task, columnId, position, change);
    }
  };
  return {
    dialog, metadata, fields, needsFields, lanes, busy, onMove, onDrop,
    onLaneMove: fields.data && !fields.isError ? onLaneMove : undefined,
    onClose: () => setDialog(null),
    onSubmit: ({ task, columnId, change, position }: LaneMove) => {
      setDialog(null);
      commitMove(task, columnId, position, change);
    },
  };
}
