/**
 * Temel kontroller. Kontrol yarıçapı 8 px, boşluk 4 px tabanlı, renkler token'lardan.
 * Hepsi klavyeyle kullanılabilir ve görünür odak halkası taşır (index.css).
 */
import { useId, useState, type ReactNode } from "react";

import { paramValue, parseNumberInput } from "./format";

type ButtonKind = "primary" | "secondary" | "plain";

export function Button({
  kind = "secondary",
  children,
  onClick,
  disabled,
  title,
  ariaLabel,
  pressed,
  className = "",
}: {
  kind?: ButtonKind;
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  title?: string;
  ariaLabel?: string;
  pressed?: boolean;
  className?: string;
}) {
  const styles: Record<ButtonKind, string> = {
    primary: "bg-accent text-on-accent font-semibold hover:brightness-110",
    secondary: "bg-raised text-primary font-medium hover:bg-separator",
    plain: "text-secondary hover:text-primary hover:bg-raised",
  };
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={ariaLabel}
      aria-pressed={pressed}
      className={`inline-flex h-9 min-w-9 items-center justify-center gap-2 rounded-control px-3 text-body transition-[background-color,filter] duration-200 disabled:cursor-not-allowed disabled:opacity-40 ${styles[kind]} ${className}`}
    >
      {children}
    </button>
  );
}

