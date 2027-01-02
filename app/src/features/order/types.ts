import type { ModIdentityDto, ModListDto, ModListEntryDto, ModMetadataDto } from '@/commands';
import type { GameSyncResult, OrderDiff } from '@/domain/mod-list/types';
import type { MissingMod } from '@/domain/mod-list/missing-entries';

export type Selection =
  | { kind: 'mod'; identity: ModIdentityDto; sourceKey?: string }
  | { kind: 'group'; entryId: string }
  | { kind: 'separator'; entryId: string }
  | null;

export type OrderRowTarget =
  | { kind: 'entry'; entry: ModListEntryDto }
  | { kind: 'mod'; identity: ModIdentityDto }
  | { kind: 'catalog'; mod: ModMetadataDto };

export type MissingModsReview = {
  kind: 'missingMods';
  entries: MissingMod[];
  catalogRevision: number;
};

export type OrderDialog = OrderFormDialog | MissingModsReview | null;

export type OrderFormDialog =
  | {
      kind: 'editAlias';
      identity: ModIdentityDto;
      value: string;
      baseValue: string;
      initialValue: string;
      hadAlias: boolean;
    }
  | { kind: 'createActiveGroup'; value: string }
  | { kind: 'createInactiveGroup'; value: string }
  | { kind: 'renameGroup'; entryId: string; value: string }
  | { kind: 'addSeparator'; index: number; value: string }
  | { kind: 'renameSeparator'; entryId: string; value: string }
  | {
      kind: 'diffConfirm';
      action: 'syncFromGame';
      result: GameSyncResult;
      diff: OrderDiff;
    }
  | {
      kind: 'diffConfirm';
      action: 'syncFromSave';
      result: GameSyncResult;
      diff: OrderDiff;
    }
  | {
      kind: 'diffConfirm';
      action: 'apply';
      modList: ModListDto;
      catalogRevision: number;
      diff: OrderDiff;
    }
  | { kind: 'discardDraft' };

export function isOrderDialog(
  dialog: { kind: string } | null,
): dialog is Exclude<OrderDialog, null> {
  return (
    dialog != null &&
    !['newModList', 'renameModList', 'saveAsModList', 'deleteModList'].includes(dialog.kind)
  );
}
