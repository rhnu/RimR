import type { ModListDto } from '@/commands';
import type { DropEdge, ModListAction } from '@/domain/mod-list/types';
import { entrySortableId } from '@/features/order/dnd-ids';
import { computeDropIntent } from './dnd';
import type { DragSource } from './drag-source';
import {
  canInsertMods,
  insertionIndex,
  receivingGroup,
  resolveDropTarget,
  type DropTarget,
} from './drag-target';
import { inactiveChildrenDrop, inactiveSelectionDrop } from './inactive-drag-actions';
import type { ActiveRenderRow } from './selectors';

export type DropHit =
  | { kind: 'target'; targetId: string }
  | { kind: 'row'; targetId: string; rect: { top: number; height: number }; pointerY: number }
  | { kind: 'active-end' };

export type DropPreview =
  | { kind: 'line'; rowId: string; edge: 'before' | 'after'; scope: 'list' | 'group' | 'child' }
  | { kind: 'group'; groupId: string; activateChild: boolean }
  | { kind: 'original-groups'; groupIds: string[] }
  | { kind: 'blocked' };

type ResolvedDrop = {
  targetId: string;
  edge: DropEdge | undefined;
} & (
  | { action: ModListAction; preview: DropPreview | null }
  | { action: null; preview: Extract<DropPreview, { kind: 'blocked' }> }
);

/** Resolves the preview and the committed action from the same anchor and draft. */
export function resolveOrderDrop(
  modList: ModListDto,
  source: DragSource | null,
  hit: DropHit | null,
  activeRows: readonly ActiveRenderRow[],
): ResolvedDrop | null {
  if (!source || !hit) return null;
  const tail = activeRows[activeRows.length - 1];
  const targetId =
    hit.kind === 'active-end'
      ? source.kind === 'inactive-selection' && !canInsertMods(source) && tail?.kind === 'child'
        ? entrySortableId(tail.groupId)
        : tail?.id
      : hit.targetId;
  if (!targetId || source.id === targetId) return null;
  const target = resolveDropTarget(modList, targetId);
  if (!target) return null;
  const edge =
    hit.kind === 'active-end'
      ? 'after'
      : hit.kind === 'row'
        ? dropEdge(source, target, targetId, hit.rect, hit.pointerY)
        : undefined;
  const action = actionForTarget(modList, source, target, edge);
  if (!action) {
    return source.kind === 'inactive-selection'
      ? { action: null, targetId, edge, preview: { kind: 'blocked' } }
      : null;
  }
  return {
    action,
    targetId,
    edge,
    preview: previewForAction(action, source, target, targetId, activeRows),
  };
}

function previewForAction(
  action: ModListAction,
  source: DragSource,
  target: DropTarget,
  targetId: string,
  activeRows: readonly ActiveRenderRow[],
): DropPreview | null {
  if (target.side !== 'active') return null;
  if (action.type === 'setGroupChildrenActive' && action.active) {
    return { kind: 'group', groupId: action.groupId, activateChild: true };
  }
  if (action.type === 'placeInactiveRows' && source.kind === 'inactive-selection') {
    const rows = source.rows;
    if (
      rows.every((row) => row.kind === 'child') &&
      rows.every((row) => row.parent.entries.some((child) => child.active))
    ) {
      return { kind: 'original-groups', groupIds: [...new Set(rows.map((row) => row.groupId))] };
    }
    if (action.destination.kind === 'group' && target.kind === 'entry') {
      return { kind: 'group', groupId: action.destination.groupId, activateChild: false };
    }
    if (target.kind === 'child' || target.kind === 'entry') {
      const edge = action.destination.index > target.index ? 'after' : 'before';
      return target.kind === 'child'
        ? { kind: 'line', rowId: targetId, edge, scope: 'child' }
        : topLevelPreview(target.entryId, edge, activeRows);
    }
  }
  if (target.kind !== 'entry' && target.kind !== 'child') return null;
  if (
    target.kind === 'entry' &&
    target.entry.kind === 'group' &&
    action.type === 'setEntriesActive' &&
    action.active
  ) {
    return { kind: 'group', groupId: target.entryId, activateChild: false };
  }
  if (action.type === 'setGroupChildrenActiveAndMoveGroup') {
    if (!action.targetEntryId || !action.edge) return null;
    return topLevelPreview(action.targetEntryId, action.edge, activeRows);
  }

  const edge = 'edge' in action ? action.edge : undefined;
  if (target.kind === 'child') {
    const childEdge =
      edge ?? ('index' in action && action.index > target.index ? 'after' : 'before');
    return { kind: 'line', rowId: targetId, edge: childEdge, scope: 'child' };
  }
  if (
    action.type === 'addModsToGroup' ||
    action.type === 'moveEntriesToGroup' ||
    action.type === 'moveEntriesToGroupAndSetActive'
  ) {
    return { kind: 'group', groupId: action.groupId, activateChild: false };
  }
  const entryEdge = edge ?? ('index' in action && action.index > target.index ? 'after' : 'before');
  return topLevelPreview(target.entryId, entryEdge, activeRows);
}

