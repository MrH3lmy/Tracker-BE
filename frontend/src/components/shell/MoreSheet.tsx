import * as RadixDialog from '@radix-ui/react-dialog';
import { Button, cn } from '../ui';
import { X } from '../ui/icons';
import { useReturnFocus } from '../ui/useReturnFocus';
import { NavGroups } from './NavList';
import { AccountMenu } from './AccountMenu';
import { TrackerMark } from './TrackerMark';
import type { NavGroup } from './navigation';
import type { AuthUser } from '../../authContext';

export interface MoreSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  groups: NavGroup[];
  user: AuthUser | null;
  onLogout: () => void;
}

/**
 * The one place below `md` that lists every destination, replacing the inline
 * nav panel that used to duplicate the sidebar under the header.
 *
 * `persistent-nav`: core navigation stays reachable from any depth.
 * `modal-escape`: Radix gives Escape, an overlay click, and this explicit close
 * button.
 */
export function MoreSheet({ open, onOpenChange, groups, user, onLogout }: MoreSheetProps) {
  const returnFocus = useReturnFocus();

  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-(--z-overlay) bg-scrim md:hidden" />
        <RadixDialog.Content
          id="shell-more-sheet"
          aria-modal="true"
          onOpenAutoFocus={returnFocus.onOpenAutoFocus}
          onCloseAutoFocus={returnFocus.onCloseAutoFocus}
          className={cn(
            'fixed inset-y-0 left-0 z-(--z-overlay) flex w-[min(20rem,88vw)] flex-col',
            'border-r border-line bg-card md:hidden',
          )}
        >
          <div className="flex h-(--shell-topbar-h) shrink-0 items-center gap-2.5 border-b border-line pr-2 pl-5">
            <TrackerMark />
            <RadixDialog.Title className="mr-auto text-[18px] font-bold tracking-[-0.045em] text-fg">
              Tracker<span className="sr-only"> navigation</span>
            </RadixDialog.Title>
            <RadixDialog.Description className="sr-only">
              All Tracker destinations and account actions
            </RadixDialog.Description>
            <RadixDialog.Close asChild>
              <Button variant="ghost" size="sm" iconOnly className="min-h-11 min-w-11" aria-label="Close navigation menu">
                <X className="size-5" aria-hidden />
              </Button>
            </RadixDialog.Close>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-canvas/50 px-2.5 py-4">
            <NavGroups groups={groups} density="full" onNavigate={() => onOpenChange(false)} />
          </div>

          {user && (
            <div className="border-t border-line px-3 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))]">
              <AccountMenu user={user} onLogout={onLogout} inSheet />
            </div>
          )}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
