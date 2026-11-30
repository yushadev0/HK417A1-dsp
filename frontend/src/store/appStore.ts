import { create } from "zustand";
import { persist } from "zustand/middleware";

interface AppState {
  presentation: boolean;
  shadows: boolean;
  togglePresentation: () => void;
  setPresentation: (value: boolean) => void;
  setShadows: (value: boolean) => void;
}

/** Gölge tercihi tarayıcıda hatırlanır; sunum modu her açılışta kapalı başlar. */
export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      presentation: false,
      shadows: true,
      togglePresentation: () => set((s) => ({ presentation: !s.presentation })),
      setPresentation: (presentation) => set({ presentation }),
      setShadows: (shadows) => set({ shadows }),
    }),
    {
      name: "hk417a1-ayarlar",
      partialize: (s) => ({ shadows: s.shadows }),
    },
  ),
);
