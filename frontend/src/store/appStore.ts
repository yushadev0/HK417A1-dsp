import { create } from "zustand";

interface AppState {
  presentation: boolean;
  shadows: boolean;
  togglePresentation: () => void;
  setPresentation: (value: boolean) => void;
  setShadows: (value: boolean) => void;
}

export const useAppStore = create<AppState>((set) => ({
  presentation: false,
  shadows: true,
  togglePresentation: () => set((s) => ({ presentation: !s.presentation })),
  setPresentation: (presentation) => set({ presentation }),
  setShadows: (shadows) => set({ shadows }),
}));
