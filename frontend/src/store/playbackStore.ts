/**
 * Oynatma durumu. Arayüz istek yazar (oynat, hız, adıma git); 3D sahnedeki GSAP zaman
 * çizelgesi bunları uygular ve konumunu (adım, ceza etiketi) geri bildirir.
 */
import { create } from "zustand";

import { navigateTarget, type PenaltyTag } from "../lib/playback";
import type { Speed } from "../lib/shortcuts";

/** Sinematik kamerada oynatma hızı sabittir: kamera hareketleri yetişsin, izlenebilir olsun. */
export const CINEMATIC_SPEED: Speed = 0.5;

interface PlaybackState {
  selectedLabel: string | null;
  playing: boolean;
  speed: Speed;
  /** O anki adım (-1: başlamadı). Atlamada hemen, oynarken zaman çizelgesinden güncellenir. */
  stepIndex: number;
  /** Ceza beklemesindeyse gösterilecek etiketler. */
  penalties: PenaltyTag[];
  finished: boolean;
  /** Adımın başından ilerlenmiş mi? (← önce adımın başına döner) */
  midStep: boolean;
  /** Adıma atlama isteği; `nonce` aynı adıma tekrar atlamayı mümkün kılar. */
  seek: { index: number; nonce: number } | null;
  /** Sunum modunda sinematik kamera: oynarken kamera aktif parçayı takip eder. */
  cinematic: boolean;
  /** Sinematik açıkken hız CINEMATIC_SPEED'e kilitlenir; kapanınca bu hıza dönülür. */
  speedBeforeCinematic: Speed;

  select: (label: string | null) => void;
  setPlaying: (playing: boolean) => void;
  togglePlaying: () => void;
  setSpeed: (speed: Speed) => void;
  setCinematic: (cinematic: boolean) => void;
  /** Belirli bir adımın başına atla (oynatma durur). */
  seekTo: (index: number) => void;
  /** ←/→. Adım bilgisi hemen güncellenir: art arda basışlar bayat değeri okumaz. */
  step: (delta: -1 | 1, count: number) => void;
  report: (stepIndex: number, penalties: PenaltyTag[], finished: boolean, midStep: boolean) => void;
}

export const usePlaybackStore = create<PlaybackState>((set) => ({
  selectedLabel: null,
  playing: false,
  speed: 1,
  stepIndex: -1,
  penalties: [],
  finished: false,
  midStep: false,
  seek: null,
  cinematic: false,
  speedBeforeCinematic: 1,

  select: (selectedLabel) =>
    set({
      selectedLabel,
      playing: false,
      stepIndex: -1,
      penalties: [],
      finished: false,
      midStep: false,
      seek: null,
    }),
  setPlaying: (playing) => set({ playing }),
  togglePlaying: () => set((s) => ({ playing: !s.playing })),
  setSpeed: (speed) => set((s) => (s.cinematic ? s : { speed })),
  setCinematic: (cinematic) =>
    set((s) => {
      if (cinematic === s.cinematic) return s;
      return cinematic
        ? { cinematic, speedBeforeCinematic: s.speed, speed: CINEMATIC_SPEED }
        : { cinematic, speed: s.speedBeforeCinematic };
    }),
  seekTo: (index) =>
    set((s) => ({
      playing: false,
      seek: { index, nonce: (s.seek?.nonce ?? 0) + 1 },
      stepIndex: index,
      penalties: [],
      finished: false,
      midStep: false,
    })),
  step: (delta, count) =>
    set((s) => {
      const index = navigateTarget(s.stepIndex, delta, count, s);
      if (index < 0) return s;
      return {
        playing: false,
        seek: { index, nonce: (s.seek?.nonce ?? 0) + 1 },
        stepIndex: index,
        penalties: [],
        finished: false,
        midStep: false,
      };
    }),
  report: (stepIndex, penalties, finished, midStep) =>
    set((s) =>
      s.stepIndex === stepIndex &&
      s.finished === finished &&
      s.midStep === midStep &&
      s.penalties.length === penalties.length &&
      s.penalties.every((p, i) => p.kind === penalties[i]?.kind)
        ? s
        : { stepIndex, penalties, finished, midStep },
    ),
}));
