import type { ModListDto, ModListEntryDto } from '@/commands';
import type { ApplyProjection } from './diff';
import type { GroupChild } from './types';

/** Only absent loads qualify. Two IDs resolving to the same copy are not missing. */
export function missingActivePackages(projection: ApplyProjection): string[] {
  const missing = new Set<string>();
  for (const event of projection.events) {
    if (event.kind === 'missingSkipped') missing.add(event.packageId);
  }
  return [...missing];
}

export function removeMissingActiveMods(modList: ModListDto, packageIds: string[]): ModListDto {
  if (packageIds.length === 0) return modList;
  const missing = new Set(packageIds);
  const keep = (entry: GroupChild) =>
    entry.active === false || !missing.has(entry.identity.packageId);

  const entries: ModListEntryDto[] = [];
  for (const entry of modList.entries) {
    if (entry.kind === 'group') {
      entries.push({ ...entry, entries: entry.entries.filter(keep) });
    } else if (entry.kind === 'separator' || keep(entry)) {
      entries.push(entry);
    }
  }
  return { ...modList, entries };
}
