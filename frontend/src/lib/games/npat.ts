/** Compares answers the way the server does, for display only: no accents, no case, no edge spaces. */
export function fold(s: string): string {
  return s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
}