export function Switch({
  label,
  hint,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className={`flex items-center justify-between gap-3 ${disabled ? "opacity-40" : ""}`}>
      <label htmlFor={id} className="min-w-0 cursor-pointer">
        <span className="block text-body text-primary">{label}</span>
        {hint && <span className="block text-caption text-tertiary">{hint}</span>}
      </label>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative h-6 w-10 shrink-0 rounded-full transition-colors duration-200 ${checked ? "bg-accent" : "bg-switch-off"}`}
      >
        <span
          className={`absolute top-1 left-1 h-4 w-4 rounded-full bg-knob transition-transform duration-200 ${checked ? "translate-x-4" : ""}`}
        />
      </button>
    </div>
  );
}

export function Segmented<T extends string | number>({
  label,
  options,
  value,
  onChange,
  hideLabel,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  hideLabel?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-col gap-1">
      {!hideLabel && <span className="text-caption text-secondary">{label}</span>}
      <div className="flex gap-1 rounded-control bg-bg p-1">
        {options.map((o) => {
          const active = o.value === value;
          return (
            <button
              key={String(o.value)}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(o.value)}
              className={`h-7 flex-1 rounded-[6px] px-2 text-caption font-medium transition-colors duration-200 ${active ? "bg-raised text-primary" : "text-secondary hover:text-primary"}`}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Kaydırıcı + değer. Teknik ad, Türkçe etiketin altında ikincil renkte. */
export function Slider({
  label,
  technical,
  value,
  min,
  max,
  step,
  kind,
  unit,
  onChange,
  disabled,
}: {
  label: string;
  technical?: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  kind: "int" | "float";
  unit?: string;
  onChange: (value: number) => void;
  disabled?: boolean;
}) {
  const id = useId();
  const resolvedStep = step ?? (kind === "int" ? 1 : (max - min) / 100);
  return (
    <div className={`flex flex-col gap-1 ${disabled ? "opacity-40" : ""}`}>
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="min-w-0">
          <span className="text-body text-primary">{label}</span>
          {technical && <span className="ml-2 text-caption text-tertiary">{technical}</span>}
        </label>
        <EditableValue
          value={value}
          kind={kind}
          min={min}
          max={max}
          unit={unit}
          label={label}
          disabled={disabled}
          onChange={onChange}
        />
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={resolvedStep}
        value={value}
        disabled={disabled}
        onChange={(e) => {
          const v = Number(e.target.value);
          onChange(kind === "int" ? Math.round(v) : Math.round(v * 1000) / 1000);
        }}
        className="h-6 w-full"
      />
    </div>
  );
}

/**
 * Kaydırıcının değeri: çift tıklayınca (veya odaktayken Enter) elle girilebilir.
 * Enter/odaktan çıkış kaydeder, Escape vazgeçer; sınır dışı değer en yakın sınıra çekilir.
 */
function EditableValue({
  value,
  kind,
  min,
  max,
  unit,
  label,
  disabled,
  onChange,
}: {
  value: number;
  kind: "int" | "float";
  min: number;
  max: number;
  unit?: string;
  label: string;
  disabled?: boolean;
  onChange: (value: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = `${paramValue(value, kind)}${unit ? ` ${unit}` : ""}`;

  const commit = () => {
    if (draft === null) return;
    const parsed = parseNumberInput(draft, kind, min, max);
    if (parsed !== null) onChange(parsed);
    setDraft(null);
  };

  if (draft !== null) {
    return (
      <input
        autoFocus
        type="text"
        inputMode="decimal"
        aria-label={`${label} (${paramValue(min, kind)}–${paramValue(max, kind)})`}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onFocus={(e) => e.target.select()}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          if (e.key === "Escape") setDraft(null);
        }}
        className="tabular h-7 w-20 rounded-control bg-bg px-2 text-right text-body text-primary outline-2 outline-accent"
      />
    );
  }
  return (
    <button
      type="button"
      disabled={disabled}
      onDoubleClick={() => setDraft(paramValue(value, kind))}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          setDraft(paramValue(value, kind));
        }
      }}
      title="Elle girmek için çift tıklayın"
      aria-label={`${label}: ${shown}. Elle girmek için Enter`}
      className="tabular -mr-1 h-7 cursor-text rounded-control px-1 text-body text-secondary hover:bg-raised hover:text-primary"
    >
      {shown}
    </button>
  );
}

export function NumberField({
  label,
  technical,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  technical?: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-3">
      <label htmlFor={id}>
        <span className="text-body text-primary">{label}</span>
        {technical && <span className="ml-2 text-caption text-tertiary">{technical}</span>}
      </label>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={value}
        onChange={(e) => {
          const v = Math.trunc(Number(e.target.value));
          if (Number.isFinite(v)) onChange(Math.min(Math.max(v, min), max));
        }}
        className="tabular h-9 w-28 rounded-control bg-bg px-3 text-right text-body text-primary"
      />
    </div>
  );
}

/** Varsayılan olarak kapalı bölüm ("Gelişmiş"). Açılıp kapanma 250 ms. */
export function Disclosure({
  title,
  children,
  defaultOpen = false,
}: {
  title: string;
  children: ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((v) => !v)}
        className="flex h-8 w-full items-center gap-2 rounded-control text-body text-secondary hover:text-primary"
      >
        <Icon
          name="chevron"
          className={`transition-transform duration-200 ${open ? "rotate-90" : ""}`}
        />
        {title}
      </button>
      <div
        id={id}
        className={`grid transition-[grid-template-rows] duration-[250ms] ease-out ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
      >
        <div className="overflow-hidden" inert={!open}>
          <div className="flex flex-col gap-4 pt-2 pb-1">{children}</div>
        </div>
      </div>
    </div>
  );
}

const ICONS = {
  play: "M8 5.5v13l11-6.5z",
  pause: "M7 5h4v14H7zM13 5h4v14h-4z",
  prev: "M6 5h2v14H6zM9.5 12 19 5v14z",
  next: "M16 5h2v14h-2zM14.5 12 5 19V5z",
  chevron: "M9 6l6 6-6 6",
  warning: "M12 3 2 20h20L12 3zm-1 6h2v6h-2zm0 8h2v2h-2z",
  stop: "M7 7h10v10H7z",
  expand: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
} as const;

export function Icon({ name, className = "" }: { name: keyof typeof ICONS; className?: string }) {
  const stroke = name === "chevron" || name === "expand";
  return (
    <svg
      viewBox="0 0 24 24"
      width="16"
      height="16"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
      fill={stroke ? "none" : "currentColor"}
      stroke={stroke ? "currentColor" : "none"}
      strokeWidth={stroke ? 2 : 0}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={ICONS[name]} />
    </svg>
  );
}

/** Panel başlığı: panel başına en fazla iki hiyerarşi seviyesi (başlık + bölüm). */
export function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <h2 className="text-caption font-semibold tracking-wide text-secondary uppercase">
      {children}
    </h2>
  );
}
