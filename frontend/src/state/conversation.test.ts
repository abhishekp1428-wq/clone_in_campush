import { describe, expect, it } from "vitest";
import { lastMessageOf } from "@/lib/duo";
import type { Message } from "@/types";
import { newDuo } from "./duo/model";
import {
  initialSocialState,
  withConversation,
  withMessageReaction,
  withMessageStatus,
  withoutMessage,
  withPartnerRead,
  withPendingMessage,
  withServerMessages,
  withUnreadFromThem,
  withViewerRead,
  type SocialState,
} from "./social";

const DUO = "0b7c2d1e-9f8a-4c6b-8d5e-3a2b1c0d9e8f";
const T0 = Date.parse("2026-09-28T10:00:00Z");

function start(): SocialState {
  return { ...initialSocialState(), duos: [newDuo(DUO, "partner", T0)] };
}

function message(seq: number | null, from: "me" | "them", text: string, clientId: string | null = null): Message {
  return {
    id: seq === null ? (clientId ?? "pending") : `m${seq}`,
    clientId,
    seq,
    from,
    text,
    time: T0 + (seq ?? 99) * 1000,
    status: seq === null ? "sending" : "sent",
    reactions: [],
    editedAt: null,
    deleted: false,
  };
}

const messagesOf = (state: SocialState) => state.duos[0]?.messages ?? [];

describe("the conversation on the device", () => {
  it("keeps the server's order, with the viewer's pending messages last", () => {
    let state = withPendingMessage(start(), DUO, message(null, "me", "Coming?", "c-late"));
    state = withServerMessages(state, DUO, [message(2, "them", "b"), message(1, "me", "a", "c1")]);
    expect(messagesOf(state).map((m) => m.text)).toEqual(["a", "b", "Coming?"]);
  });

  it("replaces a pending message with the server's copy (by the app's id), never twice", () => {
    let state = withPendingMessage(start(), DUO, message(null, "me", "Hi", "c1"));
    state = withServerMessages(state, DUO, [message(1, "me", "Hi", "c1")]);
    state = withServerMessages(state, DUO, [message(1, "me", "Hi", "c1")]); // the live copy too
    expect(messagesOf(state)).toHaveLength(1);
    expect(messagesOf(state)[0]).toMatchObject({ id: "m1", seq: 1, status: "sent" });
    expect(state.duos[0]?.conversation.lastSeq).toBe(1);
  });

  it("a failed send can go back to sending", () => {
    let state = withPendingMessage(start(), DUO, message(null, "me", "Hi", "c1"));
    state = withMessageStatus(state, DUO, "c1", "failed");
    expect(messagesOf(state)[0]?.status).toBe("failed");
    state = withMessageStatus(state, DUO, "c1", "sending");
    expect(messagesOf(state)[0]?.status).toBe("sending");
  });

  it("marks the viewer's messages read as far as the other person has read", () => {
    let state = withServerMessages(start(), DUO, [
      message(1, "me", "a", "c1"),
      message(2, "me", "b", "c2"),
    ]);
    state = withPartnerRead(state, DUO, 1);
    expect(messagesOf(state).map((m) => m.status)).toEqual(["read", "sent"]);
    state = withPartnerRead(state, DUO, 0); // never backwards
    expect(state.duos[0]?.conversation.partnerReadUpTo).toBe(1);
  });

  it("counts unread from the other person until the viewer reads", () => {
    let state = withConversation(start(), DUO, {
      lastSeq: 1,
      last: null,
      unread: 1,
      partnerReadUpTo: null,
      partnerDeliveredUpTo: 0,
      partnerReadAt: null,
    });
    state = withServerMessages(state, DUO, [message(1, "them", "a"), message(2, "them", "b")]);
    state = withUnreadFromThem(state, DUO);
    expect(state.duos[0]?.conversation.unread).toBe(2);
    state = withViewerRead(state, DUO, 2);
    expect(state.duos[0]?.conversation.unread).toBe(0);
  });

  it("sets, replaces and takes back reactions, one per person", () => {
    let state = withServerMessages(start(), DUO, [message(1, "them", "a")]);
    state = withMessageReaction(state, DUO, "m1", "me", "❤️", T0);
    state = withMessageReaction(state, DUO, "m1", "me", "😂", T0);
    state = withMessageReaction(state, DUO, "m1", "them", "✨", T0);
    expect(messagesOf(state)[0]?.reactions.map((r) => [r.from, r.emoji])).toEqual([
      ["me", "😂"],
      ["them", "✨"],
    ]);
    state = withMessageReaction(state, DUO, "m1", "me", null, T0);
    expect(messagesOf(state)[0]?.reactions.map((r) => r.from)).toEqual(["them"]);
  });

  it("drops a removed message, and shows the newest message loaded or summarised", () => {
    let state = withConversation(start(), DUO, {
      lastSeq: 3,
      last: { from: "them", text: "from the server", time: T0 },
      unread: 0,
      partnerReadUpTo: null,
      partnerDeliveredUpTo: 0,
      partnerReadAt: null,
    });
    const duo = state.duos[0];
    expect(duo && lastMessageOf(duo)?.text).toBe("from the server");
    state = withServerMessages(state, DUO, [message(2, "them", "b"), message(3, "them", "c")]);
    state = withoutMessage(state, DUO, "m3");
    const after = state.duos[0];
    expect(after?.messages.map((m) => m.text)).toEqual(["b"]);
    expect(after && lastMessageOf(after)?.text).toBe("b");
  });
});
