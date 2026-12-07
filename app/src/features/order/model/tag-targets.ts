import type { ModIdentityDto, ModListEntryDto, ModMetadataDto } from '@/commands';
import { identityForMod, identityMatches, logicalIdentity } from '@/domain/mods/identity';
import type { ActiveRenderRow } from './selectors';
import { catalogItemKey } from '@/domain/mods/catalog';

export function selectedInactiveModIdentities(
  mods: ModMetadataDto[],
  selectedCatalogKeys: Set<string>,
): ModIdentityDto[] {
  return mods.filter((mod) => selectedCatalogKeys.has(catalogItemKey(mod))).map(identityForMod);
}

export function selectedActiveModIdentities(
  rows: ActiveRenderRow[],
  selectedEntryIds: Set<string>,
  mods: ReadonlyMap<string, ModMetadataDto>,
): ModIdentityDto[] {
  const identities: ModIdentityDto[] = [];
  for (const row of rows) {
    if (row.kind === 'entry' && row.entry.kind === 'mod' && selectedEntryIds.has(row.entry.id)) {
      identities.push(logicalIdentity(row.entry.identity, mods));
    }
  }
  return identities;
}

export function tagTargetsForEntry(
  entry: ModListEntryDto,
  selectedIdentities: ModIdentityDto[],
  mods: ReadonlyMap<string, ModMetadataDto>,
): ModIdentityDto[] {
  if (entry.kind !== 'mod') return [];
  return tagTargetsForIdentity(logicalIdentity(entry.identity, mods), selectedIdentities);
}

export function tagTargetsForIdentity(
  identity: ModIdentityDto,
  selectedIdentities: ModIdentityDto[],
): ModIdentityDto[] {
  return selectedIdentities.some((selected) => identityMatches(selected, identity))
    ? selectedIdentities
    : [identity];
}
