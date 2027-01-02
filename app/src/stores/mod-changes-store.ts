import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { NotifiedEvents, ReminderPreference } from '@/features/mod-changes/model';

type ModChangesState = {
  reminder: ReminderPreference;
  notified: NotifiedEvents;
  setReminder: (reminder: ReminderPreference) => void;
};

export const useModChangesStore = create<ModChangesState>()(
  persist(
    (set) => ({
      reminder: 'game',
      notified: {},
      setReminder: (reminder) => set({ reminder }),
    }),
    { name: 'rimr-mod-changes' },
  ),
);
