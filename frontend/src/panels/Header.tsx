import type { Source } from "../api/client";
import { useLangStore, useT, type Lang, type MessageKey } from "../i18n";
import { useAppStore } from "../store/appStore";
import { useRunStore, type RunStatus } from "../store/runStore";
import { Button, Icon, Kbd, Segmented, Switch } from "../ui/controls";

const STATUS_KEY: Record<RunStatus, MessageKey> = {
  idle: "status.idle",
  starting: "status.starting",
  running: "status.running",
  done: "status.done",
  cancelled: "status.cancelled",
  error: "status.error",
};

const LANG_OPTIONS: { value: Lang; label: string }[] = [
  { value: "tr", label: "TR" },
  { value: "en", label: "EN" },
];

/** Dil seçici. Kısaltmalar her iki dilde aynıdır; erişilebilir ad seçili dilde. */
export function LanguageSwitch() {
  const { t } = useT();
  const lang = useLangStore((s) => s.lang);
  const setLang = useLangStore((s) => s.setLang);
  return (
    <div className="w-24">
      <Segmented
        label={t("lang.label")}
        hideLabel
        options={LANG_OPTIONS}
        value={lang}
        onChange={setLang}
      />
    </div>
  );
}

export function StatusBadge({ status }: { status: RunStatus }) {
  const { t } = useT();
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
      {t(STATUS_KEY[status])}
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
  const { t } = useT();
  const status = useRunStore((s) => s.status);
  const presentation = useAppStore((s) => s.presentation);
  const togglePresentation = useAppStore((s) => s.togglePresentation);
  const shadows = useAppStore((s) => s.shadows);
  const setShadows = useAppStore((s) => s.setShadows);

  return (
    <header className="flex h-14 shrink-0 items-center gap-4 px-4">
      <div className="flex min-w-0 items-baseline gap-3">
        <h1 className="text-headline font-semibold text-primary">{name}</h1>
        {!presentation && (
          <span className="truncate text-body text-secondary">{t("app.subtitle")}</span>
        )}
      </div>
      <div className="ml-auto flex items-center gap-3">
        {source === "replay" && (
          <span className="inline-flex items-center gap-2">
            <span className="inline-flex h-7 items-center rounded-full bg-raised px-3 text-caption font-medium text-primary">
              {t("header.replay")}
            </span>
            {!presentation && (
              <Button kind="plain" onClick={onRetry} title={t("header.retryTitle")}>
                {t("header.retry")}
              </Button>
            )}
          </span>
        )}
        <StatusBadge status={status} />
        {!presentation && <LanguageSwitch />}
        {!presentation && (
          <div className="w-32">
            <Switch label={t("header.shadows")} checked={shadows} onChange={setShadows} />
          </div>
        )}
        <Button
          kind="secondary"
          onClick={togglePresentation}
          pressed={presentation}
          title={t("header.presentationTitle")}
        >
          <Icon name="expand" />
          {presentation ? t("header.exitPresentation") : t("header.presentation")}
          <Kbd k="P" />
        </Button>
      </div>
    </header>
  );
}
