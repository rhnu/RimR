import { describe, expect, it } from 'vitest';
import type { ModListEntryDto } from '@/commands';
import { mod } from '@/domain/mod-list/test-fixtures';
import { modsByLoadId } from '@/domain/mods/catalog';
import { catalogModsForNewGroup, visibleInactiveModIds } from './inactive-selection';
import { searchOrderRows } from './list-search';
import { buildInactiveRows, retainVisibleSelection, updateSelectionForClick } from './selectors';
import { searchFor } from './selectors-test-fixtures';

const entries: ModListEntryDto[] = [
  {
    kind: 'group',
    id: 'group',
    name: 'Group',
    collapsed: false,
    entries: [{ id: 'child', identity: { packageId: 'child.mod' }, active: false }],
  },
  { kind: 'mod', id: 'saved', identity: { packageId: 'saved.mod' }, active: false },
];
const mods = [mod('child.mod', 'Anchor'), mod('saved.mod', 'Keep A'), mod('catalog.mod', 'Keep B')];
const ordered = buildInactiveRows(entries, mods, {
  aliases: [],
  modByPackageId: modsByLoadId(mods),
});

describe('inactive mod selection', () => {
  it('ranges across children, saved entries, and catalog mods in visible order', () => {
    const rows = searchOrderRows(ordered, searchFor('', mods), 'filter');
    const child = rows.find((row) => row.kind === 'child')!;
    const saved = rows.find((row) => row.kind === 'entry' && row.entry.kind === 'mod')!;
    const catalog = rows.find((row) => row.kind === 'catalog')!;
    const visible = visibleInactiveModIds(rows);
    const range = updateSelectionForClick(
      new Set([child.id]),
      visible,
      catalog.id,
      { shiftKey: true },
      child.id,
    );
    expect([...range.selected]).toEqual([child.id, saved.id, catalog.id]);
    const toggle = updateSelectionForClick(
      range.selected,
      visible,
      saved.id,
      { ctrlKey: true },
      range.anchorId,
    );
    expect([...toggle.selected]).toEqual([child.id, catalog.id]);
    expect(catalogModsForNewGroup([catalog])).toEqual([mods[2]]);
    expect(catalogModsForNewGroup([child, catalog])).toEqual([]);
  });

  it('drops hidden rows and restarts the range at the clicked row when the anchor is hidden', () => {
    const rows = searchOrderRows(ordered, searchFor('', mods), 'filter');
    const child = rows.find((row) => row.kind === 'child')!;
    const saved = rows.find((row) => row.kind === 'entry' && row.entry.kind === 'mod')!;
    const catalog = rows.find((row) => row.kind === 'catalog')!;
    const selection = { anchorId: child.id, selected: new Set([child.id, saved.id]) };
    const search = searchFor('keep', mods);
    const highlighted = visibleInactiveModIds(searchOrderRows(ordered, search, 'highlight'));
    expect(retainVisibleSelection(selection, highlighted)).toEqual(selection);

    const filtered = visibleInactiveModIds(searchOrderRows(ordered, search, 'filter'));
    const retained = retainVisibleSelection(selection, filtered);
    expect(retained).toEqual({ anchorId: null, selected: new Set([saved.id]) });
    expect(
      updateSelectionForClick(
        retained.selected,
        filtered,
        catalog.id,
        { shiftKey: true },
        retained.anchorId,
      ),
    ).toEqual({
      anchorId: catalog.id,
      selected: new Set([catalog.id]),
    });
  });
});
