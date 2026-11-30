/** Açılış doğrulaması: YAML kimlikleri ile GLB node adlarının eşleşmesi (yalnızca isimle). */

export interface ModelCheck {
  found: string[];
  missing: string[];
  /** GLB'de olup YAML'da olmayan node'lar (bilgi amaçlı). */
  extra: string[];
}

export function checkModelNodes(ids: string[], nodeNames: Iterable<string>): ModelCheck {
  const names = new Set(nodeNames);
  const wanted = new Set(ids);
  return {
    found: ids.filter((id) => names.has(id)),
    missing: ids.filter((id) => !names.has(id)),
    extra: [...names].filter((n) => !wanted.has(n)).sort(),
  };
}
