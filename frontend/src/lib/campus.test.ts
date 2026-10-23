import { describe, expect, it } from "vitest";
import type { CampusPost } from "@/services";
import { agreements, cleanCaption, firstName, postersOf, timeLeft, verdict } from "./campus";

const HOUR = 3_600_000;

function post(id: string, author: string): CampusPost {
  return {
    id,
    author: { publicId: author, name: author, program: "CSE", year: "2nd year", photoUrl: null },
    photo: { id: `photo-${id}`, url: "", thumbnailUrl: "", width: 4, height: 5 },
    caption: "",
    createdAt: 0,
    expiresAt: HOUR,
    mine: false,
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

  it("lists each poster once, in feed order", () => {
    const posters = postersOf([post("1", "a"), post("2", "b"), post("3", "a")]);
    expect(posters.map((p) => p.id)).toEqual(["1", "2"]);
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
