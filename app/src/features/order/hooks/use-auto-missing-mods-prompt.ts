import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { LibraryDto, ModListDto, ModMetadataDto } from '@/commands';
import { resolveMissingMods, type MissingMod } from '@/domain/mod-list/missing-entries';
import type { ModListAction } from '@/domain/mod-list/types';
import { useMissingModsStore } from '@/stores/missing-mods-store';
import { useOrderDialogStore } from '@/stores/order-dialog-store';
import { useOrderDraftStore } from '@/stores/order-draft-store';
import { forgetRestoredMods, missingPromptKey, reviewMissingMods } from '../model/missing-mods';

type AutoMissingModsPromptParams = {
  library: LibraryDto;
  draft: ModListDto;
  installed: ReadonlyMap<string, ModMetadataDto>;
  catalogRevision: number | null;
  hasOpenDialog: boolean;
  applyDraft: (action: ModListAction) => void;
  resetSelections: () => void;
};

export function useAutoMissingModsPrompt({
  library: { dataDir, modListsIndex },
  draft,
  installed,
  catalogRevision,
  hasOpenDialog,
  applyDraft,
  resetSelections,
}: AutoMissingModsPromptParams) {
  const { t } = useTranslation();
  const kept = useMissingModsStore((state) =>
    state.preferences.find((pref) => pref.dataDir === dataDir && pref.listId === draft.id),
  );
  const review = useMemo(
    () => reviewMissingMods(draft.entries, installed, kept, catalogRevision),
    [draft.entries, installed, kept, catalogRevision],
  );

  useEffect(() => {
    if (catalogRevision === null) return;
    const { preferences } = useMissingModsStore.getState();
    const next = forgetRestoredMods(preferences, dataDir, modListsIndex.modLists, installed);
    if (next !== preferences) useMissingModsStore.setState({ preferences: next });
  }, [catalogRevision, dataDir, modListsIndex, installed]);

  const promptKey = useMemo(() => missingPromptKey(draft.id, review), [draft.id, review]);
  const prompted = useRef<string | null>(null);
  const openReview = useCallback(() => {
    const { dialog, open } = useOrderDialogStore.getState();
    if (!review || dialog || useOrderDraftStore.getState().draft !== draft) return;
    prompted.current = promptKey;
    open(review);
  }, [draft, review, promptKey]);

  useEffect(() => {
    if (promptKey && !hasOpenDialog && prompted.current !== promptKey) openReview();
  }, [promptKey, hasOpenDialog, openReview]);

  function onResolveMissingMods(entries: MissingMod[], remove: ReadonlySet<string>) {
    prompted.current = null;
    const { removedEntryIds, keptLoadIds } = resolveMissingMods(entries, remove);
    useMissingModsStore.getState().remember({ dataDir, listId: draft.id, loadIds: keptLoadIds });
    if (removedEntryIds.length === 0) return;
    applyDraft({ type: 'removeEntries', entryIds: removedEntryIds });
    resetSelections();
    toast.success(t('toast.missingModsRemoved', { count: removedEntryIds.length }));
  }

  return {
    onReviewMissingMods: review ? openReview : undefined,
    onResolveMissingMods,
  };
}
