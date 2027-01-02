import { describe, expect, it } from 'vitest';
import { baseModList, catalogMods, mod } from './test-fixtures';
import { flattenModListEntries } from './normalize';
import { modListReducer, unintroducedMods } from './reducer';
import { buildApplyProjection } from './diff';
import { missingActivePackages } from './missing-entries';
import { modsByLoadId } from '@/domain/mods/catalog';

const generatedId = 'f23e1419-0a57-4c52-8d41-d0e089091c9b';
const generate = () => generatedId;

describe('mod-list editing', () => {
  it('adds a valid mod at the requested position and rejects duplicate packages', () => {
    const next = modListReducer(
      baseModList(),
      { type: 'addMods', mods: [catalogMods[2], catalogMods[0]], index: 1 },
      generate,
    );
    expect(flattenModListEntries(next.entries)).toEqual(['a.core', 'c.extra', 'b.dep']);
    expect(next.entries[1]).toMatchObject({ id: generatedId, identity: { packageId: 'c.extra' } });
  });
  it('does not allow malformed catalog entries into a list', () => {
    const broken = mod('missing.packageid', 'Broken', { valid: false });
    const next = modListReducer(baseModList(), { type: 'addMod', mod: broken, index: 0 }, generate);
    expect(next).toEqual(baseModList());
  });
  it('groups and ungroups entries without changing their identities', () => {
    const next = modListReducer(
      baseModList(),
      { type: 'addMod', mod: catalogMods[2], index: 1 },
      generate,
    );
    const grouped = modListReducer(next, {
      type: 'createGroup',
      entryIds: ['entry-a', generatedId],
      groupId: 'group',
      name: 'Pair',
    });
    expect(grouped.entries[0]).toMatchObject({
      kind: 'group',
      entries: [{ id: 'entry-a' }, { id: generatedId }],
    });
    const ungrouped = modListReducer(grouped, { type: 'ungroup', groupId: 'group' });
    expect(ungrouped.entries.slice(0, 2).map((entry) => entry.id)).toEqual([
      'entry-a',
      generatedId,
    ]);
    expect(flattenModListEntries(ungrouped.entries)).toEqual(['a.core', 'c.extra', 'b.dep']);
  });
  it('preserves empty groups when removing their last child', () => {
    const next = modListReducer(baseModList(), {
      type: 'removeGroupChild',
      groupId: 'group-required',
      childId: 'child-b',
    });
    expect(next.entries[2]).toMatchObject({ kind: 'group', entries: [] });
    expect(flattenModListEntries(next.entries)).toEqual(['a.core']);
  });
  it('reactivates a group child and moves a previously inactive group', () => {
    const disabled = modListReducer(baseModList(), {
      type: 'setEntryActive',
      entryId: 'group-required',
      active: false,
    });
    const next = modListReducer(disabled, {
      type: 'setGroupChildrenActiveAndMoveGroup',
      groupId: 'group-required',
      childIds: ['child-b'],
      active: true,
      index: 0,
    });
    expect(next.entries[0].id).toBe('group-required');
    expect(flattenModListEntries(next.entries)).toEqual(['b.dep', 'a.core']);
  });
  it('does not list structured inactive mods as new catalog additions', () => {
    const inactive = modListReducer(baseModList(), {
      type: 'setEntriesActive',
      entryIds: ['entry-a', 'group-required'],
      active: false,
    });
    expect(unintroducedMods(catalogMods, inactive.entries).map((item) => item.packageId)).toEqual([
      'c.extra',
    ]);
  });
  it('retains missing entries across scans and restores their order when the mods return', () => {
    const list = baseModList();
    const projection = buildApplyProjection(list, modsByLoadId([catalogMods[0]]));
    expect(missingActivePackages(projection)).toEqual(['b.dep']);
    expect(projection.activeMods).toEqual(['a.core']);
    const restored = buildApplyProjection(list, modsByLoadId(catalogMods));
    expect(restored.activeMods).toEqual(['a.core', 'b.dep']);
    expect(missingActivePackages(restored)).toEqual([]);
  });
  it('removes only the confirmed enabled entries, retaining inactive copies and groups', () => {
    const list = baseModList([
      { kind: 'mod', id: 'top', active: true, identity: { packageId: 'one' } },
      { kind: 'mod', id: 'kept', active: false, identity: { packageId: 'two' } },
      {
        kind: 'group',
        id: 'group',
        name: 'Retained',
        collapsed: true,
        entries: [
          { id: 'child', active: true, identity: { packageId: 'two' } },
          { id: 'kept-child', active: false, identity: { packageId: 'one' } },
        ],
      },
    ]);
    const next = modListReducer(list, {
      type: 'removeMissingActiveMods',
      packageIds: ['one', 'two'],
    });
    expect(next.entries).toMatchObject([
      { id: 'kept', active: false },
      { id: 'group', collapsed: true, entries: [{ id: 'kept-child', active: false }] },
    ]);
  });
});
