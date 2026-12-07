import { useCallback, type MutableRefObject } from 'react';
import type { ModListDto, ModMetadataDto } from '@/commands';
import { createGroupId } from '@/domain/mod-list/ids';
import { type ModListAction } from '@/domain/mod-list/types';

/**
 * Creates a group from the mods currently selected in the available panel and
 * appends it to the end of the list.
 */
export function useCreateGroupFromInactive({
  draftRef,
  inactiveModsForNewGroup,
  applyDraft,
  resetSelections,
}: {
  draftRef: MutableRefObject<ModListDto | null>;
  inactiveModsForNewGroup: ModMetadataDto[];
  applyDraft: (action: ModListAction) => void;
  resetSelections: () => void;
}) {
  return useCallback(
    (nameValue: string): void => {
      const name = nameValue.trim();
      const draft = draftRef.current;
      if (!draft || inactiveModsForNewGroup.length === 0 || !name) return;
      applyDraft({
        type: 'createGroupFromMods',
        mods: inactiveModsForNewGroup,
        groupId: createGroupId(),
        name,
        index: draft.entries.length,
        active: true,
      });
      resetSelections();
    },
    [applyDraft, draftRef, resetSelections, inactiveModsForNewGroup],
  );
}
