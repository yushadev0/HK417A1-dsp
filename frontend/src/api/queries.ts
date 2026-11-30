/** Sunucu verisi kancaları (TanStack Query). Bileşen içinde fetch yazılmaz. */
import { useMutation, useQuery } from "@tanstack/react-query";

import {
  cancelRun,
  checkHealth,
  checkModelFile,
  fetchAlgorithms,
  fetchModel,
  fetchScenario,
  fetchScenarioIndex,
  startRun,
  type Source,
} from "./client";

/** Backend'e ulaşılabiliyorsa "live", değilse "replay" (kayıt oynatma). */
export function useSource() {
  return useQuery({
    queryKey: ["source"],
    queryFn: async (): Promise<Source> => ((await checkHealth()) ? "live" : "replay"),
    staleTime: Infinity,
    retry: false,
  });
}

export function useModel(source: Source | undefined) {
  return useQuery({
    queryKey: ["model", source],
    queryFn: () => fetchModel(source ?? "replay"),
    enabled: source !== undefined,
    staleTime: Infinity,
  });
}

export function useAlgorithms(source: Source | undefined) {
  return useQuery({
    queryKey: ["algorithms", source],
    queryFn: () => fetchAlgorithms(source ?? "replay"),
    enabled: source !== undefined,
    staleTime: Infinity,
  });
}

export function useScenarioIndex() {
  return useQuery({ queryKey: ["scenarios"], queryFn: fetchScenarioIndex, staleTime: Infinity });
}

export function useScenario(file: string | null) {
  return useQuery({
    queryKey: ["scenario", file],
    queryFn: () => fetchScenario(file ?? ""),
    enabled: file !== null,
    staleTime: Infinity,
  });
}

export function useModelFile() {
  return useQuery({
    queryKey: ["model-file"],
    queryFn: checkModelFile,
    staleTime: Infinity,
    retry: false,
  });
}

export function useStartRun() {
  return useMutation({ mutationFn: startRun });
}

export function useCancelRun() {
  return useMutation({ mutationFn: cancelRun });
}
