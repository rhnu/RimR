import { describe, expect, it } from 'vitest';
import type { DisplayAliasDto } from '@/commands';
import { baseEntries, mod } from '@/domain/mod-list/test-fixtures';
import {
  activeModEntryIds,
  buildActiveRenderRows,
  buildInactiveRows,
  canCreateActiveGroup,
  canCreateInactiveGroup,
  formatFileSize,
  pruneSelection,
  selectedDragIds,
  updateSelectionForClick,
} from './selectors';
import { searchOrderRows } from './list-search';
import { filteredCatalogMods, searchFor } from './selectors-test-fixtures';

describe('order model selector helpers', () => {
  it('updates row selections from plain, toggle, and range clicks', () => {
    const plain = updateSelectionForClick(new Set(['a', 'b']), ['a', 'b', 'c'], 'c', {}, 'a');
    expect([...plain.selected]).toEqual(['c']);
    expect(plain.anchorId).toBe('c');

    const toggled = updateSelectionForClick(
      new Set(['a']),
      ['a', 'b'],
      'b',
      { ctrlKey: true },
      'a',
    );
    expect([...toggled.selected]).toEqual(['a', 'b']);
    expect(toggled.anchorId).toBe('b');

    const range = updateSelectionForClick(
      new Set(['b']),
      ['a', 'b', 'c', 'd'],
      'd',
      { shiftKey: true },
      'b',
    );
    expect([...range.selected]).toEqual(['b', 'c', 'd']);
    expect(range.anchorId).toBe('b');
  });

  it('reports when group actions are available', () => {
    expect(canCreateActiveGroup(new Set(['a']))).toBe(false);
    expect(canCreateActiveGroup(new Set(['a', 'b']))).toBe(true);
    expect(canCreateInactiveGroup(new Set())).toBe(false);
    expect(canCreateInactiveGroup(new Set(['a']))).toBe(true);
  });

  it('formats file sizes for compact metadata display', () => {
    expect(formatFileSize(null)).toBe('—');
    expect(formatFileSize(0)).toBe('0 B');
    expect(formatFileSize(1536)).toBe('1.5 KB');
    expect(formatFileSize(2 * 1024 * 1024)).toBe('2 MB');
  });

  it('collects top-level mod entry ids', () => {
    expect(activeModEntryIds(baseEntries())).toEqual(['entry-a']);
  });
});

describe('order model render selectors', () => {
  it('filters inactive mods by alias, package metadata, and source key', () => {
    const aliases: DisplayAliasDto[] = [
      {
        identity: {
          packageId: 'vanilla.expanded.framework',
          sourceKind: 'local',
          sourceKey: 'workshop:1',
        },
        displayAlias: 'VE Framework',
      },
    ];
    const inactiveMods = [
      mod('vanilla.expanded.framework', 'Vanilla Expanded Framework', {
        sourceKey: 'workshop:1',
        authors: ['Oskar'],
      }),
      mod('owlchemist.wallutilities', 'Wall Utilities', {
        sourceKey: 'workshop:2',
        authors: ['Owlchemist'],
      }),
    ];

    expect(
      filteredCatalogMods(inactiveMods, searchFor('ve frame', inactiveMods, aliases)).map(
        (item) => item.packageId,
      ),
    ).toEqual(['vanilla.expanded.framework']);
    expect(
      filteredCatalogMods(inactiveMods, searchFor('owl', inactiveMods, aliases)).map(
        (item) => item.packageId,
      ),
    ).toEqual(['owlchemist.wallutilities']);
    expect(
      filteredCatalogMods(inactiveMods, searchFor('workshop:2', inactiveMods, aliases)).map(
        (item) => item.packageId,
      ),
    ).toEqual(['owlchemist.wallutilities']);
  });
});

