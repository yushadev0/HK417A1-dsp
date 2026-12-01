import { beforeEach, describe, expect, it } from "vitest";

import type { AlgorithmInfo, StepCost } from "../api/types";
import { en, tr } from "../i18n/strings";
import { format as formatMessage, translator, useLangStore } from "../i18n";
import { count, multiplier, parseNumberInput, percent, seconds } from "../ui/format";
import { palette } from "../ui/tokens";
import { bentoLayout } from "./bento";
import { layeredLayout } from "./graphLayout";
import {
  activePenalties,
  buildPlan,
  navigateTarget,
  SEEK_EPSILON,
  partFactors,
  pathPoints,
  pointOnPath,
  removedBefore,
  splitHingeFactor,
  stepAt,
} from "./playback";
import {
  applyBudget,
  bestLabel,
  budgetSummary,
  buildRunRequest,
  defaultConfig,
  expectedIterations,
  labelStyle,
  presetSummary,
} from "./runs";
import { firstReach, toCurve, yDomain } from "./series";
import { shortcutFor } from "./shortcuts";
import { checkModelNodes } from "./validate";

const step = (over: Partial<StepCost>): StepCost => ({
  phase: "disassembly",
  part: "x",
  base_time: 2,
  tool_penalty: 0,
  orientation_penalty: 0,
  branch_penalty: 0,
  violation_penalty: 0,
  violated: false,
  total: 2,
  ...over,
});

const text = { description: "", description_en: "" };
const ALGORITHMS: AlgorithmInfo[] = [
  { name: "brute", label: "Brute-force", label_en: "Brute force", ...text, params: [] },
  {
    name: "ga",
    label: "Genetik algoritma",
    label_en: "Genetic algorithm",
    ...text,
    params: [
      {
        name: "population",
        label: "Popülasyon",
        label_en: "Population",
        kind: "int",
        default: 60,
        advanced: false,
        ...text,
        presentation: 20,
      },
      {
        name: "generations",
        label: "Nesil",
        label_en: "Generations",
        kind: "int",
        default: 200,
        advanced: false,
        ...text,
        presentation: 30,
      },
      {
        name: "elite_count",
        label: "Elit",
        label_en: "Elite",
        kind: "int",
        default: 3,
        advanced: false,
        ...text,
      },
    ],
  },
  { name: "aco", label: "Karınca kolonisi", label_en: "Ant colony", ...text, params: [] },
];

// Testler varsayılan olarak Türkçe çalışır; İngilizce testler dili kendisi verir.
beforeEach(() => useLangStore.getState().setLang("tr"));

describe("format", () => {
  it("Türkçe sayı biçimi", () => {
    expect(seconds(184.5)).toBe("184,5 sn");
    expect(seconds(0.391, 2)).toBe("0,39 sn");
    expect(percent(0.023)).toBe("%2,3");
    expect(count(138600)).toBe("138.600");
    expect(multiplier(0.5)).toBe("0,5×");
  });

  it("İngilizce sayı biçimi", () => {
    expect(seconds(184.5, 1, "en")).toBe("184.5 s");
    expect(percent(0.023, "en")).toBe("2.3%");
    expect(count(138600, "en")).toBe("138,600");
    expect(multiplier(0.5, "en")).toBe("0.5×");
  });
});

describe("i18n", () => {
  it("iki sözlük aynı anahtarları ve aynı yer tutucuları taşır", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(tr).sort());
    const holes = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
    for (const key of Object.keys(tr) as (keyof typeof tr)[]) {
      expect(holes(en[key]), key).toEqual(holes(tr[key]));
    }
  });

  it("yer tutucular dolar, dil değişince metin değişir", () => {
    expect(formatMessage("tr", "analysis.violations", { count: 2 })).toBe("2 ihlal");
    expect(formatMessage("en", "analysis.violations", { count: 2 })).toBe("2 violations");
    useLangStore.getState().setLang("en");
    expect(seconds(1)).toBe("1.0 s");
  });

  it("veriden gelen iki dilli alan: İngilizcesi yoksa Türkçesi", () => {
    expect(translator("en").pick("Şarjör", "Magazine")).toBe("Magazine");
    expect(translator("en").pick("Şarjör", "")).toBe("Şarjör");
    expect(translator("tr").pick("Şarjör", "Magazine")).toBe("Şarjör");
  });
});

