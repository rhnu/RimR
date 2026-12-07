import { baseModList, catalogMods } from '@/domain/mod-list/test-fixtures';
import type { DropEdge } from '@/domain/mod-list/types';
import { modListReducer } from '@/domain/mod-list/reducer';
import { resolveOrderDrop, type DropHit } from './drag-actions';
import { resolveDragSource, type DragSelection } from './drag-source';
import { buildInactiveRows } from './inactive-selectors';
import { buildActiveRenderRows } from './selectors';

type ResolveDragActionInput = DragSelection & {
  activeId: string;
  overId: string;
  modList: ReturnType<typeof baseModList>;
  dropIndicator: { targetId: string; edge: DropEdge } | null;
};

export function resolveDragAction(input: ResolveDragActionInput) {
  const { overId, dropIndicator } = input;
  const hit = dropIndicator
    ? pointerHit(overId, dropIndicator.edge)
    : { kind: 'target' as const, targetId: overId };
  return resolvePlacement(input, hit)?.action ?? null;
}

export function pointerHit(targetId: string, edge: DropEdge): DropHit {
  const pointerY = { before: 105, inside: 115, after: 125 }[edge];
  return { kind: 'row', targetId, rect: { top: 100, height: 30 }, pointerY };
}

function activeRowsFor(modList: ReturnType<typeof baseModList>, query = '') {
  return buildActiveRenderRows(modList.entries, {
    query,
    searchMode: 'filter',
    aliases: [],
    modByPackageId: new Map(catalogMods.map((item) => [item.packageId, item])),
    modTags: [],
    tagDefs: [],
  });
}

export function resolvePlacement(
  input: ResolveDragActionInput,
  hit: DropHit,
  activeRows = activeRowsFor(input.modList),
) {
  const { activeId, modList } = input;
  return resolveOrderDrop(modList, resolveDragSource(activeId, modList, input), hit, activeRows);
}

export function input(overrides: Partial<ResolveDragActionInput>): ResolveDragActionInput {
  const modList = overrides.modList ?? baseModList();
  return {
    activeId: 'inactive:catalog:source:local:c.extra',
    overId: 'active-drop',
    modList,
    inactiveRows: inactiveRowsFor(modList),
    selectedInactiveRowIds: new Set(),
    selectedEntryIds: new Set(),
    visibleActiveEntryIds: ['entry-a', 'group-required'],
    dropIndicator: null,
    ...overrides,
  };
}

export function inactiveRowsFor(modList: ReturnType<typeof baseModList>, catalog = catalogMods) {
  return buildInactiveRows(modList.entries, catalog, {
    aliases: [],
    modByPackageId: new Map(catalog.map((item) => [item.loadId ?? '', item])),
  }).map((row, index) => ({ ...row, search: { position: index + 1, matched: false } }));
}

export function withEntryDisabled() {
  return modListReducer(baseModList(), {
    type: 'setEntryActive',
    entryId: 'entry-a',
    active: false,
  });
}
