/**
 * Sunum modunda sağda yüzen panel: üst başlık gizlendiği için durum, kayıt oynatma etiketi ve
 * çıkış burada kalır; altında yukarıdan aşağı akan zaman çizelgesi.
 */
import type { Source } from "../api/client";
import type { AlgorithmInfo } from "../api/types";
import type { Plan } from "../lib/playback";
import { useAppStore } from "../store/appStore";
import { useRunStore } from "../store/runStore";
import { Button, Kbd } from "../ui/controls";
import { layout } from "../ui/tokens";
import { StatusBadge } from "./Header";
import { Timeline } from "./Timeline";

export function PresentationRail({
  source,
  plan,
  partNames,
  algorithms,
}: {
  source: Source | undefined;
  plan: Plan | null;
  partNames: Record<string, string>;
  algorithms: AlgorithmInfo[];
}) {
  const status = useRunStore((s) => s.status);
  const setPresentation = useAppStore((s) => s.setPresentation);

  return (
    <aside
      aria-label="Oynatma"
      className="absolute flex flex-col gap-4 rounded-panel bg-surface p-4"
      style={{
        top: layout.railInset,
        right: layout.railInset,
        bottom: layout.railInset,
        width: layout.railWidth,
      }}
    >
      <div className="flex items-center gap-2">
        <StatusBadge status={status} />
        {source === "replay" && (
          <span className="inline-flex h-7 items-center rounded-full bg-raised px-3 text-caption font-medium text-primary">
            Kayıt oynatma
          </span>
        )}
        <Button
          kind="plain"
          className="ml-auto"
          onClick={() => setPresentation(false)}
          title="Sunumdan çık (P)"
        >
          Çık
          <Kbd k="P" />
        </Button>
      </div>
      <div className="min-h-0 flex-1">
        <Timeline plan={plan} partNames={partNames} algorithms={algorithms} layout="rail" />
      </div>
    </aside>
  );
}
