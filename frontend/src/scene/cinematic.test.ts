import { describe, expect, it } from "vitest";

import { followFactor, shotDirection, shotDistance, shotFor } from "./cinematic";

describe("sinematik kamera", () => {
  it("aynı adım her zaman aynı açıdan çekilir, ardışık adımlar farklıdır", () => {
    expect(shotFor(3)).toEqual(shotFor(3));
    expect(shotFor(0)).not.toEqual(shotFor(1));
  });

  it("yön birim vektördür ve silahın sağ tarafından, yukarıdan bakar", () => {
    const [x, y, z] = shotDirection(shotFor(2), 0.3);
    expect(Math.hypot(x, y, z)).toBeCloseTo(1);
    expect(y).toBeGreaterThan(0);
    expect(z).toBeGreaterThan(0);
  });

  it("mesafe parça boyutuyla büyür ama sınırlar içinde kalır", () => {
    expect(shotDistance(0.005, 35)).toBe(0.3);
    expect(shotDistance(2, 35)).toBe(1.4);
    expect(shotDistance(0.15, 35)).toBeGreaterThan(shotDistance(0.1, 35));
  });

  it("yumuşatma katsayısı 0–1 arasında, kare süresiyle artar", () => {
    expect(followFactor(0)).toBe(0);
    expect(followFactor(1 / 30)).toBeGreaterThan(followFactor(1 / 120));
    expect(followFactor(100)).toBeCloseTo(1);
  });
});
