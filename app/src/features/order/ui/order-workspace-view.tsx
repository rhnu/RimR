import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  DndContext,
  DragOverlay,
  useDndContext,
  type SensorDescriptor,
  type SensorOptions,
} from '@dnd-kit/core';
import { ArrowDown, ArrowUp, Ban, CornerDownLeft, Layers } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ModTypeIcon } from '@/components/mod/mod-type-icon';
import type { DragOverlayState } from '@/features/order/model/drag-overlay';
import { TagColorBar } from '@/components/mod/tags/tag-color-bar';
import { Col, Grid, Row } from '@/components/ui/layout';
import type { OrderDrag } from '@/features/order/workspace/workspace-types';
import {
  useDropOverlayCue,
  type DropIndicatorStore,
} from '@/features/order/hooks/drop-indicator-store';
import { cn } from '@/lib/utils';

export function OrderWorkspaceView({
  sensors,
  drag,
  toolbar,
  metadata,
  lists,
  dialog,
}: {
  sensors: SensorDescriptor<SensorOptions>[];
  drag: OrderDrag;
  toolbar: ReactNode;
  metadata: ReactNode;
  lists: ReactNode;
  dialog: ReactNode;
}) {
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={drag.collisionDetection}
      onDragStart={drag.handleDragStart}
      onDragMove={drag.handleDragMove}
      onDragOver={drag.handleDragOver}
      onDragEnd={drag.handleDragEnd}
      onDragCancel={drag.handleDragCancel}
    >
      <Col className="mx-auto h-full max-w-[1800px] p-2">
        {toolbar}
        <Grid
          gap={3}
          className="min-h-0 flex-1 grid-cols-[minmax(260px,0.8fr)_minmax(0,1fr)_minmax(0,1.25fr)]"
        >
          {metadata}
          {lists}
        </Grid>
      </Col>
      <DragOverlay dropAnimation={null} style={{ pointerEvents: 'none' }}>
        {drag.dragOverlay ? (
          <OverlayContent
            {...drag.dragOverlay}
            dropIndicatorStore={drag.dropIndicatorStore}
            attachPointerOverlay={drag.attachPointerOverlay}
          />
        ) : null}
      </DragOverlay>
      {dialog}
    </DndContext>
  );
}

function OverlayContent({
  label,
  count,
  icon,
  colors,
  dropIndicatorStore,
  attachPointerOverlay,
}: DragOverlayState & Pick<OrderDrag, 'dropIndicatorStore' | 'attachPointerOverlay'>) {
  const { active, activatorEvent, windowRect } = useDndContext();
  const pointerDrag = activatorEvent instanceof PointerEvent;
  const bottom = active?.rect.current.translated?.bottom;
  const above = windowRect && bottom != null && bottom + 28 > windowRect.bottom;
  const labelElement = (
    <Row
      ref={pointerDrag ? attachPointerOverlay : undefined}
      className={cn(
        'pointer-events-none left-0 w-max max-w-56 border border-border bg-card px-2 py-1 text-xs text-card-foreground shadow-lg select-none',
        pointerDrag
          ? 'fixed top-0 z-[999]'
          : cn('absolute', above ? 'bottom-full mb-1' : 'top-full mt-1'),
      )}
    >
      <TagColorBar colors={colors ?? []} />
      {icon?.kind === 'group' ? (
        <Layers className="size-4 shrink-0 text-muted-foreground" />
      ) : icon?.kind === 'mod' ? (
        <ModTypeIcon hasAssemblies={icon.hasAssemblies} />
      ) : null}
      <span className="min-w-0 truncate">{label}</span>
      {count > 1 ? <span className="shrink-0 text-muted-foreground">+{count - 1}</span> : null}
      <OverlayCue store={dropIndicatorStore} />
    </Row>
  );
  // dnd-kit measures this row-sized wrapper for keyboard moves and collision fallbacks.
  // The pointer label uses viewport coordinates independently of the measured rectangle.
  return (
    <div className="relative size-full">
      {pointerDrag ? createPortal(labelElement, document.body) : labelElement}
    </div>
  );
}

function OverlayCue({ store }: { store: DropIndicatorStore }) {
  const { t } = useTranslation();
  const cue = useDropOverlayCue(store);
  if (!cue) return null;
  if (cue === 'blocked') {
    const hint = t('order.cannotDropSelection');
    return (
      <Ban className="size-3 shrink-0 text-destructive" aria-label={hint}>
        <title>{hint}</title>
      </Ban>
    );
  }
  if (cue === 'activate-child' || cue === 'activate-children') {
    const hint =
      cue === 'activate-child'
        ? t('order.activateChildInOriginalGroup')
        : t('order.activateChildrenInOriginalGroups');
    return (
      <CornerDownLeft className="size-3 shrink-0 text-primary" aria-label={hint}>
        <title>{hint}</title>
      </CornerDownLeft>
    );
  }
  const direction = cue === 'before' ? t('order.dropBeforeGroup') : t('order.dropAfterGroup');
  const Arrow = cue === 'before' ? ArrowUp : ArrowDown;
  return (
    <span className="flex shrink-0 text-primary" title={direction}>
      <Layers aria-hidden className="size-3" />
      <Arrow aria-label={direction} className="size-3">
        <title>{direction}</title>
      </Arrow>
    </span>
  );
}
