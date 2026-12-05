import type { ModIdentityDto, ModListEntryDto, ModMetadataDto } from '@/commands';
import {
  displayName,
  identityForMod,
  labelForIdentity,
  resolveInstalledMod,
} from '@/domain/mods/identity';
import type { InactiveSortOptions, InactiveRow } from './inactive-selectors-types';

type SortCandidate = { identity: ModIdentityDto; mod: ModMetadataDto | undefined };

export function sortGroupBlocks(
  blocks: InactiveRow[][],
  ctx: InactiveSortOptions,
): InactiveRow[][] {
  return [...blocks].sort((a, b) => compareGroupBlocks(a, b, ctx));
}

export function sortOrdinaryRows(rows: InactiveRow[], ctx: InactiveSortOptions): InactiveRow[] {
  return rows
    .map((row) => ({ row, candidate: rowSortCandidate(row, ctx) }))
    .sort((a, b) => compareCandidates(a.candidate, b.candidate, ctx))
    .map(({ row }) => row);
}

function compareGroupBlocks(a: InactiveRow[], b: InactiveRow[], ctx: InactiveSortOptions): number {
  const aEntry = groupBlockEntry(a);
  const bEntry = groupBlockEntry(b);
  if (!aEntry || !bEntry) return 0;
  const primary =
    ctx.sortKey === 'modifiedAt'
      ? compareNumber(groupBlockModifiedAt(a, ctx), groupBlockModifiedAt(b, ctx))
      : compareText(groupBlockSortText(a, aEntry, ctx), groupBlockSortText(b, bEntry, ctx));
  if (primary !== 0) return primary * sortMultiplier(ctx);
  return compareText(aEntry.name, bEntry.name);
}

function compareCandidates(a: SortCandidate, b: SortCandidate, ctx: InactiveSortOptions): number {
  const primary =
    ctx.sortKey === 'modifiedAt'
      ? compareNumber(a.mod?.modifiedAtMs ?? 0, b.mod?.modifiedAtMs ?? 0)
      : compareText(candidateSortText(a, ctx), candidateSortText(b, ctx));
  if (primary !== 0) return primary * sortMultiplier(ctx);
  return (
    compareText(a.identity.packageId, b.identity.packageId) ||
    compareText(a.identity.sourceKey ?? '', b.identity.sourceKey ?? '')
  );
}

function rowSortCandidate(row: InactiveRow, ctx: InactiveSortOptions): SortCandidate {
  if (row.kind === 'catalog') return { identity: identityForMod(row.mod), mod: row.mod };
  if (row.kind === 'child') return identitySortCandidate(row.child.identity, ctx);
  if (row.entry.kind === 'mod') return identitySortCandidate(row.entry.identity, ctx);
  return { identity: { packageId: row.entry.id }, mod: undefined };
}

function identitySortCandidate(identity: ModIdentityDto, ctx: InactiveSortOptions): SortCandidate {
  return { identity, mod: resolveInstalledMod(identity, ctx.modByPackageId) };
}

function groupBlockEntry(block: InactiveRow[]): Extract<ModListEntryDto, { kind: 'group' }> | null {
  const entry = block[0]?.kind === 'entry' ? block[0].entry : null;
  return entry?.kind === 'group' ? entry : null;
}

function groupBlockSortText(
  block: InactiveRow[],
  group: Extract<ModListEntryDto, { kind: 'group' }>,
  ctx: InactiveSortOptions,
): string {
  if (ctx.sortKey === 'name' || ctx.sortKey === 'packageId') return group.name;
  return firstGroupBlockChildSortText(block, ctx) || group.name;
}

function firstGroupBlockChildSortText(block: InactiveRow[], ctx: InactiveSortOptions): string {
  const sortedCandidates = groupBlockChildIdentities(block)
    .map((identity) => identitySortCandidate(identity, ctx))
    .sort((a, b) => compareCandidates(a, b, ctx));
  return sortedCandidates[0] ? candidateSortText(sortedCandidates[0], ctx) : '';
}

function candidateSortText({ identity, mod }: SortCandidate, ctx: InactiveSortOptions): string {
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
      return mod?.sourceKind ?? identity.sourceKind ?? '';
    case 'modifiedAt':
      return String(mod?.modifiedAtMs ?? 0);
  }
}

function groupBlockModifiedAt(block: InactiveRow[], ctx: InactiveSortOptions): number {
  return Math.max(
    0,
    ...groupBlockChildIdentities(block).map(
      (identity) => resolveInstalledMod(identity, ctx.modByPackageId)?.modifiedAtMs ?? 0,
    ),
  );
}

function groupBlockChildIdentities(block: InactiveRow[]): ModIdentityDto[] {
  return block.flatMap((row) => (row.kind === 'child' ? [row.child.identity] : []));
}

function sortMultiplier(ctx: InactiveSortOptions): number {
  return ctx.sortDirection === 'asc' ? 1 : -1;
}

function compareText(a: string, b: string): number {
  return a.localeCompare(b, undefined, {
    sensitivity: 'base',
    numeric: true,
  });
}

function compareNumber(a: number, b: number): number {
  return a === b ? 0 : a < b ? -1 : 1;
}
