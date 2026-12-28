import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiJson } from '../apiClient';

export interface Favorite {
  kind: 'BOARD' | 'PROJECT' | 'SEARCH';
  id: number;
  label: string;
  query?: string;
}

type FavoriteChange =
  | { action: 'project'; id: number; favorite: boolean }
  | { action: 'saveSearch'; query: string }
  | { action: 'removeSearch'; id: number };

const path = '/api/v1/favorites';
export const favoritesKey = ['favorites'] as const;

export function useFavorites() {
  return useQuery({
    queryKey: favoritesKey,
    staleTime: 60_000,
    retry: false,
    queryFn: async ({ signal }) => {
      const response = await apiJson<Favorite[]>('GET', path, undefined, { signal, timeoutMs: 15_000 });
      if (!response.ok || !Array.isArray(response.data) || response.data.some((item) =>
        !Number.isSafeInteger(item?.id) || typeof item.label !== 'string' ||
        !['BOARD', 'PROJECT', 'SEARCH'].includes(item.kind))) {
        throw new Error('Could not load favorites.');
      }
      return response.data;
    },
  });
}

async function writeFavorite(change: FavoriteChange) {
  switch (change.action) {
    case 'project':
      return apiJson('PUT', path + '/projects/' + change.id, { favorite: change.favorite });
    case 'saveSearch':
      return apiJson<Favorite>('POST', path + '/searches', { query: change.query });
    case 'removeSearch':
      return apiJson('DELETE', path + '/searches/' + change.id);
  }
}

export function useFavoriteControls() {
  const client = useQueryClient();
  const list = useFavorites();
  const change = useMutation({
    mutationFn: async (request: FavoriteChange) => {
      const response = await writeFavorite(request);
      if (!response.ok) throw new Error('Could not update favorites. Please try again.');
    },
    onSettled: () => client.invalidateQueries({ queryKey: favoritesKey }),
  });
  return {
    items: list.data ?? [],
    disabled: !list.data || list.isError || change.isPending,
    save: change.mutate,
    error: list.error ?? change.error,
    retry: list.isError ? list.refetch : undefined,
  };
}
