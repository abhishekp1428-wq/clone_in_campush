// The Duo's clock on this device: invitations that were never answered expire.
// Nothing here acts for the other person (their side comes from the server).
import type { Duo, DuoEvent } from "@/types";

const open = (status: string) => status === "sent" || status === "pending";

/** The earliest thing this Duo is waiting on, or null. */
export function nextDueForDuo(duo: Duo, now: number): number | null {
  if (duo.status !== "active") return null;
  let next: number | null = null;
  for (const invitation of duo.invitations) {
    const at = invitation.expiresAt;
    if (open(invitation.status) && at > now && (next === null || at < next)) next = at;
  }
  return next;
}

function expireInvitations(duo: Duo, now: number): Duo {
  if (!duo.invitations.some((inv) => open(inv.status) && inv.expiresAt <= now)) return duo;
  return {
    ...duo,
    invitations: duo.invitations.map((inv) =>
      open(inv.status) && inv.expiresAt <= now ? { ...inv, status: "expired" } : inv,
    ),
  };
}

/** Applies everything due by `now` to one Duo. */
export function dueForDuo(duo: Duo, now: number): { duo: Duo; events: DuoEvent[] } {
  if (duo.status !== "active") return { duo, events: [] };
  return { duo: expireInvitations(duo, now), events: [] };
}
