import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { DragEndEvent, DragMoveEvent, DragOverEvent, DragStartEvent } from '@dnd-kit/core';
import type { ModListDto } from '@/commands';
import type { ModListAction } from '@/domain/mod-list/types';
import { resolveOrderDrop, type DropHit } from '../model/drag-actions';
import {
  dragOverlayForSource,
  type DragOverlayLabels,
  type DragOverlayState,
} from '../model/drag-overlay';
import { resolveDragSource, type DragSelection, type DragSource } from '../model/drag-source';
import type { ActiveRenderRow } from '../model/selectors';
import {
  filteredOrderCollisionDetection,
  filteredPointerHit,
  groupEdgeOutsideViewport,
  orderCollisionDetection,
  rectCenter,
} from '../workspace-constants';
import type { OrderDrag } from '../workspace/workspace-types';
import { createDropIndicatorStore, type DropIndicatorStore } from './drop-indicator-store';

type OrderDragInput = DragSelection &
  DragOverlayLabels & {
    draft: ModListDto;
    activeRows: readonly ActiveRenderRow[];
    activeFilter: boolean;
    applyDraft: (action: ModListAction) => void;
  };

type DragSession = {
  draft: ModListDto;
  catalog: DragSelection['modByCatalogKey'];
  source: DragSource | null;
  pointerId: number | undefined;
  keyboardPoint: { x: number; y: number } | null;
  filtered: boolean;
  drop: ReturnType<typeof resolveOrderDrop>;
};

type PointerPosition = { id: number; x: number; y: number };
type DropEvent = DragMoveEvent | DragOverEvent | DragEndEvent;

export function useOrderDrag(input: OrderDragInput): OrderDrag {
  const { draft, applyDraft, activeRows, activeFilter, modByCatalogKey } = input;
  const lastVisibleRowId = activeRows[activeRows.length - 1]?.id;
  const [dragOverlay, setDragOverlay] = useState<DragOverlayState | null>(null);
  const session = useRef<DragSession | null>(null);
  const indicatorStore = useRef<DropIndicatorStore | null>(null);
  indicatorStore.current ??= createDropIndicatorStore();
  const dropIndicatorStore = indicatorStore.current;

  function refreshFilteredPreview(): void {
    if (session.current?.filtered) refreshPreview();
  }
  const pointer = useDragPointer(refreshFilteredPreview);
  const updateAfterRowsChange = useEffectEvent(refreshFilteredPreview);
  useEffect(() => {
    updateAfterRowsChange();
  }, [activeRows, activeFilter, draft.id, draft.entries, modByCatalogKey]);

  function handleDragStart(event: DragStartEvent): void {
    const source = resolveDragSource(String(event.active.id), draft, input);
    const pointerId =
      event.activatorEvent instanceof PointerEvent ? event.activatorEvent.pointerId : undefined;
    session.current = {
      draft,
      catalog: modByCatalogKey,
      source,
      pointerId,
      keyboardPoint: null,
      filtered: activeFilter,
      drop: null,
    };
    setDragOverlay(dragOverlayForSource(source, input));
    refreshPreview();
  }

  function refreshPreview(event?: DropEvent): void {
    const started = session.current;
    const drop = resolveCurrentDrop(started, input, pointer.current, event);
    if (started) started.drop = drop;
    showDropPreview(dropIndicatorStore, drop?.preview ?? null);
  }

  function handleDragMove(event: DragMoveEvent | DragOverEvent): void {
    const started = session.current;
    if (!started?.filtered || started.pointerId === undefined) refreshPreview(event);
  }

  function handleDragEnd(event: DragEndEvent): void {
    const started = session.current;
    const finalDrop = resolveCurrentDrop(started, input, pointer.current, event);
    const samePlacement =
      finalDrop?.targetId === started?.drop?.targetId && finalDrop?.edge === started?.drop?.edge;
    clearDrag();
    if (finalDrop && (!started?.filtered || samePlacement)) applyDraft(finalDrop.action);
  }

  function clearDrag(): void {
    session.current = null;
    setDragOverlay(null);
    dropIndicatorStore.set(null);
  }

  return {
    dragOverlay,
    dropIndicatorStore,
    collisionDetection: activeFilter
      ? (args) => filteredOrderCollisionDetection(args, lastVisibleRowId)
      : orderCollisionDetection,
    handleDragStart,
    handleDragMove,
    handleDragOver: handleDragMove,
    handleDragEnd,
    handleDragCancel: clearDrag,
  };
}

function useDragPointer(onMoveOrScroll: () => void) {
  const pointer = useRef<PointerPosition | null>(null);
  const refresh = useEffectEvent(onMoveOrScroll);
  useEffect(() => {
    function trackPointer(event: PointerEvent): void {
      if (!event.isPrimary) return;
      pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
      if (event.type === 'pointermove') refresh();
    }
    function trackScroll(): void {
      refresh();
    }
    // Capture the release coordinates before the dnd-kit sensor ends the drag.
    document.addEventListener('pointerdown', trackPointer, true);
    document.addEventListener('pointermove', trackPointer, true);
    document.addEventListener('pointerup', trackPointer, true);
    document.addEventListener('scroll', trackScroll, { capture: true, passive: true });
    return () => {
      document.removeEventListener('pointerdown', trackPointer, true);
      document.removeEventListener('pointermove', trackPointer, true);
      document.removeEventListener('pointerup', trackPointer, true);
      document.removeEventListener('scroll', trackScroll, true);
    };
  }, []);
  return pointer;
}

function resolveCurrentDrop(
  started: DragSession | null,
  { draft, activeRows, activeFilter, modByCatalogKey }: OrderDragInput,
  pointer: PointerPosition | null,
  event?: DropEvent,
) {
  if (
    !started?.source ||
    started.draft.id !== draft.id ||
    started.draft.entries !== draft.entries
  ) {
    return null;
  }
  if (started.filtered !== activeFilter) return null;
  if (started.source.kind === 'catalog' && started.catalog !== modByCatalogKey) return null;

  const currentPointer = pointer?.id === started.pointerId ? pointer : null;
  if (started.filtered && started.pointerId === undefined && event) {
    const rect = event.active.rect.current.translated ?? event.active.rect.current.initial;
    if (rect) started.keyboardPoint = rectCenter(rect);
  }
  const point = currentPointer ?? started.keyboardPoint;
  const pointerHit = point
    ? filteredPointerHit(point, activeRows[activeRows.length - 1]?.id)
    : null;
  const hit = started.filtered ? pointerHit : dndHit(pointerHit, event);
  return resolveOrderDrop(draft, started.source, hit, activeRows);
}

function dndHit(pointerHit: DropHit | null, event: DropEvent | undefined): DropHit | null {
  if (!event?.over) return null;
  const { active, over } = event;
  const targetId = String(over.id);
  if (pointerHit?.kind === 'row' && pointerHit.targetId === targetId) return pointerHit;
  // Keep dnd-kit's non-filtered collision fallbacks when the pointer is outside a row.
  const rect = active.rect.current.translated ?? over.rect;
  return { kind: 'row', targetId, rect: over.rect, pointerY: rectCenter(rect).y };
}

function showDropPreview(
  store: DropIndicatorStore,
  preview: NonNullable<DragSession['drop']>['preview'],
): void {
  const offscreen =
    preview?.kind === 'line' &&
    preview.scope === 'group' &&
    groupEdgeOutsideViewport(preview.rowId, preview.edge);
  store.set(offscreen ? { ...preview, offscreen } : preview);
}
