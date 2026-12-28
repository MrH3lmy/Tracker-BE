import { useSearchParams } from 'react-router-dom';
import type { Focus } from '../components/scheduler/schedulerStyleUtils';
import { parseDateOnly, todayDateOnlyKey } from '../lib/dateOnly';
import { CALENDAR_VIEW_TABS } from '../router/routes';

type PlanningTab = 'board' | 'today' | 'weekly';

// Use the same day as an anchor for month, week and day. Keep explicit choices
// in the current history entry so Back from a task restores the visible view.
export function useCalendarView() {
  const [params, setParams] = useSearchParams();
  const rawDate = params.get('date');
  const chosen = rawDate && /^[1-9]\d{3}-\d{2}-\d{2}$/.test(rawDate) && parseDateOnly(rawDate) ? rawDate : null;
  const date = chosen ?? todayDateOnlyKey();
  const rawFocus = params.get('focus');
  const focus: Focus = rawFocus === 'work' || rawFocus === 'training' ? rawFocus : 'all';
  const rawTab = params.get('tab');
  const tab: PlanningTab = rawTab === 'today' || rawTab === 'weekly' ? rawTab : 'board';

  const set = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  // Only carry calendar controls to sibling views.
  const shared = new URLSearchParams();
  if (chosen) shared.set('date', chosen);
  if (focus !== 'all') shared.set('focus', focus);
  if (tab !== 'board') shared.set('tab', tab);
  const tabs = shared.size
    ? CALENDAR_VIEW_TABS.map(item => ({ ...item, path: item.path + '?' + shared }))
    : CALENDAR_VIEW_TABS;
  return {
    date, focus, tab, tabs,
    setDate: (next: string) => set('date', next),
    setFocus: (next: Focus) => set('focus', next === 'all' ? null : next),
    setTab: (next: PlanningTab) => set('tab', next === 'board' ? null : next),
  };
}
