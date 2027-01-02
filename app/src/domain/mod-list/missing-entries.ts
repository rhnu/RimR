import type { ModListEntryDto, ModMetadataDto } from '@/commands';
import { normalizePackageId, resolveLoadId } from '@/domain/mods/identity';

export type MissingMod = {
  id: string;
  loadId: string;
  active: boolean;
  kept: boolean;
};

/** Inspect the full draft, including disabled mods and children of collapsed groups. */
export function missingModEntries(
  entries: ModListEntryDto[],
  installed: ReadonlyMap<string, ModMetadataDto>,
  keptLoadIds: readonly string[],
): MissingMod[] {
  const kept = new Set(keptLoadIds);
  const missing: MissingMod[] = [];
  for (const entry of entries) {
    if (entry.kind === 'separator') continue;
    for (const mod of entry.kind === 'group' ? entry.entries : [entry]) {
      if (resolveLoadId(mod.identity.packageId, installed)) continue;
      const loadId = normalizePackageId(mod.identity.packageId);
      missing.push({ id: mod.id, loadId, active: mod.active, kept: kept.has(loadId) });
    }
  }
  return missing;
}

/** Only the entries shown in the confirmed review can be removed. */
export function resolveMissingMods(missing: MissingMod[], remove: ReadonlySet<string>) {
  const removedEntryIds: string[] = [];
  const keptLoadIds: string[] = [];
  for (const mod of missing) {
    if (remove.has(mod.id)) removedEntryIds.push(mod.id);
    else keptLoadIds.push(mod.loadId);
  }
  return { removedEntryIds, keptLoadIds };
}
