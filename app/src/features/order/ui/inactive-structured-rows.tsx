import type { OrderRowMenuActions } from './order-row-menu';
import { useTranslation } from 'react-i18next';
import { Layers } from 'lucide-react';
import type {
  DisplayAliasDto,
  ModIdentityDto,
  ModListEntryDto,
  ModMetadataDto,
  ModTagBindingDto,
  SteamWorkshopOpenTarget,
  TagDefDto,
} from '@/commands';
import { ModTypeIcon } from '@/components/mod/mod-type-icon';
import {
  InactiveChildMenu,
  InactiveEntryMenu,
} from '@/features/order/ui/inactive-structured-menus';
import type { InactiveRenderRow } from '@/features/order/model';
import {
  confirmedSource,
  identityForMod,
  labelForIdentity,
  resolveInstalledMod,
} from '@/domain/mods/identity';
import { TagColorBar } from '@/components/mod/tags/tag-color-bar';
import { colorsForIdentity } from '@/domain/mods/tags';
import { InactiveRowButton } from './rows/inactive-row-button';
import { ModLoadSource } from './rows/mod-load-source';
import type { InactiveRowSelectionProps } from './rows/row-types';
import { ListSearchRowName, type RowSearchProps } from './list-search';

type TagRowProps = {
  rowMenu: OrderRowMenuActions;
  tagDefs: TagDefDto[];
  modTags: ModTagBindingDto[];
  tagTargetIdentities?: ModIdentityDto[];
  onToggleModTag: (identities: ModIdentityDto[], tagId: string) => void;
  onCreateTag: (name: string, color: string | null) => void;
  onRenameTag: (tagId: string, name: string) => void;
  onSetTagColor: (tagId: string, color: string | null) => void;
  onDeleteTag: (tagId: string) => void;
  onReorderModTags: (identity: ModIdentityDto, tagIds: string[]) => void;
};

type InactiveEntryRowProps = {
  row: Extract<InactiveRenderRow, { kind: 'entry' }>;
  aliases: DisplayAliasDto[];
  modByPackageId: Map<string, ModMetadataDto>;
  onWarmFileInfo: (sourceKey: string | null | undefined, immediate?: boolean) => void;
  onRenameGroup: (entryId: string, name: string) => void;
  onAddActive: (entryId: string) => void;
  onEditAlias: (identity: ModIdentityDto) => void;
  onOpenModFolder: (sourceKey: string) => void;
  onOpenSteamWorkshopPage: (sourceKey: string, target: SteamWorkshopOpenTarget) => void;
} & TagRowProps &
  InactiveRowSelectionProps &
  RowSearchProps;

export function InactiveEntryRow({
  row,
  rowMenu,
  aliases,
  tagDefs,
  modTags,
  tagTargetIdentities,
  searchState,
  searchPosition,
  modByPackageId,
  onWarmFileInfo,
  selected,
  onSelect,
  onContextOpen,
  onRenameGroup,
  onAddActive,
  onDoubleClick,
  ...menuActions
}: InactiveEntryRowProps) {
  const { t } = useTranslation();
  const mod =
    row.entry.kind === 'mod' ? resolveInstalledMod(row.entry.identity, modByPackageId) : undefined;
  return (
    <InactiveRowButton
      rowId={row.id}
      target={{ kind: 'entry', entry: row.entry }}
      rowMenu={rowMenu}
      selectable={row.entry.kind === 'mod'}
      missing={row.missing}
      sourceKey={confirmedSource(mod)?.sourceKey}
      onWarmFileInfo={onWarmFileInfo}
      searchState={searchState}
      searchPosition={searchPosition}
      selected={selected}
      onSelect={onSelect}
      onContextOpen={onContextOpen}
      onDoubleClick={onDoubleClick}
      menuItems={
        <InactiveEntryMenu
          {...menuActions}
          entry={row.entry}
          mod={mod}
          onRenameGroup={onRenameGroup}
          onAddActive={onAddActive}
          tagDefs={tagDefs}
          modTags={modTags}
          tagTargetIdentities={tagTargetIdentities}
        />
      }
    >
      {row.entry.kind === 'mod' && (
        <TagColorBar
          colors={colorsForIdentity(
            modTags,
            tagDefs,
            mod ? identityForMod(mod) : row.entry.identity,
          )}
        />
      )}
      <InactiveEntryIcon entry={row.entry} mod={mod} />
      <span className="min-w-0 flex-1 truncate font-medium">
        <ListSearchRowName state={searchState}>
          {inactiveEntryLabel(row.entry, aliases, modByPackageId)}
        </ListSearchRowName>
        <ModLoadSource mod={mod} />
        {row.missing && <span className="ml-2 text-xs text-destructive">{t('order.missing')}</span>}
      </span>
    </InactiveRowButton>
  );
}

