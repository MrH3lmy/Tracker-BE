import { useNavigate } from 'react-router-dom';
import { Badge, cn, Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from '../ui';
import { ChevronDown, LogOut, Settings, User } from '../ui/icons';
import type { AuthUser } from '../../authContext';

export interface AccountMenuProps {
  user: AuthUser;
  onLogout: () => void;
  inSheet?: boolean;
}

/**
 * `destructive-nav-separation`: log out is a destructive action and must be
 * spatially separated from ordinary navigation. The previous shell rendered it
 * as a bare button sitting inline between the notification bell and the user's
 * name, one stray click away from normal chrome. It now lives behind an explicit
 * account menu, below a separator, styled as destructive.
 */
export function AccountMenu({ user, onLogout, inSheet = false }: AccountMenuProps) {
  const navigate = useNavigate();
  const name = user.displayName?.trim() || user.email;
  const initials = name.split(/\s+/).slice(0, 2).map((part) => Array.from(part)[0]).join('').toUpperCase();

  return (
    <Menu>
      <MenuTrigger
        className={cn(
          'flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-2.5 rounded-md px-1.5 text-left transition-colors duration-(--duration-fast) hover:bg-inset',
          inSheet ? 'w-full' : 'md:max-w-44 xl:max-w-52',
        )}
        aria-label={`Account menu for ${name}`}
      >
        <span
          aria-hidden
          className="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-soft text-[11px] font-bold tracking-tight text-brand ring-1 ring-brand/15"
        >
          {initials || '?'}
        </span>
        <span className={cn('min-w-0 flex-1 flex-col', inSheet ? 'flex' : 'hidden md:flex')}>
          <span className="truncate text-[13px] font-medium text-fg">{name}</span>
          {user.tier === 'PREMIUM' && <span className="truncate text-[11px] text-fg-subtle">Premium</span>}
        </span>
        <ChevronDown className={cn('size-3.5 shrink-0 text-fg-subtle', !inSheet && 'hidden md:block')} aria-hidden />
      </MenuTrigger>
      <MenuContent className="min-w-56 max-w-[min(20rem,90vw)]">
        <MenuLabel>
          <span className="block truncate font-normal text-fg">{name}</span>
          <span className="block truncate text-fg-subtle">{user.email}</span>
        </MenuLabel>
        {user.tier === 'PREMIUM' && (
          <div className="px-2.5 pb-1.5">
            <Badge variant="brand">Premium</Badge>
          </div>
        )}
        <MenuSeparator />
        <MenuItem onSelect={() => navigate('/settings')}>
          <Settings className="h-4 w-4 shrink-0" aria-hidden />
          Settings
        </MenuItem>
        <MenuItem onSelect={() => navigate('/settings')}>
          <User className="h-4 w-4 shrink-0" aria-hidden />
          Profile and appearance
        </MenuItem>
        <MenuSeparator />
        <MenuItem destructive onSelect={onLogout}>
          <LogOut className="h-4 w-4 shrink-0" aria-hidden />
          Log out
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}
