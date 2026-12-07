import { isCancelledError, skipToken, useMutation, useQuery } from '@tanstack/react-query';
import { join } from '@tauri-apps/api/path';
import { useCallback, useRef, useState, type RefObject } from 'react';
import { rimrClient, type CopyWorkshopModToLocalResultDto } from '@/commands';
import { formatRimrError, type FormattedError } from '@/commands/errors';
import { assertWorkspace, inWorkspace } from '@/queries/client';
import { useWorkspaceStore } from '@/stores/workspace-store';
import type { WorkshopCopyTarget } from '../model/workshop-copy';

export type WorkshopCopyOutcome =
  | { kind: 'result'; result: CopyWorkshopModToLocalResultDto; scanError?: FormattedError }
  | { kind: 'error'; error: FormattedError };

export type WorkshopCopyDestination =
  | { kind: 'ready'; path: string }
  | { kind: 'unconfigured' | 'pending' | 'error' };

export function useWorkshopCopy(
  localModsDir: string | null | undefined,
  refreshCatalog: () => Promise<unknown>,
  fallbackFocus: RefObject<HTMLElement | null>,
) {
  const epoch = useWorkspaceStore((state) => state.epoch);
  const [target, setTarget] = useState<WorkshopCopyTarget | null>(null);
  const destination = useWorkshopCopyDestination(localModsDir, target?.workshopFileId);
  const readySource = destination.kind === 'ready' ? target?.sourceKey : undefined;
  const trigger = useRef<HTMLElement | null>(null);
  const fallbackTrigger = useRef<HTMLElement | null>(null);
  const submitting = useRef(false);
  const mutation = useMutation({
    meta: { blocksUpdate: true, errorHandled: true },
    mutationFn: async (sourceKey: string): Promise<WorkshopCopyOutcome> => {
      const result = await inWorkspace(epoch, () =>
        rimrClient.copyWorkshopModToLocal({ sourceKey }),
      );
      if (result.status === 'copied') {
        try {
          await refreshCatalog();
        } catch (error) {
          assertWorkspace(epoch);
          return { kind: 'result', result, scanError: formatRimrError(error) };
        }
        assertWorkspace(epoch);
      }
      return { kind: 'result', result };
    },
    onError: (error) => {
      if (isCancelledError(error)) setTarget(null);
    },
    onSettled: () => {
      submitting.current = false;
    },
  });
  const { reset } = mutation;

  const open = useCallback(
    (
      mod: WorkshopCopyTarget,
      origin: HTMLElement | null,
      fallbackOrigin: HTMLElement | null = null,
    ) => {
      if (submitting.current) return;
      trigger.current = origin;
      fallbackTrigger.current = fallbackOrigin;
      reset();
      setTarget(mod);
    },
    [reset],
  );

  return {
    open,
    dialogProps: {
      target,
      destination,
      outcome:
        mutation.data ??
        (mutation.isError && !isCancelledError(mutation.error)
          ? { kind: 'error' as const, error: formatRimrError(mutation.error) }
          : null),
      pending: mutation.isPending,
      onClose: () => {
        if (!submitting.current) setTarget(null);
      },
      onConfirm: () => {
        if (!readySource || submitting.current || mutation.status !== 'idle') return;
        submitting.current = true;
        mutation.mutate(readySource);
      },
      onRestoreFocus: () => {
        const origin = [trigger.current, fallbackTrigger.current, fallbackFocus.current].find(
          (element) => element?.isConnected,
        );
        origin?.focus({ preventScroll: true });
      },
    },
  };
}

function useWorkshopCopyDestination(
  localModsDir: string | null | undefined,
  workshopId: string | undefined,
): WorkshopCopyDestination {
  const directory = localModsDir?.trim() ? localModsDir : null;
  const query = useQuery({
    queryKey: ['workshopCopyDestination', directory, workshopId],
    queryFn: directory && workshopId ? () => join(directory, workshopId) : skipToken,
    staleTime: Infinity,
    meta: { errorHandled: true },
  });
  if (!directory) return { kind: 'unconfigured' };
  if (query.isError) return { kind: 'error' };
  return query.data ? { kind: 'ready', path: query.data } : { kind: 'pending' };
}
