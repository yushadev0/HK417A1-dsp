/**
 * Dile duyarlı sayı biçimleri. Türkçe: ondalık virgül, binlik nokta, "sn", "%2,3".
 * İngilizce: ondalık nokta, binlik virgül, "s", "2.3%".
 */
import { currentLang, type Lang } from "../i18n";

const LOCALE: Record<Lang, string> = { tr: "tr-TR", en: "en-US" };

function formatter(lang: Lang, digits: 0 | 1 | 2): Intl.NumberFormat {
  const key = `${lang}:${digits}`;
  let f = cache.get(key);
  if (!f) {
    f = new Intl.NumberFormat(LOCALE[lang], {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
    cache.set(key, f);
  }
  return f;
}
const cache = new Map<string, Intl.NumberFormat>();

/** 184.5 → "184,5 sn" / "184.5 s" */
export function seconds(value: number, digits: 1 | 2 = 1, lang: Lang = currentLang()): string {
  return `${formatter(lang, digits).format(value)} ${lang === "tr" ? "sn" : "s"}`;
}

/** 0.023 → "%2,3" / "2.3%" */
export function percent(ratio: number, lang: Lang = currentLang()): string {
  const n = formatter(lang, 1).format(ratio * 100);
  return lang === "tr" ? `%${n}` : `${n}%`;
}

/** Tam yüzde (eksen etiketleri): 25 → "%25" / "25%" */
export function wholePercent(value: number, lang: Lang = currentLang()): string {
  return lang === "tr" ? `%${value}` : `${value}%`;
}

/** 138600 → "138.600" / "138,600" */
export function count(value: number, lang: Lang = currentLang()): string {
  return formatter(lang, 0).format(value);
}

/** Hız çarpanı: 0.5 → "0,5×" / "0.5×" */
export function multiplier(value: number, lang: Lang = currentLang()): string {
  return `${lang === "tr" ? String(value).replace(".", ",") : String(value)}×`;
}

/**
 * Elle girilen sayı: "0,25", "0.25", "1.000", "1,000", "60 sn", "60 s" kabul edilir. Tam sayı
 * parametrelerde yuvarlanır, sınırların dışındaysa en yakın sınıra çekilir. Anlaşılmazsa null.
 */
export function parseNumberInput(
  text: string,
  kind: "int" | "float",
  min: number,
  max: number,
  lang: Lang = currentLang(),
): number | null {
  let cleaned = text.trim().replace(/\s|sn$|s$/gi, "");
  const [group, decimal] = lang === "tr" ? [".", ","] : [",", "."];
  const groupRe = lang === "tr" ? /^\d{1,3}(\.\d{3})+$/ : /^\d{1,3}(,\d{3})+$/;
  if (cleaned.includes(group) && cleaned.includes(decimal)) {
    // İkisi birden varsa binlik ayırıcı atılır: 1.000,5 / 1,000.5
    cleaned = cleaned.split(group).join("").replace(decimal, ".");
  } else if (groupRe.test(cleaned) && (kind === "int" || lang === "en")) {
    cleaned = cleaned.split(group).join("");
  } else if (cleaned.includes(",")) {
    // Tek virgül her iki dilde de ondalık sayılır (İngilizcede "0,25" yazan da anlaşılsın).
    cleaned = cleaned.replace(",", ".");
  }
  if (cleaned === "" || !/^-?\d*\.?\d+$/.test(cleaned)) return null;
  let value = Number(cleaned);
  if (!Number.isFinite(value)) return null;
  if (kind === "int") value = Math.round(value);
  return Math.min(Math.max(value, min), max);
}

/** Bir sayıyı arayüz için kısa gösterir (parametre değerleri). */
export function paramValue(
  value: number,
  kind: "int" | "float",
  lang: Lang = currentLang(),
): string {
  return formatter(lang, kind === "int" ? 0 : 2).format(value);
}
