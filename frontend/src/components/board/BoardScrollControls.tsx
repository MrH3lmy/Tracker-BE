import { useLayoutEffect, useState, type RefObject } from 'react';
import { Button } from '../ui';
import { ChevronLeft, ChevronRight } from '../ui/icons';

/** Keep scroll events local so panning never re-renders the card tree. */
export function BoardScrollControls({ viewport, width, count, start, perPage }: {
  viewport: RefObject<HTMLDivElement | null>;
  width: number;
  count: number;
  start: number;
  perPage: number;
}) {
  const [first, setFirst] = useState(0);

  useLayoutEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const sync = () => setFirst(Math.round(element.scrollLeft / width));
    element.scrollTo({ left: Math.max(0, start) * width });
    sync();
    element.addEventListener('scroll', sync, { passive: true });
    return () => element.removeEventListener('scroll', sync);
  }, [viewport, start, width, count]);

  const move = (delta: number) => viewport.current?.scrollBy({ left: delta * width });
  return (
    <div className="flex shrink-0 items-center rounded-lg border border-line" role="group" aria-label="Scroll board columns">
      <Button variant="ghost" iconOnly size="sm" aria-label="Previous column" disabled={first <= 0} onClick={() => move(-1)}>
        <ChevronLeft className="size-4" aria-hidden />
      </Button>
      <span className="px-1 text-xs text-fg-muted tabular-nums">
        {first + 1}–{Math.min(count, first + perPage)} of {count}
      </span>
      <Button variant="ghost" iconOnly size="sm" aria-label="Next column" disabled={first + perPage >= count} onClick={() => move(1)}>
        <ChevronRight className="size-4" aria-hidden />
      </Button>
    </div>
  );
}
