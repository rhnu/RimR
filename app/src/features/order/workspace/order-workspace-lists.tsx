import { useMemo } from 'react';
import type { ModIdentityDto } from '@/commands';
import { useTagCommands } from '@/features/library/hooks/use-tag-commands';
import {
  canCreateActiveGroup,
  selectedActiveModIdentities,
  selectedInactiveModIdentities,
} from '../model';
import type { createDiagnosticTargets } from '../model/diagnostic-targets';
import { inactiveRowTarget } from '../model/inactive-selection';
import type { OrderRowTarget } from '../types';
import { workshopUnsubscribeScope } from '../model/workshop-unsubscribe';
import { workshopCopyTargetForRow, type OpenWorkshopCopy } from '../model/workshop-copy';
import { ActiveModsPanel } from '../ui/active-mods-panel';
import type { OrderRowMenuActions, RowDiagnosticNavigation } from '../ui/order-row-menu';
import { InactiveModsPanel } from '../ui/inactive-mods-panel';
import { useOpenHandlers } from './workspace-hooks';
import type {
  OrderDerived,
  OrderDrag,
  OrderEditActions,
  OrderFilters,
  OrderModSettings,
  OrderPreview,
  OrderSelection,
} from './workspace-types';

type OrderListsProps = {
  settings: OrderModSettings;
  selection: OrderSelection;
  filters: OrderFilters;
  derived: Pick<OrderDerived, 'activeRows' | 'activeCount' | 'inactiveRows' | 'modByPackageId'>;
  preview: OrderPreview;
  edit: OrderEditActions;
  dropIndicatorStore: OrderDrag['dropIndicatorStore'];
  diagnostics: ReturnType<typeof createDiagnosticTargets>;
  onOpenDiagnosticScope: RowDiagnosticNavigation['openScope'];
  diagnosticActions: RowDiagnosticNavigation['actions'];
  onOpenWorkshopUnsubscribe: OrderRowMenuActions['workshopUnsubscribe']['open'];
  onOpenWorkshopCopy: OpenWorkshopCopy;
};

export function OrderWorkspaceLists(props: OrderListsProps) {
  const rows = useListRows(props);
  const { activeRows, modByPackageId } = props.derived;
  const { selectedEntryIds } = props.selection;
  const selectedActiveTags = useMemo(
    () => selectedActiveModIdentities(activeRows, selectedEntryIds, modByPackageId),
    [activeRows, selectedEntryIds, modByPackageId],
  );
  return (
    <>
      <WorkspaceInactiveList {...props} rowProps={rows} />
      <WorkspaceActiveList {...props} rowProps={rows} selectedActiveTags={selectedActiveTags} />
    </>
  );
}

function useRowMenuActions({
  settings,
  selection,
  derived,
  diagnostics,
  onOpenDiagnosticScope,
  diagnosticActions,
  onOpenWorkshopUnsubscribe,
  onOpenWorkshopCopy,
}: OrderListsProps) {
  const { aliases } = settings;
  const { selectedEntryIds, selectedInactiveRowIds, selectedInactiveRows } = selection;
  const { activeRows, modByPackageId } = derived;
  return useMemo<OrderRowMenuActions>(() => {
    const inactiveTargets = selectedInactiveRows.map(inactiveRowTarget);
    const activeTargets = activeRows.flatMap((row): OrderRowTarget[] =>
      row.kind === 'entry' && selectedEntryIds.has(row.entryId)
        ? [{ kind: 'entry', entry: row.entry }]
        : [],
    );
    function selectedTargetsForMenu(target: OrderRowTarget, rowId?: string) {
      if (rowId !== undefined) return selectedInactiveRowIds.has(rowId) ? inactiveTargets : [];
      return target.kind === 'entry' && selectedEntryIds.has(target.entry.id) ? activeTargets : [];
    }
    return {
      diagnostics: {
        scopeForTarget: (target, rowId) => {
          const scope = diagnostics.scopeForTarget(
            target,
            target.kind === 'source' ? [] : selectedTargetsForMenu(target, rowId),
            aliases,
          );
          return scope && diagnostics.forScope(scope).length > 0 ? scope : null;
        },
        openScope: onOpenDiagnosticScope,
        ignoreShortcutsForScope: diagnostics.ignoreShortcutsForScope,
        actions: diagnosticActions,
      },
      workshopUnsubscribe: {
        scopeForTarget: (target, rowId) =>
          workshopUnsubscribeScope(target, {
            selectedTargets: selectedTargetsForMenu(target, rowId),
            modByPackageId,
            aliases,
          }),
        open: onOpenWorkshopUnsubscribe,
      },
      workshopCopy: {
        targetForRow: (target) => workshopCopyTargetForRow(target, modByPackageId),
        open: onOpenWorkshopCopy,
      },
    };
  }, [
    diagnostics,
    selectedEntryIds,
    selectedInactiveRowIds,
    selectedInactiveRows,
    aliases,
    onOpenDiagnosticScope,
    diagnosticActions,
    activeRows,
    modByPackageId,
    onOpenWorkshopUnsubscribe,
    onOpenWorkshopCopy,
  ]);
}

