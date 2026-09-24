import { describe, expect, it } from "vitest";
import { confessionProblem } from "./confessions";

describe("confession guard", () => {
  it("needs 10–280 characters", () => {
    expect(confessionProblem("too short")).toBe("Say a little more.");
    expect(confessionProblem("x".repeat(281))).toMatch(/under 280/);
    expect(confessionProblem("I still think about that library evening.")).toBeNull();
  });

  it("holds back handles, emails and phone numbers", () => {
    expect(confessionProblem("I have a crush on @meher.k in CSE")).toMatch(/@handles/);
    expect(confessionProblem("write to me at someone@example.com please")).toMatch(/@handles/);
    expect(confessionProblem("call me on 98765 43210 after class")).toMatch(/@handles/);
  });
});
