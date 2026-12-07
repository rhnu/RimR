import type { DisplayAliasDto, ModMetadataDto } from '@/commands';
import { catalogItemKey } from '@/domain/mods/catalog';
import { confirmedSource, displayName, resolveInstalledMod } from '@/domain/mods/identity';
import type { OrderRowTarget } from '../types';
import type { ActiveRenderRow } from './selectors';

export type WorkshopUnsubscribeScope = {
  targets: WorkshopUnsubscribeTarget[];
  skipped: number;
};

type WorkshopUnsubscribeTarget = {
  sourceKey: string;
  publishedFileId: string;
  name: string;
};

type WorkshopSelection = {
  activeRows: readonly ActiveRenderRow[];
  sortedInactiveMods: readonly ModMetadataDto[];
  selectedEntryIds: ReadonlySet<string>;
  selectedInactiveCatalogKeys: ReadonlySet<string>;
  modByPackageId: ReadonlyMap<string, ModMetadataDto>;
  aliases: DisplayAliasDto[];
};

export function workshopUnsubscribeScope(
  target: OrderRowTarget,
  selection: WorkshopSelection,
): WorkshopUnsubscribeScope | null {
  const targets = new Map<string, WorkshopUnsubscribeTarget>();
  let skipped = 0;
  for (const mod of modsForTarget(target, selection)) {
    if (mod?.sourceKind !== 'workshop' || mod.workshopFileId == null) {
      skipped += 1;
      continue;
    }
    if (!targets.has(mod.workshopFileId)) {
      targets.set(mod.workshopFileId, {
        sourceKey: mod.sourceKey,
        publishedFileId: mod.workshopFileId,
        name: displayName(mod, selection.aliases),
      });
    }
  }
  return targets.size === 0 ? null : { targets: [...targets.values()], skipped };
}

function modsForTarget(
  target: OrderRowTarget,
  selection: WorkshopSelection,
): (ModMetadataDto | undefined)[] {
  const { modByPackageId, selectedEntryIds, selectedInactiveCatalogKeys } = selection;
  if (target.kind === 'catalog') {
    return selectedInactiveCatalogKeys.has(catalogItemKey(target.mod))
      ? selection.sortedInactiveMods.filter((mod) =>
          selectedInactiveCatalogKeys.has(catalogItemKey(mod)),
        )
      : [target.mod];
  }
  if (target.kind === 'mod')
    return [confirmedSource(resolveInstalledMod(target.identity, modByPackageId))];
  if (target.entry.kind !== 'mod') return [];

  const { entry } = target;
  if (entry.active === false || !selectedEntryIds.has(entry.id)) {
    return [confirmedSource(resolveInstalledMod(entry.identity, modByPackageId))];
  }
  return selection.activeRows.flatMap((row) =>
    row.kind === 'entry' && row.entry.kind === 'mod' && selectedEntryIds.has(row.entry.id)
      ? [confirmedSource(resolveInstalledMod(row.entry.identity, modByPackageId))]
      : [],
  );
}
