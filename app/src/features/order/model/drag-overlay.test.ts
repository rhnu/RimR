import { describe, expect, it } from 'vitest';
import type { ModMetadataDto } from '@/commands';
import { baseModList, mod } from '@/domain/mod-list/test-fixtures';
import { modsByLoadId } from '@/domain/mods/catalog';
import { inactiveSortableIdForMod } from '@/features/order/dnd-ids';
import { dragOverlayForSource, pointerOverlayPosition } from './drag-overlay';
import { resolveDragSource } from './drag-source';

describe('pointer drag label placement', () => {
  const viewport = { width: 640, height: 400 };
  const label = { width: 120, height: 24 };

  it.each([
    { pointer: { x: 320, y: 200 }, position: { x: 328, y: 168 } },
    { pointer: { x: 630, y: 200 }, position: { x: 502, y: 168 } },
    { pointer: { x: 320, y: 2 }, position: { x: 328, y: 10 } },
    { pointer: { x: 630, y: 2 }, position: { x: 502, y: 10 } },
  ])('keeps the label beside the pointer at $pointer', ({ pointer, position }) => {
    expect(pointerOverlayPosition(pointer, label, viewport)).toEqual(position);
  });

  it('uses the visible label width when deciding whether to flip', () => {
    const pointer = { x: 530, y: 200 };
    expect(pointerOverlayPosition(pointer, { width: 60, height: 24 }, viewport).x).toBeGreaterThan(
      pointer.x,
    );
    expect(pointerOverlayPosition(pointer, label, viewport).x + label.width).toBeLessThan(
      pointer.x,
    );
  });
});

describe('catalog drag overlay', () => {
  const local = mod('same.mod', 'Local copy');
  const workshop = mod(' Same.Mod ', 'Workshop copy', {
    sourceKind: 'workshop',
    sourceKey: 'workshop:1',
  });
  const other = mod('other.mod', 'Other mod');

  it('uses the displayed name of the actual installation being added', () => {
    const { overlay } = catalogDrag(workshop, [local, workshop], []);

    expect(overlay).toMatchObject({ label: 'Workshop copy', count: 1 });
  });

  it('counts each package once and preserves the first selected installation in display order', () => {
    const { source, overlay } = catalogDrag(
      workshop,
      [local, workshop, other],
      [workshop, other, local],
    );

    expect(source).toMatchObject({ kind: 'catalog', mods: [local, other] });
    expect(overlay).toMatchObject({ label: 'Local copy', count: 2 });
  });
});

function catalogDrag(
  grabbed: ModMetadataDto,
  ordered: ModMetadataDto[],
  selected: ModMetadataDto[],
) {
  const source = resolveDragSource(inactiveSortableIdForMod(grabbed), baseModList([]), {
    inactiveRows: ordered.map((mod, index) => ({
      id: inactiveSortableIdForMod(mod),
      kind: 'catalog',
      mod,
      depth: 0,
      missing: false,
      search: { position: index + 1, matched: false },
    })),
    selectedInactiveRowIds: new Set(selected.map(inactiveSortableIdForMod)),
    selectedEntryIds: new Set(),
    visibleActiveEntryIds: [],
  });

  return {
    source,
    overlay: dragOverlayForSource(source, {
      aliases: [],
      modByPackageId: modsByLoadId(ordered),
      tagDefs: [],
      modTags: [],
    }),
  };
}
