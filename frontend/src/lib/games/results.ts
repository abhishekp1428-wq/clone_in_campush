import type { ActivityKind, LastResult } from "@/types";

/** The score as "a to b" or "a–b", the way the server words it for that game. */
function scoreFor(kind: ActivityKind, summary: string, winnerFirst: boolean): string {
  const match = /^(\d+)\s*(?:to|–|-)\s*(\d+)$/.exec(summary.trim());
  if (!match) return summary;
  const [a, b] = [match[1] ?? "", match[2] ?? ""];
  const [first, second] = winnerFirst ? [a, b] : [b, a];
  return kind === "stone_paper_scissors" ? `${first}–${second}` : `${first} to ${second}`;
}

/** "Last time: Kavya won, 23 to 22". The server's summary has the viewer's score first. */
export function lastResultLine(kind: ActivityKind, last: LastResult | null, partnerName: string): string | null {
  if (!last || last.winner === null) return null;
  if (last.winner === "draw") return "Last time: a draw";
  const who = last.winner === "me" ? "you" : partnerName;
  const score = last.summary ? `, ${scoreFor(kind, last.summary, last.winner === "me")}` : "";
  return `Last time: ${who} won${score}`;
}

export function playedLine(played: number): string {
  if (played <= 0) return "Not played yet";
  if (played === 1) return "Played once";
  return `Played ${played} times`;
}
