import { describe, expect, it } from 'vitest';
import { isOverdue } from './taskUtils';

describe('isOverdue', () => {
  const pastTask = { id: 1, title: 'Release notes', dueDate: '2000-01-01' };

  it.each(['DONE', 'CANCELLED'] as const)('ignores stale server flags on %s tasks', status => {
    expect(isOverdue({ ...pastTask, status, overdue: true })).toBe(false);
    expect(isOverdue({ ...pastTask, status })).toBe(false);
  });

  it('keeps deadline warnings for open work', () => {
    expect(isOverdue({ ...pastTask, status: 'IN_PROGRESS' })).toBe(true);
    expect(isOverdue({ id: 2, title: 'Open task', status: 'WAITING', overdue: true })).toBe(true);
  });
});
