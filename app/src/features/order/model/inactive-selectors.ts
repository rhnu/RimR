import type { ModMetadataDto, ModListEntryDto } from '@/commands';
import { unintroducedMods } from '@/domain/mod-list/reducer';
import {
  childSortableId,
  entrySortableId,
  inactiveCatalogSortableId,
} from '@/features/order/dnd-ids';
import { defaultAvailableSortDirection } from '@/domain/mods/available-mods';
import { catalogItemKey } from '@/domain/mods/catalog';
import { resolveInstalledMod } from '@/domain/mods/identity';
import type { InactiveRow, InactiveSortOptions } from './inactive-selectors-types';
import { sortGroupBlocks, sortOrdinaryRows } from './inactive-sorting';

export type { InactiveRenderRow } from './inactive-selectors-types';

type InactiveRenderOptions = Pick<InactiveSortOptions, 'aliases' | 'modByPackageId'> &
  Partial<Pick<InactiveSortOptions, 'sortKey' | 'sortDirection'>>;

export function buildInactiveRows(
  entries: ModListEntryDto[],
  catalogMods: ModMetadataDto[],
  options: InactiveRenderOptions,
): InactiveRow[] {
  const sortKey = options.sortKey ?? 'name';
  const sortOptions = {
    ...options,
    sortKey,
    sortDirection: options.sortDirection ?? defaultAvailableSortDirection(sortKey),
  } satisfies InactiveSortOptions;
  const groupBlocks: InactiveRow[][] = [];
  const ordinaryRows: InactiveRow[] = [];
  for (const entry of entries) {
    const rows = inactiveEntryRenderRows(entry, options.modByPackageId);
    if (rows[0]?.kind === 'entry' && rows[0].entry.kind === 'group') {
      groupBlocks.push(rows);
    } else {
      ordinaryRows.push(...rows);
    }
  }
  for (const mod of unintroducedMods(catalogMods, entries)) {
    const itemKey = catalogItemKey(mod);
    ordinaryRows.push({
      kind: 'catalog',
      id: inactiveCatalogSortableId(itemKey),
      mod,
      depth: 0,
      missing: false,
    });
  }
  return [
    ...sortGroupBlocks(groupBlocks, sortOptions).flat(),
    ...sortOrdinaryRows(ordinaryRows, sortOptions),
  ];
}

function inactiveEntryRenderRows(
  entry: ModListEntryDto,
  modByPackageId: Map<string, ModMetadataDto>,
): InactiveRow[] {
  if (entry.kind === 'separator') return [];
  if (entry.kind === 'mod') {
    return inactiveModEntryRenderRows(entry, modByPackageId);
  }
  return inactiveGroupRenderRows(entry, modByPackageId);
}

function inactiveModEntryRenderRows(
  entry: Extract<ModListEntryDto, { kind: 'mod' }>,
  modByPackageId: Map<string, ModMetadataDto>,
): InactiveRow[] {
  if (entry.active !== false) return [];
  return [
    {
      kind: 'entry',
      id: entrySortableId(entry.id, 'inactive'),
      entry,
      entryId: entry.id,
      depth: 0,
      missing: !resolveInstalledMod(entry.identity, modByPackageId),
    },
  ];
}

function inactiveGroupRenderRows(
  entry: Extract<ModListEntryDto, { kind: 'group' }>,
  modByPackageId: Map<string, ModMetadataDto>,
): InactiveRow[] {
  const children = entry.entries.filter((child) => child.active === false);
  if (children.length === 0) return [];
  return [
    {
      kind: 'entry',
      id: entrySortableId(entry.id, 'inactive'),
      entry,
      entryId: entry.id,
      depth: 0,
      missing: children.every((child) => !resolveInstalledMod(child.identity, modByPackageId)),
    },
    ...children.map((child) => ({
      kind: 'child' as const,
      id: childSortableId(entry.id, child.id, 'inactive'),
      groupId: entry.id,
      child,
      parent: entry,
      depth: 1 as const,
      missing: !resolveInstalledMod(child.identity, modByPackageId),
    })),
  ];
}
