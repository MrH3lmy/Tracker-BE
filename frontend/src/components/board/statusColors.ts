import type { TaskStatus } from '../../validation/taskStatus';

export const statusColors: Record<TaskStatus, string> = {
  BACKLOG: 'bg-slate-400',
  NOT_STARTED: 'bg-sky-500',
  IN_PROGRESS: 'bg-indigo-500',
  WAITING: 'bg-amber-500',
  BLOCKED: 'bg-rose-500',
  DONE: 'bg-emerald-500',
  CANCELLED: 'bg-zinc-400',
};
