import { memo } from 'react';
import { cn } from '@/lib/utils';
import { entrySortableId } from '@/features/order/dnd-ids';
import { useDragDropNode } from '@/features/order/hooks/use-drag-drop-node';
import { TagColorBar } from '@/components/mod/tags/tag-color-bar';
import { colorsForIdentity } from '@/domain/mods/tags';
import { confirmedSource, identityForMod, resolveInstalledMod } from '@/domain/mods/identity';
import { ActiveEntryContent } from '@/features/order/ui/rows/active-entry-content';
import { ActiveEntryMenu } from '@/features/order/ui/rows/active-entry-menu';
import { DiagnosticIcon } from '@/features/order/ui/rows/diagnostic-icon';
import { DropRowContent } from '@/features/order/ui/rows/drop-indicator';
import type { ActiveEntryRowProps } from '@/features/order/ui/rows/row-types';
import { OrderRowMenu } from '../order-row-menu';
import { ListSearchRowIndicator } from '../list-search';

export const ActiveEntryRow = memo(function ActiveEntryRow({
  entry,
  aliases,
  modByPackageId,
  diagnostics,
  rowMenu,
  tagDefs,
  modTags,
  selected,
  searchState,
  searchPosition,
  onContextOpen,
  onWarmFileInfo,
  onDoubleClick,
  dropIndicatorStore,
  previousRowId,
  nextRowId,
  ...menuAndContentProps
}: ActiveEntryRowProps) {
  const rowId = entrySortableId(entry.id);
  const dragDrop = useDragDropNode(rowId);
  const mod =
    entry.kind === 'mod' ? resolveInstalledMod(entry.identity, modByPackageId) : undefined;
  return (
    <OrderRowMenu
      target={{ kind: 'entry', entry }}
      actions={rowMenu}
      onOpen={() => onContextOpen(entry)}
      trigger={
        <div
          ref={dragDrop.setNodeRef}
          onPointerEnter={() => onWarmFileInfo(confirmedSource(mod)?.sourceKey)}
          onDoubleClick={() => onDoubleClick(entry)}
          data-order-drop-row={rowId}
          data-search-current={searchState === 'current' || undefined}
          className={rowClassName(selected, dragDrop.isDragging)}
          {...dragDrop.attributes}
          {...dragDrop.listeners}
        >
          {entry.kind === 'mod' && (
            <TagColorBar
              colors={colorsForIdentity(
                modTags,
                tagDefs,
                mod ? identityForMod(mod) : entry.identity,
              )}
            />
          )}
          <DropRowContent
            rowId={rowId}
            store={dropIndicatorStore}
            previousRowId={previousRowId}
            nextRowId={nextRowId}
            className="h-7 px-2"
          >
            <ActiveEntryContent
              entry={entry}
              aliases={aliases}
              mod={mod}
              modByPackageId={modByPackageId}
              searchState={searchState}
              onWarmFileInfo={onWarmFileInfo}
              onSelect={menuAndContentProps.onSelect}
            />
            <DiagnosticIcon items={diagnostics} />
            <ListSearchRowIndicator searchState={searchState} searchPosition={searchPosition} />
          </DropRowContent>
        </div>
      }
    >
      <ActiveEntryMenu
        entry={entry}
        mod={mod}
        tagDefs={tagDefs}
        modTags={modTags}
        {...menuAndContentProps}
      />
    </OrderRowMenu>
  );
});

function rowClassName(selected: boolean, isDragging: boolean): string {
  return cn(
    'relative border-b border-border bg-background select-none',
    selected && 'bg-accent',
    isDragging && 'opacity-40',
  );
}
