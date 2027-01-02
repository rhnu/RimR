import type { ModChangeDto, ModChangesDto, ModListDto, ModMetadataDto } from '@/commands';
import { flattenModListEntries } from '@/domain/mod-list/normalize';
import { modsByLoadId } from '@/domain/mods/catalog';
import { confirmedSource, resolveLoadId } from '@/domain/mods/identity';

export type ChangeBaseline = 'game' | 'rimr';
export type ReminderPreference = ChangeBaseline | 'off';
export type NotifiedEvents = Record<string, string>;

export function comparison(report: ModChangesDto, requested: ChangeBaseline) {
  if (requested === 'game' && report.gameStartedAtMs !== null) {
    return { baseline: 'game', field: 'sinceGame', at: report.gameStartedAtMs } as const;
  }
  return { baseline: 'rimr', field: 'sinceRimr', at: report.previousStartedAtMs } as const;
}

/** Each source has one latest event, shared by both comparisons. */
export function startupReminder(
  report: ModChangesDto,
  preference: ReminderPreference,
  notified: NotifiedEvents,
) {
  if (!report.startup || preference === 'off') return null;
  const { baseline, field, at } = comparison(report, preference);
  if (at === null) return null;
  let next: NotifiedEvents | undefined;
  const counts = { workshop: 0, local: 0 };
  for (const change of report.changes) {
    if (
      change.kind !== 'updated' ||
      change.sourceKind === 'expansion' ||
      change[field] !== 'yes' ||
      notified[change.sourceKey] === change.eventId
    )
      continue;
    next ??= { ...notified };
    next[change.sourceKey] = change.eventId;
    counts[change.sourceKind]++;
  }
  return next ? { baseline, counts, notified: next } : null;
}

export function enabledSources(
  mods: ModMetadataDto[],
  draft: ModListDto | null,
  current: ModListDto | undefined,
): ReadonlySet<string> | null {
  const list = !current || current.id === draft?.id ? draft : current;
  if (!list) return null;
  const installed = modsByLoadId(mods);
  const enabled = new Set<string>();
  for (const id of flattenModListEntries(list.entries)) {
    const mod = confirmedSource(resolveLoadId(id, installed));
    if (mod) enabled.add(mod.sourceKey);
  }
  return enabled;
}

export const changeGroups = ['workshop', 'local', 'added', 'removed'] as const;
export type GroupedChanges = Record<(typeof changeGroups)[number], ModChangeDto[]>;

export function groupChanges(
  changes: ModChangeDto[],
  field: 'sinceGame' | 'sinceRimr',
  enabledOnly: ReadonlySet<string> | null,
) {
  const groups: GroupedChanges = {
    workshop: [],
    local: [],
    added: [],
    removed: [],
  };
  for (const change of changes) {
    if (change.sourceKind === 'expansion' || change[field] === 'no') continue;
    if (enabledOnly && !enabledOnly.has(change.sourceKey)) continue;
    const key = change.kind === 'updated' ? change.sourceKind : change.kind;
    groups[key].push(change);
  }
  return groups;
}
