import { flattenModListEntries } from './normalize';
import { describe, expect, it } from 'vitest';
import { baseModList, catalogMods, mod } from '@/domain/mod-list/test-fixtures';
import {
  classifyMissingEntries,
  modListReducer,
  unintroducedMods,
} from '@/domain/mod-list/reducer';
import { buildApplyProjection } from '@/domain/mod-list/diff';
import { modsByLoadId } from '@/domain/mods/catalog';
import { syncModListFromGame } from './sync-from-game';

const generate = () => 'f23e1419-0a57-4c52-8d41-d0e089091c9b';

it('keeps both copies through sync and projects their exact load IDs for Apply', () => {
  const packageId = 'example.mod';
  const workshopLoadId = 'example.mod_steam';
  const local = mod(packageId, 'Local copy');
  const workshop = mod(packageId, 'Workshop copy', {
    loadId: workshopLoadId,
    sourceKey: 'workshop:copy',
    sourceKind: 'workshop',
  });
  const original = baseModList([
    {
      kind: 'mod',
      id: 'existing',
      active: true,
      identity: { packageId, sourceKey: workshop.sourceKey },
    },
  ]);
  const sources = [workshop, local];
  const { modList } = syncModListFromGame(original, [workshopLoadId, packageId], sources, generate);

  expect(modList.entries).toMatchObject([
    { identity: { packageId: workshopLoadId, sourceKey: workshop.sourceKey } },
    { id: 'existing', identity: { packageId } },
  ]);
  expect(buildApplyProjection(modList, modsByLoadId(sources)).activeMods).toEqual([
    workshopLoadId,
    packageId,
  ]);
  expect(buildApplyProjection(modList, modsByLoadId([local]))).toEqual({
    activeMods: [workshopLoadId],
    events: [{ kind: 'sameCopySkipped', packageId, first: workshopLoadId }],
  });
});

it('keeps a stale suffix in the draft when the game can load the remaining copy', () => {
  const ordinary = mod('example.mod', 'Remaining copy');
  const staleId = 'example.mod_steam';
  const { modList } = syncModListFromGame(baseModList([]), [staleId], [ordinary], generate);
  expect(flattenModListEntries(modList.entries)).toEqual([staleId]);
  expect(classifyMissingEntries(modList, [ordinary]).active).toEqual([]);
  expect(unintroducedMods([ordinary], modList.entries)).toEqual([]);
  expect(buildApplyProjection(modList, modsByLoadId([ordinary]))).toEqual({
    activeMods: [staleId],
    events: [],
  });
});

describe('order model game sync', () => {
  it('syncs game order while preserving compatible groups and separators', () => {
    const current = modListReducer(baseModList(), {
      type: 'addMod',
      mod: catalogMods[2],
      index: 3,
    });

    const result = syncModListFromGame(
      current,
      ['c.extra', 'b.dep', 'a.core'],
      catalogMods,
      generate,
    );

    expect(flattenModListEntries(result.modList.entries)).toEqual(['c.extra', 'b.dep', 'a.core']);
    expect(result.diff.items.some((item) => item.kind === 'groupSplit')).toBe(false);
    expect(result.modList.entries).toMatchObject([
      { kind: 'mod', identity: { packageId: 'c.extra' } },
      {
        kind: 'group',
        id: 'group-required',
        entries: [{ identity: { packageId: 'b.dep' } }],
      },
      { kind: 'separator', id: 'sep-1' },
      { kind: 'mod', identity: { packageId: 'a.core' } },
    ]);
  });

  it('splits groups that are no longer contiguous in game order', () => {
    const grouped = modListReducer(baseModList(), {
      type: 'addModToGroup',
      groupId: 'group-required',
      mod: catalogMods[2],
      index: 1,
    });

    const result = syncModListFromGame(
      grouped,
      ['b.dep', 'a.core', 'c.extra'],
      catalogMods,
      generate,
    );

    expect(flattenModListEntries(result.modList.entries)).toEqual(['b.dep', 'a.core', 'c.extra']);
    expect(result.diff.items).toContainEqual({
      kind: 'groupSplit',
      groupName: 'Required',
      packageIds: ['b.dep', 'c.extra'],
    });
    expect(result.modList.entries).toMatchObject([
      { kind: 'mod', identity: { packageId: 'b.dep' } },
      { kind: 'separator', id: 'sep-1' },
      { kind: 'mod', identity: { packageId: 'a.core' } },
      { kind: 'mod', identity: { packageId: 'c.extra' } },
    ]);
  });

  it('reports added and removed packages without allowing separators into activeMods', () => {
    const result = syncModListFromGame(baseModList(), ['b.dep', 'c.extra'], catalogMods, generate);

    expect(result.diff.items).toContainEqual({ kind: 'added', packageId: 'c.extra', toIndex: 1 });
    expect(result.diff.items).toContainEqual({
      kind: 'removed',
      packageId: 'a.core',
      fromIndex: 0,
    });
    expect(flattenModListEntries(result.modList.entries)).toEqual(['b.dep', 'c.extra']);
    expect(result.modList.entries.some((entry) => entry.kind === 'separator')).toBe(true);
  });

  it('drops game-inactive group children when syncing compatible active children', () => {
    const current = modListReducer(baseModList(), {
      type: 'addModsToGroup',
      groupId: 'group-required',
      mods: [catalogMods[2]],
      index: 1,
    });
    const withInactive = modListReducer(current, {
      type: 'setGroupChildrenActive',
      groupId: 'group-required',
      childIds: current.entries.flatMap((entry) =>
        entry.kind === 'group'
          ? entry.entries
              .filter((child) => child.identity.packageId === 'c.extra')
              .map((child) => child.id)
          : [],
      ),
      active: false,
    });

    const result = syncModListFromGame(withInactive, ['b.dep', 'a.core'], catalogMods, generate);

    expect(flattenModListEntries(result.modList.entries)).toEqual(['b.dep', 'a.core']);
    expect(result.modList.entries[0]).toMatchObject({
      kind: 'group',
      id: 'group-required',
      entries: [{ id: 'child-b', active: true, identity: { packageId: 'b.dep' } }],
    });
  });
});
