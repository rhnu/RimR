import { describe, expect, it } from 'vitest';
import type { ModMetadataDto } from '@/commands';
import { baseModList, mod } from '@/domain/mod-list/test-fixtures';
import { catalogItemKey, primaryModsByPackageId } from '@/domain/mods/catalog';
import { inactiveSortableIdForMod } from '@/features/order/dnd-ids';
import { dragOverlayForSource } from './drag-overlay';
import { resolveDragSource } from './drag-source';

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
    modByCatalogKey: new Map(ordered.map((mod) => [catalogItemKey(mod), mod])),
    orderedInactiveCatalogKeys: ordered.map(catalogItemKey),
    selectedInactiveCatalogKeys: new Set(selected.map(catalogItemKey)),
    selectedEntryIds: new Set(),
    visibleActiveEntryIds: [],
  });

  return {
    source,
    overlay: dragOverlayForSource(source, {
      aliases: [],
      modByPackageId: primaryModsByPackageId(ordered),
      tagDefs: [],
      modTags: [],
    }),
  };
}
