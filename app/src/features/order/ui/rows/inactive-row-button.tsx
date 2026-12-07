import { useDraggable } from '@dnd-kit/core';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import type { OrderRowTarget } from '../../types';
import { ListSearchRowIndicator, type RowSearchProps } from '../list-search';
import { OrderRowMenu, type OrderRowMenuActions } from '../order-row-menu';
import type { InactiveRowSelectionProps, WarmFileInfo } from './row-types';

type InactiveRowButtonProps = InactiveRowSelectionProps &
  RowSearchProps & {
    rowId: string;
    target: OrderRowTarget;
    rowMenu: OrderRowMenuActions;
    menuItems: ReactNode;
    children: ReactNode;
    sourceKey: string | null | undefined;
    onWarmFileInfo: WarmFileInfo;
    selectable?: boolean;
    missing?: boolean;
    childRow?: boolean;
  };

export function InactiveRowButton({
  rowId,
  target,
  rowMenu,
  menuItems,
  children,
  sourceKey,
  onWarmFileInfo,
  selectable = true,
  missing,
  childRow,
  searchState,
  searchPosition,
  selected,
  onSelect,
  onContextOpen,
  onDoubleClick,
}: InactiveRowButtonProps) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: rowId });
  return (
    <OrderRowMenu
      rowId={rowId}
      target={target}
      actions={rowMenu}
      onOpen={onContextOpen}
      trigger={
        <button
          {...attributes}
          {...listeners}
          type="button"
          ref={setNodeRef}
          aria-pressed={selectable ? selected : undefined}
          onPointerEnter={() => onWarmFileInfo(sourceKey)}
          onPointerDown={(event) => {
            onWarmFileInfo(sourceKey, true);
            listeners?.onPointerDown?.(event);
          }}
          onFocus={() => onWarmFileInfo(sourceKey, true)}
          onKeyDown={(event) => {
            // Enter activates the button and Space starts keyboard dragging.
            if (event.key !== 'Enter') listeners?.onKeyDown?.(event);
          }}
          onClick={onSelect}
          onDoubleClick={onDoubleClick}
          data-search-current={searchState === 'current' || undefined}
          className={cn(
            'relative flex w-full select-none items-center gap-2 border-b border-border px-2 text-left text-sm focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring',
            childRow ? 'h-6 pl-8' : 'h-7',
            missing && 'text-muted-foreground',
            selected && 'bg-accent',
            isDragging && 'opacity-40',
            !selected && !isDragging && 'hover:bg-accent/50',
          )}
        >
          {children}
          <ListSearchRowIndicator searchState={searchState} searchPosition={searchPosition} />
        </button>
      }
    >
      {menuItems}
    </OrderRowMenu>
  );
}
