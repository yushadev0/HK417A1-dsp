/**
 * Tasarım token'ları — renk, yazı ölçeği ve süreler için TEK kaynak.
 * Bileşenler hex değeri yazmaz; CSS'te Tailwind sınıfları (index.css'teki @theme), JS'te
 * (3D sahne, grafikler) doğrudan `palette` kullanılır.
 *
 * Tema açık: model siyah olduğu için koyu zeminde kayboluyordu.
 *
 * Kontrast (WCAG, metin): primary 17,8:1 · secondary 8,0:1 · tertiary 6,4:1 (surface);
 * en düşük tertiary/stage 4,8:1; vurgu metni 5,6:1; vurgu üstü beyaz 5,6:1;
 * seçili sekme üstü beyaz 10,5:1 (dolgu/zemin 9,2:1).
 */

export type AlgorithmColorKey = "brute" | "greedy" | "ga" | "aco";

export interface Palette {
  bg: string;
  surface: string;
  raised: string;
  separator: string;
  textPrimary: string;
  textSecondary: string;
  textTertiary: string;
  /** Tek vurgu rengi (arayüz): birincil buton, seçili sıra, aktif adım, odak halkası. */
  accent: string;
  onAccent: string;
  /** Yalnızca ihlal ve hata. Başka hiçbir şey kırmızı olmaz. */
  danger: string;
  /** 3D sahne zemini. */
  stage: string;
  /** 3D'de aktif parça vurgusu (ışıma) — siyah model üstünde parlak kehribar. */
  highlight: string;
  /** Model dosyası yoksa yer tutucu kutular. */
  placeholder: string;
  /** Seçici (segmented) aktif sekmesi: koyu dolgu, beyaz yazı. Vurgu rengi değil; o birincil eyleme ayrılmış. */
  selected: string;
  onSelected: string;
  /** Anahtar (switch) topuzu ve kapalı ray. */
  knob: string;
  switchOff: string;
  /** Her algoritmanın grafikteki sabit rengi; GA'nın iki sürümü aynı renk, çizgi stili farklı. */
  algorithms: Record<AlgorithmColorKey, string>;
}

export const palette: Palette = {
  bg: "#EEF0F3",
  surface: "#FFFFFF",
  raised: "#F2F4F6",
  separator: "#D5DAE0",
  textPrimary: "#16181B",
  textSecondary: "#4B5159",
  textTertiary: "#5A6068",
  accent: "#9A5800",
  onAccent: "#FFFFFF",
  danger: "#C62828",
  stage: "#DDE1E6",
  highlight: "#F2A21B",
  placeholder: "#8A9099",
  selected: "#3A4048",
  onSelected: "#FFFFFF",
  knob: "#FFFFFF",
  switchOff: "#AEB4BC",
  algorithms: { brute: "#4E545D", greedy: "#7346D1", ga: "#1F68C9", aco: "#0B7D55" },
};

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
  /** Parça etiketinin görünmeden/kaybolmadan önceki bekleme süresi (ms) — titremeyi önler. */
  hoverInMs: 120,
  hoverOutMs: 200,
} as const;

/** Yerleşim ölçüleri (px). */
export const layout = {
  /** Sunum modunda sağdaki yüzen zaman çizelgesinin genişliği ve kenar boşluğu. */
  railWidth: 360,
  railInset: 16,
} as const;

/** Token'ları CSS değişkenlerine yazar (Tailwind @theme bunları kullanır). */
export function applyTokens(presentation: boolean): void {
  const root = document.documentElement;
  for (const [name, value] of Object.entries(palette)) {
    if (typeof value === "string") root.style.setProperty(`--t-${kebab(name)}`, value);
  }
  const scale = presentation ? typeScale.presentation : typeScale.normal;
  for (const [name, px] of Object.entries(scale)) {
    root.style.setProperty(`--fs-${name}`, `${px}px`);
  }
  root.style.setProperty("--ui-ms", `${motion.uiMs}ms`);
}

function kebab(name: string): string {
  return name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
}
