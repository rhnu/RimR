import type { ModIdentityDto, ModListEntryDto, ModMetadataDto } from '@/commands';
import { identityForMod, normalizePackageId, resolveLoadId } from '@/domain/mods/identity';
import type { LoadableMod } from '@/domain/mods/catalog';
import { createEntryId } from './ids';
import type { EntryIdGenerator, GroupChild, ModEntry } from './types';

export function modEntry(mod: LoadableMod, generate: EntryIdGenerator = createEntryId): ModEntry {
  return { kind: 'mod', id: generate(), active: true, identity: loadingIdentity(mod) };
}

export function modEntryFromPackage(
  packageId: string,
  identityByPackage: Map<string, ModIdentityDto>,
  catalogByPackage: Map<string, ModMetadataDto>,
  generate: EntryIdGenerator = createEntryId,
): ModEntry {
  const key = normalizePackageId(packageId);
  const mod = resolveLoadId(key, catalogByPackage);
  return {
    kind: 'mod',
    id: generate(),
    active: true,
    identity: mod
      ? { ...identityForMod(mod), packageId: key }
      : (identityByPackage.get(key) ?? { packageId: key }),
  };
}

export function separatorEntry(
  id: string,
  title: string,
  note: string | null = null,
  color: string | null = null,
): ModListEntryDto {
  return { kind: 'separator', id, title, note, color };
}

export function groupChild(
  mod: LoadableMod,
  generate: EntryIdGenerator = createEntryId,
): GroupChild {
  return { id: generate(), active: true, identity: loadingIdentity(mod) };
}

function loadingIdentity(mod: LoadableMod): ModIdentityDto {
  return { ...identityForMod(mod), packageId: normalizePackageId(mod.loadId) };
}

export function groupChildFromEntry(entry: ModEntry): GroupChild {
  return { id: entry.id, active: entry.active, identity: entry.identity };
}

export function modEntryFromChild(child: GroupChild): ModEntry {
  return { kind: 'mod', id: child.id, active: child.active, identity: child.identity };
}
