import { describe, expect, it } from 'vitest';
import { modListReducer } from '@/domain/mod-list/reducer';
import { baseModList, catalogMods, mod } from '@/domain/mod-list/test-fixtures';
import { inactiveSortableIdForMod } from '@/features/order/dnd-ids';
import { dragOverlayForSource } from './drag-overlay';
import { resolveDragSource } from './drag-source';
import {
  input,
  pointerHit,
  resolveDragAction,
  resolvePlacement,
  withEntryDisabled,
} from './drag-test-fixtures';

describe('dragging selected inactive rows together', () => {
  const catalogId = inactiveSortableIdForMod(catalogMods[2]);
  const standaloneId = 'inactive:entry:entry-a';
  const groupRowId = 'inactive:entry:group-required';
  const childId = 'inactive:child:group-required:child-b';

  it('moves the visible selection together and keeps selected children in their group', () => {
    const modList = modListReducer(withEntryDisabled(), {
      type: 'setGroupChildrenActive',
      groupId: 'group-required',
      childIds: ['child-b'],
      active: false,
    });
    const drag = input({
      modList,
      activeId: standaloneId,
      selectedInactiveRowIds: new Set([childId, groupRowId, standaloneId, catalogId]),
    });
    const source = resolveDragSource(drag.activeId, drag.modList, drag);
    const hit = pointerHit('active:entry:sep-1', 'after');
    const placement = resolvePlacement(drag, hit);
    if (!placement?.action) throw new Error('Expected an anchored drop');
    const updated = modListReducer(modList, placement.action, () => 'added-extra');

    expect(
      dragOverlayForSource(source, {
        aliases: [],
        modByPackageId: new Map(catalogMods.map((item) => [item.packageId, item])),
        tagDefs: [],
        modTags: [],
      }),
    ).toMatchObject({ label: 'Dependency', count: 3 });
    expect(placement.preview).toMatchObject({ rowId: 'active:entry:sep-1', edge: 'after' });
    expect(updated.entries.map((entry) => entry.id)).toEqual([
      'sep-1',
      'group-required',
      'entry-a',
      'added-extra',
    ]);
    expect(updated.entries[1]).toMatchObject({
      kind: 'group',
      entries: [{ id: 'child-b', active: true }],
    });
    expect(updated.entries[2]).toMatchObject({ kind: 'mod', active: true });
  });

  it('moves only the grabbed row when it is outside the selection', () => {
    const drag = input({
      modList: withEntryDisabled(),
      activeId: catalogId,
      selectedInactiveRowIds: new Set([standaloneId]),
    });
    expect(resolveDragAction(drag)).toMatchObject({
      type: 'addMods',
      mods: [catalogMods[2]],
    });
  });

  it('inserts catalog and standalone selections together inside the destination group', () => {
    const modList = withEntryDisabled();
    const drag = input({
      modList,
      activeId: catalogId,
      selectedInactiveRowIds: new Set([standaloneId, catalogId]),
    });
    const placement = resolvePlacement(drag, pointerHit('active:entry:group-required', 'inside'));
    if (!placement?.action) throw new Error('Expected a group drop');
    const updated = modListReducer(modList, placement.action, () => 'added-extra');

    expect(placement.preview).toEqual({
      kind: 'group',
      groupId: 'group-required',
      activateChild: false,
    });
    expect(updated.entries.map((entry) => entry.id)).toEqual(['sep-1', 'group-required']);
    expect(updated.entries[1]).toMatchObject({
      kind: 'group',
      entries: [
        { id: 'child-b' },
        { id: 'entry-a', active: true },
        { id: 'added-extra', active: true },
      ],
    });
  });

  it('blocks inserting a mixed selection of catalog and grouped rows into a child slot', () => {
    const modList = modListReducer(
      baseModList(),
      {
        type: 'addModToGroup',
        groupId: 'group-required',
        mod: mod('d.other', 'Other'),
        index: 1,
      },
      () => 'inactive-child',
    );
    const draft = modListReducer(modList, {
      type: 'setGroupChildrenActive',
      groupId: 'group-required',
      childIds: ['inactive-child'],
      active: false,
    });
    const drag = input({
      modList: draft,
      activeId: catalogId,
      selectedInactiveRowIds: new Set([catalogId, 'inactive:child:group-required:inactive-child']),
    });

    expect(
      resolvePlacement(drag, pointerHit('active:child:group-required:child-b', 'after')),
    ).toMatchObject({
      action: null,
      preview: { kind: 'blocked' },
    });
    expect(resolvePlacement(drag, { kind: 'active-end' })).toMatchObject({
      action: { type: 'placeInactiveRows', destination: { kind: 'list' } },
      preview: { kind: 'line', rowId: 'active:child:group-required:child-b', edge: 'after' },
    });
  });
});

describe('mixed activation of existing groups', () => {
  it('previews enabling children in their already active groups without moving the groups', () => {
    const groups = ['first', 'second'].map((id) => ({
      kind: 'group' as const,
      id,
      name: id,
      collapsed: false,
      entries: [
        { id: `${id}-active`, active: true, identity: { packageId: `${id}.active` } },
        { id: `${id}-inactive`, active: false, identity: { packageId: `${id}.inactive` } },
      ],
    }));
    const modList = baseModList([...baseModList().entries, ...groups]);
    const activeId = 'inactive:child:first:first-inactive';
    const drag = input({
      modList,
      activeId,
      selectedInactiveRowIds: new Set([activeId, 'inactive:child:second:second-inactive']),
    });
    const placement = resolvePlacement(drag, pointerHit('active:entry:entry-a', 'before'));
    if (!placement?.action) throw new Error('Expected a group activation');
    const updated = modListReducer(modList, placement.action);

    expect(placement.preview).toEqual({ kind: 'original-groups', groupIds: ['first', 'second'] });
    expect(updated.entries.map((entry) => entry.id)).toEqual(
      modList.entries.map((entry) => entry.id),
    );
    expect(updated.entries.slice(-2)).toMatchObject([
      { entries: [{ active: true }, { active: true }] },
      { entries: [{ active: true }, { active: true }] },
    ]);
  });

  it('leaves the draft unchanged when a row in a mixed action is unavailable', () => {
    const modList = withEntryDisabled();
    const updated = modListReducer(modList, {
      type: 'placeInactiveRows',
      items: [
        { kind: 'entry', entryId: 'entry-a' },
        { kind: 'child', groupId: 'group-required', childId: 'missing' },
      ],
      destination: { kind: 'list', index: modList.entries.length },
    });
    expect(updated).toEqual(modList);
  });
});
