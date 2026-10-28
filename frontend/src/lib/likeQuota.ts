// The quota's words. A **swap** is what the student spends to like someone: the
// quota itself is the server's (GET /v1/me/like-quota), and the app shows it but
// never decides whether a like is allowed. Only likes spend a swap; passing,
// viewing and browsing never do.
//
// "Likes you" keeps its name — a swap is the currency, a like is what it buys.

/** "5 swaps", "1 swap", "No swaps left". */
export function swapsLabel(remaining: number): string {
  if (remaining <= 0) return "No swaps left";
  return `${remaining} ${remaining === 1 ? "swap" : "swaps"}`;
}

/** "Mon, 29 Sep" in the viewer's locale (and timezone). */
export function formatResetDay(time: number): string {
  return new Date(time).toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}
