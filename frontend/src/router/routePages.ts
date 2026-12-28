import { lazy } from 'react';

// Avoid a second loading step before the landing page or a directly opened note is usable.
export { TodayPage } from '../pages/TodayPage';
export { NotePage } from '../pages/NotePage';

export const BoardPage = lazy(() => import('../pages/BoardPage').then((module) => ({ default: module.BoardPage })));
export const CalendarPage = lazy(() => import('../pages/CalendarPage').then((module) => ({ default: module.CalendarPage })));
export const CalendarWeekPage = lazy(() => import('../pages/CalendarWeekPage').then((module) => ({ default: module.CalendarWeekPage })));
export const DeveloperToolsPage = lazy(() => import('../pages/DeveloperToolsPage').then((module) => ({ default: module.DeveloperToolsPage })));
export const HabitAnalysisPage = lazy(() => import('../pages/HabitAnalysisPage').then((module) => ({ default: module.HabitAnalysisPage })));
export const HabitsPage = lazy(() => import('../pages/HabitsPage').then((module) => ({ default: module.HabitsPage })));
export const ImportPage = lazy(() => import('../pages/ImportPage').then((module) => ({ default: module.ImportPage })));
export const InsightsPage = lazy(() => import('../pages/InsightsPage').then((module) => ({ default: module.InsightsPage })));
export const MatrixPage = lazy(() => import('../pages/MatrixPage').then((module) => ({ default: module.MatrixPage })));
export const NotesPage = lazy(() => import('../pages/NotesPage').then((module) => ({ default: module.NotesPage })));
export const PlaceholderPage = lazy(() => import('../pages/PlaceholderPage').then((module) => ({ default: module.PlaceholderPage })));
export const PlanningPage = lazy(() => import('../pages/PlanningPage').then((module) => ({ default: module.PlanningPage })));
export const ProjectDetailPage = lazy(() => import('../pages/ProjectDetailPage').then((module) => ({ default: module.ProjectDetailPage })));
export const ProjectsPage = lazy(() => import('../pages/ProjectsPage').then((module) => ({ default: module.ProjectsPage })));
export const SchedulerPage = lazy(() => import('../pages/SchedulerPage').then((module) => ({ default: module.SchedulerPage })));
export const SearchPage = lazy(() => import('../pages/SearchPage').then((module) => ({ default: module.SearchPage })));
export const SprintPage = lazy(() => import('../pages/SprintPage').then((module) => ({ default: module.SprintPage })));
export const SettingsPage = lazy(() => import('../pages/SettingsPage').then((module) => ({ default: module.SettingsPage })));
export const TaskDetailPage = lazy(() => import('../pages/TaskDetailPage').then((module) => ({ default: module.TaskDetailPage })));
export const TasksPage = lazy(() => import('../pages/TasksPage').then((module) => ({ default: module.TasksPage })));
export const WeeklyReviewPage = lazy(() => import('../pages/WeeklyReviewPage').then((module) => ({ default: module.WeeklyReviewPage })));
export const DashboardPage = lazy(() => import('../pages/DashboardPage').then((module) => ({ default: module.DashboardPage })));
export const FocusPage = lazy(() => import('../pages/FocusPage').then((module) => ({ default: module.FocusPage })));
