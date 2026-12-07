import type { ModListDto } from '@/commands';
import type { DropEdge } from '@/domain/mod-list/types';
import { entryIndex, parseDragTarget } from '@/features/order/dnd-ids';
import { groupChildAt, type DragSource } from './drag-source';

export type DropTarget = NonNullable<ReturnType<typeof resolveDropTarget>>;

export function resolveDropTarget(modList: ModListDto, id: string) {
  const row = parseDragTarget(id);
  if (row?.kind === 'entry') {
    const index = entryIndex(modList, row.entryId);
    const entry = modList.entries[index];
    return entry ? { ...row, index, entry } : null;
  }
  if (row?.kind === 'child') {
    const child = groupChildAt(modList, row.groupId, row.childId);
    return child ? { ...row, index: child.index } : null;
  }
  return row;
}

export function canInsertMods(source: DragSource): boolean {
  if (source.kind === 'catalog') return source.mods.length > 0;
  if (source.kind === 'inactive-selection') return source.rows.every((row) => row.kind !== 'child');
  return (
    source.kind === 'entry' &&
    source.entries.length > 0 &&
    source.entries.every((entry) => entry.kind === 'mod')
  );
}

export function receivingGroup(source: DragSource, target: DropTarget) {
  return target.kind === 'entry' &&
    target.side === 'active' &&
    target.entry.kind === 'group' &&
    canInsertMods(source)
    ? target.entry
    : null;
}

export function insertionIndex(index: number, edge: DropEdge | undefined): number {
  return edge === 'after' ? index + 1 : index;
}
