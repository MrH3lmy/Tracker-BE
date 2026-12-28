import { Link, useNavigate } from 'react-router-dom';
import type { FormEvent, ReactNode } from 'react';
import { useState } from 'react';
import { Button } from '../ui';
import { MenuIcon, PanelLeft, Plus, Search } from '../ui/icons';
import { Breadcrumbs } from './Breadcrumbs';
import { AccountMenu } from './AccountMenu';
import type { Crumb } from './navigation';
import type { AuthUser } from '../../authContext';

export interface TopBarProps {
  crumbs: Crumb[];
  user: AuthUser | null;
  onLogout: () => void;
  onQuickAdd?: () => void;
  onOpenMoreSheet: () => void;
  isMoreSheetOpen: boolean;
  onToggleSidebar: () => void;
  isSidebarCollapsed: boolean;
  notificationSlot?: ReactNode;
}

/**
 * `search-accessible`: search must be reachable from the top bar rather than
 * buried in a list. It was previously the seventh of nine sidebar items. The
 * field submits to the existing /search route, so the deep link is unchanged and
 * the URL still carries the query.
 */
function SearchField() {
  const navigate = useNavigate();
  const [term, setTerm] = useState('');

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = term.trim();
    navigate(trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : '/search');
  };

  return (
    <form role="search" onSubmit={handleSubmit} className="relative hidden w-48 md:block lg:w-60 xl:w-72">
      <label htmlFor="shell-search" className="sr-only">
        Search tasks, notes and projects
      </label>
      <Search
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-subtle"
        aria-hidden
      />
      <input
        id="shell-search"
        type="search"
        value={term}
        onChange={(event) => setTerm(event.target.value)}
        placeholder="Search workspace"
        className="h-8.5 w-full rounded-md border border-line bg-canvas pr-3 pl-9 text-[13px] text-fg transition-colors duration-(--duration-fast) placeholder:text-fg-muted hover:border-line-strong focus:border-brand focus:bg-card any-pointer-coarse:min-h-11"
      />
    </form>
  );
}

export function TopBar({
  crumbs,
  user,
  onLogout,
  onQuickAdd,
  onOpenMoreSheet,
  isMoreSheetOpen,
  onToggleSidebar,
  isSidebarCollapsed,
  notificationSlot,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-(--z-sticky) flex h-(--shell-topbar-h) shrink-0 items-center gap-1 border-b border-line bg-card px-2 md:gap-3 md:px-4">
      {/* Small screens use the sheet to reach all workspaces. */}
      <Button
        variant="ghost"
        size="sm"
        iconOnly
        className="min-h-11 min-w-11 md:hidden"
        onClick={onOpenMoreSheet}
        aria-expanded={isMoreSheetOpen}
        aria-controls="shell-more-sheet"
        aria-label="Open navigation menu"
      >
        <MenuIcon className="h-5 w-5" aria-hidden />
      </Button>

      <Button
        variant="ghost"
        size="sm"
        iconOnly
        // `hidden` would lose to Button's base `inline-flex`; a variant wins.
        className="max-lg:hidden any-pointer-coarse:min-h-11 any-pointer-coarse:min-w-11"
        onClick={onToggleSidebar}
        aria-expanded={!isSidebarCollapsed}
        aria-label={isSidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        title={isSidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
      >
        <PanelLeft className="size-[17px] stroke-[1.75]" aria-hidden />
      </Button>
      <span aria-hidden className="hidden h-4 w-px shrink-0 bg-line lg:block" />
      <div className="min-w-0 shrink">
        <Breadcrumbs crumbs={crumbs} />
      </div>

      <div className="ml-auto flex shrink-0 items-center md:gap-3">
        <SearchField />
        {/* Search still needs to be one tap away where the field does not fit. */}
        <Link
          to="/search"
          aria-label="Search"
          className="inline-flex size-11 cursor-pointer items-center justify-center rounded-md text-fg-muted transition-colors duration-(--duration-fast) hover:bg-inset hover:text-fg md:hidden"
        >
          <Search className="h-5 w-5" aria-hidden />
        </Link>
        {onQuickAdd && (
          <Button
            variant="primary"
            size="sm"
            className="max-lg:hidden any-pointer-coarse:min-h-11"
            onClick={onQuickAdd}
            title="Quick add (Ctrl+K)"
          >
            <Plus className="h-4 w-4" aria-hidden />
            Quick add
          </Button>
        )}
        {notificationSlot && (
          <div className="flex items-center justify-center max-md:[&>button]:size-11 any-pointer-coarse:[&>button]:size-11">
            {notificationSlot}
          </div>
        )}
        {user && <span aria-hidden className="hidden h-5 w-px bg-line md:block" />}
        {user && <AccountMenu user={user} onLogout={onLogout} />}
      </div>
    </header>
  );
}
