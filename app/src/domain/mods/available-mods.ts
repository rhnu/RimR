export const availableModSortKeys = [
  'name',
  'packageId',
  'author',
  'source',
  'directoryModifiedAt',
  'workshopUpdatedAt',
] as const;

export type AvailableModSortKey = (typeof availableModSortKeys)[number];
export type SortDirection = 'asc' | 'desc';

export function defaultAvailableSortDirection(
  key: AvailableModSortKey,
  textDirection: SortDirection = 'asc',
): SortDirection {
  return key === 'directoryModifiedAt' || key === 'workshopUpdatedAt' ? 'desc' : textDirection;
}
