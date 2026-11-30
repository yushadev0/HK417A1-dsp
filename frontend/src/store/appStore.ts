import { create } from "zustand";
import { persist } from "zustand/middleware";

import { DEFAULT_THEME, type ThemeName } from "../ui/tokens";

interface AppState {
  presentation: boolean;
  shadows: boolean;
  theme: ThemeName;
  togglePresentation: () => void;
  setPresentation: (value: boolean) => void;
  setShadows: (value: boolean) => void;
  setTheme: (theme: ThemeName) => void;
}

/** Tema ve gölge tercihi tarayıcıda hatırlanır; sunum modu her açılışta kapalı başlar. */
export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      presentation: false,
      shadows: true,
      theme: DEFAULT_THEME,
      togglePresentation: () => set((s) => ({ presentation: !s.presentation })),
      setPresentation: (presentation) => set({ presentation }),
      setShadows: (shadows) => set({ shadows }),
      setTheme: (theme) => set({ theme }),
    }),
    {
      name: "hk417a1-gorunum",
      partialize: (s) => ({ shadows: s.shadows, theme: s.theme }),
    },
  ),
);
