// The daily check-in's bookkeeping on the device. The server keeps the streak;
// this only stops the app asking twice in one day.

const INDIA_OFFSET_MS = (5 * 60 + 30) * 60_000;

/** "2026-11-08": the India date at `time` (India has one offset all year). */
export function indiaDay(time: number): string {
  return new Date(time + INDIA_OFFSET_MS).toISOString().slice(0, 10);
}

/** Storage can be missing or refuse (private mode, cleared data): never fatal. */
export function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStored(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Asking again tomorrow is the worst that happens.
  }
}
