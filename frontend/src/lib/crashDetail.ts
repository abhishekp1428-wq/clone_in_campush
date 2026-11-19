/**
 * The one line of a crash worth putting on screen. A student can't act on a
 * stack trace, but they can read this back to us — and without it a crash on
 * someone else's phone tells us nothing, because the app reports to no service
 * and its console is only visible over a USB cable.
 */
export function crashDetail(error: Error | null): string | null {
  const message = error?.message.trim();
  if (!message) return null;
  return message.length > 160 ? `${message.slice(0, 159)}…` : message;
}
