import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { SearchMode } from '@/features/order/model/list-search';

type OrderSearchModeState = {
  activeSearchMode: SearchMode;
  inactiveSearchMode: SearchMode;
  setActiveSearchMode: (mode: SearchMode) => void;
  setInactiveSearchMode: (mode: SearchMode) => void;
};

/** Remembers each panel's search mode as a local preference. */
export const useOrderSearchModeStore = create<OrderSearchModeState>()(
  persist(
    (set) => ({
      activeSearchMode: 'filter',
      inactiveSearchMode: 'filter',
      setActiveSearchMode: (activeSearchMode) => set({ activeSearchMode }),
      setInactiveSearchMode: (inactiveSearchMode) => set({ inactiveSearchMode }),
    }),
    { name: 'rimr-order-search-mode' },
  ),
);
