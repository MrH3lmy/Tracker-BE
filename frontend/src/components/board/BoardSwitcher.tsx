import { useState, type ReactNode } from 'react';
import { Star } from 'lucide-react';
import { Button, Input, Popover, PopoverContent, PopoverTrigger, cn } from '../ui';
import { Check, ChevronDown, Settings, Plus, Search } from '../ui/icons';
import type { BoardView } from './boardViews';

interface BoardSwitcherProps {
  boards: BoardView[];
  selected: BoardView | null;
  onSelect: (id: number | null) => void;
  onCreate: () => void;
  onEdit: () => void;
  onFavorite: (board: BoardView) => void;
  busy: boolean;
  children?: ReactNode;
}

const ALL_TASKS = 'All tasks';

export function BoardSwitcher({ boards, selected, onSelect, onCreate, onEdit, onFavorite, busy, children }: BoardSwitcherProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const name = selected?.name ?? ALL_TASKS;
  const needle = search.trim().toLowerCase();
  const matches = (open ? boards : [])
    .filter((board) => board.name.toLowerCase().includes(needle))
    .sort((a, b) => Number(b.favorite) - Number(a.favorite) || a.name.localeCompare(b.name));
  const options: (BoardView | null)[] = ALL_TASKS.toLowerCase().includes(needle) ? [null, ...matches] : matches;

  const changeOpen = (next: boolean) => {
    setOpen(next);
    if (!next) setSearch('');
  };
  const choose = (board: BoardView | null) => {
    changeOpen(false);
    onSelect(board?.id ?? null);
  };

  return (
    <div role="group" aria-label="Board controls" className="flex w-full min-w-0 items-center gap-1 md:gap-2">
      <Popover open={open} onOpenChange={changeOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={`Switch board, ${name}`}
            title={name}
            disabled={busy}
            className="-ms-1 flex min-h-10 min-w-0 cursor-pointer items-center gap-2 rounded-lg px-1 text-xl font-semibold tracking-tight text-fg hover:bg-inset disabled:opacity-50 md:max-w-[35vw] md:text-2xl"
          >
            <span className="truncate">{name}</span>
            <ChevronDown className="size-4 shrink-0 text-fg-muted" aria-hidden />
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" aria-label="Choose board" className="max-h-[var(--radix-popover-content-available-height)] max-w-[calc(100vw-1rem)] overflow-y-auto">
          <div className="relative">
            <Search className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-fg-subtle" aria-hidden />
            <Input
              type="search"
              aria-label="Search boards"
              placeholder="Search boards"
              className="pl-9"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing && !busy && options.length === 1) choose(options[0]);
              }}
            />
          </div>
          <ul className="mt-2 max-h-[min(50dvh,20rem)] space-y-0.5 overflow-y-auto">
            {options.map((board) => {
              const current = board?.id === selected?.id;
              const label = board?.name ?? ALL_TASKS;
              return (
                <li key={board?.id ?? 'all'} className={cn('flex items-center rounded-md', current && 'bg-brand-soft')}>
                  <button
                    type="button"
                    aria-current={current || undefined}
                    disabled={busy}
                    onClick={() => choose(board)}
                    className={cn(
                      'flex min-h-10 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md px-2 text-start text-sm hover:bg-inset',
                      current ? 'font-semibold text-brand' : 'text-fg',
                    )}
                  >
                    <Check className={cn('h-4 w-4 shrink-0', !current && 'invisible')} aria-hidden />
                    <span className="truncate" title={label}>{label}</span>
                  </button>
                  {board && (
                    <Button
                      variant="ghost"
                      iconOnly
                      aria-label={`Favorite ${board.name}`}
                      aria-pressed={board.favorite}
                      title={board.favorite ? 'Remove from favorites' : 'Add to favorites'}
                      disabled={busy}
                      onClick={() => onFavorite(board)}
                    >
                      <Star className={cn('h-4 w-4', board.favorite && 'fill-current text-caution')} aria-hidden />
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
          {options.length === 0 && <p className="py-3 text-center text-sm text-fg-muted">No matching boards</p>}
        </PopoverContent>
      </Popover>
      {selected && (
        <>
          <button type="button" aria-label={selected.favorite ? 'Unpin this board' : 'Pin this board'}
            title={selected.favorite ? 'Remove from favorites' : 'Add to favorites'}
            aria-pressed={selected.favorite} disabled={busy} onClick={() => onFavorite(selected)}
            className="grid size-9 shrink-0 place-items-center rounded-lg text-fg-muted hover:bg-inset">
            <Star className={cn('size-[17px]', selected.favorite && 'fill-amber-400 text-amber-500')} aria-hidden />
          </button>
          <Button variant="ghost" iconOnly aria-label="Edit board" title="Edit board" onClick={onEdit} disabled={busy}>
            <Settings className="size-4" aria-hidden />
          </Button>
        </>
      )}
      {children}
      <Button variant="primary" aria-label="New board" title="New board" className="rounded-lg! shadow-xs max-md:size-10 max-md:px-0!" onClick={onCreate} disabled={busy}>
        <Plus className="size-4" aria-hidden />
        <span className="hidden md:inline">New board</span>
      </Button>
    </div>
  );
}
