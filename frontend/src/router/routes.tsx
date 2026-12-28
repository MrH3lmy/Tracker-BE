import type { ReactElement } from 'react';
import type { SectionTabItem } from '../components/SectionTabs';
import {
  BoardPage,
  CalendarPage,
  CalendarWeekPage,
  DashboardPage,
  DeveloperToolsPage,
  FocusPage,
  HabitAnalysisPage,
  HabitsPage,
  ImportPage,
  InsightsPage,
  MatrixPage,
  NotePage,
  NotesPage,
  PlaceholderPage,
  PlanningPage,
  ProjectDetailPage,
  ProjectsPage,
  SchedulerPage,
  SearchPage,
  SettingsPage,
  SprintPage,
  TaskDetailPage,
  TasksPage,
  TodayPage,
  WeeklyReviewPage,
} from './routePages';

export interface AppRoute {
  label: string;
  path: string;
  element: ReactElement;
}

/** Tasks section: List / Board / Matrix are views of the same task data, not separate products. */
export const TASK_VIEW_TABS: SectionTabItem[] = [
  { path: '/tasks', label: 'List', end: true },
  { path: '/tasks/board', label: 'Board' },
  { path: '/tasks/matrix', label: 'Matrix' },
  { path: '/tasks/projects', label: 'Projects' },
];

/** Calendar section: Month / Week / Day / Auto-plan absorb the old standalone Calendar, Scheduler, and Planning pages. */
export const CALENDAR_VIEW_TABS: SectionTabItem[] = [
  { path: '/calendar', label: 'Month', end: true },
  { path: '/calendar/week', label: 'Week' },
  { path: '/calendar/day', label: 'Day' },
  { path: '/calendar/auto-plan', label: 'Auto-plan' },
];

// One entry per primary sidebar tab, pointing at that section's default view.
export const primaryRoutes: AppRoute[] = [
  { label: 'Today', path: '/today', element: <TodayPage /> },
  { label: 'Tasks', path: '/tasks', element: <TasksPage /> },
  { label: 'Habits', path: '/habits', element: <HabitsPage /> },
  { label: 'Notes', path: '/notes', element: <NotesPage /> },
  { label: 'Calendar', path: '/calendar', element: <CalendarPage /> },
  { label: 'Insights', path: '/insights', element: <InsightsPage /> },
  { label: 'Search', path: '/search', element: <SearchPage /> },
  { label: 'Settings', path: '/settings', element: <SettingsPage /> },
  { label: 'Import', path: '/import', element: <ImportPage /> },
];

// Additional views within a section. Reachable by URL and via each section's
// in-page SectionTabs, but not listed individually in the sidebar.
export const sectionRoutes: AppRoute[] = [
  { label: 'Tasks Board', path: '/tasks/board', element: <BoardPage /> },
  { label: 'Tasks Matrix', path: '/tasks/matrix', element: <MatrixPage /> },
  { label: 'Tasks Projects', path: '/tasks/projects', element: <ProjectsPage /> },
  { label: 'Calendar Week', path: '/calendar/week', element: <CalendarWeekPage /> },
  { label: 'Calendar Day', path: '/calendar/day', element: <SchedulerPage /> },
  { label: 'Calendar Auto-plan', path: '/calendar/auto-plan', element: <PlanningPage /> },
];

export const developerRoutes: AppRoute[] = [
  { label: 'Error Playground', path: '/errors', element: <PlaceholderPage title="Error Playground" /> },
  { label: 'Developer Tools', path: '/developer-tools', element: <DeveloperToolsPage /> },
];

// Routes that render via the router but do not appear as sidebar tabs.
export const detailRoutes: AppRoute[] = [
  { label: 'Dashboard', path: '/dashboard', element: <DashboardPage /> },
  { label: 'Focus', path: '/focus', element: <FocusPage /> },
  { label: 'Backlog', path: '/backlog', element: <SprintPage view="backlog" /> },
  { label: 'Sprints', path: '/sprints', element: <SprintPage view="sprints" /> },
  { label: 'Reports', path: '/reports', element: <SprintPage view="reports" /> },
  { label: 'Project Detail', path: '/tasks/projects/:id', element: <ProjectDetailPage /> },
  { label: 'Note Page', path: '/notes/:id', element: <NotePage /> },
  { label: 'Task Detail', path: '/tasks/:id', element: <TaskDetailPage /> },
  { label: 'Habit Analysis', path: '/habits/analysis', element: <HabitAnalysisPage /> },
  { label: 'Weekly Review', path: '/weekly-review', element: <WeeklyReviewPage /> },
];

// Old top-level routes that moved under a section. Kept working via redirect
// so bookmarks and saved links don't break.
export const legacyRedirects: { from: string; to: string }[] = [
  { from: '/board', to: '/tasks/board' },
  { from: '/matrix', to: '/tasks/matrix' },
  { from: '/planning', to: '/calendar/auto-plan' },
  { from: '/scheduler', to: '/calendar/day' },
];

export const appRoutes = [...primaryRoutes, ...sectionRoutes, ...developerRoutes, ...detailRoutes];

export const appTabs = primaryRoutes.map(({ label, path }) => ({ label, path }));
export const developerTabs = developerRoutes.map(({ label, path }) => ({ label, path }));
