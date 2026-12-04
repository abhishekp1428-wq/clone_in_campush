import type { DobValue } from "@/components/onboarding/DobFields";

/** A typed date of birth as YYYY-MM-DD, or null while it isn't a real date. */
export function isoDate({ day, month, year }: DobValue): string | null {
  if (day.length < 1 || month.length < 1 || year.length !== 4) return null;
  const d = Number(day);
  const m = Number(month);
  const y = Number(year);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) {
    return null;
  }
  return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
}
