/**
 * Çalışma yapılandırması, görünen adlar ve renkler. Algoritma/maliyet mantığı içermez:
 * yalnızca isteği kurar ve backend'in döndürdüğünü etiketler.
 */
import type {
  AlgorithmInfo,
  ParamSchema,
  Constraints,
  LabelState,
  Mode,
  ModelOut,
  ParamValue,
  RunRequest,
} from "../api/types";
import { currentLang, translator, type Translator } from "../i18n";
import { count } from "../ui/format";
import type { AlgorithmColorKey, Palette } from "../ui/tokens";

/** Çeviri: bileşenlerde `useT()`, testte/React dışında o anki dil. */
type I18n = Pick<Translator, "t" | "pick" | "lang">;
const current = (): I18n => translator(currentLang());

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

/**
 * Hesaplama bütçesi. "sunum": parametre şemasındaki küçük sunum değerleri (eğriler gerçekten
 * iner, algoritmalar her zaman optimumu bulmaz); "varsayilan": tam bütçe.
 */
export type Budget = "sunum" | "varsayilan";

export interface RunConfig {
  budget: Budget;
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
  budget: Budget = "sunum",
): Record<string, Record<string, ParamValue>> {
  return Object.fromEntries(
    algorithms.map((a) => [
      a.name,
      Object.fromEntries(a.params.map((p) => [p.name, budgetValue(p, budget)])),
    ]),
  );
}

function budgetValue(p: ParamSchema, budget: Budget): ParamValue {
  const small = budget === "sunum" ? p.presentation : null;
  return (small ?? p.default) as ParamValue;
}

/** Bütçe değişince yalnızca sunum değeri olan parametreler (popülasyon, nesil…) değişir. */
export function applyBudget(
  params: RunConfig["params"],
  algorithms: AlgorithmInfo[],
  budget: Budget,
): RunConfig["params"] {
  const next = { ...params };
  for (const a of algorithms) {
    const current = { ...(next[a.name] ?? {}) };
    for (const p of a.params) {
      if (p.presentation !== null && p.presentation !== undefined) {
        current[p.name] = budgetValue(p, budget);
      }
    }
    next[a.name] = current;
  }
  return next;
}

/** Bütçenin kısa açıklaması, şemadan: "GA 20 × 30 · ACO 5 × 10". */
export function budgetSummary(algorithms: AlgorithmInfo[], budget: Budget): string {
  return algorithms
    .map((a) => {
      const values = a.params
        .filter((p) => p.presentation !== null && p.presentation !== undefined)
        .map((p) => String(budgetValue(p, budget)));
      return values.length > 0 ? `${a.name.toUpperCase()} ${values.join(" × ")}` : null;
    })
    .filter((x): x is string => x !== null)
    .join(" · ");
}

export function defaultConfig(algorithms: AlgorithmInfo[], budget: Budget = "sunum"): RunConfig {
  const params = defaultParams(algorithms, budget);
  const ga = params["ga"];
  const elite = ga?.["elite_count"];
  return {
    budget,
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

/**
 * Algoritma kutusunda bir bakışta okunacak özet: o koşunun en belirleyici parametreleri.
 * Yalnızca yapılandırmadaki değerleri biçimler; hesap yapmaz.
 */
export function presetSummary(
  label: PresetLabel,
  config: RunConfig,
  model: Pick<ModelOut, "parts" | "valid_sequence_count"> | undefined,
  { t, pick, lang }: I18n = current(),
): string {
  if (!isPresetAvailable(label, config.constraints)) return t("summary.unavailable");
  const preset = RUN_PRESETS.find((p) => p.label === label);
  const params = preset ? (config.params[preset.algorithm] ?? {}) : {};
  const n = (key: string) => count(Number(params[key] ?? 0), lang);
  switch (label) {
    case "brute":
      return t("summary.brute", { count: count(model?.valid_sequence_count ?? 0, lang) });
    case "greedy": {
      const start = String(params["start"] ?? "");
      const part = model?.parts.find((p) => p.id === start);
      return part
        ? t("summary.greedyStart", { part: pick(part.name, part.name_en) })
        : t("summary.greedyAuto");
    }
    case "ga_elitizmsiz":
      return t("summary.ga", { population: n("population"), generations: n("generations") });
    case "ga_elitizmli":
      return t("summary.gaElite", {
        population: n("population"),
        generations: n("generations"),
        elite: count(config.eliteCount, lang),
      });
    case "aco":
      return t("summary.aco", { ants: n("ants"), iterations: n("iterations") });
  }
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
  { t, pick }: I18n = current(),
): LabelStyle {
  const info = algorithms?.find((a) => a.name === algorithm);
  const base = info ? pick(info.label, info.label_en) : algorithm;
  const color =
    algorithm in colors.algorithms
      ? colors.algorithms[algorithm as AlgorithmColorKey]
      : colors.textSecondary;
  if (algorithm === "ga") {
    const elitist = Number(params["elite_count"] ?? 0) > 0;
    return {
      name: t(elitist ? "algo.gaElitist" : "algo.gaNonElitist"),
      color,
      dashed: !elitist,
    };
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
