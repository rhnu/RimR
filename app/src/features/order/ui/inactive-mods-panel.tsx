import type { ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  DisplayAliasDto,
  ModIdentityDto,
  ModMetadataDto,
  ModTagBindingDto,
  SteamWorkshopOpenTarget,
  TagDefDto,
} from '@/commands';
import { DroppablePanel } from '@/features/order/ui/panels';
import { InactiveModRow } from './rows/inactive-mod-row';
import { InactivePanelActions } from '@/features/order/ui/inactive-panel-actions';
import { InactiveChildRow, InactiveEntryRow } from '@/features/order/ui/inactive-structured-rows';
import { isPackageAddressableMod } from '@/domain/mods/catalog';
import type { InactiveRenderRow } from '@/features/order/model';
import { displayName } from '@/domain/mods/identity';
import { INACTIVE_DROP_ID } from '@/features/order/dnd-ids';
import type { DiagnosticItem } from '@/domain/diagnostics/suppression';
import type { OrderDiagnosticTarget } from '../model/diagnostic-targets';
import type { SearchMode } from '../model/list-search';
import type { OrderRowMenuActions } from './order-row-menu';
import type { InactiveRowSelectionProps } from './rows/row-types';
import type { OrderSelection } from '../workspace/workspace-types';
import { ListSearchControls, useListSearch, type RowSearchProps } from './list-search';

type RowProps = {
  aliases: DisplayAliasDto[];
  tagDefs: TagDefDto[];
  modTags: ModTagBindingDto[];
  selectedInactiveRowIds: ReadonlySet<string>;
  selectedInactiveTagIdentities: ModIdentityDto[];
  canCreateGroup: boolean;
  diagnosticsForTarget: (target: OrderDiagnosticTarget) => DiagnosticItem[];
  rowMenu: OrderRowMenuActions;
  modByPackageId: Map<string, ModMetadataDto>;
  onSelect: OrderSelection['selectInactiveRow'];
  onAdd: (mod: ModMetadataDto) => void;
  onActivateEntry: (entryId: string) => void;
  onActivateChild: (groupId: string, childId: string) => void;
  onRenameGroup: (entryId: string, name: string) => void;
  onCreateGroup: () => void;
  onEditAlias: (mod: ModMetadataDto) => void;
  onEditActiveAlias: (identity: ModIdentityDto) => void;
  onOpenModFolder: (sourceKey: string) => void;
  onOpenSteamWorkshopPage: (sourceKey: string, target: SteamWorkshopOpenTarget) => void;
  onToggleModTag: (identities: ModIdentityDto[], tagId: string) => void;
  onCreateTag: (name: string, color: string | null) => void;
  onRenameTag: (tagId: string, name: string) => void;
  onSetTagColor: (tagId: string, color: string | null) => void;
  onDeleteTag: (tagId: string) => void;
  onReorderModTags: (identity: ModIdentityDto, tagIds: string[]) => void;
  onWarmFileInfo: (sourceKey: string | null | undefined, immediate?: boolean) => void;
};

export type InactiveModsPanelProps = RowProps & {
  rows: InactiveRenderRow[];
  filters: Omit<ComponentProps<typeof InactivePanelActions>, 'navigation'>;
  mode: SearchMode;
  onModeChange: (mode: SearchMode) => void;
};

export function InactiveModsPanel({
  rows,
  filters,
  mode,
  onModeChange,
  ...rowProps
}: InactiveModsPanelProps) {
  const { t } = useTranslation();
  const search = useListSearch(rows, filters.search, mode);
  return (
    <DroppablePanel
      id={INACTIVE_DROP_ID}
      title={t('order.unintroducedTitle')}
      count={rows.length}
      contentRef={search.contentRef}
      titleAction={
        <ListSearchControls
          mode={mode}
          navigation={search.navigation}
          onModeChange={(value) => {
            search.resetCursor();
            onModeChange(value);
          }}
        />
      }
      actions={
        <InactivePanelActions
          {...filters}
          onSearchChange={(value) => {
            search.resetCursor();
            filters.onSearchChange(value);
          }}
          navigation={search.navigation}
        />
      }
    >
      {rows.map((row) => (
        <InactivePanelRow key={row.id} row={row} {...rowProps} {...search.rowSearchProps(row)} />
      ))}
    </DroppablePanel>
  );
}

type InactivePanelRowProps = RowProps &
  RowSearchProps & {
    row: InactiveRenderRow;
  };

type RowInteraction = {
  rowSelection: InactiveRowSelectionProps;
  tagTargetIdentities: ModIdentityDto[];
};

