import { Link } from 'react-router-dom';
import { cn } from '../ui';
import { NavGroups, type NavDensity } from './NavList';
import { TrackerMark } from './TrackerMark';
import type { NavGroup } from './navigation';

export interface SidebarProps {
  groups: NavGroup[];
  density: NavDensity;
}

/**
 * `adaptive-navigation`: screens >= 1024px get a sidebar. Between 768 and 1023
 * it renders as a labelled rail; below 768 it is replaced entirely by the tab
 * bar, so exactly one navigation model is live at any width.
 *
 * The rail keeps visible labels rather than going icon-only -- see NavList for
 * why (`nav-label-icon`).
 */
export function Sidebar({ groups, density }: SidebarProps) {
  const isRail = density === 'rail';

  return (
    <aside
      data-density={density}
      className={cn(
        'sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-line bg-card md:flex',
        isRail ? 'w-(--shell-rail-w)' : 'w-(--shell-sidebar-w)',
      )}
    >
      <Link
        to="/today"
        className={cn(
          'flex h-(--shell-topbar-h) shrink-0 items-center gap-2.5 border-b border-line hover:bg-canvas focus-visible:-outline-offset-4',
          isRail ? 'justify-center' : 'px-5',
        )}
      >
        <TrackerMark />
        <span className={cn('truncate text-[18px] font-bold tracking-[-0.045em] text-fg', isRail && 'sr-only')}>
          Tracker
        </span>
      </Link>

      <div className={cn(
        'min-h-0 flex-1 overflow-y-auto overscroll-contain bg-canvas/50 py-4 [scrollbar-width:thin]',
        isRail ? 'px-1.5' : 'px-2.5',
      )}>
        <NavGroups groups={groups} density={density} />
      </div>
    </aside>
  );
}
