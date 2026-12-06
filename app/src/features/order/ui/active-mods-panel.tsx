import type { MouseEvent, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  DisplayAliasDto,
  ModIdentityDto,
  ModListEntryDto,
  ModListGroupChildDto,
  ModMetadataDto,
  ModTagBindingDto,
  SteamWorkshopOpenTarget,
  TagDefDto,
} from '@/commands';
import { DroppablePanel } from '@/features/order/ui/panels';
import { ActiveEntryRow } from './rows/active-entry-row';
import { GroupChildRow } from './rows/group-child-row';
import type { Selection } from '@/features/order/types';
import type { ActiveRenderRow } from '@/features/order/model';
import type { DiagnosticItem } from '@/domain/diagnostics/suppression';
import type { OrderDiagnosticTarget } from '../model/diagnostic-targets';
import type { SearchMode } from '../model/list-search';
import type { RowDiagnosticNavigation } from './diagnostic-row-menu';
import {
  ListSearchControls,
  ListSearchInput,
  useListSearch,
  type RowSearchProps,
} from './list-search';
import { GroupDropIndicator } from './rows/drop-indicator';
import { tagTargetsForEntry } from '@/features/order/model';
import type {
  DropIndicatorStore,
  DropRowNeighbors,
} from '@/features/order/hooks/drop-indicator-store';
import { ACTIVE_DROP_ID } from '@/features/order/dnd-ids';
export type ActiveModsPanelProps = {
  count: number;
  search: string;
  onSearchChange: (value: string) => void;
  mode: SearchMode;
  onModeChange: (mode: SearchMode) => void;
  selectedTagIdentities: ModIdentityDto[];
  canCreateGroup: boolean;
  rows: ActiveRenderRow[];
  aliases: DisplayAliasDto[];
  tagDefs: TagDefDto[];
  modTags: ModTagBindingDto[];
  selectedEntryIds: Set<string>;
  diagnosticsForTarget: (target: OrderDiagnosticTarget) => DiagnosticItem[];
  diagnosticNavigation: RowDiagnosticNavigation;
  modByPackageId: Map<string, ModMetadataDto>;
  dropIndicatorStore: DropIndicatorStore;
  onWarmFileInfo: (sourceKey: string | null | undefined, immediate?: boolean) => void;
  onSelectEntry: (
    entry: ModListEntryDto,
    selection: Selection,
    event?: MouseEvent<HTMLButtonElement>,
  ) => void;
  onContextOpen: (entry: ModListEntryDto) => void;
  onRemove: (entryId: string) => void;
  onDoubleClickEntry: (entry: ModListEntryDto) => void;
  onUngroup: (groupId: string) => void;
  onCreateGroup: () => void;
  onEditAlias: (identity: ModIdentityDto) => void;
  onAddSeparator: (entry: ModListEntryDto) => void;
  onRenameGroup: (entryId: string, name: string) => void;
  onRenameSeparator: (entryId: string, title: string) => void;
  onSelectChild: (child: ModListGroupChildDto) => void;
  onDoubleClickChild: (groupId: string, childId: string) => void;
  onRemoveChild: (groupId: string, childId: string) => void;
  onOpenModFolder: (sourceKey: string) => void;
  onOpenSteamWorkshopPage: (sourceKey: string, target: SteamWorkshopOpenTarget) => void;
  onToggleModTag: (identities: ModIdentityDto[], tagId: string) => void;
  onCreateTag: (name: string, color: string | null) => void;
  onRenameTag: (tagId: string, name: string) => void;
  onSetTagColor: (tagId: string, color: string | null) => void;
  onDeleteTag: (tagId: string) => void;
  onReorderModTags: (identity: ModIdentityDto, tagIds: string[]) => void;
};

export function ActiveModsPanel(props: ActiveModsPanelProps) {
  const { t } = useTranslation();
  const search = useListSearch(props.rows, props.search, props.mode);
  return (
    <DroppablePanel
      id={ACTIVE_DROP_ID}
      title={t('order.activeModListTitle')}
      count={props.count}
      contentRef={search.contentRef}
      highlightDrop={!search.filtering}
      titleAction={
        <ListSearchControls
          mode={props.mode}
          navigation={search.navigation}
          onModeChange={(mode) => {
            search.resetCursor();
            props.onModeChange(mode);
          }}
        />
      }
      actions={
        <ListSearchInput
          value={props.search}
          onValueChange={(value) => {
            search.resetCursor();
            props.onSearchChange(value);
          }}
          label={t('order.searchActive')}
          navigation={search.navigation}
        />
      }
    >
      <ActiveRows {...props} rowSearchProps={search.rowSearchProps} />
    </DroppablePanel>
  );
}

