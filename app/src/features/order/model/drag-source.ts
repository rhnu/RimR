import type { ModListDto, ModListEntryDto, ModListGroupChildDto, ModMetadataDto } from '@/commands';
import { isPackageAddressableMod } from '@/domain/mods/catalog';
import { normalizePackageId } from '@/domain/mods/identity';
import { entryIndex, parseDragTarget, type DndSide } from '@/features/order/dnd-ids';
import { isInactiveModRow } from './inactive-selection';
import type { InactiveRenderRow } from './inactive-selectors';

export type DragSelection = {
  inactiveRows: readonly InactiveRenderRow[];
  selectedInactiveRowIds: ReadonlySet<string>;
  selectedEntryIds: Set<string>;
  visibleActiveEntryIds: string[];
};

export type DragSource = { id: string } & (
  | {
      kind: 'catalog';
      mods: ModMetadataDto[];
      grabbed: ModMetadataDto;
    }
  | { kind: 'entry'; side: DndSide; index: number; entries: ModListEntryDto[] }
  | {
      kind: 'child';
      groupId: string;
      index: number;
      child: ModListGroupChildDto;
    }
  | {
      kind: 'inactive-children';
      group: Extract<ModListEntryDto, { kind: 'group' }>;
      children: ModListGroupChildDto[];
    }
  | { kind: 'inactive-selection'; rows: InactiveRenderRow[] }
);

/** Resolves a grabbed row and its visible selection for both the overlay and the drop. */
export function resolveDragSource(
  activeId: string,
  modList: ModListDto,
  selection: DragSelection,
): DragSource | null {
  const grabbed = parseDragTarget(activeId);
  if (!grabbed || grabbed.kind === 'panel') return null;
  if (grabbed.side === 'inactive') {
    return inactiveDragSource(activeId, modList, selection);
  }
  if (grabbed.kind === 'child') {
    const row = groupChildAt(modList, grabbed.groupId, grabbed.childId);
    return row ? { id: activeId, kind: 'child', groupId: grabbed.groupId, ...row } : null;
  }
  const index = entryIndex(modList, grabbed.entryId);
  const entry = modList.entries[index];
  if (!entry) return null;
  const ids = orderedSelectedDragIds(
    grabbed.entryId,
    selection.selectedEntryIds,
    selection.visibleActiveEntryIds,
  );
  if (ids.length === 1 && ids[0] === entry.id) {
    return { id: activeId, kind: 'entry', side: grabbed.side, index, entries: [entry] };
  }
  const entriesById = new Map(modList.entries.map((candidate) => [candidate.id, candidate]));
  const entries = ids.flatMap((id) => {
    const selected = entriesById.get(id);
    return selected ? [selected] : [];
  });
  return { id: activeId, kind: 'entry', side: grabbed.side, index, entries };
}

function inactiveDragSource(
  id: string,
  modList: ModListDto,
  { inactiveRows, selectedInactiveRowIds }: DragSelection,
): DragSource | null {
  const grabbed = inactiveRows.find((row) => row.id === id);
  if (!grabbed) return null;
  const rows =
    isInactiveModRow(grabbed) && selectedInactiveRowIds.has(id)
      ? inactiveRows.filter((row) => isInactiveModRow(row) && selectedInactiveRowIds.has(row.id))
      : [grabbed];
  const draggedRows = loadableDragRows(rows);
  const first = draggedRows[0];
  if (grabbed.kind === 'catalog' && draggedRows.every((row) => row.kind === 'catalog')) {
    return { id, kind: 'catalog', grabbed: grabbed.mod, mods: draggedRows.map((row) => row.mod) };
  }
  if (first?.kind === 'entry' && draggedRows.length === 1) {
    const index = entryIndex(modList, first.entryId);
    return { id, kind: 'entry', side: 'inactive', index, entries: [first.entry] };
  }
  if (
    first?.kind === 'child' &&
    draggedRows.every((row) => row.kind === 'child') &&
    draggedRows.every((row) => row.groupId === first.groupId)
  ) {
    return {
      id,
      kind: 'inactive-children',
      group: first.parent,
      children: draggedRows.map((row) => row.child),
    };
  }
  return { id, kind: 'inactive-selection', rows: draggedRows };
}

function loadableDragRows(rows: InactiveRenderRow[]): InactiveRenderRow[] {
  const loadIds = new Set<string>();
  return rows.filter((row) => {
    if (row.kind !== 'catalog') return true;
    if (!isPackageAddressableMod(row.mod)) return false;
    const loadId = normalizePackageId(row.mod.loadId);
    if (loadIds.has(loadId)) return false;
    loadIds.add(loadId);
    return true;
  });
}

export function groupChildAt(modList: ModListDto, groupId: string, childId: string) {
  const group = modList.entries[entryIndex(modList, groupId)];
  if (group?.kind !== 'group') return null;
  const index = group.entries.findIndex((child) => child.id === childId);
  const child = group.entries[index];
  return child ? { index, child, group } : null;
}

function orderedSelectedDragIds(
  grabbedId: string,
  selected: Set<string>,
  orderedIds: string[],
): string[] {
  if (!selected.has(grabbedId)) return [grabbedId];
  const ordered = orderedIds.filter((id) => selected.has(id));
  return ordered.length > 0 ? ordered : [grabbedId];
}
