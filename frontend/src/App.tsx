import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { useAlgorithms, useModel, useModelFile, useSource } from "./api/queries";
import { useRunStream } from "./api/useRunStream";
import { AnalysisPanel } from "./panels/AnalysisPanel";
import { Header } from "./panels/Header";
import { ParamsPanel, ScenarioPanel } from "./panels/ParamsPanel";
import { PresentationRail } from "./panels/PresentationRail";
import { Timeline } from "./panels/Timeline";
import type { Rig } from "./scene/rig";
import { Stage } from "./scene/Stage";
import { useAppStore } from "./store/appStore";
import { useConfigStore } from "./store/configStore";
import {
  useAutoSelect,
  usePartNames,
  usePlan,
  usePresentationFullscreen,
  useReplayReveal,
  useShortcuts,
} from "./store/hooks";
import { usePlaybackStore } from "./store/playbackStore";
import { useRunStore } from "./store/runStore";
import { Icon } from "./ui/controls";
import { seconds } from "./ui/format";
import { applyTokens, layout } from "./ui/tokens";

export function App() {
  const queryClient = useQueryClient();
  const source = useSource();
  const model = useModel(source.data);
  const algorithms = useAlgorithms(source.data);
  const modelFile = useModelFile();
  const presentation = useAppStore((s) => s.presentation);
  const initConfig = useConfigStore((s) => s.init);
  const plan = usePlan();
  const partNames = usePartNames(model.data);
  const [rig, setRig] = useState<Rig | null>(null);

  useRunStream();
  useReplayReveal();
  useAutoSelect();
  useShortcuts(plan?.steps.length ?? 0);
  usePresentationFullscreen();

  useEffect(() => applyTokens(presentation), [presentation]);
  useEffect(() => {
    if (algorithms.data) initConfig(algorithms.data);
  }, [algorithms.data, initConfig]);

  const retry = () => {
    useRunStore.getState().reset();
    usePlaybackStore.getState().select(null);
    void queryClient.invalidateQueries({ queryKey: ["source"] });
  };

  if (source.isPending || model.isPending || algorithms.isPending) {
    return <Splash text="Yükleniyor…" />;
  }
  if (!model.data || !algorithms.data) {
    return (
      <Splash
        error
        text="Model bilgisi okunamadı. Backend kapalıysa frontend/public/scenarios/model.json dosyasının var olduğundan emin olun (uv run python -m dsp.cli export)."
      />
    );
  }

  return (
    <div className="flex h-full flex-col bg-bg">
      {!presentation && <Header name={model.data.name} source={source.data} onRetry={retry} />}
      <main className={`flex min-h-0 flex-1 gap-3 px-3 ${presentation ? "py-3" : ""}`}>
        {!presentation && (
          <aside
            aria-label="Parametreler"
            className="w-80 shrink-0 overflow-y-auto rounded-panel bg-surface p-4"
          >
            {source.data === "live" ? (
              <ParamsPanel algorithms={algorithms.data} model={model.data} />
            ) : (
              <ScenarioPanel />
            )}
          </aside>
        )}
        <section
          aria-label="3D model"
          className="relative min-w-0 flex-1 overflow-hidden rounded-panel bg-stage"
        >
          <Stage
            parts={model.data.parts}
            hinges={model.data.hinges}
            partNames={partNames}
            plan={plan}
            modelFileAvailable={modelFile.data === true}
            onRig={setRig}
          />
          <StageOverlays
            rig={rig}
            modelFileKnown={modelFile.isFetched}
            modelFileAvailable={modelFile.data === true}
            presentation={presentation}
          />
          {presentation && (
            <PresentationRail
              source={source.data}
              plan={plan}
              partNames={partNames}
              algorithms={algorithms.data}
            />
          )}
        </section>
        {!presentation && (
          <aside
            aria-label="Canlı analiz"
            className="w-[400px] shrink-0 overflow-y-auto rounded-panel bg-surface p-4"
          >
            <AnalysisPanel
              algorithms={algorithms.data}
              model={model.data}
              plan={plan}
              partNames={partNames}
            />
          </aside>
        )}
      </main>
      {!presentation && (
        <div className="m-3 rounded-panel bg-surface p-3">
          <Timeline plan={plan} partNames={partNames} algorithms={algorithms.data} />
        </div>
      )}
    </div>
  );
}

function StageOverlays({
  rig,
  modelFileKnown,
  modelFileAvailable,
  presentation,
}: {
  rig: Rig | null;
  modelFileKnown: boolean;
  modelFileAvailable: boolean;
  presentation: boolean;
}) {
  // Sunum modunda sağdaki panelin kapladığı yer hariç, boş alanın ortası.
  const freeCenter = presentation
    ? `calc((100% - ${layout.railWidth + layout.railInset}px) / 2)`
    : "50%";
  const penalties = usePlaybackStore((s) => s.penalties);
  const missing = rig?.check.missing ?? [];
  return (
    <>
      {penalties.length > 0 && (
        <div
          className="pointer-events-none absolute top-4 flex -translate-x-1/2 gap-2"
          style={{ left: freeCenter }}
          role="status"
        >
          {penalties.map((p) => (
            <span
              key={p.kind}
              className={`tabular inline-flex items-center gap-2 rounded-full bg-raised px-3 py-1 text-body ${p.kind === "violation" ? "text-danger" : "text-primary"}`}
            >
              {p.kind === "violation" && <Icon name="warning" />}
              {p.label} +{seconds(p.seconds)}
            </span>
          ))}
        </div>
      )}
      {modelFileKnown && (!modelFileAvailable || missing.length > 0) && (
        <p className="absolute bottom-3 left-3 max-w-md rounded-control bg-raised px-3 py-2 text-caption text-secondary">
          {!modelFileAvailable
            ? "3D model dosyası bulunamadı (public/models/hk417a1.glb). Parçalar kutu olarak gösteriliyor."
            : `Modelde eksik parça: ${missing.join(", ")}. Yer tutucu kutuyla gösteriliyor.`}
        </p>
      )}
      {!presentation && (
        <p className="pointer-events-none absolute right-3 bottom-3 flex items-center gap-3 text-caption text-tertiary">
          <span className="inline-flex items-center gap-1">
            <Icon name="mouseDrag" />
            Döndür
          </span>
          <span className="inline-flex items-center gap-1">
            <Icon name="mouseWheel" />
            Yakınlaştır
          </span>
        </p>
      )}
    </>
  );
}

function Splash({ text, error }: { text: string; error?: boolean }) {
  return (
    <div className="flex h-full items-center justify-center p-8">
      <p
        role={error ? "alert" : "status"}
        className={`flex max-w-lg items-start gap-2 text-body ${error ? "text-danger" : "text-secondary"}`}
      >
        {error && <Icon name="warning" className="mt-0.5" />}
        {text}
      </p>
    </div>
  );
}
