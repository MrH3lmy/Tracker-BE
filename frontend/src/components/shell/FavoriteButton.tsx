import { Star } from 'lucide-react';
import type { useFavoriteControls } from '../../hooks/useFavorites';
import { Button, cn } from '../ui';

interface Props {
  label: string;
  pinned: boolean;
  disabled: boolean;
  iconOnly?: boolean;
  onClick: () => void;
}

export function FavoriteButton({ label, pinned, disabled, iconOnly, onClick }: Props) {
  const text = (pinned ? 'Unpin ' : 'Pin ') + label;
  return (
    <Button variant={iconOnly ? 'ghost' : 'secondary'} iconOnly={iconOnly}
      aria-label={text} aria-pressed={pinned} title={text} disabled={disabled} onClick={onClick}>
      <Star className={cn('size-4', pinned && 'fill-current text-caution')} aria-hidden />
      {!iconOnly && text}
    </Button>
  );
}

export function FavoriteFeedback({ controls }: { controls: ReturnType<typeof useFavoriteControls> }) {
  if (!controls.error) return null;
  return (
    <p role="alert" className="text-sm text-critical">
      {controls.error.message}
      {controls.retry && <Button variant="ghost" size="sm" onClick={() => void controls.retry?.()}>Retry favorites</Button>}
    </p>
  );
}
