import type { ModListEntryDto, ModListGroupChildDto, ModMetadataDto } from '@/commands';
import type { CompiledSmartSearch } from '@/domain/mod-list/smart-search';

export type SearchMode = 'filter' | 'highlight';

export type SearchRowState = { position: number; matched: boolean };

export type SearchResultRow<Row> = Row & { search: SearchRowState };

type OrderSearchRow =
  | { kind: 'entry'; entry: ModListEntryDto }
  | { kind: 'child'; child: ModListGroupChildDto; parent: { id: string; name: string } }
  | { kind: 'catalog'; mod: ModMetadataDto };

export function searchOrderRows<Row extends OrderSearchRow>(
  rows: Row[],
  search: CompiledSmartSearch,
  mode: SearchMode,
): SearchResultRow<Row>[] {
  const groupsWithMatches = new Set<string>();
  const results = rows.map((row, index) => {
    const matched = !search.isEmpty && matchesRow(row, search);
    if (matched && row.kind === 'child') groupsWithMatches.add(row.parent.id);
    return { ...row, search: { position: index + 1, matched } };
  });

  if (search.isEmpty || mode === 'highlight') return results;
  return results.filter(
    (row) =>
      row.search.matched ||
      (row.kind === 'entry' && row.entry.kind === 'group' && groupsWithMatches.has(row.entry.id)),
  );
}

function matchesRow(row: OrderSearchRow, search: CompiledSmartSearch): boolean {
  if (row.kind === 'catalog') return search.matchesMod(row.mod);
  if (row.kind === 'child') {
    return search.matchesIdentity(row.child.identity, { groupName: row.parent.name });
  }
  if (row.entry.kind === 'separator') return search.matchesSeparator(row.entry.title);
  return row.entry.kind === 'mod' && search.matchesIdentity(row.entry.identity);
}
