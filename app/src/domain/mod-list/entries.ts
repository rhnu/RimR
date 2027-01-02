import type { ModListEntryDto } from '@/commands';
import { normalizePackageId } from '@/domain/mods/identity';
import type { LoadableMod } from '@/domain/mods/catalog';
import { createEntryId } from './ids';
import type { EntryIdGenerator, GroupChild, ModEntry } from './types';

export function modEntry(mod: LoadableMod, generate: EntryIdGenerator = createEntryId): ModEntry {
  return modEntryFromLoadId(mod.loadId, generate);
}

export function modEntryFromLoadId(
  loadId: string,
  generate: EntryIdGenerator = createEntryId,
): ModEntry {
  return {
    kind: 'mod',
    id: generate(),
    active: true,
    identity: { packageId: normalizePackageId(loadId) },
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
  return groupChildFromEntry(modEntry(mod, generate));
}

export function groupChildFromEntry(entry: ModEntry): GroupChild {
  return { id: entry.id, active: entry.active, identity: entry.identity };
}

export function modEntryFromChild(child: GroupChild): ModEntry {
  return { kind: 'mod', id: child.id, active: child.active, identity: child.identity };
}
