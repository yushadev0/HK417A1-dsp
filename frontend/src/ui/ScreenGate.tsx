/**
 * Dar ekran kapısı: panel düzeni (iki yan panel + 3D sahne) 1024 px'in altında sığmaz.
 * Telefonda uygulama hiç yüklenmez (WebGL, model, API yok); geniş ekranda açılması önerilir.
 * İzleyici isterse "Yine de aç" ile devam edebilir.
 */
import { useState, useSyncExternalStore, type ReactNode } from "react";

import { Button } from "./controls";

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
          <h1 className="text-title font-semibold text-primary">Daha geniş bir ekranda açın</h1>
          <p className="text-headline text-secondary">
            Bu uygulama 3D modeli, algoritma ayarlarını ve sonuç grafiklerini yan yana gösterir.
            Telefon ekranına sığmadığı için en iyi deneyim bilgisayarda ya da yatay tutulan bir
            tablette.
          </p>
        </div>
        <p className="rounded-control bg-bg px-3 py-2 text-center text-body font-medium break-all text-primary">
          {url}
        </p>
        <div className="flex flex-col gap-2">
          {canCopy && (
            <Button kind="primary" onClick={copy} className="h-11">
              {copied ? "Bağlantı kopyalandı" : "Bağlantıyı kopyala"}
            </Button>
          )}
          <Button kind="plain" onClick={onContinue} className="h-11">
            Yine de aç
          </Button>
        </div>
        <p aria-live="polite" className="sr-only">
          {copied ? "Bağlantı panoya kopyalandı." : ""}
        </p>
      </div>
    </main>
  );
}
