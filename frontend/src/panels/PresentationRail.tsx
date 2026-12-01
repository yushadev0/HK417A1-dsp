/**
 * Sunum modunda sağda yüzen panel: üst başlık gizlendiği için durum, kayıt oynatma etiketi ve
 * çıkış burada kalır; altında yukarıdan aşağı akan zaman çizelgesi.
 */
import type { Source } from "../api/client";
import type { AlgorithmInfo } from "../api/types";
import { useT } from "../i18n";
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
  const { t } = useT();
  const status = useRunStore((s) => s.status);
  const setPresentation = useAppStore((s) => s.setPresentation);

  return (
    <aside
      aria-label={t("rail.label")}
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
            {t("header.replay")}
          </span>
        )}
        <Button
          kind="plain"
          className="ml-auto"
          onClick={() => setPresentation(false)}
          title={t("rail.exitTitle")}
        >
          {t("rail.exit")}
          <Kbd k="P" />
        </Button>
      </div>
      <div className="min-h-0 flex-1">
        <Timeline plan={plan} partNames={partNames} algorithms={algorithms} layout="rail" />
      </div>
    </aside>
  );
}
