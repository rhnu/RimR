import { cn } from '@/lib/utils';
import {
  useGroupDropIndicator,
  useRowDropIndicator,
  type DropIndicatorStore,
} from '@/features/order/hooks/drop-indicator-store';

export function RowDropIndicator({ rowId, store }: { rowId: string; store: DropIndicatorStore }) {
  const indicator = useRowDropIndicator(store, rowId);
  if (!indicator) return null;
  const { edge, scope } = indicator;
  return (
    <span
      aria-hidden
      className={cn(
        'pointer-events-none absolute z-10 h-0.5 bg-primary',
        edge === 'before' ? 'top-0.5' : 'bottom-0.5',
        scope === 'group' && 'right-2 w-9',
        scope === 'list' && 'right-2 w-5',
        scope === 'child' && 'right-6 w-5',
      )}
    >
      <span
        className={cn(
          'absolute right-0 border-x-[3px] border-x-transparent',
          edge === 'before'
            ? 'top-full border-t-[4px] border-t-primary'
            : 'bottom-full border-b-[4px] border-b-primary',
        )}
      />
    </span>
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
