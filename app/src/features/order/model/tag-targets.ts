import type { ModIdentityDto, ModListEntryDto, ModMetadataDto } from '@/commands';
import { identityForMod, identityMatches, logicalIdentity } from '@/domain/mods/identity';
import type { ActiveRenderRow, InactiveRenderRow } from './selectors';

export function selectedInactiveModIdentities(
  rows: InactiveRenderRow[],
  mods: ReadonlyMap<string, ModMetadataDto>,
): ModIdentityDto[] {
  return rows.flatMap((row) => {
    if (row.kind === 'catalog') return [identityForMod(row.mod)];
    if (row.kind === 'child') return [logicalIdentity(row.child.identity, mods)];
    return row.entry.kind === 'mod' ? [logicalIdentity(row.entry.identity, mods)] : [];
  });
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

function tagTargetsForIdentity(
  identity: ModIdentityDto,
  selectedIdentities: ModIdentityDto[],
): ModIdentityDto[] {
  return selectedIdentities.some((selected) => identityMatches(selected, identity))
    ? selectedIdentities
    : [identity];
}
