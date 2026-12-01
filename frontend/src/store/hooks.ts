/** Store'ları birbirine ve tarayıcıya bağlayan kancalar. */
import { useEffect, useMemo } from "react";

import type { ModelOut } from "../api/types";
import { buildPlan, type Plan } from "../lib/playback";
import { bestLabel } from "../lib/runs";
import { shortcutFor } from "../lib/shortcuts";
import { motion } from "../ui/tokens";
import { useReducedMotion } from "../ui/useReducedMotion";
import { useAppStore } from "./appStore";
import { usePlaybackStore } from "./playbackStore";
import { useRunStore } from "./runStore";
import { useT } from "../i18n";

/** Kayıt oynatmada yakınsama eğrilerini birkaç saniyede kademeli çizer (canlı akışı taklit). */
export function useReplayReveal(): void {
  const origin = useRunStore((s) => s.origin);
  const runId = useRunStore((s) => s.runId);
  const reveal = useRunStore((s) => s.reveal);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (origin !== "replay") return;
    if (reduced) {
      reveal(1);
      return;
    }
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const f = (now - start) / motion.replayDrawMs;
      reveal(f);
      if (f < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [origin, runId, reveal, reduced]);
}

/** Çalışma bitince oynatılacak sırayı en iyi sonuç olarak seçer (kullanıcı seçmediyse). */
export function useAutoSelect(): void {
  const status = useRunStore((s) => s.status);
  const runId = useRunStore((s) => s.runId);
  const select = usePlaybackStore((s) => s.select);

  useEffect(() => {
    const { labels, order } = useRunStore.getState();
    const selected = usePlaybackStore.getState().selectedLabel;
    if (status !== "done" && status !== "cancelled" && status !== "error") {
      if (selected !== null && !labels[selected]) select(null);
      return;
    }
    if (selected && labels[selected]?.result) return;
    select(bestLabel(order.map((label) => ({ label, result: labels[label]?.result ?? null }))));
  }, [status, runId, select]);
}

/** Seçili sıranın animasyon planı (süreler maliyet modelinden, ölçekli). */
export function usePlan(): Plan | null {
  const selected = usePlaybackStore((s) => s.selectedLabel);
  const result = useRunStore((s) => (selected ? (s.labels[selected]?.result ?? null) : null));
  const reduced = useReducedMotion();
  return useMemo(() => {
    if (!result) return null;
    const scale = motion.secondsPerModelSecond * (reduced ? motion.reducedFactor : 1);
    return buildPlan(result.breakdown, scale);
  }, [result, reduced]);
}

/** Klavye kısayolları (projektörde fare yok). */
export function useShortcuts(stepCount: number): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const action = shortcutFor(event);
      if (!action) return;
      const playback = usePlaybackStore.getState();
      switch (action.type) {
        case "toggle-play":
          if (stepCount === 0) return;
          event.preventDefault();
          playback.togglePlaying();
          break;
        case "step": {
          if (stepCount === 0) return;
          event.preventDefault();
          playback.step(action.delta, stepCount);
          break;
        }
        case "speed":
          playback.setSpeed(action.speed);
          break;
        case "presentation":
          useAppStore.getState().togglePresentation();
          break;
        case "cinematic":
          if (!useAppStore.getState().presentation) return;
          playback.setCinematic(!playback.cinematic);
          break;
      }
    };
    // Fareyle bir düğmeye tıklandıktan sonra odak orada kalır; boşluk hem kısayolu hem düğmeyi
    // tetiklemesin (ikisi birbirini iptal ediyordu). Düğmenin yerel etkinleştirmesi keyup'tadır.
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === " " && stepCount > 0 && shortcutFor(event)) event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [stepCount]);
}

/** Sunum modunda tam ekran; tam ekrandan Esc ile çıkılınca sunum modu da kapanır. */
export function usePresentationFullscreen(): void {
  const presentation = useAppStore((s) => s.presentation);
  const setPresentation = useAppStore((s) => s.setPresentation);

  useEffect(() => {
    // Sinematik yalnızca sunum modunda anlamlı; çıkınca kapanır (hız kilidi de kalkar).
    if (!presentation) usePlaybackStore.getState().setCinematic(false);
  }, [presentation]);

  useEffect(() => {
    const doc = document;
    if (presentation && !doc.fullscreenElement) {
      doc.documentElement.requestFullscreen?.().catch(() => {
        /* tarayıcı izin vermezse sunum modu tam ekransız sürer */
      });
    } else if (!presentation && doc.fullscreenElement) {
      void doc.exitFullscreen?.();
    }
  }, [presentation]);

  useEffect(() => {
    const onChange = () => {
      if (!document.fullscreenElement) setPresentation(false);
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, [setPresentation]);
}

/** Parça kimliği → seçili dildeki ad. */
export function usePartNames(model: ModelOut | undefined): Record<string, string> {
  const { pick } = useT();
  return useMemo(
    () => Object.fromEntries((model?.parts ?? []).map((p) => [p.id, pick(p.name, p.name_en)])),
    [model, pick],
  );
}
