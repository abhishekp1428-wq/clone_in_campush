import { describe, expect, it } from "vitest";
import { likelyLine } from "./likely";

// Both fields are in the viewer's frame: "me" is the viewer, "them" the partner.
const round = (mine: "me" | "them", theirs: "me" | "them") => ({ questionId: "q", mine, theirs });

describe("likelyLine", () => {
  it("covers all four combinations", () => {
    expect(likelyLine(round("me", "me"), "Kavya")).toBe("You both said you.");
    expect(likelyLine(round("them", "them"), "Kavya")).toBe("You both said Kavya.");
    // Each at the other; each at themselves. The name never names itself.
    expect(likelyLine(round("them", "me"), "Kavya")).toBe("You pointed at each other.");
    expect(likelyLine(round("me", "them"), "Kabir Malhotra")).toBe("You each pointed at yourselves.");
  });
});