describe("parseNumberInput", () => {
  it("Türkçe ve noktalı yazım, sınırlar, tam sayı", () => {
    expect(parseNumberInput("0,25", "float", 0, 1)).toBe(0.25);
    expect(parseNumberInput("0.25", "float", 0, 1)).toBe(0.25);
    expect(parseNumberInput(" 60 ", "int", 4, 1000)).toBe(60);
    expect(parseNumberInput("1.000", "int", 4, 5000)).toBe(1000);
    expect(parseNumberInput("12,6", "int", 0, 50)).toBe(13);
    expect(parseNumberInput("7 sn", "int", 0, 50)).toBe(7);
    expect(parseNumberInput("9999", "int", 4, 1000)).toBe(1000);
    expect(parseNumberInput("-3", "float", 0, 1)).toBe(0);
    expect(parseNumberInput("abc", "int", 0, 10)).toBeNull();
    expect(parseNumberInput("", "int", 0, 10)).toBeNull();
  });

  it("İngilizce yazım: binlik virgül, ondalık nokta; tek virgül yine ondalık", () => {
    expect(parseNumberInput("1,000", "int", 4, 5000, "en")).toBe(1000);
    expect(parseNumberInput("1,000.5", "float", 0, 5000, "en")).toBe(1000.5);
    expect(parseNumberInput("0,25", "float", 0, 1, "en")).toBe(0.25);
    expect(parseNumberInput("7 s", "int", 0, 50, "en")).toBe(7);
  });
});

describe("playback", () => {
  const breakdown = [
    step({ part: "a", base_time: 4 }),
    step({ part: "b", base_time: 2, tool_penalty: 2, orientation_penalty: 3 }),
    step({ phase: "assembly", part: "b", base_time: 1, violated: true, violation_penalty: 5 }),
  ];
  const plan = buildPlan(breakdown, 0.5);

  it("süreler maliyetle orantılı, ceza hareketten önce", () => {
    expect(plan.steps.map((s) => [s.penaltyStart, s.moveStart, s.end])).toEqual([
      [0, 0, 2],
      [2, 4.5, 5.5],
      [5.5, 8, 8.5],
    ]);
    expect(plan.duration).toBe(8.5);
    expect(plan.steps[1]?.penalties.map((p) => p.kind)).toEqual(["tool", "orientation"]);
  });

  it("sökme 0→1, takma 1→0", () => {
    expect([plan.steps[0]?.from, plan.steps[0]?.to]).toEqual([0, 1]);
    expect([plan.steps[2]?.from, plan.steps[2]?.to]).toEqual([1, 0]);
    expect(plan.steps[2]?.violated).toBe(true);
  });

  it("zamandan adım ve ceza etiketi", () => {
    expect(stepAt(plan, 0)).toBe(0);
    expect(stepAt(plan, 1.99)).toBe(0);
    expect(stepAt(plan, 2)).toBe(1);
    expect(stepAt(plan, 100)).toBe(2);
    expect(stepAt(buildPlan([], 1), 0)).toBe(-1);
    expect(activePenalties(plan, 3).map((p) => p.kind)).toEqual(["tool", "orientation"]);
    expect(activePenalties(plan, 5)).toEqual([]);
  });

  it("zamandan parça konumları (ileri ve geri atlamada aynı)", () => {
    expect(Object.fromEntries(partFactors(plan, 0))).toEqual({ a: 0, b: 0 });
    expect(partFactors(plan, 1).get("a")).toBeCloseTo(0.5);
    expect(Object.fromEntries(partFactors(plan, 5.5))).toEqual({ a: 1, b: 1 });
    expect(Object.fromEntries(partFactors(plan, 100))).toEqual({ a: 1, b: 0 });
    // Yalnız takma modu: parça başta sökülmüş durumda başlar.
    const assemblyOnly = buildPlan([step({ phase: "assembly", part: "c" })], 1);
    expect(partFactors(assemblyOnly, 0).get("c")).toBe(1);
  });

  it("adım sınırı: yuvarlanmış zaman önceki adıma düşmez", () => {
    expect(stepAt(plan, 2 - 1e-9)).toBe(1);
    expect(stepAt(plan, 2 + SEEK_EPSILON)).toBe(1);
    expect(stepAt(plan, 1.9)).toBe(0);
  });

  it("←/→ hedefi: adımın ortasında geri önce adımın başına", () => {
    const at = { midStep: false, finished: false };
    expect(navigateTarget(-1, 1, 3, at)).toBe(0);
    expect(navigateTarget(0, 1, 3, at)).toBe(1);
    expect(navigateTarget(2, 1, 3, at)).toBe(2);
    expect(navigateTarget(1, -1, 3, at)).toBe(0);
    expect(navigateTarget(0, -1, 3, at)).toBe(0);
    expect(navigateTarget(1, -1, 3, { midStep: true, finished: false })).toBe(1);
    expect(navigateTarget(2, -1, 3, { midStep: false, finished: true })).toBe(2);
    expect(navigateTarget(0, 1, 0, at)).toBe(-1);
  });

  it("sökülmüş parçalar ve öteleme", () => {
    expect([...removedBefore(plan, 2)].sort()).toEqual(["a", "b"]);
    expect([...removedBefore(plan, 3)]).toEqual(["a"]);
  });

  it("sökme yolu: köşe noktaları, uzunluğa göre konum, menteşe bölmesi", () => {
    const points = pathPoints([
      { direction: [1, 0, 0], distance: 0.3 },
      { direction: [0, -1, 0], distance: 0.1 },
    ]);
    expect(points).toEqual([
      [0, 0, 0],
      [0.3, 0, 0],
      [0.3, -0.1, 0],
    ]);
    expect(pointOnPath(points, 0)).toEqual([0, 0, 0]);
    const mid = pointOnPath(points, 0.5);
    expect(mid[0]).toBeCloseTo(0.2);
    expect(mid[1]).toBeCloseTo(0);
    const late = pointOnPath(points, 0.875);
    expect(late[0]).toBeCloseTo(0.3);
    expect(late[1]).toBeCloseTo(-0.05);
    const end = pointOnPath(points, 1);
    expect(end[0]).toBeCloseTo(0.3);
    expect(end[1]).toBeCloseTo(-0.1);
    expect(splitHingeFactor(0.25)).toEqual({ path: 0.5, hinge: 0 });
    expect(splitHingeFactor(0.75)).toEqual({ path: 1, hinge: 0.5 });
  });
});

