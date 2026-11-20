import { describe, expect, it } from "vitest";
import { fold } from "./npat";

describe("fold", () => {
  it("strips accents, lowercases and trims", () => {
    expect(fold("  Café ")).toBe("cafe");
    expect(fold("ÉCOLE")).toBe("ecole");
    expect(fold("Mumbai")).toBe("mumbai");
  });
});
