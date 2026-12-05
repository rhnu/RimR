import type {
  DisplayAliasDto,
  ModListEntryDto,
  ModListGroupChildDto,
  ModMetadataDto,
} from '@/commands';
import type { AvailableModSortKey, SortDirection } from '@/domain/mods/available-mods';
import type { SearchResultRow } from './list-search';

export type InactiveRow =
  | {
      kind: 'catalog';
      id: string;
      mod: ModMetadataDto;
      depth: 0;
      missing: false;
    }
  | {
      kind: 'entry';
      id: string;
      entry: ModListEntryDto;
      entryId: string;
      depth: 0;
      missing: boolean;
    }
  | {
      kind: 'child';
      id: string;
      groupId: string;
      child: ModListGroupChildDto;
      parent: Extract<ModListEntryDto, { kind: 'group' }>;
      depth: 1;
      missing: boolean;
    };

export type InactiveRenderRow = SearchResultRow<InactiveRow>;

export type InactiveSortOptions = {
  aliases: DisplayAliasDto[];
  modByPackageId: Map<string, ModMetadataDto>;
  sortKey: AvailableModSortKey;
  sortDirection: SortDirection;
};