describe('order model invalid catalog selectors', () => {
  it('renders invalid catalog mods with source-key based row ids', () => {
    const invalidMods = [
      mod('missing.packageid', 'Broken One', {
        sourceKey: 'local:/mods/broken-one',
        valid: false,
      }),
      mod('missing.packageid', 'Broken Two', {
        sourceKey: 'local:/mods/broken-two',
        valid: false,
        dataMalformed: true,
      }),
    ];
    const rows = buildInactiveRows([], invalidMods, {
      aliases: [],
      modByPackageId: new Map(),
    });

    expect(rows.map((row) => row.id)).toEqual([
      'inactive:catalog:source:local:/mods/broken-one',
      'inactive:catalog:source:local:/mods/broken-two',
    ]);
  });
});

describe('order model render selectors', () => {
  it('builds active render rows that keep a matching group with matching children', () => {
    const options = {
      aliases: [],
      modByPackageId: new Map([
        ['a.core', mod('a.core', 'Core')],
        ['b.dep', mod('b.dep', 'Dependency')],
      ]),
      modTags: [],
      tagDefs: [],
    };
    const rows = buildActiveRenderRows(baseEntries(), {
      ...options,
      query: 'dep',
      searchMode: 'filter',
    });

    expect(rows.map((row) => row.id)).toEqual([
      'active:entry:group-required',
      'active:child:group-required:child-b',
    ]);
    expect(rows.map((row) => row.search)).toEqual([
      { position: 3, matched: false },
      { position: 4, matched: true },
    ]);

    const highlighted = buildActiveRenderRows(baseEntries(), {
      ...options,
      query: 'visual',
      searchMode: 'highlight',
    });
    expect(highlighted.map((row) => [row.id, row.search.position, row.search.matched])).toEqual([
      ['active:entry:entry-a', 1, false],
      ['active:entry:sep-1', 2, true],
      ['active:entry:group-required', 3, false],
      ['active:child:group-required:child-b', 4, false],
    ]);

    const cleared = buildActiveRenderRows(baseEntries(), {
      ...options,
      query: ' ',
      searchMode: 'filter',
    });
    expect(cleared.map((row) => row.id)).toEqual(highlighted.map((row) => row.id));
    expect(cleared.some((row) => row.search.matched)).toBe(false);
  });

  it('builds active render rows from active entries and active group children only', () => {
    const rows = buildActiveRenderRows(
      [
        { kind: 'mod', id: 'entry-a', active: false, identity: { packageId: 'a.core' } },
        {
          kind: 'group',
          id: 'group-required',
          name: 'Required',
          collapsed: false,
          entries: [{ id: 'child-b', active: false, identity: { packageId: 'b.dep' } }],
        },
      ],
      {
        query: '',
        searchMode: 'filter',
        aliases: [],
        modByPackageId: new Map([
          ['a.core', mod('a.core', 'Core')],
          ['b.dep', mod('b.dep', 'Dependency')],
        ]),
        modTags: [],
        tagDefs: [],
      },
    );

    expect(rows.map((row) => row.id)).toEqual([]);
  });

  it('builds inactive render rows from catalog mods and structured inactive entries', () => {
    const rows = buildInactiveRows(
      [
        {
          kind: 'group',
          id: 'group-mixed',
          name: 'Mixed group',
          collapsed: false,
          entries: [
            { id: 'child-active', active: true, identity: { packageId: 'a.core' } },
            { id: 'child-inactive', active: false, identity: { packageId: 'b.dep' } },
            { id: 'child-missing', active: false, identity: { packageId: 'missing.mod' } },
          ],
        },
      ],
      [mod('b.dep', 'Dependency'), mod('c.extra', 'Extra')],
      {
        aliases: [],
        modByPackageId: new Map([
          ['a.core', mod('a.core', 'Core')],
          ['b.dep', mod('b.dep', 'Dependency')],
          ['c.extra', mod('c.extra', 'Extra')],
        ]),
      },
    );

    expect(rows.map((row) => row.id)).toEqual([
      'inactive:entry:group-mixed',
      'inactive:child:group-mixed:child-inactive',
      'inactive:child:group-mixed:child-missing',
      'inactive:catalog:source:local:c.extra',
    ]);
    expect(rows[1]).toMatchObject({ kind: 'child', missing: false });
    expect(rows[2]).toMatchObject({ kind: 'child', missing: true });
  });

  it('prunes hidden selections and keeps the selected drag payload ordered by selection', () => {
    expect([...pruneSelection(new Set(['a', 'b', 'c']), ['a', 'c'])]).toEqual(['a', 'c']);
    expect(selectedDragIds('b', new Set(['a', 'b', 'c']))).toEqual(['a', 'b', 'c']);
    expect(selectedDragIds('d', new Set(['a', 'b', 'c']))).toEqual(['d']);
  });
});

