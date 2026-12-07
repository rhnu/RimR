import { memo } from 'react';
import { ModTypeIcon } from '@/components/mod/mod-type-icon';
import { cn } from '@/lib/utils';
import {
  confirmedSource,
  identityForMod,
  labelForIdentity,
  resolveInstalledMod,
} from '@/domain/mods/identity';
import { childSortableId } from '@/features/order/dnd-ids';
import { useDragDropNode } from '@/features/order/hooks/use-drag-drop-node';
import { TagColorBar } from '@/components/mod/tags/tag-color-bar';
import { colorsForIdentity } from '@/domain/mods/tags';
import { DiagnosticIcon } from '@/features/order/ui/rows/diagnostic-icon';
import { DropRowContent } from '@/features/order/ui/rows/drop-indicator';
import { GroupChildMenu } from '@/features/order/ui/rows/group-child-menu';
import type { GroupChildRowProps } from '@/features/order/ui/rows/row-types';
import { OrderRowMenu } from '../order-row-menu';
import { ModLoadSource } from './mod-load-source';
import { ListSearchRowIndicator, ListSearchRowName } from '../list-search';

export const GroupChildRow = memo(function GroupChildRow({
  groupId,
  child,
  aliases,
  modByPackageId,
  tagDefs,
  modTags,
  diagnostics,
  rowMenu,
  searchState,
  searchPosition,
  onWarmFileInfo,
  onSelect,
  onDoubleClick,
  dropIndicatorStore,
  previousRowId,
  nextRowId,
  ...menuActions
}: GroupChildRowProps) {
  const rowId = childSortableId(groupId, child.id);
  const dragDrop = useDragDropNode(rowId);
  const mod = resolveInstalledMod(child.identity, modByPackageId);
  return (
    <OrderRowMenu
      target={{ kind: 'mod', identity: child.identity }}
      actions={rowMenu}
      trigger={
        <div
          ref={dragDrop.setNodeRef}
          onPointerEnter={() => onWarmFileInfo(confirmedSource(mod)?.sourceKey)}
          onDoubleClick={() => onDoubleClick(groupId, child.id)}
          data-order-drop-row={rowId}
          data-search-current={searchState === 'current' || undefined}
          className={rowClassName(dragDrop.isDragging)}
          {...dragDrop.attributes}
          {...dragDrop.listeners}
        >
          <TagColorBar
            colors={colorsForIdentity(modTags, tagDefs, mod ? identityForMod(mod) : child.identity)}
          />
          <DropRowContent
            rowId={rowId}
            store={dropIndicatorStore}
            previousRowId={previousRowId}
            nextRowId={nextRowId}
            className="h-full pr-2 pl-8"
          >
            <ModTypeIcon hasAssemblies={mod?.hasAssemblies ?? false} sourceKind={mod?.sourceKind} />
            <button
              type="button"
              className="h-full min-w-0 flex-1 truncate text-left text-sm"
              onPointerDown={() => onWarmFileInfo(confirmedSource(mod)?.sourceKey, true)}
              onFocus={() => onWarmFileInfo(confirmedSource(mod)?.sourceKey, true)}
              onClick={() => onSelect(child)}
            >
              <ListSearchRowName state={searchState}>
                {labelForIdentity(child.identity, aliases, modByPackageId)}
              </ListSearchRowName>
              <ModLoadSource mod={mod} />
            </button>
            <DiagnosticIcon items={diagnostics} />
            <ListSearchRowIndicator searchState={searchState} searchPosition={searchPosition} />
          </DropRowContent>
        </div>
      }
    >
      <GroupChildMenu
        identity={child.identity}
        mod={mod}
        groupId={groupId}
        childId={child.id}
        tagDefs={tagDefs}
        modTags={modTags}
        {...menuActions}
      />
    </OrderRowMenu>
  );
});

function rowClassName(isDragging: boolean): string {
  return cn('relative h-6 select-none border-b border-border', isDragging && 'opacity-40');
}
