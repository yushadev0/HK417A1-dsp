/**
 * Dar ekran kapısı: panel düzeni (iki yan panel + 3D sahne) 1024 px'in altında sığmaz.
 * Telefonda uygulama hiç yüklenmez (WebGL, model, API yok); geniş ekranda açılması önerilir.
 * İzleyici isterse "Yine de aç" ile devam edebilir.
 */
import { useState, useSyncExternalStore, type ReactNode } from "react";

import { useLangStore, useT, type Lang } from "../i18n";
import { Button, Segmented } from "./controls";

const WIDE_QUERY = "(min-width: 1024px)";

function subscribe(callback: () => void): () => void {
  const media = window.matchMedia(WIDE_QUERY);
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}

function useWideScreen(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(WIDE_QUERY).matches,
    () => true,
  );
}

export function ScreenGate({ children }: { children: ReactNode }) {
  const wide = useWideScreen();
  const [override, setOverride] = useState(false);
  if (wide || override) return <>{children}</>;
  return <NarrowScreenNotice onContinue={() => setOverride(true)} />;
}

function NarrowScreenNotice({ onContinue }: { onContinue: () => void }) {
  const { t } = useT();
  const [copied, setCopied] = useState(false);
  const url = `${window.location.host}${window.location.pathname}`;
  const canCopy = typeof navigator.clipboard?.writeText === "function";

  const copy = () => {
    void navigator.clipboard.writeText(window.location.href).then(() => setCopied(true));
  };

  return (
    <main className="flex min-h-full items-center justify-center bg-bg p-6">
      <div className="flex w-full max-w-sm flex-col gap-6 rounded-panel bg-surface p-6">
        <div className="flex flex-col gap-3">
          <div className="flex items-start justify-between gap-3">
            <h1 className="text-title font-semibold text-primary">{t("narrow.title")}</h1>
            <NarrowLanguageSwitch />
          </div>
          <p className="text-headline text-secondary">{t("narrow.body")}</p>
        </div>
        <p className="rounded-control bg-bg px-3 py-2 text-center text-body font-medium break-all text-primary">
          {url}
        </p>
        <div className="flex flex-col gap-2">
          {canCopy && (
            <Button kind="primary" onClick={copy} className="h-11">
              {copied ? t("narrow.copied") : t("narrow.copy")}
            </Button>
          )}
          <Button kind="plain" onClick={onContinue} className="h-11">
            {t("narrow.continue")}
          </Button>
        </div>
        <p aria-live="polite" className="sr-only">
          {copied ? t("narrow.copiedLive") : ""}
        </p>
      </div>
    </main>
  );
}

const LANGS: { value: Lang; label: string }[] = [
  { value: "tr", label: "TR" },
  { value: "en", label: "EN" },
];

function NarrowLanguageSwitch() {
  const { t } = useT();
  const lang = useLangStore((s) => s.lang);
  const setLang = useLangStore((s) => s.setLang);
  return (
    <div className="w-24 shrink-0">
      <Segmented
        label={t("lang.label")}
        hideLabel
        options={LANGS}
        value={lang}
        onChange={setLang}
      />
    </div>
  );
}
