import type { ReactNode } from 'react';
import { Row } from '@/components/ui/layout';
import { cn } from '@/lib/utils';
import {
  useGroupDropIndicator,
  useRowDropIndicator,
  type DropIndicatorStore,
  type DropRowNeighbors,
} from '@/features/order/hooks/drop-indicator-store';

/** Moves the contents on either side of a gap while keeping both drop targets stationary. */
export function DropRowContent({
  rowId,
  store,
  previousRowId,
  nextRowId,
  className,
  children,
}: DropRowNeighbors & {
  rowId: string;
  store: DropIndicatorStore;
  className: string;
  children: ReactNode;
}) {
  const line = useRowDropIndicator(store, rowId, { previousRowId, nextRowId });
  const anchored = line?.rowId === rowId;
  const before = line?.edge === 'before';
  const belowLine = anchored ? before : line?.edge === 'after';
  return (
    <>
      {line && anchored && (
        <span
          aria-hidden
          className={cn(
            'pointer-events-none absolute right-0 z-20 h-1/2 border-primary from-primary/20 to-transparent',
            line.scope === 'child' ? 'left-8' : 'left-0',
            before ? 'border-t-2 bg-linear-to-b' : 'border-b-2 bg-linear-to-t',
            before && (previousRowId ? '-top-px' : 'top-0'),
            !before && (nextRowId ? '-bottom-0.5' : '-bottom-px'),
          )}
        />
      )}
      <Row className={cn(className, line && (belowLine ? 'pt-1' : 'pb-1'))}>{children}</Row>
    </>
  );
}

export function GroupDropIndicator({
  groupId,
  store,
}: {
  groupId: string;
  store: DropIndicatorStore;
}) {
  if (!useGroupDropIndicator(store, groupId)) return null;
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute inset-0 z-10 rounded-slight border-2 border-primary"
    />
  );
}
