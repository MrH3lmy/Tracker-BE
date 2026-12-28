import type { ComponentType } from 'react';
import type { Favorite } from '../../hooks/useFavorites';
import { boardSearchParams } from '../board/boardSearch';
import {
  AlertTriangle,
  Bookmark,
  Calendar,
  CalendarDays,
  List,
  ListChecks,
  Target,
  Columns3,
  FolderKanban,
  Flame,
  Grid2x2,
  Import,
  LayoutDashboard,
  ListTodo,
  Search,
  Settings,
  StickyNote,
  Sparkles,
  Timer,
  TrendingUp,
  Wrench,
} from '../ui/icons';
import { CALENDAR_VIEW_TABS, TASK_VIEW_TABS, appTabs, detailRoutes, developerTabs } from '../../router/routes';

export type NavIcon = ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;

export interface NavItem {
  label: string;
  path: string;
  icon: NavIcon;
  key?: string;
  boardSearch?: boolean;
}

export interface NavGroup {
  /** Rendered as a group heading; also the accessible name of the group's <nav>. */
  id: string;
  label: string;
  items: NavItem[];
}

const NAV_ICONS: Record<string, NavIcon> = {
  Today: CalendarDays,
  Tasks: ListTodo,
  Habits: Flame,
  Notes: StickyNote,
  Calendar: Calendar,
  Insights: TrendingUp,
  Search: Search,
  Settings: Settings,
  Import: Import,
  'Error Playground': AlertTriangle,
  'Developer Tools': Wrench,
};

const toNavItem = ({ label, path }: { label: string; path: string }): NavItem => ({
  label,
  path,
  icon: NAV_ICONS[label] ?? LayoutDashboard,
});

const primaryItems = appTabs.map(toNavItem);
const manageNavItems = primaryItems.filter(({ label }) => ['Search', 'Settings', 'Import'].includes(label));
const developerNavItems = developerTabs.map(toNavItem);

function favoriteItem(item: Favorite): NavItem {
  const { kind, id, label } = item;
  const key = kind + id;
  switch (kind) {
    case 'BOARD': return { key, label, path: '/tasks/board?board=' + id, icon: Columns3 };
    case 'BOARD_SEARCH': return { key, label, path: '/tasks/board?' + boardSearchParams(item.filters), icon: Bookmark, boardSearch: true };
    case 'PROJECT': return { key, label, path: '/tasks/projects/' + id, icon: FolderKanban };
    case 'SEARCH': return { key, label, path: '/search?' + new URLSearchParams({ q: item.query ?? label }), icon: Search };
  }
}

export function buildNavGroups(includeDeveloper: boolean, favorites: Favorite[] = []): NavGroup[] {
  const groups: NavGroup[] = [
    { id: 'workspaces', label: 'Workspaces', items: [
      { label: 'Today', path: '/today', icon: CalendarDays },
      { label: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
      { label: 'Tasks', path: '/tasks', icon: ListTodo },
    ] },
    { id: 'favorites', label: 'Favorites', items: favorites.map(favoriteItem) },
    { id: 'agile', label: 'Agile', items: [
      { label: 'Boards', path: '/tasks/board', icon: Columns3 },
      { label: 'Projects', path: '/tasks/projects', icon: FolderKanban },
      { label: 'Backlog', path: '/backlog', icon: List },
      { label: 'Sprints', path: '/sprints', icon: CalendarDays },
    ] },
    { id: 'planning', label: 'Planning', items: [
      { label: 'Calendar', path: '/calendar', icon: Calendar },
      { label: 'Auto-plan', path: '/calendar/auto-plan', icon: Sparkles },
      { label: 'Matrix', path: '/tasks/matrix', icon: Grid2x2 },
    ] },
    { id: 'personal', label: 'Personal', items: [
      { label: 'Focus', path: '/focus', icon: Timer },
      { label: 'Habits', path: '/habits', icon: Flame },
      { label: 'Notes', path: '/notes', icon: StickyNote },
    ] },
    { id: 'analytics', label: 'Analytics', items: [
      { label: 'Reports', path: '/reports', icon: Target },
      { label: 'Insights', path: '/insights', icon: TrendingUp },
      { label: 'Weekly Review', path: '/weekly-review', icon: ListChecks },
    ] },
    { id: 'manage', label: 'Manage', items: manageNavItems },
  ];
  if (includeDeveloper && developerNavItems.length > 0) {
    groups.push({ id: 'developer', label: 'Developer', items: developerNavItems });
  }
  return groups.filter((group) => group.items.length > 0);
}

/**
 * `bottom-nav-limit`: max five items, each with an icon *and* a visible label.
 * `bottom-nav-top-level`: destinations only -- the previous bar spent one of its
 * five slots on the Quick add action, which is why Quick add is now a separate
 * button rather than a tab.
 *
 * Habits keeps a slot because a habit check-in is the highest-frequency,
 * shortest-dwell interaction in the product, which is exactly what a tab bar is
 * for. Calendar and Insights are long-dwell destinations and sit one tap away
 * behind "More".
 */
const MOBILE_TAB_LABELS = ['Today', 'Tasks', 'Habits', 'Notes'];

export const mobileTabItems: NavItem[] = MOBILE_TAB_LABELS.map(
  (label) => primaryItems.find((item) => item.label === label),
).filter((item): item is NavItem => Boolean(item));

/** True when `pathname` is `routePath` or a descendant of it. */
export const pathMatchesRoute = (pathname: string, routePath: string) =>
  pathname === routePath || pathname.startsWith(`${routePath}/`);

export interface Crumb {
  label: string;
  /** Omitted for the trailing crumb, which is the current page. */
  path?: string;
}

const SECTION_TABS_BY_ROOT: Record<string, { path: string; label: string; end?: boolean }[]> = {
  '/tasks': TASK_VIEW_TABS,
  '/calendar': CALENDAR_VIEW_TABS,
};

/**
 * `breadcrumb-web`: routes three levels deep (`/tasks/projects/:id`, `/notes/:id`)
 * need orientation. The previous shell showed only a single route label, so a
 * project detail page was indistinguishable from the projects list.
 *
 * Crumbs are derived from routes that already exist -- this adds orientation, it
 * does not change the IA.
 */
export function buildBreadcrumbs(pathname: string, recordLabel?: string): Crumb[] {
  const allTabs = [...appTabs, ...developerTabs];
  const root = allTabs.find(({ path }) => pathMatchesRoute(pathname, path));
  if (!root) {
    // Detail routes that hang off no primary tab (e.g. /weekly-review) still
    // need a name; fall back to the route table rather than mislabelling them.
    const detail = detailRoutes.find(({ path }) => pathMatchesRoute(pathname, path));
    return [{ label: recordLabel ?? detail?.label ?? 'Tracker' }];
  }

  const crumbs: Crumb[] = [{ label: root.label, path: root.path }];
  const sectionTabs = SECTION_TABS_BY_ROOT[root.path] ?? [];

  // Deepest matching section tab, so /tasks/projects/7 picks "Projects".
  const section = sectionTabs
    .filter((tab) => !tab.end && pathMatchesRoute(pathname, tab.path))
    .sort((a, b) => b.path.length - a.path.length)[0];
  if (section) crumbs.push({ label: section.label, path: section.path });

  const deepest = section?.path ?? root.path;
  if (pathname !== deepest && recordLabel) crumbs.push({ label: recordLabel });

  // A crumb pointing at the page you are already on is not a link.
  const last = crumbs[crumbs.length - 1];
  if (last?.path === pathname) delete last.path;
  return crumbs;
}
