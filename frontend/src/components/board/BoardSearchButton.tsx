import { useId, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useFavoriteControls } from '../../hooks/useFavorites';
import { FavoriteFeedback } from '../shell/FavoriteButton';
import { Button, Field, Input } from '../ui';
import { Bookmark, Check } from '../ui/icons';
import { boardSearchParams } from './boardSearch';

export function BoardSearchButton() {
  const [params] = useSearchParams();
  const filters = boardSearchParams(params);
  if (!filters.size || (filters.size === 1 && filters.has('board'))) {
    return <p className="border-t border-line pt-3 text-xs text-fg-muted">Choose a filter to save this search to Favorites.</p>;
  }
  return <SearchForm key={filters.get('board')} filters={filters} />;
}

function SearchForm({ filters }: { filters: URLSearchParams }) {
  const fieldId = useId();
  const [name, setName] = useState('');
  const controls = useFavoriteControls();
  const query = filters.toString();
  const saved = controls.items.find(item => item.kind === 'BOARD_SEARCH' && boardSearchParams(item.filters).toString() === query);
  const label = name.trim();
  const duplicate = controls.items.some(item => item.kind === 'BOARD_SEARCH' && item.label.toLowerCase() === label.toLowerCase());

  return (
    <div className="flex flex-col gap-2 border-t border-line pt-3">
      {saved ? (
        <div className="flex min-w-0 items-center gap-2">
          <Check className="size-4 shrink-0 text-positive" aria-hidden />
          <p role="status" className="min-w-0 flex-1 text-xs text-fg-muted">
            Saved to Favorites
            <span className="block truncate text-[13px] font-medium text-fg" title={saved.label}>{saved.label}</span>
          </p>
          <Button variant="ghost" size="sm" disabled={controls.disabled} aria-label={'Remove ' + saved.label + ' from Favorites'}
            onClick={() => controls.save({ action: 'removeBoardSearch', id: saved.id })}>Remove</Button>
        </div>
      ) : (
        <form onSubmit={(event) => {
          event.preventDefault();
          if (!label || duplicate || controls.disabled) return;
          controls.save(
            { action: 'saveBoardSearch', label, filters: Object.fromEntries(filters) },
            { onSuccess: () => setName('') },
          );
        }}>
          <Field label="Save search to Favorites" htmlFor={fieldId} error={duplicate ? 'Choose a different name for this search.' : undefined}>
            <div className="flex items-center gap-2">
              <Input id={fieldId} className="min-w-0" value={name} onChange={(event) => setName(event.target.value)}
                aria-invalid={duplicate} maxLength={80} placeholder="Search name" autoComplete="off" required />
              <Button type="submit" variant="primary" aria-label="Save board search" disabled={!label || duplicate || controls.disabled}>
                <Bookmark className="size-4" aria-hidden />Save
              </Button>
            </div>
          </Field>
        </form>
      )}
      <FavoriteFeedback controls={controls} />
    </div>
  );
}