function useListRows(props: OrderListsProps) {
  const { settings, derived, diagnostics, preview } = props;
  const open = useOpenHandlers();
  const tagCommands = useTagCommands();
  const rowMenu = useRowMenuActions(props);
  return {
    ...settings,
    modByPackageId: derived.modByPackageId,
    diagnosticsForTarget: diagnostics.forTarget,
    rowMenu,
    onWarmFileInfo: preview.warmModPreview,
    onOpenModFolder: open.handleOpenModFolder,
    onOpenSteamWorkshopPage: open.handleOpenSteamWorkshopPage,
    onToggleModTag: tagCommands.handleToggleModTags,
    onCreateTag: tagCommands.handleCreateTag,
    onRenameTag: tagCommands.handleRenameTag,
    onSetTagColor: tagCommands.handleSetTagColor,
    onDeleteTag: tagCommands.handleDeleteTag,
    onReorderModTags: tagCommands.handleReorderModTags,
  };
}

type ListProps = OrderListsProps & {
  rowProps: ReturnType<typeof useListRows>;
};

function WorkspaceInactiveList({ derived, selection, filters, edit, rowProps }: ListProps) {
  const { modByPackageId } = derived;
  const { selectedInactiveRowIds, selectedInactiveRows, inactiveModsForNewGroup } = selection;
  const selectedInactiveTags = useMemo(
    () => selectedInactiveModIdentities(selectedInactiveRows, modByPackageId),
    [selectedInactiveRows, modByPackageId],
  );
  return (
    <InactiveModsPanel
      {...rowProps}
      rows={derived.inactiveRows}
      mode={filters.inactiveSearchMode}
      onModeChange={filters.setInactiveSearchMode}
      selectedInactiveRowIds={selectedInactiveRowIds}
      selectedInactiveTagIdentities={selectedInactiveTags}
      canCreateGroup={inactiveModsForNewGroup.length > 0}
      filters={{
        search: filters.inactiveSearch,
        sortKey: filters.availableSortKey,
        sortDirection: filters.availableSortDirection,
        onSearchChange: filters.setInactiveSearch,
        onSortKeyChange: filters.setAvailableSortKey,
        onToggleSortDirection: filters.toggleAvailableSortDirection,
      }}
      onSelect={selection.selectInactiveRow}
      onAdd={edit.addInactiveMod}
      onActivateEntry={edit.activateInactiveEntry}
      onActivateChild={edit.activateInactiveChild}
      onRenameGroup={edit.renameActiveGroup}
      onCreateGroup={edit.createInactiveGroupDialog}
      onEditAlias={edit.editInactiveAlias}
      onEditActiveAlias={edit.editActiveAlias}
    />
  );
}

function WorkspaceActiveList({
  derived,
  selection,
  filters,
  edit,
  dropIndicatorStore,
  rowProps,
  selectedActiveTags,
}: ListProps & { selectedActiveTags: ModIdentityDto[] }) {
  const { selectedEntryIds } = selection;
  return (
    <ActiveModsPanel
      {...rowProps}
      rows={derived.activeRows}
      mode={filters.activeSearchMode}
      onModeChange={filters.setActiveSearchMode}
      count={derived.activeCount}
      search={filters.activeSearch}
      onSearchChange={filters.setActiveSearch}
      selectedEntryIds={selectedEntryIds}
      selectedTagIdentities={selectedActiveTags}
      canCreateGroup={canCreateActiveGroup(selectedEntryIds)}
      dropIndicatorStore={dropIndicatorStore}
      onSelectEntry={selection.selectActiveEntry}
      onContextOpen={selection.selectActiveEntry}
      onRemove={edit.removeActiveEntry}
      onDoubleClickEntry={edit.handleActiveDoubleClick}
      onUngroup={edit.ungroupActiveEntry}
      onCreateGroup={edit.createActiveGroupDialog}
      onEditAlias={edit.editActiveAlias}
      onAddSeparator={edit.addSeparatorAbove}
      onRenameGroup={edit.renameActiveGroup}
      onRenameSeparator={edit.renameActiveSeparator}
      onSelectChild={selection.selectGroupChild}
      onDoubleClickChild={edit.removeGroupChild}
      onRemoveChild={edit.removeGroupChild}
    />
  );
}
