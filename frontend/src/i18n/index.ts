/**
 * İki dilli arayüz (tr/en). Dil Zustand'da tutulur ve tarayıcıda hatırlanır; ilk açılışta
 * tarayıcı dili Türkçeyse Türkçe, değilse İngilizce.
 *
 * - Bileşenler `useT()` ile çeviri ve dil seçici (`pick`) alır; dil değişince yeniden çizilir.
 * - React dışı kod (biçimlendirme, istemci hataları) `translate()` / `currentLang()` kullanır.
 * - Veriden gelen iki dilli alanlar (`name` / `name_en`) `pick(tr, en)` ile seçilir.
 */
import { useMemo } from "react";
import { create } from "zustand";

import { en, tr, type MessageKey } from "./strings";

export type Lang = "tr" | "en";
export type { MessageKey };

const STORAGE_KEY = "hk417a1.lang";
const DICTS: Record<Lang, Record<MessageKey, string>> = { tr, en };

function initialLang(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "tr" || saved === "en") return saved;
  } catch {
    /* depolama kapalı olabilir */
  }
  const browser = typeof navigator !== "undefined" ? navigator.language : "tr";
  return browser.toLowerCase().startsWith("tr") ? "tr" : "en";
}

interface LangState {
  lang: Lang;
  setLang: (lang: Lang) => void;
}

export const useLangStore = create<LangState>((set) => ({
  lang: initialLang(),
  setLang: (lang) => {
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      /* depolama kapalı olabilir */
    }
    set({ lang });
  },
}));

// Ekran okuyucular ve tarayıcı (heceleme, çeviri önerisi) doğru dili bilsin.
function syncDocumentLang(lang: Lang): void {
  if (typeof document !== "undefined") document.documentElement.lang = lang;
}
syncDocumentLang(useLangStore.getState().lang);
useLangStore.subscribe((s) => syncDocumentLang(s.lang));

export type Vars = Record<string, string | number>;

export function format(lang: Lang, key: MessageKey, vars?: Vars): string {
  const text = DICTS[lang][key];
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in vars ? String(vars[name]) : match,
  );
}

export function currentLang(): Lang {
  return useLangStore.getState().lang;
}

/** React dışı kod için: o anki dilde çeviri. */
export function translate(key: MessageKey, vars?: Vars): string {
  return format(currentLang(), key, vars);
}

export interface Translator {
  lang: Lang;
  t: (key: MessageKey, vars?: Vars) => string;
  /** Veriden gelen iki dilli alan: Türkçesi ve İngilizcesi verilir, dile göre biri döner. */
  pick: (trText: string, enText: string | null | undefined) => string;
}

export function translator(lang: Lang): Translator {
  return {
    lang,
    t: (key, vars) => format(lang, key, vars),
    pick: (trText, enText) => (lang === "en" && enText ? enText : trText),
  };
}

export function useT(): Translator {
  const lang = useLangStore((s) => s.lang);
  return useMemo(() => translator(lang), [lang]);
}
