import { describe, expect, it } from 'vitest';
import { modListReducer } from '@/domain/mod-list/reducer';
import { baseModList, catalogMods, mod } from '@/domain/mod-list/test-fixtures';
import type { DropEdge } from '@/domain/mod-list/types';
import { resolveOrderDrop, type DropHit } from './drag-actions';
import { resolveDragSource } from './drag-source';
import { buildActiveRenderRows } from './selectors';
import { buildInactiveRows } from './inactive-selectors';

describe('filtered drop placement', () => {
  it('keeps after the first hit and before the next hit on opposite sides of hidden entries', () => {
    const drag = dragInput();
    const rows = activeRowsFor(drag.modList).filter((row) => row.id !== 'active:entry:sep-1');
    const afterFirst = resolvePlacement(drag, pointerHit('active:entry:entry-a', 'after'), rows);
    const beforeNext = resolvePlacement(
      drag,
      pointerHit('active:entry:group-required', 'before'),
      rows,
    );

    expect(afterFirst?.preview).toMatchObject({ rowId: 'active:entry:entry-a', edge: 'after' });
    expect(beforeNext?.preview).toMatchObject({
      rowId: 'active:entry:group-required',
      edge: 'before',
    });
    if (!afterFirst?.action || !beforeNext?.action)
      throw new Error('Expected two anchored drop actions');
    const entryOrderAfter = (action: NonNullable<typeof afterFirst.action>) =>
      modListReducer(drag.modList, action).entries.map((entry) =>
        entry.kind === 'mod' ? entry.identity.packageId : entry.id,
      );
    expect(entryOrderAfter(afterFirst.action)).toEqual([
      'a.core',
      'c.extra',
      'sep-1',
      'group-required',
    ]);
    expect(entryOrderAfter(beforeNext.action)).toEqual([
      'a.core',
      'sep-1',
      'c.extra',
      'group-required',
    ]);
  });

  it('uses the last visible row for the tail and requires an anchor', () => {
    const drag = dragInput();
    const hit = { kind: 'active-end' } as const;
    const tailDrop = resolvePlacement(drag, hit, activeRowsFor(drag.modList, 'a.core'));

    expect(tailDrop).toMatchObject({
      action: { type: 'addMods', index: 1 },
      preview: { kind: 'line', rowId: 'active:entry:entry-a', edge: 'after', scope: 'list' },
    });
    expect(resolvePlacement(drag, hit, [])).toBeNull();
  });

  it('marks the last visible child for group after and outlines the group for inside', () => {
    const modList = modListReducer(baseModList(), {
      type: 'addModToGroup',
      groupId: 'group-required',
      mod: mod('d.hidden', 'Hidden'),
      index: 1,
    });
    const drag = dragInput(modList);
    const groupRowId = 'active:entry:group-required';
    const rows = activeRowsFor(modList, 'b.dep');
    const outside = resolvePlacement(drag, pointerHit(groupRowId, 'after'), rows);
    const inside = resolvePlacement(drag, pointerHit(groupRowId, 'inside'), rows);
    const tail = resolvePlacement(drag, { kind: 'active-end' }, rows);

    expect(outside).toMatchObject({
      action: { type: 'addMods', index: 3 },
      preview: {
        kind: 'line',
        rowId: 'active:child:group-required:child-b',
        edge: 'after',
        scope: 'group',
      },
    });
    expect(inside).toMatchObject({
      action: { type: 'addModsToGroup', groupId: 'group-required', index: 2 },
      preview: { kind: 'group', groupId: 'group-required', activateChild: false },
    });
    expect(tail).toMatchObject({
      action: { type: 'addModsToGroup', groupId: 'group-required', index: 1 },
      preview: {
        kind: 'line',
        rowId: 'active:child:group-required:child-b',
        edge: 'after',
        scope: 'child',
      },
    });
  });

  it('previews and enables inactive children in their already enabled group', () => {
    const modList = modListReducer(baseModList(), {
      type: 'addModToGroup',
      groupId: 'group-required',
      mod: mod('d.hidden', 'Hidden'),
      index: 1,
    });
    const group = modList.entries.find((entry) => entry.id === 'group-required');
    if (group?.kind !== 'group') throw new Error('Expected a group');
    const inactiveChild = group.entries[1];
    const draft = modListReducer(modList, {
      type: 'setGroupChildrenActive',
      groupId: group.id,
      childIds: [inactiveChild.id],
      active: false,
    });
    const drag = dragInput(draft, `inactive:child:${group.id}:${inactiveChild.id}`);
    const drop = resolvePlacement(
      drag,
      pointerHit('active:entry:entry-a', 'before'),
      activeRowsFor(draft, 'a.core'),
    );

    expect(drop?.preview).toEqual({ kind: 'group', groupId: group.id, activateChild: true });
    expect(drop?.action).toEqual({
      type: 'setGroupChildrenActive',
      groupId: group.id,
      childIds: [inactiveChild.id],
      active: true,
    });
  });

  it('omits insertion previews for an enabled child that cannot move outside its group', () => {
    const drag = dragInput(baseModList(), 'active:child:group-required:child-b');
    expect(resolvePlacement(drag, pointerHit('active:entry:entry-a', 'before'))).toBeNull();
  });
});

function dragInput(modList = baseModList(), activeId = 'inactive:catalog:source:local:c.extra') {
  const source = resolveDragSource(activeId, modList, {
    inactiveRows: buildInactiveRows(modList.entries, catalogMods, {
      aliases: [],
      modByPackageId: new Map(catalogMods.map((item) => [item.packageId, item])),
    }).map((row, index) => ({ ...row, search: { position: index + 1, matched: false } })),
    selectedInactiveRowIds: new Set(),
    selectedEntryIds: new Set(),
    visibleActiveEntryIds: [],
  });
  return { modList, source };
}

function resolvePlacement(
  drag: ReturnType<typeof dragInput>,
  hit: DropHit,
  activeRows = activeRowsFor(drag.modList),
) {
  return resolveOrderDrop(drag.modList, drag.source, hit, activeRows);
}

function pointerHit(targetId: string, edge: DropEdge): DropHit {
  const pointerY = { before: 105, inside: 115, after: 125 }[edge];
  return { kind: 'row', targetId, rect: { top: 100, height: 30 }, pointerY };
}

function activeRowsFor(modList: ReturnType<typeof baseModList>, query = '') {
  return buildActiveRenderRows(modList.entries, {
    query,
    searchMode: 'filter',
    aliases: [],
    modByPackageId: new Map(catalogMods.map((item) => [item.packageId, item])),
    modTags: [],
    tagDefs: [],
  });
}
