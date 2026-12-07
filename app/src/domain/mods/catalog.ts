import { normalizePackageId } from './identity';
import type { ModMetadataDto } from '@/commands';

const MISSING_PACKAGE_ID = 'missing.packageid';

export function catalogItemKey(mod: ModMetadataDto): string {
  return sourceCatalogItemKey(mod.sourceKey);
}

export type LoadableMod = ModMetadataDto & { loadId: string };

export function isPackageAddressableMod(mod: ModMetadataDto): mod is LoadableMod {
  return mod.valid && mod.loadId != null && mod.loadId !== MISSING_PACKAGE_ID && mod.loadId !== '';
}

export function sourceCatalogItemKey(sourceKey: string): string {
  return `source:${sourceKey}`;
}

export function modsByCatalogKey(mods: ModMetadataDto[]): Map<string, ModMetadataDto> {
  return new Map(mods.map((mod) => [catalogItemKey(mod), mod]));
}

/** Indexes the scan's resolved installations by their game loading IDs. */
export function modsByLoadId(mods: ModMetadataDto[]): Map<string, LoadableMod> {
  const result = new Map<string, LoadableMod>();
  for (const mod of mods) {
    if (!isPackageAddressableMod(mod)) continue;
    const loadId = normalizePackageId(mod.loadId);
    if (!result.has(loadId)) result.set(loadId, mod);
  }
  return result;
}
