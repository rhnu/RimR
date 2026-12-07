import { useCallback, useSyncExternalStore } from 'react';
import type { DropPreview } from '@/features/order/model';

type IndicatorPreview = DropPreview & { offscreen?: boolean };

export type DropIndicatorStore = {
  getSnapshot: () => IndicatorPreview | null;
  set: (next: IndicatorPreview | null) => void;
  subscribe: (listener: () => void) => () => void;
};

export function createDropIndicatorStore(): DropIndicatorStore {
  let current: IndicatorPreview | null = null;
  const listeners = new Set<() => void>();

  return {
    getSnapshot: () => current,
    set: (next) => {
      if (sameDropIndicator(current, next)) return;
      current = next;
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

function sameDropIndicator(left: IndicatorPreview | null, right: IndicatorPreview | null): boolean {
  if (left === right) return true;
  if (left?.kind === 'line' && right?.kind === 'line') {
    return (
      left.rowId === right.rowId &&
      left.edge === right.edge &&
      left.scope === right.scope &&
      left.offscreen === right.offscreen
    );
  }
  if (left?.kind === 'blocked' && right?.kind === 'blocked') return true;
  if (left?.kind === 'original-groups' && right?.kind === 'original-groups') {
    return (
      left.groupIds.length === right.groupIds.length &&
      left.groupIds.every((id, index) => id === right.groupIds[index])
    );
  }
  return (
    left?.kind === 'group' &&
    right?.kind === 'group' &&
    left.groupId === right.groupId &&
    left.activateChild === right.activateChild
  );
}

export type DropRowNeighbors = {
  previousRowId?: string;
  nextRowId?: string;
};

export function useRowDropIndicator(
  store: DropIndicatorStore,
  rowId: string,
  { previousRowId, nextRowId }: DropRowNeighbors,
) {
  const getRowSnapshot = useCallback(() => {
    const indicator = store.getSnapshot();
    if (indicator?.kind !== 'line') return null;
    if (indicator.rowId === rowId) return indicator;
    const neighbor = indicator.edge === 'before' ? nextRowId : previousRowId;
    return indicator.rowId === neighbor ? indicator : null;
  }, [nextRowId, previousRowId, rowId, store]);
  return useSyncExternalStore(store.subscribe, getRowSnapshot, getRowSnapshot);
}

export function useGroupDropIndicator(store: DropIndicatorStore, groupId: string): boolean {
  const getGroupSnapshot = useCallback(() => {
    const indicator = store.getSnapshot();
    return indicator?.kind === 'original-groups'
      ? indicator.groupIds.includes(groupId)
      : indicator?.kind === 'group' && indicator.groupId === groupId;
  }, [groupId, store]);
  return useSyncExternalStore(store.subscribe, getGroupSnapshot, getGroupSnapshot);
}

export function useDropOverlayCue(store: DropIndicatorStore) {
  const getCueSnapshot = useCallback(() => {
    const indicator = store.getSnapshot();
    if (indicator?.kind === 'blocked') return 'blocked';
    if (indicator?.kind === 'original-groups') return 'activate-children';
    if (indicator?.kind === 'group' && indicator.activateChild) return 'activate-child';
    if (indicator?.kind === 'line' && indicator.offscreen) return indicator.edge;
    return null;
  }, [store]);
  return useSyncExternalStore(store.subscribe, getCueSnapshot, getCueSnapshot);
}
