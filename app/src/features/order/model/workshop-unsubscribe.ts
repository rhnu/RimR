import type { DisplayAliasDto, ModMetadataDto } from '@/commands';
import { confirmedSource, displayName, resolveInstalledMod } from '@/domain/mods/identity';
import type { OrderRowTarget } from '../types';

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
  selectedTargets: readonly OrderRowTarget[];
  modByPackageId: ReadonlyMap<string, ModMetadataDto>;
  aliases: DisplayAliasDto[];
};

export function workshopUnsubscribeScope(
  target: OrderRowTarget,
  { selectedTargets, modByPackageId, aliases }: WorkshopSelection,
): WorkshopUnsubscribeScope | null {
  if (target.kind === 'entry' && target.entry.kind !== 'mod') return null;
  const rows = selectedTargets.length > 0 ? selectedTargets : [target];
  const targets = new Map<string, WorkshopUnsubscribeTarget>();
  let skipped = 0;
  for (const row of rows) {
    let mod: ModMetadataDto | undefined;
    if (row.kind === 'catalog') {
      mod = row.mod;
    } else {
      const identity =
        row.kind === 'mod' ? row.identity : row.entry.kind === 'mod' ? row.entry.identity : null;
      if (!identity) continue;
      mod = confirmedSource(resolveInstalledMod(identity, modByPackageId));
    }
    if (mod?.sourceKind !== 'workshop' || mod.workshopFileId == null) {
      skipped += 1;
      continue;
    }
    if (!targets.has(mod.workshopFileId)) {
      targets.set(mod.workshopFileId, {
        sourceKey: mod.sourceKey,
        publishedFileId: mod.workshopFileId,
        name: displayName(mod, aliases),
      });
    }
  }
  return targets.size === 0 ? null : { targets: [...targets.values()], skipped };
}