describe("runs", () => {
  it("varsayılan yapılandırma ve istek", () => {
    const config = defaultConfig(ALGORITHMS);
    const request = buildRunRequest(config);
    expect(request.algorithms.map((a) => a.label)).toEqual([
      "brute",
      "greedy",
      "ga_elitizmsiz",
      "ga_elitizmli",
      "aco",
    ]);
    const ga = request.algorithms.filter((a) => a.name === "ga");
    expect(ga.map((a) => a.params?.["elite_count"])).toEqual([0, 3]);
    // Adil karşılaştırma: iki GA koşusu aynı popülasyon ve nesil sayısıyla.
    expect(ga[0]?.params?.["population"]).toBe(ga[1]?.params?.["population"]);
    expect(request.violation_penalty).toBe(0);
    expect(request.include_body).toBe(false);
  });

  it("bütçe: sunum küçük değerler, tam bütçe varsayılanlar; elle girilenler korunur", () => {
    const small = defaultConfig(ALGORITHMS);
    expect(small.budget).toBe("sunum");
    expect(small.params["ga"]).toMatchObject({ population: 20, generations: 30, elite_count: 3 });
    const full = applyBudget(
      { ga: { ...small.params["ga"], elite_count: 5 } },
      ALGORITHMS,
      "varsayilan",
    );
    expect(full["ga"]).toMatchObject({ population: 60, generations: 200, elite_count: 5 });
    expect(budgetSummary(ALGORITHMS, "sunum")).toBe("GA 20 × 30");
    expect(budgetSummary(ALGORITHMS, "varsayilan")).toBe("GA 60 × 200");
  });

  it("kısıtsız modda brute-force çıkar, deney ayarları geçer", () => {
    const config = {
      ...defaultConfig(ALGORITHMS),
      constraints: "none" as const,
      violationPenalty: 5,
      includeBody: true,
    };
    const request = buildRunRequest(config);
    expect(request.algorithms.some((a) => a.name === "brute")).toBe(false);
    expect([request.violation_penalty, request.include_body]).toEqual([5, true]);
  });

  it("algoritma kutusu özeti", () => {
    const config = defaultConfig(ALGORITHMS);
    const model = { parts: [], valid_sequence_count: 138600 };
    expect(presetSummary("brute", config, model)).toBe("138.600 sıranın tümü");
    expect(presetSummary("ga_elitizmsiz", config, model)).toBe("20 birey · 30 nesil");
    expect(presetSummary("ga_elitizmli", config, model)).toBe("20 birey · 30 nesil · 3 elit");
    expect(presetSummary("brute", { ...config, constraints: "none" }, model)).toBe(
      "Kısıtsız modda kapalı",
    );
    const english = translator("en");
    expect(presetSummary("brute", config, model, english)).toBe("All 138,600 sequences");
    expect(presetSummary("ga_elitizmli", config, model, english)).toBe(
      "20 individuals · 30 generations · 3 elite",
    );
    expect(labelStyle("aco", {}, ALGORITHMS, palette, english).name).toBe("Ant colony");
    expect(labelStyle("ga", { elite_count: 0 }, ALGORITHMS, palette, english).name).toBe(
      "GA · non-elitist",
    );
  });

  it("beklenen iterasyon, görünen ad ve en iyi etiket", () => {
    expect(expectedIterations("ga", { generations: 200 }, undefined)).toBe(200);
    expect(expectedIterations("greedy", {}, undefined)).toBe(1);
    expect(labelStyle("ga", { elite_count: 0 }, ALGORITHMS, palette)).toMatchObject({
      name: "GA · elitizmsiz",
      dashed: true,
    });
    expect(labelStyle("ga", { elite_count: 3 }, ALGORITHMS, palette).dashed).toBe(false);
    expect(labelStyle("aco", {}, ALGORITHMS, palette).name).toBe("Karınca kolonisi");
    const result = (cost: number) => ({
      best_sequence: [],
      best_cost: cost,
      violations: 0,
      iterations: 1,
      evaluations: 1,
      elapsed_s: 0,
      breakdown: [],
      history: [],
    });
    expect(
      bestLabel([
        { label: "brute", result: result(181) },
        { label: "ga", result: result(181) },
        { label: "greedy", result: result(187) },
        { label: "aco", result: null },
      ]),
    ).toBe("brute");
  });
});

