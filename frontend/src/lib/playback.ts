/**
 * Bir sonucun (backend'in adım dökümü) animasyon planına çevrilmesi. Maliyet hesaplanmaz;
 * süreler ve cezalar `breakdown`'dan okunur, yalnızca zamana ölçeklenir.
 */
import type { PartOut, StepCost } from "../api/types";

export type Vec3 = [number, number, number];

export interface PlanStep {
  index: number;
  phase: StepCost["phase"];
  part: string;
  /** Ceza beklemesi (alet/yön/dal değişimi) — hareketten önce. */
  penaltyStart: number;
  penaltyDuration: number;
  /** Parça hareketi. */
  moveStart: number;
  moveDuration: number;
  end: number;
  penalties: PenaltyTag[];
  violated: boolean;
  /** Sökme: 0 → 1, takma: 1 → 0 (1 = parça sökülmüş, patlatılmış konumda). */
  from: 0 | 1;
  to: 0 | 1;
  cost: StepCost;
}

export interface PenaltyTag {
  kind: "tool" | "orientation" | "branch" | "violation";
  label: string;
  seconds: number;
}

export interface Plan {
  steps: PlanStep[];
  duration: number;
}

const PENALTY_LABELS: Record<PenaltyTag["kind"], string> = {
  tool: "Alet değişimi",
  orientation: "Yön değişimi",
  branch: "Dal geçişi",
  violation: "İhlal cezası",
};

export function penaltyTags(step: StepCost): PenaltyTag[] {
  const tags: PenaltyTag[] = [];
  const add = (kind: PenaltyTag["kind"], seconds: number) => {
    if (seconds > 0) tags.push({ kind, label: PENALTY_LABELS[kind], seconds });
  };
  add("tool", step.tool_penalty);
  add("orientation", step.orientation_penalty);
  add("branch", step.branch_penalty);
  add("violation", step.violation_penalty);
  return tags;
}

/** `scale`: model saniyesi başına animasyon saniyesi. */
export function buildPlan(breakdown: StepCost[], scale: number): Plan {
  let t = 0;
  const steps = breakdown.map((cost, index): PlanStep => {
    const penalties = penaltyTags(cost);
    const penaltySeconds = penalties.reduce((sum, p) => sum + p.seconds, 0);
    const penaltyStart = t;
    const penaltyDuration = penaltySeconds * scale;
    const moveStart = penaltyStart + penaltyDuration;
    const moveDuration = Math.max(cost.base_time * scale, 0.05);
    t = moveStart + moveDuration;
    const disassembly = cost.phase === "disassembly";
    return {
      index,
      phase: cost.phase,
      part: cost.part,
      penaltyStart,
      penaltyDuration,
      moveStart,
      moveDuration,
      end: t,
      penalties,
      violated: cost.violated,
      from: disassembly ? 0 : 1,
      to: disassembly ? 1 : 0,
      cost,
    };
  });
  return { steps, duration: t };
}

/** Adıma atlarken adım başlangıcına eklenen pay (sn); kayan nokta yuvarlamasına karşı. */
export const SEEK_EPSILON = 1e-4;

