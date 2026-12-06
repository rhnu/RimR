import { useCallback, useEffect, useEffectEvent, useRef } from 'react';
import { pointerOverlayPosition } from '../model/drag-overlay';

export type DragPointer = { id: number; x: number; y: number };

/** Shares viewport coordinates between hit testing and the pointer's floating label. */
export function useDragPointer(
  onMoveOrScroll: () => void,
  acceptsPointer: (id: number) => boolean,
) {
  const pointer = useRef<DragPointer | null>(null);
  const moveOverlay = useRef<((point: DragPointer) => void) | null>(null);
  const refresh = useEffectEvent(onMoveOrScroll);
  const accepts = useEffectEvent(acceptsPointer);
  const attachPointerOverlay = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    // Measure on resize, including changes to group cues, instead of on every pointer move.
    const measure = () => {
      const size = { width: node.offsetWidth, height: node.offsetHeight };
      const viewport = { width: window.innerWidth, height: window.innerHeight };
      moveOverlay.current = (point) => {
        const { x, y } = pointerOverlayPosition(point, size, viewport);
        node.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      };
      if (pointer.current) moveOverlay.current(pointer.current);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
      moveOverlay.current = null;
    };
  }, []);

  useEffect(() => {
    function trackPointer(event: PointerEvent): void {
      if (!event.isPrimary || !accepts(event.pointerId)) return;
      pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
      if (event.type === 'pointermove') {
        moveOverlay.current?.(pointer.current);
        refresh();
      }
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
  return { pointer, attachPointerOverlay };
}
