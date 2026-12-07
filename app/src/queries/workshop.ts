import { useMutation, useQueryClient } from '@tanstack/react-query';
import { rimrClient, type UnsubscribeWorkshopItemsRequest } from '@/commands';
import { useWorkspaceStore } from '@/stores/workspace-store';
import { inWorkspace } from './client';
import { queryKeys } from './keys';

export function useUnsubscribeWorkshopItems() {
  const queryClient = useQueryClient();
  const epoch = useWorkspaceStore((state) => state.epoch);
  return useMutation({
    meta: { blocksUpdate: true, errorHandled: true },
    mutationFn: (request: UnsubscribeWorkshopItemsRequest) =>
      inWorkspace(epoch, () => rimrClient.unsubscribeWorkshopItems(request)),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.catalogSnapshot(epoch) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.steamWorkshopLog(epoch) }),
      ]);
    },
  });
}
