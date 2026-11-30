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

/** Bir sayıyı arayüz için kısa gösterir (parametre değerleri). */
export function paramValue(value: number, kind: "int" | "float"): string {
  return kind === "int" ? integer.format(value) : decimal2.format(value);
}
