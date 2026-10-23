import type { CampusPost, GameRound } from "@/services";

/** Parity with the server's caption limit (campus/schemas.py). */
export const CAPTION_MAX = 220;

/** One line, as the server stores it: line breaks and runs of spaces become one space. */
export function cleanCaption(text: string): string {
  return text.replace(/\s+/g, " ").replace(/\p{Cc}/gu, "").trim();
}

/** "23h left", "40m left", "Ending" — how long a post has before it disappears. */
export function timeLeft(expiresAt: number, now: number): string {
  const minutes = Math.floor((expiresAt - now) / 60_000);
  if (minutes < 1) return "Ending";
  if (minutes < 60) return `${minutes}m left`;
  return `${Math.floor(minutes / 60)}h left`;
}

/** The feed's authors in feed order, once each (the row of faces at the top). */
export function postersOf(posts: readonly CampusPost[]): CampusPost[] {
  const seen = new Set<string>();
  return posts.filter((post) => {
    if (seen.has(post.author.publicId)) return false;
    seen.add(post.author.publicId);
    return true;
  });
}

/** How many revealed rounds the two picked the same option in. */
export function agreements(results: readonly GameRound[]): number {
  return results.filter((round) => round.mine === round.theirs).length;
}

/** What the end of a game says about the two of them. */
export function verdict(same: number, rounds: number): string {
  if (rounds === 0) return "Nothing to compare yet.";
  if (same === rounds) return "Same answers, every round.";
  if (same === 0) return "Opposites. That's a conversation.";
  if (same / rounds >= 0.6) return "More alike than not.";
  return "A little of both.";
}

/** The first name, for "Meera picked" and "You & Meera". */
export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}
