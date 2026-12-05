import type { DisplayAliasDto, ModMetadataDto, ModTagBindingDto, TagDefDto } from '@/commands';
import { compileSmartModSearch, type CompiledSmartSearch } from '@/domain/mod-list/smart-search';
import { primaryModsByPackageId } from '@/domain/mods/catalog';
import { buildInactiveRows } from './inactive-selectors';
import { searchOrderRows } from './list-search';

export function searchFor(
  query: string,
  mods: ModMetadataDto[],
  aliases: DisplayAliasDto[] = [],
  modTags: ModTagBindingDto[] = [],
  tagDefs: TagDefDto[] = [],
) {
  return compileSmartModSearch(query, {
    aliases,
    modByPackageId: primaryModsByPackageId(mods),
    modTags,
    tagDefs,
  });
}

export function filteredCatalogMods(mods: ModMetadataDto[], search: CompiledSmartSearch) {
  const rows = buildInactiveRows([], mods, {
    aliases: [],
    modByPackageId: primaryModsByPackageId(mods),
  });
  return searchOrderRows(rows, search, 'filter').flatMap((row) =>
    row.kind === 'catalog' ? [row.mod] : [],
  );
}
