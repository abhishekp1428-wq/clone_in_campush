// The like quota's words. The quota itself is the server's (GET /v1/me/like-quota):
// the app shows it but never decides whether a like is allowed. Only likes spend
// it; passing, viewing and browsing never do.

/** "5 likes left", "1 like left", "No likes left". */
export function likesLeftLabel(remaining: number): string {
  if (remaining <= 0) return "No likes left";
  return `${remaining} ${remaining === 1 ? "like" : "likes"} left`;
}

/** "Mon, 29 Sep" in the viewer's locale (and timezone). */
export function formatResetDay(time: number): string {
  return new Date(time).toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}
