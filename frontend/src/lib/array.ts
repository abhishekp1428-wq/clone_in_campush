/** A copy of `items` with the entries at `i` and `j` exchanged (unchanged if either is out of range). */
export function swapItems<T>(items: readonly T[], i: number, j: number): T[] {
  const next = [...items];
  const a = next[i];
  const b = next[j];
  if (a === undefined || b === undefined) return next;
  next[i] = b;
  next[j] = a;
  return next;
}

/** A copy of `items` with `item` removed if present, otherwise appended. */
export function toggleItem<T>(items: readonly T[], item: T): T[] {
  return items.includes(item)
    ? items.filter((existing) => existing !== item)
    : [...items, item];
}
