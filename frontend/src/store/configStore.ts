import { create } from "zustand";

import type { AlgorithmInfo, ParamValue } from "../api/types";
import {
  applyBudget,
  defaultConfig,
  type Budget,
  type PresetLabel,
  type RunConfig,
} from "../lib/runs";

interface ConfigState {
  config: RunConfig | null;
  /** Algoritma şemaları gelince bir kez varsayılanlarla doldurulur. */
  init: (algorithms: AlgorithmInfo[]) => void;
  reset: (algorithms: AlgorithmInfo[]) => void;
  update: (patch: Partial<RunConfig>) => void;
  setEnabled: (label: PresetLabel, value: boolean) => void;
  setParam: (algorithm: string, name: string, value: ParamValue) => void;
  setBudget: (budget: Budget, algorithms: AlgorithmInfo[]) => void;
}

export const useConfigStore = create<ConfigState>((set) => ({
  config: null,
  init: (algorithms) => set((s) => (s.config ? s : { config: defaultConfig(algorithms) })),
  reset: (algorithms) => set((s) => ({ config: defaultConfig(algorithms, s.config?.budget) })),
  setBudget: (budget, algorithms) =>
    set((s) =>
      s.config
        ? {
            config: {
              ...s.config,
              budget,
              params: applyBudget(s.config.params, algorithms, budget),
            },
          }
        : s,
    ),
  update: (patch) => set((s) => (s.config ? { config: { ...s.config, ...patch } } : s)),
  setEnabled: (label, value) =>
    set((s) =>
      s.config ? { config: { ...s.config, enabled: { ...s.config.enabled, [label]: value } } } : s,
    ),
  setParam: (algorithm, name, value) =>
    set((s) => {
      if (!s.config) return s;
      const current = s.config.params[algorithm] ?? {};
      return {
        config: {
          ...s.config,
          params: { ...s.config.params, [algorithm]: { ...current, [name]: value } },
        },
      };
    }),
}));
