import { useEffect, useRef } from "react";

import type { AlgorithmInfo } from "../api/types";
import { useT, type MessageKey } from "../i18n";
import type { Plan, PlanStep } from "../lib/playback";
import { labelStyle } from "../lib/runs";
import { SPEEDS, type Speed } from "../lib/shortcuts";
import { useAppStore } from "../store/appStore";
import { usePlaybackStore } from "../store/playbackStore";
import { useRunStore } from "../store/runStore";
import { Button, Icon, Kbd, Segmented, Switch } from "../ui/controls";
import { multiplier, seconds } from "../ui/format";
import { palette } from "../ui/tokens";
import { useReducedMotion } from "../ui/useReducedMotion";

const PHASE_KEY = {
  disassembly: "phase.disassembly",
  assembly: "phase.assembly",
} as const satisfies Record<PlanStep["phase"], MessageKey>;

/**
 * Oynatma ve adım şeridi. `bar`: alttaki yatay çubuk. `rail`: sunum modunda sağdaki yüzen,
 * yukarıdan aşağı akan panel (sinematik kamera seçeneği yalnızca burada).
 */
export function Timeline({
  plan,
  partNames,
  algorithms,
  layout = "bar",
}: {
  plan: Plan | null;
  partNames: Record<string, string>;
  algorithms: AlgorithmInfo[];
  layout?: "bar" | "rail";
}) {
  const i18n = useT();
  const { t } = i18n;
  const presentation = useAppStore((s) => s.presentation);
  const cinematic = usePlaybackStore((s) => s.cinematic);
  const rail = layout === "rail";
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
        {order.length === 0 ? t("timeline.empty") : t("timeline.waiting")}
      </div>
    );
  }

  return (
    <div className={`flex flex-col gap-3 ${rail ? "h-full min-h-0" : ""}`}>
      <div className={`flex gap-3 ${rail ? "flex-col" : "flex-wrap items-center"}`}>
        <label className={`flex gap-2 ${rail ? "flex-col" : "items-center"}`}>
          <span className="text-caption text-secondary">{t("timeline.sequence")}</span>
          <select
            value={selectedLabel ?? ""}
            onChange={(e) => select(e.target.value || null)}
            className={`h-9 rounded-control bg-raised px-2 text-body text-primary ${rail ? "w-full" : ""}`}
          >
            {playable.map((l) => {
              const run = labels[l];
              const name = run
                ? labelStyle(run.algorithm, run.params, algorithms, palette, i18n).name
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

        <div
          className={`flex items-center gap-1 ${rail ? "w-full" : ""}`}
          role="group"
          aria-label={t("rail.label")}
        >
          <Button
            kind="plain"
            ariaLabel={t("timeline.prev")}
            title={t("timeline.prev")}
            onClick={() => step(-1)}
            disabled={stepIndex <= 0 && !midStep && !finished}
          >
            <Kbd k="left" />
          </Button>
          <Button
            kind={rail ? "primary" : "secondary"}
            ariaLabel={playing ? t("timeline.pauseKey") : t("timeline.playKey")}
            title={playing ? t("timeline.pauseKey") : t("timeline.playKey")}
            onClick={togglePlaying}
            className={rail ? "flex-1" : "min-w-36"}
          >
            <Icon name={playing ? "pause" : "play"} />
            {playing ? t("timeline.pause") : finished ? t("timeline.restart") : t("timeline.play")}
            <Kbd k="space" tone={rail ? "onAccent" : "default"} />
          </Button>
          <Button
            kind="plain"
            ariaLabel={t("timeline.next")}
            title={t("timeline.next")}
            onClick={() => step(1)}
            disabled={stepIndex >= steps.length - 1}
          >
            <Kbd k="right" />
          </Button>
        </div>

        <div className={rail ? "" : "w-80"}>
          <Segmented<Speed>
            label={cinematic ? t("timeline.speedCinematic") : t("timeline.speed")}
            hideLabel
            options={SPEEDS.map((s, i) => ({
              value: s,
              label: multiplier(s),
              shortcut: String(i + 1),
            }))}
            value={speed}
            onChange={setSpeed}
            disabled={cinematic}
          />
        </div>

        {rail && (
          <Switch
            label={t("timeline.cinematic")}
            shortcut="C"
            hint={t("timeline.cinematicHint")}
            checked={cinematic}
            onChange={usePlaybackStore.getState().setCinematic}
          />
        )}

        <CurrentStep
          step={current}
          total={steps.length}
          name={current ? (partNames[current.part] ?? current.part) : ""}
          finished={finished}
          wrap={rail}
        />

        {violations > 0 && (
          <span
            className={`${rail ? "" : "ml-auto"} inline-flex items-center gap-2 text-body font-medium text-danger`}
            role="status"
          >
            <Icon name="warning" />
            {t("analysis.violations", { count: violations })}
          </span>
        )}
      </div>

      {rail || !presentation || steps.length <= 30 ? (
        <StepStrip
          steps={steps}
          activeIndex={finished ? -1 : stepIndex}
          partNames={partNames}
          onSelect={go}
          vertical={rail}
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
  wrap,
}: {
  step: PlanStep | undefined;
  total: number;
  name: string;
  finished: boolean;
  wrap: boolean;
}) {
  const { t } = useT();
  if (!step) return null;
  if (finished) {
    return <span className="text-body text-secondary">{t("timeline.done", { count: total })}</span>;
  }
  return (
    <span
      className={`tabular flex min-w-0 items-baseline gap-x-2 text-body ${wrap ? "flex-wrap" : ""}`}
      aria-live="polite"
    >
      <span className="text-secondary">
        {t("timeline.step", { index: step.index + 1, total, phase: t(PHASE_KEY[step.phase]) })}
      </span>
      <span className="font-semibold text-primary">{name}</span>
      <span className="text-secondary">{seconds(step.cost.base_time)}</span>
      {step.penalties.map((p) => (
        <span
          key={p.kind}
          className={`text-caption ${p.kind === "violation" ? "text-danger" : "text-tertiary"}`}
        >
          + {t(`penalty.${p.kind}`)} {seconds(p.seconds)}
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
  vertical,
}: {
  steps: PlanStep[];
  activeIndex: number;
  partNames: Record<string, string>;
  onSelect: (index: number) => void;
  vertical: boolean;
}) {
  const { t } = useT();
  const container = useRef<HTMLOListElement>(null);
  const reduced = useReducedMotion();
  const playing = usePlaybackStore((s) => s.playing);

  // Oynarken anında kaydır (hızlı oynatmada yumuşak kaydırma her adımda kesiliyor).
  useEffect(() => {
    const el = container.current?.querySelector<HTMLElement>(`[data-step="${activeIndex}"]`);
    el?.scrollIntoView({
      behavior: reduced || playing ? "auto" : "smooth",
      block: vertical ? "center" : "nearest",
      inline: vertical ? "nearest" : "center",
    });
  }, [activeIndex, reduced, playing, vertical]);

  return (
    <ol
      ref={container}
      className={
        vertical
          ? "flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto pr-1"
          : "flex gap-1 overflow-x-auto pb-1"
      }
      aria-label={t("timeline.steps")}
    >
      {steps.map((step) => {
        const active = step.index === activeIndex;
        const phaseStart = step.index > 0 && steps[step.index - 1]?.phase !== step.phase;
        const done = activeIndex >= 0 ? step.index < activeIndex : false;
        return (
          <li
            key={step.index}
            className={`flex shrink-0 items-stretch ${
              phaseStart
                ? vertical
                  ? "mt-3 border-t border-separator pt-3"
                  : "ml-3 border-l border-separator pl-3"
                : ""
            }`}
          >
            <button
              type="button"
              data-step={step.index}
              onClick={() => onSelect(step.index)}
              aria-current={active ? "step" : undefined}
              aria-label={`${t("timeline.stepLabel", {
                index: step.index + 1,
                phase: t(PHASE_KEY[step.phase]),
                part: partNames[step.part] ?? step.part,
              })}${step.violated ? t("timeline.violatedSuffix") : ""}`}
              className={`flex flex-col items-start rounded-control px-2 py-1 text-left transition-colors duration-200 ${vertical ? "w-full" : ""} ${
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
                {step.index === 0 || phaseStart ? ` · ${t(PHASE_KEY[step.phase])}` : ""}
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
