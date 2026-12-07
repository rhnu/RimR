import { useMutation, useQuery } from '@tanstack/react-query';
import { rimrClient } from '@/commands';
import type {
  OpenConfiguredDirectoryRequest,
  ModSourceRequest,
  OpenModSettingsFileRequest,
  OpenSteamWorkshopPageRequest,
  ReadSaveModIdsRequest,
} from '@/commands';
import { useWorkspaceStore } from '@/stores/workspace-store';
import { readQuery, unwrap } from './client';
import { queryKeys } from './keys';

export function useOpenConfiguredDirectory() {
  return useMutation({
    mutationFn: (request: OpenConfiguredDirectoryRequest) =>
      unwrap(rimrClient.openConfiguredDirectory(request)),
  });
}

export function useReadSaveModIds() {
  return useMutation({
    mutationFn: (request: ReadSaveModIdsRequest) => unwrap(rimrClient.readSaveModIds(request)),
  });
}

export function useOpenModFolder() {
  return useMutation({
    mutationFn: (request: ModSourceRequest) => unwrap(rimrClient.openModFolder(request)),
  });
}

export function useModSettingsFiles(sourceKey: string) {
  const epoch = useWorkspaceStore((state) => state.epoch);
  return useQuery({
    queryKey: queryKeys.modSettingsFiles(epoch, sourceKey),
    queryFn: ({ signal }) => readQuery(rimrClient.listModSettingsFiles({ sourceKey }), signal),
    gcTime: 0,
  });
}

export function useOpenModSettingsFile() {
  return useMutation({
    mutationFn: (request: OpenModSettingsFileRequest) =>
      unwrap(rimrClient.openModSettingsFile(request)),
  });
}

export function useOpenSteamWorkshopPage() {
  return useMutation({
    mutationFn: (request: OpenSteamWorkshopPageRequest) =>
      unwrap(rimrClient.openSteamWorkshopPage(request)),
  });
}

export function useLaunchGame() {
  return useMutation({ mutationFn: () => unwrap(rimrClient.launchGame()) });
}
