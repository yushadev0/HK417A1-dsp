/**
 * Sinematik kamera çekimleri (yalnızca gösterim). Her adım sabit bir açıdan çekilir: aynı sıra
 * her oynatmada aynı görünür (rastgelelik yok). Açılar silahın sağ tarafından (+Z) bakar.
 */
import type { Vec3 } from "../lib/playback";

/** Adım başına yatay açı (radyan; 0 = tam sağ yan, + = namlu tarafına doğru). */
const YAWS = [-0.55, 0.45, -0.2, 0.7, 0.1, -0.8, 0.35] as const;
/** Adım başına yükseklik açısı (radyan). */
const PITCHES = [0.3, 0.5, 0.18, 0.4, 0.25] as const;

/** Adım boyunca kameranın yavaşça dönme hızı (radyan/sn). */
export const DRIFT_PER_SECOND = 0.07;
/** Takip yumuşaklığı (1/sn): büyüdükçe kamera hedefe daha çabuk yetişir. */
export const FOLLOW_RATE = 2.2;

export interface Shot {
  yaw: number;
  pitch: number;
}

export function shotFor(stepIndex: number): Shot {
  const i = Math.max(stepIndex, 0);
  return {
    yaw: YAWS[i % YAWS.length] ?? 0,
    pitch: PITCHES[i % PITCHES.length] ?? 0.3,
  };
}

/** Hedeften kameraya birim yön; `drift` yatay açıya eklenir. */
export function shotDirection(shot: Shot, drift = 0): Vec3 {
  const yaw = shot.yaw + drift;
  const c = Math.cos(shot.pitch);
  return [Math.sin(yaw) * c, Math.sin(shot.pitch), Math.cos(yaw) * c];
}

/**
 * Yarıçapı `radius` olan küreyi dikey görüş açısına rahatça sığdıran mesafe. Küçük pimlerde
 * aşırı yakın, büyük gövde hareketlerinde aşırı uzak çekim olmasın diye sınırlanır.
 */
export function shotDistance(radius: number, fovDeg: number): number {
  const half = (fovDeg * Math.PI) / 360;
  const fit = (radius / Math.sin(half)) * 1.5;
  return Math.min(Math.max(fit, 0.3), 1.4);
}

/** Kare hızından bağımsız üstel yumuşatma katsayısı. */
export function followFactor(dt: number, rate = FOLLOW_RATE): number {
  return 1 - Math.exp(-Math.max(dt, 0) * rate);
}