function InactivePanelRow(props: InactivePanelRowProps) {
  const { row } = props;
  const selected = props.selectedInactiveRowIds.has(row.id);
  const interaction: RowInteraction = {
    rowSelection: {
      selected,
      onSelect: (event) => props.onSelect(row, event),
      onContextOpen: () => props.onSelect(row),
      onDoubleClick: (event) => {
        if (event.ctrlKey || event.metaKey || event.shiftKey) return;
        if (row.kind === 'entry') props.onActivateEntry(row.entryId);
        if (row.kind === 'child') props.onActivateChild(row.groupId, row.child.id);
        if (row.kind === 'catalog' && isPackageAddressableMod(row.mod)) props.onAdd(row.mod);
      },
    },
    tagTargetIdentities: selected ? props.selectedInactiveTagIdentities : [],
  };
  if (row.kind === 'catalog') {
    return <CatalogInactivePanelRow {...props} {...interaction} row={row} />;
  }
  if (row.kind === 'entry') {
    return <StructuredInactiveEntryPanelRow {...props} {...interaction} row={row} />;
  }
  return <StructuredInactiveChildPanelRow {...props} {...interaction} row={row} />;
}

function CatalogInactivePanelRow({
  row,
  rowSelection,
  tagTargetIdentities,
  ...props
}: InactivePanelRowProps &
  RowInteraction & { row: Extract<InactiveRenderRow, { kind: 'catalog' }> }) {
  const canAdd = isPackageAddressableMod(row.mod);
  return (
    <InactiveModRow
      {...rowSelection}
      rowId={row.id}
      diagnostics={props.diagnosticsForTarget({ kind: 'catalog', mod: row.mod })}
      rowMenu={props.rowMenu}
      mod={row.mod}
      label={displayName(row.mod, props.aliases)}
      searchState={props.searchState}
      searchPosition={props.searchPosition}
      tagDefs={props.tagDefs}
      modTags={props.modTags}
      tagTargetIdentities={tagTargetIdentities}
      canAdd={canAdd}
      canCreateGroup={props.canCreateGroup}
      onWarmFileInfo={props.onWarmFileInfo}
      onAdd={props.onAdd}
      onCreateGroup={props.onCreateGroup}
      onEditAlias={props.onEditAlias}
      onOpenModFolder={props.onOpenModFolder}
      onOpenSteamWorkshopPage={props.onOpenSteamWorkshopPage}
      onToggleModTag={props.onToggleModTag}
      onCreateTag={props.onCreateTag}
      onRenameTag={props.onRenameTag}
      onSetTagColor={props.onSetTagColor}
      onDeleteTag={props.onDeleteTag}
      onReorderModTags={props.onReorderModTags}
    />
  );
}

function StructuredInactiveEntryPanelRow({
  row,
  rowSelection,
  tagTargetIdentities,
  ...props
}: InactivePanelRowProps &
  RowInteraction & { row: Extract<InactiveRenderRow, { kind: 'entry' }> }) {
  return (
    <InactiveEntryRow
      {...rowSelection}
      row={row}
      searchState={props.searchState}
      searchPosition={props.searchPosition}
      rowMenu={props.rowMenu}
      aliases={props.aliases}
      tagDefs={props.tagDefs}
      modTags={props.modTags}
      tagTargetIdentities={tagTargetIdentities}
      modByPackageId={props.modByPackageId}
      onWarmFileInfo={props.onWarmFileInfo}
      onRenameGroup={props.onRenameGroup}
      onAddActive={props.onActivateEntry}
      onEditAlias={props.onEditActiveAlias}
      onOpenModFolder={props.onOpenModFolder}
      onOpenSteamWorkshopPage={props.onOpenSteamWorkshopPage}
      onToggleModTag={props.onToggleModTag}
      onCreateTag={props.onCreateTag}
      onRenameTag={props.onRenameTag}
      onSetTagColor={props.onSetTagColor}
      onDeleteTag={props.onDeleteTag}
      onReorderModTags={props.onReorderModTags}
    />
  );
}

function StructuredInactiveChildPanelRow({
  row,
  rowSelection,
  tagTargetIdentities,
  ...props
}: InactivePanelRowProps &
  RowInteraction & { row: Extract<InactiveRenderRow, { kind: 'child' }> }) {
  return (
    <InactiveChildRow
      {...rowSelection}
      row={row}
      searchState={props.searchState}
      searchPosition={props.searchPosition}
      rowMenu={props.rowMenu}
      aliases={props.aliases}
      tagDefs={props.tagDefs}
      modTags={props.modTags}
      modByPackageId={props.modByPackageId}
      onWarmFileInfo={props.onWarmFileInfo}
      tagTargetIdentities={tagTargetIdentities}
      onAddActive={props.onActivateChild}
      onEditAlias={props.onEditActiveAlias}
      onOpenModFolder={props.onOpenModFolder}
      onOpenSteamWorkshopPage={props.onOpenSteamWorkshopPage}
      onToggleModTag={props.onToggleModTag}
      onCreateTag={props.onCreateTag}
      onRenameTag={props.onRenameTag}
      onSetTagColor={props.onSetTagColor}
      onDeleteTag={props.onDeleteTag}
      onReorderModTags={props.onReorderModTags}
    />
  );
}
