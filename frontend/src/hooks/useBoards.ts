import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiJson } from '../apiClient';
import { favoritesKey } from './useFavorites';
import type { BoardInput, BoardView } from '../components/board/boardViews';

const key = ['boards'] as const;
const path = '/api/v1/boards';

type BoardChange =
  | { action: 'create'; input: BoardInput }
  | { action: 'update'; id: number; input: BoardInput }
  | { action: 'favorite'; id: number; favorite: boolean }
  | { action: 'delete'; id: number };

async function changeBoard(change: BoardChange) {
  const result = await (() => {
    switch (change.action) {
      case 'create': return apiJson<BoardView>('POST', path, change.input);
      case 'update': return apiJson<BoardView>('PUT', path + '/' + change.id, change.input);
      case 'favorite': return apiJson<BoardView>('PATCH', path + '/' + change.id + '/favorite', { favorite: change.favorite });
      case 'delete': return apiJson<BoardView>('DELETE', path + '/' + change.id);
    }
  })();
  if (!result.ok || (change.action !== 'delete' && !result.data?.id)) {
    if (result.status === 404) throw new Error('This board or one of its projects is no longer available. Refresh and try again.');
    if (result.status === 400) throw new Error('Check the board name, project selection and column names.');
    throw new Error('Could not save the board. Please try again.');
  }
  return result.data;
}

export function useBoards() {
  const client = useQueryClient();
  const list = useQuery({
    queryKey: key,
    queryFn: async ({ signal }) => {
      const response = await apiJson<BoardView[]>('GET', path, undefined, { signal });
      if (!response.ok || !Array.isArray(response.data)) throw new Error('Saved boards could not be loaded.');
      return response.data;
    },
    retry: false,
  });
  const change = useMutation({
    mutationFn: changeBoard,
    onSuccess: async (saved, request) => {
      await client.cancelQueries({ queryKey: key });
      client.setQueryData<BoardView[]>(key, (current = []) => {
        if (request.action === 'delete') return current.filter((board) => board.id !== request.id);
        if (!saved) return current;
        return [...current.filter((board) => board.id !== saved.id), saved];
      });
      void client.invalidateQueries({ queryKey: favoritesKey });
    },
  });
  return { list, change };
}
