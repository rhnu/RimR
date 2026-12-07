import type { OrderDerived } from '../workspace/workspace-types';
import { activeModsKey, flattenModListEntries } from '@/domain/mod-list/normalize';
import { modsByCatalogKey, modsByLoadId } from '@/domain/mods/catalog';
import { useMemo } from 'react';
import type {
  DisplayAliasDto,
  LibraryDto,
  ModListDto,
  ModMetadataDto,
  CatalogSnapshotDto,
  ValidateOrderDto,
  ModTagBindingDto,
  TagDefDto,
  DiagnosticDto,
  DiagnosticSuppressionDto,
} from '@/commands';
import type { AvailableModSortKey, SortDirection } from '@/domain/mods/available-mods';
import { deriveDiagnosticState } from '@/domain/diagnostics/suppression';
import {
  buildActiveRenderRows,
  buildInactiveRows,
  type InactiveRenderRow,
} from '@/features/order/model';
import { searchOrderRows, type SearchMode } from '../model/list-search';
import { compileSmartModSearch } from '@/domain/mod-list/smart-search';
import { resolveSourceKey } from '@/domain/mods/identity';

const EMPTY_ALIASES: DisplayAliasDto[] = [];
const EMPTY_TAG_DEFS: TagDefDto[] = [];
const EMPTY_MOD_TAGS: ModTagBindingDto[] = [];
const EMPTY_DIAGNOSTICS: DiagnosticDto[] = [];
const EMPTY_SUPPRESSIONS: DiagnosticSuppressionDto[] = [];

type UseOrderDerivedDataParams = {
  scan: CatalogSnapshotDto | undefined;
  library: LibraryDto | undefined;
  draft: ModListDto | null;
  activeMods: string[];
  validationResult: ValidateOrderDto | null;
  inactiveSearch: string;
  inactiveSearchMode: SearchMode;
  activeSearch: string;
  activeSearchMode: SearchMode;
  availableSortKey: AvailableModSortKey;
  availableSortDirection: SortDirection;
};

export function useOrderDerivedData({
  scan,
  library,
  draft,
  activeMods,
  validationResult,
  inactiveSearch,
  inactiveSearchMode,
  activeSearch,
  activeSearchMode,
  availableSortKey,
  availableSortDirection,
}: UseOrderDerivedDataParams): OrderDerived {
  const mods = useMemo(() => scan?.catalog.mods ?? [], [scan]);
  const modByPackageId = useMemo(() => modsByLoadId(mods), [mods]);
  const modByCatalogKey = useMemo(() => modsByCatalogKey(mods), [mods]);
  const aliases = library?.settings.aliases ?? EMPTY_ALIASES;
  const tagDefs = library?.settings.tagDefs ?? EMPTY_TAG_DEFS;
  const modTags = library?.settings.modTags ?? EMPTY_MOD_TAGS;
  const inactiveRows = useInactiveRows({
    mods,
    draft,
    aliases,
    modTags,
    tagDefs,
    modByPackageId,
    inactiveSearch,
    inactiveSearchMode,
    availableSortKey,
    availableSortDirection,
  });
  const activeRows = useMemo(
    () =>
      buildActiveRenderRows(draft?.entries ?? [], {
        query: activeSearch,
        searchMode: activeSearchMode,
        aliases,
        modByPackageId,
        modTags,
        tagDefs,
      }),
    [activeSearch, activeSearchMode, aliases, draft?.entries, modByPackageId, modTags, tagDefs],
  );
  const status = useOrderStatus(
    draft,
    activeMods,
    validationResult,
    scan?.diagnostics ?? EMPTY_DIAGNOSTICS,
    library?.settings.diagnosticSuppressions ?? EMPTY_SUPPRESSIONS,
  );
  const visibleActiveEntryIds = useMemo(() => visibleModEntryIds(activeRows), [activeRows]);
  const activeSourceKeys = useMemo(
    () => sourceKeysForRows(activeRows, modByPackageId),
    [activeRows, modByPackageId],
  );
  const inactiveSourceKeys = useMemo(
    () => sourceKeysForRows(inactiveRows, modByPackageId),
    [inactiveRows, modByPackageId],
  );

  return {
    mods,
    modByPackageId,
    modByCatalogKey,
    inactiveRows,
    activeRows,
    ...status,
    inactiveSourceKeys,
    visibleActiveEntryIds,
    activeSourceKeys,
  };
}

