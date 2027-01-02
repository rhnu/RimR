import { useCallback, useEffect, useState } from 'react';
import {
  defaultKeyboardCoordinateGetter,
  KeyboardCode,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type KeyboardCoordinateGetter,
} from '@dnd-kit/core';
import { useQueryClient } from '@tanstack/react-query';
import type { CatalogSnapshotDto, ModListDto, SteamWorkshopOpenTarget } from '@/commands';
import { useOrderDraftStore } from '@/stores/order-draft-store';
import { useOrderSearchModeStore } from '@/stores/order-search-mode-store';
import { useWorkspaceStore } from '@/stores/workspace-store';
import { useOpenModFolder, useOpenSteamWorkshopPage } from '@/queries/native';
import { queryKeys } from '@/queries/keys';
import { buildOrderDiff } from '@/domain/mod-list/diff';
import { defaultAvailableSortDirection } from '@/domain/mods/available-mods';
import { useOrderSync } from '@/features/order/hooks/use-order-sync';
import type { OrderDialog } from '@/features/order/types';

import type {
  OrderWorkspaceData,
  OrderDraftState,
  OrderDerived,
  OrderSelection,
  OrderFilters,
} from './workspace-types';

export function useOrderFilters(): OrderFilters {
  const [availableSortKey, setSortKey] = useState<OrderFilters['availableSortKey']>('name');
  const [availableSortDirection, setAvailableSortDirection] =
    useState<OrderFilters['availableSortDirection']>('asc');
  const [inactiveSearch, setInactiveSearch] = useState('');
  const [activeSearch, setActiveSearch] = useState('');
  const searchModes = useOrderSearchModeStore();
  const setAvailableSortKey = useCallback((key: OrderFilters['availableSortKey']) => {
    setSortKey(key);
    setAvailableSortDirection((direction) => defaultAvailableSortDirection(key, direction));
  }, []);
  const toggleAvailableSortDirection = useCallback(() => {
    setAvailableSortDirection((direction) => (direction === 'asc' ? 'desc' : 'asc'));
  }, []);
  return {
    availableSortKey,
    setAvailableSortKey,
    availableSortDirection,
    toggleAvailableSortDirection,
    inactiveSearch,
    setInactiveSearch,
    activeSearch,
    setActiveSearch,
    ...searchModes,
  };
}

// A filtered group header has three drop zones. A full keyboard step can skip one entirely.
const filteredKeyboardCoordinates: KeyboardCoordinateGetter = (event, args) => {
  const { currentCoordinates } = args;
  if (event.code === KeyboardCode.Up || event.code === KeyboardCode.Down) {
    const step = event.code === KeyboardCode.Up ? -6 : 6;
    return { x: currentCoordinates.x, y: currentCoordinates.y + step };
  }
  return defaultKeyboardCoordinateGetter(event, args);
};

export function useOrderSensors(activeFilter: boolean) {
  return useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: activeFilter
        ? filteredKeyboardCoordinates
        : defaultKeyboardCoordinateGetter,
    }),
  );
}

export function useControllerSync(
  data: OrderWorkspaceData,
  draftState: OrderDraftState,
  selection: OrderSelection,
  setDialog: (dialog: OrderDialog) => void,
) {
  return useOrderSync({
    draft: draftState.draft,
    modListDirty: draftState.modListDirty,
    activeMods: data.activeList.data?.activeMods,
    refetchScan: () => data.scan.refetch({ throwOnError: true }).then((result) => result.data),
    refetchActiveList: () =>
      data.activeList.refetch({ throwOnError: true }).then((result) => result.data?.activeMods),
    applyDraft: draftState.applyDraft,
    resetSelections: selection.resetSelections,
    setDialog,
  });
}

export function useOpenHandlers() {
  const { mutate: openModFolder } = useOpenModFolder();
  const { mutate: openSteamWorkshopPage } = useOpenSteamWorkshopPage();
  const handleOpenModFolder = useCallback(
    (sourceKey: string) => openModFolder({ sourceKey }),
    [openModFolder],
  );
  const handleOpenSteamWorkshopPage = useCallback(
    (sourceKey: string, target: SteamWorkshopOpenTarget) =>
      openSteamWorkshopPage({ sourceKey, target }),
    [openSteamWorkshopPage],
  );
  return { handleOpenModFolder, handleOpenSteamWorkshopPage };
}

export function useResetSelectionsOnModListChange(
  currentModList: ModListDto,
  resetSelections: () => void,
) {
  useEffect(() => {
    resetSelections();
  }, [currentModList, resetSelections]);
}

export function useApplyWithDiff(
  data: OrderWorkspaceData,
  draftState: OrderDraftState,
  derived: OrderDerived,
  setDialog: (dialog: OrderDialog) => void,
) {
  const queryClient = useQueryClient();
  return useCallback(() => {
    const draft = draftState.draft;
    const scan = data.scan.data;
    const catalogRevision = data.scan.dataUpdatedAt;
    if (!draft || !scan) return;
    const epoch = useWorkspaceStore.getState().epoch;
    const catalogKey = queryKeys.catalogSnapshot(epoch);
    const isCurrentCatalog = () => {
      const current = queryClient.getQueryState<CatalogSnapshotDto>(catalogKey);
      return (
        current?.data === scan &&
        current.dataUpdatedAt === catalogRevision &&
        current.fetchStatus === 'idle'
      );
    };
    if (!isCurrentCatalog()) return;
    void data.activeList
      .refetch({ throwOnError: true })
      .then((result) => {
        if (
          useWorkspaceStore.getState().epoch !== epoch ||
          useOrderDraftStore.getState().draft !== draft ||
          !isCurrentCatalog()
        )
          return;
        const before = result.data?.activeMods ?? data.activeList.data?.activeMods ?? [];
        const projection = derived.applyProjection;
        const diff = buildOrderDiff(before, projection.activeMods, projection.events);
        setDialog({ kind: 'diffConfirm', action: 'apply', modList: draft, diff, catalogRevision });
      })
      .catch(() => undefined);
  }, [
    data.activeList,
    data.scan.data,
    data.scan.dataUpdatedAt,
    derived.applyProjection,
    draftState.draft,
    queryClient,
    setDialog,
  ]);
}