/** Zaman → o anda yürüyen adımın indeksi (bittiyse son adım, boşsa -1). */
export function stepAt(plan: Plan, time: number): number {
  const { steps } = plan;
  if (steps.length === 0) return -1;
  const t = time + SEEK_EPSILON / 2;
  let lo = 0;
  let hi = steps.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if ((steps[mid]?.penaltyStart ?? 0) <= t) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/**
 * ←/→ ile gidilecek adım. Geri: adımın ortasındaysa (veya sıra bittiyse) önce o adımın başına,
 * değilse bir öncekine. İleri: bir sonrakinin başına.
 */
export function navigateTarget(
  current: number,
  delta: -1 | 1,
  count: number,
  state: { midStep: boolean; finished: boolean },
): number {
  if (count === 0) return -1;
  if (current < 0) return 0;
  const target = delta < 0 && (state.midStep || state.finished) ? current : current + delta;
  return Math.min(Math.max(target, 0), count - 1);
}

/** Ceza beklemesindeyse o adımın ceza etiketleri, değilse boş. */
export function activePenalties(plan: Plan, time: number): PenaltyTag[] {
  const step = plan.steps[stepAt(plan, time)];
  if (!step || step.penaltyDuration === 0) return [];
  return time >= step.penaltyStart && time < step.moveStart ? step.penalties : [];
}

/**
 * Sökme yolunun köşe noktaları (yerel öteleme): ilk nokta takılı konum (0), son nokta sökülmüş
 * konum. Her yol parçası bir öncekinin ucuna yön × mesafe ekler.
 */
export function pathPoints(path: PartOut["path"]): Vec3[] {
  const points: Vec3[] = [[0, 0, 0]];
  for (const { direction, distance } of path) {
    const [x, y, z] = points[points.length - 1] as Vec3;
    points.push([
      x + direction[0] * distance,
      y + direction[1] * distance,
      z + direction[2] * distance,
    ]);
  }
  return points;
}

/** Yol üzerinde `f` (0–1) oranındaki nokta. Oran yol uzunluğuna göre dağılır (sabit hız). */
export function pointOnPath(points: Vec3[], f: number): Vec3 {
  const lengths = points.slice(1).map((p, i) => {
    const q = points[i] as Vec3;
    return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  });
  const total = lengths.reduce((a, b) => a + b, 0);
  let rest = Math.min(Math.max(f, 0), 1) * total;
  for (let i = 0; i < lengths.length; i++) {
    const len = lengths[i] as number;
    const a = points[i] as Vec3;
    const b = points[i + 1] as Vec3;
    if (rest <= len || i === lengths.length - 1) {
      const k = len > 0 ? Math.min(rest / len, 1) : 1;
      return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
    }
    rest -= len;
  }
  return points[points.length - 1] ?? [0, 0, 0];
}

/**
 * Menteşe açan parçanın (ör. arka pim) hareket oranının bölünmesi: ilk yarıda parça kendi yolunu
 * izler, ikinci yarıda menteşe döner. Takarken tersine: önce menteşe kapanır, sonra parça girer.
 */
export function splitHingeFactor(f: number): { path: number; hinge: number } {
  const x = Math.min(Math.max(f, 0), 1);
  return { path: Math.min(1, x * 2), hinge: Math.max(0, x * 2 - 1) };
}

/** Yumuşak hızlanıp yavaşlama (sinüs). */
export function easeInOut(x: number): number {
  return 0.5 - Math.cos(Math.PI * Math.min(Math.max(x, 0), 1)) / 2;
}

/**
 * `t` anında her parçanın sökülme oranı (0 = takılı, 1 = sökülmüş konumda). Saf fonksiyon:
 * zaman çizelgesi hangi yöne atlarsa atlasın aynı sonucu verir. Planda adı geçmeyen
 * parçalar listede yer almaz (takılı kalır).
 */
export function partFactors(plan: Plan, t: number): Map<string, number> {
  const factors = new Map<string, number>();
  for (const step of plan.steps) {
    if (!factors.has(step.part)) factors.set(step.part, step.from);
  }
  for (const step of plan.steps) {
    if (t < step.moveStart) break;
    if (t >= step.end) {
      factors.set(step.part, step.to);
    } else {
      const k = easeInOut((t - step.moveStart) / step.moveDuration);
      factors.set(step.part, step.from + (step.to - step.from) * k);
    }
  }
  return factors;
}

/** Bir adımın başlangıcında hangi parçalar sökülmüş durumda? (adım öncesi durum) */
export function removedBefore(plan: Plan, index: number): Set<string> {
  const removed = new Set<string>();
  for (const step of plan.steps.slice(0, Math.max(index, 0))) {
    if (step.to === 1) removed.add(step.part);
    else removed.delete(step.part);
  }
  return removed;
}