type UseInactiveModsParams = {
  mods: ModMetadataDto[];
  draft: ModListDto | null;
  aliases: DisplayAliasDto[];
  modTags: ModTagBindingDto[];
  tagDefs: TagDefDto[];
  modByPackageId: Map<string, ModMetadataDto>;
  inactiveSearch: string;
  inactiveSearchMode: SearchMode;
  availableSortKey: AvailableModSortKey;
  availableSortDirection: SortDirection;
};

function useInactiveRows({
  mods,
  draft,
  aliases,
  modTags,
  tagDefs,
  modByPackageId,
  inactiveSearch,
  inactiveSearchMode,
  availableSortKey,
  availableSortDirection,
}: UseInactiveModsParams): InactiveRenderRow[] {
  const orderedRows = useMemo(
    () =>
      buildInactiveRows(draft?.entries ?? [], mods, {
        aliases,
        modByPackageId,
        sortKey: availableSortKey,
        sortDirection: availableSortDirection,
      }),
    [aliases, availableSortDirection, availableSortKey, draft?.entries, modByPackageId, mods],
  );
  const search = useMemo(
    () =>
      compileSmartModSearch(inactiveSearch, {
        aliases,
        modByPackageId,
        modTags,
        tagDefs,
      }),
    [aliases, inactiveSearch, modByPackageId, modTags, tagDefs],
  );
  return useMemo(
    () => searchOrderRows(orderedRows, search, inactiveSearchMode),
    [orderedRows, search, inactiveSearchMode],
  );
}

function visibleModEntryIds(rows: ReturnType<typeof buildActiveRenderRows>): string[] {
  return rows.flatMap((row) =>
    row.kind === 'entry' && row.entry.kind === 'mod' ? [row.entryId] : [],
  );
}

/**
 * Source keys for the visible active rows, resolved against the live catalog.
 *
 * The identity stored on an entry keeps the source key it had when the mod was
 * added, which is wrong as soon as the mod moves between the Workshop and local
 * folders. Prefetching must follow where the mod is now.
 */
function sourceKeysForRows(
  rows: readonly (InactiveRenderRow | ReturnType<typeof buildActiveRenderRows>[number])[],
  modByPackageId: Map<string, ModMetadataDto>,
) {
  return rows.flatMap((row) => {
    if (row.kind === 'catalog') return [row.mod.sourceKey];
    if (row.kind === 'entry' && row.entry.kind === 'mod') {
      return [resolveSourceKey(row.entry.identity, modByPackageId)];
    }
    if (row.kind === 'child') return [resolveSourceKey(row.child.identity, modByPackageId)];
    return [];
  });
}

function useOrderStatus(
  draft: ModListDto | null,
  activeMods: string[],
  validationResult: ValidateOrderDto | null,
  scanDiagnostics: DiagnosticDto[],
  rules: DiagnosticSuppressionDto[],
) {
  const diagnostics = useMemo(
    () => deriveDiagnosticState(scanDiagnostics, validationResult, rules),
    [validationResult, scanDiagnostics, rules],
  );
  const draftActiveMods = useMemo(
    () => (draft ? flattenModListEntries(draft.entries) : []),
    [draft],
  );
  const gameActiveModsKey = useMemo(() => activeModsKey(activeMods), [activeMods]);
  return {
    diagnostics,
    activeCount: draftActiveMods.length,
    draftActiveModsKey: activeModsKey(draftActiveMods),
    gameActiveModsKey,
  };
}
