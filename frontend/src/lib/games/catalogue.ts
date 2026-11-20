import { ACTIVITIES } from "@/config/activities";
import { GAME_GROUPS, type GameGroup } from "@/config/games";
import { latestRun } from "@/lib/duo";
import type { ActivityKind, Duo, DuoActivityRun, DuoPresence } from "@/types";

export interface CatalogueGroup {
  group: GameGroup;
  kinds: ActivityKind[];
}

function liveCapable(kind: ActivityKind): boolean {
  const { plays } = ACTIVITIES[kind];
  return plays === "live" || plays === "both";
}

/** The games, grouped; with the partner around, the ones you can play right now come first. */
export function gameCatalogue(
  _duo: Duo,
  presence: DuoPresence,
  groupsOf: readonly GameGroup[] = GAME_GROUPS,
): CatalogueGroup[] {
  const together = presence.state === "online" || presence.state === "in_activity";
  const groups: CatalogueGroup[] = [];
  for (const group of groupsOf) {
    const kinds = group.kinds.filter((kind) => ACTIVITIES[kind].available);
    if (kinds.length === 0) continue;
    if (together) kinds.sort((a, b) => Number(liveCapable(b)) - Number(liveCapable(a)));
    groups.push({ group, kinds });
  }
  return groups;
}

/** Whether the other person has moved on this run, so the viewer is the one to go. */
export function partnerMoved(run: DuoActivityRun): boolean {
  switch (run.kind) {
    case "this_or_that":
    case "would_you_rather":
    case "guess_me":
    case "who_more_likely":
    case "never_have_i_ever":
    case "name_place_animal_thing":
      return run.partnerAnswered.length > 0;
    case "stone_paper_scissors":
      return run.partnerThrew;
    case "our_questions":
    case "campus_memory":
    case "first_hangout":
    case "campus_bingo":
    case "song_swap":
      return run.partnerAnswered;
    case "two_truths":
      return run.author === "them";
    case "book_cricket":
      return run.batting === "me";
    case "movie_pick":
      return run.rounds.some((round) => round.partnerPicked);
  }
}

export interface GameState {
  label: string;
  /** "live" is for callers that know presence (the partner is in this game now); none yet. */
  tone: "turn" | "live" | "new" | "plain";
}

export function gameState(duo: Duo, kind: ActivityKind, partnerName: string): GameState {
  const run = latestRun(duo, kind);
  if (run?.status === "waitingForPartner") return { label: `${partnerName}'s turn`, tone: "turn" };
  if (run && (run.status === "readyToReveal" || (run.status === "inProgress" && partnerMoved(run)))) {
    return { label: "Your turn", tone: "turn" };
  }
  if (!run && !duo.games[kind]) return { label: "New", tone: "new" };
  return { label: ACTIVITIES[kind].length, tone: "plain" };
}