describe("bentoLayout", () => {
  const items = ["a", "b", "c", "d", "e"] as const;
  const grid = (expanded: (typeof items)[number] | null) =>
    Object.fromEntries(
      [...bentoLayout(items, expanded)].map(([k, c]) => [k, `${c.row}.${c.col}×${c.span}`]),
    );

  it("kapalıyken ikişer dizilir, tek kalan son kutu satırı doldurur", () => {
    expect(grid(null)).toEqual({ a: "1.1×1", b: "1.2×1", c: "2.1×1", d: "2.2×1", e: "3.1×2" });
  });

  it("açılan kutu kendi satırında büyür; üstündekiler oynamaz", () => {
    // Sağ sütundaki d açılınca 2. satırda kalır; satır arkadaşı c alta kayar.
    expect(grid("d")).toEqual({ a: "1.1×1", b: "1.2×1", d: "2.1×2", c: "3.1×1", e: "3.2×1" });
    expect(grid("a")).toEqual({ a: "1.1×2", b: "2.1×1", c: "2.2×1", d: "3.1×1", e: "3.2×1" });
    expect(grid("e")).toEqual(grid(null));
  });
});

describe("series", () => {
  it("ilerleme ekseni ve hedefe ulaşma", () => {
    const curve = toCurve(
      [
        { iteration: 0, best_cost: 200, current_cost: 200, violations: 0, evaluations: 0 },
        { iteration: 50, best_cost: 181, current_cost: 185, violations: 0, evaluations: 0 },
        { iteration: 200, best_cost: 181, current_cost: 181, violations: 0, evaluations: 0 },
      ],
      200,
      "best_cost",
    );
    expect(curve.map((p) => p.progress)).toEqual([0, 25, 100]);
    expect(firstReach(curve, 181)).toBe(25);
    expect(firstReach(curve, 100)).toBeNull();
    expect(yDomain([181, 200])).toEqual([179, 202]);
  });
});

describe("graphLayout", () => {
  it("katmanlar en uzun öncül zincirine göre", () => {
    const nodes = layeredLayout(
      ["a", "b", "c", "d"],
      [
        ["a", "b"],
        ["a", "c"],
        ["b", "d"],
        ["c", "d"],
      ],
      { nodeWidth: 10, nodeHeight: 10, gapX: 0, gapY: 0 },
    );
    expect(Object.fromEntries(nodes.map((n) => [n.id, n.depth]))).toEqual({
      a: 0,
      b: 1,
      c: 1,
      d: 2,
    });
    expect(() =>
      layeredLayout(
        ["a", "b"],
        [
          ["a", "b"],
          ["b", "a"],
        ],
        {
          nodeWidth: 1,
          nodeHeight: 1,
          gapX: 0,
          gapY: 0,
        },
      ),
    ).toThrow(/döngü/);
  });
});

describe("validate", () => {
  it("eksik ve fazla node'lar", () => {
    expect(checkModelNodes(["a", "b", "c"], ["a", "c", "Scene", "x"])).toEqual({
      found: ["a", "c"],
      missing: ["b"],
      extra: ["Scene", "x"],
    });
  });
});

describe("shortcuts", () => {
  it("tuşlar ve form alanları", () => {
    expect(shortcutFor({ key: " " })).toEqual({ type: "toggle-play" });
    expect(shortcutFor({ key: "ArrowRight" })).toEqual({ type: "step", delta: 1 });
    expect(shortcutFor({ key: "3" })).toEqual({ type: "speed", speed: 2 });
    expect(shortcutFor({ key: "P" })).toEqual({ type: "presentation" });
    expect(shortcutFor({ key: "c" })).toEqual({ type: "cinematic" });
    expect(shortcutFor({ key: "p", ctrlKey: true })).toBeNull();
    expect(
      shortcutFor({ key: " ", target: { tagName: "INPUT" } as unknown as EventTarget }),
    ).toBeNull();
  });
});
