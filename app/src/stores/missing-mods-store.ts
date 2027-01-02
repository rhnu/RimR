import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { KeptPlaceholders } from '@/features/order/model/missing-mods';

type MissingModsState = {
  preferences: KeptPlaceholders[];
  remember: (choice: KeptPlaceholders) => void;
};

/** Remember the user's prompt choices locally, independently of list saves and exports. */
export const useMissingModsStore = create<MissingModsState>()(
  persist(
    (set) => ({
      preferences: [],
      remember: (choice) =>
        set((state) => {
          const preferences = state.preferences.filter(
            (pref) => pref.dataDir !== choice.dataDir || pref.listId !== choice.listId,
          );
          if (choice.loadIds.length > 0) preferences.push(choice);
          return { preferences };
        }),
    }),
    { name: 'rimr-kept-placeholders' },
  ),
);
