import { beforeEach, describe, expect, it } from "vitest";
import { chatLock } from "./chatLock";
import type { DuoId } from "@/types";

const DUO = "duo-1" as DuoId;
const OTHER = "duo-2" as DuoId;

const refusal = (duoId: DuoId, draft: string, planId = "free") => ({
  duoId,
  message: "You've used your messages for now.",
  detail: "Crush gives you the whole conversation.",
  draft,
  planId,
});

describe("the conversation the plan closed", () => {
  beforeEach(() => chatLock.set(null));

  it("keeps the words that were refused", () => {
    // The highest-intent moment in the app: they have a match, they typed
    // words, they want them delivered. Throwing the words away makes the
    // refusal a wall instead of a toll gate.
    chatLock.set(refusal(DUO, "hey! are you going on saturday?"));
    expect(chatLock.get()?.draft).toBe("hey! are you going on saturday?");
  });

  it("remembers which plan refused them, so the lock can expire", () => {
    chatLock.set(refusal(DUO, "hello", "free"));
    expect(chatLock.get()?.planId).toBe("free");
  });

  it("belongs to one conversation, and clearing another leaves it alone", () => {
    chatLock.set(refusal(DUO, "hello"));
    chatLock.clear(OTHER);
    expect(chatLock.get()?.duoId).toBe(DUO);
    chatLock.clear(DUO);
    expect(chatLock.get()).toBeNull();
  });

  it("tells the screen when it changes", () => {
    let told = 0;
    const stop = chatLock.subscribe(() => (told += 1));
    chatLock.set(refusal(DUO, "hello"));
    chatLock.clear(DUO);
    stop();
    chatLock.set(refusal(DUO, "ignored"));
    expect(told).toBe(2);
  });
});
