/** Bir algoritmanın parametre kontrolleri; şemadan (`/algorithms`) üretilir. */
import type { AlgorithmInfo, ModelOut, ParamSchema, ParamValue } from "../api/types";
import { useT } from "../i18n";
import type { RunConfig } from "../lib/runs";
import { useConfigStore } from "../store/configStore";
import { Slider } from "../ui/controls";

export function AlgorithmParams({
  algo,
  config,
  model,
  advanced,
}: {
  algo: AlgorithmInfo;
  config: RunConfig;
  model: ModelOut;
  advanced: boolean;
}) {
  const { t } = useT();
  const setParam = useConfigStore((s) => s.setParam);
  // elite_count koşuya özgüdür (elitizmli kutusunda ayrıca gösterilir).
  const params = algo.params.filter((p) => p.advanced === advanced && p.name !== "elite_count");
  if (params.length === 0) {
    return advanced ? null : (
      <p className="text-caption text-tertiary">{t("params.noBasicParams")}</p>
    );
  }
  return (
    <>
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
    </>
  );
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
  const { t, pick } = useT();
  const label = pick(spec.label, spec.label_en);
  if (spec.kind === "str") {
    // Açgözlü başlangıç kuralı: otomatik veya bir parça (kısıtlı modda yalnızca baştakiler).
    const parts = model.parts.filter(
      (p) => !p.body && (constraints === "none" || p.after.length === 0),
    );
    return (
      <label className="flex items-center justify-between gap-3">
        <span>
          <span className="text-body text-primary">{label}</span>
          <span className="ml-2 text-caption text-tertiary">{spec.name}</span>
        </span>
        <select
          value={String(value)}
          onChange={(e) => onChange(e.target.value)}
          className="h-9 min-w-0 rounded-control bg-surface px-2 text-body text-primary"
        >
          <option value={String(spec.default)}>{t("params.auto")}</option>
          {parts.map((p) => (
            <option key={p.id} value={p.id}>
              {pick(p.name, p.name_en)}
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
      label={label}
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
