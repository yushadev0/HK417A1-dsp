/**
 * Klavye kısayolları: boşluk = oynat/duraklat, ←/→ = adım, 1–4 = hız, P = sunum modu,
 * C = sinematik kamera (sunum modunda).
 */

export const SPEEDS = [0.5, 1, 2, 4] as const;
export type Speed = (typeof SPEEDS)[number];

export type ShortcutAction =
  | { type: "toggle-play" }
  | { type: "step"; delta: -1 | 1 }
  | { type: "speed"; speed: Speed }
  | { type: "presentation" }
  | { type: "cinematic" };

interface KeyLike {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  target?: EventTarget | null;
}

const EDITABLE = new Set(["INPUT", "TEXTAREA", "SELECT"]);

function isEditable(target: EventTarget | null | undefined): boolean {
  if (!target || typeof target !== "object" || !("tagName" in target)) return false;
  const el = target as { tagName: string; isContentEditable?: boolean; type?: string };
  // Form alanlarında (kaydırıcı dahil) tuşlar alanın kendisine aittir.
  return EDITABLE.has(el.tagName) || el.isContentEditable === true;
}

export function shortcutFor(event: KeyLike): ShortcutAction | null {
  if (event.ctrlKey || event.metaKey || event.altKey) return null;
  if (isEditable(event.target)) return null;
  switch (event.key) {
    case " ":
      return { type: "toggle-play" };
    case "ArrowLeft":
      return { type: "step", delta: -1 };
    case "ArrowRight":
      return { type: "step", delta: 1 };
    case "p":
    case "P":
      return { type: "presentation" };
    case "c":
    case "C":
      return { type: "cinematic" };
    case "1":
    case "2":
    case "3":
    case "4":
      return { type: "speed", speed: SPEEDS[Number(event.key) - 1] ?? 1 };
    default:
      return null;
  }
}
