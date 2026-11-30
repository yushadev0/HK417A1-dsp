/**
 * Öncelik grafı için katmanlı yerleşim: satır = en uzun öncül zincirinin derinliği, satır içinde
 * YAML sırası. Algoritma değil, yalnızca çizim yerleşimi.
 */

export interface LayoutNode {
  id: string;
  depth: number;
  x: number;
  y: number;
}

export interface LayoutOptions {
  nodeWidth: number;
  nodeHeight: number;
  gapX: number;
  gapY: number;
}

export function layeredLayout(
  ids: string[],
  edges: [string, string][],
  options: LayoutOptions,
): LayoutNode[] {
  const preds = new Map<string, string[]>(ids.map((id) => [id, []]));
  for (const [a, b] of edges) {
    if (preds.has(a) && preds.has(b)) preds.get(b)?.push(a);
  }
  const depth = new Map<string, number>();
  const visit = (id: string, stack: Set<string>): number => {
    const known = depth.get(id);
    if (known !== undefined) return known;
    if (stack.has(id)) throw new Error(`Öncelik grafında döngü: ${id}`);
    stack.add(id);
    const d = Math.max(-1, ...(preds.get(id) ?? []).map((p) => visit(p, stack))) + 1;
    stack.delete(id);
    depth.set(id, d);
    return d;
  };
  ids.forEach((id) => visit(id, new Set()));

  const rows = new Map<number, string[]>();
  for (const id of ids) {
    const d = depth.get(id) ?? 0;
    rows.set(d, [...(rows.get(d) ?? []), id]);
  }
  const widest = Math.max(...[...rows.values()].map((r) => r.length));
  const totalWidth = widest * options.nodeWidth + (widest - 1) * options.gapX;

  const nodes: LayoutNode[] = [];
  for (const [d, row] of rows) {
    const rowWidth = row.length * options.nodeWidth + (row.length - 1) * options.gapX;
    const offset = (totalWidth - rowWidth) / 2;
    row.forEach((id, i) => {
      nodes.push({
        id,
        depth: d,
        x: offset + i * (options.nodeWidth + options.gapX),
        y: d * (options.nodeHeight + options.gapY),
      });
    });
  }
  return nodes;
}