function topLevelPreview(
  entryId: string,
  edge: 'before' | 'after',
  activeRows: readonly ActiveRenderRow[],
): DropPreview {
  const entryIndex = activeRows.findIndex((row) => row.kind === 'entry' && row.entryId === entryId);
  const entry = activeRows[entryIndex];
  const scope = entry?.kind === 'entry' && entry.entry.kind === 'group' ? 'group' : 'list';
  let rowId = entrySortableId(entryId);
  if (scope === 'group' && edge === 'after') {
    for (let index = entryIndex + 1; index < activeRows.length; index += 1) {
      const row = activeRows[index];
      if (row.kind !== 'child' || row.groupId !== entryId) break;
      rowId = row.id;
    }
  }
  return { kind: 'line', rowId, edge, scope };
}

function dropEdge(
  source: DragSource,
  target: DropTarget,
  targetId: string,
  rect: { top: number; height: number },
  pointerY: number,
): DropEdge {
  return computeDropIntent(
    target.side,
    targetId,
    rect,
    pointerY,
    receivingGroup(source, target) !== null,
  ).edge;
}

function actionForTarget(
  modList: ModListDto,
  source: DragSource,
  target: DropTarget,
  edge: DropEdge | undefined,
): ModListAction | null {
  const appendIndex = modList.entries.length;
  if (source.kind === 'catalog') return catalogDrop(source, target, edge, appendIndex);
  if (source.kind === 'entry') return entryDrop(source, target, edge, appendIndex);
  if (source.kind === 'inactive-children')
    return inactiveChildrenDrop(source, target, edge, appendIndex);
  if (source.kind === 'inactive-selection')
    return inactiveSelectionDrop(source, target, edge, appendIndex);
  return childDrop(source, target, edge);
}

function catalogDrop(
  source: Extract<DragSource, { kind: 'catalog' }>,
  target: DropTarget,
  edge: DropEdge | undefined,
  appendIndex: number,
): ModListAction | null {
  const { mods } = source;
  if (mods.length === 0) return null;
  if (
    (target.kind === 'panel' && target.side === 'active') ||
    (target.kind === 'entry' && target.side === 'inactive')
  )
    return { type: 'addMods', mods, index: appendIndex };
  if (target.side !== 'active') return null;
  if (target.kind === 'child') {
    return {
      type: 'addModsToGroup',
      groupId: target.groupId,
      mods,
      index: insertionIndex(target.index, edge),
    };
  }
  const group = edge === 'inside' ? receivingGroup(source, target) : null;
  if (group)
    return { type: 'addModsToGroup', groupId: group.id, mods, index: group.entries.length };
  if (target.kind === 'entry') {
    return { type: 'addMods', mods, index: insertionIndex(target.index, edge) };
  }
  return null;
}

function entryDrop(
  source: Extract<DragSource, { kind: 'entry' }>,
  target: DropTarget,
  edge: DropEdge | undefined,
  appendIndex: number,
): ModListAction | null {
  const entryIds = source.entries.map((entry) => entry.id);
  const activating = source.side === 'inactive';
  if (entryIds.length === 0) return null;
  if (target.kind === 'entry' && entryIds.includes(target.entryId)) {
    if (activating && target.side === 'active') {
      return { type: 'setEntriesActive', entryIds, active: true };
    }
    return null;
  }
  if (target.kind === 'panel') {
    if (activating && target.side === 'active') {
      return { type: 'moveEntriesToIndexAndSetActive', entryIds, index: appendIndex, active: true };
    }
    if (!activating && target.side === 'inactive') {
      return { type: 'setEntriesActive', entryIds, active: false };
    }
    return null;
  }
  if (target.side !== 'active') return null;
  if (target.kind === 'child') {
    return canInsertMods(source)
      ? moveIntoGroup(entryIds, target.groupId, insertionIndex(target.index, edge), activating)
      : null;
  }
  const group = edge === 'inside' ? receivingGroup(source, target) : null;
  if (group) return moveIntoGroup(entryIds, group.id, group.entries.length, activating);
  const targetEntryId = target.entryId;
  if (activating) {
    return {
      type: 'moveEntriesAndSetActive',
      entryIds,
      targetEntryId,
      edge: edge === 'after' ? 'after' : 'before',
      active: true,
    };
  }
  return {
    type: 'moveEntries',
    entryIds,
    targetEntryId,
    edge: reorderEdge(source.index, target.index, edge),
  };
}

function moveIntoGroup(
  entryIds: string[],
  groupId: string,
  index: number,
  activating: boolean,
): ModListAction {
  return activating
    ? { type: 'moveEntriesToGroupAndSetActive', entryIds, groupId, index, active: true }
    : { type: 'moveEntriesToGroup', entryIds, groupId, index };
}

function childDrop(
  source: Extract<DragSource, { kind: 'child' }>,
  target: DropTarget,
  edge: DropEdge | undefined,
): ModListAction | null {
  const { groupId, child } = source;
  if (target.kind === 'panel' && target.side === 'inactive') {
    return { type: 'setGroupChildrenActive', groupId, childIds: [child.id], active: false };
  }
  if (target.kind !== 'child' || target.side !== 'active' || target.groupId !== groupId)
    return null;
  return {
    type: 'moveGroupChild',
    groupId,
    childId: child.id,
    targetChildId: target.childId,
    edge: reorderEdge(source.index, target.index, edge),
  };
}

function reorderEdge(from: number, to: number, edge: DropEdge | undefined): 'before' | 'after' {
  return edge && edge !== 'inside' ? edge : from < to ? 'after' : 'before';
}
