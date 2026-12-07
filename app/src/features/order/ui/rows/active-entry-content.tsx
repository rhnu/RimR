import { useTranslation } from 'react-i18next';
import type { ModListEntryDto, ModMetadataDto, DisplayAliasDto } from '@/commands';
import { ModTypeIcon } from '@/components/mod/mod-type-icon';
import { confirmedSource, labelForIdentity } from '@/domain/mods/identity';
import type { Selection } from '@/features/order/types';
import type { WarmFileInfo } from '@/features/order/ui/rows/row-types';
import { ModLoadSource } from './mod-load-source';
import { ListSearchRowName, type RowSearchProps } from '../list-search';

type ActiveEntryContentProps = {
  entry: ModListEntryDto;
  aliases: DisplayAliasDto[];
  mod: ModMetadataDto | undefined;
  modByPackageId: Map<string, ModMetadataDto>;
  searchState: RowSearchProps['searchState'];
  onWarmFileInfo: WarmFileInfo;
  onSelect: (
    entry: ModListEntryDto,
    selection: Selection,
    event?: React.MouseEvent<HTMLButtonElement>,
  ) => void;
};

export function ActiveEntryContent(props: ActiveEntryContentProps) {
  if (props.entry.kind === 'mod') {
    return <ModEntryContent {...props} entry={props.entry} />;
  }
  if (props.entry.kind === 'group') {
    return <GroupEntryContent {...props} entry={props.entry} />;
  }
  return <SeparatorEntryContent {...props} entry={props.entry} />;
}

function ModEntryContent({
  entry,
  aliases,
  mod,
  modByPackageId,
  searchState,
  onWarmFileInfo,
  onSelect,
}: ActiveEntryContentProps & { entry: Extract<ModListEntryDto, { kind: 'mod' }> }) {
  return (
    <>
      <ModTypeIcon hasAssemblies={mod?.hasAssemblies ?? false} sourceKind={mod?.sourceKind} />
      <button
        type="button"
        className="h-full min-w-0 flex-1 truncate text-left text-sm font-medium"
        onPointerDown={() => onWarmFileInfo(confirmedSource(mod)?.sourceKey, true)}
        onFocus={() => onWarmFileInfo(confirmedSource(mod)?.sourceKey, true)}
        onClick={(event) => onSelect(entry, { kind: 'mod', identity: entry.identity }, event)}
      >
        <ListSearchRowName state={searchState}>
          {labelForIdentity(entry.identity, aliases, modByPackageId)}
        </ListSearchRowName>
        <ModLoadSource mod={mod} />
      </button>
    </>
  );
}

function GroupEntryContent({
  entry,
  searchState,
  onSelect,
}: ActiveEntryContentProps & { entry: Extract<ModListEntryDto, { kind: 'group' }> }) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      className="h-full min-w-0 flex-1 truncate text-left text-sm font-medium"
      onClick={(event) => onSelect(entry, { kind: 'group', entryId: entry.id }, event)}
    >
      <ListSearchRowName state={searchState}>{entry.name}</ListSearchRowName>
      <span className="ml-2 text-xs text-muted-foreground">
        {t('order.modsCount', { count: entry.entries.length })}
      </span>
    </button>
  );
}

function SeparatorEntryContent({
  entry,
  searchState,
  onSelect,
}: ActiveEntryContentProps & { entry: Extract<ModListEntryDto, { kind: 'separator' }> }) {
  return (
    <button
      type="button"
      className="h-full min-w-0 flex-1 truncate text-left text-sm font-semibold text-muted-foreground"
      onClick={(event) => onSelect(entry, { kind: 'separator', entryId: entry.id }, event)}
    >
      <ListSearchRowName state={searchState}>{entry.title}</ListSearchRowName>
    </button>
  );
}
