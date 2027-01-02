import { useMutation, useQueryClient } from '@tanstack/react-query';
import { rimrClient } from '@/commands';
import type { CleanModsRequest, ModCleanupPreviewRequest } from '@/commands';
import { invalidateWorkspace } from './workspace';
import { useWorkspaceStore } from '@/stores/workspace-store';
import { useCatalogSnapshot } from './catalog';
import { inWorkspace, unwrap } from './client';

export function usePreviewModCleanup() {
  const epoch = useWorkspaceStore((state) => state.epoch);
  const { refetch } = useCatalogSnapshot();
  return useMutation({
    async mutationFn(request: ModCleanupPreviewRequest) {
      // Publish the same scan to the order page, cleanup and change report.
      await refetch({ cancelRefetch: false, throwOnError: true });
      return inWorkspace(epoch, () => rimrClient.previewModCleanup(request));
    },
  });
}

export function useCleanMods() {
  const queryClient = useQueryClient();
  return useMutation({
    meta: { blocksUpdate: true },
    mutationFn: (request: CleanModsRequest) => unwrap(rimrClient.cleanMods(request)),
    onSuccess: () => invalidateWorkspace(queryClient),
  });
}
