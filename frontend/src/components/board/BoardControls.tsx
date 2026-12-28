import { useState, type ReactNode } from 'react';
import type { useBoards } from '../../hooks/useBoards';
import type { ProjectRecord } from '../projects/projectTypes';
import { Button } from '../ui';
import { BoardSettingsDialog } from './BoardSettingsDialog';
import { BoardSwitcher } from './BoardSwitcher';
import type { BoardView } from './boardViews';

interface Props {
  boards: ReturnType<typeof useBoards>;
  selected?: BoardView;
  projects: ProjectRecord[];
  initialProjectId?: number;
  onSelect: (id: number | null, replace?: boolean) => void;
  projectsUnavailable: boolean;
  children?: ReactNode;
  onRetryProjects: () => void;
}

export function BoardControls({ boards, selected, projects, initialProjectId, onSelect, projectsUnavailable, onRetryProjects, children }: Props) {
  const [editor, setEditor] = useState<'new' | 'edit' | null>(null);
  const { list, change } = boards;
  const close = () => {
    change.reset();
    setEditor(null);
  };
  if (list.isLoading) return <p className="text-sm text-fg-muted">Loading saved boards…</p>;
  if (list.isError && !list.data) {
    return <div className="flex items-center gap-2 text-sm text-critical">
      Saved boards unavailable
      <Button size="sm" onClick={() => void list.refetch()}>Retry boards</Button>
    </div>;
  }
  const editing = editor === 'edit' ? selected : undefined;
  return (
    <>
      <BoardSwitcher
        boards={list.data ?? []}
        selected={selected ?? null}
        onSelect={(id) => { change.reset(); onSelect(id); }}
        onCreate={() => { change.reset(); setEditor('new'); }}
        onEdit={() => { change.reset(); setEditor('edit'); }}
        onFavorite={(board) => change.mutate({ action: 'favorite', id: board.id, favorite: !board.favorite })}
        busy={change.isPending || list.isFetching}
      >{children}</BoardSwitcher>
      {projectsUnavailable && <Button variant="ghost" size="sm" onClick={onRetryProjects}>Retry projects</Button>}
      {!editor && change.error && <p className="text-sm text-critical" role="alert">{change.error.message}</p>}
      {(editor === 'new' || editing) && (
        <BoardSettingsDialog
          board={editing ?? null}
          projects={projects}
          initialProjectId={initialProjectId}
          busy={change.isPending}
          error={change.error?.message}
          onClose={close}
          onSave={(input) => {
            change.mutate(editing ? { action: 'update', id: editing.id, input } : { action: 'create', input }, {
              onSuccess: (saved) => {
                close();
                if (saved) onSelect(saved.id, Boolean(editing));
              },
            });
          }}
          onDelete={() => {
            if (!editing) return;
            change.mutate({ action: 'delete', id: editing.id }, {
              onSuccess: () => { close(); onSelect(null, true); },
            });
          }}
        />
      )}
    </>
  );
}
