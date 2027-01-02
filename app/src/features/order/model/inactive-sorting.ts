import type { ModIdentityDto, ModMetadataDto } from '@/commands';
import { defaultAvailableSortDirection, type SortDirection } from '@/domain/mods/available-mods';
import {
  displayName,
  identityForMod,
  labelForIdentity,
  resolveInstalledMod,
} from '@/domain/mods/identity';
import type { InactiveSortOptions, InactiveRow } from './inactive-selectors-types';

type SortValue = string | number | null;
const compareText = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true }).compare;

export function sortGroupBlocks(
  blocks: InactiveRow[][],
  ctx: InactiveSortOptions,
): InactiveRow[][] {
  if (blocks.length < 2) return blocks;
  return blocks
    .map((block) => {
      const header = block[0];
      const name =
        header?.kind === 'entry' && header.entry.kind === 'group' ? header.entry.name : '';
      return { block, name, value: groupSortValue(block, name, ctx) };
    })
    .sort(
      (a, b) => compareValues(a.value, b.value, ctx.sortDirection) || compareText(a.name, b.name),
    )
    .map(({ block }) => block);
}

export function sortOrdinaryRows(rows: InactiveRow[], ctx: InactiveSortOptions): InactiveRow[] {
  if (rows.length < 2) return rows;
  return rows
    .map((row) => {
      const identity = rowIdentity(row);
      const mod =
        row.kind === 'catalog' ? row.mod : resolveInstalledMod(identity, ctx.modByPackageId);
      return {
        row,
        value: sortValue(identity, mod, ctx),
        packageId: identity.packageId,
        sourceKey: mod?.sourceKey ?? '',
      };
    })
    .sort(
      (a, b) =>
        compareValues(a.value, b.value, ctx.sortDirection) ||
        compareText(a.packageId, b.packageId) ||
        compareText(a.sourceKey, b.sourceKey),
    )
    .map(({ row }) => row);
}

function rowIdentity(row: InactiveRow): ModIdentityDto {
  if (row.kind === 'catalog') return identityForMod(row.mod);
  if (row.kind === 'child') return row.child.identity;
  return row.entry.kind === 'mod' ? row.entry.identity : { packageId: row.entry.id };
}

function groupSortValue(block: InactiveRow[], name: string, ctx: InactiveSortOptions): SortValue {
  if (ctx.sortKey === 'name' || ctx.sortKey === 'packageId') return name;
  // Groups use the latest known timestamp even when displayed oldest first.
  const direction = defaultAvailableSortDirection(ctx.sortKey, ctx.sortDirection);
  let best: SortValue = null;
  for (const row of block) {
    if (row.kind !== 'child') continue;
    const { identity } = row.child;
    const mod = resolveInstalledMod(identity, ctx.modByPackageId);
    const value = sortValue(identity, mod, ctx);
    if (compareValues(value, best, direction) < 0) best = value;
  }
  return best === '' ? name : best;
}

function sortValue(
  identity: ModIdentityDto,
  mod: ModMetadataDto | undefined,
  ctx: InactiveSortOptions,
): SortValue {
  switch (ctx.sortKey) {
    case 'name':
      return mod
        ? displayName(mod, ctx.aliases)
        : labelForIdentity(identity, ctx.aliases, ctx.modByPackageId);
    case 'packageId':
      return identity.packageId;
    case 'author':
      return mod?.authors[0] ?? '';
    case 'source':
      return mod?.sourceKind ?? '';
    case 'directoryModifiedAt':
      return mod?.directoryModifiedAtMs ?? null;
    case 'workshopUpdatedAt':
      return mod?.workshopUpdatedAtMs ?? null;
  }
}

function compareValues(a: SortValue, b: SortValue, direction: SortDirection): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  const order = typeof a === 'string' && typeof b === 'string' ? compareText(a, b) : a < b ? -1 : 1;
  return direction === 'asc' ? order : -order;
}
