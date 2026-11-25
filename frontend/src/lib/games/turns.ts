import { formatShortDate, formatTimeAgo } from "@/lib/date";
import type { Participant, TurnMove } from "@/types";

export function turnLine(
  run: { moves: readonly TurnMove[]; turn: Participant | null },
  opts: { partnerName: string; live: boolean; left: boolean; now: number },
): { heading: string; detail: string } {
  const { partnerName, live, left, now } = opts;
  if (run.turn === null) return { heading: "", detail: "" };
  if (run.turn === "me") {
    if (live) return { heading: "Your move.", detail: "" };
    const lastPartnerMove = [...run.moves].reverse().find((move) => move.by === "them");
    if (lastPartnerMove) {
      const days = Math.floor((now - lastPartnerMove.madeAt) / 86_400_000);
      const ago = formatTimeAgo(lastPartnerMove.madeAt, now);
      const played =
        days >= 7
          ? `played on ${formatShortDate(lastPartnerMove.madeAt)}`
          : ago === "Just now"
            ? "played just now"
            : `played ${ago} ago`;
      return {
        heading: "Your move.",
        detail: `${partnerName} ${played}. They'll see your move next time they're here.`,
      };
    }
    return {
      heading: "Your move.",
      detail: `You go first. ${partnerName} sees your move next time they're here.`,
    };
  }
  if (left) return { heading: `${partnerName} stepped away.`, detail: "The game is saved." };
  if (live) return { heading: `${partnerName}'s move.`, detail: `${partnerName} is choosing…` };
  if (run.moves.some((move) => move.by === "me")) {
    return { heading: "Your move is in.", detail: `${partnerName} plays theirs whenever they're next here.` };
  }
  return { heading: `${partnerName}'s move.`, detail: `${partnerName} hasn't played yet. They go first.` };
}

export function initialsOf(myName: string, partnerName: string): { mine: string; theirs: string } {
  const mine = Array.from(myName.trim());
  const theirs = Array.from(partnerName.trim());
  const firstMine = (mine[0] ?? "").toUpperCase();
  const firstTheirs = (theirs[0] ?? "").toUpperCase();
  if (firstMine !== firstTheirs) return { mine: firstMine, theirs: firstTheirs };
  if (mine.length < 2 || theirs.length < 2) return { mine: "You", theirs: firstTheirs };
  const secondMine = `${firstMine}${(mine[1] ?? "").toLowerCase()}`;
  const secondTheirs = `${firstTheirs}${(theirs[1] ?? "").toLowerCase()}`;
  if (secondMine === secondTheirs) return { mine: "You", theirs: firstTheirs };
  return { mine: secondMine, theirs: secondTheirs };
}
