/**
 * Çalışma yapılandırması, görünen adlar ve renkler. Algoritma/maliyet mantığı içermez:
 * yalnızca isteği kurar ve backend'in döndürdüğünü etiketler.
 */
import type {
  AlgorithmInfo,
  Constraints,
  LabelState,
  Mode,
  ModelOut,
  ParamValue,
  RunRequest,
} from "../api/types";
import type { AlgorithmColorKey, Palette } from "../ui/tokens";

/** Arayüzdeki sabit koşu listesi. GA'nın iki sürümü aynı parametrelerle koşar. */
export const RUN_PRESETS = [
  { label: "brute", algorithm: "brute" },
  { label: "greedy", algorithm: "greedy" },
  { label: "ga_elitizmsiz", algorithm: "ga", fixed: { elite_count: 0 } },
  { label: "ga_elitizmli", algorithm: "ga" },
  { label: "aco", algorithm: "aco" },
] as const satisfies readonly {
  label: string;
  algorithm: string;
  fixed?: Record<string, ParamValue>;
}[];

export type PresetLabel = (typeof RUN_PRESETS)[number]["label"];

export interface RunConfig {
  enabled: Record<PresetLabel, boolean>;
  /** algoritma → parametre → değer (GA parametreleri iki GA koşusunda ortak). */
  params: Record<string, Record<string, ParamValue>>;
  /** Yalnızca elitizmli GA'nın elit sayısı (elitizmsizde her zaman 0). */
  eliteCount: number;
  mode: Mode;
  constraints: Constraints;
  violationPenalty: number;
  includeBody: boolean;
  seed: number;
}

export function defaultParams(
  algorithms: AlgorithmInfo[],
): Record<string, Record<string, ParamValue>> {
  return Object.fromEntries(
    algorithms.map((a) => [
      a.name,
      Object.fromEntries(a.params.map((p) => [p.name, p.default as ParamValue])),
    ]),
  );
}

export function defaultConfig(algorithms: AlgorithmInfo[]): RunConfig {
  const params = defaultParams(algorithms);
  const ga = params["ga"];
  const elite = ga?.["elite_count"];
  return {
    enabled: { brute: true, greedy: true, ga_elitizmsiz: true, ga_elitizmli: true, aco: true },
    params,
    eliteCount: typeof elite === "number" && elite > 0 ? elite : 3,
    mode: "disassembly+assembly",
    constraints: "precedence",
    violationPenalty: 0,
    includeBody: false,
    seed: 42,
  };
}

/** Kısıtsız modda brute-force anlamsızdır (backend de reddeder); seçenek kapanır. */
export function isPresetAvailable(label: PresetLabel, constraints: Constraints): boolean {
  return !(label === "brute" && constraints === "none");
}

export function buildRunRequest(config: RunConfig): RunRequest {
  const algorithms = RUN_PRESETS.filter(
    (p) => config.enabled[p.label] && isPresetAvailable(p.label, config.constraints),
  ).map((preset) => {
    const params: Record<string, ParamValue> = { ...(config.params[preset.algorithm] ?? {}) };
    if (preset.algorithm === "ga") {
      params["elite_count"] = "fixed" in preset ? preset.fixed.elite_count : config.eliteCount;
    }
    return { name: preset.algorithm, label: preset.label, params };
  });
  const free = config.constraints === "none";
  return {
    algorithms,
    mode: config.mode,
    constraints: config.constraints,
    violation_penalty: free ? config.violationPenalty : 0,
    include_body: free && config.includeBody,
    cost_overrides: { penalties: {}, parts: {} },
    seed: config.seed,
  };
}

/** Bir koşunun kaç iterasyon süreceği (yakınsama ekseninin %100'ü). */
export function expectedIterations(
  algorithm: string,
  params: Record<string, ParamValue>,
  model: ModelOut | undefined,
): number {
  const num = (key: string) => {
    const v = params[key];
    return typeof v === "number" && v > 0 ? v : 1;
  };
  switch (algorithm) {
    case "ga":
      return num("generations");
    case "aco":
      return num("iterations");
    case "brute":
      return Math.max(model?.valid_sequence_count ?? 1, 1);
    default:
      return 1;
  }
}

export interface LabelStyle {
  name: string;
  color: string;
  dashed: boolean;
}

/** Görünen ad, renk ve çizgi stili. Elitizmsiz GA kesikli çizgiyle ayrılır. */
export function labelStyle(
  algorithm: string,
  params: Record<string, ParamValue>,
  algorithms: AlgorithmInfo[] | undefined,
  colors: Pick<Palette, "algorithms" | "textSecondary">,
): LabelStyle {
  const info = algorithms?.find((a) => a.name === algorithm);
  const base = info?.label ?? algorithm;
  const color =
    algorithm in colors.algorithms
      ? colors.algorithms[algorithm as AlgorithmColorKey]
      : colors.textSecondary;
  if (algorithm === "ga") {
    const elitist = Number(params["elite_count"] ?? 0) > 0;
    return { name: `GA · ${elitist ? "elitizmli" : "elitizmsiz"}`, color, dashed: !elitist };
  }
  return { name: base, color, dashed: false };
}

/** Oynatılacak varsayılan sıra: en düşük maliyet; eşitlikte listedeki ilk (brute önde). */
export function bestLabel(labels: Pick<LabelState, "label" | "result">[]): string | null {
  let best: { label: string; cost: number } | null = null;
  for (const l of labels) {
    if (!l.result) continue;
    if (best === null || l.result.best_cost < best.cost) {
      best = { label: l.label, cost: l.result.best_cost };
    }
  }
  return best?.label ?? null;
}