describe('order model inactive render sorting', () => {
  it('renders installed top-level inactive entries in catalog sort order', () => {
    const rows = buildInactiveRows(
      [
        {
          kind: 'mod',
          id: 'entry-z',
          active: false,
          identity: { packageId: 'z.core' },
        },
      ],
      [mod('a.core', 'Alpha'), mod('z.core', 'Zeta')],
      {
        aliases: [],
        modByPackageId: new Map([
          ['a.core', mod('a.core', 'Alpha')],
          ['z.core', mod('z.core', 'Zeta')],
        ]),
      },
    );

    expect(rows.map((row) => row.id)).toEqual([
      'inactive:catalog:source:local:a.core',
      'inactive:entry:entry-z',
    ]);
  });

  it('keeps inactive groups above ordinary mods and sorts both sections by modified time', () => {
    const mods = [
      mod('a.core', 'Alpha', { modifiedAtMs: 5 }),
      mod('b.dep', 'Beta', { modifiedAtMs: 10 }),
      mod('c.extra', 'Charlie', { modifiedAtMs: 30 }),
      mod('m.mid', 'Middle', { modifiedAtMs: 20 }),
      mod('z.low', 'Low', { modifiedAtMs: 1 }),
    ];
    const rows = buildInactiveRows(
      [
        {
          kind: 'group',
          id: 'group-cold',
          name: 'Cold group',
          collapsed: false,
          entries: [{ id: 'child-b', active: false, identity: { packageId: 'b.dep' } }],
        },
        {
          kind: 'mod',
          id: 'entry-missing',
          active: false,
          identity: { packageId: 'missing.mod' },
        },
        {
          kind: 'group',
          id: 'group-hot',
          name: 'Hot group',
          collapsed: false,
          entries: [
            { id: 'child-a', active: false, identity: { packageId: 'a.core' } },
            { id: 'child-c', active: false, identity: { packageId: 'c.extra' } },
          ],
        },
      ],
      mods,
      {
        aliases: [],
        modByPackageId: new Map(mods.map((item) => [item.packageId, item])),
        sortKey: 'modifiedAt',
        sortDirection: 'desc',
      },
    );

    expect(rows.map((row) => row.id)).toEqual([
      'inactive:entry:group-hot',
      'inactive:child:group-hot:child-a',
      'inactive:child:group-hot:child-c',
      'inactive:entry:group-cold',
      'inactive:child:group-cold:child-b',
      'inactive:catalog:source:local:m.mid',
      'inactive:catalog:source:local:z.low',
      'inactive:entry:entry-missing',
    ]);

    const search = searchFor('!charlie', mods);
    const filtered = searchOrderRows(rows, search, 'filter');
    expect(filtered.map((row) => [row.id, row.search.position, row.search.matched])).toEqual([
      ['inactive:entry:group-hot', 1, false],
      ['inactive:child:group-hot:child-a', 2, true],
      ['inactive:entry:group-cold', 4, false],
      ['inactive:child:group-cold:child-b', 5, true],
      ['inactive:catalog:source:local:m.mid', 6, true],
      ['inactive:catalog:source:local:z.low', 7, true],
      ['inactive:entry:entry-missing', 8, true],
    ]);
    const highlighted = searchOrderRows(rows, search, 'highlight');
    expect(highlighted.map((row) => row.id)).toEqual(rows.map((row) => row.id));
    expect(highlighted[2].search).toEqual({ position: 3, matched: false });
  });
});
