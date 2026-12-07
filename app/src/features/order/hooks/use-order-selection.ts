import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ModListEntryDto, ModListGroupChildDto } from '@/commands';
import { identityForMod, resolveSourceKey } from '@/domain/mods/identity';
import type { DndSide } from '../dnd-ids';
import {
  catalogModsForNewGroup,
  inactiveRowTarget,
  isInactiveModRow,
  visibleInactiveModIds,
} from '../model/inactive-selection';
import {
  retainVisibleSelection,
  updateSelectionForClick,
  type SelectionClickModifiers,
  type SelectionUpdate,
} from '../model';
import type { Selection } from '../types';
import type { OrderDerived, OrderPreview, OrderSelection } from '../workspace/workspace-types';

type ListSelection = SelectionUpdate & { side: DndSide };
type OrderSelectionInput = Pick<
  OrderDerived,
  | 'modByPackageId'
  | 'inactiveRows'
  | 'inactiveSourceKeys'
  | 'visibleActiveEntryIds'
  | 'activeSourceKeys'
> &
  Pick<OrderPreview, 'warmSelectedPreview'>;
const NO_SELECTED_ROWS = new Set<string>();

export function useOrderSelection({
  modByPackageId,
  inactiveRows,
  inactiveSourceKeys,
  visibleActiveEntryIds,
  activeSourceKeys,
  warmSelectedPreview,
}: OrderSelectionInput): OrderSelection {
  const [selection, setSelection] = useState<Selection>(null);
  const visibleInactiveIds = useMemo(() => visibleInactiveModIds(inactiveRows), [inactiveRows]);
  const {
    selectedEntryIds,
    selectedInactiveRowIds,
    selectRow,
    clearInactiveSelection,
    resetListSelection,
  } = useListSelection(visibleActiveEntryIds, visibleInactiveIds);
  const selectedInactiveRows = useMemo(
    () =>
      selectedInactiveRowIds.size
        ? inactiveRows.filter((row) => selectedInactiveRowIds.has(row.id))
        : [],
    [inactiveRows, selectedInactiveRowIds],
  );
  const inactiveModsForNewGroup = useMemo(
    () => catalogModsForNewGroup(selectedInactiveRows),
    [selectedInactiveRows],
  );

  const resetSelections = useCallback(() => {
    resetListSelection();
    setSelection(null);
  }, [resetListSelection]);

  function selectInactiveRow(
    row: OrderDerived['inactiveRows'][number],
    modifiers?: SelectionClickModifiers,
  ) {
    selectRow('inactive', isInactiveModRow(row) ? row.id : null, modifiers);
    const target = inactiveRowTarget(row);
    if (target.kind === 'catalog') {
      const { mod } = target;
      setSelection({ kind: 'mod', identity: identityForMod(mod), sourceKey: mod.sourceKey });
      warmSelectedPreview(mod.sourceKey, inactiveSourceKeys);
    } else if (target.kind === 'mod') {
      showSelection({ kind: 'mod', identity: target.identity }, inactiveSourceKeys);
    } else {
      showSelection(selectionForEntry(target.entry), inactiveSourceKeys);
    }
  }

  function selectActiveEntry(entry: ModListEntryDto, modifiers?: SelectionClickModifiers) {
    selectRow('active', entry.kind === 'mod' ? entry.id : null, modifiers);
    showSelection(selectionForEntry(entry), activeSourceKeys);
  }

  function selectGroupChild(child: ModListGroupChildDto) {
    clearInactiveSelection();
    showSelection({ kind: 'mod', identity: child.identity }, activeSourceKeys);
  }

  function showSelection(
    details: NonNullable<Selection>,
    orderedSourceKeys: readonly (string | null | undefined)[],
  ) {
    setSelection(details);
    if (details.kind === 'mod') {
      warmSelectedPreview(resolveSourceKey(details.identity, modByPackageId), orderedSourceKeys);
    }
  }

  return {
    selection,
    selectedEntryIds,
    selectedInactiveRowIds,
    selectedInactiveRows,
    inactiveModsForNewGroup,
    resetSelections,
    selectInactiveRow,
    selectActiveEntry,
    selectGroupChild,
  };
}

function useListSelection(activeIds: string[], inactiveIds: string[]) {
  const [listSelection, setListSelection] = useState<ListSelection | null>(null);
  const visibleSelection = useMemo(
    () => retainVisibleListSelection(listSelection, activeIds, inactiveIds),
    [listSelection, activeIds, inactiveIds],
  );
  useEffect(() => {
    setListSelection((current) => retainVisibleListSelection(current, activeIds, inactiveIds));
  }, [activeIds, inactiveIds]);

  function selectRow(side: DndSide, id: string | null, modifiers?: SelectionClickModifiers) {
    setListSelection((current) => {
      if (id === null) return null;
      const visibleIds = side === 'active' ? activeIds : inactiveIds;
      const previous = current?.side === side ? retainVisibleSelection(current, visibleIds) : null;
      // A context menu on any selected row keeps the existing selection and range anchor.
      if (!modifiers && previous?.selected.has(id)) return current;
      const update = updateSelectionForClick(
        previous?.selected ?? NO_SELECTED_ROWS,
        visibleIds,
        id,
        modifiers ?? {},
        previous?.anchorId ?? null,
      );
      return { ...update, side };
    });
  }

  function clearInactiveSelection() {
    setListSelection((current) => (current?.side === 'inactive' ? null : current));
  }

  const resetListSelection = useCallback(() => setListSelection(null), []);
  return {
    selectedEntryIds:
      visibleSelection?.side === 'active' ? visibleSelection.selected : NO_SELECTED_ROWS,
    selectedInactiveRowIds:
      visibleSelection?.side === 'inactive' ? visibleSelection.selected : NO_SELECTED_ROWS,
    selectRow,
    clearInactiveSelection,
    resetListSelection,
  };
}

function retainVisibleListSelection(
  selection: ListSelection | null,
  activeIds: string[],
  inactiveIds: string[],
): ListSelection | null {
  if (!selection) return null;
  const visible = retainVisibleSelection(
    selection,
    selection.side === 'active' ? activeIds : inactiveIds,
  );
  return visible === selection ? selection : { ...visible, side: selection.side };
}

function selectionForEntry(entry: ModListEntryDto): NonNullable<Selection> {
  if (entry.kind === 'mod') return { kind: 'mod', identity: entry.identity };
  return { kind: entry.kind, entryId: entry.id };
}
