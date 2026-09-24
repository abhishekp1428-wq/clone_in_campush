let sequence = 0;

/** Unique within this device; no crypto needed (and none exists on plain-http LAN). */
export function newId(prefix: string, now: number): string {
  sequence = (sequence + 1) % 1_000_000;
  return `${prefix}-${now.toString(36)}${sequence.toString(36)}`;
}
