import type { ModListEntryDto, ModListSummaryDto, ModMetadataDto } from '@/commands';
import { missingModEntries } from '@/domain/mod-list/missing-entries';
import { resolveLoadId } from '@/domain/mods/identity';
import type { MissingModsReview } from '../types';

export type KeptPlaceholders = {
  dataDir: string;
  listId: string;
  loadIds: string[];
};

/** Put new items first and keep the draft order within each section. */
export function reviewMissingMods(
  entries: ModListEntryDto[],
  installed: ReadonlyMap<string, ModMetadataDto>,
  kept: KeptPlaceholders | undefined,
  catalogRevision: number | null,
): MissingModsReview | null {
  if (catalogRevision === null || installed.size === 0) return null;
  const missing = missingModEntries(entries, installed, kept?.loadIds ?? []);
  if (missing.length === 0) return null;
  missing.sort((a, b) => Number(a.kept) - Number(b.kept));
  return { kind: 'missingMods', entries: missing, catalogRevision };
}

/** Dismissing a prompt lasts for this scan, even if the user rearranges the draft. */
export function missingPromptKey(listId: string, review: MissingModsReview | null): string | null {
  if (!review) return null;
  const pending = review.entries.filter((mod) => !mod.kept).map((mod) => mod.loadId);
  return pending.length ? JSON.stringify([listId, review.catalogRevision, pending.sort()]) : null;
}

/** A successful scan can restore mods in any list, including lists that aren't open. */
export function forgetRestoredMods(
  preferences: KeptPlaceholders[],
  dataDir: string,
  lists: ModListSummaryDto[],
  installed: ReadonlyMap<string, ModMetadataDto>,
): KeptPlaceholders[] {
  const listIds = new Set(lists.map((list) => list.id));
  const next: KeptPlaceholders[] = [];
  let changed = false;
  for (const pref of preferences) {
    if (pref.dataDir !== dataDir) {
      next.push(pref);
      continue;
    }
    if (!listIds.has(pref.listId)) {
      changed = true;
      continue;
    }
    const loadIds = pref.loadIds.filter((id) => !resolveLoadId(id, installed));
    if (loadIds.length === pref.loadIds.length) next.push(pref);
    else {
      changed = true;
      if (loadIds.length > 0) next.push({ ...pref, loadIds });
    }
  }
  return changed ? next : preferences;
}
