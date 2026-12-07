import type { ModListDto } from '@/commands';
import { groupChildFromEntry, modEntry } from './entries';
import { clampIndex } from './movement';
import { normalizeModList } from './normalize';
import { newLoadableMods } from './reducer-operations';
import type {
  EntryIdGenerator,
  GroupEntry,
  InactivePlacement,
  InactivePlacementItem,
  ModEntry,
} from './types';

/** Enables the whole selection together, keeping selected children in their original groups. */
export function placeInactiveRows(
  modList: ModListDto,
  items: InactivePlacementItem[],
  destination: InactivePlacement,
  generate: EntryIdGenerator,
): ModListDto {
  const entriesById = new Map(modList.entries.map((entry) => [entry.id, entry]));
  const catalog = items.flatMap((item) => (item.kind === 'catalog' ? [item.mod] : []));
  const additions = newLoadableMods(modList, catalog);
  if (additions.length !== catalog.length) return modList;

  const moving = new Map<string, ModEntry | GroupEntry>();
  const childrenByGroup = new Map<string, Set<string>>();
  for (const item of items) {
    if (item.kind === 'entry') {
      const entry = entriesById.get(item.entryId);
      if (entry?.kind !== 'mod' || entry.active) return modList;
      moving.set(entry.id, { ...entry, active: true });
    } else if (item.kind === 'child') {
      const selected = childrenByGroup.get(item.groupId) ?? new Set<string>();
      selected.add(item.childId);
      childrenByGroup.set(item.groupId, selected);
    }
  }

  if (
    destination.kind === 'group' &&
    (childrenByGroup.size > 0 || entriesById.get(destination.groupId)?.kind !== 'group')
  ) {
    return modList;
  }

  const inPlaceGroups = new Map<string, GroupEntry>();
  for (const [groupId, childIds] of childrenByGroup) {
    const group = entriesById.get(groupId);
    if (group?.kind !== 'group') return modList;
    const activatedGroup = activateSelectedChildren(group, childIds);
    if (!activatedGroup) return modList;
    if (group.entries.some((child) => child.active)) {
      inPlaceGroups.set(groupId, activatedGroup);
    } else {
      moving.set(groupId, activatedGroup);
    }
  }

  const movingIds = new Set(moving.keys());
  const placed: (ModEntry | GroupEntry)[] = [];
  let additionIndex = 0;
  for (const item of items) {
    if (item.kind === 'catalog') {
      placed.push(modEntry(additions[additionIndex++], generate));
    } else {
      const id = item.kind === 'entry' ? item.entryId : item.groupId;
      const entry = moving.get(id);
      if (!entry) continue;
      placed.push(entry);
      moving.delete(id);
    }
  }

  let listIndex = 0;
  const entries = modList.entries.flatMap((entry, index) => {
    if (movingIds.has(entry.id)) return [];
    if (
      destination.kind === 'group' &&
      entry.kind === 'group' &&
      entry.id === destination.groupId
    ) {
      const children = [...entry.entries];
      const mods = placed.filter((item) => item.kind === 'mod');
      children.splice(
        clampIndex(destination.index, children.length),
        0,
        ...mods.map(groupChildFromEntry),
      );
      return [{ ...entry, entries: children }];
    }
    if (destination.kind === 'list' && index < destination.index) listIndex += 1;
    return [inPlaceGroups.get(entry.id) ?? entry];
  });
  if (destination.kind === 'list') entries.splice(listIndex, 0, ...placed);
  return normalizeModList({ ...modList, entries });
}

function activateSelectedChildren(group: GroupEntry, childIds: Set<string>): GroupEntry | null {
  let changed = 0;
  const entries = group.entries.map((child) => {
    if (child.active || !childIds.has(child.id)) return child;
    changed += 1;
    return { ...child, active: true };
  });
  return changed === childIds.size ? { ...group, entries } : null;
}
