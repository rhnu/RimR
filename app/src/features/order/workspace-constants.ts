import {
  closestCenter,
  pointerWithin,
  rectIntersection,
  type CollisionDetection,
} from '@dnd-kit/core';
import { ACTIVE_DROP_ID, INACTIVE_DROP_ID } from './dnd-ids';
import type { DropHit } from './model/drag-actions';

export const orderCollisionDetection: CollisionDetection = (args) => {
  const pointerCollisions = pointerWithin(args);
  if (pointerCollisions.length > 0) return pointerCollisions;
  const intersections = rectIntersection(args);
  return intersections.length > 0 ? intersections : closestCenter(args);
};

/** Hit-tests the scroll viewport so clipped rows and controls cannot become drop anchors. */
export function filteredPointerHit(
  pointer: { x: number; y: number },
  lastVisibleRowId: string | undefined,
): DropHit | null {
  const node = document.elementFromPoint(pointer.x, pointer.y);
  const panel = node?.closest<HTMLElement>('[data-order-drop-panel]');
  if (panel?.dataset.orderDropPanel === INACTIVE_DROP_ID) {
    return { kind: 'target', targetId: INACTIVE_DROP_ID };
  }
  if (panel?.dataset.orderDropPanel !== ACTIVE_DROP_ID) return null;
  const content = node?.closest<HTMLElement>('[data-order-drop-content]');
  if (!content) return null;
  const row = node?.closest<HTMLElement>('[data-order-drop-row]');
  const targetId = row?.dataset.orderDropRow;
  if (row && targetId) {
    return { kind: 'row', targetId, rect: row.getBoundingClientRect(), pointerY: pointer.y };
  }
  if (!lastVisibleRowId) return null;
  const tail = content.querySelector(dropRowSelector(lastVisibleRowId));
  return tail && pointer.y >= tail.getBoundingClientRect().bottom ? { kind: 'active-end' } : null;
}

export function filteredOrderCollisionDetection(
  args: Parameters<CollisionDetection>[0],
  lastVisibleRowId: string | undefined,
): ReturnType<CollisionDetection> {
  const point = args.pointerCoordinates ?? rectCenter(args.collisionRect);
  const hit = filteredPointerHit(point, lastVisibleRowId);
  if (!hit) return [];
  const id = hit.kind === 'active-end' ? ACTIVE_DROP_ID : hit.targetId;
  const droppableContainer = args.droppableContainers.find((candidate) => candidate.id === id);
  return droppableContainer ? [{ id, data: { droppableContainer, value: 0 } }] : [];
}

export function rectCenter(rect: { left: number; top: number; width: number; height: number }) {
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

export function groupEdgeOutsideViewport(rowId: string, edge: 'before' | 'after'): boolean {
  const row = document.querySelector(dropRowSelector(rowId));
  const viewport = row?.closest('[data-order-drop-content]');
  if (!row || !viewport) return false;
  const bounds = viewport.getBoundingClientRect();
  const rect = row.getBoundingClientRect();
  const y = edge === 'before' ? rect.top + 2 : rect.bottom - 2;
  return y < bounds.top || y > bounds.bottom;
}

function dropRowSelector(rowId: string): string {
  return `[data-order-drop-row="${CSS.escape(rowId)}"]`;
}
