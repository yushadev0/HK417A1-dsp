import { useEffect, useRef } from "react";

import type { AlgorithmInfo } from "../api/types";
import type { Plan, PlanStep } from "../lib/playback";
import { labelStyle } from "../lib/runs";
import { SPEEDS, type Speed } from "../lib/shortcuts";
import { useAppStore } from "../store/appStore";
import { usePlaybackStore } from "../store/playbackStore";
import { useRunStore } from "../store/runStore";
import { Button, Icon, Segmented } from "../ui/controls";
import { seconds } from "../ui/format";
import { usePalette } from "../ui/usePalette";
import { useReducedMotion } from "../ui/useReducedMotion";

const PHASE_TEXT = { disassembly: "Sökme", assembly: "Takma" } as const;

export function Timeline({
  plan,
  partNames,
  algorithms,
}: {
  plan: Plan | null;
  partNames: Record<string, string>;
  algorithms: AlgorithmInfo[];
}) {
  const presentation = useAppStore((s) => s.presentation);
  const palette = usePalette();
  const order = useRunStore((s) => s.order);
  const labels = useRunStore((s) => s.labels);
  const { selectedLabel, playing, speed, stepIndex, finished } = usePlaybackStore();
  const { select, togglePlaying, setSpeed, seekTo } = usePlaybackStore.getState();

  const playable = order.filter((l) => labels[l]?.result);
  const steps = plan?.steps ?? [];
  const current = steps[stepIndex];
  const violations = steps.filter((s) => s.violated).length;
  const midStep = usePlaybackStore((s) => s.midStep);
  const go = (index: number) => seekTo(Math.min(Math.max(index, 0), steps.length - 1));
  const step = (delta: -1 | 1) => usePlaybackStore.getState().step(delta, steps.length);

  if (!plan) {
    return (
      <div className="flex h-16 items-center px-1 text-body text-secondary">
        {order.length === 0
          ? "Bir çalışma bitince bulunan sıra burada adım adım oynatılır."
          : "Sonuçlar bekleniyor…"}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2">
          <span className="text-caption text-secondary">Oynatılan sıra</span>
          <select
            value={selectedLabel ?? ""}
            onChange={(e) => select(e.target.value || null)}
            className="h-9 rounded-control bg-raised px-2 text-body text-primary"
          >
            {playable.map((l) => {
              const run = labels[l];
              const name = run
                ? labelStyle(run.algorithm, run.params, algorithms, palette).name
                : l;
              const cost = run?.result?.best_cost;
              return (
                <option key={l} value={l}>
                  {name}
                  {cost !== undefined ? ` — ${seconds(cost)}` : ""}
                </option>
              );
            })}
          </select>
        </label>

        <div className="flex items-center gap-1" role="group" aria-label="Oynatma">
          <Button
            kind="plain"
            ariaLabel="Önceki adım (←)"
            title="Önceki adım (←)"
            onClick={() => step(-1)}
            disabled={stepIndex <= 0 && !midStep && !finished}
          >
            <Icon name="prev" />
          </Button>
          <Button
            kind="secondary"
            ariaLabel={playing ? "Duraklat (boşluk)" : "Oynat (boşluk)"}
            title={playing ? "Duraklat (boşluk)" : "Oynat (boşluk)"}
            onClick={togglePlaying}
            className="w-24"
          >
            <Icon name={playing ? "pause" : "play"} />
            {playing ? "Duraklat" : finished ? "Baştan" : "Oynat"}
          </Button>
          <Button
            kind="plain"
            ariaLabel="Sonraki adım (→)"
            title="Sonraki adım (→)"
            onClick={() => step(1)}
            disabled={stepIndex >= steps.length - 1}
          >
            <Icon name="next" />
          </Button>
        </div>

        <div className="w-56">
          <Segmented<Speed>
            label="Hız (1–4)"
            hideLabel
            options={SPEEDS.map((s) => ({ value: s, label: `${String(s).replace(".", ",")}×` }))}
            value={speed}
            onChange={setSpeed}
          />
        </div>

        <CurrentStep
          step={current}
          total={steps.length}
          name={current ? (partNames[current.part] ?? current.part) : ""}
          finished={finished}
        />

        {violations > 0 && (
          <span
            className="ml-auto inline-flex items-center gap-2 text-body font-medium text-danger"
            role="status"
          >
            <Icon name="warning" />
            {violations} ihlal
          </span>
        )}
      </div>

      {!presentation || steps.length <= 30 ? (
        <StepStrip
          steps={steps}
          activeIndex={finished ? -1 : stepIndex}
          partNames={partNames}
          onSelect={go}
        />
      ) : null}
    </div>
  );
}

function CurrentStep({
  step,
  total,
  name,
  finished,
}: {
  step: PlanStep | undefined;
  total: number;
  name: string;
  finished: boolean;
}) {
  if (!step) return null;
  if (finished) {
    return <span className="text-body text-secondary">Sıra tamamlandı · {total} adım</span>;
  }
  return (
    <span className="tabular flex min-w-0 items-baseline gap-2 text-body" aria-live="polite">
      <span className="text-secondary">
        Adım {step.index + 1}/{total} · {PHASE_TEXT[step.phase]}
      </span>
      <span className="font-semibold text-primary">{name}</span>
      <span className="text-secondary">{seconds(step.cost.base_time)}</span>
      {step.penalties.map((p) => (
        <span
          key={p.kind}
          className={`text-caption ${p.kind === "violation" ? "text-danger" : "text-tertiary"}`}
        >
          + {p.label} {seconds(p.seconds)}
        </span>
      ))}
    </span>
  );
}

function StepStrip({
  steps,
  activeIndex,
  partNames,
  onSelect,
}: {
  steps: PlanStep[];
  activeIndex: number;
  partNames: Record<string, string>;
  onSelect: (index: number) => void;
}) {
  const container = useRef<HTMLOListElement>(null);
  const reduced = useReducedMotion();
  const playing = usePlaybackStore((s) => s.playing);

  // Oynarken anında kaydır (hızlı oynatmada yumuşak kaydırma her adımda kesiliyor).
  useEffect(() => {
    const el = container.current?.querySelector<HTMLElement>(`[data-step="${activeIndex}"]`);
    el?.scrollIntoView({
      behavior: reduced || playing ? "auto" : "smooth",
      block: "nearest",
      inline: "center",
    });
  }, [activeIndex, reduced, playing]);

  return (
    <ol ref={container} className="flex gap-1 overflow-x-auto pb-1" aria-label="Sıranın adımları">
      {steps.map((step) => {
        const active = step.index === activeIndex;
        const phaseStart = step.index > 0 && steps[step.index - 1]?.phase !== step.phase;
        const done = activeIndex >= 0 ? step.index < activeIndex : false;
        return (
          <li
            key={step.index}
            className={`flex shrink-0 items-stretch ${phaseStart ? "ml-3 border-l border-separator pl-3" : ""}`}
          >
            <button
              type="button"
              data-step={step.index}
              onClick={() => onSelect(step.index)}
              aria-current={active ? "step" : undefined}
              aria-label={`Adım ${step.index + 1}: ${PHASE_TEXT[step.phase]} ${partNames[step.part] ?? step.part}${step.violated ? ", kural ihlali" : ""}`}
              className={`flex flex-col items-start rounded-control px-2 py-1 text-left transition-colors duration-200 ${
                active
                  ? "bg-accent text-on-accent"
                  : done
                    ? "bg-bg text-tertiary"
                    : "bg-raised text-primary hover:bg-separator"
              } ${step.violated && !active ? "outline-1 outline-danger" : ""}`}
            >
              <span
                className={`flex items-center gap-1 text-caption ${active ? "" : step.violated ? "text-danger" : "text-tertiary"}`}
              >
                {step.violated && <Icon name="warning" />}
                {step.index + 1}
                {step.index === 0 || phaseStart ? ` · ${PHASE_TEXT[step.phase]}` : ""}
              </span>
              <span className="text-caption font-medium whitespace-nowrap">
                {partNames[step.part] ?? step.part}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
