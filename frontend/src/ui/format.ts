/** Türkçe sayı biçimleri: ondalık virgül, binlik nokta, birimle. */

const decimal1 = new Intl.NumberFormat("tr-TR", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const decimal2 = new Intl.NumberFormat("tr-TR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const integer = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 0 });

/** 184.5 → "184,5 sn" */
export function seconds(value: number, digits: 1 | 2 = 1): string {
  return `${(digits === 1 ? decimal1 : decimal2).format(value)} sn`;
}

/** 0.023 → "%2,3" */
export function percent(ratio: number): string {
  return `%${decimal1.format(ratio * 100)}`;
}

/** 138600 → "138.600" */
export function count(value: number): string {
  return integer.format(value);
}

/**
 * Elle girilen sayı: "0,25", "0.25", "1.000", "60 sn" kabul edilir. Tam sayı parametrelerde
 * yuvarlanır, sınırların dışındaysa en yakın sınıra çekilir. Anlaşılmazsa null.
 */
export function parseNumberInput(
  text: string,
  kind: "int" | "float",
  min: number,
  max: number,
): number | null {
  let cleaned = text.trim().replace(/\s|sn$/gi, "");
  // Hem nokta hem virgül varsa nokta binlik ayırıcıdır (1.000,5); yalnız virgül ondalıktır.
  if (cleaned.includes(",")) cleaned = cleaned.replace(/\./g, "").replace(",", ".");
  else if (kind === "int" && /^\d{1,3}(\.\d{3})+$/.test(cleaned))
    cleaned = cleaned.replace(/\./g, "");
  if (cleaned === "" || !/^-?\d*\.?\d+$/.test(cleaned)) return null;
  let value = Number(cleaned);
  if (!Number.isFinite(value)) return null;
  if (kind === "int") value = Math.round(value);
  return Math.min(Math.max(value, min), max);
}

/** Bir sayıyı arayüz için kısa gösterir (parametre değerleri). */
export function paramValue(value: number, kind: "int" | "float"): string {
  return kind === "int" ? integer.format(value) : decimal2.format(value);
}
