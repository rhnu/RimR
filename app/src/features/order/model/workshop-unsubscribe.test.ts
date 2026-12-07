import { expect, it } from 'vitest';
import type { ModListEntryDto, ModMetadataDto } from '@/commands';
import { mod } from '@/domain/mod-list/test-fixtures';
import { catalogItemKey, modsByLoadId } from '@/domain/mods/catalog';
import { identityForMod } from '@/domain/mods/identity';
import { buildActiveRenderRows } from './selectors';
import { workshopUnsubscribeScope } from './workshop-unsubscribe';
import { workshopCopyTargetForRow } from './workshop-copy';

function workshopMod(id: string, packageId: string) {
  return mod(packageId, packageId, {
    sourceKind: 'workshop',
    sourceKey: `workshop/${id}/${packageId}`,
    workshopFileId: id,
  });
}

function entryFor(mod: ModMetadataDto, active = true): ModListEntryDto {
  return { kind: 'mod', id: mod.packageId, active, identity: identityForMod(mod) };
}

it('allows concrete Workshop actions only when the source is explicit or confirmed', () => {
  const candidate = { ...workshopMod('42', 'example.mod'), candidateLoadId: 'example.mod' };
  const entry = entryFor(candidate);
  const modByPackageId = modsByLoadId([candidate]);
  const selection = {
    aliases: [],
    activeRows: [],
    modByPackageId,
    selectedEntryIds: new Set<string>(),
    selectedInactiveCatalogKeys: new Set<string>(),
    sortedInactiveMods: [candidate],
  };
  const listRow = { kind: 'entry', entry } as const;
  const catalogRow = { kind: 'catalog', mod: candidate } as const;
  expect(workshopUnsubscribeScope(listRow, selection)).toBeNull();
  expect(workshopCopyTargetForRow(listRow, modByPackageId)).toBeNull();
  expect(workshopUnsubscribeScope(catalogRow, selection)?.targets[0].sourceKey).toBe(
    candidate.sourceKey,
  );
  expect(workshopCopyTargetForRow(catalogRow, modByPackageId)).toBe(candidate);
});

it('uses exact catalog sources, skipping local and official rows and deduplicating Workshop IDs', () => {
  const exactId = '18446744073709551615';
  const workshop = workshopMod(exactId, 'same.package');
  const local = mod('same.package', 'Same package locally');
  const duplicate = workshopMod(exactId, 'duplicate.source');
  const official = mod('ludeon.rimworld', 'Core', { sourceKind: 'expansion' });
  const other = workshopMod('410', 'outside.selection');
  const selected = [local, workshop, duplicate, official];
  const selection = {
    aliases: [{ identity: identityForMod(workshop), displayAlias: 'My display alias' }],
    activeRows: [],
    modByPackageId: modsByLoadId([local, workshop]),
    selectedEntryIds: new Set<string>(),
    selectedInactiveCatalogKeys: new Set(selected.map(catalogItemKey)),
    sortedInactiveMods: [...selected, other],
  };

  expect(workshopUnsubscribeScope({ kind: 'catalog', mod: local }, selection)).toEqual({
    targets: [
      { sourceKey: workshop.sourceKey, publishedFileId: exactId, name: 'My display alias' },
    ],
    skipped: 2,
  });
  expect(workshopUnsubscribeScope({ kind: 'catalog', mod: other }, selection)).toEqual({
    targets: [{ sourceKey: other.sourceKey, publishedFileId: '410', name: 'outside.selection' }],
    skipped: 0,
  });
});

it('uses live sources for the visible active selection and singles out an unselected entry', () => {
  const workshop = workshopMod('41', 'moved.mod');
  const staleLocal = mod('moved.mod', 'Old local copy');
  const local = mod('local.mod', 'Local mod');
  const hidden = workshopMod('42', 'hidden.mod');
  const unselected = workshopMod('43', 'single.mod');
  const movedEntry = entryFor(staleLocal);
  const localEntry = entryFor(local);
  const unselectedEntry = entryFor(unselected);
  const modByPackageId = modsByLoadId([workshop, local, hidden, unselected]);
  const activeRows = buildActiveRenderRows([movedEntry, localEntry, unselectedEntry], {
    modByPackageId,
    searchMode: 'filter',
    query: '',
    aliases: [],
    modTags: [],
    tagDefs: [],
  });
  const selection = {
    aliases: [],
    activeRows,
    modByPackageId,
    selectedEntryIds: new Set([movedEntry.id, localEntry.id, hidden.packageId]),
    selectedInactiveCatalogKeys: new Set<string>(),
    sortedInactiveMods: [],
  };

  expect(workshopUnsubscribeScope({ kind: 'entry', entry: localEntry }, selection)).toEqual({
    targets: [{ sourceKey: workshop.sourceKey, publishedFileId: '41', name: 'moved.mod' }],
    skipped: 1,
  });
  expect(
    workshopUnsubscribeScope({ kind: 'entry', entry: unselectedEntry }, selection)?.targets,
  ).toEqual([{ sourceKey: unselected.sourceKey, publishedFileId: '43', name: 'single.mod' }]);
});

it('handles a group child or inactive entry as a single row and excludes structural headers', () => {
  const child = workshopMod('45', 'child.mod');
  const inactive = workshopMod('46', 'inactive.mod');
  const inactiveEntry = entryFor(inactive, false);
  const group: ModListEntryDto = {
    kind: 'group',
    id: 'group',
    name: 'Group',
    collapsed: false,
    entries: [{ id: 'child', active: true, identity: identityForMod(child) }],
  };
  const selection = {
    aliases: [],
    activeRows: [],
    modByPackageId: modsByLoadId([child, inactive]),
    selectedEntryIds: new Set([inactiveEntry.id, group.id]),
    selectedInactiveCatalogKeys: new Set<string>(),
    sortedInactiveMods: [],
  };

  expect(
    workshopUnsubscribeScope({ kind: 'mod', identity: identityForMod(child) }, selection)?.targets,
  ).toEqual([{ sourceKey: child.sourceKey, publishedFileId: '45', name: 'child.mod' }]);
  expect(
    workshopUnsubscribeScope({ kind: 'entry', entry: inactiveEntry }, selection)?.targets,
  ).toEqual([{ sourceKey: inactive.sourceKey, publishedFileId: '46', name: 'inactive.mod' }]);
  expect(workshopUnsubscribeScope({ kind: 'entry', entry: group }, selection)).toBeNull();
});
