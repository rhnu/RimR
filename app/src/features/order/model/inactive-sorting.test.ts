import { describe, expect, it } from 'vitest';
import type { ModListGroupChildDto, ModMetadataDto } from '@/commands';
import type { AvailableModSortKey, SortDirection } from '@/domain/mods/available-mods';
import { modsByLoadId } from '@/domain/mods/catalog';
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

  it('keeps unknown directory times last and breaks ties by package ID in both directions', () => {
    const catalog = [
      mod('z.same', 'Zed', { directoryModifiedAtMs: 20 }),
      mod('a.same', 'Alpha', { directoryModifiedAtMs: 20 }),
      mod('m.old', 'Middle', { directoryModifiedAtMs: 0 }),
      mod('a.unknown', 'Unknown'),
    ];
    const sorted = (direction: SortDirection) =>
      sortedCatalogMods(catalog, 'directoryModifiedAt', direction).map((m) => m.packageId);

    expect(sorted('desc')).toEqual(['a.same', 'z.same', 'm.old', 'a.unknown']);
    expect(sorted('asc')).toEqual(['m.old', 'a.same', 'z.same', 'a.unknown']);
  });

  it('sorts installed Workshop copies newest first without using local or directory times', () => {
    const local = mod('same.mod', 'Local', { directoryModifiedAtMs: 100 });
    const recent = mod('same.mod', 'Workshop', {
      sourceKind: 'workshop',
      sourceKey: 'workshop:1',
      workshopUpdatedAtMs: 30,
    });
    const older = mod('other.mod', 'Older', {
      sourceKind: 'workshop',
      sourceKey: 'workshop:2',
      workshopUpdatedAtMs: 20,
      directoryModifiedAtMs: 40,
    });
    const unknown = mod('unknown.mod', 'Unknown', {
      sourceKind: 'workshop',
      sourceKey: 'workshop:3',
      directoryModifiedAtMs: 50,
    });
    const catalog = [local, older, unknown, recent];

    expect(sortedCatalogMods(catalog, 'workshopUpdatedAt')).toEqual([
      recent,
      older,
      local,
      unknown,
    ]);
    expect(sortedCatalogMods(catalog, 'workshopUpdatedAt', 'asc')).toEqual([
      older,
      recent,
      local,
      unknown,
    ]);
  });

  it('uses the latest known inactive Workshop child for each group even in ascending order', () => {
    const catalog = [10, 20, 30, 40].map((time) =>
      mod(`mod.${time}`, `Mod ${time}`, {
        sourceKey: `workshop:${time}`,
        sourceKind: 'workshop',
        workshopUpdatedAtMs: time,
      }),
    );
    const child = (time: number, active = false) => ({
      id: `child-${time}`,
      active,
      identity: { packageId: `mod.${time}` },
    });
    const group = (name: string, ...entries: ModListGroupChildDto[]) => ({
      kind: 'group' as const,
      id: name,
      name,
      collapsed: false,
      entries,
    });
    const entries = [
      group('unknown', child(0)),
      group('recent', child(10), child(30), child(50)),
      group('older', child(20), child(40, true)),
    ];
    const sortedGroups = (sortDirection: SortDirection) =>
      buildInactiveRows(entries, catalog, {
        aliases: [],
        modByPackageId: modsByLoadId(catalog),
        sortKey: 'workshopUpdatedAt',
        sortDirection,
      }).flatMap((row) => (row.kind === 'entry' ? [row.entryId] : []));

    expect(sortedGroups('asc')).toEqual(['older', 'recent', 'unknown']);
    expect(sortedGroups('desc')).toEqual(['recent', 'older', 'unknown']);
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
  sortDirection?: SortDirection,
) {
  return buildInactiveRows([], mods, {
    aliases: [],
    modByPackageId: modsByLoadId(mods),
    sortKey,
    sortDirection,
  }).flatMap((row) => (row.kind === 'catalog' ? [row.mod] : []));
}
