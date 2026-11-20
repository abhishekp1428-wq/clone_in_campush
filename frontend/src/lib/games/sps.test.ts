import { describe, expect, it } from "vitest";
import { beats, verdictLine } from "./sps";

describe("beats", () => {
  it("paper beats stone, stone beats scissors, scissors beats paper", () => {
    expect(beats("paper", "stone")).toBe(true);
    expect(beats("stone", "scissors")).toBe(true);
    expect(beats("scissors", "paper")).toBe(true);
  });
  it("is false the other way and on a tie", () => {
    expect(beats("stone", "paper")).toBe(false);
    expect(beats("scissors", "stone")).toBe(false);
    expect(beats("paper", "scissors")).toBe(false);
    expect(beats("paper", "paper")).toBe(false);
  });
});

describe("verdictLine", () => {
  it("names the winning throw first and gives the round to you", () => {
    expect(verdictLine("paper", "stone", "Kavya")).toBe("Paper covers stone. Round to you.");
    expect(verdictLine("stone", "scissors", "Kavya")).toBe("Stone breaks scissors. Round to you.");
  });
  it("gives the round to the partner when they win", () => {
    expect(verdictLine("stone", "paper", "Kavya")).toBe("Paper covers stone. Round to Kavya.");
    expect(verdictLine("paper", "scissors", "Kavya")).toBe("Scissors cut paper. Round to Kavya.");
  });
  it("says a tie doesn't count", () => {
    expect(verdictLine("stone", "stone", "Kavya")).toBe("Same throw. This round doesn't count.");
  });
});
