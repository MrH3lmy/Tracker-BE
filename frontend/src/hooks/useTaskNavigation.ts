import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../authContext';

const destinations = new Map([
  ['/calendar', 'Calendar'], ['/calendar/week', 'Week'], ['/calendar/day', 'Day'],
  ['/calendar/auto-plan', 'Auto-plan'], ['/tasks', 'Tasks'], ['/tasks/board', 'Board'],
  ['/tasks/matrix', 'Matrix'], ['/backlog', 'Backlog'], ['/sprints', 'Sprints'],
  ['/search', 'Search'], ['/today', 'Today'], ['/focus', 'Focus'], ['/dashboard', 'Dashboard'],
]);

function destination(path: string) {
  const pathname = path.split(/[?#]/, 1)[0].replace(/\/+$/, '').toLowerCase();
  return /^\/tasks\/projects\/[1-9]\d*$/.test(pathname) ? 'Project' : destinations.get(pathname);
}

interface Origin {
  owner: string | number | null;
  path: string;
  depth: number;
}

function readOrigin(state: unknown, owner: Origin['owner']): Origin | null {
  if (!state || typeof state !== 'object' || !('taskOrigin' in state)) return null;
  const origin = state.taskOrigin as Origin | undefined;
  if (!origin || origin.owner !== owner || typeof origin.path !== 'string' || !destination(origin.path)) return null;
  return Number.isSafeInteger(origin.depth) && origin.depth > 0 ? origin : null;
}

// Keep task URLs canonical. History state carries only the originating view,
// never a form draft or a chain of previous location objects.
export function useTaskOrigin() {
  const { user } = useAuth();
  const owner = user?.id ?? null;
  const { pathname, search, hash, state } = useLocation();
  const path = pathname + search + hash;
  if (destination(path)) return { taskOrigin: { owner, path, depth: 1 } };
  const previous = readOrigin(state, owner);
  return previous && /^\/tasks\/\d+\/*$/i.test(pathname)
    ? { taskOrigin: { ...previous, depth: previous.depth + 1 } }
    : null;
}

export function useOpenTask() {
  const navigate = useNavigate();
  const state = useTaskOrigin();
  return (id: number | string) => navigate('/tasks/' + id, { state });
}

export function useTaskReturn() {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const origin = readOrigin(location.state, user?.id ?? null);
  const to = origin?.path ?? '/tasks';
  const label = origin ? 'Back to ' + destination(to) : 'All tasks';
  const goBack = () => {
    // Prefer the original entry, including its board preview state, when the
    // browser still has it. A fresh or restored history can instead use the URL.
    const entry = window.history.state;
    if (origin && entry?.key === location.key && entry.idx >= origin.depth) {
      navigate(-origin.depth);
    } else {
      navigate(to, { replace: true });
    }
  };
  return { to, label, goBack };
}
