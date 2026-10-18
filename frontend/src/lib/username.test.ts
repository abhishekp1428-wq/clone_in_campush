import { describe, expect, it } from "vitest";
import { isUsernameWellFormed, sanitizeUsername, usernameCandidates, usernameProblem } from "./username";

describe("username rules", () => {
  it("sanitizes typed input into a legal handle", () => {
    expect(sanitizeUsername("Shrey  Singh!!")).toBe("shreysingh");
    expect(sanitizeUsername("a..b__c")).toBe("a.b_c");
    expect(sanitizeUsername("x".repeat(40))).toHaveLength(20);
  });

  it("explains why a handle's shape is not allowed", () => {
    expect(usernameProblem("")).toBe("Pick a username.");
    expect(usernameProblem("ab")).toMatch(/At least 3/);
    expect(usernameProblem("1abc")).toBe("Start with a letter.");
    expect(usernameProblem("abc.")).toMatch(/Can't end/);
    expect(usernameProblem("abc_def")).toBeNull();
  });

  it("suggests only well-formed, unique handles, deterministically", () => {
    const first = usernameCandidates("Meher Kaur Sandhu");
    expect(first).toEqual(usernameCandidates("Meher Kaur Sandhu"));
    expect(new Set(first).size).toBe(first.length);
    expect(first.every(isUsernameWellFormed)).toBe(true);
    expect(first[0]).toBe("meher");
  });
});
