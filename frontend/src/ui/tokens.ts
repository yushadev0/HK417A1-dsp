/**
 * Tasarım token'ları — renk, yazı ölçeği ve süreler için TEK kaynak.
 * Bileşenler hex değeri yazmaz; CSS'te Tailwind sınıfları (index.css'teki @theme), JS'te
 * (3D sahne, grafikler) bu nesne kullanılır.
 *
 * Kontrast (WCAG, metin): primary 15,2:1 · secondary 8,0:1 · tertiary 5,6:1 (surface üzerinde);
 * en düşük: tertiary / raised 4,98:1. Vurgu üstündeki metin 9,8:1.
 */

export const color = {
  bg: "#0E0F11",
  surface: "#16181B",
  raised: "#1F2226",
  separator: "#2C3036",
  textPrimary: "#ECEDEE",
  textSecondary: "#A9AEB6",
  textTertiary: "#8B9099",
  /** Tek vurgu rengi: aktif parça, birincil buton, seçili sıra, odak halkası. */
  accent: "#F2B13C",
  onAccent: "#16130B",
  /** Yalnızca ihlal ve hata. Başka hiçbir şey kırmızı olmaz. */
  danger: "#FF6B6B",
  /** 3D sahne arka planı (yüzeyle aynı aile, model öne çıksın diye bir ton açık). */
  stage: "#121417",
} as const;

/** Her algoritmanın grafikteki sabit rengi. GA'nın iki sürümü aynı renk, çizgi stili farklı. */
export const algorithmColor: Record<string, string> = {
  brute: "#C5C9D0",
  greedy: "#B48CFF",
  ga: "#5AA9FF",
  aco: "#3FD39B",
};
export const fallbackAlgorithmColor = color.textSecondary;

/** Yazı ölçeği (px). Sunum modunda bir kademe büyür; en küçük metin 17 px olur. */
export const typeScale = {
  normal: { caption: 12, body: 14, headline: 17, title: 22, display: 28 },
  presentation: { caption: 17, body: 17, headline: 22, title: 28, display: 28 },
} as const;

export const motion = {
  /** Arayüz geçişleri (ms). */
  uiMs: 250,
  /** Model saniyesi → animasyon saniyesi (1× hızda). 181 sn'lik sıra ≈ 45 sn sürer. */
  secondsPerModelSecond: 0.25,
  /** prefers-reduced-motion: parça animasyonu kısalır ama kaldırılmaz. */
  reducedFactor: 0.4,
  /** Kayıt oynatma modunda yakınsama eğrilerinin çizilme süresi (ms). */
  replayDrawMs: 3000,
} as const;

export type TypeScaleName = keyof (typeof typeScale)["normal"];

/** Token'ları CSS değişkenlerine yazar (Tailwind @theme bunları kullanır). */
export function applyTokens(presentation: boolean): void {
  const root = document.documentElement.style;
  for (const [name, value] of Object.entries(color)) {
    root.setProperty(`--t-${kebab(name)}`, value);
  }
  const scale = presentation ? typeScale.presentation : typeScale.normal;
  for (const [name, px] of Object.entries(scale)) {
    root.setProperty(`--fs-${name}`, `${px}px`);
  }
  root.setProperty("--ui-ms", `${motion.uiMs}ms`);
}

function kebab(name: string): string {
  return name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
}
