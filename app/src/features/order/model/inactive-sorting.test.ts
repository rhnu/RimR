import { describe, expect, it } from 'vitest';
import type { ModMetadataDto } from '@/commands';
import type { AvailableModSortKey, SortDirection } from '@/domain/mods/available-mods';
import { primaryModsByPackageId } from '@/domain/mods/catalog';
import { mod } from '@/domain/mod-list/test-fixtures';
import { buildInactiveRows } from './inactive-selectors';

const mods = [
  mod('z.core', 'Zeta', { authors: ['B Author'] }),
  mod('a.core', 'Alpha', { authors: ['C Author'] }),
  mod('m.core', '', { name: null, authors: ['A Author'] }),
];

describe('inactive catalog row sorting', () => {
  it('sorts by display name ascending and uses package id as a stable fallback', () => {
    expect(sortedCatalogMods(mods, 'name', 'asc').map((m) => m.packageId)).toEqual([
      'a.core',
      'm.core',
      'z.core',
    ]);
  });

  it('sorts by package id descending', () => {
    expect(sortedCatalogMods(mods, 'packageId', 'desc').map((m) => m.packageId)).toEqual([
      'z.core',
      'm.core',
      'a.core',
    ]);
  });

  it('sorts by first author then package id', () => {
    expect(sortedCatalogMods(mods, 'author', 'asc').map((m) => m.packageId)).toEqual([
      'm.core',
      'z.core',
      'a.core',
    ]);
  });

  it('sorts by modified time and keeps package id as a stable tie-breaker', () => {
    const sorted = sortedCatalogMods(
      [
        mod('z.same', 'Zed', { modifiedAtMs: 20 }),
        mod('a.same', 'Alpha', { modifiedAtMs: 20 }),
        mod('m.old', 'Middle', { modifiedAtMs: 10 }),
      ],
      'modifiedAt',
      'desc',
    );

    expect(sorted.map((m) => m.packageId)).toEqual(['a.same', 'z.same', 'm.old']);
  });

  it('uses each installation’s display name and source when package IDs match', () => {
    const local = mod('same.mod', 'Zeta');
    const workshop = mod('same.mod', 'Alpha', { sourceKind: 'workshop', sourceKey: 'workshop:1' });
    const other = mod('other.mod', 'Middle');
    const duplicates = [local, workshop, other];

    expect(sortedCatalogMods(duplicates, 'name', 'asc')).toEqual([workshop, other, local]);
    expect(sortedCatalogMods(duplicates, 'source', 'desc')).toEqual([workshop, other, local]);
  });
});

function sortedCatalogMods(
  mods: ModMetadataDto[],
  sortKey: AvailableModSortKey,
  sortDirection: SortDirection,
) {
  return buildInactiveRows([], mods, {
    aliases: [],
    modByPackageId: primaryModsByPackageId(mods),
    sortKey,
    sortDirection,
  }).flatMap((row) => (row.kind === 'catalog' ? [row.mod] : []));
}
