import { useEffect, useRef } from 'react';
import type { ApplyProjection } from '@/domain/mod-list/diff';
import { missingActivePackages } from '@/domain/mod-list/missing-entries';
import type { OrderDialog } from '@/features/order/types';

type AutoMissingModsPromptParams = {
  listId: string;
  projection: ApplyProjection;
  catalogRevision: number | null;
  hasOpenDialog: boolean;
  setDialog: (dialog: OrderDialog) => void;
};

export function useAutoMissingModsPrompt({
  listId,
  projection,
  catalogRevision,
  hasOpenDialog,
  setDialog,
}: AutoMissingModsPromptParams): void {
  const lastPromptedRef = useRef<string | null>(null);

  useEffect(() => {
    if (catalogRevision === null || hasOpenDialog) return;
    const packageIds = missingActivePackages(projection);
    if (packageIds.length === 0) {
      lastPromptedRef.current = null;
      return;
    }

    const key = JSON.stringify([listId, [...packageIds].sort()]);
    if (lastPromptedRef.current === key) return;
    lastPromptedRef.current = key;
    setDialog({ kind: 'activeMissingMods', packageIds, catalogRevision });
  }, [listId, projection, catalogRevision, hasOpenDialog, setDialog]);
}
