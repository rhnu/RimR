import { useMemo, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { useVirtualizer, type Virtualizer } from '@tanstack/react-virtual';
import { useTranslation } from 'react-i18next';
import { Loader2, RefreshCw } from 'lucide-react';
import type { SteamWorkshopLogDto, SteamWorkshopLogEntryDto } from '@/commands';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { FilterInput } from '@/components/ui/filter-input';
import { Col, Row } from '@/components/ui/layout';
import { useSteamWorkshopLog } from '@/queries/logs';

export function SteamWorkshopTab() {
  const query = useSteamWorkshopLog();
  const { refetch } = query;
  const [search, setSearch] = useState('');
  const parentRef = useRef<HTMLDivElement>(null);

  const entries = useMemo(() => query.data?.entries ?? [], [query.data]);
  const filtered = useMemo(() => filterWorkshopEntries(entries, search), [entries, search]);
  const virtualizer = useVirtualizer({
    count: filtered.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 36,
    overscan: 10,
  });

  const hasData = query.data != null;
  const onRefresh = () => void refetch();

  return (
    <Col>
      <SteamWorkshopToolbar
        search={search}
        onSearchChange={setSearch}
        installedCount={query.data?.found ? query.data.totalInstalled : undefined}
        filteredCount={filtered.length}
        totalCount={entries.length}
        isFetching={query.isFetching}
        onRefresh={onRefresh}
      />
      <SteamWorkshopBody
        isError={query.isError}
        isFetching={query.isFetching}
        hasData={hasData}
        data={query.data}
        filtered={filtered}
        hasSearch={!!search}
        parentRef={parentRef}
        virtualizer={virtualizer}
        onRefresh={onRefresh}
      />
    </Col>
  );
}

function SteamWorkshopToolbar({
  search,
  onSearchChange,
  installedCount,
  filteredCount,
  totalCount,
  isFetching,
  onRefresh,
}: {
  search: string;
  onSearchChange: (value: string) => void;
  installedCount: number | undefined;
  filteredCount: number;
  totalCount: number;
  isFetching: boolean;
  onRefresh: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Row wrap>
      <FilterInput
        value={search}
        onValueChange={onSearchChange}
        label={t('logs.steam.searchPlaceholder')}
        className="mr-auto h-8 w-32 max-w-xs flex-1 text-xs"
      />
      {installedCount !== undefined ? (
        <>
          <span className="text-xs text-muted-foreground">
            {t('logs.steam.installedCount', { count: installedCount })}
          </span>
          <Badge variant="secondary">
            {filteredCount}/{totalCount}
          </Badge>
        </>
      ) : null}
      <Button variant="outline" size="sm" onClick={onRefresh} disabled={isFetching}>
        {isFetching ? (
          <Loader2 className="size-4 animate-spin" />
        ) : (
          <RefreshCw className="size-4" />
        )}
        {t('logs.steam.refresh')}
      </Button>
    </Row>
  );
}

function SteamWorkshopBody({
  isError,
  isFetching,
  hasData,
  data,
  filtered,
  hasSearch,
  parentRef,
  virtualizer,
  onRefresh,
}: {
  isError: boolean;
  isFetching: boolean;
  hasData: boolean;
  data: SteamWorkshopLogDto | undefined;
  filtered: SteamWorkshopLogEntryDto[];
  hasSearch: boolean;
  parentRef: RefObject<HTMLDivElement | null>;
  virtualizer: Virtualizer<HTMLDivElement, Element>;
  onRefresh: () => void;
}) {
  const { t } = useTranslation();

  if (isError) {
    return (
      <div className="rounded-slight border border-border p-3 text-sm text-destructive">
        {t('logs.steam.loadError')}
      </div>
    );
  }

  if (!hasData && !isFetching) {
    return (
      <Col className="items-center rounded-slight border border-border p-8">
        <p className="text-sm text-muted-foreground">{t('logs.steam.notLoaded')}</p>
        <Button size="sm" onClick={onRefresh}>
          <RefreshCw className="size-4" />
          {t('logs.steam.refresh')}
        </Button>
      </Col>
    );
  }

  if (data && !data.found) {
    return (
      <div className="rounded-slight border border-border p-3">
        <p className="text-sm text-muted-foreground">{t('logs.steam.notFound')}</p>
        {data.acfPath ? (
          <p className="mt-1 font-mono text-xs wrap-anywhere text-muted-foreground">
            {data.acfPath}
          </p>
        ) : null}
      </div>
    );
  }

  if (data && filtered.length === 0) {
    return (
      <div className="rounded-slight border border-border p-3 text-sm text-muted-foreground">
        {hasSearch ? t('logs.steam.noMatch') : t('logs.steam.noEntries')}
      </div>
    );
  }

  return <SteamWorkshopList parentRef={parentRef} filtered={filtered} virtualizer={virtualizer} />;
}

function SteamWorkshopList({
  parentRef,
  filtered,
  virtualizer,
}: {
  parentRef: RefObject<HTMLDivElement | null>;
  filtered: SteamWorkshopLogEntryDto[];
  virtualizer: Virtualizer<HTMLDivElement, Element>;
}) {
  const { t } = useTranslation();
  return (
    <div className="overflow-x-auto rounded-slight border border-border">
      <div className="min-w-[60rem]">
        <Row
          gap={2}
          className="border-b border-border bg-muted/40 px-3 py-1 text-xs font-medium text-muted-foreground"
        >
          <span className="flex-1">{t('logs.steam.columnMod')}</span>
          <span className="w-40">{t('logs.steam.columnPackageId')}</span>
          <span className="w-28">{t('logs.steam.columnFileId')}</span>
          <span className="w-44">{t('logs.steam.columnUpdated')}</span>
          <span className="w-44">{t('logs.steam.columnLatest')}</span>
          <span className="w-44">{t('logs.steam.columnTouched')}</span>
        </Row>
        <div ref={parentRef} className="h-[calc(100vh-250px)] overflow-auto">
          <div style={{ height: virtualizer.getTotalSize(), position: 'relative', width: '100%' }}>
            {virtualizer.getVirtualItems().map((virtualItem) => (
              <SteamWorkshopRow
                key={virtualItem.key}
                entry={filtered[virtualItem.index]}
                style={{
                  position: 'absolute',
                  top: virtualItem.start,
                  left: 0,
                  width: '100%',
                  height: virtualItem.size,
                }}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function SteamWorkshopRow({
  entry,
  style,
}: {
  entry: SteamWorkshopLogEntryDto;
  style: CSSProperties;
}) {
  const { t } = useTranslation();
  return (
    <Row gap={2} style={style} className="border-b border-border px-3 text-sm">
      <span className="flex-1 truncate" title={entry.modName ?? undefined}>
        {entry.modName ?? t('logs.steam.unknownMod')}
      </span>
      <span
        className="w-40 truncate font-mono text-xs text-muted-foreground"
        title={entry.packageId ?? undefined}
      >
        {entry.packageId ?? '—'}
      </span>
      <span
        className="w-28 truncate font-mono text-xs text-muted-foreground"
        title={entry.publishedFileId}
      >
        {entry.publishedFileId}
      </span>
      <span
        className="w-44 text-xs text-muted-foreground"
        title={entry.manifest ? `${t('logs.steam.manifest')}: ${entry.manifest}` : undefined}
      >
        {entry.installed ? formatTimestamp(entry.timeUpdatedMs) : t('logs.steam.detailsOnly')}
      </span>
      <span
        className="w-44 text-xs text-muted-foreground"
        title={
          entry.latestManifest ? `${t('logs.steam.manifest')}: ${entry.latestManifest}` : undefined
        }
      >
        {formatTimestamp(entry.latestTimeUpdatedMs)}
      </span>
      <span className="w-44 text-xs text-muted-foreground">
        {formatTimestamp(entry.timeTouchedMs)}
      </span>
    </Row>
  );
}

function filterWorkshopEntries(
  entries: SteamWorkshopLogEntryDto[],
  search: string,
): SteamWorkshopLogEntryDto[] {
  if (!search.trim()) return entries;
  const q = search.toLowerCase();
  return entries.filter(
    (e) =>
      e.publishedFileId.toLowerCase().includes(q) ||
      (e.modName?.toLowerCase().includes(q) ?? false) ||
      (e.packageId?.toLowerCase().includes(q) ?? false),
  );
}

const timestamp = new Intl.DateTimeFormat(undefined, { dateStyle: 'short', timeStyle: 'medium' });

function formatTimestamp(ms: number | null): string {
  return ms === null ? '—' : timestamp.format(ms);
}
