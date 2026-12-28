import { useEffect, useState } from 'react';
import { type QueryClient, useQueryClient } from '@tanstack/react-query';

export interface BacklogView {
  tab: 'assigned' | 'backlog';
  search: string;
  filter: string;
  sort: string;
  page: number;
}

// The app creates a fresh client per account. If storage is blocked, keep
// controls for the lifetime of that client, independent of query expiry.
const fallback = new WeakMap<QueryClient, Map<string, BacklogView>>();

function parseView(raw: unknown, defaults: BacklogView): BacklogView {
  if (!raw || typeof raw !== 'object') return defaults;
  const value = raw as Partial<BacklogView>;
  return {
    tab: value.tab === 'assigned' || value.tab === 'backlog' ? value.tab : defaults.tab,
    search: typeof value.search === 'string' ? value.search : '',
    filter: value.filter && ['important', 'blocked', 'ready'].includes(value.filter) ? value.filter : '',
    sort: value.sort && ['title', 'due'].includes(value.sort) ? value.sort : 'priority',
    page: typeof value.page === 'number' && Number.isSafeInteger(value.page) && value.page > 0 ? value.page : 0,
  };
}

// The drawer unmounts on close and preview. Keep just the controls per browser
// tab, never a copy of the tasks or the board's own search parameters.
export function useBacklogView(scope: string, authenticated: boolean, assigned: boolean) {
  const client = useQueryClient();
  const defaults: BacklogView = {
    tab: assigned ? 'assigned' : 'backlog', filter: '', sort: 'priority', search: '', page: 0,
  };
  const [view, setView] = useState(() => {
    const cached = fallback.get(client)?.get(scope);
    if (cached) return cached;
    if (authenticated) {
      try {
        const raw = sessionStorage.getItem(scope);
        if (raw !== null) return parseView(JSON.parse(raw), defaults);
      } catch { /* Malformed or unavailable storage. Start with the default controls. */ }
    }
    return defaults;
  });

  useEffect(() => {
    if (authenticated) {
      try {
        sessionStorage.setItem(scope, JSON.stringify(view));
        fallback.get(client)?.delete(scope);
        return;
      } catch { /* Some browsers disable storage or limit the available space. */ }
    }
    const views = fallback.get(client) ?? new Map<string, BacklogView>();
    views.set(scope, view);
    fallback.set(client, views);
  }, [authenticated, client, scope, view]);

  const update = (changes: Partial<BacklogView>) => {
    setView(current => ({ ...current, page: 0, ...changes }));
  };
  const changed = view.tab !== defaults.tab || view.search !== '' || view.sort !== 'priority' ||
    view.filter !== '' || view.page !== 0;
  return { view, update, changed, reset: () => setView(defaults) };
}
