/** Yakınsama grafiği verisi: farklı iterasyon ölçeklerini ortak bir "ilerleme %" eksenine alır. */
import type { HistoryPoint } from "../api/types";

export type CurveMetric = "best_cost" | "current_cost";

export interface CurvePoint {
  /** 0–100 */
  progress: number;
  value: number;
}

export function toCurve(
  points: HistoryPoint[],
  expected: number,
  metric: CurveMetric,
): CurvePoint[] {
  const denom = Math.max(expected, 1);
  return points.map((p) => ({
    progress: Math.min(100, (p.iteration / denom) * 100),
    value: p[metric],
  }));
}

/** Eğrinin ilk ve son değerleri arasında hedefe (optimuma) ilk ulaşıldığı ilerleme. */
export function firstReach(curve: CurvePoint[], target: number, eps = 1e-6): number | null {
  const hit = curve.find((p) => p.value <= target + eps);
  return hit ? hit.progress : null;
}

/** Tüm eğrilerin ortak Y aralığı, biraz pay bırakarak. */
export function yDomain(values: number[]): [number, number] {
  if (values.length === 0) return [0, 1];
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const pad = Math.max((hi - lo) * 0.08, 1);
  return [Math.floor(lo - pad), Math.ceil(hi + pad)];
}
