import { expect, it } from 'vitest';
import { resolveMissingMods } from '@/domain/mod-list/missing-entries';
import { modListReducer } from '@/domain/mod-list/reducer';
import { baseModList, catalogMods } from '@/domain/mod-list/test-fixtures';
import { modsByLoadId } from '@/domain/mods/catalog';
import { forgetRestoredMods, missingPromptKey, reviewMissingMods } from './missing-mods';

const draft = baseModList();
const dataDir = 'library';
const lists = [{ id: draft.id, name: draft.name }];
const onlyExtra = modsByLoadId([catalogMods[2]]);
const onlyCore = modsByLoadId([catalogMods[0]]);

it('keeps placeholders across scans and activation changes and flags only new losses', () => {
  const first = reviewMissingMods(draft.entries, onlyCore, undefined, 1);
  expect(first?.entries).toMatchObject([{ loadId: 'b.dep', kept: false }]);
  const { removedEntryIds, keptLoadIds } = resolveMissingMods(first?.entries ?? [], new Set());
  expect(removedEntryIds).toEqual([]);
  const kept = { dataDir, listId: draft.id, loadIds: keptLoadIds };
  const disabled = modListReducer(draft, {
    type: 'setEntryActive',
    entryId: 'group-required',
    active: false,
  });

  const unchanged = reviewMissingMods(disabled.entries, onlyCore, kept, 2);
  expect(missingPromptKey(draft.id, unchanged)).toBeNull();
  expect(unchanged?.entries).toMatchObject([{ loadId: 'b.dep', active: false, kept: true }]);
  const added = reviewMissingMods(disabled.entries, onlyExtra, kept, 3);
  expect(missingPromptKey(draft.id, added)).not.toBeNull();
  expect(added?.entries).toMatchObject([
    { loadId: 'a.core', kept: false },
    { loadId: 'b.dep', kept: true },
  ]);
});

it('clears only recovered loads across lists in this library and forgets deleted lists', () => {
  const original = { dataDir, listId: draft.id, loadIds: ['a.core', 'b.dep'] };
  const otherLibrary = { ...original, dataDir: 'backup' };
  const preferences = [
    original,
    otherLibrary,
    { dataDir, listId: 'another', loadIds: ['a.core_steam'] },
    { dataDir, listId: 'deleted', loadIds: ['b.dep'] },
  ];
  const remaining = forgetRestoredMods(
    preferences,
    dataDir,
    [...lists, { id: 'another', name: 'Another' }],
    onlyCore,
  );
  expect(remaining).toEqual([{ ...original, loadIds: ['b.dep'] }, otherLibrary]);
  expect(reviewMissingMods(draft.entries, onlyCore, remaining[0], 4)?.entries).toMatchObject([
    { loadId: 'b.dep', kept: true },
  ]);
  expect(reviewMissingMods(draft.entries, onlyExtra, remaining[0], 5)?.entries).toMatchObject([
    { loadId: 'a.core', kept: false },
    { loadId: 'b.dep', kept: true },
  ]);
});

it('does not reopen a dismissed prompt on reorder, but distinguishes lists and scans', () => {
  const first = reviewMissingMods(draft.entries, onlyExtra, undefined, 1);
  const reversed = reviewMissingMods([...draft.entries].reverse(), onlyExtra, undefined, 1);
  const rescanned = reviewMissingMods(draft.entries, onlyExtra, undefined, 2);
  const key = missingPromptKey(draft.id, first);
  expect(missingPromptKey(draft.id, reversed)).toBe(key);
  expect(missingPromptKey('other', first)).not.toBe(key);
  expect(missingPromptKey(draft.id, rescanned)).not.toBe(key);
});

it('puts a new loss before earlier placeholders even when it was last in the draft', () => {
  const kept = { dataDir, listId: draft.id, loadIds: ['a.core'] };
  expect(reviewMissingMods(draft.entries, onlyExtra, kept, 1)?.entries).toMatchObject([
    { loadId: 'b.dep', kept: false },
    { loadId: 'a.core', kept: true },
  ]);
});

it('offers no removal for an unavailable, empty or fully resolved catalog', () => {
  expect(reviewMissingMods(draft.entries, onlyCore, undefined, null)).toBeNull();
  expect(reviewMissingMods(draft.entries, new Map(), undefined, 2)).toBeNull();
  expect(reviewMissingMods(draft.entries, modsByLoadId(catalogMods), undefined, 3)).toBeNull();
});