function ActiveRows({
  rowSearchProps,
  ...props
}: ActiveModsPanelProps & { rowSearchProps: ReturnType<typeof useListSearch>['rowSearchProps'] }) {
  const renderRow = (index: number) => {
    const row = props.rows[index];
    return renderActiveRow(row, props, rowSearchProps(row), {
      previousRowId: props.rows[index - 1]?.id,
      nextRowId: props.rows[index + 1]?.id,
    });
  };
  const rows: ReactNode[] = [];
  for (let index = 0; index < props.rows.length; index++) {
    const row = props.rows[index];
    if (row.kind !== 'entry' || row.entry.kind !== 'group') {
      rows.push(renderRow(index));
      continue;
    }

    const groupRows = [renderRow(index)];
    let child = props.rows[index + 1];
    while (child?.kind === 'child' && child.groupId === row.entry.id) {
      index++;
      groupRows.push(renderRow(index));
      child = props.rows[index + 1];
    }

    rows.push(
      <div key={row.id} className="relative">
        {groupRows}
        <GroupDropIndicator groupId={row.entry.id} store={props.dropIndicatorStore} />
      </div>,
    );
  }
  return rows;
}

function renderActiveRow(
  row: ActiveRenderRow,
  props: ActiveModsPanelProps,
  search: RowSearchProps,
  neighbors: DropRowNeighbors,
) {
  return row.kind === 'entry' ? (
    <ActiveEntryRow
      key={row.id}
      entry={row.entry}
      {...search}
      {...neighbors}
      aliases={props.aliases}
      tagDefs={props.tagDefs}
      modTags={props.modTags}
      tagTargetIdentities={tagTargetsForEntry(row.entry, props.selectedTagIdentities)}
      modByPackageId={props.modByPackageId}
      diagnostics={props.diagnosticsForTarget({ kind: 'entry', entry: row.entry })}
      diagnosticNavigation={props.diagnosticNavigation}
      selected={row.entry.kind === 'mod' && props.selectedEntryIds.has(row.entry.id)}
      canCreateGroup={props.canCreateGroup}
      dropIndicatorStore={props.dropIndicatorStore}
      onWarmFileInfo={props.onWarmFileInfo}
      onSelect={props.onSelectEntry}
      onContextOpen={props.onContextOpen}
      onRemove={props.onRemove}
      onDoubleClick={props.onDoubleClickEntry}
      onUngroup={props.onUngroup}
      onCreateGroup={props.onCreateGroup}
      onEditAlias={props.onEditAlias}
      onAddSeparator={props.onAddSeparator}
      onRenameGroup={props.onRenameGroup}
      onRenameSeparator={props.onRenameSeparator}
      onOpenModFolder={props.onOpenModFolder}
      onOpenSteamWorkshopPage={props.onOpenSteamWorkshopPage}
      onToggleModTag={props.onToggleModTag}
      onCreateTag={props.onCreateTag}
      onRenameTag={props.onRenameTag}
      onSetTagColor={props.onSetTagColor}
      onDeleteTag={props.onDeleteTag}
      onReorderModTags={props.onReorderModTags}
    />
  ) : (
    <GroupChildRow
      key={row.id}
      groupId={row.groupId}
      child={row.child}
      {...search}
      {...neighbors}
      aliases={props.aliases}
      tagDefs={props.tagDefs}
      modTags={props.modTags}
      modByPackageId={props.modByPackageId}
      diagnostics={props.diagnosticsForTarget({ kind: 'mod', identity: row.child.identity })}
      diagnosticNavigation={props.diagnosticNavigation}
      dropIndicatorStore={props.dropIndicatorStore}
      onWarmFileInfo={props.onWarmFileInfo}
      onSelect={props.onSelectChild}
      onDoubleClick={props.onDoubleClickChild}
      onEditAlias={props.onEditAlias}
      onOpenModFolder={props.onOpenModFolder}
      onOpenSteamWorkshopPage={props.onOpenSteamWorkshopPage}
      onToggleModTag={props.onToggleModTag}
      onCreateTag={props.onCreateTag}
      onRenameTag={props.onRenameTag}
      onSetTagColor={props.onSetTagColor}
      onDeleteTag={props.onDeleteTag}
      onReorderModTags={props.onReorderModTags}
      onRemove={props.onRemoveChild}
    />
  );
}
