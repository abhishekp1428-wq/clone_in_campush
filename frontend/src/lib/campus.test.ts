import { describe, expect, it } from "vitest";
import type { CampusPost } from "@/services";
import {
  agreements,
  cleanCaption,
  firstName,
  liveSeen,
  startOfGroup,
  stepPerson,
  stepStory,
  storyGroups,
  timeLeft,
  verdict,
} from "./campus";

const HOUR = 3_600_000;

function post(id: string, author: string, createdAt = 0, mine = false): CampusPost {
  return {
    id,
    author: { publicId: author, name: author, photoUrl: null },
    photo: { id: `photo-${id}`, url: "", thumbnailUrl: "", width: 4, height: 5 },
    caption: "",
    createdAt,
    expiresAt: HOUR,
    mine,
    music: null,
    song: null,
  likedByMe: false,
    likeCount: null,
  };
}

describe("campus helpers", () => {
  it("cleans a caption to one line without joining words", () => {
    expect(cleanCaption("  First   day\nback \u0007 ")).toBe("First day back");
  });

  it("says how long a post has left", () => {
    expect(timeLeft(23.5 * HOUR, 0)).toBe("23h left");
    expect(timeLeft(40 * 60_000, 0)).toBe("40m left");
    expect(timeLeft(30_000, 0)).toBe("Ending");
    expect(timeLeft(0, 5)).toBe("Ending");
  });

  it("counts the rounds they agreed on and sums it up", () => {
    const rounds = [
      { questionId: "q1", mine: 0, theirs: 0 },
      { questionId: "q2", mine: 1, theirs: 0 },
      { questionId: "q3", mine: 1, theirs: 1 },
    ];
    expect(agreements(rounds)).toBe(2);
    expect(verdict(5, 5)).toBe("Same answers, every round.");
    expect(verdict(0, 5)).toBe("Opposites. That's a conversation.");
    expect(verdict(3, 5)).toBe("More alike than not.");
    expect(verdict(2, 5)).toBe("A little of both.");
  });

  it("takes the first name", () => {
    expect(firstName("Meera  Joshi")).toBe("Meera");
    expect(firstName("Ishaan")).toBe("Ishaan");
  });
});

describe("stories", () => {
  const ids = (groups: ReturnType<typeof storyGroups>) => groups.map((g) => g.author.publicId);

  it("groups a person's posts and plays them oldest first", () => {
    const groups = storyGroups([post("3", "a", 30), post("2", "b", 20), post("1", "a", 10)], new Set());
    expect(ids(groups)).toEqual(["a", "b"]);
    expect(groups[0]?.stories.map((s) => s.id)).toEqual(["1", "3"]);
  });

  it("puts you first, then who you haven't seen, then who you have", () => {
    const groups = storyGroups(
      [post("1", "seen"), post("2", "new"), post("3", "me", 0, true)],
      new Set(["1"]),
    );
    expect(ids(groups)).toEqual(["me", "new", "seen"]);
    expect(groups.map((g) => g.unseen)).toEqual([true, true, false]);
  });

  it("counts a person as seen only once every story is", () => {
    const [group] = storyGroups([post("2", "a", 20), post("1", "a", 10)], new Set(["1"]));
    expect(group?.unseen).toBe(true);
  });

  it("starts on the first story not seen, or from the top if all were", () => {
    const [partly] = storyGroups([post("2", "a", 20), post("1", "a", 10)], new Set(["1"]));
    expect(startOfGroup(partly!)).toEqual({ author: "a", story: "2" });
    const [all] = storyGroups([post("2", "a", 20), post("1", "a", 10)], new Set(["1", "2"]));
    expect(startOfGroup(all!)).toEqual({ author: "a", story: "1" });
  });

  it("steps through stories and across people, and ends after the last", () => {
    const groups = storyGroups([post("2", "a", 20), post("1", "a", 10), post("3", "b")], new Set());
    expect(stepStory(groups, { author: "a", story: "1" }, 1)).toEqual({ author: "a", story: "2" });
    expect(stepStory(groups, { author: "a", story: "2" }, 1)).toEqual({ author: "b", story: "3" });
    expect(stepStory(groups, { author: "b", story: "3" }, 1)).toBeNull();
  });

  it("goes back to the previous person's last story, and stays put at the very start", () => {
    const groups = storyGroups([post("2", "a", 20), post("1", "a", 10), post("3", "b")], new Set());
    const first = { author: "a", story: "1" };
    expect(stepStory(groups, { author: "b", story: "3" }, -1)).toEqual({ author: "a", story: "2" });
    expect(stepStory(groups, first, -1)).toEqual(first);
  });

  it("skips to the next or previous person", () => {
    const groups = storyGroups([post("2", "a", 20), post("1", "a", 10), post("3", "b")], new Set());
    expect(stepPerson(groups, { author: "a", story: "2" }, 1)).toEqual({ author: "b", story: "3" });
    expect(stepPerson(groups, { author: "b", story: "3" }, -1)).toEqual({ author: "a", story: "1" });
    expect(stepPerson(groups, { author: "b", story: "3" }, 1)).toBeNull();
    expect(stepPerson(groups, { author: "a", story: "1" }, -1)).toBeNull();
  });

  it("keeps only readable entries for stories that are still up", () => {
    expect(liveSeen({ a: 100, b: 5, c: "soon" }, 10)).toEqual({ a: 100 });
    expect(liveSeen(undefined, 10)).toEqual({});
    expect(liveSeen([1, 2], 10)).toEqual({});
  });
});
