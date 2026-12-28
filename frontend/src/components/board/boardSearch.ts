// URL and JSON field order may differ. Persist only the durable board context,
// excluding temporary card previews, mobile tab positions and unrelated parameters.
const keys = ['board', 'sprint', 'group', 'focus', 'project', 'priority', 'status', 'tag', 'q'] as const;
export type BoardSearchFilters = Partial<Record<typeof keys[number], string>>;

export function boardSearchParams(source: BoardSearchFilters | URLSearchParams) {
  const params = new URLSearchParams();
  for (const key of keys) {
    const value = source instanceof URLSearchParams ? source.get(key) : source[key];
    if (typeof value !== 'string' || !value.trim() || (key === 'focus' && value === 'all')) continue;
    params.set(key, key === 'q' ? value.trim() : value);
  }
  return params;
}

export function isBoardSearch(value: unknown): value is BoardSearchFilters {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const entries = Object.entries(value);
  return entries.some(([key]) => key !== 'board') &&
    entries.every(([key, item]) => keys.some(k => k === key) && typeof item === 'string' && item.trim().length > 0);
}
