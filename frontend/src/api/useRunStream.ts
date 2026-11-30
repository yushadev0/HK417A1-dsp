/** Canlı çalışmanın WebSocket akışını runStore'a bağlar. */
import { useEffect } from "react";

import { useRunStore } from "../store/runStore";
import { streamUrl } from "./client";
import type { StreamMessage } from "./types";

export function useRunStream(): void {
  const runId = useRunStore((s) => (s.origin === "live" ? s.runId : null));
  const apply = useRunStore((s) => s.apply);
  const streamClosed = useRunStore((s) => s.streamClosed);

  useEffect(() => {
    if (!runId) return;
    const socket = new WebSocket(streamUrl(runId));
    socket.onmessage = (event: MessageEvent<string>) => {
      try {
        apply(JSON.parse(event.data) as StreamMessage);
      } catch (error) {
        console.warn("[akış] çözümlenemeyen mesaj", error);
      }
    };
    socket.onclose = () => streamClosed();
    return () => {
      socket.onclose = null;
      socket.close();
    };
  }, [runId, apply, streamClosed]);
}
