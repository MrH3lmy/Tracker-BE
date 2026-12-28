import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '../ui';

interface Props<T> {
  rows: T[];
  label: string;
  page?: number;
  onPageChange?: (page: number) => void;
  children: (row: T) => ReactNode;
}

const PAGE_SIZE = 20;

export function PagedList<T>({ rows, label, children, page: controlledPage, onPageChange }: Props<T>) {
  const [requested, setRequested] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  const last = Math.max(0, Math.ceil(rows.length / PAGE_SIZE) - 1);
  const page = Math.min(controlledPage ?? requested, last);
  // Once tasks leave the last page, remember the page that is actually
  // visible, even if the result set grows again later.
  useEffect(() => {
    if (controlledPage != null && controlledPage > last) onPageChange?.(last);
  }, [controlledPage, last, onPageChange]);
  const start = page * PAGE_SIZE;
  const changePage = (index: number) => {
    if (onPageChange) onPageChange(index);
    else setRequested(index);
    window.requestAnimationFrame(() => {
      list.current?.focus({ preventScroll: true });
      list.current?.scrollIntoView?.({ block: 'start' });
    });
  };
  return (
    <>
      <ul aria-label={label} tabIndex={-1} ref={list} className="divide-y divide-line rounded-lg border border-line bg-card">
        {rows.slice(start, start + PAGE_SIZE).map(children)}
      </ul>
      {last > 0 && (
        <nav aria-label={label + ' pages'} className="flex flex-wrap items-center justify-between gap-2">
          <Button size="sm" disabled={page === 0} onClick={() => changePage(page - 1)}>Previous</Button>
          <span className="text-xs text-fg-muted tabular-nums" aria-live="polite">{start + 1}–{Math.min(start + PAGE_SIZE, rows.length)} of {rows.length}</span>
          <Button size="sm" disabled={page === last} onClick={() => changePage(page + 1)}>Next</Button>
        </nav>
      )}
    </>
  );
}
