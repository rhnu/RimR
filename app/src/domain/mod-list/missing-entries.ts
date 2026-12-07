import type { ModListDto, ModListEntryDto, ModMetadataDto } from '@/commands';
import { normalizeModList } from '@/domain/mod-list/normalize';
import { modsByLoadId } from '@/domain/mods/catalog';
import { resolveLoadId } from '@/domain/mods/identity';

export type MissingEntryClassification = {
  active: string[];
  inactive: string[];
};

export function classifyMissingEntries(
  modList: ModListDto,
  catalogMods: ModMetadataDto[],
): MissingEntryClassification {
  const installed = modsByLoadId(catalogMods);
  const active: string[] = [];
  const inactive: string[] = [];
  for (const entry of modList.entries) {
    if (entry.kind === 'mod') {
      collectMissingPackage(
        entry.identity.packageId,
        installed,
        entry.active === false ? inactive : active,
      );
      continue;
    }
    if (entry.kind === 'group') {
      for (const child of entry.entries) {
        collectMissingPackage(
          child.identity.packageId,
          installed,
          child.active === false ? inactive : active,
        );
      }
    }
  }

  return { active, inactive };
}

export function removeMissingEntries(modList: ModListDto, packageIds: string[]): ModListDto {
  if (packageIds.length === 0) return modList;
  const missing = new Set(packageIds);
  const entries: ModListEntryDto[] = [];
  for (const entry of modList.entries) {
    if (entry.kind === 'mod') {
      if (!missing.has(entry.identity.packageId)) {
        entries.push(entry);
      }
      continue;
    }
    if (entry.kind === 'group') {
      entries.push({
        ...entry,
        entries: entry.entries.filter((child) => !missing.has(child.identity.packageId)),
      });
      continue;
    }
    entries.push(entry);
  }
  return normalizeModList({ ...modList, entries });
}

function collectMissingPackage(
  packageId: string,
  installed: ReadonlyMap<string, ModMetadataDto>,
  active: string[],
): void {
  if (resolveLoadId(packageId, installed)) return;
  if (!active.includes(packageId)) {
    active.push(packageId);
  }
}