type InactiveChildRowProps = {
  row: Extract<InactiveRenderRow, { kind: 'child' }>;
  aliases: DisplayAliasDto[];
  modByPackageId: Map<string, ModMetadataDto>;
  onWarmFileInfo: (sourceKey: string | null | undefined, immediate?: boolean) => void;
  onAddActive: (groupId: string, childId: string) => void;
  onEditAlias: (identity: ModIdentityDto) => void;
  onOpenModFolder: (sourceKey: string) => void;
  onOpenSteamWorkshopPage: (sourceKey: string, target: SteamWorkshopOpenTarget) => void;
} & TagRowProps &
  InactiveRowSelectionProps &
  RowSearchProps;

export function InactiveChildRow({
  row,
  rowMenu,
  aliases,
  tagDefs,
  modTags,
  tagTargetIdentities,
  searchState,
  searchPosition,
  modByPackageId,
  onWarmFileInfo,
  selected,
  onSelect,
  onContextOpen,
  onAddActive,
  onDoubleClick,
  onEditAlias,
  ...menuActions
}: InactiveChildRowProps) {
  const { t } = useTranslation();
  const mod = resolveInstalledMod(row.child.identity, modByPackageId);
  return (
    <InactiveRowButton
      rowId={row.id}
      target={{ kind: 'mod', identity: row.child.identity }}
      rowMenu={rowMenu}
      childRow
      missing={row.missing}
      sourceKey={confirmedSource(mod)?.sourceKey}
      onWarmFileInfo={onWarmFileInfo}
      searchState={searchState}
      searchPosition={searchPosition}
      selected={selected}
      onSelect={onSelect}
      onContextOpen={onContextOpen}
      onDoubleClick={onDoubleClick}
      menuItems={
        <InactiveChildMenu
          {...menuActions}
          row={row}
          mod={mod}
          onAddActive={onAddActive}
          onEditAlias={onEditAlias}
          tagDefs={tagDefs}
          modTags={modTags}
          tagTargetIdentities={tagTargetIdentities}
        />
      }
    >
      <TagColorBar
        colors={colorsForIdentity(modTags, tagDefs, mod ? identityForMod(mod) : row.child.identity)}
      />
      <ModTypeIcon hasAssemblies={mod?.hasAssemblies ?? false} sourceKind={mod?.sourceKind} />
      <span className="min-w-0 flex-1 truncate">
        <ListSearchRowName state={searchState}>
          {labelForIdentity(row.child.identity, aliases, modByPackageId)}
        </ListSearchRowName>
        <ModLoadSource mod={mod} />
        {row.missing && <span className="ml-2 text-xs text-destructive">{t('order.missing')}</span>}
      </span>
    </InactiveRowButton>
  );
}

function InactiveEntryIcon({
  entry,
  mod,
}: {
  entry: ModListEntryDto;
  mod: ModMetadataDto | undefined;
}) {
  if (entry.kind === 'group') return <Layers className="size-4 text-muted-foreground" />;
  if (entry.kind === 'mod') {
    return <ModTypeIcon hasAssemblies={mod?.hasAssemblies ?? false} sourceKind={mod?.sourceKind} />;
  }
  return null;
}

function inactiveEntryLabel(
  entry: ModListEntryDto,
  aliases: DisplayAliasDto[],
  modByPackageId: Map<string, ModMetadataDto>,
): string {
  if (entry.kind === 'group') return entry.name;
  if (entry.kind === 'mod') return labelForIdentity(entry.identity, aliases, modByPackageId);
  return entry.title;
}
