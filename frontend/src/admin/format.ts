/** Formatting helpers for the console (kept out of the component modules). */

/** A recorded timestamp in the operator's own locale and timezone. */
export function when(date: string): string {
  return new Date(date).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}
