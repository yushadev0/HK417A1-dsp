import { useEffect, useState } from "react";

import { useCancelRun, useScenario, useScenarioIndex, useStartRun } from "../api/queries";
import type { AlgorithmInfo, ModelOut, ParamSchema, ParamValue } from "../api/types";
import {
  budgetSummary,
  buildRunRequest,
  expectedIterations,
  isPresetAvailable,
  labelStyle,
  RUN_PRESETS,
  type RunConfig,
} from "../lib/runs";
import { useConfigStore } from "../store/configStore";
import { palette } from "../ui/tokens";
import { useRunStore } from "../store/runStore";
import {
  Button,
  Disclosure,
  Icon,
  NumberField,
  Segmented,
  SectionTitle,
  Slider,
  Switch,
} from "../ui/controls";

const BUDGET_OPTIONS = [
  { value: "sunum" as const, label: "Sunum" },
  { value: "varsayilan" as const, label: "Tam" },
];

const MODE_OPTIONS = [
  { value: "disassembly" as const, label: "Sökme" },
  { value: "assembly" as const, label: "Takma" },
  { value: "disassembly+assembly" as const, label: "Sökme + takma" },
];

export function ParamsPanel({
  algorithms,
  model,
}: {
  algorithms: AlgorithmInfo[];
  model: ModelOut;
}) {
  const config = useConfigStore((s) => s.config);
  const update = useConfigStore((s) => s.update);
  const setEnabled = useConfigStore((s) => s.setEnabled);
  const reset = useConfigStore((s) => s.reset);
  const setBudget = useConfigStore((s) => s.setBudget);
  const status = useRunStore((s) => s.status);
  const runId = useRunStore((s) => s.runId);
  const error = useRunStore((s) => s.error);
  const start = useStartRun();
  const cancel = useCancelRun();

  if (!config) return null;
  const running = status === "running" || status === "starting";
  const request = buildRunRequest(config);
  const nothingSelected = request.algorithms.length === 0;

  const run = () => {
    const store = useRunStore.getState();
    store.starting();
    start.mutate(request, {
      onSuccess: (created) =>
        store.begin({
          runId: created.run_id,
          seed: request.seed ?? 42,
          settings: {
            mode: request.mode ?? "disassembly+assembly",
            constraints: request.constraints ?? "precedence",
            violation_penalty: request.violation_penalty ?? 0,
            include_body: request.include_body ?? false,
            cost_overrides: { penalties: {}, parts: {} },
          },
          labels: request.algorithms.map((a) => ({
            label: a.label ?? a.name,
            algorithm: a.name,
            params: (a.params ?? {}) as Record<string, ParamValue>,
            expected: expectedIterations(
              a.name,
              (a.params ?? {}) as Record<string, ParamValue>,
              model,
            ),
          })),
        }),
      onError: (e) => useRunStore.getState().failStart(e.message),
    });
  };

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-3" aria-labelledby="algoritmalar">
        <SectionTitle>
          <span id="algoritmalar">Algoritmalar</span>
        </SectionTitle>
        {RUN_PRESETS.map((preset) => {
          const style = labelStyle(
            preset.algorithm,
            "fixed" in preset ? preset.fixed : { elite_count: config.eliteCount },
            algorithms,
            palette,
          );
          const available = isPresetAvailable(preset.label, config.constraints);
          return (
            <Switch
              key={preset.label}
              label={style.name}
              hint={available ? preset.label : "Kısıtsız modda kapalı (13! sıra)"}
              checked={available && config.enabled[preset.label]}
              disabled={!available || running}
              onChange={(v) => setEnabled(preset.label, v)}
            />
          );
        })}
      </section>

      <section className="flex flex-col gap-4" aria-labelledby="problem">
        <SectionTitle>
          <span id="problem">Problem</span>
        </SectionTitle>
        <Segmented
          label="Kapsam"
          options={MODE_OPTIONS}
          value={config.mode}
          onChange={(mode) => update({ mode })}
        />
        <Switch
          label="Öncelik kuralları"
          hint={
            config.constraints === "precedence"
              ? "Yalnızca geçerli sıralar"
              : "Deney modu: kural dışı sıralar serbest"
          }
          checked={config.constraints === "precedence"}
          onChange={(v) => update({ constraints: v ? "precedence" : "none" })}
        />
        {config.constraints === "none" && (
          <>
            <Slider
              label="İhlal cezası"
              technical="violation_penalty"
              kind="int"
              unit="sn"
              min={0}
              max={50}
              value={config.violationPenalty}
              onChange={(violationPenalty) => update({ violationPenalty })}
            />
            <Switch
              label="Gövde ve namlu da sökülsün"
              hint="include_body"
              checked={config.includeBody}
              onChange={(includeBody) => update({ includeBody })}
            />
          </>
        )}
        <div className="flex flex-col gap-1">
          <Segmented
            label="Hesaplama bütçesi"
            options={BUDGET_OPTIONS}
            value={config.budget}
            onChange={(budget) => setBudget(budget, algorithms)}
          />
          <p className="text-caption text-tertiary">
            {budgetSummary(algorithms, config.budget)}
            {config.budget === "sunum" && " · küçük bütçe, her zaman optimum bulunmaz"}
          </p>
        </div>
        <NumberField
          label="Seed"
          technical="seed"
          min={0}
          max={4294967295}
          value={config.seed}
          onChange={(seed) => update({ seed })}
        />
      </section>

      <Disclosure title="Parametreler">
        <AlgorithmParams algorithms={algorithms} config={config} model={model} advanced={false} />
      </Disclosure>
      <Disclosure title="Gelişmiş">
        <AlgorithmParams algorithms={algorithms} config={config} model={model} advanced />
        <Button kind="plain" onClick={() => reset(algorithms)}>
          Varsayılanlara dön
        </Button>
      </Disclosure>

      <div className="flex flex-col gap-2">
        {running ? (
          <Button kind="secondary" onClick={() => runId && cancel.mutate(runId)} disabled={!runId}>
            <Icon name="stop" />
            Durdur
          </Button>
        ) : (
          <Button kind="primary" onClick={run} disabled={nothingSelected}>
            <Icon name="play" />
            Çalıştır
          </Button>
        )}
        {nothingSelected && (
          <p className="text-caption text-tertiary">En az bir algoritma seçin.</p>
        )}
        {status === "error" && error && (
          <p role="alert" className="flex items-start gap-2 text-caption text-danger">
            <Icon name="warning" className="mt-px" />
            {error}
          </p>
        )}
      </div>
    </div>
  );
}

