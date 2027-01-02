import { skipToken, useQuery } from '@tanstack/react-query';
import { rimrClient } from '@/commands';
import { useWorkspaceStore } from '@/stores/workspace-store';
import { readQuery } from './client';
import { queryKeys } from './keys';

export function useModChanges(scanId: number | null) {
  const epoch = useWorkspaceStore((state) => state.epoch);
  return useQuery({
    queryKey: queryKeys.modChanges(epoch, scanId),
    queryFn:
      scanId === null
        ? skipToken
        : ({ signal }) => readQuery(rimrClient.loadModChanges({ scanId }), signal),
    staleTime: Infinity,
    meta: { errorHandled: true },
  });
}
