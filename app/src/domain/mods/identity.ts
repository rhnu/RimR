import type { DisplayAliasDto, ModIdentityDto, ModMetadataDto } from '@/commands';
import { officialDisplayName } from '@/domain/mods/official-content';

export function displayName(mod: ModMetadataDto, aliases: DisplayAliasDto[]): string {
  return (
    findAlias(aliases, identityForMod(mod))?.displayAlias ??
    officialDisplayName(mod.packageId) ??
    mod.name ??
    mod.packageId
  );
}

export function labelForIdentity(
  identity: ModIdentityDto,
  aliases: DisplayAliasDto[],
  modByPackageId: Map<string, ModMetadataDto>,
): string {
  const mod = resolveInstalledMod(identity, modByPackageId);
  return mod
    ? displayName(mod, aliases)
    : (findAlias(aliases, identity)?.displayAlias ??
        officialDisplayName(identity.packageId) ??
        identity.packageId);
}

export function baseDisplayName(mod: ModMetadataDto): string {
  return officialDisplayName(mod.packageId) ?? mod.name ?? mod.packageId;
}

export function baseLabelForIdentity(
  identity: ModIdentityDto,
  modByPackageId: Map<string, ModMetadataDto>,
): string {
  const mod = resolveInstalledMod(identity, modByPackageId);
  return mod
    ? baseDisplayName(mod)
    : (officialDisplayName(identity.packageId) ?? identity.packageId);
}

export function identityForMod(mod: ModMetadataDto): ModIdentityDto {
  return {
    packageId: normalizePackageId(mod.packageId),
    sourceKind: mod.sourceKind,
    sourceKey: mod.sourceKey,
    steamAppId: mod.steamAppId,
  };
}

/** Converts a list loading ID into the logical identity used by aliases and tags. */
export function logicalIdentity(
  identity: ModIdentityDto,
  mods: ReadonlyMap<string, ModMetadataDto>,
): ModIdentityDto {
  const mod = resolveInstalledMod(identity, mods);
  return mod ? identityForMod(mod) : identity;
}

/** Resolves a list entry to the installation currently selected by the catalog. */
export function resolveInstalledMod(
  identity: ModIdentityDto,
  modByPackageId: ReadonlyMap<string, ModMetadataDto> | null | undefined,
): ModMetadataDto | undefined {
  return resolveLoadId(identity.packageId, modByPackageId);
}

/** Resolves an exact loading ID, falling back once for a stale Workshop suffix. */
export function resolveLoadId(
  loadId: string,
  mods: ReadonlyMap<string, ModMetadataDto> | null | undefined,
): ModMetadataDto | undefined {
  const key = normalizePackageId(loadId);
  const suffix = '_steam';
  return (
    mods?.get(key) ?? (key.endsWith(suffix) ? mods?.get(key.slice(0, -suffix.length)) : undefined)
  );
}

export function resolveSourceKey(
  identity: ModIdentityDto,
  modByPackageId: ReadonlyMap<string, ModMetadataDto> | null | undefined,
): string | null {
  return confirmedSource(resolveInstalledMod(identity, modByPackageId))?.sourceKey ?? null;
}

/** Returns a list entry's installation only when the scan resolves it unambiguously. */
export function confirmedSource(mod: ModMetadataDto | undefined): ModMetadataDto | undefined {
  return mod?.candidateLoadId ? undefined : mod;
}

export function findAlias(
  aliases: DisplayAliasDto[],
  identity: ModIdentityDto,
): DisplayAliasDto | undefined {
  return aliases.find((alias) => identityMatches(alias.identity, identity));
}

export function upsertAlias(
  aliases: DisplayAliasDto[],
  identity: ModIdentityDto,
  displayAlias: string,
): DisplayAliasDto[] {
  const next = aliases.filter((alias) => !identityMatches(alias.identity, identity));
  if (displayAlias) {
    next.push({
      identity: { ...identity, packageId: normalizePackageId(identity.packageId) },
      displayAlias,
    });
  }
  return next;
}

/**
 * Two identities refer to the same mod when their package ids match.
 *
 * The source fields are provenance hints captured when the entry was created.
 * `sourceKey` in particular is a host path that changes when a mod moves
 * between the Workshop and local folders, when the game is reinstalled, or
 * when a folder is renamed — keying on it detached aliases and tags from
 * their mod.
 */
export function identityMatches(a: ModIdentityDto, b: ModIdentityDto): boolean {
  return normalizePackageId(a.packageId) === normalizePackageId(b.packageId);
}

export function normalizePackageId(packageId: string): string {
  return packageId.trim().toLowerCase();
}
