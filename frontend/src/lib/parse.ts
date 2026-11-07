// Runtime parsers for data read back from localStorage. Stored JSON is untrusted:
// it may come from an older build, be hand-edited, or be corrupted. Each parser
// returns a well-formed domain value, defaulting or dropping whatever doesn't fit,
// so bad storage can never crash rendering.

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isOneOf<T extends string>(
  value: unknown,
  allowed: readonly T[],
): value is T {
  return allowed.some((option) => option === value);
}

export const isString = (value: unknown): value is string => typeof value === "string";
export const isFiniteNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

export const readNumber = (value: unknown, fallback: number): number =>
  isFiniteNumber(value) ? value : fallback;

export const readBoolean = (value: unknown, fallback: boolean): boolean =>
  typeof value === "boolean" ? value : fallback;

export const readOneOf = <T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: T,
): T => (isOneOf(value, allowed) ? value : fallback);

export const readNullableNumber = (value: unknown): number | null =>
  isFiniteNumber(value) ? value : null;

/** Parses each item of an array, keeping only the ones that parse. */
export function readList<T>(
  value: unknown,
  parseItem: (item: unknown) => T | null,
): T[] {
  if (!Array.isArray(value)) return [];
  const items: T[] = [];
  for (const raw of value) {
    const item = parseItem(raw);
    if (item !== null) items.push(item);
  }
  return items;
}
