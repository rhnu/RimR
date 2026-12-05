import type { ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import { ButtonGroup } from '@/components/ui/button-group';
import { Row } from '@/components/ui/layout';
import type { AvailableModSortKey, SortDirection } from '@/domain/mods/available-mods';
import { SortDirectionButton } from '@/features/order/ui/order-toolbar';
import { ListSearchInput } from './list-search';

const availableSortKeys: ReadonlyArray<AvailableModSortKey> = [
  'name',
  'packageId',
  'author',
  'source',
  'modifiedAt',
];

export function InactivePanelActions({
  search,
  navigation,
  sortKey,
  sortDirection,
  onSearchChange,
  onSortKeyChange,
  onToggleSortDirection,
}: {
  search: string;
  navigation: ComponentProps<typeof ListSearchInput>['navigation'];
  sortKey: AvailableModSortKey;
  sortDirection: SortDirection;
  onSearchChange: (value: string) => void;
  onSortKeyChange: (value: AvailableModSortKey) => void;
  onToggleSortDirection: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Row gap={1} className="@max-[16rem]:flex-wrap">
      <ListSearchInput
        value={search}
        onValueChange={onSearchChange}
        label={t('order.searchInactive')}
        navigation={navigation}
      />
      <ButtonGroup className="ml-auto max-w-full shrink-0">
        <select
          value={sortKey}
          onChange={(event) => onSortKeyChange(event.target.value as AvailableModSortKey)}
          className="h-7 min-w-0 border border-input-border bg-background px-1.5 text-xs"
          aria-label={t('order.aria.sortAvailable')}
        >
          {availableSortKeys.map((key) => (
            <option key={key} value={key}>
              {t(`order.sort.${key}`)}
            </option>
          ))}
        </select>
        <SortDirectionButton direction={sortDirection} onToggle={onToggleSortDirection} />
      </ButtonGroup>
    </Row>
  );
}
