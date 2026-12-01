/**
 * Algoritmalar: iki sütunlu kutu ızgarası. Kutuya basınca tam genişliğe büyür ve o koşunun
 * parametreleri açılır (aynı anda tek kutu açık). Kutu kendi satırında büyür; yerleşim
 * `lib/bento.ts`'te. Dahil/hariç anahtarı kutunun köşesindedir.
 */
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";

import type { AlgorithmInfo, ModelOut } from "../api/types";
import { useT } from "../i18n";
import { bentoLayout, type Cell } from "../lib/bento";
import {
  isPresetAvailable,
  labelStyle,
  presetSummary,
  RUN_PRESETS,
  type PresetLabel,
  type RunConfig,
} from "../lib/runs";
import { useConfigStore } from "../store/configStore";
import { Disclosure, Icon, Slider } from "../ui/controls";
import { motion, palette } from "../ui/tokens";
import { useReducedMotion } from "../ui/useReducedMotion";
import { AlgorithmParams } from "./AlgorithmParams";

type Preset = (typeof RUN_PRESETS)[number];

export function AlgorithmBento({
  algorithms,
  model,
  config,
  running,
}: {
  algorithms: AlgorithmInfo[];
  model: ModelOut;
  config: RunConfig;
  running: boolean;
}) {
  const [expanded, setExpanded] = useState<PresetLabel | null>(null);
  const tiles = useRef(new Map<PresetLabel, HTMLElement>());
  const reduced = useReducedMotion();

  const cells = bentoLayout(
    RUN_PRESETS.map((p) => p.label),
    expanded,
  );

  useFlip(tiles, expanded, reduced);

  // Kutu yerinde büyür; panel yalnızca kutu alt yarıdaysa (parametreleri "Çalıştır"ın arkasında
  // kalacaksa) kaydırılır ve kutunun üstü panelin üstüne gelir.
  useEffect(() => {
    if (!expanded) return;
    const el = tiles.current.get(expanded);
    const scroller = el?.closest("aside");
    if (!el || !scroller) return;
    const box = scroller.getBoundingClientRect();
    if (el.getBoundingClientRect().top < box.top + box.height / 2) return;
    const timer = window.setTimeout(
      () => el.scrollIntoView({ block: "start", behavior: reduced ? "auto" : "smooth" }),
      reduced ? 0 : motion.uiMs,
    );
    return () => window.clearTimeout(timer);
  }, [expanded, reduced]);

  return (
    <div className="grid grid-cols-2 gap-2">
      {RUN_PRESETS.map((preset) => (
        <AlgorithmTile
          key={preset.label}
          preset={preset}
          algorithms={algorithms}
          model={model}
          config={config}
          running={running}
          expanded={expanded === preset.label}
          cell={cells.get(preset.label) ?? { row: 1, col: 1, span: 2 }}
          onToggleExpanded={() => setExpanded((e) => (e === preset.label ? null : preset.label))}
          tileRef={(el) => {
            if (el) tiles.current.set(preset.label, el);
            else tiles.current.delete(preset.label);
          }}
        />
      ))}
    </div>
  );
}

