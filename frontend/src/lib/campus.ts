import type { CampusPerson, CampusPost, GameRound } from "@/services";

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

/** One person's posts on the row of circles, played oldest first. */
export interface StoryGroup {
  author: CampusPerson;
  mine: boolean;
  stories: CampusPost[];
  /** Where their stories open: the first one not watched, or the first. */
  firstUnseen: number;
  /** At least one of them hasn't been watched: the circle stays lit. */
  unseen: boolean;
}

/** Where in the stories the viewer is: a person, and one of their posts. */
export interface StoryAt {
  author: string;
  story: string;
}

/**
 * The feed as stories: you first, then people with something new, then people
 * you've caught up with, each in feed order. A person's posts play oldest first
 * so they read in the order they happened.
 */
export function storyGroups(
  posts: readonly CampusPost[],
  seen: ReadonlySet<string>,
): StoryGroup[] {
  const groups = new Map<string, StoryGroup>();
  for (const post of posts) {
    const key = post.author.publicId;
    const group = groups.get(key);
    if (group) group.stories.push(post);
    else {
      groups.set(key, {
        author: post.author,
        mine: post.mine,
        stories: [post],
        firstUnseen: 0,
        unseen: false,
      });
    }
  }
  const all = [...groups.values()];
  for (const group of all) {
    group.stories.sort((a, b) => a.createdAt - b.createdAt);
    const index = group.stories.findIndex((story) => !seen.has(story.id));
    group.unseen = index !== -1;
    group.firstUnseen = Math.max(index, 0);
  }
  const rank = (group: StoryGroup) => (group.mine ? 0 : group.unseen ? 1 : 2);
  // Array.sort is stable, so feed order holds within each of the three.
  return all.sort((a, b) => rank(a) - rank(b));
}

const storyAt = (group: StoryGroup, index: number): StoryAt => ({
  author: group.author.publicId,
  story: group.stories[index]?.id ?? "",
});

/** Where a person's stories open. */
export function startOfGroup(group: StoryGroup): StoryAt {
  return storyAt(group, group.firstUnseen);
}

/** The person after or before `at`, or null past either end. */
export function stepPerson(
  groups: readonly StoryGroup[],
  at: StoryAt,
  direction: 1 | -1,
): StoryAt | null {
  const index = groups.findIndex((group) => group.author.publicId === at.author);
  const next = groups[index + direction];
  return next ? startOfGroup(next) : null;
}

/**
 * The story after or before `at`, across people. Past the last story there's
 * nothing (null: the viewer closes); before the first it stays where it is.
 */
export function stepStory(
  groups: readonly StoryGroup[],
  at: StoryAt,
  direction: 1 | -1,
): StoryAt | null {
  const person = groups.findIndex((group) => group.author.publicId === at.author);
  const group = groups[person];
  if (!group) return null;
  const story = group.stories.findIndex((candidate) => candidate.id === at.story);
  if (group.stories[story + direction]) return storyAt(group, story + direction);
  const neighbour = groups[person + direction];
  if (direction === 1) return neighbour ? startOfGroup(neighbour) : null;
  return neighbour ? storyAt(neighbour, neighbour.stories.length - 1) : at;
}

/** What's worth keeping of the seen stories on this device: post id → when it expires. */
export function liveSeen(stored: unknown, now: number): Record<string, number> {
  if (typeof stored !== "object" || stored === null || Array.isArray(stored)) return {};
  const live: Record<string, number> = {};
  for (const [id, expires] of Object.entries(stored)) {
    if (typeof expires === "number" && expires > now) live[id] = expires;
  }
  return live;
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
