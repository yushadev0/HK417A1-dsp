/**
 * Oynatma durumu. Arayüz istek yazar (oynat, hız, adıma git); 3D sahnedeki GSAP zaman
 * çizelgesi bunları uygular ve konumunu (adım, ceza etiketi) geri bildirir.
 */
import { create } from "zustand";

import type { PenaltyTag } from "../lib/playback";
import type { Speed } from "../lib/shortcuts";

interface PlaybackState {
  selectedLabel: string | null;
  playing: boolean;
  speed: Speed;
  /** Zaman çizelgesinin bildirdiği o anki adım (-1: başlamadı). */
  stepIndex: number;
  /** Ceza beklemesindeyse gösterilecek etiketler. */
  penalties: PenaltyTag[];
  finished: boolean;
  /** Adıma atlama isteği; `nonce` aynı adıma tekrar atlamayı mümkün kılar. */
  seek: { index: number; nonce: number } | null;

  select: (label: string | null) => void;
  setPlaying: (playing: boolean) => void;
  togglePlaying: () => void;
  setSpeed: (speed: Speed) => void;
  seekTo: (index: number) => void;
  report: (stepIndex: number, penalties: PenaltyTag[], finished: boolean) => void;
}

export const usePlaybackStore = create<PlaybackState>((set) => ({
  selectedLabel: null,
  playing: false,
  speed: 1,
  stepIndex: -1,
  penalties: [],
  finished: false,
  seek: null,

  select: (selectedLabel) =>
    set({
      selectedLabel,
      playing: false,
      stepIndex: -1,
      penalties: [],
      finished: false,
      seek: null,
    }),
  setPlaying: (playing) => set({ playing }),
  togglePlaying: () => set((s) => ({ playing: !s.playing })),
  setSpeed: (speed) => set({ speed }),
  seekTo: (index) => set((s) => ({ seek: { index, nonce: (s.seek?.nonce ?? 0) + 1 } })),
  report: (stepIndex, penalties, finished) =>
    set((s) =>
      s.stepIndex === stepIndex &&
      s.finished === finished &&
      s.penalties.length === penalties.length &&
      s.penalties.every((p, i) => p.kind === penalties[i]?.kind)
        ? s
        : { stepIndex, penalties, finished },
    ),
}));
