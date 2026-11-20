import type { LikelyRound } from "@/types";

/** Both fields are in the viewer's frame: "me" is the viewer, "them" the partner. */
export function likelyLine(round: LikelyRound, partnerName: string): string {
  const said = (who: LikelyRound["mine"]) => (who === "me" ? "you" : partnerName);
  if (round.mine === round.theirs) return `You both said ${said(round.mine)}.`;
  return `You said ${said(round.mine)}, ${partnerName} said ${said(round.theirs)}.`;
}
