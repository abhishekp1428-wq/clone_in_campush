import { ACTIVITIES, type ActivityInfo } from "@/config/activities";
import { GAME_GROUPS, type GameGroup } from "@/config/games";
import { latestRun } from "@/lib/duo";
import { partnerMoved } from "./moves";
import type { ActivityKind, Duo, DuoActivityRun, DuoPresence } from "@/types";

export { partnerMoved };

export interface CatalogueGroup {
  group: GameGroup;
  kinds: ActivityKind[];
}

/** A game the two of you can play at the same time (it may also be played in turns). */
export function isLiveCapable(kind: ActivityKind): boolean {
  const { plays } = ACTIVITIES[kind];
  return plays === "live" || plays === "both";
}

/** How a game is played, in the words its cover and the home's rail both use. */
export const PLAYS: Readonly<Record<ActivityInfo["plays"], string>> = {
  both: "live or later",
  live: "live",
  turns: "turn by turn",
};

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
    if (together) kinds.sort((a, b) => Number(isLiveCapable(b)) - Number(isLiveCapable(a)));
    groups.push({ group, kinds });
  }
  return groups;
}

export interface GameState {
  label: string;
  /**
   * "turn" is the viewer's to take, "theirs" the other person's. "live" is for
   * callers that know presence (the other person is in this game now).
   */
  tone: "turn" | "theirs" | "live" | "new" | "plain";
}

export function gameState(duo: Duo, kind: ActivityKind, partnerName: string): GameState {
  const run = latestRun(duo, kind);
  if (run?.status === "waitingForPartner") return { label: `${partnerName}'s turn`, tone: "theirs" };
  if (run && (run.status === "readyToReveal" || (run.status === "inProgress" && partnerMoved(run)))) {
    return { label: "Your turn", tone: "turn" };
  }
  if (!run && !duo.games[kind]) return { label: "New", tone: "new" };
  return { label: ACTIVITIES[kind].length, tone: "plain" };
}

const GAME_GROUP_IDS: ReadonlySet<ActivityInfo["group"]> = new Set(GAME_GROUPS.map((group) => group.id));

/** A game: something the Games screen lists, which opens on its cover. Talk and hang-out activities aren't. */
export function isGame(kind: ActivityKind): boolean {
  return GAME_GROUP_IDS.has(ACTIVITIES[kind].group);
}

/** The Duo's run of `kind` still going (any status but completed), if there is one. */
export function openRun(duo: Duo, kind: ActivityKind): DuoActivityRun | undefined {
  const run = latestRun(duo, kind);
  return run && run.status !== "completed" ? run : undefined;
}
