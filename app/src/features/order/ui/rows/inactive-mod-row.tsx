import type { OrderRowMenuActions } from '../order-row-menu';
import { DiagnosticIcon } from './diagnostic-icon';
import type { DiagnosticItem } from '@/domain/diagnostics/suppression';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { Layers, Pencil, Plus } from 'lucide-react';
import type {
  ModIdentityDto,
  ModMetadataDto,
  ModTagBindingDto,
  SteamWorkshopOpenTarget,
  TagDefDto,
} from '@/commands';
import { ContextMenuItem } from '@/components/ui/context-menu';
import { ModTypeIcon } from '@/components/mod/mod-type-icon';
import { OpenModActionsMenuItems } from '@/features/order/ui/open-mod-actions-menu-items';
import { TagColorBar } from '@/components/mod/tags/tag-color-bar';
import { TagMenuItems } from '@/components/mod/tags/tag-menu-items';
import { colorsForIdentity, tagIdsForIdentities } from '@/domain/mods/tags';
import { identityForMod } from '@/domain/mods/identity';
import type { InactiveRowSelectionProps, WarmFileInfo } from '@/features/order/ui/rows/row-types';
import { ModLoadSource } from './mod-load-source';
import { ListSearchRowName, type RowSearchProps } from '../list-search';
import { InactiveRowButton } from './inactive-row-button';

type InactiveModRowProps = RowSearchProps &
  InactiveRowSelectionProps & {
    rowId: string;
    diagnostics: DiagnosticItem[];
    rowMenu: OrderRowMenuActions;
    mod: ModMetadataDto;
    label: string;
    tagDefs: TagDefDto[];
    modTags: ModTagBindingDto[];
    tagTargetIdentities: ModIdentityDto[];
    onAdd: (mod: ModMetadataDto) => void;
    canAdd: boolean;
    canCreateGroup: boolean;
    onCreateGroup: () => void;
    onEditAlias: (mod: ModMetadataDto) => void;
    onOpenModFolder: (sourceKey: string) => void;
    onOpenSteamWorkshopPage: (sourceKey: string, target: SteamWorkshopOpenTarget) => void;
    onToggleModTag: (identities: ModIdentityDto[], tagId: string) => void;
    onCreateTag: (name: string, color: string | null) => void;
    onRenameTag: (tagId: string, name: string) => void;
    onSetTagColor: (tagId: string, color: string | null) => void;
    onDeleteTag: (tagId: string) => void;
    onReorderModTags: (identity: ModIdentityDto, tagIds: string[]) => void;
    onWarmFileInfo: WarmFileInfo;
  };

export const InactiveModRow = memo(function InactiveModRow({
  rowId,
  mod,
  diagnostics,
  rowMenu,
  label,
  tagDefs,
  modTags,
  tagTargetIdentities,
  selected,
  searchState,
  searchPosition,
  onSelect,
  onContextOpen,
  onAdd,
  canAdd,
  canCreateGroup,
  onCreateGroup,
  onWarmFileInfo,
  onDoubleClick,
  ...menuActions
}: InactiveModRowProps) {
  return (
    <InactiveRowButton
      rowId={rowId}
      target={{ kind: 'catalog', mod }}
      rowMenu={rowMenu}
      sourceKey={mod.sourceKey}
      onWarmFileInfo={onWarmFileInfo}
      searchState={searchState}
      searchPosition={searchPosition}
      selected={selected}
      onSelect={onSelect}
      onContextOpen={onContextOpen}
      onDoubleClick={onDoubleClick}
      menuItems={
        <InactiveModContextMenu
          {...menuActions}
          mod={mod}
          tagDefs={tagDefs}
          modTags={modTags}
          tagTargetIdentities={tagTargetIdentities}
          canAdd={canAdd}
          canCreateGroup={canCreateGroup}
          onAdd={onAdd}
          onCreateGroup={onCreateGroup}
        />
      }
    >
      <TagColorBar colors={colorsForIdentity(modTags, tagDefs, identityForMod(mod))} />
      <ModTypeIcon hasAssemblies={mod.hasAssemblies} sourceKind={mod.sourceKind} />
      <span className="min-w-0 flex-1 truncate font-medium">
        <ListSearchRowName state={searchState}>{label}</ListSearchRowName>
        <ModLoadSource mod={mod} />
      </span>
      <DiagnosticIcon items={diagnostics} />
    </InactiveRowButton>
  );
});

function InactiveModContextMenu({
  mod,
  tagDefs,
  modTags,
  tagTargetIdentities,
  canAdd,
  canCreateGroup,
  onAdd,
  onCreateGroup,
  onEditAlias,
  onOpenModFolder,
  onOpenSteamWorkshopPage,
  onToggleModTag,
  onCreateTag,
  onRenameTag,
  onSetTagColor,
  onDeleteTag,
  onReorderModTags,
}: Pick<
  InactiveModRowProps,
  | 'mod'
  | 'tagDefs'
  | 'modTags'
  | 'tagTargetIdentities'
  | 'canAdd'
  | 'canCreateGroup'
  | 'onAdd'
  | 'onCreateGroup'
  | 'onEditAlias'
  | 'onOpenModFolder'
  | 'onOpenSteamWorkshopPage'
  | 'onToggleModTag'
  | 'onCreateTag'
  | 'onRenameTag'
  | 'onSetTagColor'
  | 'onDeleteTag'
  | 'onReorderModTags'
>) {
  const { t } = useTranslation();
  const identity = identityForMod(mod);
  const targetIdentities = tagTargetIdentities.length > 0 ? tagTargetIdentities : [identity];
  return (
    <>
      <ContextMenuItem disabled={!canAdd} onSelect={() => onAdd(mod)}>
        <Plus className="size-4" />
        {t('order.context.addToActive')}
      </ContextMenuItem>
      <ContextMenuItem disabled={!canCreateGroup} onSelect={onCreateGroup}>
        <Layers className="size-4" />
        {t('order.context.createGroup')}
      </ContextMenuItem>
      <OpenModActionsMenuItems
        mod={mod}
        onOpenModFolder={onOpenModFolder}
        onOpenSteamWorkshopPage={onOpenSteamWorkshopPage}
      />
      <ContextMenuItem onSelect={() => onEditAlias(mod)}>
        <Pencil className="size-4" />
        {t('order.context.editAlias')}
      </ContextMenuItem>
      <TagMenuItems
        identity={identity}
        tagDefs={tagDefs}
        boundTagIds={tagIdsForIdentities(modTags, targetIdentities)}
        onToggleTag={(tagId) => onToggleModTag(targetIdentities, tagId)}
        onCreateTag={onCreateTag}
        onRenameTag={onRenameTag}
        onSetTagColor={onSetTagColor}
        onDeleteTag={onDeleteTag}
        onReorderModTags={onReorderModTags}
      />
    </>
  );
}
