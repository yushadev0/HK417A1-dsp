/**
 * Algoritma kutularının ızgara yerleşimi (2 sütun). Yalnızca arayüz yerleşimi; algoritma
 * mantığı yok.
 *
 * - Kapalıyken kutular sırayla ikişer ikişer dizilir; tek kalan son kutu satırı doldurur.
 * - Bir kutu açılınca kendi satırında kalır ve tam genişliğe büyür: üstündeki kutular yerinden
 *   oynamaz, yalnızca satır arkadaşı ve sonrakiler bir alta kayar.
 */

export interface Cell {
  /** 1 tabanlı (CSS grid-row). */
  row: number;
  /** 1 tabanlı (CSS grid-column). */
  col: number;
  span: 1 | 2;
}

export function bentoLayout<T>(items: readonly T[], expanded: T | null): Map<T, Cell> {
  const collapsed = flow(items, 1);
  const open = expanded === null ? undefined : collapsed.get(expanded);
  if (expanded === null || !open) return collapsed;

  const cells = new Map<T, Cell>();
  for (const item of items) {
    const cell = collapsed.get(item);
    if (cell && cell.row < open.row) cells.set(item, cell);
  }
  cells.set(expanded, { row: open.row, col: 1, span: 2 });
  const rest = items.filter((item) => !cells.has(item));
  for (const [item, cell] of flow(rest, open.row + 1)) cells.set(item, cell);
  return cells;
}

function flow<T>(items: readonly T[], startRow: number): Map<T, Cell> {
  const cells = new Map<T, Cell>();
  items.forEach((item, i) => {
    const lastAlone = i === items.length - 1 && i % 2 === 0;
    cells.set(item, {
      row: startRow + Math.floor(i / 2),
      col: (i % 2) + 1,
      span: lastAlone ? 2 : 1,
    });
  });
  return cells;
}
