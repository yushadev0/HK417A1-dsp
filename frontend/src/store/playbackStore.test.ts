import { describe, expect, it } from "vitest";

import { CINEMATIC_SPEED, usePlaybackStore } from "./playbackStore";

describe("sinematik hız kilidi", () => {
  it("açılınca hız 0,5×'e kilitlenir, kapanınca önceki hıza döner", () => {
    const store = usePlaybackStore.getState();
    store.setSpeed(2);
    store.setCinematic(true);
    expect(usePlaybackStore.getState().speed).toBe(CINEMATIC_SPEED);

    usePlaybackStore.getState().setSpeed(4);
    expect(usePlaybackStore.getState().speed).toBe(CINEMATIC_SPEED);

    usePlaybackStore.getState().setCinematic(false);
    expect(usePlaybackStore.getState().speed).toBe(2);
  });
});
