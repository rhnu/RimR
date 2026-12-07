import type { DropEdge, InactivePlacement, ModListAction } from '@/domain/mod-list/types';
import type { DragSource } from './drag-source';
import { canInsertMods, insertionIndex, receivingGroup, type DropTarget } from './drag-target';

export function inactiveChildrenDrop(
  source: Extract<DragSource, { kind: 'inactive-children' }>,
  target: DropTarget,
  edge: DropEdge | undefined,
  appendIndex: number,
): ModListAction | null {
  if (target.side !== 'active') return null;
  const groupId = source.group.id;
  const childIds = source.children.map((child) => child.id);
  if (source.group.entries.some((entry) => entry.active)) {
    return { type: 'setGroupChildrenActive', groupId, childIds, active: true };
  }
  const activation = {
    type: 'setGroupChildrenActiveAndMoveGroup' as const,
    groupId,
    childIds,
    active: true,
  };
  if (target.kind === 'panel') return { ...activation, index: appendIndex };
  return {
    ...activation,
    targetEntryId: target.kind === 'entry' ? target.entryId : target.groupId,
    edge: edge === 'after' ? 'after' : 'before',
  };
}

export function inactiveSelectionDrop(
  source: Extract<DragSource, { kind: 'inactive-selection' }>,
  target: DropTarget,
  edge: DropEdge | undefined,
  appendIndex: number,
): ModListAction | null {
  if (target.side !== 'active') return null;
  let destination: InactivePlacement;
  if (target.kind === 'panel') {
    destination = { kind: 'list', index: appendIndex };
  } else if (target.kind === 'child') {
    if (!canInsertMods(source)) return null;
    destination = {
      kind: 'group',
      groupId: target.groupId,
      index: insertionIndex(target.index, edge),
    };
  } else {
    const group = edge === 'inside' ? receivingGroup(source, target) : null;
    destination = group
      ? { kind: 'group', groupId: group.id, index: group.entries.length }
      : { kind: 'list', index: insertionIndex(target.index, edge) };
  }
  return {
    type: 'placeInactiveRows',
    items: source.rows.map((row) => {
      if (row.kind === 'catalog') return { kind: 'catalog', mod: row.mod };
      if (row.kind === 'entry') return { kind: 'entry', entryId: row.entryId };
      return { kind: 'child', groupId: row.groupId, childId: row.child.id };
    }),
    destination,
  };
}
