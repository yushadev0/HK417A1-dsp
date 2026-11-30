/**
 * Görüntülenen çalışmanın durumu. Canlı modda WebSocket mesajlarıyla, kayıt oynatmada senaryo
 * dosyasıyla dolar; iki yol da aynı yapıyı üretir.
 */
import { create } from "zustand";

import type {
  AlgorithmResult,
  HistoryPoint,
  LabelState,
  ParamValue,
  ProblemSettings,
  RunState,
  StreamMessage,
} from "../api/types";

export type RunStatus = "idle" | "starting" | "running" | "done" | "cancelled" | "error";
export type LabelStatus = LabelState["status"];

export interface LabelRun {
  label: string;
  algorithm: string;
  params: Record<string, ParamValue>;
  status: LabelStatus;
  points: HistoryPoint[];
  expected: number;
  bestSequence: string[] | null;
  bestCost: number | null;
  violations: number | null;
  /** Denenen farklı tam sıra sayısı. */
  evaluations: number;
  elapsed: number;
  result: AlgorithmResult | null;
  error: string | null;
}

interface RunStoreState {
  runId: string | null;
  origin: "live" | "replay" | null;
  title: string | null;
  status: RunStatus;
  settings: ProblemSettings | null;
  seed: number | null;
  order: string[];
  labels: Record<string, LabelRun>;
  error: string | null;

  starting: () => void;
  failStart: (message: string) => void;
  begin: (args: {
    runId: string;
    settings: ProblemSettings;
    seed: number;
    labels: {
      label: string;
      algorithm: string;
      params: Record<string, ParamValue>;
      expected: number;
    }[];
  }) => void;
  apply: (message: StreamMessage) => void;
  streamClosed: () => void;
  /** Kayıt oynatma: sonuçlar hazır, eğriler `reveal` ile kademeli açılır. */
  loadReplay: (title: string, state: RunState) => void;
  reveal: (fraction: number) => void;
  reset: () => void;
}

const EMPTY = {
  runId: null,
  origin: null,
  title: null,
  status: "idle" as RunStatus,
  settings: null,
  seed: null,
  order: [] as string[],
  labels: {} as Record<string, LabelRun>,
  error: null,
};

function finalStatus(labels: Record<string, LabelRun>): RunStatus | null {
  const all = Object.values(labels);
  if (all.length === 0 || all.some((l) => l.status === "running" || l.status === "pending")) {
    return null;
  }
  if (all.some((l) => l.status === "error")) return "error";
  if (all.some((l) => l.status === "cancelled")) return "cancelled";
  return "done";
}

export const useRunStore = create<RunStoreState>((set) => ({
  ...EMPTY,

  starting: () => set({ ...EMPTY, status: "starting" }),
  failStart: (message) => set({ ...EMPTY, status: "error", error: message }),

  begin: ({ runId, settings, seed, labels }) =>
    set({
      ...EMPTY,
      runId,
      origin: "live",
      status: "running",
      settings,
      seed,
      order: labels.map((l) => l.label),
      labels: Object.fromEntries(
        labels.map((l) => [
          l.label,
          {
            ...l,
            status: "running" as LabelStatus,
            points: [],
            bestSequence: null,
            bestCost: null,
            violations: null,
            evaluations: 0,
            elapsed: 0,
            result: null,
            error: null,
          },
        ]),
      ),
    }),

  apply: (message) =>
    set((s) => {
      if (message.type === "error" && !message.label) {
        return { status: "error", error: message.message };
      }
      const label = message.label;
      const current = label ? s.labels[label] : undefined;
      if (!label || !current) return s;
      let next: LabelRun;
      if (message.type === "progress") {
        next = {
          ...current,
          points: [
            ...current.points,
            {
              iteration: message.iteration,
              best_cost: message.best_cost,
              current_cost: message.current_cost,
              violations: message.violations,
              evaluations: message.evaluations,
            },
          ],
          bestSequence: message.best_sequence,
          bestCost: message.best_cost,
          violations: message.violations,
          evaluations: message.evaluations,
          elapsed: message.elapsed_s,
        };
      } else if (message.type === "done") {
        const r = message.result;
        next = {
          ...current,
          status: "done",
          points: r.history,
          expected: Math.max(r.iterations, 1),
          bestSequence: r.best_sequence,
          bestCost: r.best_cost,
          violations: r.violations,
          evaluations: r.evaluations,
          elapsed: r.elapsed_s,
          result: r,
        };
      } else {
        next = {
          ...current,
          status: message.code === "cancelled" ? "cancelled" : "error",
          error: message.message,
        };
      }
      const labels = { ...s.labels, [label]: next };
      return { labels, status: finalStatus(labels) ?? s.status };
    }),

  streamClosed: () =>
    set((s) => (s.status === "running" ? { status: finalStatus(s.labels) ?? "error" } : s)),

  loadReplay: (title, state) =>
    set({
      ...EMPTY,
      runId: state.run_id,
      origin: "replay",
      title,
      status: "running",
      settings: state.settings,
      seed: state.seed,
      order: state.labels.map((l) => l.label),
      labels: Object.fromEntries(
        state.labels.map((l) => [
          l.label,
          {
            label: l.label,
            algorithm: l.algorithm,
            params: l.params as Record<string, ParamValue>,
            status: "running" as LabelStatus,
            points: [],
            expected: Math.max(l.result?.iterations ?? 1, 1),
            bestSequence: null,
            bestCost: null,
            violations: null,
            evaluations: 0,
            elapsed: 0,
            result: l.result ?? null,
            error: l.error ?? null,
          },
        ]),
      ),
    }),

  reveal: (fraction) =>
    set((s) => {
      if (s.origin !== "replay") return s;
      const f = Math.min(Math.max(fraction, 0), 1);
      const labels = Object.fromEntries(
        Object.entries(s.labels).map(([key, l]) => {
          const history = l.result?.history ?? [];
          const shown = f >= 1 ? history.length : Math.ceil(history.length * f);
          const last = history[shown - 1];
          const done = f >= 1 && l.result !== null;
          return [
            key,
            {
              ...l,
              points: history.slice(0, shown),
              bestCost: last?.best_cost ?? null,
              violations: last?.violations ?? null,
              evaluations: last?.evaluations ?? 0,
              bestSequence: done ? (l.result?.best_sequence ?? null) : l.bestSequence,
              elapsed: (l.result?.elapsed_s ?? 0) * f,
              status: done ? ("done" as LabelStatus) : l.status,
            },
          ];
        }),
      );
      return { labels, status: f >= 1 ? (finalStatus(labels) ?? "done") : "running" };
    }),

  reset: () => set(EMPTY),
}));
