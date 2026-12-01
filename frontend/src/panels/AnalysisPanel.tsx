import "@xyflow/react/dist/style.css";

import { Handle, Position, ReactFlow, type Edge, type Node, type NodeProps } from "@xyflow/react";
import { useMemo, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from "recharts";

import type { AlgorithmInfo, ModelOut } from "../api/types";
import { useT, type Translator } from "../i18n";
import { layeredLayout } from "../lib/graphLayout";
import { removedBefore, type Plan } from "../lib/playback";
import { labelStyle, type LabelStyle } from "../lib/runs";
import { firstReach, toCurve, yDomain, type CurveMetric } from "../lib/series";
import { usePlaybackStore } from "../store/playbackStore";
import { useRunStore, type LabelRun } from "../store/runStore";
import { count, percent, seconds, wholePercent } from "../ui/format";
import { Icon, Segmented, SectionTitle } from "../ui/controls";
import { palette, type Palette } from "../ui/tokens";

const REFERENCE_ONLY = new Set(["brute", "greedy"]);

function useLabels(): { order: string[]; labels: Record<string, LabelRun> } {
  const order = useRunStore((s) => s.order);
  const labels = useRunStore((s) => s.labels);
  return { order, labels };
}

export function AnalysisPanel({
  algorithms,
  model,
  plan,
  partNames,
}: {
  algorithms: AlgorithmInfo[];
  model: ModelOut;
  plan: Plan | null;
  partNames: Record<string, string>;
}) {
  const { t } = useT();
  const { order, labels } = useLabels();
  return (
    <div className="flex flex-col gap-6">
      {order.length === 0 ? (
        <section className="flex flex-col gap-2">
          <SectionTitle>{t("analysis.convergence")}</SectionTitle>
          <p className="text-body text-secondary">{t("analysis.emptyHint")}</p>
        </section>
      ) : (
        <>
          <ConvergenceChart order={order} labels={labels} algorithms={algorithms} />
          <ComparisonTable order={order} labels={labels} algorithms={algorithms} />
        </>
      )}
      <PrecedenceGraph model={model} plan={plan} partNames={partNames} />
    </div>
  );
}

function styleOf(
  run: LabelRun,
  algorithms: AlgorithmInfo[],
  palette: Palette,
  i18n: Translator,
): LabelStyle {
  return labelStyle(run.algorithm, run.params, algorithms, palette, i18n);
}

function optimumOf(labels: Record<string, LabelRun>): number | null {
  const brute = Object.values(labels).find((l) => l.algorithm === "brute" && l.result);
  return brute?.result?.best_cost ?? null;
}

// --- yakınsama ------------------------------------------------------------------------------

function ConvergenceChart({
  order,
  labels,
  algorithms,
}: {
  order: string[];
  labels: Record<string, LabelRun>;
  algorithms: AlgorithmInfo[];
}) {
  const i18n = useT();
  const { t } = i18n;
  const [metric, setMetric] = useState<CurveMetric>("best_cost");
  const optimum = optimumOf(labels);
  const greedy =
    Object.values(labels).find((l) => l.algorithm === "greedy")?.result?.best_cost ?? null;

  const curves = order
    .map((label) => labels[label])
    .filter((run): run is LabelRun => run !== undefined && !REFERENCE_ONLY.has(run.algorithm))
    .map((run) => ({
      run,
      style: styleOf(run, algorithms, palette, i18n),
      curve: toCurve(run.points, run.expected, metric),
    }));

  const values = [
    ...curves.flatMap((c) => c.curve.map((p) => p.value)),
    ...(optimum !== null ? [optimum] : []),
    ...(greedy !== null ? [greedy] : []),
  ];
  const domain = yDomain(values);

  const summary = curves
    .map(({ style, curve }) => {
      const reach = optimum !== null ? firstReach(curve, optimum) : null;
      const last = curve.at(-1)?.value;
      const value = last !== undefined ? seconds(last) : t("analysis.notYet");
      const reached =
        reach !== null ? t("analysis.reached", { percent: wholePercent(Math.round(reach)) }) : "";
      return `${style.name}: ${value}${reached}`;
    })
    .join(". ");

  return (
    <section className="flex flex-col gap-3" aria-labelledby="yakinsama">
      <div className="flex items-baseline justify-between gap-2">
        <SectionTitle>
          <span id="yakinsama">{t("analysis.convergence")}</span>
        </SectionTitle>
        <span className="text-caption text-tertiary">{t("analysis.totalTime")}</span>
      </div>
      <Segmented
        label={t("analysis.metric")}
        hideLabel
        options={[
          { value: "best_cost" as const, label: t("analysis.metric.best") },
          { value: "current_cost" as const, label: t("analysis.metric.current") },
        ]}
        value={metric}
        onChange={setMetric}
      />
      <figure aria-label={t("analysis.chartLabel", { summary })} className="m-0 h-56">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart margin={{ top: 8, right: 12, bottom: 4, left: 0 }}>
            <CartesianGrid stroke={palette.separator} strokeDasharray="2 4" vertical={false} />
            <XAxis
              type="number"
              dataKey="progress"
              domain={[0, 100]}
              ticks={[0, 25, 50, 75, 100]}
              tickFormatter={(v: number) => wholePercent(v)}
              stroke={palette.textTertiary}
              tick={{ fill: palette.textTertiary, fontSize: 12 }}
              tickLine={false}
              allowDuplicatedCategory={false}
            />
            <YAxis
              type="number"
              domain={domain}
              width={44}
              stroke={palette.textTertiary}
              tick={{ fill: palette.textTertiary, fontSize: 12 }}
              tickLine={false}
              tickFormatter={(v: number) => `${Math.round(v)}`}
            />
            {optimum !== null && (
              <ReferenceLine
                y={optimum}
                stroke={palette.textSecondary}
                strokeDasharray="6 4"
                ifOverflow="extendDomain"
              />
            )}
            {greedy !== null && (
              <ReferenceLine
                y={greedy}
                stroke={palette.algorithms.greedy}
                strokeDasharray="1 4"
                strokeWidth={2}
              />
            )}
            {curves.map(({ run, style, curve }) => (
              <Line
                key={run.label}
                data={curve}
                dataKey="value"
                type="stepAfter"
                stroke={style.color}
                strokeWidth={2}
                strokeDasharray={style.dashed ? "6 4" : undefined}
                dot={false}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </figure>
      <ul className="flex flex-col gap-1">
        {optimum !== null && (
          <LegendRow
            sample={{ color: palette.textSecondary, dash: "6 4" }}
            name={t("analysis.optimum")}
            value={seconds(optimum)}
          />
        )}
        {greedy !== null && (
          <LegendRow
            sample={{ color: palette.algorithms.greedy, dash: "1 4", width: 2 }}
            name={t("analysis.greedyBaseline")}
            value={seconds(greedy)}
          />
        )}
        {curves.map(({ run, style }) => (
          <LegendRow
            key={run.label}
            sample={{ color: style.color, dash: style.dashed ? "6 4" : undefined }}
            name={style.name}
            value={run.bestCost !== null ? seconds(run.bestCost) : "—"}
          />
        ))}
      </ul>
    </section>
  );
}

function LegendRow({
  sample,
  name,
  value,
}: {
  sample: { color: string; dash?: string; width?: number };
  name: string;
  value: string;
}) {
  return (
    <li className="flex items-center gap-2 text-caption">
      <svg width="24" height="8" aria-hidden="true" className="shrink-0">
        <line
          x1="0"
          y1="4"
          x2="24"
          y2="4"
          stroke={sample.color}
          strokeWidth={sample.width ?? 2}
          strokeDasharray={sample.dash}
        />
      </svg>
      <span className="text-secondary">{name}</span>
      <span className="tabular ml-auto text-primary">{value}</span>
    </li>
  );
}

// --- karşılaştırma ------------------------------------------------------------------------

function ComparisonTable({
  order,
  labels,
  algorithms,
}: {
  order: string[];
  labels: Record<string, LabelRun>;
  algorithms: AlgorithmInfo[];
}) {
  const i18n = useT();
  const { t } = i18n;
  const selected = usePlaybackStore((s) => s.selectedLabel);
  const select = usePlaybackStore((s) => s.select);
  const optimum = optimumOf(labels);

  return (
    <section className="flex flex-col gap-3" aria-labelledby="karsilastirma">
      <SectionTitle>
        <span id="karsilastirma">{t("analysis.comparison")}</span>
      </SectionTitle>
      <table className="w-full border-separate border-spacing-y-1 text-caption">
        <thead className="text-tertiary">
          <tr>
            <th className="text-left font-medium">{t("analysis.col.algorithm")}</th>
            <th className="pl-2 text-right font-medium whitespace-nowrap">
              {t("analysis.col.best")}
            </th>
            <th className="pl-2 text-right font-medium whitespace-nowrap">
              {t("analysis.col.gap")}
            </th>
            <th className="pl-2 text-right font-medium whitespace-nowrap">
              {t("analysis.col.tried")}
            </th>
            <th className="pl-2 text-right font-medium whitespace-nowrap">
              {t("analysis.col.time")}
            </th>
          </tr>
        </thead>
        <tbody>
          {order.map((label) => {
            const run = labels[label];
            if (!run) return null;
            const style = styleOf(run, algorithms, palette, i18n);
            const cost = run.result?.best_cost ?? run.bestCost;
            const gap = optimum !== null && cost !== null ? cost / optimum - 1 : null;
            const isSelected = selected === label;
            const canPlay = run.result !== null;
            return (
              <tr
                key={label}
                aria-selected={isSelected}
                tabIndex={canPlay ? 0 : -1}
                onClick={() => canPlay && select(label)}
                onKeyDown={(e) => {
                  if (canPlay && (e.key === "Enter" || e.key === " ")) {
                    e.preventDefault();
                    e.stopPropagation();
                    select(label);
                  }
                }}
                className={`${canPlay ? "cursor-pointer" : ""} ${isSelected ? "bg-raised" : "hover:bg-raised/60"}`}
                title={canPlay ? t("analysis.playRow") : undefined}
              >
                <td
                  className={`rounded-l-control py-1.5 pl-2 ${isSelected ? "shadow-[inset_3px_0_0_var(--t-accent)]" : ""}`}
                >
                  <span className="flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ background: style.color }}
                    />
                    <span className="text-primary">{style.name}</span>
                    {run.violations !== null && run.violations > 0 && (
                      <span className="inline-flex items-center gap-1 text-danger">
                        <Icon name="warning" />
                        {t("analysis.violations", { count: run.violations })}
                      </span>
                    )}
                  </span>
                </td>
                <td className="tabular pl-2 whitespace-nowrap text-right text-primary">
                  {cost !== null ? seconds(cost) : statusText(run, i18n)}
                </td>
                <td className="tabular pl-2 whitespace-nowrap text-right text-secondary">
                  {gap !== null ? percent(gap) : "—"}
                </td>
                <td className="tabular pl-2 whitespace-nowrap text-right text-secondary">
                  {run.evaluations > 0 ? count(run.evaluations) : "—"}
                </td>
                <td className="tabular pl-2 whitespace-nowrap rounded-r-control pr-2 text-right text-secondary">
                  {run.elapsed > 0 ? seconds(run.elapsed, 2) : "—"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="text-caption text-tertiary">
        {optimum !== null ? t("analysis.noteWithOptimum") : t("analysis.noteNoOptimum")}
      </p>
    </section>
  );
}

function statusText(run: LabelRun, { t }: Translator): string {
  if (run.status === "error") return t("analysis.rowError");
  if (run.status === "cancelled") return t("analysis.rowCancelled");
  return "…";
}

// --- öncelik grafı ------------------------------------------------------------------------

const NODE_W = 64;
const NODE_H = 40;

interface PartNodeData extends Record<string, unknown> {
  name: string;
  state: "idle" | "removed" | "active" | "violated";
}

function PartNode({ data }: NodeProps<Node<PartNodeData>>) {
  const styles: Record<PartNodeData["state"], string> = {
    idle: "bg-raised text-primary",
    removed: "bg-bg text-tertiary",
    active: "bg-raised text-primary outline-2 outline-accent",
    violated: "bg-raised text-danger outline-2 outline-danger",
  };
  return (
    <div
      className={`flex h-full w-full items-center justify-center gap-1 rounded-control px-1 text-center text-caption leading-tight ${styles[data.state]}`}
    >
      <Handle
        type="target"
        position={Position.Top}
        className="!h-0 !w-0 !min-w-0 !border-0 !bg-transparent"
      />
      {data.state === "violated" && <Icon name="warning" />}
      <span>{data.name}</span>
      <Handle
        type="source"
        position={Position.Bottom}
        className="!h-0 !w-0 !min-w-0 !border-0 !bg-transparent"
      />
    </div>
  );
}

const NODE_TYPES = { part: PartNode };

function PrecedenceGraph({
  model,
  plan,
  partNames,
}: {
  model: ModelOut;
  plan: Plan | null;
  partNames: Record<string, string>;
}) {
  const { t } = useT();
  const includeBody = useRunStore((s) => s.settings?.include_body ?? false);
  const stepIndex = usePlaybackStore((s) => s.stepIndex);
  const finished = usePlaybackStore((s) => s.finished);

  const { edges, layout } = useMemo(() => {
    const ids = model.parts.filter((p) => includeBody || !p.body).map((p) => p.id);
    const kept = model.edges.filter(([a, b]) => ids.includes(a) && ids.includes(b)) as [
      string,
      string,
    ][];
    return {
      edges: kept,
      layout: layeredLayout(ids, kept, {
        nodeWidth: NODE_W,
        nodeHeight: NODE_H,
        gapX: 8,
        gapY: 24,
      }),
    };
  }, [model, includeBody]);

  const removed = plan
    ? removedBefore(plan, finished ? plan.steps.length : stepIndex)
    : new Set<string>();
  const current = plan && !finished ? plan.steps[stepIndex] : undefined;

  const nodes: Node<PartNodeData>[] = layout.map((n) => ({
    id: n.id,
    type: "part",
    position: { x: n.x, y: n.y },
    width: NODE_W,
    height: NODE_H,
    data: {
      name: partNames[n.id] ?? n.id,
      state:
        current?.part === n.id
          ? current.violated
            ? "violated"
            : "active"
          : removed.has(n.id)
            ? "removed"
            : "idle",
    },
  }));
  const flowEdges: Edge[] = edges.map(([a, b]) => ({
    id: `${a}-${b}`,
    source: a,
    target: b,
    style: { stroke: palette.separator, strokeWidth: 1.5 },
  }));

  return (
    <section className="flex flex-col gap-3" aria-labelledby="oncelik">
      <div className="flex items-baseline justify-between gap-2">
        <SectionTitle>
          <span id="oncelik">{t("analysis.graph")}</span>
        </SectionTitle>
        <span className="text-caption text-tertiary">
          {t("analysis.validSequences", { count: count(model.valid_sequence_count) })}
        </span>
      </div>
      <div className="h-72" aria-label={t("analysis.graphLabel")}>
        <ReactFlow
          nodes={nodes}
          edges={flowEdges}
          nodeTypes={NODE_TYPES}
          fitView
          fitViewOptions={{ padding: 0.05 }}
          minZoom={0.5}
          maxZoom={1.5}
          nodesDraggable={false}
          nodesConnectable={false}
          elementsSelectable={false}
          panOnDrag={false}
          zoomOnScroll={false}
          zoomOnPinch={false}
          zoomOnDoubleClick={false}
          preventScrolling={false}
          style={{ background: "transparent" }}
        />
      </div>
      <p className="text-caption text-tertiary">{t("analysis.graphNote")}</p>
    </section>
  );
}
