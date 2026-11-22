import type { LikelyRound } from "@/types";

/**
 * What a revealed round says. Both fields are in the viewer's frame: "me" is
 * the viewer, "them" the partner.
 */
export function likelyLine(round: LikelyRound, partnerName: string): string {
  if (round.mine === round.theirs) return `You both said ${round.mine === "me" ? "you" : partnerName}.`;
  // Each pointed at themselves, or each at the other.
  return round.mine === "me" ? "You each pointed at yourselves." : "You pointed at each other.";
}
