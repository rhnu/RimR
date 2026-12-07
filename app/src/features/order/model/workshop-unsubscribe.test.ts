import { expect, it } from 'vitest';
import type { ModListEntryDto, ModMetadataDto } from '@/commands';
import { mod } from '@/domain/mod-list/test-fixtures';
import { modsByLoadId } from '@/domain/mods/catalog';
import { identityForMod } from '@/domain/mods/identity';
import type { OrderRowTarget } from '../types';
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
    modByPackageId,
    selectedTargets: [],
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

it('uses exact catalog and live entry and child sources for a mixed inactive selection', () => {
  const exactId = '18446744073709551615';
  const workshop = workshopMod(exactId, 'same.package');
  const local = mod('same.package', 'Same package locally');
  const duplicate = workshopMod(exactId, 'duplicate.source');
  const entryMod = workshopMod('42', 'moved.entry');
  const staleEntryMod = mod(entryMod.packageId, 'Old entry copy');
  const childMod = workshopMod('43', 'moved.child');
  const staleChildMod = mod(childMod.packageId, 'Old child copy');
  const official = mod('ludeon.rimworld', 'Core', { sourceKind: 'expansion' });
  const missingMod = mod('missing.mod', 'Missing');
  const other = workshopMod('44', 'outside.selection');
  const localTarget = { kind: 'catalog', mod: local } as const;
  const entryTarget = { kind: 'entry', entry: entryFor(staleEntryMod, false) } as const;
  const childTarget = { kind: 'mod', identity: identityForMod(staleChildMod) } as const;
  const selectedTargets: OrderRowTarget[] = [
    childTarget,
    localTarget,
    { kind: 'catalog', mod: workshop },
    entryTarget,
    { kind: 'catalog', mod: duplicate },
    { kind: 'catalog', mod: official },
    { kind: 'entry', entry: entryFor(missingMod, false) },
  ];
  const selection = {
    aliases: [{ identity: identityForMod(workshop), displayAlias: 'My display alias' }],
    modByPackageId: modsByLoadId([workshop, entryMod, childMod]),
    selectedTargets,
  };

  for (const target of [localTarget, entryTarget, childTarget]) {
    expect(workshopUnsubscribeScope(target, selection)).toEqual({
      targets: [
        { sourceKey: childMod.sourceKey, publishedFileId: '43', name: 'moved.child' },
        { sourceKey: workshop.sourceKey, publishedFileId: exactId, name: 'My display alias' },
        { sourceKey: entryMod.sourceKey, publishedFileId: '42', name: 'moved.entry' },
      ],
      skipped: 3,
    });
  }
  expect(
    workshopUnsubscribeScope(
      { kind: 'catalog', mod: other },
      { ...selection, selectedTargets: [] },
    ),
  ).toEqual({
    targets: [{ sourceKey: other.sourceKey, publishedFileId: '44', name: 'outside.selection' }],
    skipped: 0,
  });
});

it('uses live sources for selected active mod entries and leaves structural rows out', () => {
  const workshop = workshopMod('41', 'moved.mod');
  const staleLocal = mod('moved.mod', 'Old local copy');
  const local = mod('local.mod', 'Local mod');
  const movedEntry = entryFor(staleLocal);
  const localTarget = { kind: 'entry', entry: entryFor(local) } as const;
  const separatorTarget: OrderRowTarget = {
    kind: 'entry',
    entry: { kind: 'separator', title: 'Separator', id: 'separator' },
  };
  const selection = {
    aliases: [],
    modByPackageId: modsByLoadId([workshop, local]),
    selectedTargets: [
      { kind: 'entry', entry: movedEntry },
      separatorTarget,
      localTarget,
    ] satisfies OrderRowTarget[],
  };

  expect(workshopUnsubscribeScope(localTarget, selection)).toEqual({
    targets: [{ sourceKey: workshop.sourceKey, publishedFileId: '41', name: 'moved.mod' }],
    skipped: 1,
  });
  expect(workshopUnsubscribeScope(separatorTarget, selection)).toBeNull();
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
    modByPackageId: modsByLoadId([child, inactive]),
    selectedTargets: [],
  };

  expect(
    workshopUnsubscribeScope({ kind: 'mod', identity: identityForMod(child) }, selection)?.targets,
  ).toEqual([{ sourceKey: child.sourceKey, publishedFileId: '45', name: 'child.mod' }]);
  expect(
    workshopUnsubscribeScope({ kind: 'entry', entry: inactiveEntry }, selection)?.targets,
  ).toEqual([{ sourceKey: inactive.sourceKey, publishedFileId: '46', name: 'inactive.mod' }]);
  expect(workshopUnsubscribeScope({ kind: 'entry', entry: group }, selection)).toBeNull();
});
