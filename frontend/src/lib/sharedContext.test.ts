import { describe, expect, it } from "vitest";
import { describeSignal, sharedChips, type SharedSignal } from "./sharedContext";

const signal = (kind: SharedSignal["kind"], values: string[]): SharedSignal => {
  const found = describeSignal(kind, values);
  if (!found) throw new Error(`no words for ${kind}`);
  return found;
};

describe("sharedChips", () => {
  it("names one thing once, however the two lists spell it", () => {
    const chips = sharedChips([
      signal("hangout", ["Coffee & conversation"]),
      signal("rhythm", ["Café & conversations"]),
      signal("interests", ["Entrepreneurship"]),
    ]);
    expect(chips).toEqual(["Coffee & conversation", "Entrepreneurship"]);
  });

  it("folds accents, case, edge spaces and a plural", () => {
    const chips = sharedChips([
      signal("interests", ["Movies", " movie ", "Cafe"]),
      signal("rhythm", ["Café & conversations"]),
    ]);
    expect(chips).toEqual(["Movies", "Café & conversations", "Cafe"]);
  });

  it("keeps different things apart", () => {
    expect(sharedChips([signal("interests", ["Music", "Music production", "Coffee"])])).toEqual([
      "Music",
      "Music production",
      "Coffee",
    ]);
  });
});
