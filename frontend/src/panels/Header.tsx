import type { Source } from "../api/client";
import { useAppStore } from "../store/appStore";
import { useRunStore, type RunStatus } from "../store/runStore";
import { Button, Icon, Switch } from "../ui/controls";

const STATUS_TEXT: Record<RunStatus, string> = {
  idle: "Hazır",
  starting: "Başlatılıyor",
  running: "Çalışıyor",
  done: "Bitti",
  cancelled: "Durduruldu",
  error: "Hata",
};

export function StatusBadge({ status }: { status: RunStatus }) {
  const error = status === "error";
  const busy = status === "running" || status === "starting";
  return (
    <span
      role="status"
      className={`inline-flex h-7 items-center gap-2 rounded-full px-3 text-caption font-medium ${error ? "bg-danger/15 text-danger" : "bg-raised text-secondary"}`}
    >
      {error ? (
        <Icon name="warning" />
      ) : (
        <span
          aria-hidden="true"
          className={`h-2 w-2 rounded-full ${busy ? "bg-accent" : status === "done" ? "bg-primary" : "bg-tertiary"}`}
        />
      )}
      {STATUS_TEXT[status]}
    </span>
  );
}

export function Header({
  name,
  source,
  onRetry,
}: {
  name: string;
  source: Source | undefined;
  onRetry: () => void;
}) {
  const status = useRunStore((s) => s.status);
  const presentation = useAppStore((s) => s.presentation);
  const togglePresentation = useAppStore((s) => s.togglePresentation);
  const shadows = useAppStore((s) => s.shadows);
  const setShadows = useAppStore((s) => s.setShadows);
  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);

  return (
    <header className="flex h-14 shrink-0 items-center gap-4 px-4">
      <div className="flex min-w-0 items-baseline gap-3">
        <h1 className="text-headline font-semibold text-primary">{name}</h1>
        {!presentation && (
          <span className="truncate text-body text-secondary">
            Sökme ve takma sırası optimizasyonu
          </span>
        )}
      </div>
      <div className="ml-auto flex items-center gap-3">
        {source === "replay" && (
          <span className="inline-flex items-center gap-2">
            <span className="inline-flex h-7 items-center rounded-full bg-raised px-3 text-caption font-medium text-primary">
              Kayıt oynatma
            </span>
            {!presentation && (
              <Button kind="plain" onClick={onRetry} title="Backend'e yeniden bağlanmayı dene">
                Yeniden bağlan
              </Button>
            )}
          </span>
        )}
        <StatusBadge status={status} />
        {!presentation && (
          <div className="w-32">
            <Switch label="Gölgeler" checked={shadows} onChange={setShadows} />
          </div>
        )}
        {!presentation && (
          <div className="w-36">
            <Switch
              label="Koyu tema"
              checked={theme === "dark"}
              onChange={(dark) => setTheme(dark ? "dark" : "light")}
            />
          </div>
        )}
        <Button
          kind="secondary"
          onClick={togglePresentation}
          pressed={presentation}
          title="Sunum modu (P)"
        >
          <Icon name="expand" />
          {presentation ? "Sunumdan çık" : "Sunum"}
          <kbd className="text-caption text-tertiary">P</kbd>
        </Button>
      </div>
    </header>
  );
}

export function AssumptionNote({ text }: { text: string }) {
  return (
    <p className="px-4 pb-3 text-caption text-tertiary">
      <span className="font-semibold text-secondary">Varsayım: </span>
      {text}
    </p>
  );
}
