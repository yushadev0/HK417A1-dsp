import { useAppStore } from "../store/appStore";
import { palettes, type Palette } from "./tokens";

/** O anki temanın paleti (3D sahne ve grafikler gibi CSS dışı kullanımlar için). */
export function usePalette(): Palette {
  return palettes[useAppStore((s) => s.theme)];
}