function AlgorithmParams({
  algorithms,
  config,
  model,
  advanced,
}: {
  algorithms: AlgorithmInfo[];
  config: RunConfig;
  model: ModelOut;
  advanced: boolean;
}) {
  const setParam = useConfigStore((s) => s.setParam);
  const update = useConfigStore((s) => s.update);

  return (
    <>
      {algorithms.map((algo) => {
        const params = algo.params.filter(
          (p) => p.advanced === advanced && p.name !== "elite_count",
        );
        const showElite = !advanced && algo.name === "ga";
        if (params.length === 0 && !showElite) return null;
        return (
          <div key={algo.name} className="flex flex-col gap-3">
            <h3 className="text-body font-medium text-secondary">{algo.label}</h3>
            {params.map((p) => (
              <ParamControl
                key={p.name}
                spec={p}
                value={config.params[algo.name]?.[p.name] ?? p.default}
                model={model}
                constraints={config.constraints}
                onChange={(v) => setParam(algo.name, p.name, v)}
              />
            ))}
            {showElite && (
              <Slider
                label="Elit birey sayısı (elitizmli GA)"
                technical="elite_count"
                kind="int"
                min={1}
                max={eliteMax(algo)}
                value={config.eliteCount}
                onChange={(eliteCount) => update({ eliteCount })}
              />
            )}
          </div>
        );
      })}
    </>
  );
}

function eliteMax(algo: AlgorithmInfo): number {
  return algo.params.find((p) => p.name === "elite_count")?.maximum ?? 10;
}

