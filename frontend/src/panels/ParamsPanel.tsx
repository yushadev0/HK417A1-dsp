import { useEffect, useState } from "react";

import { useCancelRun, useScenario, useScenarioIndex, useStartRun } from "../api/queries";
import type { AlgorithmInfo, ModelOut, ParamValue } from "../api/types";
import { budgetSummary, buildRunRequest, expectedIterations } from "../lib/runs";
import { useConfigStore } from "../store/configStore";
import { useRunStore } from "../store/runStore";
import { Button, Icon, NumberField, Segmented, SectionTitle, Slider, Switch } from "../ui/controls";
import { AlgorithmBento } from "./AlgorithmBento";

const BUDGET_OPTIONS = [
  { value: "sunum" as const, label: "Sunum" },
  { value: "varsayilan" as const, label: "Tam" },
];

const MODE_OPTIONS = [
  { value: "disassembly" as const, label: "Sökme" },
  { value: "assembly" as const, label: "Takma" },
  { value: "disassembly+assembly" as const, label: "Sökme + takma" },
];

/**
 * Canlı mod paneli: üstte algoritma kutuları (her biri kendi parametreleriyle), altında tüm
 * algoritmalar için ortak sabitler, en altta panele yapışık "Çalıştır".
 */
export function ParamsPanel({
  algorithms,
  model,
}: {
  algorithms: AlgorithmInfo[];
  model: ModelOut;
}) {
  const config = useConfigStore((s) => s.config);
  const update = useConfigStore((s) => s.update);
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
    <div className="flex min-h-full flex-col gap-8">
      <section className="flex flex-col gap-3" aria-labelledby="algoritmalar">
        <div className="flex items-baseline justify-between gap-2">
          <SectionTitle>
            <span id="algoritmalar">Algoritmalar</span>
          </SectionTitle>
          <span className="text-caption text-tertiary">Ayarlar için kutuya basın</span>
        </div>
        <AlgorithmBento algorithms={algorithms} model={model} config={config} running={running} />
      </section>

      <section className="flex flex-col gap-4" aria-labelledby="sabitler">
        <div className="flex flex-col gap-1">
          <SectionTitle>
            <span id="sabitler">Sabitler</span>
          </SectionTitle>
          <p className="text-caption text-tertiary">Tüm algoritmalar için ortak.</p>
        </div>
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
        <Button kind="plain" className="self-start" onClick={() => reset(algorithms)}>
          Varsayılanlara dön
        </Button>
      </section>

      {/* Panel kaydırılsa da birincil eylem görünür kalır. -bottom-4: aside'ın p-4 boşluğunu da örter. */}
      <div className="sticky -bottom-4 -mx-4 -mb-4 mt-auto flex flex-col gap-2 bg-surface px-4 pt-3 pb-4">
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
