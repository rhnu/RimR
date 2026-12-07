import { useMemo } from 'react';
import type { ModIdentityDto, ModListDto } from '@/commands';
import { useTagCommands } from '@/features/library/hooks/use-tag-commands';
import { catalogItemKey, isPackageAddressableMod } from '@/domain/mods/catalog';
import {
  canCreateActiveGroup,
  canCreateInactiveGroup,
  selectedActiveModIdentities,
  selectedInactiveModIdentities,
} from '../model';
import type { createDiagnosticTargets, OrderDiagnosticTarget } from '../model/diagnostic-targets';
import { workshopUnsubscribeScope } from '../model/workshop-unsubscribe';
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
  entries: ModListDto['entries'];
  selection: OrderSelection;
  filters: OrderFilters;
  derived: Pick<
    OrderDerived,
    | 'activeRows'
    | 'activeCount'
    | 'inactiveRows'
    | 'sortedInactiveMods'
    | 'modByPackageId'
    | 'modByCatalogKey'
  >;
  preview: OrderPreview;
  edit: OrderEditActions;
  dropIndicatorStore: OrderDrag['dropIndicatorStore'];
  diagnostics: ReturnType<typeof createDiagnosticTargets>;
  onOpenDiagnosticScope: RowDiagnosticNavigation['openScope'];
  diagnosticActions: RowDiagnosticNavigation['actions'];
  onOpenWorkshopUnsubscribe: OrderRowMenuActions['workshopUnsubscribe']['open'];
};

export function OrderWorkspaceLists(props: OrderListsProps) {
  const rows = useListRows(props);
  const { activeRows } = props.derived;
  const { selectedEntryIds } = props.selection;
  const selectedActiveTags = useMemo(
    () => selectedActiveModIdentities(activeRows, selectedEntryIds),
    [activeRows, selectedEntryIds],
  );
  return (
    <>
      <WorkspaceInactiveList {...props} rowProps={rows} selectedActiveTags={selectedActiveTags} />
      <WorkspaceActiveList {...props} rowProps={rows} selectedActiveTags={selectedActiveTags} />
    </>
  );
}

function useListRows({
  settings,
  entries,
  selection,
  derived,
  preview,
  diagnostics,
  onOpenDiagnosticScope,
  diagnosticActions,
  onOpenWorkshopUnsubscribe,
}: OrderListsProps) {
  const { aliases } = settings;
  const { selectedEntryIds, selectedInactiveCatalogKeys } = selection;
  const { activeRows, sortedInactiveMods, modByPackageId, modByCatalogKey } = derived;
  const open = useOpenHandlers();
  const tagCommands = useTagCommands();
  const rowMenu = useMemo<OrderRowMenuActions>(
    () => ({
      diagnostics: {
        scopeForTarget: (target: OrderDiagnosticTarget) => {
          const scope = diagnostics.scopeForTarget(
            target,
            {
              entryIds: selectedEntryIds,
              catalogKeys: selectedInactiveCatalogKeys,
              entries,
              catalog: modByCatalogKey,
            },
            aliases,
          );
          return scope && diagnostics.forScope(scope).length > 0 ? scope : null;
        },
        openScope: onOpenDiagnosticScope,
        ignoreShortcutsForScope: diagnostics.ignoreShortcutsForScope,
        actions: diagnosticActions,
      },
      workshopUnsubscribe: {
        scopeForTarget: (target) =>
          workshopUnsubscribeScope(target, {
            activeRows,
            sortedInactiveMods,
            selectedEntryIds,
            selectedInactiveCatalogKeys,
            modByPackageId,
            aliases,
          }),
        open: onOpenWorkshopUnsubscribe,
      },
    }),
    [
      diagnostics,
      selectedEntryIds,
      selectedInactiveCatalogKeys,
      entries,
      modByCatalogKey,
      aliases,
      onOpenDiagnosticScope,
      diagnosticActions,
      activeRows,
      sortedInactiveMods,
      modByPackageId,
      onOpenWorkshopUnsubscribe,
    ],
  );
  return {
    ...settings,
    modByPackageId,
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
  selectedActiveTags: ModIdentityDto[];
};

function WorkspaceInactiveList({
  derived,
  selection,
  filters,
  edit,
  rowProps,
  selectedActiveTags,
}: ListProps) {
  const { sortedInactiveMods } = derived;
  const { selectedInactiveCatalogKeys } = selection;
  const selectedInactiveTags = useMemo(
    () => selectedInactiveModIdentities(sortedInactiveMods, selectedInactiveCatalogKeys),
    [sortedInactiveMods, selectedInactiveCatalogKeys],
  );
  const canGroupInactive = useMemo(
    () =>
      canCreateInactiveGroup(
        new Set(
          sortedInactiveMods
            .filter(
              (mod) =>
                selectedInactiveCatalogKeys.has(catalogItemKey(mod)) &&
                isPackageAddressableMod(mod),
            )
            .map(catalogItemKey),
        ),
      ),
    [sortedInactiveMods, selectedInactiveCatalogKeys],
  );
  return (
    <InactiveModsPanel
      {...rowProps}
      rows={derived.inactiveRows}
      mode={filters.inactiveSearchMode}
      onModeChange={filters.setInactiveSearchMode}
      selectedCatalogKeys={selectedInactiveCatalogKeys}
      selectedInactiveTagIdentities={selectedInactiveTags}
      selectedActiveTagIdentities={selectedActiveTags}
      canCreateGroup={canGroupInactive}
      filters={{
        search: filters.inactiveSearch,
        sortKey: filters.availableSortKey,
        sortDirection: filters.availableSortDirection,
        onSearchChange: filters.setInactiveSearch,
        onSortKeyChange: filters.setAvailableSortKey,
        onToggleSortDirection: filters.toggleAvailableSortDirection,
      }}
      onSelect={selection.selectInactiveMod}
      onSelectEntry={selection.selectActiveEntry}
      onSelectChild={selection.selectGroupChild}
      onContextOpen={selection.ensureInactiveSelected}
      onContextOpenEntry={selection.ensureActiveSelected}
      onAdd={edit.addInactiveMod}
      onActivateEntry={edit.activateInactiveEntry}
      onActivateChild={edit.activateInactiveChild}
      onDoubleClick={edit.addInactiveMod}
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
}: ListProps) {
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
      onContextOpen={selection.ensureActiveSelected}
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