function ParamControl({
  spec,
  value,
  model,
  constraints,
  onChange,
}: {
  spec: ParamSchema;
  value: ParamValue;
  model: ModelOut;
  constraints: RunConfig["constraints"];
  onChange: (value: ParamValue) => void;
}) {
  if (spec.kind === "str") {
    // Açgözlü başlangıç kuralı: otomatik veya bir parça (kısıtlı modda yalnızca baştakiler).
    const parts = model.parts.filter(
      (p) => !p.body && (constraints === "none" || p.after.length === 0),
    );
    return (
      <label className="flex items-center justify-between gap-3">
        <span>
          <span className="text-body text-primary">{spec.label}</span>
          <span className="ml-2 text-caption text-tertiary">{spec.name}</span>
        </span>
        <select
          value={String(value)}
          onChange={(e) => onChange(e.target.value)}
          className="h-9 rounded-control bg-bg px-2 text-body text-primary"
        >
          <option value={String(spec.default)}>Otomatik</option>
          {parts.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
    );
  }
  const min = spec.minimum ?? 0;
  const max = spec.maximum ?? Math.max(Number(spec.default) * 4, min + 1);
  return (
    <Slider
      label={spec.label}
      technical={spec.name}
      kind={spec.kind}
      min={min}
      max={max}
      step={spec.kind === "float" ? niceStep(min, max) : 1}
      value={Number(value)}
      onChange={onChange}
    />
  );
}

function niceStep(min: number, max: number): number {
  const range = max - min;
  return range <= 1 ? 0.01 : range <= 10 ? 0.1 : 1;
}

/** Kayıt oynatma modu: backend yokken hazır senaryolardan biri seçilip oynatılır. */
export function ScenarioPanel() {
  const index = useScenarioIndex();
  const [file, setFile] = useState<string | null>(null);
  const [request, setRequest] = useState<{ file: string; nonce: number } | null>(null);
  const scenario = useScenario(request?.file ?? null);
  const loadReplay = useRunStore((s) => s.loadReplay);

  const scenarios = index.data?.scenarios ?? [];
  const selected = file ?? scenarios[0]?.file ?? null;
  const data = scenario.data;

  // İstenen senaryo hazır olunca (her "Oynat" basışında bir kez) oynatmaya aktar.
  useEffect(() => {
    if (data && request) loadReplay(data.title, data.state);
  }, [data, request, loadReplay]);

  return (
    <div className="flex flex-col gap-4">
      <SectionTitle>Hazır senaryolar</SectionTitle>
      <p className="text-caption text-secondary">
        Backend'e ulaşılamadı. Önceden hesaplanmış sonuçlar oynatılıyor; yeni çalışma başlatılamaz.
      </p>
      {index.isError && (
        <p role="alert" className="flex items-start gap-2 text-caption text-danger">
          <Icon name="warning" className="mt-px" />
          Senaryo listesi okunamadı.
        </p>
      )}
      <div role="radiogroup" aria-label="Senaryo" className="flex flex-col gap-2">
        {scenarios.map((s) => {
          const active = s.file === selected;
          return (
            <button
              key={s.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => setFile(s.file)}
              className={`flex flex-col items-start gap-1 rounded-control px-3 py-2 text-left transition-colors duration-200 ${active ? "bg-raised" : "hover:bg-raised"}`}
            >
              <span className="flex items-center gap-2 text-body text-primary">
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 rounded-full ${active ? "bg-accent" : "bg-separator"}`}
                />
                {s.title}
              </span>
              {s.description && (
                <span className="pl-4 text-caption text-tertiary">{s.description}</span>
              )}
            </button>
          );
        })}
      </div>
      <Button
        kind="primary"
        onClick={() =>
          selected && setRequest((r) => ({ file: selected, nonce: (r?.nonce ?? 0) + 1 }))
        }
        disabled={!selected}
      >
        <Icon name="play" />
        Senaryoyu oynat
      </Button>
    </div>
  );
}