function AlgorithmTile({
  preset,
  algorithms,
  model,
  config,
  running,
  expanded,
  cell,
  onToggleExpanded,
  tileRef,
}: {
  preset: Preset;
  algorithms: AlgorithmInfo[];
  model: ModelOut;
  config: RunConfig;
  running: boolean;
  expanded: boolean;
  cell: Cell;
  onToggleExpanded: () => void;
  tileRef: (el: HTMLElement | null) => void;
}) {
  const i18n = useT();
  const { t, pick } = i18n;
  const setEnabled = useConfigStore((s) => s.setEnabled);
  const update = useConfigStore((s) => s.update);
  const nameId = useId();
  const panelId = useId();
  const info = algorithms.find((a) => a.name === preset.algorithm);
  const style = labelStyle(
    preset.algorithm,
    "fixed" in preset ? preset.fixed : { elite_count: config.eliteCount },
    algorithms,
    palette,
    i18n,
  );
  const available = isPresetAvailable(preset.label, config.constraints);
  const included = available && config.enabled[preset.label];
  const summary = presetSummary(preset.label, config, model, i18n);

  const onKeyDown = (e: KeyboardEvent) => {
    if (expanded && e.key === "Escape") {
      e.stopPropagation();
      onToggleExpanded();
    }
  };

  return (
    <article
      ref={tileRef}
      aria-labelledby={nameId}
      onKeyDown={onKeyDown}
      style={{ gridRow: cell.row, gridColumn: `${cell.col} / span ${cell.span}` }}
      className={`flex scroll-mt-4 flex-col overflow-hidden rounded-panel transition-colors duration-200 ${expanded ? "bg-raised" : "bg-bg hover:bg-raised"}`}
    >
      <div className="relative flex flex-col gap-2 p-3">
        {/* Kutunun tamamı büyütme düğmesidir; anahtar onun üstünde ayrı bir kontrol. */}
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={panelId}
          aria-labelledby={nameId}
          aria-describedby={`${nameId}-summary`}
          onClick={onToggleExpanded}
          className="absolute inset-0 rounded-panel focus-visible:outline-offset-[-2px]"
        />
        <div className="flex items-center gap-2">
          <span className={`pointer-events-none flex-1 ${included ? "" : "opacity-60"}`}>
            <LineSwatch color={style.color} dashed={style.dashed} />
          </span>
          <Icon
            name="chevron"
            className={`pointer-events-none text-tertiary transition-transform duration-200 ${expanded ? "-rotate-90" : "rotate-90"}`}
          />
          <span className="relative">
            <IncludeSwitch
              label={t("params.include", { name: style.name })}
              checked={included}
              disabled={!available || running}
              onChange={(v) => setEnabled(preset.label, v)}
            />
          </span>
        </div>
        <div
          className={`pointer-events-none flex min-w-0 flex-col gap-1 ${included ? "" : "opacity-60"}`}
        >
          <span id={nameId} className="text-body font-medium text-primary">
            {style.name}
          </span>
          <span id={`${nameId}-summary`} className="tabular text-caption text-tertiary">
            {summary}
          </span>
        </div>
      </div>

      {expanded && (
        <div id={panelId} className="flex flex-col gap-4 px-3 pb-3">
          {info?.description && (
            <p className="text-caption text-secondary">
              {pick(info.description, info.description_en)}
            </p>
          )}
          {info && (
            <>
              <AlgorithmParams algo={info} config={config} model={model} advanced={false} />
              {preset.label === "ga_elitizmli" && (
                <Slider
                  label={t("params.eliteCount")}
                  technical="elite_count"
                  kind="int"
                  min={1}
                  max={info.params.find((p) => p.name === "elite_count")?.maximum ?? 10}
                  value={config.eliteCount}
                  onChange={(eliteCount) => update({ eliteCount })}
                />
              )}
              {preset.label === "ga_elitizmsiz" && (
                <p className="text-caption text-tertiary">{t("params.nonElitistNote")}</p>
              )}
              {info.params.some((p) => p.advanced) && (
                <Disclosure title={t("params.advanced")}>
                  <AlgorithmParams algo={info} config={config} model={model} advanced />
                </Disclosure>
              )}
            </>
          )}
        </div>
      )}
    </article>
  );
}

/** Grafikteki çizgiyle aynı: algoritma rengi, elitizmsiz GA kesikli. */
function LineSwatch({ color, dashed }: { color: string; dashed: boolean }) {
  return (
    <svg width="24" height="4" viewBox="0 0 24 4" aria-hidden="true" className="shrink-0">
      <line
        x1="1"
        y1="2"
        x2="23"
        y2="2"
        stroke={color}
        strokeWidth={3}
        strokeLinecap="round"
        strokeDasharray={dashed ? "4 4" : undefined}
      />
    </svg>
  );
}

/** Etiketsiz (görsel) anahtar; erişilebilir adı `label`'dan gelir. */
function IncludeSwitch({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative h-6 w-10 shrink-0 rounded-full transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-40 ${checked ? "bg-accent" : "bg-switch-off"}`}
    >
      <span
        className={`absolute top-1 left-1 h-4 w-4 rounded-full bg-knob transition-transform duration-200 ${checked ? "translate-x-4" : ""}`}
      />
    </button>
  );
}

/**
 * FLIP: kutu büyüyünce/küçülünce kutular eski yerlerinden yenisine kayar, büyüyen kutunun
 * boyutu yumuşakça değişir. Konumlar ızgaraya göre (offset) ölçülür; kaydırmadan etkilenmez.
 */
function useFlip(
  tilesRef: { readonly current: Map<PresetLabel, HTMLElement> },
  key: PresetLabel | null,
  reduced: boolean,
): void {
  const last = useRef(new Map<PresetLabel, DOMRectLike>());
  const lastKey = useRef(key);
  // Bağımlılık listesi yok: her çizimde ölçülür (bütçe değişince yükseklikler de değişir),
  // ama yalnızca açık kutu değiştiğinde canlandırılır.
  useLayoutEffect(() => {
    const tiles = tilesRef.current;
    const next = new Map<PresetLabel, DOMRectLike>();
    for (const [label, el] of tiles) next.set(label, measure(el));
    const changed = lastKey.current !== key;
    lastKey.current = key;
    if (changed && !reduced && last.current.size > 0) {
      for (const [label, el] of tiles) {
        const from = last.current.get(label);
        const to = next.get(label);
        if (!from || !to) continue;
        const dx = from.x - to.x;
        const dy = from.y - to.y;
        if (dx === 0 && dy === 0 && from.w === to.w && from.h === to.h) continue;
        el.animate(
          [
            {
              transform: `translate(${dx}px, ${dy}px)`,
              width: `${from.w}px`,
              height: `${from.h}px`,
            },
            { transform: "none", width: `${to.w}px`, height: `${to.h}px` },
          ],
          { duration: motion.uiMs, easing: "cubic-bezier(0.2, 0, 0, 1)" },
        );
      }
    }
    last.current = next;
  });
}

interface DOMRectLike {
  x: number;
  y: number;
  w: number;
  h: number;
}

function measure(el: HTMLElement): DOMRectLike {
  return { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight };
}
